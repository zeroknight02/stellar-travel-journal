/* ============================================================================
   modules/trips.js · 我的旅行（列表 + 新建/编辑）
   说明书第七章：旅行项目字段、旅行类型、旅行状态、多目的地、复制、归档、删除。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  var STORE = 'trips';

  /* ============================ 旅行卡 ============================ */
  function tripCard(trip, opt) {
    opt = opt || {};
    var st = A.liveStatus(trip);
    var items = R.byTrip('itinerary', trip.id);
    var spent = A.tripSpend(trip.id);
    var base = STJ.currency.base();
    var dest = A.destText(trip);
    var cover = R.filter('attachments', function (a) {
      return a.ownerType === 'trip' && a.ownerId === trip.id && a.role === 'cover';
    })[0];

    var picked = opt.picked;
    return '<article class="trip-card' + (picked ? ' picked' : '') + '" data-trip="' + U.attr(trip.id) + '">' +
      (opt.pick ? '<span class="pick-mark">' + STJ.icon('check', 14) + '</span>' : '') +
      '<div class="trip-cover">' +
      (cover ? '<img data-cover="' + U.attr(cover.id) + '" alt="">' : '<div class="cv-orb"></div>') +
      '<span class="status-flag" data-tone="' + A.statusTone(st) + '" style="color:var(--' +
      ({ gold: 'gold', ice: 'ice', ok: 'ok', warn: 'warn', err: 'err', accent: 'accent', primary: 'primary', muted: 'text-sub' }[A.statusTone(st)] || 'text-sub') + ')">' +
      U.esc(st) + '</span>' +
      '<div class="cv-in"><h3 class="nowrap">' + U.esc(trip.title) + '</h3></div>' +
      '</div>' +
      '<div class="trip-body">' +
      '<div class="trip-meta">' +
      '<span class="m">' + STJ.icon('calendar', 13) + U.fmtDate(trip.startDate, 'md') + ' – ' + U.fmtDate(trip.endDate, 'md') + '</span>' +
      (dest ? '<span class="m">' + STJ.icon('pin', 13) + U.esc(U.truncate(dest, 18)) + '</span>' : '') +
      (trip.travelers > 1 ? '<span class="m">' + STJ.icon('person', 13) + trip.travelers + ' 人</span>' : '') +
      '</div>' +
      '<div class="trip-foot">' +
      '<span class="days">' + A.tripDays(trip) + ' 天 · ' + items.length + ' 条行程</span>' +
      '<span class="spacer"></span>' +
      '<span class="spend">' + U.fmtMinor(spent, base) + '</span>' +
      '</div></div></article>';
  }

  /* ============================ 目的地编辑器 ============================ */
  function destEditorHtml(list) {
    return '<div class="field" style="grid-column:1/-1"><label class="field-label">目的地与城市（可多个，按顺序）</label>' +
      '<div id="destList" class="col" style="gap:6px"></div>' +
      '<div class="input-row mt8"><input class="input" id="destInput" placeholder="输入城市或地区，如：京都">' +
      '<button type="button" class="btn sm" id="destAdd">' + STJ.icon('plus', 14) + '添加</button></div>' +
      '<div class="field-hint">多城市串联时按顺序填写，例如：新加坡 → 吉隆坡 → 槟城 → 曼谷</div></div>';
  }

  function mountDestEditor(root, initial) {
    var list = (initial || []).slice();
    var box = root.querySelector('#destList');
    var input = root.querySelector('#destInput');

    function render() {
      box.innerHTML = list.length ? list.map(function (d, i) {
        return '<div class="row" style="gap:6px" data-di="' + i + '">' +
          '<button type="button" class="btn xs ghost" data-du="' + i + '" aria-label="上移"' +
          (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="btn xs ghost" data-down="' + i + '" aria-label="下移"' +
          (i === list.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<input class="input" style="flex:1;min-height:38px" data-dn="' + i + '" value="' + U.attr(d.name || '') + '" placeholder="城市/地区名称">' +
          '<input class="input" type="number" min="0" style="width:76px;min-height:38px" data-dd="' + i + '" value="' +
          (d.days || '') + '" placeholder="天数" title="停留天数">' +
          '<button type="button" class="btn sm danger" data-dx="' + i + '" aria-label="移除">' + STJ.icon('trash', 14) + '</button>' +
          '</div>';
      }).join('') : '<div class="tiny dim">还没有目的地</div>';

      box.querySelectorAll('[data-dn]').forEach(function (el) {
        el.addEventListener('input', function () { list[+el.getAttribute('data-dn')].name = el.value; });
      });
      box.querySelectorAll('[data-dd]').forEach(function (el) {
        el.addEventListener('input', function () { list[+el.getAttribute('data-dd')].days = Number(el.value) || 0; });
      });
      box.querySelectorAll('[data-dx]').forEach(function (el) {
        el.addEventListener('click', function () {
          list.splice(+el.getAttribute('data-dx'), 1);
          render();
        });
      });
      box.querySelectorAll('[data-du]').forEach(function (el) {
        el.addEventListener('click', function () {
          var i = +el.getAttribute('data-du');
          if (i <= 0) return;
          var t = list[i - 1]; list[i - 1] = list[i]; list[i] = t;
          render();
        });
      });
      box.querySelectorAll('[data-down]').forEach(function (el) {
        el.addEventListener('click', function () {
          var i = +el.getAttribute('data-down');
          if (i >= list.length - 1) return;
          var t = list[i + 1]; list[i + 1] = list[i]; list[i] = t;
          render();
        });
      });
    }

    function add() {
      var v = input.value.trim();
      if (!v) return;
      v.split(/[,，、>→]+/).forEach(function (seg) {
        var name = seg.trim();
        if (name) list.push({ name: name, days: 0 });
      });
      input.value = '';
      render();
    }

    root.querySelector('#destAdd').addEventListener('click', add);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); add(); }
    });
    render();
    return function () { return list.filter(function (d) { return d.name; }); };
  }

  /* ============================ 表单 ============================ */
  function tripFields() {
    return [
      { key: 'title', label: '旅行名称', required: true, span: 2, placeholder: '例如：京都赏枫五日' },
      { key: 'startDate', label: '出发日期', type: 'date', required: true },
      { key: 'endDate', label: '结束日期', type: 'date', required: true },
      { key: 'origin', label: '出发地', placeholder: '城市或地点，用于路线起点' },
      { key: 'travelers', label: '出行人数', type: 'number', min: 1, placeholder: '同行人员名单保存后自动统计' },
      { key: 'type', label: '旅行类型', type: 'select', options: E.tripType },
      { key: 'status', label: '旅行状态', type: 'select', options: E.tripStatus },
      { key: 'currency', label: '旅行币种', type: 'select', options: U.curOptions() },
      { key: 'mainTransport', label: '主要交通方式', type: 'select', options: E.transportMode, placeholderText: '未指定' },
      { key: 'daysOverride', label: '旅行天数（覆盖）', type: 'number', min: 1, hint: '留空按日期自动计算；跨日航班等特殊情况可手动指定' },
      { key: 'budgetMajor', label: '总预算', type: 'number', min: 0, step: 'any', placeholder: '可留空' },
      { key: 'intro', label: '旅行简介', type: 'textarea', span: 2, rows: 2, placeholder: '这次旅行的目的与期待' },
      { key: 'tags', label: '标签', type: 'tags', span: 2, placeholder: '用逗号分隔，如：红叶,美食' },
      { key: 'notes', label: '备注', type: 'textarea', span: 2, rows: 2 }
    ];
  }

  function openForm(trip) {
    var isNew = !trip;
    var value = trip ? Object.assign({}, trip) : {
      title: '', startDate: U.dateStr(U.addDays(U.todayStr(), 14)),
      endDate: U.dateStr(U.addDays(U.todayStr(), 17)),
      currency: STJ.currency.base(), travelers: 1, type: '国内游', status: '规划中'
    };
    if (trip && trip.budget) value.budgetMajor = U.toMajor(trip.budget, trip.currency);

    var getDest = null;
    var sh = STJ.form.open({
      title: isNew ? '新建旅行' : '编辑旅行',
      fields: tripFields(),
      value: value,
      extraHtml: destEditorHtml(trip ? trip.destinations : []),
      submitText: isNew ? '创建' : '保存',
      onDelete: isNew ? null : function (sheet) {
        sheet.close();
        removeTrip(trip);
      },
      afterRender: function (root) {
        getDest = mountDestEditor(root, trip ? trip.destinations : []);
      },
      onSubmit: function (v) {
        var dests = getDest ? getDest() : (trip ? trip.destinations : []);
        var rec = Object.assign({}, trip || {}, {
          title: v.title.trim(),
          startDate: v.startDate,
          endDate: v.endDate,
          origin: v.origin || '',
          destinations: dests,
          travelers: Math.max(1, Number(v.travelers) || 1),
          type: v.type || '其他',
          status: v.status || '规划中',
          currency: v.currency || 'CNY',
          mainTransport: v.mainTransport || '',
          daysOverride: v.daysOverride ? Number(v.daysOverride) : null,
          budget: U.toMinor(v.budgetMajor || 0, v.currency || 'CNY'),
          intro: v.intro || '',
          tags: v.tags || [],
          notes: v.notes || '',
          archived: !!trip && !!trip.archived
        });
        if (!rec.id) {
          rec.id = U.uid('trip');
          rec.createdAt = Date.now();
        }
        var oldOrder = (trip && trip.destinations ? trip.destinations : [])
          .map(function (d) { return d.name; }).join('>');
        var newOrder = dests.map(function (d) { return d.name; }).join('>');

        return R.save('trips', rec, { undoLabel: isNew ? '新建旅行' : '编辑旅行' }).then(function () {
          return A.ensureTripDays(rec);
        }).then(function () {
          UI.toast(isNew ? '旅行已创建' : '已保存');
          if (isNew) { STJ.router.go('trip/' + rec.id); return; }
          STJ.router.render();
          /* 说明书 7.4：城市顺序调整后提示是否同步平移行程日期，不静默改动 */
          if (oldOrder && oldOrder !== newOrder) promptShift(rec, trip.destinations || [], dests);
        });
      }
    });
    return sh;
  }

  /* ============================ 城市顺序与日期平移 ============================ */
  /**
   * 说明书 7.4：城市顺序调整时，提示是否需要同步平移行程日期。
   * 偏移量按各城市停留天数累计；同城行程整体平移，不改变同日内的顺序值。
   */
  function cityOffsets(list, totalDays) {
    var sum = list.reduce(function (a, d) { return a + (Number(d.days) || 0); }, 0);
    var eq = sum ? 0 : Math.max(1, Math.floor(totalDays / Math.max(1, list.length)));
    var map = {}, acc = 0;
    list.forEach(function (d) {
      map[d.name] = acc;
      acc += Number(d.days) || eq;
    });
    return map;
  }

  function promptShift(trip, oldDests, newDests) {
    var items = R.byTrip('itinerary', trip.id);
    var affected = items.filter(function (i) { return i.city && i.city.trim(); });
    if (!affected.length) return;

    var total = A.tripDays(trip);
    var oldMap = cityOffsets(oldDests, total);
    var newMap = cityOffsets(newDests, total);

    UI.dialog({
      title: '城市顺序已调整',
      html: '<p class="small muted">检测到城市顺序变化。是否把各城市对应的行程日期按新顺序整体平移？</p>' +
        '<div class="note mt12">' + STJ.icon('info', 16) +
        '<div>只平移填了「所在城市」的行程；未填城市的行程保持不变，不会自动删除或改期。</div></div>',
      okText: '按新顺序平移',
      cancelText: '保持不变'
    }).then(function (ok) {
      if (!ok) return;
      var changed = [];
      affected.forEach(function (i) {
        var name = i.city.trim();
        if (oldMap[name] == null || newMap[name] == null) return;
        var delta = newMap[name] - oldMap[name];
        if (!delta) return;
        i.date = U.dateStr(U.addDays(i.date, delta));
        i.updatedAt = Date.now();
        changed.push(i);
      });
      if (!changed.length) { UI.toast('没有需要平移的行程'); return; }
      R.saveMany('itinerary', changed).then(function () {
        UI.toast('已平移 ' + changed.length + ' 条行程');
        STJ.router.render();
      });
    });
  }

  /* ============================ 删除 ============================ */
  function removeTrip(trip) {
    var c = R.tripChildCounts(trip.id);
    var lines = [
      ['行程条目', c.itinerary], ['费用', c.expenses], ['订单', c.bookings],
      ['待办', c.todos], ['日记', c.travel_diary], ['行李清单', c.packing_list],
      ['交通', c.transport], ['住宿', c.accommodations], ['附件', c.attachments]
    ].filter(function (x) { return x[1]; });

    var html = '<p class="small muted">「' + U.esc(trip.title) + '」关联的记录如下：</p>' +
      '<div class="mt8">' + lines.map(function (x) {
        return '<div class="kv"><dt>' + x[0] + '</dt><dd>' + x[1] + ' 条</dd></div>';
      }).join('') + '</div>' +
      '<div class="note warn mt12">' + STJ.icon('alert', 16) +
      '<div>被删除的内容会进入回收站，30 天内可以恢复。</div></div>';

    UI.dialog({
      title: '删除这次旅行', html: html,
      actions: [
        { label: '取消', cls: 'ghost', value: 'cancel' },
        { label: '只删旅行主体', cls: '', value: 'body' },
        { label: '连同全部记录', cls: 'danger', value: 'all' }
      ]
    }).then(function (choice) {
      if (choice === 'cancel' || !choice) return;
      var cascade = choice === 'all';
      return R.removeTripCascade(trip.id, cascade).then(function () {
        UI.toast(cascade ? '旅行及关联记录已移入回收站' : '旅行主体已移入回收站');
        STJ.router.go('trips');
      });
    });
  }

  /* ============================ 列表页 ============================ */
  var filterState = { status: 'all', type: 'all', archived: false, q: '' };
var batchMode = false;
var batchSel = {};

function batchCount() { return Object.keys(batchSel).filter(function (k) { return batchSel[k]; }).length; }

function exitBatch() {
  batchMode = false;
  batchSel = {};
  STJ.ui.batchRemove();
  STJ.router.render();
}

  /* 说明书 21.2：常用筛选条件可保存为「筛选方案」 */
  function schemeChips() {
    var arr = STJ.search ? STJ.search.savedFilters() : [];
    if (!arr.length) return '';
    return '<div class="hscroll mb12">' + arr.map(function (f, i) {
      return '<button class="chip" data-scheme="' + i + '">' + U.esc(f.name) + '</button>';
    }).join('') + '</div>';
  }

  function applyScheme(idx) {
    var arr = STJ.search.savedFilters();
    var f = arr[idx];
    if (!f) return;
    var p = f.payload || {};
    filterState.status = p.status || 'all';
    filterState.type = p.type || 'all';
    filterState.archived = !!p.archived;
    filterState.q = p.q || '';
    UI.toast('已应用「' + f.name + '」');
    STJ.router.render();
  }

  function saveScheme() {
    STJ.form.open({
      title: '保存筛选方案',
      fields: [{ key: 'name', label: '方案名称', required: true, placeholder: '例如：今年境外游' }],
      value: { name: '' },
      submitText: '保存',
      onSubmit: function (v) {
        var name = String(v.name || '').trim();
        if (!name) return Promise.reject(new Error('请填写方案名称'));
        return STJ.search.saveFilter(name, {
          status: filterState.status, type: filterState.type,
          archived: filterState.archived, q: filterState.q
        }).then(function () {
          UI.toast('已保存筛选方案');
          STJ.router.render();
        });
      }
    });
  }

  STJ.pages.trips = function () {
    STJ.router.onUnmount(function () { STJ.ui.batchRemove(); });
    var all = R.all('trips');
    var list = all.slice();

    if (!filterState.archived) list = list.filter(function (t) { return !t.archived; });
    if (filterState.status !== 'all') {
      list = list.filter(function (t) { return A.liveStatus(t) === filterState.status; });
    }
    if (filterState.type !== 'all') list = list.filter(function (t) { return t.type === filterState.type; });
    if (filterState.q) {
      var q = filterState.q.toLowerCase();
      list = list.filter(function (t) {
        var d = (t.destinations || []).map(function (x) { return x.name; }).join(' ');
        return (t.title + ' ' + d).toLowerCase().indexOf(q) >= 0;
      });
    }

    var order = { '进行中': 0, '即将出发': 1, '已预订': 2, '准备中': 3, '规划中': 4, '想去': 5, '已完成': 6, '已取消': 7 };
    list.sort(function (a, b) {
      var oa = order[A.liveStatus(a)] == null ? 9 : order[A.liveStatus(a)];
      var ob = order[A.liveStatus(b)] == null ? 9 : order[A.liveStatus(b)];
      if (oa !== ob) return oa - ob;
      return a.startDate > b.startDate ? 1 : -1;
    });

    var statusChips = ['all'].concat(E.tripStatus).map(function (s) {
      return '<button class="chip' + (filterState.status === s ? ' on' : '') + '" data-fs="' + U.attr(s) + '">' +
        (s === 'all' ? '全部' : s) + '</button>';
    }).join('');

    var html = '<div class="page">' +
      '<div class="page-head"><h1>我的旅行</h1>' +
      '<p>' + all.length + ' 次旅行记录' + (filterState.archived ? '（含已归档）' : '') + '</p></div>' +
      '<div class="input-row mb12">' +
      '<input class="input" id="tripSearch" placeholder="搜索旅行名称或目的地" value="' + U.attr(filterState.q) + '">' +
      '<button class="btn icon" data-batch aria-label="批量操作">' + STJ.icon('list', 18) + '</button>' +
      '<button class="btn icon" data-act="newTrip" aria-label="新建旅行">' + STJ.icon('plus', 18) + '</button>' +
      '</div>' +
      '<div class="hscroll mb12">' + statusChips + '</div>' +
      '<div class="row mb12" style="justify-content:space-between">' +
      '<span class="tiny dim">' + list.length + ' 条结果</span>' +
      '<span class="row" style="gap:6px">' +
      '<button class="btn xs ghost" data-save-filter>' + STJ.icon('filter', 12) + '存为方案</button>' +
      '<button class="btn xs ghost" data-archived>' + (filterState.archived ? '只看未归档' : '包含已归档') + '</button>' +
      '</span></div>' +
      schemeChips() +
      (list.length
        ? '<div class="grid g2' + (batchMode ? ' pick-mode' : '') + '">' + list.map(function (t) {
          return tripCard(t, { pick: batchMode, picked: !!batchSel[t.id] });
        }).join('') + '</div>'
        : UI.empty({
          icon: 'flag',
          title: all.length ? '没有符合条件的旅行' : '还没有任何旅行',
          text: all.length ? '换个筛选条件试试，或者新建一次旅行。' : '从一次周末短途开始也很不错：填上名称和日期，其他都能慢慢补。',
          actions: [{ label: '新建旅行', icon: 'plus', cls: 'primary', onClick: function () { openForm(null); } }]
        })) +
      '<div style="height:40px"></div></div>';

    return {
      title: '我的旅行', back: false, bareTop: true, html: html,
      mount: function (root) {
        var input = root.querySelector('#tripSearch');
        if (input) {
          input.addEventListener('input', U.debounce(function () {
            filterState.q = input.value.trim();
            var p = STJ.router.current();
            STJ.router.render();
            var again = document.getElementById('tripSearch');
            if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
          }, 300));
        }

        root.addEventListener('click', function (e) {
          var f = e.target.closest('[data-fs]');
          if (f) { filterState.status = f.getAttribute('data-fs'); STJ.router.render(); return; }

          if (e.target.closest('[data-save-filter]')) { saveScheme(); return; }

          var sc = e.target.closest('[data-scheme]');
          if (sc) { applyScheme(Number(sc.getAttribute('data-scheme'))); return; }

          if (e.target.closest('[data-archived]')) {
            filterState.archived = !filterState.archived;
            STJ.router.render();
            return;
          }

          var act = e.target.closest('[data-act="newTrip"]');
          if (act) { openForm(null); return; }

          if (e.target.closest('[data-batch]')) {
            batchMode = !batchMode;
            batchSel = {};
            STJ.router.render();
            return;
          }

          var card = e.target.closest('[data-trip]');
          if (card) {
            var tid = card.getAttribute('data-trip');
            if (batchMode) {
              batchSel[tid] = !batchSel[tid];
              card.classList.toggle('picked', !!batchSel[tid]);
              renderBatchBar();
            } else {
              STJ.router.go('trip/' + tid);
            }
            return;
          }
        });

        if (batchMode) renderBatchBar();

        // 封面按需加载
        root.querySelectorAll('[data-cover]').forEach(function (img) {
          R.attachmentUrl(img.getAttribute('data-cover')).then(function (url) {
            if (url) img.src = url;
          });
        });
      }
    };
  };

  /* ============================ 批量操作 ============================ */
  function renderBatchBar() {
    var n = batchCount();
    STJ.ui.batchBar({
      count: n,
      total: null,
      actions: [
        { label: '归档', cls: '', onClick: function () { batchApply('archive'); } },
        { label: '改状态', cls: '', onClick: batchStatus },
        { label: '加标签', cls: '', onClick: batchTag },
        { label: '导出', cls: '', onClick: batchExport },
        { label: '删除', cls: 'danger', onClick: batchDelete }
      ],
      onCancel: exitBatch
    });
  }

  function batchIds() {
    return Object.keys(batchSel).filter(function (k) { return batchSel[k]; });
  }

  function batchApply(kind) {
    var ids = batchIds();
    if (!ids.length) { UI.toast('先选择旅行', 'warn'); return; }
    var rows = ids.map(function (id) { return R.get('trips', id); }).filter(Boolean);
    if (kind === 'archive') {
      rows.forEach(function (t) { t.archived = true; if (t.status !== '已完成') t.status = '已完成'; });
      R.saveMany('trips', rows).then(function () {
        UI.toast('已归档 ' + rows.length + ' 次旅行');
        exitBatch();
      });
    }
  }

  function batchTag() {
    var ids = batchIds();
    if (!ids.length) { UI.toast('先选择旅行', 'warn'); return; }
    STJ.form.open({
      title: '批量加标签（' + ids.length + ' 次旅行）',
      fields: [{ key: 'tags', label: '要添加的标签', type: 'tags', required: true, placeholder: '用逗号分隔' }],
      value: { tags: [] },
      submitText: '添加',
      onSubmit: function (v) {
        var add = v.tags || [];
        if (!add.length) return Promise.reject(new Error('请填写标签'));
        var rows = ids.map(function (id) { return R.get('trips', id); }).filter(Boolean);
        rows.forEach(function (x) {
          var cur = x.tags || [];
          add.forEach(function (tg) { if (cur.indexOf(tg) < 0) cur.push(tg); });
          x.tags = cur;
          x.updatedAt = Date.now();
        });
        return R.saveMany('trips', rows).then(function () {
          UI.toast('已为 ' + rows.length + ' 次旅行添加标签');
          exitBatch();
        });
      }
    });
  }

  function batchStatus() {
    var ids = batchIds();
    if (!ids.length) { UI.toast('先选择旅行', 'warn'); return; }
    STJ.form.open({
      title: '批量修改状态（' + ids.length + ' 次旅行）',
      fields: [{ key: 'status', label: '新状态', type: 'select', options: E.tripStatus, required: true }],
      value: { status: '已完成' },
      onSubmit: function (v) {
        var rows = ids.map(function (id) { return R.get('trips', id); }).filter(Boolean);
        rows.forEach(function (t) { t.status = v.status; });
        return R.saveMany('trips', rows).then(function () {
          UI.toast('已改为「' + v.status + '」');
          exitBatch();
        });
      }
    });
  }

  function batchExport() {
    var ids = batchIds();
    if (!ids.length) { UI.toast('先选择旅行', 'warn'); return; }
    if (ids.length > 1) { UI.toast('一次只能导出一个旅行包，请只选一个', 'warn', 3600); return; }
    STJ.backupPageUI.doExport('zip', 'trip', ids[0]);
  }

  function batchDelete() {
    var ids = batchIds();
    if (!ids.length) { UI.toast('先选择旅行', 'warn'); return; }
    UI.dialog({
      title: '批量删除',
      html: '<p class="small muted">将删除 ' + ids.length + ' 次旅行及其全部关联记录。' +
        '内容会进入回收站，30 天内可恢复。</p>',
      okText: '删除', danger: true
    }).then(function (ok) {
      if (!ok) return;
      ids.reduce(function (p, id) {
        return p.then(function () { return R.removeTripCascade(id, true); });
      }, Promise.resolve()).then(function () {
        UI.toast('已删除 ' + ids.length + ' 次旅行');
        exitBatch();
      });
    });
  }

  /* ============================ 复制 / 归档 ============================ */
  function duplicateTrip(trip) {
    var html = '<p class="small muted">复制「' + U.esc(trip.title) + '」的结构，用于复用历史方案。</p>' +
      '<div class="mt12">' +
      '<label class="checkrow" data-opt="itinerary"><span class="checkbox on">' + STJ.icon('check', 14) + '</span>' +
      '<span class="ck-label">包含每日行程</span></label>' +
      '<label class="checkrow" data-opt="packing"><span class="checkbox on">' + STJ.icon('check', 14) + '</span>' +
      '<span class="ck-label">包含行李清单</span></label>' +
      '<label class="checkrow" data-opt="todos"><span class="checkbox">' + STJ.icon('check', 14) + '</span>' +
      '<span class="ck-label">包含待办事项</span></label>' +
      '<label class="checkrow" data-opt="budget"><span class="checkbox on">' + STJ.icon('check', 14) + '</span>' +
      '<span class="ck-label">包含预算设置</span></label>' +
      '</div>' +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>费用、日记、照片与订单属于一次性数据，<b>默认不复制</b>。</div></div>' +
      '<div class="field mt12"><label class="field-label">新旅行出发日期</label>' +
      '<input class="input" type="date" id="dupStart" value="' + U.dateStr(U.addDays(U.todayStr(), 30)) + '"></div>';

    var opts = { itinerary: true, packing: true, todos: false, budget: true };

    var sh = UI.sheet({
      title: '复制旅行计划', body: html,
      footer: [
        { label: '取消', cls: 'ghost', onClick: function () { sh.close(); } },
        { label: '复制', cls: 'primary', icon: 'copy', onClick: doCopy }
      ]
    });

    sh.body.addEventListener('click', function (e) {
      var row = e.target.closest('[data-opt]');
      if (!row) return;
      var k = row.getAttribute('data-opt');
      opts[k] = !opts[k];
      row.classList.toggle('on', opts[k]);
      row.querySelector('.checkbox').classList.toggle('on', opts[k]);
    });

    function doCopy() {
      var newStart = sh.body.querySelector('#dupStart').value || U.todayStr();
      var shift = U.diffDays(trip.startDate, newStart);
      var newTripId = U.uid('trip');
      var bundle = {};

      var nt = Object.assign({}, trip, {
        id: newTripId, title: trip.title + '（副本）',
        startDate: newStart,
        endDate: U.dateStr(U.addDays(trip.endDate, shift)),
        status: '规划中', archived: false,
        createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
      });
      bundle.trips = [nt];

      if (opts.itinerary) {
        bundle.itinerary = R.byTrip('itinerary', trip.id).map(function (i) {
          return Object.assign({}, i, {
            id: U.uid('it'), tripId: newTripId,
            date: U.dateStr(U.addDays(i.date, shift)),
            createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
          });
        });
        bundle.trip_days = [];
      }
      if (opts.packing) {
        bundle.packing_list = R.byTrip('packing_list', trip.id).map(function (p) {
          return Object.assign({}, p, {
            id: U.uid('pk'), tripId: newTripId, done: false,
            createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
          });
        });
      }
      if (opts.todos) {
        bundle.todos = R.byTrip('todos', trip.id).map(function (t) {
          return Object.assign({}, t, {
            id: U.uid('td'), tripId: newTripId, done: false,
            dueDate: t.dueDate ? U.dateStr(U.addDays(t.dueDate, shift)) : '',
            createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
          });
        });
      }
      if (opts.budget) {
        var bg = A.tripBudget(trip.id);
        if (bg) {
          bundle.budgets = [Object.assign({}, bg, {
            id: U.uid('bg'), tripId: newTripId,
            createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
          })];
        }
      }

      R.saveBundle(bundle, '复制旅行').then(function () {
        return A.ensureTripDays(nt);
      }).then(function () {
        sh.close();
        UI.toast('已复制为「' + nt.title + '」');
        STJ.router.go('trip/' + newTripId);
      });
    }
  }

  function toggleArchive(trip) {
    trip.archived = !trip.archived;
    if (trip.archived && trip.status !== '已完成') trip.status = '已完成';
    return R.save('trips', trip, { undoLabel: trip.archived ? '归档旅行' : '取消归档' }).then(function () {
      UI.toast(trip.archived ? '已归档' : '已取消归档');
      STJ.router.render();
    });
  }

  /* ============================ 导出给其他模块 ============================ */
  STJ.views = STJ.views || {};
  STJ.views.tripCard = tripCard;

  STJ.pages.newTripForm = function () { return openForm(null); };
  STJ.tripsUI = {
    openForm: openForm, removeTrip: removeTrip, duplicateTrip: duplicateTrip,
    toggleArchive: toggleArchive, tripCard: tripCard,
    fields: tripFields, mountDestEditor: mountDestEditor
  };
})(window);
