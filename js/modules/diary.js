/* ============================================================================
   modules/diary.js · 旅行日记
   说明书 17.1：按旅行、日期与地点记录；字段含标题/正文/地点/天气/心情/评分/
                图片/关联行程/标签；正文编辑必须自动保存草稿，保存失败保留内容。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  var MOODS = ['😀 开心', '😌 放松', '😮 惊喜', '😐 一般', '😪 疲惫', '😢 失落', '🤩 兴奋'];
  var WEATHERS = ['晴', '多云', '阴', '小雨', '大雨', '雪', '风', '雾'];

  function fields(trip) {
    var days = STJ.itineraryUI ? STJ.itineraryUI.daysOf(trip) : [];
    return [
      { key: 'date', label: '日期', type: 'date', required: true },
      { key: 'title', label: '标题', placeholder: '留空时用日期作标题' },
      { key: 'placeName', label: '地点' },
      { key: 'weather', label: '天气', type: 'select', options: WEATHERS, placeholderText: '未记录' },
      { key: 'mood', label: '心情', type: 'select', options: MOODS, placeholderText: '未记录' },
      { key: 'rating', label: '当天评分', type: 'rating' },
      { key: 'itineraryId', label: '关联行程', type: 'select', options: [{ value: '', label: '不关联' }].concat(
        R.byTrip('itinerary', trip.id).map(function (i) {
          return { value: i.id, label: U.fmtDate(i.date, 'md') + ' ' + i.title };
        })
      ) },
      { key: 'tags', label: '标签', type: 'tags', span: 2 },
      { key: 'body', label: '正文', type: 'textarea', span: 2, rows: 10, placeholder: '写点什么…' },
      { key: 'files', label: '照片（可多张）', type: 'file', multiple: true, accept: 'image/*', span: 2 }
    ];
  }

  /** 新日记默认日期：旅行中取今天，未出发取出发日，已结束取结束日 */
  function defaultDate(trip) {
    var t = U.todayStr();
    if (trip && trip.startDate <= t && t <= trip.endDate) return t;
    return trip ? (trip.startDate > t ? trip.startDate : trip.endDate) : t;
  }

  var WCODE = [[0, '晴'], [1, '多云'], [2, '多云'], [3, '阴'], [45, '雾'], [48, '雾'],
    [51, '小雨'], [53, '小雨'], [55, '小雨'], [56, '小雨'], [57, '小雨'],
    [61, '小雨'], [63, '小雨'], [65, '大雨'], [66, '大雨'], [67, '大雨'],
    [71, '雪'], [73, '雪'], [75, '雪'], [77, '雪'],
    [80, '小雨'], [81, '小雨'], [82, '大雨'], [85, '雪'], [86, '雪'],
    [95, '大雨'], [96, '大雨'], [99, '大雨']];

  /**
   * 自动带出天气（说明书 17.1）：有坐标且能联网时用 open-meteo 的当日天气，
   * 失败或离线就留空——只是“自动带入”，用户随时能改。
   */
  function guessWeather(trip, date) {
    return new Promise(function (resolve) {
      try {
        if (navigator.onLine === false) return resolve('');
        var items = R.byTrip('itinerary', trip.id);
        var hit = items.filter(function (i) { return i.date === date && i.lat != null && i.lng != null; })[0] ||
          items.filter(function (i) { return i.lat != null && i.lng != null; })[0];
        if (!hit) return resolve('');
        var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + hit.lat + '&longitude=' + hit.lng +
          '&daily=weather_code&timezone=auto&start_date=' + date + '&end_date=' + date;
        var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctl) ctl.abort(); resolve(''); }, 2600);
        fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.json(); }).then(function (j) {
          clearTimeout(timer);
          var code = j && j.daily && j.daily.weather_code && j.daily.weather_code[0];
          var label = '';
          if (code != null) {
            for (var i = 0; i < WCODE.length; i++) if (WCODE[i][0] === code) { label = WCODE[i][1]; break; }
          }
          resolve(label);
        }).catch(function () { clearTimeout(timer); resolve(''); });
      } catch (e) { resolve(''); }
    });
  }

  function openForm(trip, rec) {
    if (!rec) {
      var def = defaultDate(trip);
      /* 先立即打开表单，天气异步带入，避免联网等待导致「点了没反应」 */
      var sh = _openForm(trip, null, { date: def, rating: 0, weather: '' });
      guessWeather(trip, def).then(function (w) {
        if (!w || !sh || !sh.body) return;
        var sel = sh.body.querySelector('[data-k="weather"]');
        if (sel && !sel.value) sel.value = w;
      });
      return sh;
    }
    return _openForm(trip, rec, null);
  }

  function _openForm(trip, rec, preset) {
    var isNew = !rec;
    return STJ.form.open({
      title: isNew ? '写日记' : '编辑日记',
      fields: fields(trip),
      value: rec ? Object.assign({}, rec) : Object.assign({ date: U.todayStr(), rating: 0 }, preset || {}),
      submitText: isNew ? '保存' : '保存',
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('travel_diary', rec.id, { undoLabel: '删除日记' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      extraHtml: rec ? STJ.attach.listHtml('travel_diary', rec.id, { label: '已有照片' }) : '',
      onSubmit: function (v, files) {
        var out = Object.assign({}, rec || {}, {
          tripId: trip.id,
          date: v.date || U.todayStr(),
          title: v.title || '',
          body: v.body || '',
          placeId: rec ? rec.placeId : null,
          placeName: v.placeName || '',
          weather: v.weather || '',
          mood: v.mood || '',
          rating: Number(v.rating) || 0,
          itineraryId: v.itineraryId || null,
          tags: v.tags || [],
          draft: false,
          images: rec ? rec.images : []
        });
        if (!out.id) { out.id = U.uid('di'); out.createdAt = Date.now(); }
        return R.save('travel_diary', out, { undoLabel: isNew ? '写日记' : '编辑日记' }).then(function () {
          return STJ.attach.saveFiles('travel_diary', out.id, files && files.files, 'image');
        }).then(function () {
          UI.toast('已保存');
          if (isNew) STJ.router.go('diary/' + out.id);
          else STJ.router.render();
        });
      }
    });
  }

  /* ---------------- 阅读 / 编辑页（自动保存草稿） ---------------- */
  STJ.pages.diaryDetail = function (ctx) {
    var rec = R.get('travel_diary', ctx.params.id);
    if (!rec) {
      return { title: '日记不存在', html: '<div class="page">' + UI.empty({ icon: 'alert', title: '找不到这篇日记', text: '可能已被删除。' }) + '</div>' };
    }
    var trip = R.get('trips', rec.tripId);
    var draftKey = 'diary_draft_' + rec.id;
    var local = U.prefGet(draftKey, null);
    var body = (local && local.body != null && local.savedFor === rec.updatedAt) ? local.body : (rec.body || '');

    var html = '<div class="page">' +
      '<div class="card">' +
      '<input class="input" id="dTitle" placeholder="标题（可留空）" value="' + U.attr(rec.title || '') + '"' +
      ' style="border:none;background:transparent;font-size:19px;font-weight:650;padding:0 0 8px">' +
      '<div class="tiny dim mb8" id="dMeta">' + U.fmtDate(rec.date, 'mdw') +
      (trip ? ' · ' + U.esc(trip.title) : '') +
      (rec.placeName ? ' · ' + U.esc(rec.placeName) : '') +
      (rec.weather ? ' · ' + U.esc(rec.weather) : '') +
      (rec.mood ? ' · ' + U.esc(rec.mood) : '') + '</div>' +
      '<textarea class="textarea" id="dBody" rows="16" placeholder="今天发生了什么…" ' +
      'style="border:none;background:transparent;padding:0;font-size:15px;line-height:1.85">' +
      U.esc(body) + '</textarea>' +
      '</div>' +
      '<div class="row mt12" style="gap:8px">' +
      '<span class="tiny dim" id="dStatus">' + (rec.draft ? '草稿' : '已保存') + '</span>' +
      '<span class="spacer"></span>' +
      '<button class="btn sm" data-d-edit>' + STJ.icon('edit', 14) + '详细字段</button>' +
      '</div>' +
      (rec.tags && rec.tags.length ? '<div class="row wrap mt8" style="gap:6px">' +
        rec.tags.map(function (t) { return '<span class="tag">' + U.esc(t) + '</span>'; }).join('') + '</div>' : '') +
      '<div style="height:40px"></div></div>';

    return {
      title: rec.title || '日记', back: true, html: html,
      actions: '<button class="tb-btn" data-d-del aria-label="删除">' + STJ.icon('trash', 18) + '</button>',
      mount: function (root) {
        var titleEl = root.querySelector('#dTitle');
        var bodyEl = root.querySelector('#dBody');
        var statusEl = root.querySelector('#dStatus');
        var dirty = false;

        function collect() {
          var next = Object.assign({}, rec, {
            title: titleEl.value.trim(),
            body: bodyEl.value,
            draft: true
          });
          return next;
        }

        var save = U.debounce(function () {
          if (!dirty) return;
          var next = collect();
          next.updatedAt = Date.now();
          R.save('travel_diary', next, { skipUndo: true, silent: true }).then(function () {
            rec = next;
            dirty = false;
            statusEl.textContent = '已自动保存 ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
          }).catch(function () {
            // 保存失败：保留本地草稿，明确提示
            U.pref(draftKey, { body: bodyEl.value, savedFor: rec.updatedAt, at: Date.now() });
            statusEl.textContent = '保存失败，内容已暂存在本机';
            statusEl.style.color = 'var(--err)';
          });
        }, 1200);

        function mark() {
          dirty = true;
          statusEl.textContent = '编辑中…';
          statusEl.style.color = 'var(--text-sub)';
          save();
        }

        titleEl.addEventListener('input', mark);
        bodyEl.addEventListener('input', mark);

        STJ.router.onUnmount(function () {
          if (dirty) {
            var next = collect();
            next.updatedAt = Date.now();
            R.save('travel_diary', next, { skipUndo: true, silent: true });
            U.pref(draftKey, { body: bodyEl.value, savedFor: next.updatedAt, at: Date.now() });
          }
        });

        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-d-edit]')) {
            if (dirty) {
              var next = collect();
              next.updatedAt = Date.now();
              R.save('travel_diary', next, { skipUndo: true, silent: true }).then(function () {
                openForm(trip || { id: rec.tripId, startDate: rec.date, endDate: rec.date }, next);
              });
            } else {
              openForm(trip || { id: rec.tripId, startDate: rec.date, endDate: rec.date }, rec);
            }
            return;
          }
          if (e.target.closest('[data-d-del]')) {
            UI.confirm('删除这篇日记？会进入回收站。', { danger: true, okText: '删除' }).then(function (ok) {
              if (!ok) return;
              R.remove('travel_diary', rec.id, { undoLabel: '删除日记' }).then(function () {
                U.prefDel(draftKey);
                UI.toast('已删除');
                STJ.router.go(trip ? 'trip/' + trip.id + '/diary' : 'trips');
              });
            });
          }
        });
      }
    };
  };

  /* ---------------- 旅行分区 ---------------- */
  STJ.tripSection('diary', function (trip) {
    var list = R.byTrip('travel_diary', trip.id)
      .sort(function (a, b) { return (b.date || '') < (a.date || '') ? -1 : 1; });

    var body = list.length ? '<div class="col" style="gap:10px">' + list.map(function (d) {
      return '<article class="card link" data-diary="' + U.attr(d.id) + '">' +
        '<div class="row" style="gap:8px;margin-bottom:6px">' +
        '<span class="tiny dim">' + U.fmtDate(d.date, 'mdw') + '</span>' +
        '<span class="spacer"></span>' +
        (d.draft ? '<span class="tag">草稿</span>' : '') +
        (d.rating ? '<span class="gold tiny">' + '★'.repeat(d.rating) + '</span>' : '') + '</div>' +
        (d.title ? '<h3 style="font-size:15.5px;margin-bottom:5px">' + U.esc(d.title) + '</h3>' : '') +
        '<p class="small muted" style="line-height:1.7">' + U.esc(U.truncate(d.body || '（还没有正文）', 110)) + '</p>' +
        (d.placeName || d.weather || d.mood ? '<div class="tiny dim mt8">' +
          [d.placeName, d.weather, d.mood].filter(Boolean).map(U.esc).join(' · ') + '</div>' : '') +
        '</article>';
    }).join('') + '</div>'
      : UI.empty({
        icon: 'diary', title: '还没有写日记',
        text: '哪怕只写三行，过几年翻起来也会很清晰。',
        actions: [{ label: '写第一篇', icon: 'edit', cls: 'primary', onClick: function () { openForm(trip); } }]
      });

    var out = STJ.sectionShell(trip, '旅行日记', list.length + ' 篇',
      '<button class="btn sm primary" data-add>' + STJ.icon('plus', 15) + '写日记</button>', body);

    var oldMount = out.mount;
    out.mount = function (root, ctx) {
      root.addEventListener('click', function (e) {
        if (e.target.closest('[data-add]')) { openForm(trip); return; }
        var d = e.target.closest('[data-diary]');
        if (d) STJ.router.go('diary/' + d.getAttribute('data-diary'));
      });
      if (oldMount) oldMount(root, ctx);
    };
    return out;
  });

  STJ.diaryUI = { openForm: openForm, create: function (trip) { return openForm(trip); }, MOODS: MOODS, WEATHERS: WEATHERS };
})(window);
