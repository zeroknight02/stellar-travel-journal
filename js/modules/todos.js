/* ============================================================================
   modules/todos.js · 待办事项
   说明书 16.3：与行李清单区分——清单管「带什么」，待办管「做什么」；
                支持名称/所属旅行/截止日期/优先级/完成状态/备注；
                按未完成、已完成、截止时间筛选，逾期项高亮。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  var FILTER = 'open';

  var PRESETS = ['购买机票', '预订酒店', '办理签证', '购买保险', '确认接送',
    '兑换货币', '检查证件', '下载离线地图', '整理行李', '确认订单', '旅行后整理照片'];

  function fields(trips, fixedTripId) {
    return [
      { key: 'title', label: '待办内容', required: true, span: 2, placeholder: '如：确认接送机时间' },
      {
        key: 'tripId', label: '所属旅行', type: 'select',
        options: [{ value: '', label: '不归属某次旅行' }].concat(trips.map(function (t) {
          return { value: t.id, label: t.title };
        })),
        disabled: !!fixedTripId
      },
      { key: 'dueDate', label: '截止日期', type: 'date' },
      { key: 'priority', label: '优先级', type: 'select', options: E.priority },
      { key: 'notes', label: '备注', type: 'textarea', span: 2, rows: 2 }
    ];
  }

  function openForm(rec, fixedTripId) {
    var isNew = !rec;
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    STJ.form.open({
      title: isNew ? '新增待办' : '编辑待办',
      fields: fields(trips, fixedTripId),
      value: rec ? Object.assign({}, rec) : { tripId: fixedTripId || '', priority: '中' },
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('todos', rec.id, { undoLabel: '删除待办' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      extraHtml: isNew ? '<div class="field"><label class="field-label">常用待办（点一下填入）</label>' +
        '<div class="row wrap" style="gap:6px">' + PRESETS.map(function (p) {
          return '<button type="button" class="chip" data-preset="' + U.attr(p) + '">' + p + '</button>';
        }).join('') + '</div></div>' : '',
      afterRender: function (root) {
        root.addEventListener('click', function (e) {
          var p = e.target.closest('[data-preset]');
          if (!p) return;
          var inp = root.querySelector('[data-k="title"]');
          if (inp) { inp.value = p.getAttribute('data-preset'); inp.dispatchEvent(new Event('input', { bubbles: true })); }
        });
      },
      onSubmit: function (v) {
        var out = Object.assign({}, rec || {}, {
          tripId: v.tripId || null,
          title: v.title.trim(),
          dueDate: v.dueDate || '',
          priority: v.priority || '中',
          done: rec ? !!rec.done : false,
          doneAt: rec ? rec.doneAt : null,
          notes: v.notes || ''
        });
        if (!out.id) { out.id = U.uid('td'); out.createdAt = Date.now(); }
        return R.save('todos', out, { undoLabel: isNew ? '新增待办' : '编辑待办' }).then(function () {
          STJ.router.render();
        });
      }
    });
  }

  function toggle(rec) {
    rec.done = !rec.done;
    rec.doneAt = rec.done ? Date.now() : null;
    return R.save('todos', rec, { undoLabel: rec.done ? '完成待办' : '取消完成', silent: true });
  }

  function row(rec, showTrip) {
    var overdue = !rec.done && rec.dueDate && rec.dueDate < U.todayStr();
    var trip = showTrip && rec.tripId ? R.get('trips', rec.tripId) : null;
    return '<div class="checkrow' + (rec.done ? ' on' : '') + '" data-td="' + U.attr(rec.id) + '">' +
      '<span class="checkbox' + (rec.done ? ' on' : '') + '">' + STJ.icon('check', 14) + '</span>' +
      '<span class="ck-label grow">' + U.esc(rec.title) +
      (trip ? ' <span class="tag">' + U.esc(U.truncate(trip.title, 10)) + '</span>' : '') +
      '</span>' +
      (rec.dueDate ? '<span class="tiny ' + (overdue ? 'err' : 'dim') + '">' +
        (overdue ? '逾期 ' : '') + U.fmtDate(rec.dueDate, 'md') + '</span>' : '') +
      '<span class="badge" data-tone="' + (STJ.schema.TONE[rec.priority] || 'muted') + '">' + U.esc(rec.priority) + '</span>' +
      '</div>';
  }

  function listBlock(list, emptyText) {
    if (!list.length) return '<div class="card flat"><div class="tiny dim">' + emptyText + '</div></div>';
    var overdue = list.filter(function (t) { return !t.done && t.dueDate && t.dueDate < U.todayStr(); });
    var rest = list.filter(function (t) { return overdue.indexOf(t) < 0; });
    var html = '';
    if (overdue.length) {
      html += '<div class="card mb12" style="border-color:rgba(239,115,125,.42)">' +
        '<div class="card-h"><h3 style="color:var(--err)">已逾期</h3>' +
        '<div class="h-act"><span class="badge" data-tone="err">' + overdue.length + '</span></div></div>' +
        overdue.map(function (t) { return row(t, true); }).join('') + '</div>';
    }
    if (rest.length) {
      html += '<div class="card">' + rest.map(function (t) { return row(t, true); }).join('') + '</div>';
    }
    return html;
  }

  function sortTodos(list) {
    return list.slice().sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      var order = { '高': 0, '中': 1, '低': 2 };
      return (order[a.priority] || 1) - (order[b.priority] || 1);
    });
  }

  /* ---------------- 旅行分区 ---------------- */
  STJ.tripSection('todos', function (trip) {
    var list = sortTodos(R.byTrip('todos', trip.id));
    var openList = list.filter(function (t) { return !t.done; });
    var doneList = list.filter(function (t) { return t.done; });

    var body = list.length
      ? listBlock(openList, '这次旅行的待办都完成了') +
      (doneList.length ? '<div class="section"><div class="section-h"><h2>已完成 ' +
        doneList.length + '</h2></div><div class="card">' +
        doneList.map(function (t) { return row(t, false); }).join('') + '</div></div>' : '')
      : UI.empty({
        icon: 'tasks', title: '还没有待办',
        text: '办签证、订酒店、确认接送……把要做的事记下来，就不会临出发才想起。',
        actions: [{ label: '加一条待办', icon: 'plus', cls: 'primary', onClick: function () { openForm(null, trip.id); } }]
      });

    var out = STJ.sectionShell(trip, '待办事项', null,
      '<button class="btn sm primary" data-add>' + STJ.icon('plus', 15) + '添加</button>', body);

    var oldMount = out.mount;
    out.mount = function (root, ctx) {
      root.addEventListener('click', function (e) {
        if (e.target.closest('[data-add]')) { openForm(null, trip.id); return; }
        var t = e.target.closest('[data-td]');
        if (t) {
          var rec = R.get('todos', t.getAttribute('data-td'));
          if (rec) toggle(rec).then(function () { STJ.router.render(); });
        }
      });
      if (oldMount) oldMount(root, ctx);
    };
    return out;
  });

  /* ---------------- 全局待办 ---------------- */
  STJ.pages.todos = function (ctx) {
    var tripId = ctx.params.tripId || '';
    var all = tripId ? R.byTrip('todos', tripId) : R.all('todos');
    var list = sortTodos(all);
    var openList = list.filter(function (t) { return !t.done; });
    var doneList = list.filter(function (t) { return t.done; });

    var shown = FILTER === 'open' ? openList : FILTER === 'done' ? doneList : list;

    var html = '<div class="page">' +
      '<div class="page-head"><h1>待办事项</h1><p>' + openList.length + ' 项未完成 · ' +
      doneList.length + ' 项已完成</p></div>' +
      '<div class="seg mb12">' +
      '<button class="' + (FILTER === 'open' ? 'on' : '') + '" data-f="open">未完成</button>' +
      '<button class="' + (FILTER === 'done' ? 'on' : '') + '" data-f="done">已完成</button>' +
      '<button class="' + (FILTER === 'all' ? 'on' : '') + '" data-f="all">全部</button>' +
      '</div>' +
      (shown.length ? listBlock(shown, '没有待办') : UI.empty({
        icon: 'tasks', title: FILTER === 'done' ? '还没有完成的待办' : '没有未完成的待办',
        text: '旅行前中后的任务都可以记在这里。',
        actions: [{ label: '新增待办', icon: 'plus', cls: 'primary', onClick: function () { openForm(null); } }]
      })) +
      '<div style="height:70px"></div></div>';

    return {
      title: '待办事项', back: true, html: html,
      actions: '<button class="tb-btn" data-add aria-label="新增待办">' + STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var f = e.target.closest('[data-f]');
          if (f) { FILTER = f.getAttribute('data-f'); STJ.router.render(); return; }
          if (e.target.closest('[data-add]')) { openForm(null, tripId); return; }
          var t = e.target.closest('[data-td]');
          if (t) {
            var rec = R.get('todos', t.getAttribute('data-td'));
            if (rec) toggle(rec).then(function () { STJ.router.render(); });
          }
        });
      }
    };
  };

  STJ.todosUI = { openForm: openForm, create: function (trip) { return openForm(null, trip ? trip.id : null); }, toggle: toggle };
})(window);
