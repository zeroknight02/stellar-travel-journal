/* ============================================================================
   modules/bookings.js · 订单与票据
   说明书 13.1 类型；13.2 字段；13.3 九种状态且变更必须留痕；
   13.4 关键时间提醒以「应用内提醒列表」为可靠基础，并提供 ICS 导出替代方案。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  function fields(trip) {
    return [
      { key: 'title', label: '订单名称', required: true, span: 2, placeholder: '如：12/03 京都 → 大阪 新干线' },
      { key: 'type', label: '订单类型', type: 'select', options: E.bookingType },
      { key: 'platform', label: '预订平台', placeholder: '携程 / 飞猪 / 官网' },
      { key: 'no', label: '订单编号', required: true, placeholder: '用于核对' },
      { key: 'bookDate', label: '预订日期', type: 'date' },
      { key: 'useDate', label: '使用日期', type: 'date' },
      { key: 'useTime', label: '使用时间', type: 'time' },
      { key: 'amountMajor', label: '订单金额', type: 'number', min: 0, step: 'any' },
      { key: 'currency', label: '币种', type: 'select', options: U.curOptions() },
      { key: 'payStatus', label: '支付状态', type: 'select', options: E.payStatusFull },
      { key: 'status', label: '订单状态', type: 'select', options: E.bookingStatus },
      { key: 'refundStatus', label: '退款状态', type: 'select', options: ['无', '申请中', '已退'] },
      { key: 'cancelDeadline', label: '取消截止日期', type: 'date' },
      { key: 'payDeadline', label: '付款截止日期', type: 'date' },
      { key: 'phone', label: '客服电话', type: 'tel' },
      { key: 'url', label: '订单网址', span: 2, placeholder: '订单详情页链接' },
      { key: 'linked', label: '关联对象', type: 'select', span: 2,
        options: [{ value: '', label: '不关联' }].concat(
          R.byTrip('transport', trip.id).map(function (t) {
            return { value: 'transport:' + t.id, label: '交通 · ' + (t.title || t.no || '未命名') };
          }),
          R.byTrip('accommodations', trip.id).map(function (a) {
            return { value: 'accommodations:' + a.id, label: '住宿 · ' + (a.name || '未命名') };
          }),
          R.byTrip('itinerary', trip.id).map(function (i) {
            return { value: 'itinerary:' + i.id, label: '行程 · ' + (i.title || '未命名') };
          })
        ) },
      { key: 'files', label: '订单截图 / 电子凭证', type: 'file', multiple: true,
        accept: 'image/*,.pdf', span: 2, hint: '可多选；单文件不超过 12MB' },
      { key: 'note', label: '备注', type: 'textarea', span: 2, rows: 2 }
    ];
  }

  function openForm(trip, rec) {
    var isNew = !rec;
    var value = rec ? Object.assign({}, rec) : {
      type: '景点门票', status: '待预订', payStatus: '未付', refundStatus: '无',
      currency: trip.currency || 'CNY', bookDate: U.todayStr()
    };
    if (rec && rec.amountMinor != null) value.amountMajor = U.toMajor(rec.amountMinor, rec.currency);
    if (rec && rec.linkedType && rec.linkedId) value.linked = rec.linkedType + ':' + rec.linkedId;

    STJ.form.open({
      title: isNew ? '新增订单' : '编辑订单',
      fields: fields(trip),
      value: value,
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('bookings', rec.id, { undoLabel: '删除订单' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      extraHtml: rec ? STJ.attach.listHtml('bookings', rec.id, { label: '已有凭证' }) : '',
      onSubmit: function (v, files) {
        var link = String(v.linked || '').split(':');
        var out = Object.assign({}, rec || {}, {
          tripId: trip.id,
          title: v.title.trim(), type: v.type || '其他',
          platform: v.platform || '', no: v.no.trim(),
          bookDate: v.bookDate || '', useDate: v.useDate || '', useTime: v.useTime || '',
          amountMinor: U.toMinor(v.amountMajor || 0, v.currency || 'CNY'),
          currency: v.currency || 'CNY',
          payStatus: v.payStatus || '未付',
          status: v.status || '待预订',
          refundStatus: v.refundStatus || '无',
          cancelDeadline: v.cancelDeadline || '', payDeadline: v.payDeadline || '',
          phone: v.phone || '', url: v.url || '', note: v.note || '',
          linkedType: link[0] || '', linkedId: link[1] || ''
        });
        if (!out.id) {
          out.id = U.uid('bk');
          out.createdAt = Date.now();
          out.history = [{ at: Date.now(), by: '本人', via: '新建', from: '', to: out.status }];
        } else if (rec.status !== out.status) {
          out.history = (rec.history || []).concat([{
            at: Date.now(), by: '本人', via: '手动修改', from: rec.status, to: out.status
          }]);
        }
        var becamePaid = out.payStatus === '已付' && (!rec || rec.payStatus !== '已付');
        return R.save('bookings', out, { undoLabel: isNew ? '新增订单' : '编辑订单' }).then(function () {
          return STJ.attach.saveFiles('bookings', out.id, files && files.files, 'voucher');
        }).then(function () {
          UI.toast(isNew ? '订单已保存' : '已保存');
          STJ.router.render();
          // 说明书 13.3：订单标记已付款时，若尚未生成费用记录，提示补记
          if (becamePaid) promptExpense(trip, out);
        });
      }
    });
  }

  function promptExpense(trip, booking) {
    var exists = R.byTrip('expenses', trip.id).some(function (e) { return e.bookingId === booking.id; });
    if (exists) return;
    UI.dialog({
      title: '要补记一笔费用吗',
      text: '「' + booking.title + '」已标记为已付款，但还没有对应的费用记录。补记后预算与统计会更准确。',
      actions: [
        { label: '不用了', cls: 'ghost', value: false },
        { label: '补记费用', cls: 'primary', value: true }
      ]
    }).then(function (ok) {
      if (!ok) return;
      STJ.expensesUI.create(trip, {
        title: booking.title,
        amountMinor: booking.amountMinor,
        currency: booking.currency,
        category: booking.type === '机票' ? '机票' : booking.type === '火车票' ? '火车票'
          : booking.type === '酒店' ? '酒店住宿' : booking.type === '景点门票' ? '景点门票' : '其他',
        bookingId: booking.id,
        payStatus: '已付',
        date: booking.useDate || U.todayStr()
      });
    });
  }

  function card(rec) {
    return '<div class="item" data-rec="' + U.attr(rec.id) + '">' +
      '<span class="item-ico" data-tone="' + (STJ.schema.TONE[rec.status] || 'warn') + '">' +
      STJ.icon('ticket', 19) + '</span>' +
      '<span class="item-main">' +
      '<span class="item-title">' + U.esc(rec.title) + '</span>' +
      '<span class="item-sub">' +
      '<span>' + U.esc(rec.type) + '</span>' +
      (rec.no ? '<span>· ' + U.esc(rec.no) + '</span>' : '') +
      (rec.useDate ? '<span>· ' + U.fmtDate(rec.useDate, 'md') + '</span>' : '') +
      (rec.amountMinor ? '<span class="gold">· ' + U.fmtMinor(rec.amountMinor, rec.currency) + '</span>' : '') +
      '</span></span>' +
      '<span class="item-side">' + UI.badge(rec.status) + '</span></div>';
  }

  /* ---------------- 详情（含状态留痕） ---------------- */
  function detail(rec, trip) {
    var html = '<div class="card"><div class="row top" style="gap:10px">' +
      '<div class="grow"><h3>' + U.esc(rec.title) + '</h3>' +
      '<div class="small muted mt4">' + U.esc(rec.type) + (rec.platform ? ' · ' + U.esc(rec.platform) : '') + '</div></div>' +
      UI.badge(rec.status) + '</div>' +
      '<dl class="mt12">' +
      kv('订单编号', rec.no) + kv('金额', rec.amountMinor ? U.fmtMinor(rec.amountMinor, rec.currency) : '') +
      kv('支付状态', rec.payStatus) + kv('退款状态', rec.refundStatus) +
      kv('预订日期', rec.bookDate) + kv('使用日期', (rec.useDate || '') + (rec.useTime ? ' ' + rec.useTime : '')) +
      kv('取消截止', rec.cancelDeadline) + kv('付款截止', rec.payDeadline) +
      kv('客服电话', rec.phone, 'tel') + kv('订单网址', rec.url, 'url') + kv('备注', rec.note) +
      '</dl></div>' +
      ((rec.history || []).length ? '<div class="card mt12"><div class="card-h"><h3>状态变更记录</h3></div>' +
        '<div class="tl">' + rec.history.slice().reverse().map(function (h) {
          return '<div class="tl-item" data-tone="ice" style="--tone:var(--ice)">' +
            '<div class="tl-time">' + new Date(h.at).toLocaleString('zh-CN') + '</div>' +
            '<div class="small">' + U.esc(h.from ? h.from + ' → ' : '') + '<b>' + U.esc(h.to) + '</b>' +
            '　<span class="dim tiny">' + U.esc(h.via || '') + ' · ' + U.esc(h.by || '') + '</span></div></div>';
        }).join('') + '</div></div>' : '') +
      (rec.url ? '<a class="btn block mt12" href="' + U.attr(rec.url) + '" target="_blank" rel="noopener">打开订单页面</a>' : '');

    function kv(l, v, type) {
      if (!v) return '';
      var body = U.esc(v);
      if (type === 'url' && /^https?:/.test(v)) body = '<a href="' + U.attr(v) + '" target="_blank" rel="noopener">' + U.esc(v) + '</a>';
      if (type === 'tel') body = '<a href="tel:' + U.attr(v) + '">' + U.esc(v) + '</a>';
      return '<div class="kv"><dt>' + l + '</dt><dd>' + body + '</dd></div>';
    }

    UI.sheet({ title: '订单详情', body: html, footer: [
      { label: '关闭', cls: 'ghost', onClick: function (b, s) { s.close(); } },
      { label: '编辑', cls: 'primary', icon: 'edit', onClick: function (b, s) { s.close(); openForm(trip, rec); } }
    ] });
  }

  /* ---------------- 关键时间提醒 ---------------- */
  function deadlines(trip) {
    var list = R.byTrip('bookings', trip.id);
    var today = U.todayStr();
    var due = [];
    list.forEach(function (b) {
      if (b.status === '已取消' || b.status === '已退款') return;
      if (b.payDeadline && b.payStatus !== '已付' && b.payStatus !== '已退') {
        var d = U.diffDays(today, b.payDeadline);
        if (d <= 7) due.push({ b: b, kind: '付款', date: b.payDeadline, left: d });
      }
      if (b.cancelDeadline) {
        var d2 = U.diffDays(today, b.cancelDeadline);
        if (d2 <= 7 && d2 >= -1) due.push({ b: b, kind: '取消截止', date: b.cancelDeadline, left: d2 });
      }
    });
    if (!due.length) return '';
    due.sort(function (a, b) { return a.left - b.left; });
    return '<div class="card mb12" style="border-color:rgba(233,182,92,.42)">' +
      '<div class="card-h"><h3>临近的关键时间</h3></div>' +
      due.map(function (x) {
        return '<div class="row" style="gap:8px;padding:6px 0;border-bottom:1px solid var(--line-soft)">' +
          '<span style="color:var(--' + (x.left < 0 ? 'err' : x.left <= 1 ? 'warn' : 'ice') + ')">' +
          STJ.icon('clock', 15) + '</span>' +
          '<div class="grow"><div class="small nowrap">' + U.esc(x.b.title) + '</div>' +
          '<div class="tiny dim">' + x.kind + ' · ' + U.fmtDate(x.date, 'md') + '</div></div>' +
          '<span class="badge" data-tone="' + (x.left < 0 ? 'err' : x.left <= 1 ? 'warn' : 'muted') + '">' +
          (x.left < 0 ? '已过期' : x.left === 0 ? '今天' : x.left + ' 天后') + '</span></div>';
      }).join('') +
      '<div class="tiny dim mt8">应用内提醒是可靠基础；浏览器通知受系统权限限制，不保证送达。' +
      '需要外部日历时可导出 ICS。</div></div>';
  }

  STJ.tripSection('bookings', function (trip) {
    var out = STJ.recSection({
      trip: trip, store: 'bookings', title: '订单资料',
      emptyIcon: 'ticket', emptyTitle: '还没有订单',
      emptyText: '把机票、门票、酒店订单记进来，付款与取消截止就不会漏。',
      addLabel: '新增订单', renderCard: card,
      extraHtml: deadlines(trip),
      openForm: function (rec) { openForm(trip, rec); },
      sort: function (a, b) { return (a.useDate || a.bookDate || '') < (b.useDate || b.bookDate || '') ? -1 : 1; }
    });
    // 点击卡片改为打开详情
    var oldMount = out.mount;
    out.mount = function (root, ctx) {
      root.addEventListener('click', function (e) {
        var c = e.target.closest('[data-rec]');
        if (!c) return;
        e.stopPropagation();
        var rec = R.get('bookings', c.getAttribute('data-rec'));
        if (rec) detail(rec, trip);
      }, true);
      oldMount(root, ctx);
    };
    return out;
  });

  /* 全局订单总览 */
  STJ.pages.bookings = function (ctx) {
    var trips = R.all('trips');
    var all = R.all('bookings');
    var list = ctx.params.tripId ? all.filter(function (b) { return b.tripId === ctx.params.tripId; }) : all;
    list = list.slice().sort(function (a, b) { return (b.useDate || '') < (a.useDate || '') ? -1 : 1; });

    var byStatus = U.groupBy(list, function (b) { return b.status; });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>订单总览</h1><p>' + list.length + ' 个订单</p></div>' +
      '<div class="hscroll mb12">' + E.bookingStatus.map(function (s) {
        var n = (byStatus[s] || []).length;
        return '<span class="chip">' + s + ' <b style="color:var(--ice)">' + n + '</b></span>';
      }).join('') + '</div>' +
      (list.length ? '<div class="col" style="gap:8px">' + list.map(function (b) {
        var t = R.get('trips', b.tripId);
        return '<div class="item" data-open="' + U.attr(b.id) + '">' +
          '<span class="item-ico" data-tone="' + (STJ.schema.TONE[b.status] || 'warn') + '">' +
          STJ.icon('ticket', 18) + '</span>' +
          '<span class="item-main"><span class="item-title">' + U.esc(b.title) + '</span>' +
          '<span class="item-sub"><span>' + U.esc(b.type) + '</span>' +
          (t ? '<span>' + U.esc(U.truncate(t.title, 12)) + '</span>' : '') +
          (b.useDate ? '<span>' + U.fmtDate(b.useDate, 'md') + '</span>' : '') + '</span></span>' +
          '<span class="item-side">' + (b.amountMinor ? U.fmtMinor(b.amountMinor, b.currency) : '') + '</span></div>';
      }).join('') + '</div>' : UI.empty({ icon: 'ticket', title: '还没有订单', text: '订单在每次旅行的「订单资料」里添加。' })) +
      '<div style="height:30px"></div></div>';

    return {
      title: '订单总览', back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var b = e.target.closest('[data-open]');
          if (!b) return;
          var rec = R.get('bookings', b.getAttribute('data-open'));
          var trip = rec && R.get('trips', rec.tripId);
          if (rec && trip) detail(rec, trip);
        });
      }
    };
  };

  STJ.bookingsUI = { openForm: openForm, card: card, detail: detail, promptExpense: promptExpense };
})(window);
