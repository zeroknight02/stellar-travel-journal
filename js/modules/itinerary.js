/* ============================================================================
   modules/itinerary.js · 每日行程
   说明书第八章：
     8.1 日期框架可增删改，删除某天有行程时先提示
     8.2 完整字段；8.3 类型驱动默认字段；8.4 五种展示模式 + 灵活安排区
     8.5 新增/编辑/删除/复制/拖拽排序/跨日移动/批量/标记状态
     8.6 九项智能检查（只提示不修改）
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, V = STJ.validation, E = STJ.schema.ENUM;

  var MODE_KEY = 'itinerary_mode';
  var itBatch = false;
  var itSel = {};
  var itBatchTrip = null;
  var childDragEndedAt = 0;

  /* ============================ 工具 ============================ */
  function tripOf(id) { return R.get('trips', id); }

  function daysOf(trip) {
    var list = R.byTrip('trip_days', trip.id).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (list.length) return list;
    // 兜底：按日期生成
    var out = [];
    var n = A.tripDays(trip);
    for (var i = 0; i < n; i++) {
      var d = U.dateStr(U.addDays(trip.startDate, i));
      out.push({ id: 'day_' + trip.id + '_' + d, tripId: trip.id, date: d, index: i });
    }
    return out;
  }

  function itemsOfDay(tripId, date) {
    return R.byTrip('itinerary', tripId)
      .filter(function (i) { return i.date === date; })
      .sort(function (a, b) {
        var at = U.toMin(a.startTime), bt = U.toMin(b.startTime);
        if (at == null && bt == null) return (a.order || 0) - (b.order || 0);
        if (at == null) return 1;
        if (bt == null) return -1;
        if (at !== bt) return at - bt;
        return (a.order || 0) - (b.order || 0);
      });
  }

  function dayLoad(trip, date) {
    var list = itemsOfDay(trip.id, date).filter(function (i) { return i.status !== '已取消'; });
    var timed = list.filter(function (i) { return i.startTime; });
    var min = list.reduce(function (s, i) { return s + (Number(i.duration) || V.defaultDur(i)); }, 0);
    return {
      count: list.length, timed: timed.length, min: min,
      tag: !list.length ? null : min <= 210 ? '轻松' : min <= 330 ? '适中' : min <= 450 ? '较满' : '排不下'
    };
  }

  /* ============================ 条目表单 ============================ */
  function itemFields(trip) {
    var days = daysOf(trip);
    return [
      { key: 'title', label: '行程名称', required: true, span: 2, placeholder: '例如：清水寺看红叶' },
      {
        key: 'date', label: '所属日期', type: 'select', required: true,
        options: days.map(function (d) {
          return { value: d.date, label: U.fmtDate(d.date, 'mdw') };
        })
      },
      { key: 'type', label: '行程类型', type: 'select', options: E.itemType },
      { key: 'startTime', label: '开始时间', type: 'time' },
      { key: 'endTime', label: '结束时间', type: 'time', hint: '可只填开始时间' },
      { key: 'duration', label: '预计时长', type: 'number', min: 0, hint: '分钟，留空按类型估算' },
      { key: 'status', label: '完成状态', type: 'select', options: E.itemStatus },
      { key: 'placeId', label: '关联地点', type: 'place', span: 2 },
      { key: 'placeName', label: '地点名称', placeholder: '不关联地点时可手填' },
      { key: 'address', label: '详细地址', placeholder: '用于地图定位与导航' },
      { key: 'lat', label: '纬度', type: 'number', step: 'any', placeholder: '可选' },
      { key: 'lng', label: '经度', type: 'number', step: 'any', placeholder: '可选' },
      { key: 'transport', label: '交通方式', type: 'select', options: E.routeMode },
      { key: 'estCost', label: '预计花费', type: 'money', currencyKey: 'currency' },
      { key: 'phone', label: '联系电话', type: 'text', inputmode: 'tel' },
      { key: 'bookingNeed', label: '预约要求', placeholder: '是否需要预约、在哪个平台' },
      { key: 'bookingStatus', label: '预约状态', type: 'select', options: ['未预约', '已预约', '无需预约'] },
      { key: 'bookingTime', label: '预约时间', type: 'time' },
      { key: 'city', label: '所在城市', placeholder: '用于跨城衔接检查' },
      { key: 'files', label: '图片/视频与附件', type: 'file', multiple: true, accept: 'image/*,video/*,.pdf', span: 2,
        hint: '门票截图、地图截图等；单文件不超过 12MB' },
      { key: 'notes', label: '注意事项', type: 'textarea', span: 2, rows: 2, placeholder: '闭馆日、着装要求、排队情况…' }
    ];
  }

  function openItemForm(trip, item, preset) {
    preset = preset || {};
    var isNew = !item;
    var value = item ? Object.assign({}, item) : Object.assign({
      date: preset.date || trip.startDate,
      status: '未开始',
      type: preset.type || '景点',
      currency: trip.currency || 'CNY',
      bookingStatus: '未预约'
    }, preset);

    var sh = STJ.form.open({
      title: isNew ? '新增行程' : '编辑行程',
      fields: itemFields(trip),
      value: value,
      submitText: isNew ? '添加' : '保存',
      onDelete: isNew ? null : function (s) {
        s.close();
        UI.confirm('删除「' + item.title + '」？会进入回收站，可恢复。', { danger: true, okText: '删除' })
          .then(function (ok) {
            if (!ok) return;
            R.remove('itinerary', item.id, { undoLabel: '删除行程' }).then(function () {
              UI.toast('已删除');
              STJ.router.render();
            });
          });
      },
      extraHtml: item ? STJ.attach.listHtml('itinerary', item.id, { label: '已有图片与附件' }) : '',
      onSubmit: function (v, files) {
        var rec = Object.assign({}, item || {}, {
          tripId: trip.id,
          title: v.title.trim(),
          date: v.date,
          type: v.type || '其他',
          startTime: v.startTime || '',
          endTime: v.endTime || '',
          duration: v.duration ? Number(v.duration) : 0,
          status: v.status || '未开始',
          placeId: v.placeId || null,
          placeName: v.placeName || '',
          address: v.address || '',
          lat: v.lat === '' || v.lat == null ? null : Number(v.lat),
          lng: v.lng === '' || v.lng == null ? null : Number(v.lng),
          transport: v.transport || '',
          estCost: Number(v.estCost) || 0,
          currency: v.currency || trip.currency,
          phone: v.phone || '',
          bookingNeed: v.bookingNeed || '',
          bookingStatus: v.bookingStatus || '无需预约',
          bookingTime: v.bookingTime || '',
          city: v.city || '',
          notes: v.notes || '',
          parentId: preset.parentId || (item && item.parentId) || ''
        });
        if (!rec.id) {
          rec.id = U.uid('it');
          rec.order = (itemsOfDay(trip.id, rec.date).length + 1) * 10;
          rec.createdAt = Date.now();
        }
        // 关联地点时自动补坐标与地址
        if (rec.placeId) {
          var p = R.get('places', rec.placeId);
          if (p) {
            if (rec.lat == null && p.lat != null) rec.lat = p.lat;
            if (rec.lng == null && p.lng != null) rec.lng = p.lng;
            if (!rec.address && p.address) rec.address = p.address;
            if (!rec.placeName) rec.placeName = p.name;
            if (!rec.city && p.city) rec.city = p.city;
          }
        }
        return R.save('itinerary', rec, { undoLabel: isNew ? '新增行程' : '编辑行程' }).then(function () {
          return STJ.attach.saveFiles('itinerary', rec.id, files && files.files, 'image');
        }).then(function () {
          UI.toast(isNew ? '已添加' : '已保存');
          STJ.router.render();
        });
      }
    });
    return sh;
  }

  /* ============================ 条目卡 ============================ */
  var STATUS_CYCLE = ['未开始', '进行中', '已完成', '跳过'];

  function itemImages(id) {
    return R.filter('attachments', function (a) {
      return a.ownerType === 'itinerary' && a.ownerId === id && STJ.attach.isImage(a);
    });
  }

  /** 当天详细展示的日期：旅行中取今天，未出发取第一天，已结束取最后一天 */
  function focusDate(trip) {
    var t = U.todayStr();
    if (trip.startDate <= t && t <= trip.endDate) return t;
    return trip.startDate > t ? trip.startDate : trip.endDate;
  }

  /**
   * 行程卡片（时间轴与列表共用）
   * 说明书 8.x：名称、时间、类型、金额之外，有图片 / 注意事项 / 预约时间就显示。
   * 状态按钮放在卡片右侧，点一下切换（未开始 → 进行中 → 已完成 → 跳过）。
   */
  function itemCard(trip, it, opt) {
    opt = opt || {};
    var done = it.status === '已完成';
    var dim = done || it.status === '已取消' || it.status === '跳过';
    var tone = A.itemTypeTone(it.type);
    var imgs = opt.noImages ? [] : itemImages(it.id);
    var book = [];
    if (it.bookingTime) book.push('预约 ' + it.bookingTime);
    else if (it.bookingNeed && it.bookingNeed !== '无需预约') book.push(it.bookingNeed);

    return '<div class="itin' + (dim ? ' done' : '') + '" data-item="' + U.attr(it.id) + '"' +
      (opt.draggable ? ' draggable="true"' : '') + '>' +
      (opt.draggable ? '<span class="drag-handle" data-drag title="拖动调整顺序">' + STJ.icon('drag', 16) + '</span>' : '') +
      (opt.hideTime ? '' : '<div class="i-time' + (it.startTime ? '' : ' none') + '">' +
        U.esc(it.startTime || '灵活') + (it.endTime ? '<em>' + U.esc(it.endTime) + '</em>' : '') + '</div>') +
      '<div class="i-main">' +
      '<div class="i-row">' +
      '<div class="i-name">' + U.esc(it.title) + '</div>' +
      '<button class="st-pill" data-cycle-status="' + U.attr(it.id) + '" data-status="' + U.attr(it.status || '未开始') + '" ' +
      'title="点击切换状态">' + U.esc(it.status || '未开始') + '</button>' +
      '</div>' +
      '<div class="i-meta">' +
      '<span data-tone="' + tone + '" style="color:var(--' +
      ({ ice: 'ice', gold: 'gold', accent: 'accent', primary: 'primary', warn: 'warn', ok: 'ok', muted: 'text-sub' }[tone] || 'text-sub') + ')">' + U.esc(it.type) + '</span>' +
      (it.placeName || it.address ? '<span>· ' + U.esc(U.truncate(it.placeName || it.address, 16)) + '</span>' : '') +
      (it.estCost ? '<span class="i-cost">· ' + U.fmtMinor(it.estCost, it.currency) + '</span>' : '') +
      (book.length ? '<span class="i-book">· ' + U.esc(book[0]) + '</span>' : '') +
      '</div>' +
      (imgs.length ? '<div class="i-imgs">' + imgs.slice(0, 4).map(function (a) {
        return '<img class="i-thumb" data-att-img="' + U.attr(a.id) + '" alt="">';
      }).join('') + (imgs.length > 4 ? '<span class="i-more">+' + (imgs.length - 4) + '</span>' : '') + '</div>' : '') +
      (it.notes ? '<div class="i-note">' + STJ.icon('info', 13) + '<span>' + U.esc(U.truncate(it.notes, 60)) + '</span></div>' : '') +
      '</div></div>';
  }

  /** 填充卡片里的图片地址（对象 URL 由仓储统一缓存） */
  function paintItemImages(root) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-att-img]'), function (img) {
      var id = img.getAttribute('data-att-img');
      R.attachmentUrl(id).then(function (u) { if (u) img.src = u; });
    });
  }

  /* ============================ 五种视图 ============================ */
  /** 非当天的日期：只给一行摘要，不展开（用户要求） */
  function foldedDay(trip, d, idx, list, load, opt) {
    var head = list.slice(0, 2).map(function (x) { return x.title; }).join('、');
    var can = !!(opt && opt.expandDays);
    return '<div class="day-fold" data-day="' + d.date + '"' + (can ? ' data-day-toggle="' + d.date + '"' : '') + '>' +
      '<span class="df-badge">D' + (idx + 1) + '</span>' +
      '<span class="df-date">' + U.fmtDate(d.date, 'md') + '</span>' +
      '<span class="df-sum">' + (list.length
        ? list.length + ' 项' + (load.min ? ' · ' + U.durText(load.min) : '') +
          (head ? ' · ' + U.esc(U.truncate(head, 18)) + (list.length > 2 ? ' 等' : '') : '')
        : '还没有安排') + '</span>' +
      (can ? '<span class="df-chev">' + STJ.icon('chev', 15) + '</span>' : '') +
      '<button class="btn xs ghost" data-add-item="' + d.date + '" title="给这天加一条">' +
      STJ.icon('plus', 14) + '</button></div>';
  }

  /** 这一条的时间是否已经过去（用于旅行内时间轴的默认折叠） */
  function timePassed(it) {
    var t = U.todayStr();
    if (it.date < t) return true;
    if (it.date > t) return false;
    var st = U.toMin(it.startTime);
    if (st == null) return false;
    var now = new Date();
    return st <= now.getHours() * 60 + now.getMinutes();
  }

  function foldWrap(it, inner) {
    var open = U.prefGet('itin_fold_' + it.id, '0') === '1';
    return '<div class="ip-wrap' + (open ? ' open' : '') + '">' +
      '<button class="ip-head" data-fold-item="' + U.attr(it.id) + '">' +
      '<span class="ip-time">' + U.esc(it.startTime || '灵活') +
      (it.endTime ? '–' + U.esc(it.endTime) : '') + '</span>' +
      '<span class="ip-name">' + U.esc(it.title) + '</span>' +
      '<span class="chev' + (open ? ' up' : '') + '">' + STJ.icon('chev', 14) + '</span></button>' +
      '<div class="ip-body" style="display:' + (open ? 'block' : 'none') + '">' + inner + '</div></div>';
  }

  /** 一天的详细内容（时间轴） */
  function dayDetailHtml(trip, d, idx, list, dayChecks, isToday, opt) {
    opt = opt || {};
    var timed = list.filter(function (i) { return i.startTime; });
    var untimed = list.filter(function (i) { return !i.startTime; });
    var load = dayLoad(trip, d.date);
    var kids = {};
    list.forEach(function (i) {
      if (i.parentId) (kids[i.parentId] = kids[i.parentId] || []).push(i);
    });
    var topsTimed = timed.filter(function (i) { return !i.parentId; });
    var topsUntimed = untimed.filter(function (i) { return !i.parentId; });

    function withKids(it, draggable) {
      var children = (kids[it.id] || []).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      var inner = itemCard(trip, it, draggable ? { draggable: true, hideTime: true } : {}) +
        (children.length ? '<div class="i-children">' + children.map(function (c) {
          return '<div class="i-child-row">' + itemCard(trip, c, {}) + '</div>';
        }).join('') + '</div>' : '') +
        '<button class="i-add-child" data-add-child="' + U.attr(it.id) + '">' +
        STJ.icon('plus', 12) + '加子景点 / 子项</button>';
      if (opt.foldPast && timePassed(it)) return foldWrap(it, inner);
      return inner;
    }

    return '<div class="day-block" data-day="' + d.date + '">' +
      '<div class="day-head">' +
      '<div class="d-badge"><b>' + (idx + 1) + '</b><span>DAY</span></div>' +
      '<div class="d-info"><div class="dt">' + U.fmtDate(d.date, 'mdw') +
      (isToday ? ' <span class="badge" data-tone="ice">今天</span>' : '') + '</div>' +
      '<div class="dm">' + (load.count ? load.count + ' 项 · 约 ' + U.durText(load.min) +
        (load.tag ? ' · ' + load.tag : '') : '还没有安排') + '</div></div>' +
      '<button class="btn sm ghost" data-add-item="' + d.date + '" title="加一条">' + STJ.icon('plus', 15) + '</button>' +
      (opt.expandDays ? '<button class="btn sm ghost" data-day-toggle="' + d.date + '" title="收起这一天">' + STJ.icon('chev', 14) + '</button>' : '') +
      '</div>' +

      (dayChecks.length ? '<div class="note warn mb8" style="cursor:pointer" data-jump-check="' + d.date + '">' +
        STJ.icon('alert', 16) + '<div>' + U.esc(dayChecks[0].title) + '：' + U.esc(dayChecks[0].detail) +
        (dayChecks.length > 1 ? '（共 ' + dayChecks.length + ' 条）' : '') + '</div></div>' : '') +

      (topsTimed.length ? '<div class="tl">' + topsTimed.map(function (it) {
        return '<div class="tl-item" data-tone="' + A.itemTypeTone(it.type) + '" style="--tone:var(--' +
          ({ ice: 'ice', gold: 'gold', accent: 'accent', primary: 'primary', warn: 'warn', ok: 'ok', muted: 'text-sub' }[A.itemTypeTone(it.type)] || 'text-sub') + ')">' +
          '<div class="tl-time">' + U.esc(it.startTime) + (it.endTime ? ' – ' + U.esc(it.endTime) : '') + '</div>' +
          withKids(it, true) + '</div>';
      }).join('') + '</div>' : '') +

      (topsUntimed.length ? '<div class="unassigned"><h4>灵活安排</h4>' +
        '<div class="tiny dim mb8">没有具体时间的安排放在这里，不强行分配时间</div>' +
        topsUntimed.map(function (it) { return withKids(it, true); }).join('') + '</div>'
        : (!topsTimed.length ? '<button class="day-empty" data-add-item="' + d.date + '">' +
          STJ.icon('plus', 14) + '<span>这一天还空着，点这里加一条</span></button>' : '')) +
      '</div>';
  }

  function viewTimeline(trip, opt) {
    var days = daysOf(trip);
    var checks = V.checkItinerary(trip.id).concat(V.checkAccommodation(trip.id));
    var byDate = U.groupBy(checks, function (c) { return c.date; });
    var focus = focusDate(trip);

    return days.map(function (d, idx) {
      var list = itemsOfDay(trip.id, d.date);
      var load = dayLoad(trip, d.date);
      if (d.date !== focus) {
        if (opt && opt.expandDays && U.prefGet('itin_day_open_' + d.date, '0') === '1') {
          return dayDetailHtml(trip, d, idx, list, byDate[d.date] || [], d.date === U.todayStr(),
            { expandDays: true, foldPast: false });
        }
        return foldedDay(trip, d, idx, list, load, opt);
      }
      return dayDetailHtml(trip, d, idx, list, byDate[d.date] || [], d.date === U.todayStr(), opt);
    }).join('');
  }

  function viewList(trip) {
    var days = daysOf(trip);
    var focus = focusDate(trip);
    var any = R.byTrip('itinerary', trip.id).length;
    if (!any) {
      return UI.empty({
        icon: 'calendar', title: '还没有行程',
        text: '按天把想去的地方排进来，系统会帮你查时间冲突。',
        actions: [{ label: '加第一条', icon: 'plus', cls: 'primary', onClick: function () { openItemForm(trip); } }]
      });
    }
    return days.map(function (d, idx) {
      var list = itemsOfDay(trip.id, d.date);
      var load = dayLoad(trip, d.date);
      if (d.date !== focus) return foldedDay(trip, d, idx, list, load);
      var kids = {};
      list.forEach(function (i) { if (i.parentId) (kids[i.parentId] = kids[i.parentId] || []).push(i); });
      var tops = list.filter(function (i) { return !i.parentId; });
      return '<div class="mb12" data-day="' + d.date + '">' +
        '<div class="tiny dim mb8" style="letter-spacing:.5px">' +
        'D' + (idx + 1) + ' · ' + U.esc(U.fmtDate(d.date, 'mdw')) +
        (d.date === U.todayStr() ? ' · 今天' : '') + '</div>' +
        (tops.length ? tops.map(function (it) {
          var children = (kids[it.id] || []).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
          return itemCard(trip, it, {}) +
            (children.length ? '<div class="i-children">' + children.map(function (c) {
              return '<div class="i-child-row">' + itemCard(trip, c, {}) + '</div>';
            }).join('') + '</div>' : '') +
            '<button class="i-add-child" data-add-child="' + U.attr(it.id) + '">' +
            STJ.icon('plus', 12) + '加子景点 / 子项</button>';
        }).join('') : '<div class="card flat" style="padding:12px"><div class="tiny dim">这一天还空着</div></div>') +
        '</div>';
    }).join('');
  }

  function viewOverview(trip) {
    var days = daysOf(trip);
    return '<div class="card pad0"><div class="tbl-wrap"><table class="tbl"><thead><tr>' +
      '<th>日期</th><th>安排</th><th class="num">项数</th><th class="num">时长</th><th></th>' +
      '</tr></thead><tbody>' + days.map(function (d, i) {
        var list = itemsOfDay(trip.id, d.date);
        var load = dayLoad(trip, d.date);
        return '<tr data-goto-day="' + d.date + '" style="cursor:pointer">' +
          '<td nowrap>D' + (i + 1) + ' ' + U.fmtDate(d.date, 'md') + '</td>' +
          '<td>' + (list.length ? U.esc(list.map(function (x) { return x.title; }).slice(0, 3).join('、')) +
            (list.length > 3 ? ' 等' : '') : '<span class="dim">空</span>') + '</td>' +
          '<td class="num">' + load.count + '</td>' +
          '<td class="num">' + (load.min ? Math.round(load.min / 60 * 10) / 10 + 'h' : '—') + '</td>' +
          '<td class="num"><span class="badge" data-tone="' +
          (load.tag === '排不下' ? 'err' : load.tag === '较满' ? 'warn' : 'muted') + '">' + (load.tag || '—') + '</span></td>' +
          '</tr>';
      }).join('') + '</tbody></table></div></div>';
  }

  function viewCalendar(trip) {
    var now = U.toDate(trip.startDate) || new Date();
    var state = U.prefGet('itin_cal_' + trip.id, null) || { y: now.getFullYear(), m: now.getMonth() };
    var cells = U.monthMatrix(state.y, state.m);
    var counts = {};
    R.byTrip('itinerary', trip.id).forEach(function (i) {
      counts[i.date] = (counts[i.date] || 0) + 1;
    });

    return '<div class="card">' +
      '<div class="card-h"><h3>' + state.y + ' 年 ' + (state.m + 1) + ' 月</h3><div class="h-act">' +
      '<button class="btn xs ghost" data-cal="-1">' + STJ.icon('back', 14) + '</button>' +
      '<button class="btn xs ghost" data-cal="1">' + STJ.icon('chev', 14) + '</button></div></div>' +
      '<div class="cal">' + ['日', '一', '二', '三', '四', '五', '六'].map(function (w) {
        return '<div class="cw">' + w + '</div>';
      }).join('') + cells.map(function (d) {
        if (!d) return '<div class="cd blank"></div>';
        var ds = U.dateStr(d);
        var inTrip = ds >= trip.startDate && ds <= trip.endDate;
        var n = counts[ds] || 0;
        return '<button class="cd' + (inTrip ? ' in-trip' : '') + (ds === U.todayStr() ? ' today' : '') +
          '" data-cal-day="' + ds + '">' + d.getDate() +
          (n ? '<span class="tiny" style="font-size:9px;color:var(--gold)">' + n + '</span>' : '') + '</button>';
      }).join('') + '</div></div>' +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>点任意一天查看当天安排。旅行区间为 ' + U.fmtDate(trip.startDate, 'md') + ' – ' +
      U.fmtDate(trip.endDate, 'md') + '。</div></div>';
  }

  function viewMap(trip) {
    var list = R.byTrip('itinerary', trip.id).filter(function (i) { return i.lat != null && i.lng != null; });
    if (!list.length) {
      return UI.empty({
        icon: 'map', title: '还没有带坐标的地点',
        text: '在地点资料里填上经纬度，或在行程里手动填写，就能在地图上看到它们。',
        actions: [{ label: '去地点库', cls: 'primary', onClick: function () { STJ.router.go('places'); } }]
      });
    }

    var pts = list.map(function (i) {
      return {
        lat: Number(i.lat), lng: Number(i.lng),
        label: 'D' + (U.diffDays(trip.startDate, i.date) + 1) + ' ' + U.truncate(i.title, 10),
        tone: A.itemTypeTone(i.type) === 'gold' ? 'gold' : 'ice',
        itemId: i.id
      };
    });

    return '<div class="map" data-trip-map></div>' +
      '<div class="note mt8">' + STJ.icon('info', 16) +
      '<div>地图瓦片来自 Carto / OpenStreetMap，需要联网加载；离线时仍保留点位与下面的清单。' +
      '点标记可打开该条行程。</div></div>' +
      '<div class="card tight mt12">' + list.map(function (i) {
        var url = navUrl(i);
        return '<div class="list-row" data-item="' + U.attr(i.id) + '">' +
          '<span class="item-ico" data-tone="' + A.itemTypeTone(i.type) + '">' + STJ.icon(A.itemTypeIcon(i.type), 17) + '</span>' +
          '<span class="lr-name nowrap">' + U.esc(i.title) + '</span>' +
          (url ? '<a class="btn xs ghost" href="' + url + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">导航</a>' : '') +
          '</div>';
      }).join('') + '</div>';
  }

  function navUrl(it) {
    if (it.lat == null || it.lng == null) return '';
    var name = encodeURIComponent(it.title || it.placeName || '目的地');
    return 'https://uri.amap.com/marker?position=' + it.lng + ',' + it.lat + '&name=' + name + '&callnative=1';
  }

  /* ============================ 检查面板 ============================ */
  function checksPanel(trip) {
    var checks = V.checkItinerary(trip.id).concat(V.checkAccommodation(trip.id));
    if (!checks.length) {
      return '<div class="note ok">' + STJ.icon('check', 16) +
        '<div>目前没有发现冲突。<b>检查结果只作提醒</b>，不会自动改动你的安排。</div></div>';
    }
    return '<div class="col" style="gap:8px">' + checks.map(function (c) {
      return '<div class="card flat" style="padding:12px" data-tone="' + (c.level === 'err' ? 'err' : 'warn') + '">' +
        '<div class="row top" style="gap:8px">' +
        '<span style="color:var(--' + (c.level === 'err' ? 'err' : 'warn') + ');margin-top:2px">' + STJ.icon('alert', 16) + '</span>' +
        '<div class="grow"><div class="strong small">' + U.esc(c.title) + '</div>' +
        '<div class="tiny dim mt4">' + U.esc(c.detail) + '</div>' +
        (c.date ? '<div class="tiny dim mt4">' + U.fmtDate(c.date, 'mdw') + '</div>' : '') + '</div>' +
        '<button class="btn xs ghost" data-dismiss="' + U.attr(c.id) + '">忽略</button>' +
        '</div></div>';
    }).join('') + '</div>' +
      '<div class="row mt12" style="justify-content:center">' +
      '<button class="btn sm ghost" data-undismiss>恢复所有已忽略的提醒</button></div>';
  }

  /* ============================ 主页面 ============================ */
  /* ============================ 批量操作（说明书 8.5） ============================ */
  function itIds() {
    return Object.keys(itSel).filter(function (k) { return itSel[k]; });
  }

  function renderItBatch(trip) {
    var n = itIds().length;
    STJ.ui.batchBar({
      count: n,
      actions: [
        { label: '改类型', onClick: function () { itBatchType(trip); } },
        { label: '改状态', onClick: function () { itBatchStatus(trip); } },
        { label: '移到日期', onClick: function () { itBatchMove(trip); } },
        { label: '删除', cls: 'danger', onClick: function () { itBatchDelete(trip); } }
      ],
      onCancel: exitItBatch
    });
  }

  function exitItBatch() {
    itBatch = false;
    itSel = {};
    STJ.ui.batchRemove();
    STJ.router.render();
  }

  function itBatchRows(ids) {
    return ids.map(function (id) { return R.get('itinerary', id); }).filter(Boolean);
  }

  function itBatchType(trip) {
    var ids = itIds();
    if (!ids.length) { UI.toast('先选择行程', 'warn'); return; }
    STJ.form.open({
      title: '批量修改类型（' + ids.length + ' 条）',
      fields: [{ key: 'type', label: '新类型', type: 'select', options: E.itemType, required: true }],
      value: { type: '景点' },
      submitText: '应用',
      onSubmit: function (v) {
        var rows = itBatchRows(ids);
        rows.forEach(function (r) { r.type = v.type; r.updatedAt = Date.now(); });
        return R.saveMany('itinerary', rows).then(function () {
          UI.toast('已改为「' + v.type + '」');
          exitItBatch();
        });
      }
    });
  }

  function itBatchStatus(trip) {
    var ids = itIds();
    if (!ids.length) { UI.toast('先选择行程', 'warn'); return; }
    STJ.form.open({
      title: '批量修改状态（' + ids.length + ' 条）',
      fields: [{ key: 'status', label: '新状态', type: 'select', options: E.itemStatus, required: true }],
      value: { status: '已完成' },
      submitText: '应用',
      onSubmit: function (v) {
        var rows = itBatchRows(ids);
        rows.forEach(function (r) { r.status = v.status; r.updatedAt = Date.now(); });
        return R.saveMany('itinerary', rows).then(function () {
          UI.toast('已改为「' + v.status + '」');
          exitItBatch();
        });
      }
    });
  }

  function itBatchMove(trip) {
    var ids = itIds();
    if (!ids.length) { UI.toast('先选择行程', 'warn'); return; }
    var days = A.tripDays(trip);
    var opts = [];
    for (var i = 0; i < days; i++) {
      var d = U.addDays(trip.startDate, i);
      opts.push({ value: d, label: '第 ' + (i + 1) + ' 天 · ' + U.fmtDate(d, 'mdw') });
    }
    STJ.form.open({
      title: '移动到日期（' + ids.length + ' 条）',
      fields: [{ key: 'date', label: '目标日期', type: 'select', options: opts, required: true }],
      value: { date: trip.startDate },
      submitText: '移动',
      onSubmit: function (v) {
        var rows = itBatchRows(ids);
        var base = itemsOfDay(trip.id, v.date).length * 10;
        rows.forEach(function (r, i) {
          r.date = v.date;
          r.order = base + (i + 1) * 10;
          r.updatedAt = Date.now();
        });
        return R.saveMany('itinerary', rows).then(function () {
          UI.toast('已移动 ' + rows.length + ' 条行程');
          exitItBatch();
        });
      }
    });
  }

  function itBatchDelete(trip) {
    var ids = itIds();
    if (!ids.length) { UI.toast('先选择行程', 'warn'); return; }
    UI.confirm('删除 ' + ids.length + ' 条行程？会进入回收站，可恢复。', { danger: true, okText: '删除' })
      .then(function (ok) {
        if (!ok) return;
        ids.reduce(function (p, id) {
          return p.then(function () { return R.remove('itinerary', id, { undoLabel: '批量删除行程' }); });
        }, Promise.resolve()).then(function () {
          UI.toast('已删除 ' + ids.length + ' 条');
          exitItBatch();
        });
      });
  }

  /** 长按整条行程拖动排序（触屏可用），放手后时间自动顺延 */
  function bindTopDrag(root, trip) {
    var timer = null, card = null, ghost = null, sx = 0, sy = 0, ox = 0, oy = 0, active = false;
    function reset() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
      if (card) card.classList.remove('ip-dragging');
      ghost = null; card = null; active = false;
      document.body.style.overflow = '';
    }
    root.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var row = e.target.closest('.tl-item > [data-item], .unassigned > [data-item], .ip-body > [data-item]');
      if (!row) return;
      card = row; sx = e.clientX; sy = e.clientY;
      var r = row.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top;
      function startGhost() {
        if (!card) return;
        active = true;
        ghost = card.cloneNode(true);
        ghost.className = card.className + ' ip-ghost';
        ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px'; ghost.style.width = r.width + 'px';
        document.body.appendChild(ghost);
        card.classList.add('ip-dragging');
        document.body.style.overflow = 'hidden';
        if (navigator.vibrate) { try { navigator.vibrate(15); } catch (err) { } }
      }
      if (e.pointerType === 'mouse') {
        /* 桌面：按住拖动 4px 即开始，点击不触发 */
        timer = null;
      } else {
        timer = setTimeout(function () { timer = null; startGhost(); }, 420);
      }
      root._startGhost = startGhost;
    }, { passive: true });
    root.addEventListener('pointermove', function (e) {
      if (!card) return;
      if (!active) {
        if (Math.abs(e.clientX - sx) > 4 || Math.abs(e.clientY - sy) > 4) {
          if (timer) { clearTimeout(timer); timer = null; }
          if (e.pointerType === 'mouse' && root._startGhost) root._startGhost();
          else card = null;
          if (!active) return;
        } else return;
      }
      e.preventDefault();
      if (ghost) { ghost.style.left = (e.clientX - ox) + 'px'; ghost.style.top = (e.clientY - oy) + 'px'; }
    }, { passive: false });
    root.addEventListener('pointerup', function (e) {
      if (!card || !active) { reset(); return; }
      e.preventDefault(); e.stopPropagation();
      childDragEndedAt = Date.now();
      if (ghost) ghost.style.display = 'none';
      var el = document.elementFromPoint(e.clientX, e.clientY);
      if (ghost) ghost.style.display = '';
      var dragId = card.getAttribute('data-item');
      var dragRec = R.get('itinerary', dragId);
      var targetEl = el ? el.closest('[data-item]') : null;
      var dayEl = el ? el.closest('[data-day]') : null;
      var target = targetEl && targetEl !== card ? R.get('itinerary', targetEl.getAttribute('data-item')) : null;
      reset();
      if (!dragRec) return;
      var oldDate = dragRec.date, patch = null;
      if (target) {
        if (!target.parentId && target.date === dragRec.date) {
          reorder(trip, dragId, target.id);
          return;
        }
        patch = {
          date: target.date,
          parentId: target.parentId || (targetEl && targetEl.closest('.i-child-row') ? target.id : ''),
          order: (Number(target.order) || 0) + 0.5
        };
      } else if (dayEl) {
        patch = { date: dayEl.getAttribute('data-day'), parentId: '', order: 9999 };
      }
      if (!patch) return;
      Object.assign(dragRec, patch);
      R.save('itinerary', dragRec, { undoLabel: '移动行程' }).then(function () {
        UI.toast('已移动「' + dragRec.title + '」，时间自动顺延', 'ok', 1800);
        return retimeDay(trip.id, oldDate);
      }).then(function () {
        return retimeDay(trip.id, dragRec.date);
      }).then(function () {
        STJ.router.render();
      });
    });
    root.addEventListener('pointercancel', reset);
  }

  /** 子景点/子项长按拖动：可放到任意一天或任意行程下面 */
  function bindChildDrag(root, trip) {
    var timer = null, card = null, ghost = null, sx = 0, sy = 0, ox = 0, oy = 0, active = false;

    function clearTimer() { if (timer) { clearTimeout(timer); timer = null; } }
    function reset() {
      clearTimer();
      if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
      if (card) card.classList.remove('ip-dragging');
      ghost = null; card = null; active = false;
      document.body.style.overflow = '';
    }
    function moveGhost(x, y) {
      if (ghost) { ghost.style.left = (x - ox) + 'px'; ghost.style.top = (y - oy) + 'px'; }
    }

    root.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var row = e.target.closest('.i-child-row [data-item]');
      if (!row) return;
      card = row; sx = e.clientX; sy = e.clientY;
      var r = row.getBoundingClientRect();
      ox = e.clientX - r.left; oy = e.clientY - r.top;
      timer = setTimeout(function () {
        timer = null;
        if (!card) return;
        active = true;
        ghost = card.cloneNode(true);
        ghost.className = card.className + ' ip-ghost';
        ghost.style.left = r.left + 'px';
        ghost.style.top = r.top + 'px';
        ghost.style.width = r.width + 'px';
        document.body.appendChild(ghost);
        card.classList.add('ip-dragging');
        document.body.style.overflow = 'hidden';
        if (navigator.vibrate) { try { navigator.vibrate(15); } catch (err) { } }
      }, 420);
    }, { passive: true });

    root.addEventListener('pointermove', function (e) {
      if (!card) return;
      if (!active) {
        if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) {
          clearTimer(); card = null;
        }
        return;
      }
      e.preventDefault();
      moveGhost(e.clientX, e.clientY);
    }, { passive: false });

    function finish(e) {
      if (!card) { reset(); return; }
      if (!active) { reset(); return; }
      e.preventDefault();
      e.stopPropagation();
      childDragEndedAt = Date.now();
      if (ghost) ghost.style.display = 'none';
      var el = document.elementFromPoint(e.clientX, e.clientY);
      if (ghost) ghost.style.display = '';
      var dragRec = R.get('itinerary', card.getAttribute('data-item'));
      if (!el || !dragRec) { reset(); return; }
      var targetCard = el.closest('[data-item]');
      var dayEl = el.closest('[data-day]');
      var target = targetCard && targetCard !== card ? R.get('itinerary', targetCard.getAttribute('data-item')) : null;
      var oldDate = dragRec.date;
      if (target) {
        dragRec.parentId = target.parentId || target.id;
        dragRec.date = target.date;
        dragRec.order = (Number(target.order) || 0) + 0.5;
      } else if (dayEl) {
        dragRec.parentId = '';
        dragRec.date = dayEl.getAttribute('data-day');
        dragRec.order = 9999;
      } else { reset(); return; }
      if (dragRec.date === oldDate && !target) { reset(); return; }
      var newDate = dragRec.date;
      reset();
      R.save('itinerary', dragRec, { undoLabel: '移动子项' }).then(function () {
        UI.toast('已移动「' + dragRec.title + '」', 'ok', 1600);
        return retimeDay(trip.id, oldDate);
      }).then(function () {
        return retimeDay(trip.id, newDate);
      }).then(function () {
        STJ.router.render();
      });
    }
    root.addEventListener('pointerup', finish);
    root.addEventListener('pointercancel', reset);
  }

  function renderTripItinerary(trip, opt) {
    opt = opt || {};
    var inTrip = !!opt.tripSection;
    /* 切换旅行时重置批量态；同一旅行内的重绘保留选择 */
    if (itBatchTrip !== trip.id) { itBatch = false; itSel = {}; itBatchTrip = trip.id; }
    var mode = U.prefGet(MODE_KEY, 'timeline');
    /* 旅行内的每日行程不提供「列表」界面；独立「行程」页保留全部视图 */
    var modes = inTrip ? [
      { k: 'timeline', label: '时间轴' },
      { k: 'calendar', label: '日历' },
      { k: 'map', label: '地图' },
      { k: 'overview', label: '总览' }
    ] : [
      { k: 'timeline', label: '时间轴' },
      { k: 'list', label: '列表' },
      { k: 'calendar', label: '日历' },
      { k: 'map', label: '地图' },
      { k: 'overview', label: '总览' }
    ];
    if (inTrip && mode === 'list') mode = 'timeline';
    var body = mode === 'timeline' ? viewTimeline(trip, inTrip ? { foldPast: true, expandDays: true } : null)
      : mode === 'list' ? viewList(trip)
        : mode === 'calendar' ? viewCalendar(trip)
          : mode === 'map' ? viewMap(trip)
            : viewOverview(trip);

    var checks = V.checkItinerary(trip.id).concat(V.checkAccommodation(trip.id));

    var html = '<div class="page">' +
      '<div class="row mb12" style="gap:8px">' +
      '<div class="seg" style="flex:1">' + modes.map(function (m) {
        return '<button class="' + (mode === m.k ? 'on' : '') + '" data-mode="' + m.k + '">' + m.label + '</button>';
      }).join('') + '</div>' +
      '<button class="btn icon' + (itBatch ? ' primary' : '') + '" data-it-batch aria-label="批量操作">' +
      STJ.icon('list', 17) + '</button></div>' +
      (checks.length ? '<button class="note warn mb12" style="width:100%;text-align:left" data-show-checks>' +
        STJ.icon('alert', 16) + '<div><b>' + checks.length + ' 条安排提醒</b>　点击查看（只提示，不自动修改）</div></button>' : '') +
      body +
      '<div style="height:70px"></div></div>';

    return {
      title: '每日行程',
      subtitle: trip.title + ' · ' + A.tripDays(trip) + ' 天',
      html: html,
      actions: '<button class="tb-btn" data-add-day aria-label="添加日期">' + STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        if (itBatch) renderItBatch(trip);
        paintItemImages(root);
        bindTopDrag(root, trip);
        if (inTrip) bindChildDrag(root, trip);
        root.addEventListener('click', function (e) {
          if (Date.now() - childDragEndedAt < 400) return;
          var fold = e.target.closest('[data-fold-item]');
          if (fold) {
            var fid = fold.getAttribute('data-fold-item');
            U.pref('itin_fold_' + fid, U.prefGet('itin_fold_' + fid, '0') === '1' ? '0' : '1');
            STJ.router.render();
            return;
          }
          var m = e.target.closest('[data-mode]');
          if (m) { U.pref(MODE_KEY, m.getAttribute('data-mode')); STJ.router.render(); return; }

          var add = e.target.closest('[data-add-item]');
          if (add) { openItemForm(trip, null, { date: add.getAttribute('data-add-item') }); return; }

          var dayTg = e.target.closest('[data-day-toggle]');
          if (dayTg && inTrip) {
            var dd = dayTg.getAttribute('data-day-toggle');
            U.pref('itin_day_open_' + dd, U.prefGet('itin_day_open_' + dd, '0') === '1' ? '0' : '1');
            STJ.router.render();
            return;
          }

          if (e.target.closest('[data-it-batch]')) {
            itBatch = !itBatch;
            itSel = {};
            STJ.router.render();
            return;
          }

          var st = e.target.closest('[data-cycle-status]');
          if (st) {
            var sid = st.getAttribute('data-cycle-status');
            var rec0 = R.get('itinerary', sid);
            if (rec0) {
              var cur = STATUS_CYCLE.indexOf(rec0.status);
              rec0.status = STATUS_CYCLE[(cur + 1) % STATUS_CYCLE.length];
              R.save('itinerary', rec0, { undoLabel: '改行程状态' }).then(function () {
                UI.toast('「' + rec0.title + '」→ ' + rec0.status, 'ok', 1800);
                STJ.router.render();
              });
            }
            return;
          }

          var child = e.target.closest('[data-add-child]');
          if (child) {
            var parent = R.get('itinerary', child.getAttribute('data-add-child'));
            if (parent) {
              openItemForm(trip, null, { date: parent.date, parentId: parent.id, placeName: parent.placeName || '' });
            }
            return;
          }

          var it = e.target.closest('[data-item]');
          if (it && !e.target.closest('[data-drag]')) {
            var iid = it.getAttribute('data-item');
            if (itBatch) {
              itSel[iid] = !itSel[iid];
              it.classList.toggle('picked', !!itSel[iid]);
              renderItBatch(trip);
              return;
            }
            var rec = R.get('itinerary', iid);
            if (rec) openItemForm(trip, rec);
            return;
          }

          if (e.target.closest('[data-show-checks]')) {
            UI.sheet({ title: '安排检查', body: checksPanel(trip) });
            return;
          }

          var dis = e.target.closest('[data-dismiss]');
          if (dis) {
            V.dismiss(trip.id, dis.getAttribute('data-dismiss')).then(function () {
              UI.toast('已忽略这条提醒');
              STJ.router.render();
            });
            return;
          }

          if (e.target.closest('[data-undismiss]')) {
            V.undismissAll(trip.id).then(function () { UI.toast('已恢复所有提醒'); STJ.router.render(); });
            return;
          }

          if (e.target.closest('[data-add-day]')) { addDay(trip); return; }

          var cd = e.target.closest('[data-cal-day]');
          if (cd) {
            showDay(cd.getAttribute('data-cal-day'));
            return;
          }

          var cal = e.target.closest('[data-cal]');
          if (cal) {
            /* 缺省用旅行起始月（与 viewCalendar 一致），不是系统当前月 */
            var base = U.toDate(trip.startDate) || new Date();
            var st = U.prefGet('itin_cal_' + trip.id, null) ||
              { y: base.getFullYear(), m: base.getMonth() };
            var delta = Number(cal.getAttribute('data-cal'));
            var nm = st.m + delta, ny = st.y;
            if (nm < 0) { nm = 11; ny--; }
            if (nm > 11) { nm = 0; ny++; }
            U.pref('itin_cal_' + trip.id, { y: ny, m: nm });
            STJ.router.render();
            return;
          }

          var jc = e.target.closest('[data-jump-check]');
          if (jc) {
            UI.sheet({ title: '当天提醒', body: checksPanel(trip) });
            return;
          }
        });

        // 拖拽排序（说明书 8.5：排序后必须立即持久化顺序值）
        var dragging = null;
        root.addEventListener('dragstart', function (e) {
          var card = e.target.closest('[data-item]');
          if (!card || !card.getAttribute('draggable')) return;
          dragging = card.getAttribute('data-item');
          card.classList.add('dragging');
          try { e.dataTransfer.setData('text/plain', dragging); e.dataTransfer.effectAllowed = 'move'; } catch (x) { }
        });
        root.addEventListener('dragover', function (e) {
          if (!dragging) return;
          var card = e.target.closest('[data-item]');
          if (!card) return;
          e.preventDefault();
          root.querySelectorAll('.drop-hint').forEach(function (x) { x.classList.remove('drop-hint'); });
          card.classList.add('drop-hint');
        });
        root.addEventListener('drop', function (e) {
          if (!dragging) return;
          var card = e.target.closest('[data-item]');
          if (!card) return;
          e.preventDefault();
          var targetId = card.getAttribute('data-item');
          card.classList.remove('drop-hint');
          if (targetId === dragging) { dragging = null; return; }
          reorder(trip, dragging, targetId).then(function () {
            dragging = null;
            STJ.router.render();
          });
        });
        root.addEventListener('dragend', function () {
          dragging = null;
          root.querySelectorAll('.dragging').forEach(function (x) { x.classList.remove('dragging'); });
          root.querySelectorAll('.drop-hint').forEach(function (x) { x.classList.remove('drop-hint'); });
        });
      }
    };
  }

  /**
   * 按当前顺序重排时间：保留第一项的开始时间与每项时长，依次顺延。
   * 拖动改变顺序后自动调用；用户仍可在表单里手动改时间。
   */
  function retimeDay(tripId, date) {
    var list = R.byTrip('itinerary', tripId)
      .filter(function (i) { return i.date === date && i.startTime && !i.parentId; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    if (list.length < 2) return Promise.resolve([]);
    var cursor = U.toMin(list[0].startTime);
    var changed = [];
    list.forEach(function (it, idx) {
      var s0 = U.toMin(it.startTime), e0 = U.toMin(it.endTime);
      var dur = Number(it.duration) || (s0 != null && e0 != null && e0 > s0 ? e0 - s0 : 0) || 60;
      var ns = idx === 0 ? s0 : cursor;
      var ne = ns + dur;
      var nsTxt = U.fromMin(ns), neTxt = U.fromMin(ne);
      if (it.startTime !== nsTxt || it.endTime !== neTxt) {
        it.startTime = nsTxt;
        it.endTime = neTxt;
        it.duration = dur;
        changed.push(it);
      }
      cursor = ne;
    });
    return changed.length ? R.saveMany('itinerary', changed) : Promise.resolve([]);
  }

  /** 把 dragId 移到 targetId 之前（同一天） */
  function reorder(trip, dragId, targetId) {
    var drag = R.get('itinerary', dragId);
    var target = R.get('itinerary', targetId);
    if (!drag || !target) return Promise.resolve(false);
    if (drag.date !== target.date) {
      // 跨日拖拽：同时更新所属日期与顺序，两天的时段都要重排
      var fromDate = drag.date;
      return UI.confirm('把「' + drag.title + '」移到 ' + U.fmtDate(target.date, 'mdw') + '？')
        .then(function (ok) {
          if (!ok) return false;
          drag.date = target.date;
          drag.order = (Number(target.order) || 0) - 1;
          return R.save('itinerary', drag, { undoLabel: '移动行程' }).then(function () {
            return retimeDay(trip.id, fromDate);
          }).then(function () {
            return retimeDay(trip.id, target.date);
          }).then(function () {
            UI.toast('已移到 ' + U.fmtDate(target.date, 'md') + '，时间已自动顺延');
            return true;
          });
        });
    }
    var list = itemsOfDay(trip.id, drag.date).filter(function (i) { return i.id !== drag.id; });
    var at = list.findIndex(function (i) { return i.id === target.id; });
    list.splice(at < 0 ? list.length : at, 0, drag);
    var changed = [];
    list.forEach(function (it, idx) {
      var v = (idx + 1) * 10;
      if (it.order !== v) { it.order = v; changed.push(it); }
    });
    if (!changed.length) return Promise.resolve(false);
    return R.saveMany('itinerary', changed).then(function () {
      return retimeDay(trip.id, drag.date);
    }).then(function () {
      UI.toast('顺序已保存，时间已跟着顺延');
      return true;
    });
  }

  /* ---------------- 日期增删 ---------------- */
  function addDay(trip) {
    var days = daysOf(trip);
    var last = days.length ? days[days.length - 1].date : trip.endDate;
    STJ.form.open({
      title: '添加日期',
      fields: [
        { key: 'date', label: '日期', type: 'date', required: true, default: U.dateStr(U.addDays(last, 1)) },
        { key: 'title', label: '这一天做什么（可选）', span: 2 }
      ],
      value: { date: U.dateStr(U.addDays(last, 1)) },
      onSubmit: function (v) {
        var exists = R.find('trip_days', function (d) { return d.tripId === trip.id && d.date === v.date; });
        if (exists) { UI.toast('这一天已经在行程里了'); return; }
        return R.save('trip_days', {
          id: 'day_' + trip.id + '_' + v.date, tripId: trip.id, date: v.date,
          index: days.length, title: v.title || '', notes: ''
        }, { undoLabel: '添加日期' }).then(function () {
          return R.save('trips', Object.assign({}, trip, {
            startDate: v.date < trip.startDate ? v.date : trip.startDate,
            endDate: v.date > trip.endDate ? v.date : trip.endDate,
            daysOverride: null
          }), { undoLabel: '调整旅行日期' });
        }).then(function () {
          UI.toast('已添加日期');
          STJ.router.render();
        });
      }
    });
  }

  function showDay(date) {
    var trip = A.currentTrip();
    var list = R.all('itinerary').filter(function (i) { return i.date === date; });
    var html = list.length ? '<div class="col" style="gap:8px">' + list.map(function (i) {
      var t = R.get('trips', i.tripId);
      return '<button class="item" data-open="' + U.attr(i.id) + '">' +
        '<span class="item-ico" data-tone="' + A.itemTypeTone(i.type) + '">' + STJ.icon(A.itemTypeIcon(i.type), 18) + '</span>' +
        '<span class="item-main"><span class="item-title">' + U.esc(i.title) + '</span>' +
        '<span class="item-sub">' + (i.startTime || '灵活') + (t ? ' · ' + U.esc(t.title) : '') + '</span></span></button>';
    }).join('') + '</div>' : '<p class="small muted">这一天没有安排。</p>';
    var sh = UI.sheet({ title: U.fmtDate(date, 'full'), body: html });
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-open]');
      if (!b) return;
      var rec = R.get('itinerary', b.getAttribute('data-open'));
      var t = rec && R.get('trips', rec.tripId);
      sh.close();
      if (rec && t) openItemForm(t, rec);
    });
  }

  /* ============================ 注册页面 ============================ */
  STJ.pages.itinerary = function (ctx) {
    var tripId = ctx.params.tripId;
    var trip = tripId ? tripOf(tripId) : A.currentTrip();

    if (!trip) {
      return {
        title: '每日行程',
        html: '<div class="page">' + UI.empty({
          icon: 'calendar', title: '还没有旅行',
          text: '行程属于某一次旅行。先建立旅行，再来排每天的活动。',
          actions: [{ label: '新建旅行', icon: 'plus', cls: 'primary', onClick: function () { STJ.pages.newTripForm(); } }]
        }) + '</div>'
      };
    }

    if (!tripId) {
      // 未指定旅行时：若有多条，给一个选择
      var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
      if (trips.length > 1) {
        var cur = A.currentTrip();
        if (cur && cur.id !== trip.id) trip = cur;
      }
    }

    var out = renderTripItinerary(trip, { tripSection: false });
    out.actions = out.actions + '<button class="tb-btn" data-trip-switch aria-label="切换旅行">' +
      STJ.icon('swap', 19) + '</button>';
    var oldMount = out.mount;
    out.mount = function (root, c) {
      oldMount(root, c);
      root.addEventListener('click', function (e) {
        if (e.target.closest('[data-trip-switch]')) tripSwitch(trip);
      });
    };
    return out;
  };

  function tripSwitch(current) {
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    var html = '<div class="col" style="gap:6px">' + trips.map(function (t) {
      return '<button class="list-row" data-pick="' + U.attr(t.id) + '">' +
        '<span class="lr-ico" data-tone="' + A.statusTone(A.liveStatus(t)) + '">' + STJ.icon('flag', 17) + '</span>' +
        '<span class="lr-name nowrap">' + U.esc(t.title) + '</span>' +
        (t.id === current.id ? '<span class="badge" data-tone="ice">当前</span>' : '') +
        '</button>';
    }).join('') + '</div>' +
      '<button class="btn block mt12" data-new>' + STJ.icon('plus', 16) + '新建旅行</button>';
    var sh = UI.sheet({ title: '切换旅行', body: html });
    sh.body.addEventListener('click', function (e) {
      var p = e.target.closest('[data-pick]');
      if (p) { sh.close(); STJ.router.go('itinerary/' + p.getAttribute('data-pick')); return; }
      if (e.target.closest('[data-new]')) { sh.close(); STJ.pages.newTripForm(); }
    });
  }

  /* 旅行详情里的行程分区 */
  STJ.tripSection('itinerary', function (trip) {
    STJ.router.onUnmount(function () { STJ.ui.batchRemove(); });
    return renderTripItinerary(trip, { tripSection: true });
  });

  /* 地图分区：按经纬度比例绘制分布示意（说明书 10.1 地图为可选增强） */
  STJ.tripSection('map', function (trip) {
    var out = STJ.sectionShell(trip, '地图路线', '真实地图，可拖动与缩放；点标记查看行程',
      '', viewMap(trip));
    STJ.router.afterRender(function (root, ctx) {
      if (!ctx || ctx.name !== 'trip' || ctx.params.section !== 'map') return;
      var host = root.querySelector('[data-trip-map]');
      if (!host || host.dataset.ready) return;
      host.dataset.ready = '1';
      var list = R.byTrip('itinerary', trip.id).filter(function (i) { return i.lat != null && i.lng != null; });
      STJ.map.create(host, {
        points: list.map(function (i) {
          return { lat: Number(i.lat), lng: Number(i.lng), label: U.truncate(i.title, 10), itemId: i.id };
        }),
        onPick: function (p) {
          var rec = R.get('itinerary', p.itemId);
          if (rec) openItemForm(trip, rec);
        }
      });
    });
    return out;
  });

  /* 全局搜索跳转用 */
  STJ.itineraryUI = {
    create: function (trip) {
      if (!trip) { STJ.pages.newTripForm(); return; }
      return openItemForm(trip);
    },
    edit: function (rec) {
      var trip = rec ? R.get('trips', rec.tripId) : null;
      if (!trip) { UI.toast('找不到所属旅行', 'err'); return; }
      return openItemForm(trip, rec);
    },
    itemsOfDay: itemsOfDay, daysOf: daysOf, dayLoad: dayLoad, reorder: reorder,
    viewTimeline: viewTimeline, itemCard: itemCard
  };
})(window);
