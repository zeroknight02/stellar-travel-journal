/* ============================================================================
   modules/transport.js · 交通管理
   说明书第十一章：13 种交通类型；通用字段；航班 / 铁路 / 租车自驾专属字段。
   跨天到达必须支持（departTime / arriveTime 都是完整日期时间），
   跨境行程分别记录出发与到达时区，不得因时区换算让行程落到错误日期。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  var AIR = ['飞机'];
  var RAIL = ['高铁', '普通火车'];
  var ROAD = ['租车', '自驾'];

  function modeTone(m) {
    if (AIR.indexOf(m) >= 0) return 'ice';
    if (RAIL.indexOf(m) >= 0) return 'primary';
    if (ROAD.indexOf(m) >= 0) return 'warn';
    if (m === '轮渡') return 'accent';
    return 'muted';
  }

  function modeIcon(m) {
    if (AIR.indexOf(m) >= 0) return 'plane';
    if (RAIL.indexOf(m) >= 0) return 'train';
    if (ROAD.indexOf(m) >= 0) return 'car';
    if (m === '轮渡') return 'route';
    if (m === '步行') return 'footprint';
    return 'route';
  }

  function fields() {
    return [
      { key: 'mode', label: '交通方式', type: 'select', options: E.transportMode, required: true },
      { key: 'title', label: '标题', placeholder: '如：京都 → 大阪 新干线' },
      { key: 'fromName', label: '出发地点', placeholder: '支持地点名或纯文本' },
      { key: 'toName', label: '到达地点' },
      { key: 'departTime', label: '出发时间', type: 'datetime' },
      { key: 'arriveTime', label: '到达时间', type: 'datetime', hint: '支持跨天到达' },
      { key: 'fromTz', label: '出发时区', placeholder: '如 UTC+9' },
      { key: 'toTz', label: '到达时区', placeholder: '如 UTC+8' },
      { key: 'company', label: '运营公司', placeholder: '航空公司 / 铁路局 / 客运公司' },
      { key: 'no', label: '班次或航班号', placeholder: '如 CA981、G1234' },
      { key: 'seat', label: '座位 / 车厢', placeholder: '如 12A、5 车 8F' },
      { key: 'passengers', label: '乘客', span: 2, placeholder: '同行人员姓名，可留空' },
      { key: 'priceMajor', label: '票价', type: 'number', step: 'any', min: 0 },
      { key: 'currency', label: '币种', type: 'select', options: U.curOptions() },
      { key: 'payStatus', label: '支付状态', type: 'select', options: E.payStatus },
      { key: 'ticketInfo', label: '取票信息', span: 2, placeholder: '取票方式、取票码' },
      { key: 'luggage', label: '行李要求', span: 2, placeholder: '行李额度与限制' },

      /* —— 航班扩展 —— */
      { key: 'terminalFrom', label: '出发航站楼', placeholder: 'T2', visible: function (v) { return AIR.indexOf(v.mode) >= 0; } },
      { key: 'terminalTo', label: '到达航站楼', visible: function (v) { return AIR.indexOf(v.mode) >= 0; } },
      { key: 'checkinTime', label: '值机时间', type: 'time', visible: function (v) { return AIR.indexOf(v.mode) >= 0; } },
      { key: 'boardTime', label: '登机时间', type: 'time', visible: function (v) { return AIR.indexOf(v.mode) >= 0; } },
      { key: 'transferCity', label: '中转城市', visible: function (v) { return AIR.indexOf(v.mode) >= 0; } },
      { key: 'transferMin', label: '中转时长', type: 'number', min: 0, hint: '分钟', visible: function (v) { return AIR.indexOf(v.mode) >= 0; } },
      { key: 'recheckBag', label: '中转需重新托运', type: 'checkbox', checkLabel: '需要重新托运行李', span: 2, visible: function (v) { return AIR.indexOf(v.mode) >= 0; } },
      { key: 'crossBorder', label: '跨境航班', type: 'checkbox', checkLabel: '需要护照 / 签证 / 入境卡', span: 2, visible: function (v) { return AIR.indexOf(v.mode) >= 0; } },

      /* —— 铁路扩展 —— */
      { key: 'gate', label: '检票口', visible: function (v) { return RAIL.indexOf(v.mode) >= 0; } },
      { key: 'carriage', label: '车厢', visible: function (v) { return RAIL.indexOf(v.mode) >= 0; } },
      { key: 'railNote', label: '乘车备注', span: 2, placeholder: '换乘、跨境手续等', visible: function (v) { return RAIL.indexOf(v.mode) >= 0; } },

      /* —— 租车 / 自驾扩展 —— */
      { key: 'rentCompany', label: '租车公司', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'pickupPlace', label: '取车地点', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'returnPlace', label: '还车地点', hint: '支持异地还车', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'pickupTime', label: '取车时间', type: 'datetime', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'returnTime', label: '还车时间', type: 'datetime', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'carModel', label: '车型', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'plate', label: '车牌', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'insurance', label: '保险信息', span: 2, placeholder: '险种、免赔额', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'mileageStart', label: '取车里程', type: 'number', min: 0, visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'mileageEnd', label: '还车里程', type: 'number', min: 0, visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'fuelCost', label: '油费', type: 'number', min: 0, step: 'any', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'parkCost', label: '停车费', type: 'number', min: 0, step: 'any', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },
      { key: 'tollCost', label: '过路费', type: 'number', min: 0, step: 'any', visible: function (v) { return ROAD.indexOf(v.mode) >= 0; } },

      { key: 'files', label: '电子票 / 行程单', type: 'file', multiple: true, accept: 'image/*,.pdf', span: 2,
        hint: '单文件不超过 12MB' },
      { key: 'carFiles', label: '车辆交接照片', type: 'file', multiple: true, accept: 'image/*', span: 2,
        visible: function (v) { return v.mode === '租车' || v.mode === '自驾'; },
        hint: '取车与还车各一组，用于纠纷留证' },
      { key: 'note', label: '备注', type: 'textarea', span: 2, rows: 2 }
    ];
  }

  function openForm(trip, rec) {
    var isNew = !rec;
    var value = rec ? Object.assign({}, rec) : {
      mode: '飞机', currency: trip.currency || 'CNY', payStatus: '未付',
      departTime: trip.startDate + 'T09:00'
    };
    if (rec && rec.priceMinor != null) value.priceMajor = U.toMajor(rec.priceMinor, rec.currency);

    STJ.form.open({
      title: isNew ? '新增交通' : '编辑交通',
      fields: fields(),
      value: value,
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('transport', rec.id, { undoLabel: '删除交通' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      extraHtml: (rec ? STJ.attach.listHtml('transport', rec.id, { label: '已有票证与照片' }) : '') + banner,
      onSubmit: function (v, files) {
        var out = Object.assign({}, rec || {}, {
          tripId: trip.id,
          mode: v.mode,
          title: v.title || (v.mode + (v.no ? ' ' + v.no : '')),
          fromName: v.fromName || '',
          toName: v.toName || '',
          departTime: v.departTime || '',
          arriveTime: v.arriveTime || '',
          fromTz: v.fromTz || '',
          toTz: v.toTz || '',
          company: v.company || '',
          no: v.no || '',
          seat: v.seat || '',
          passengers: v.passengers || '',
          priceMinor: U.toMinor(v.priceMajor || 0, v.currency || 'CNY'),
          currency: v.currency || 'CNY',
          payStatus: v.payStatus || '未付',
          ticketInfo: v.ticketInfo || '',
          luggage: v.luggage || '',
          terminalFrom: v.terminalFrom || '', terminalTo: v.terminalTo || '',
          checkinTime: v.checkinTime || '', boardTime: v.boardTime || '',
          transferCity: v.transferCity || '', transferMin: Number(v.transferMin) || 0,
          recheckBag: !!v.recheckBag, crossBorder: !!v.crossBorder,
          gate: v.gate || '', carriage: v.carriage || '', railNote: v.railNote || '',
          rentCompany: v.rentCompany || '', pickupPlace: v.pickupPlace || '',
          returnPlace: v.returnPlace || '', pickupTime: v.pickupTime || '',
          returnTime: v.returnTime || '', carModel: v.carModel || '', plate: v.plate || '',
          insurance: v.insurance || '',
          mileageStart: Number(v.mileageStart) || 0, mileageEnd: Number(v.mileageEnd) || 0,
          fuelCost: Number(v.fuelCost) || 0, parkCost: Number(v.parkCost) || 0,
          tollCost: Number(v.tollCost) || 0,
          note: v.note || ''
        });
        if (!out.id) { out.id = U.uid('tr'); out.createdAt = Date.now(); }
        return R.save('transport', out, { undoLabel: isNew ? '新增交通' : '编辑交通' }).then(function () {
          return STJ.attach.saveFiles('transport', out.id, files && files.files, 'ticket');
        }).then(function () {
          return STJ.attach.saveFiles('transport', out.id, files && files.carFiles, 'car');
        }).then(function () {
          // 若为「到店付/未付」的交通支出，提示是否同步记一笔费用
          UI.toast(isNew ? '交通已保存' : '已保存');
          STJ.router.render();
        });
      }
    });
  }

  function card(rec) {
    var dt = String(rec.departTime || '');
    return '<div class="item" data-rec="' + U.attr(rec.id) + '">' +
      '<span class="item-ico" data-tone="' + modeTone(rec.mode) + '">' + STJ.icon(modeIcon(rec.mode), 19) + '</span>' +
      '<span class="item-main">' +
      '<span class="item-title">' + U.esc(rec.title || (rec.mode + ' ' + (rec.no || ''))) + '</span>' +
      '<span class="item-sub">' +
      (dt ? '<span>' + U.esc(dt.slice(5, 10).replace('-', '/')) + ' ' + U.esc(dt.slice(11, 16)) + '</span>' : '') +
      (rec.fromName || rec.toName ? '<span>' + U.esc(rec.fromName || '—') + ' → ' + U.esc(rec.toName || '—') + '</span>' : '') +
      (rec.seat ? '<span>' + U.esc(rec.seat) + '</span>' : '') +
      (rec.priceMinor ? '<span class="gold">' + U.fmtMinor(rec.priceMinor, rec.currency) + '</span>' : '') +
      '</span></span>' +
      '<span class="item-side">' + UI.badge(rec.payStatus) + '</span></div>';
  }

  /* 旅行详情分区 */
  STJ.tripSection('transport', function (trip) {
    var list = R.byTrip('transport', trip.id);
    var next = list.filter(function (t) { return t.departTime && t.departTime >= U.nowIso().slice(0, 16); })
      .sort(function (a, b) { return a.departTime < b.departTime ? -1 : 1; })[0];

    var banner = next ? '<div class="note mb12">' + STJ.icon('plane', 16) +
      '<div>下一程：<b>' + U.esc(next.title || next.mode) + '</b>　' +
      U.esc(String(next.departTime).replace('T', ' ')) + '</div></div>' : '';

    return STJ.recSection({
      trip: trip, store: 'transport', title: '交通安排',
      emptyIcon: 'plane', emptyTitle: '还没有交通记录',
      emptyText: '把航班、火车、租车记进来，出发前一眼就能核对。',
      addLabel: '新增交通', renderCard: card,
      extraHtml: banner,
      openForm: function (rec) { openForm(trip, rec); },
      sort: function (a, b) { return (a.departTime || '') < (b.departTime || '') ? -1 : 1; }
    });
  });

  STJ.transportUI = { openForm: openForm, card: card, modeIcon: modeIcon, modeTone: modeTone };
})(window);
