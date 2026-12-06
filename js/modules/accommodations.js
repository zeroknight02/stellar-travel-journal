/* ============================================================================
   modules/accommodations.js · 住宿管理
   说明书 12.1 字段；12.2 连续时间轴，明确标出「哪天晚上住哪里」，避免住宿空档；
   12.3 冲突检查只做提示，不自动修改。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM, V = STJ.validation;

  function fields() {
    return [
      { key: 'name', label: '酒店名称', required: true, span: 2 },
      { key: 'type', label: '住宿类型', type: 'select', options: E.lodgingType },
      { key: 'city', label: '城市' },
      { key: 'country', label: '国家或地区' },
      { key: 'address', label: '详细地址', span: 2, placeholder: '用于导航' },
      { key: 'phone', label: '联系电话', type: 'tel' },
      { key: 'checkIn', label: '入住日期', type: 'date', required: true },
      { key: 'checkOut', label: '退房日期', type: 'date', required: true },
      { key: 'checkInTime', label: '入住时间', type: 'time', default: '15:00' },
      { key: 'checkOutTime', label: '退房时间', type: 'time', default: '12:00' },
      { key: 'guests', label: '入住人数', type: 'number', min: 1 },
      { key: 'rooms', label: '房间数量', type: 'number', min: 1 },
      { key: 'roomType', label: '房型' },
      { key: 'platform', label: '预订平台', placeholder: '携程 / 飞猪 / 官网' },
      { key: 'no', label: '订单编号' },
      { key: 'priceMajor', label: '房费', type: 'number', min: 0, step: 'any' },
      { key: 'currency', label: '币种', type: 'select', options: U.curOptions() },
      { key: 'taxIncluded', label: '含税', type: 'switch' },
      { key: 'payStatus', label: '支付状态', type: 'select', options: E.payStatusFull },
      { key: 'freeCancelUntil', label: '免费取消截止', type: 'datetime' },
      { key: 'requirements', label: '入住要求', span: 2, placeholder: '押金、年龄限制、证件要求' },
      { key: 'lat', label: '纬度', type: 'number', step: 'any' },
      { key: 'lng', label: '经度', type: 'number', step: 'any' },
      { key: 'rating', label: '评分', type: 'rating' },
      { key: 'images', label: '图片与附件', type: 'file', multiple: true, accept: 'image/*,.pdf', span: 2,
        hint: '单文件不超过 12MB' },
      { key: 'note', label: '备注', type: 'textarea', span: 2, rows: 2 }
    ];
  }

  function openForm(trip, rec) {
    var isNew = !rec;
    var value = rec ? Object.assign({}, rec) : {
      type: '酒店', checkIn: trip.startDate, checkOut: trip.endDate,
      checkInTime: '15:00', checkOutTime: '12:00', guests: trip.travelers || 1,
      rooms: 1, currency: trip.currency || 'CNY', payStatus: '未付', taxIncluded: true, rating: 0
    };
    if (rec && rec.priceMinor != null) value.priceMajor = U.toMajor(rec.priceMinor, rec.currency);

    STJ.form.open({
      title: isNew ? '新增住宿' : '编辑住宿',
      fields: fields(),
      value: value,
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('accommodations', rec.id, { undoLabel: '删除住宿' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      extraHtml: timeline(trip) + conflictBanner(trip) +
        (rec ? STJ.attach.listHtml('accommodations', rec.id, { label: '已有图片与附件' }) : ''),
      onSubmit: function (v, files) {
        if (v.checkOut <= v.checkIn) { UI.toast('退房日期要晚于入住日期', 'warn'); throw new Error('日期区间无效'); }
        var out = Object.assign({}, rec || {}, {
          tripId: trip.id, name: v.name.trim(), type: v.type || '其他',
          city: v.city || '', country: v.country || '', address: v.address || '',
          phone: v.phone || '', checkIn: v.checkIn, checkOut: v.checkOut,
          checkInTime: v.checkInTime || '15:00', checkOutTime: v.checkOutTime || '12:00',
          guests: Number(v.guests) || 1, rooms: Number(v.rooms) || 1, roomType: v.roomType || '',
          platform: v.platform || '', no: v.no || '',
          priceMinor: U.toMinor(v.priceMajor || 0, v.currency || 'CNY'),
          currency: v.currency || 'CNY', taxIncluded: !!v.taxIncluded,
          payStatus: v.payStatus || '未付',
          freeCancelUntil: v.freeCancelUntil || '', requirements: v.requirements || '',
          lat: v.lat === '' || v.lat == null ? null : Number(v.lat),
          lng: v.lng === '' || v.lng == null ? null : Number(v.lng),
          rating: Number(v.rating) || 0, note: v.note || ''
        });
        if (!out.id) { out.id = U.uid('ac'); out.createdAt = Date.now(); }
        return R.save('accommodations', out, { undoLabel: isNew ? '新增住宿' : '编辑住宿' }).then(function () {
          return STJ.attach.saveFiles('accommodations', out.id, files && files.files, 'image');
        }).then(function () {
          UI.toast(isNew ? '住宿已保存' : '已保存');
          STJ.router.render();
        });
      }
    });
  }

  function card(rec) {
    var nights = Math.max(0, U.diffDays(rec.checkIn, rec.checkOut));
    return '<div class="item" data-rec="' + U.attr(rec.id) + '">' +
      '<span class="item-ico" data-tone="accent">' + STJ.icon('bed', 19) + '</span>' +
      '<span class="item-main">' +
      '<span class="item-title">' + U.esc(rec.name) + '</span>' +
      '<span class="item-sub">' +
      '<span>' + U.fmtDate(rec.checkIn, 'md') + ' – ' + U.fmtDate(rec.checkOut, 'md') + ' · ' + nights + ' 晚</span>' +
      (rec.city ? '<span>' + U.esc(rec.city) + '</span>' : '') +
      (rec.priceMinor ? '<span class="gold">' + U.fmtMinor(rec.priceMinor, rec.currency) + '</span>' : '') +
      '</span></span>' +
      '<span class="item-side">' + UI.badge(rec.payStatus) + '</span></div>';
  }

  /* ---------------- 连续时间轴（12.2） ---------------- */
  function timeline(trip) {
    var stays = R.byTrip('accommodations', trip.id)
      .filter(function (a) { return a.checkIn && a.checkOut; })
      .sort(function (a, b) { return a.checkIn < b.checkIn ? -1 : 1; });
    var nights = Math.max(0, U.diffDays(trip.startDate, trip.endDate));
    if (!nights) return '';

    var rows = [];
    for (var i = 0; i < nights; i++) {
      var date = U.dateStr(U.addDays(trip.startDate, i));
      var stay = stays.filter(function (a) { return date >= a.checkIn && date < a.checkOut; })[0];
      rows.push({ date: date, stay: stay, first: stay && date === stay.checkIn, out: null });
    }
    /* 退房也作为独立节点显示在退房当天（V5.9 起） */
    stays.forEach(function (s) {
      rows.push({
        date: s.checkOut, stay: s, first: false, out: {
          time: s.checkOutTime || '12:00', name: s.name
        }
      });
    });
    rows.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.out && !b.out) return -1;
      if (!a.out && b.out) return 1;
      return 0;
    });

    var gaps = rows.filter(function (r) { return !r.stay && !r.out; }).length;

    return '<div class="card mb12">' +
      '<div class="card-h"><h3>住宿时间轴</h3>' +
      '<div class="h-act">' + (gaps ? '<span class="badge" data-tone="warn">' + gaps + ' 晚空档</span>'
        : '<span class="badge" data-tone="ok">全程有住宿</span>') + '</div></div>' +
      '<div class="tl">' + rows.map(function (r) {
        if (r.out) {
          return '<div class="tl-item" data-tone="ice" style="--tone:var(--ice)">' +
            '<div class="tl-time">' + U.fmtDate(r.date, 'mdw') + ' ' + U.esc(r.out.time) + '</div>' +
            '<div class="small">' + U.esc(r.out.name) + ' <span class="tag">退房</span>' +
            '<button class="btn xs ghost" style="float:right;margin-top:-2px" data-acc-edit="' + U.attr(r.stay.id) + '" aria-label="修改住宿">' +
            STJ.icon('edit', 13) + '</button></div>' +
            '</div>';
        }
        return '<div class="tl-item" data-tone="' + (r.stay ? 'accent' : 'warn') + '" style="--tone:var(--' +
          (r.stay ? 'accent' : 'warn') + ')">' +
          '<div class="tl-time">' + U.fmtDate(r.date, 'mdw') +
          (r.first ? ' ' + U.esc(r.stay.checkInTime || '15:00') : '') + '</div>' +
          (r.stay
            ? '<div class="small">' + U.esc(r.stay.name) +
            (r.first ? ' <span class="tag">入住</span>' : '') +
            '<button class="btn xs ghost" style="float:right;margin-top:-2px" data-acc-edit="' + U.attr(r.stay.id) + '" aria-label="修改住宿">' +
            STJ.icon('edit', 13) + '</button></div>'
            : '<div class="small" style="color:var(--warn)">还没有登记住宿</div>') +
          '</div>';
      }).join('') + '</div></div>';
  }

  function conflictBanner(trip) {
    var issues = V.checkAccommodation(trip.id);
    if (!issues.length) return '';
    return '<div class="card mb12" style="border-color:rgba(233,182,92,.42)">' +
      '<div class="card-h"><h3>住宿检查</h3><div class="h-act">' +
      '<span class="badge" data-tone="warn">' + issues.length + ' 条</span></div></div>' +
      '<div class="col" style="gap:6px">' + issues.map(function (i) {
        return '<div class="row top" style="gap:7px">' +
          '<span style="color:var(--' + (i.level === 'err' ? 'err' : 'warn') + ');margin-top:2px">' +
          STJ.icon('alert', 14) + '</span>' +
          '<div><div class="small">' + U.esc(i.title) + '</div>' +
          '<div class="tiny dim">' + U.esc(i.detail) + '</div></div></div>';
      }).join('') + '</div>' +
      '<div class="tiny dim mt8">检查结果只做提示，不会自动修改或删除住宿记录。</div></div>';
  }

  STJ.tripSection('accommodations', function (trip) {
    var out = STJ.recSection({
      trip: trip, store: 'accommodations', title: '住宿安排',
      emptyIcon: 'bed', emptyTitle: '还没有住宿记录',
      emptyText: '记下每晚住哪里，系统会自动检查有没有空档或重复。',
      addLabel: '新增住宿', renderCard: card,
      extraHtml: timeline(trip) + conflictBanner(trip),
      openForm: function (rec) { openForm(trip, rec); },
      sort: function (a, b) { return (a.checkIn || '') < (b.checkIn || '') ? -1 : 1; }
    });
    var oldMount = out.mount;
    out.mount = function (root, ctx) {
      root.addEventListener('click', function (e) {
        var b = e.target.closest('[data-acc-edit]');
        if (!b) return;
        var rec = R.get('accommodations', b.getAttribute('data-acc-edit'));
        if (rec) openForm(trip, rec);
      });
      if (oldMount) oldMount(root, ctx);
    };
    return out;
  });

  STJ.accommodationsUI = { openForm: openForm, card: card, timeline: timeline };
})(window);
