/* ============================================================================
   extras/checkins.js · 美食打卡 / 手信清单（旅行内的二级模块）
   v62：改成顶部「美食 / 手信」分页，点哪个显示哪个；数据仍在 x_checkins。
   ========================================================================== */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  var KINDS = [
    { k: '美食', icon: 'star', tone: 'gold', label: '美食', desc: '吃过的、想再去的' },
    { k: '手信', icon: 'wallet', tone: 'warn', label: '手信', desc: '买什么、送给谁' }
  ];
  var CK_TAB = '美食';

  function list(tripId, kind) {
    return R.byTrip('x_checkins', tripId).filter(function (c) { return c.kind === kind; });
  }

  function imagesOf(id) {
    return R.filter('attachments', function (a) {
      return a.ownerType === 'x_checkins' && a.ownerId === id && STJ.attach.isImage(a);
    });
  }

  function openForm(trip, rec, kind) {
    var isNew = !rec;
    STJ.form.open({
      title: (isNew ? '新增' : '编辑') + (kind === '美食' ? '打卡' : '手信'),
      fields: [
        { key: 'name', label: '名称', required: true, span: 2,
          placeholder: kind === '美食' ? '如：一兰拉面 本店' : '如：白色恋人饼干' },
        { key: 'date', label: '日期', type: 'date' },
        { key: 'rating', label: '评分', type: 'rating' },
        { key: 'place', label: '地点', placeholder: kind === '美食' ? '店名 / 市场' : '在哪买的' },
        { key: 'costMajor', label: '花费', type: 'number', min: 0, step: 'any' },
        { key: 'currency', label: '币种', type: 'select', options: U.curOptions() },
        { key: 'note', label: '备注', type: 'textarea', span: 2, rows: 3,
          placeholder: kind === '美食' ? '点了什么、好不好吃' : '买给谁、几份' },
        { key: 'files', label: '图片（可多张）', type: 'file', multiple: true, accept: 'image/*', span: 2 }
      ],
      value: rec ? Object.assign({}, rec, { costMajor: U.toMajor(rec.costMinor || 0, rec.currency || 'CNY') })
        : { date: U.todayStr(), currency: trip.currency || 'CNY', rating: 0 },
      extraHtml: rec ? STJ.attach.listHtml('x_checkins', rec.id, { label: '已有图片' }) : '',
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('x_checkins', rec.id, { undoLabel: '删除记录' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      onSubmit: function (v, files) {
        var out = Object.assign({}, rec || {}, {
          tripId: trip.id, kind: kind,
          name: v.name.trim(), date: v.date || U.todayStr(),
          rating: Number(v.rating) || 0,
          place: v.place || '',
          costMinor: U.toMinor(v.costMajor || 0, v.currency || 'CNY'),
          currency: v.currency || 'CNY',
          note: v.note || ''
        });
        if (!out.id) { out.id = U.uid('ck'); out.createdAt = Date.now(); }
        return R.save('x_checkins', out, { undoLabel: isNew ? '新增记录' : '编辑记录' }).then(function () {
          return STJ.attach.saveFiles('x_checkins', out.id, files && files.files, 'image');
        }).then(function () {
          UI.toast('已保存'); STJ.router.render();
        });
      }
    });
  }

  function tabBar() {
    return '<div class="seg mb12">' + KINDS.map(function (m) {
      return '<button class="' + (CK_TAB === m.k ? 'on' : '') + '" data-ck-tab="' + m.k + '">' +
        m.label + '</button>';
    }).join('') + '</div>';
  }

  function listHtml(trip, meta) {
    var items = list(trip.id, meta.k);
    var total = items.reduce(function (s, c) { return s + (c.costMinor || 0); }, 0);
    return '<div class="small muted mb8">' + meta.desc +
      (items.length ? ' · ' + items.length + ' 条' + (total ? ' · ' + U.fmtMinor(total, trip.currency || 'CNY') : '') : '') +
      '</div>' +
      '<div class="card tight">' +
      (items.length ? items.map(function (c) {
        var imgs = imagesOf(c.id);
        return '<div class="item ck-row" data-ck="' + U.attr(c.id) + '">' +
          (imgs.length
            ? '<img class="ck-thumb" data-ck-img="' + U.attr(imgs[0].id) + '" alt="">'
            : '<span class="item-ico" data-tone="' + meta.tone + '">' + STJ.icon(meta.icon, 18) + '</span>') +
          '<span class="item-main"><span class="item-title">' + U.esc(c.name) +
          (c.rating ? ' <span class="gold tiny">' + '★'.repeat(c.rating) + '</span>' : '') + '</span>' +
          '<span class="item-sub">' +
          (c.date ? '<span>' + U.fmtDate(c.date, 'md') + '</span>' : '') +
          (c.place ? '<span>' + U.esc(c.place) + '</span>' : '') +
          (c.note ? '<span>' + U.esc(U.truncate(c.note, 22)) + '</span>' : '') +
          (imgs.length > 1 ? '<span>' + imgs.length + ' 图</span>' : '') +
          '</span></span>' +
          (c.costMinor ? '<span class="item-side gold tiny">' + U.fmtMinor(c.costMinor, c.currency) + '</span>' : '') +
          '</div>';
      }).join('') : '<div class="tiny dim" style="padding:12px 2px">还没有' + meta.label +
        '记录。' + (meta.k === '美食' ? '吃到好吃的随手记一笔。' : '要买的东西列清楚，不会漏。') + '</div>') +
      '</div>';
  }

  function bodyHtml(trip) {
    var meta = KINDS.filter(function (m) { return m.k === CK_TAB; })[0] || KINDS[0];
    return tabBar() + listHtml(trip, meta);
  }

  /** 渲染后填充图片（extras 比 router 先装载，这里等 DOM 就绪再注册） */
  function registerPaint() {
    if (!STJ.router || !STJ.router.afterRender) return;
    STJ.router.afterRender(function (root) {
      Array.prototype.forEach.call(root.querySelectorAll('[data-ck-img]'), function (img) {
        var id = img.getAttribute('data-ck-img');
        R.attachmentUrl(id).then(function (u) { if (u) img.src = u; });
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', registerPaint);
  else registerPaint();

  /* 文档级委托：旅行分区里没有独立 mount，这里统一接住 */
  document.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-ck-tab]');
    if (tab) {
      CK_TAB = tab.getAttribute('data-ck-tab');
      STJ.router.render();
      return;
    }
    var add = e.target.closest('[data-ck-add]');
    if (add) {
      var id = add.getAttribute('data-trip');
      if (!id) {
        var m = (location.hash.match(/#\/trip\/([^\/]+)/) || [])[1];
        if (m) id = m;
      }
      var trip = id ? R.get('trips', id) : A.currentTrip();
      if (!trip) { UI.toast('先打开一次旅行', 'warn'); return; }
      openForm(trip, null, add.getAttribute('data-ck-add') || CK_TAB);
      return;
    }
    var row = e.target.closest('[data-ck]');
    if (row) {
      var rec = R.get('x_checkins', row.getAttribute('data-ck'));
      if (rec) {
        var t = R.get('trips', rec.tripId);
        if (t) openForm(t, rec, rec.kind);
      }
    }
  });

  /* 旅行内的「美食与手信」分区 */
  STJ.tripSection('checkins', function (trip) {
    var n = R.byTrip('x_checkins', trip.id).length;
    return STJ.sectionShell(trip, '美食与手信', n + ' 条记录',
      '<button class="btn sm primary" data-ck-add="' + CK_TAB + '" data-trip="' + U.attr(trip.id) + '">' +
      STJ.icon('plus', 15) + '新增</button>', bodyHtml(trip));
  });

  /* 独立页面（兼容旧入口） */
  STJ.pages.checkins = function (ctx) {
    var trip = ctx.params.tripId ? R.get('trips', ctx.params.tripId) : A.currentTrip();
    if (!trip) {
      return {
        title: '美食与手信', back: true,
        html: '<div class="page">' + UI.empty({
          icon: 'star', title: '还没有旅行',
          text: '美食打卡与手信清单属于某一次旅行，先在旅行里打开。'
        }) + '</div>'
      };
    }
    return {
      title: '美食与手信', back: true,
      html: '<div class="page"><div class="page-head"><h1>美食与手信</h1>' +
        '<p>' + U.esc(trip.title) + '</p></div>' + bodyHtml(trip) +
        '<div style="height:60px"></div></div>'
    };
  };
})(window);
