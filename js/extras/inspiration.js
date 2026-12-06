/* ============================================================================
   extras/inspiration.js · 灵感池（v47 保留模块）
   定位：还没决定去哪时的念头收集器。落到 favorites 仓库 type=inspiration，
        成熟后可以一键转成旅行或地点，符合说明书 22.6「内容扩展」的允许范围。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  function all() { return R.filter('favorites', function (f) { return f.type === 'inspiration'; }); }

  function openForm(rec) {
    var isNew = !rec;
    STJ.form.open({
      title: isNew ? '记一个念头' : '编辑灵感',
      fields: [
        { key: 'name', label: '想去的地方 / 想做的事', required: true, span: 2, placeholder: '如：冬天去北海道看流冰' },
        { key: 'note', label: '为什么想去', type: 'textarea', span: 2, rows: 3 },
        { key: 'place', label: '地点', placeholder: '城市 / 具体地点' },
        { key: 'costMajor', label: '预计花费', type: 'number', min: 0, step: 'any' },
        { key: 'currency', label: '币种', type: 'select', options: U.curOptions() },
        { key: 'tags', label: '标签', type: 'tags', span: 2, placeholder: '如：冬季，亲子，摄影' },
        { key: 'priority', label: '心动程度', type: 'rating' },
        { key: 'files', label: '图片（可多张）', type: 'file', multiple: true, accept: 'image/*', span: 2 }
      ],
      value: rec ? Object.assign({}, rec, { costMajor: U.toMajor(rec.costMinor || 0, rec.currency || 'CNY') })
        : { priority: 0, currency: STJ.currency.base() },
      extraHtml: rec ? STJ.attach.listHtml('favorites', rec.id, { label: '已有图片' }) : '',
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('favorites', rec.id, { undoLabel: '删除灵感' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      onSubmit: function (v, files) {
        var out = Object.assign({}, rec || {}, {
          type: 'inspiration', targetId: null,
          name: v.name.trim(), note: v.note || '',
          place: v.place || '',
          costMinor: U.toMinor(v.costMajor || 0, v.currency || 'CNY'),
          currency: v.currency || 'CNY',
          tags: v.tags || [], priority: Number(v.priority) || 0
        });
        if (!out.id) { out.id = U.uid('ins'); out.createdAt = Date.now(); }
        return R.save('favorites', out, { undoLabel: isNew ? '记录灵感' : '编辑灵感' }).then(function () {
          return STJ.attach.saveFiles('favorites', out.id, files && files.files, 'image');
        }).then(function () {
          UI.toast('已保存'); STJ.router.render();
        });
      }
    });
  }

  /** 批量把灵感加到某个旅行某一天；加完从灵感池移除（进回收站，可撤销） */
  function bulkToTrip(preselect) {
    var items = all();
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    if (!trips.length) { UI.toast('先建一次旅行', 'warn'); return; }

    var html = '<div class="field"><label class="field-label">加到哪次旅行</label>' +
      '<select class="select" id="insTrip">' + trips.map(function (t) {
        return '<option value="' + U.attr(t.id) + '">' + U.esc(t.title) + '（' + U.fmtDate(t.startDate, 'ymd') + '）</option>';
      }).join('') + '</select></div>' +
      '<div class="field mt8"><label class="field-label">哪一天</label>' +
      '<select class="select" id="insDay"></select></div>' +
      '<div class="field-label mt12">选择灵感（可多选）</div>' +
      '<div class="card tight">' + items.map(function (f) {
        return '<label class="checkrow' + (f.id === preselect ? ' on' : '') + '" data-ins-pick="' + U.attr(f.id) + '">' +
          '<span class="checkbox' + (f.id === preselect ? ' on' : '') + '">' + STJ.icon('check', 13) + '</span>' +
          '<span class="ck-label grow">' + U.esc(f.name) +
          (f.place ? ' <span class="tiny dim">' + U.esc(f.place) + '</span>' : '') + '</span></label>';
      }).join('') + '</div>' +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>加入后这些灵感会从灵感池移除（可在回收站恢复）；生成的是「未开始」的行程条目。</div></div>';

    var sh = UI.sheet({
      title: '加到旅行行程', body: html,
      footer: [
        { label: '取消', cls: 'ghost', onClick: function (b, s2) { s2.close(); } },
        { label: '加入', cls: 'primary', onClick: function () { commit(); } }
      ]
    });

    var picked = {};
    if (preselect) picked[preselect] = 1;

    function fillDays() {
      var tid = sh.body.querySelector('#insTrip').value;
      var trip = R.get('trips', tid);
      var days = trip ? STJ.itineraryUI.daysOf(trip) : [];
      sh.body.querySelector('#insDay').innerHTML = days.map(function (d, i) {
        return '<option value="' + U.attr(d.date) + '">D' + (i + 1) + ' · ' + U.fmtDate(d.date, 'mdw') + '</option>';
      }).join('');
    }
    fillDays();
    sh.body.querySelector('#insTrip').addEventListener('change', fillDays);

    sh.body.addEventListener('click', function (e) {
      var row = e.target.closest('[data-ins-pick]');
      if (!row) return;
      e.preventDefault();
      var id = row.getAttribute('data-ins-pick');
      picked[id] = !picked[id];
      row.classList.toggle('on', !!picked[id]);
      row.querySelector('.checkbox').classList.toggle('on', !!picked[id]);
    });

    function commit() {
      var tid = sh.body.querySelector('#insTrip').value;
      var date = sh.body.querySelector('#insDay').value;
      var trip = R.get('trips', tid);
      var ids = Object.keys(picked).filter(function (k) { return picked[k]; });
      if (!trip || !date) { UI.toast('选择旅行与日期', 'warn'); return; }
      if (!ids.length) { UI.toast('至少选一个灵感', 'warn'); return; }
      sh.close();
      var base = R.byTrip('itinerary', trip.id).filter(function (i) { return i.date === date; }).length;
      var rows = ids.map(function (id, k) {
        var f = R.get('favorites', id);
        if (!f) return null;
        return {
          id: U.uid('it'), tripId: trip.id, date: date, order: (base + k + 1) * 10,
          title: f.name, type: '景点', status: '未开始',
          placeName: f.place || '', notes: f.note || '',
          estCost: f.costMinor || 0, currency: f.currency || trip.currency || 'CNY',
          createdAt: Date.now()
        };
      }).filter(Boolean);
      R.saveMany('itinerary', rows).then(function () {
        return ids.reduce(function (p2, id) {
          return p2.then(function () { return R.remove('favorites', id, { undoLabel: '灵感加入行程' }); });
        }, Promise.resolve());
      }).then(function () {
        UI.toast('已加入 ' + rows.length + ' 条到 ' + U.fmtDate(date, 'md'));
        STJ.router.render();
      });
    }
  }

  function toTrip(rec) {
    STJ.pages.newTripForm();
    setTimeout(function () {
      UI.toast('新建旅行时把「' + rec.name + '」填进名称或目的地', '', 4600);
    }, 400);
  }

  STJ.pages.inspiration = function () {
    var list = all().slice().sort(function (a, b) {
      return (b.priority || 0) - (a.priority || 0) || (b.createdAt || 0) - (a.createdAt || 0);
    });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>灵感池</h1><p>' + list.length + ' 个念头，慢慢挑</p></div>' +
      (list.length ? '<div class="grid g2">' + list.map(function (f) {
        var insImgs = R.filter('attachments', function (a) {
          return a.ownerType === 'favorites' && a.ownerId === f.id && STJ.attach.isImage(a);
        });
        return '<article class="card link" data-ins="' + U.attr(f.id) + '">' +
          (insImgs.length ? '<img class="ins-cover" data-ins-img="' + U.attr(insImgs[0].id) + '" alt="">' : '') +
          '<div class="row" style="gap:6px;margin-bottom:6px">' +
          (f.priority ? '<span style="color:var(--gold);font-size:12px">' + '★'.repeat(f.priority) + '</span>' : '') +
          '<span class="spacer"></span>' +
          '<span class="tiny dim">' + U.fmtDate(new Date(f.createdAt), 'ymd') + '</span></div>' +
          '<h3 style="font-size:15px">' + U.esc(f.name) + '</h3>' +
          (f.place || f.costMinor ? '<div class="tiny dim mt8">' +
            (f.place ? U.esc(f.place) : '') +
            (f.costMinor ? (f.place ? ' · ' : '') + U.fmtMinor(f.costMinor, f.currency) : '') + '</div>' : '') +
          (f.note ? '<p class="small muted mt8" style="line-height:1.6">' + U.esc(U.truncate(f.note, 70)) + '</p>' : '') +
          ((f.tags || []).length ? '<div class="row wrap mt8" style="gap:5px">' +
            f.tags.map(function (t) { return '<span class="tag">' + U.esc(t) + '</span>'; }).join('') + '</div>' : '') +
          '<button class="btn xs soft mt8" data-ins-add="' + U.attr(f.id) + '">' + STJ.icon('plus', 12) + '加到旅行行程</button>' +
          '</article>';
      }).join('') + '</div>' : UI.empty({
        icon: 'sparkle', title: '灵感池是空的',
        text: '看到一张照片、听朋友提过一个地方，先记下来，等有空再变成真正的旅行。',
        actions: [{ label: '记第一个念头', icon: 'plus', cls: 'primary', onClick: function () { openForm(null); } }]
      })) +
      '<div style="height:70px"></div></div>';

    return {
      title: '灵感池', back: true, html: html,
      actions: '<button class="tb-btn" data-add aria-label="新增灵感">' + STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        Array.prototype.forEach.call(root.querySelectorAll('[data-ins-img]'), function (img) {
          R.attachmentUrl(img.getAttribute('data-ins-img')).then(function (u) { if (u) img.src = u; });
        });
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-add]')) { openForm(null); return; }
          var addBtn = e.target.closest('[data-ins-add]');
          if (addBtn) {
            e.stopPropagation();
            bulkToTrip(addBtn.getAttribute('data-ins-add'));
            return;
          }
          var el = e.target.closest('[data-ins]');
          if (!el) return;
          var rec = R.get('favorites', el.getAttribute('data-ins'));
          if (!rec) return;
          UI.sheet({
            title: rec.name,
            body: (rec.note ? '<p class="small muted" style="line-height:1.8">' + U.esc(rec.note) + '</p>' : '<div class="tiny dim">没有更多说明</div>') +
              ((rec.tags || []).length ? '<div class="row wrap mt12" style="gap:6px">' +
                rec.tags.map(function (t) { return '<span class="tag">' + U.esc(t) + '</span>'; }).join('') + '</div>' : ''),
            footer: [
              { label: '删除', cls: 'danger', onClick: function (b, s) {
                s.close();
                R.remove('favorites', rec.id, { undoLabel: '删除灵感' }).then(function () {
                  UI.toast('已删除'); STJ.router.render();
                });
              } },
              { label: '编辑', cls: '', onClick: function (b, s) { s.close(); openForm(rec); } },
              { label: '变成旅行', cls: 'primary', onClick: function (b, s) { s.close(); toTrip(rec); } }
            ]
          });
        });
      }
    };
  };
})(window);
