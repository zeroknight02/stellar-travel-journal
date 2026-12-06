/* ============================================================================
   modules/expenses.js · 费用与预算
   说明书第十四章强制条款：
     14.2 原始金额与原始币种永久保留，折算金额只是派生值；每笔保存汇率与汇率日期
     14.3 预算：总预算 + 分项预算，超支要醒目但不打扰（不弹阻断式对话框）
     14.4 多币种：统计按用户设定币种折算，汇率手动维护，按记录日期保存快照
     14.6 统计口径：默认以「费用记录」为唯一来源，订单金额仅作参考，退款用负数冲抵
   v61：按用户要求移除分摊与结算，费用只记录「谁付的钱」，不再拆份额。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  var TAB = 'list';

  function catIcon(cat) {
    return ({
      '机票': 'plane', '火车票': 'train', '汽车票': 'train', '租车': 'car',
      '公共交通': 'route', '酒店住宿': 'bed', '餐饮': 'scissors', '景点门票': 'ticket',
      '娱乐活动': 'star', '购物': 'wallet', '保险': 'shield', '签证': 'doc',
      '通信': 'wifi', '停车': 'car', '油费': 'fuel', '过路费': 'route', '其他': 'coin'
    })[cat] || 'coin';
  }

  function catTone(cat) {
    return ({
      '机票': 'ice', '火车票': 'primary', '酒店住宿': 'accent', '餐饮': 'gold',
      '景点门票': 'ok', '购物': 'warn', '娱乐活动': 'accent', '保险': 'ok'
    })[cat] || 'muted';
  }

  /* ============================ 表单 ============================ */
  function fields(trip) {
    return [
      { key: 'title', label: '费用名称', required: true, span: 2, placeholder: '如：清水寺门票' },
      { key: 'date', label: '发生日期', type: 'date', required: true },
      { key: 'category', label: '费用分类', type: 'select', options: E.expenseCat, allowCustom: true },
      { key: 'amountMinor', label: '金额', type: 'money', currencyKey: 'currency', required: true },
      { key: 'payMethod', label: '支付方式', type: 'select', options: ['现金', '银行卡', '移动支付', '积分'] },
      { key: 'payStatus', label: '支付状态', type: 'select', options: E.payStatus },
      { key: 'payer', label: '支付人', type: 'select', options: [{ value: '', label: '未指定' }].concat(
        R.byTrip('travelers', trip.id).map(function (t) { return { value: t.id, label: t.name }; })
      ) },
      { key: 'isRefund', label: '这是一笔退款', type: 'checkbox', checkLabel: '标记为退款（以负数冲抵）', span: 2 },
      { key: 'bookingId', label: '关联订单', type: 'select', span: 2,
        options: [{ value: '', label: '不关联' }].concat(
          R.byTrip('bookings', trip.id).map(function (b) {
            return { value: b.id, label: (b.title || '订单') + (b.no ? ' · ' + b.no : '') };
          })
        ) },
      { key: 'files', label: '票据照片', type: 'file', multiple: true, accept: 'image/*,.pdf', span: 2,
        hint: '可多选；单文件不超过 12MB。图片与 PDF 都会存入本地数据库' },
      { key: 'note', label: '备注', type: 'textarea', span: 2, rows: 2 }
    ];
  }

  function create(trip, preset) {
    if (!trip) { STJ.pages.newTripForm(); return; }
    var travelers = R.byTrip('travelers', trip.id);
    var value = Object.assign({
      date: U.todayStr(),
      currency: trip.currency || STJ.currency.base(),
      category: '餐饮',
      payMethod: '移动支付',
      payStatus: '已付',
      payer: travelers.length === 1 ? travelers[0].id : ''
    }, preset || {});
    openForm(trip, null, value);
  }

  function openForm(trip, rec, presetValue) {
    var isNew = !rec;
    var value = rec ? Object.assign({}, rec) : (presetValue || {});
    if (rec && rec.isRefund && rec.amountMinor > 0) value.amountMinor = -rec.amountMinor;

    var sh = STJ.form.open({
      title: isNew ? '记一笔费用' : '编辑费用',
      fields: fields(trip),
      value: value,
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('expenses', rec.id, { undoLabel: '删除费用' }).then(function () {
          UI.toast('已删除，预算统计已更新');
          STJ.router.render();
        });
      },
      extraHtml: rec ? STJ.attach.listHtml('expenses', rec.id, { label: '已有票据' }) : '',
      onSubmit: function (v, files) {
        var base = trip.currency || STJ.currency.base();
        var currency = v.currency || base;
        var amount = Number(v.amountMinor) || 0;
        if (v.isRefund === true && amount > 0) amount = -amount;
        var snap = STJ.currency.snapshot(currency, base, v.date);

        var out = Object.assign({}, rec || {}, {
          tripId: trip.id,
          title: v.title.trim(),
          date: v.date || U.todayStr(),
          category: v.category || '其他',
          amountMinor: amount,
          currency: currency,
          rate: snap.rate,
          rateDate: snap.rateDate,
          baseCurrency: base,
          baseAmountMinor: U.toMinor(U.toMajor(amount, currency) * snap.rate, base),
          payMethod: v.payMethod || '现金',
          payStatus: v.payStatus || '已付',
          payer: v.payer || '',
          isRefund: amount < 0,
          note: v.note || '',
          bookingId: v.bookingId || (presetValue && presetValue.bookingId) || (rec && rec.bookingId) || null
        });
        if (!out.id) { out.id = U.uid('exp'); out.createdAt = Date.now(); }
        return R.save('expenses', out, { undoLabel: isNew ? '新增费用' : '编辑费用' }).then(function () {
          return STJ.attach.saveFiles('expenses', out.id, files && files.files, 'receipt');
        }).then(function () {
          UI.toast(isNew ? '已记录' : '已保存');
          STJ.router.render();
        });
      }
    });
    return sh;
  }

  /* ============================ 预算 ============================ */
  function budgetForm(trip) {
    var bg = A.tripBudget(trip.id) || { tripId: trip.id, currency: trip.currency, totalMinor: 0, items: [] };
    var cats = bg.items || [];

    var html = '<div class="field"><label class="field-label">总预算（' + U.esc(bg.currency || 'CNY') + '）</label>' +
      '<input class="input" type="number" inputmode="decimal" step="any" id="bgTotal" value="' +
      U.attr(bg.totalMinor ? U.toMajor(bg.totalMinor, bg.currency) : '') + '" placeholder="0.00"></div>' +
      '<div class="field"><label class="field-label">分项预算</label>' +
      '<div id="bgItems" class="col" style="gap:6px"></div>' +
      '<div class="input-row mt8"><select class="select" id="bgCat">' +
      E.expenseCat.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="btn sm" id="bgAdd">' + STJ.icon('plus', 14) + '添加</button></div>' +
      '<div class="field-hint">分项预算留空表示不单独限制，只统计实际支出</div></div>';

    var sh = UI.sheet({
      title: '预算设置', body: html,
      footer: [
        { label: '取消', cls: 'ghost', onClick: function () { sh.close(); } },
        { label: '保存', cls: 'primary', icon: 'check', onClick: save }
      ]
    });

    var items = cats.map(function (x) { return { category: x.category, minor: x.minor }; });

    function renderItems() {
      var box = sh.body.querySelector('#bgItems');
      box.innerHTML = items.length ? items.map(function (it, i) {
        return '<div class="row" style="gap:6px">' +
          '<span class="tag" style="flex:none;min-width:74px;text-align:center">' + U.esc(it.category) + '</span>' +
          '<input class="input" type="number" step="any" style="flex:1;min-height:38px" data-bi="' + i + '" value="' +
          (it.minor ? U.toMajor(it.minor, bg.currency) : '') + '" placeholder="预算金额">' +
          '<button class="btn sm danger" data-bd="' + i + '">' + STJ.icon('trash', 14) + '</button></div>';
      }).join('') : '<div class="tiny dim">还没有分项预算</div>';

      box.querySelectorAll('[data-bi]').forEach(function (el) {
        el.addEventListener('input', function () {
          items[+el.getAttribute('data-bi')].minor = U.toMinor(el.value, bg.currency);
        });
      });
      box.querySelectorAll('[data-bd]').forEach(function (el) {
        el.addEventListener('click', function () {
          items.splice(+el.getAttribute('data-bd'), 1);
          renderItems();
        });
      });
    }

    sh.body.querySelector('#bgAdd').addEventListener('click', function () {
      var cat = sh.body.querySelector('#bgCat').value;
      if (items.some(function (x) { return x.category === cat; })) { UI.toast('这个分类已经有预算了'); return; }
      items.push({ category: cat, minor: 0 });
      renderItems();
    });
    renderItems();

    function save() {
      var total = U.toMinor(sh.body.querySelector('#bgTotal').value, bg.currency);
      var rec = {
        id: bg.id || U.uid('bg'),
        tripId: trip.id,
        currency: bg.currency || trip.currency,
        totalMinor: total,
        items: items.filter(function (x) { return x.minor > 0; })
      };
      R.save('budgets', rec, { undoLabel: '设置预算' }).then(function () {
        // 同步到旅行总预算字段，便于列表展示
        trip.budget = total;
        return R.save('trips', trip, { undoLabel: '更新旅行预算', skipUndo: true });
      }).then(function () {
        sh.close();
        UI.toast('预算已保存');
        STJ.router.render();
      });
    }
  }

  /* ============================ 统计 ============================ */
  function summarize(trip, opt) {
    opt = opt || {};
    var base = STJ.currency.base();
    var list = R.byTrip('expenses', trip.id);
    var includeUnpaid = !!opt.includeUnpaid;

    var total = 0, paid = 0, unpaid = 0, refund = 0;
    var byCat = {};
    list.forEach(function (e) {
      // 用记录内保存的汇率重算，不用「当前汇率」重算历史费用
      var amt = STJ.currency.withRecordRate(e, base);
      if (e.payStatus === '未付') { unpaid += amt; if (!includeUnpaid) return; }
      total += amt;
      if (amt < 0) refund += amt;
      else paid += amt;
      byCat[e.category || '其他'] = (byCat[e.category || '其他'] || 0) + amt;
    });

    var bg = A.tripBudget(trip.id);
    var budgetTotal = bg ? bg.totalMinor : 0;
    var days = A.tripDays(trip);

    return {
      total: total, paid: paid, unpaid: unpaid, refund: refund,
      byCat: byCat, base: base, budget: budgetTotal,
      remaining: budgetTotal ? budgetTotal - total : null,
      over: budgetTotal ? Math.max(0, total - budgetTotal) : 0,
      perDay: days ? Math.round(total / days) : 0,
      items: list
    };
  }

  function budgetCard(trip, s) {
    var bg = A.tripBudget(trip.id);
    var rows = '';
    if (bg && bg.items && bg.items.length) {
      rows = bg.items.map(function (it) {
        var spent = s.byCat[it.category] || 0;
        var ratio = it.minor ? spent / it.minor : 0;
        var over = it.minor && spent > it.minor;
        return '<div class="budget-row">' +
          '<div class="budget-top"><span class="bn">' + U.esc(it.category) + '</span>' +
          '<span class="bv' + (over ? ' over' : '') + '">' + U.fmtMinor(spent, s.base) +
          (it.minor ? ' / ' + U.fmtMinor(it.minor, s.base) : '') + '</span></div>' +
          (it.minor ? UI.bar(ratio, over ? 'err' : ratio > .8 ? 'warn' : 'primary') : '') +
          (over ? '<div class="tiny" style="color:var(--err)">超支 ' + U.fmtMinor(spent - it.minor, s.base) + '</div>' : '') +
          '</div>';
      }).join('');
    }

    return '<div class="card">' +
      '<div class="card-h"><h3>预算</h3><div class="h-act">' +
      '<button class="btn xs ghost" data-act="editBudget">' + STJ.icon('edit', 13) + '设置</button></div></div>' +
      (s.budget
        ? '<div class="budget-top"><span class="bn">总预算</span>' +
        '<span class="bv' + (s.over ? ' over' : '') + '">' + U.fmtMinor(s.total, s.base) + ' / ' + U.fmtMinor(s.budget, s.base) + '</span></div>' +
        UI.bar(s.total / s.budget, s.over ? 'err' : s.total / s.budget > .8 ? 'warn' : 'primary') +
        (s.over ? '<div class="tiny mt4" style="color:var(--err)">已超支 ' + U.fmtMinor(s.over, s.base) + '</div>'
          : '<div class="tiny mt4 dim">剩余 ' + U.fmtMinor(s.remaining, s.base) + ' · 每日平均 ' +
          U.fmtMinor(s.perDay, s.base) + '</div>')
        : '<div class="row" style="justify-content:space-between"><span class="small muted">还没有设置总预算</span>' +
        '<button class="btn xs soft" data-act="editBudget">去设置</button></div>') +
      (rows ? '<div class="mt12">' + rows + '</div>' : '') +
      '</div>';
  }

  function statCards(s) {
    return '<div class="grid g2 mt12">' +
      '<div class="stat"><div class="k">' + STJ.icon('coin', 13) + '实际支出</div>' +
      '<div class="v">' + U.fmtMinor(s.paid, s.base, { noSym: true }) + '<small>' + s.base + '</small></div>' +
      '<div class="d">来自费用记录</div></div>' +
      '<div class="stat"><div class="k">' + STJ.icon('clock', 13) + '未支付</div>' +
      '<div class="v">' + U.fmtMinor(s.unpaid, s.base, { noSym: true }) + '<small>' + s.base + '</small></div>' +
      '<div class="d">不计入已支出</div></div>' +
      '<div class="stat"><div class="k">' + STJ.icon('swap', 13) + '退款冲抵</div>' +
      '<div class="v">' + U.fmtMinor(s.refund, s.base, { noSym: true }) + '<small>' + s.base + '</small></div>' +
      '<div class="d">负数费用记录</div></div>' +
      '<div class="stat"><div class="k">' + STJ.icon('calendar', 13) + '每日平均</div>' +
      '<div class="v">' + U.fmtMinor(s.perDay, s.base, { noSym: true }) + '<small>' + s.base + '</small></div>' +
      '<div class="d">按旅行天数</div></div>' +
      '</div>';
  }

  function catChart(s) {
    var cats = Object.keys(s.byCat).filter(function (k) { return s.byCat[k] !== 0; })
      .sort(function (a, b) { return Math.abs(s.byCat[b]) - Math.abs(s.byCat[a]); });
    if (!cats.length) return '';
    var max = Math.max.apply(null, cats.map(function (c) { return Math.abs(s.byCat[c]); }));
    return '<div class="card mt12"><div class="card-h"><h3>分类占比</h3></div>' +
      cats.map(function (c) {
        var v = s.byCat[c];
        return '<div class="budget-row"><div class="budget-top"><span class="bn">' + U.esc(c) + '</span>' +
          '<span class="bv">' + U.fmtMinor(v, s.base) + '　' +
          (s.total ? Math.round(v / s.total * 100) : 0) + '%</span></div>' +
          UI.bar(Math.abs(v) / max, catTone(c) === 'muted' ? 'primary' : catTone(c)) + '</div>';
      }).join('') + '</div>';
  }

  /* ============================ 列表面板 ============================ */
  function expenseList(trip, s) {
    var list = s.items.slice().sort(function (a, b) {
      if (a.date !== b.date) return (b.date || '') < (a.date || '') ? -1 : 1;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
    if (!list.length) {
      return UI.empty({
        icon: 'wallet', title: '还没有记过费用',
        text: '旅行中的每一笔都可以记下来，回来后才知道钱花在哪。',
        actions: [{ label: '记一笔', icon: 'plus', cls: 'primary', onClick: function () { create(trip); } }]
      });
    }
    var groups = U.groupBy(list, function (e) { return e.date || '未标日期'; });
    var dates = Object.keys(groups).sort().reverse();
    /* 默认展开今天（或最近一天），其余收起，避免一屏几百行 */
    var todayKey = dates.indexOf(U.todayStr()) >= 0 ? U.todayStr() : dates[0];

    return dates.map(function (d) {
      var rows = groups[d];
      var dt = rows.reduce(function (sum, e) { return sum + STJ.currency.withRecordRate(e, s.base); }, 0);
      var open = U.prefGet('exp_open_' + trip.id + '_' + d, d === todayKey ? '1' : '0') === '1';
      return '<div class="exp-day" data-exp-day="' + U.attr(d) + '">' +
        '<button class="exp-day-head" data-exp-toggle="' + U.attr(d) + '">' +
        '<span class="ed-date">' + (d === '未标日期' ? d : U.fmtDate(d, 'mdw')) + '</span>' +
        '<span class="ed-meta">' + rows.length + ' 笔</span>' +
        '<span class="ed-sum">' + U.fmtMinor(dt, s.base) + '</span>' +
        '<span class="chev' + (open ? ' up' : '') + '">' + STJ.icon('chev', 15) + '</span></button>' +
        '<div class="exp-day-body" style="display:' + (open ? 'block' : 'none') + '">' +
        rows.map(function (e) {
          var conv = STJ.currency.withRecordRate(e, s.base);
          var isForeign = e.currency !== s.base;
          return '<div class="exp-row" data-exp="' + U.attr(e.id) + '">' +
            '<span class="item-ico" data-tone="' + catTone(e.category) + '" style="width:34px;height:34px">' +
            STJ.icon(catIcon(e.category), 17) + '</span>' +
            '<div class="grow" style="min-width:0">' +
            '<div class="small nowrap">' + U.esc(e.title) +
            (e.isRefund ? ' <span class="tag">退款</span>' : '') + '</div>' +
            '<div class="tiny dim">' + U.esc(e.category) +
            (e.payStatus !== '已付' ? ' · ' + U.esc(e.payStatus) : '') +
            (e.payMethod ? ' · ' + U.esc(e.payMethod) : '') + '</div></div>' +
            '<div class="exp-amt">' + U.fmtMinor(conv, s.base) +
            (isForeign ? '<span class="orig">' + U.fmtMinor(e.amountMinor, e.currency) + '</span>' : '') +
            '</div></div>';
        }).join('') +
        '<button class="exp-add-day" data-exp-add="' + U.attr(d) + '">' + STJ.icon('plus', 12) + '这天再记一笔</button>' +
        '</div></div>';
    }).join('');
  }

  /** 分类占比环形图（SVG，不引图表库） */
  function donutChart(s) {
    var cats = Object.keys(s.byCat).filter(function (k) { return Math.abs(s.byCat[k]) > 0; })
      .sort(function (a, b) { return Math.abs(s.byCat[b]) - Math.abs(s.byCat[a]); }).slice(0, 7);
    if (!cats.length || !s.total) return '';
    var total = cats.reduce(function (n, c) { return n + Math.abs(s.byCat[c]); }, 0);
    var R0 = 52, W = 18, C = R0 + W / 2 + 4;
    var colors = ['#527BFF', '#F4C76A', '#8EDBFF', '#9274F5', '#5AD6A6', '#FFA07A', '#E5739E'];
    var acc = 0;
    var segs = cats.map(function (c, i) {
      var frac = Math.abs(s.byCat[c]) / total;
      var dash = frac * 2 * Math.PI * R0;
      var off = -acc * 2 * Math.PI * R0;
      acc += frac;
      return '<circle cx="' + C + '" cy="' + C + '" r="' + R0 + '" fill="none" stroke="' + colors[i % colors.length] +
        '" stroke-width="' + W + '" stroke-dasharray="' + dash + ' ' + (2 * Math.PI * R0 - dash) +
        '" stroke-dashoffset="' + off + '" transform="rotate(-90 ' + C + ' ' + C + ')" stroke-linecap="butt"></circle>';
    }).join('');
    var legend = cats.map(function (c, i) {
      return '<div class="dc-leg"><i style="background:' + colors[i % colors.length] + '"></i>' +
        '<span class="nowrap">' + U.esc(c) + '</span>' +
        '<em>' + Math.round(Math.abs(s.byCat[c]) / total * 100) + '%</em></div>';
    }).join('');
    return '<div class="card mt12"><div class="card-h"><h3>分类占比</h3>' +
      '<div class="h-act tiny dim">' + U.fmtMinor(s.total, s.base) + '</div></div>' +
      '<div class="donut-wrap"><svg viewBox="0 0 ' + (C * 2) + ' ' + (C * 2) + '" width="150" height="150">' +
      '<circle cx="' + C + '" cy="' + C + '" r="' + R0 + '" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="' + W + '"></circle>' +
      segs + '</svg><div class="dc-legend">' + legend + '</div></div></div>';
  }

  /* ============================ 预算分析（说明书 22.2） ============================ */
  var ALLOC_TIP = {
    '境外游': [['交通', 0.25, 0.40], ['住宿', 0.25, 0.35], ['餐饮', 0.15, 0.25], ['门票', 0.05, 0.12]],
    '国内游': [['交通', 0.20, 0.35], ['住宿', 0.22, 0.32], ['餐饮', 0.18, 0.28], ['门票', 0.06, 0.15]],
    '自驾游': [['交通', 0.25, 0.40], ['住宿', 0.20, 0.30], ['餐饮', 0.15, 0.25], ['油费', 0.10, 0.18]],
    '亲子游': [['交通', 0.20, 0.32], ['住宿', 0.25, 0.35], ['餐饮', 0.18, 0.26], ['门票', 0.10, 0.18]]
  };

  function budgetAnalysis(trip) {
    var sum = summarize(trip);
    var base = sum.base;

    /* 同类历史：同旅行类型、已结束或有支出的其他旅行 */
    var hist = R.all('trips').filter(function (t) {
      return t.id !== trip.id && t.type === trip.type;
    }).map(function (t) {
      return { title: t.title, spend: A.tripSpend(t.id), days: A.tripDays(t) };
    }).filter(function (x) { return x.spend > 0; });

    var avgTotal = hist.length ? hist.reduce(function (a, x) { return a + x.spend; }, 0) / hist.length : 0;
    var avgPerDay = 0;
    if (hist.length) {
      var sumDays = hist.reduce(function (a, x) { return a + x.days; }, 0) || 1;
      avgPerDay = hist.reduce(function (a, x) { return a + x.spend; }, 0) / sumDays;
    }
    var myPerDay = sum.spent / Math.max(1, A.tripDays(trip));

    /* 每日消费 */
    var byDay = {};
    R.byTrip('expenses', trip.id).forEach(function (e) {
      if (e.payStatus === '未付') return;
      var k = e.date || '';
      byDay[k] = (byDay[k] || 0) + (e.baseAmountMinor || 0);
    });
    var dayKeys = Object.keys(byDay).sort();
    var maxDay = dayKeys.reduce(function (m, k) { return byDay[k] > (byDay[m] || 0) ? k : m; }, dayKeys[0] || '');

    /* 分类结构 */
    var ratio = ALLOC_TIP[trip.type] || ALLOC_TIP['国内游'];
    var byCat = {};
    R.byTrip('expenses', trip.id).forEach(function (e) {
      if (e.payStatus === '未付' || e.isRefund) return;
      byCat[e.category] = (byCat[e.category] || 0) + (e.baseAmountMinor || 0);
    });
    var totalSpent = sum.spent || 1;
    var rows = ratio.map(function (r) {
      var hit = 0;
      Object.keys(byCat).forEach(function (c) {
        if (c.indexOf(r[0]) >= 0) hit += byCat[c];
      });
      var pct = hit / totalSpent;
      var tone = pct < r[1] ? 'muted' : pct > r[2] ? 'warn' : 'ok';
      return '<div class="row" style="gap:9px;padding:7px 0;border-bottom:1px solid var(--line-soft)">' +
        '<div class="grow small">' + r[0] + '</div>' +
        '<span class="tiny dim">参考 ' + Math.round(r[1] * 100) + '–' + Math.round(r[2] * 100) + '%</span>' +
        '<span class="badge" data-tone="' + tone + '">' + Math.round(pct * 100) + '%</span></div>';
    }).join('');

    var html =
      '<div class="card"><div class="card-h"><h3>与同类旅行对比</h3></div>' +
      (hist.length
        ? '<dl>' +
          '<div class="kv"><dt>本次支出</dt><dd>' + U.fmtMinor(sum.spent, base) + '</dd></div>' +
          '<div class="kv"><dt>同类平均</dt><dd>' + U.fmtMinor(Math.round(avgTotal), base) +
          '（' + hist.length + ' 次' + U.esc(trip.type) + '）</dd></div>' +
          '<div class="kv"><dt>本次日均</dt><dd>' + U.fmtMinor(Math.round(myPerDay), base) + '</dd></div>' +
          '<div class="kv"><dt>同类日均</dt><dd>' + U.fmtMinor(Math.round(avgPerDay), base) + '</dd></div>' +
          '</dl><div class="tiny dim mt8">依据：你过去 ' + hist.length + ' 次「' + U.esc(trip.type) + '」的实际支出记录。</div>'
        : '<div class="note">' + STJ.icon('info', 16) +
          '<div>还没有同类旅行记录。完成并记录几笔支出后，这里会给出基于你自己数据的对比。</div></div>') +
      '</div>' +

      '<div class="card mt12"><div class="card-h"><h3>每日消费</h3></div>' +
      (dayKeys.length
        ? '<dl>' + dayKeys.map(function (k) {
          return '<div class="kv"><dt>' + U.fmtDate(k, 'md') + (k === maxDay ? ' · 最高' : '') + '</dt>' +
            '<dd>' + U.fmtMinor(Math.round(byDay[k]), base) + '</dd></div>';
        }).join('') + '</dl>'
        : '<div class="tiny dim">还没有记录支出。</div>') +
      '</div>' +

      '<div class="card mt12"><div class="card-h"><h3>预算分配参考</h3></div>' + rows +
      '<div class="tiny dim mt8">参考区间为通用经验值（按「' + U.esc(trip.type) + '」），不是你的历史统计；' +
      '仅作分配提示，不会自动修改预算。</div></div>';

    UI.sheet({ title: '预算分析', body: html });
  }

  /* ============================ 旅行分区 ============================ */
  STJ.tripSection('expenses', function (trip) {
    STJ.router.onUnmount(function () { STJ.ui.batchRemove(); });
    var s = summarize(trip);
    var tabs = [
      { k: 'list', label: '明细' },
      { k: 'budget', label: '预算' }
    ];
    if (TAB === 'split') TAB = 'list';

    var body = TAB === 'budget'
      ? budgetCard(trip, s) + statCards(s) + donutChart(s) + catChart(s)
      : budgetCard(trip, s) + expenseList(trip, s);

    var html = '<div class="page">' +
      '<div class="seg mb12">' + tabs.map(function (t) {
        return '<button class="' + (TAB === t.k ? 'on' : '') + '" data-tab="' + t.k + '">' + t.label + '</button>';
      }).join('') + '</div>' +
      '<div class="row mb12" style="gap:8px">' +
      '<button class="btn primary block" data-act="add">' + STJ.icon('plus', 16) + '记一笔</button>' +
      '<button class="btn icon" data-act="analysis" aria-label="预算分析">' + STJ.icon('chart', 16) + '</button>' +
      '<button class="btn icon" data-act="export" aria-label="导出 CSV">' + STJ.icon('download', 16) + '</button>' +
      '</div>' +
      body +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>统计口径：以<b>费用记录</b>为唯一来源，订单金额只作参考；退款以负数记录冲抵；' +
      '未支付不计入已支出。折算金额按每笔记录当时保存的汇率计算，不使用当前汇率重算历史。</div></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '预算与费用',
      subtitle: trip.title + ' · ' + U.fmtMinor(s.total, s.base),
      back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var t = e.target.closest('[data-tab]');
          if (t) { TAB = t.getAttribute('data-tab'); STJ.router.render(); return; }

          var dt = e.target.closest('[data-exp-toggle]');
          if (dt) {
            var key = dt.getAttribute('data-exp-toggle');
            var cur = U.prefGet('exp_open_' + trip.id + '_' + key, key === U.todayStr() ? '1' : '0') === '1';
            U.pref('exp_open_' + trip.id + '_' + key, cur ? '0' : '1');
            STJ.router.render();
            return;
          }
          var addDay = e.target.closest('[data-exp-add]');
          if (addDay) { create(trip, { date: addDay.getAttribute('data-exp-add') }); return; }

          var act = e.target.closest('[data-act]');
          if (act) {
            var a = act.getAttribute('data-act');
            if (a === 'add') create(trip);
            else if (a === 'export') {
              var n = STJ.exporter.exportCsv('expenses', trip.id);
              UI.toast('已导出 ' + n + ' 笔费用');
            } else if (a === 'editBudget') budgetForm(trip);
            else if (a === 'analysis') budgetAnalysis(trip);
            return;
          }

          var ex = e.target.closest('[data-exp]');
          if (ex) {
            var eid = ex.getAttribute('data-exp');
            var rec = R.get('expenses', eid);
            if (rec) openForm(trip, rec);
          }
        });
      }
    };
  });

  /* ============================ 全局费用总览 ============================ */
  STJ.pages.expenses = function (ctx) {
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    var base = STJ.currency.base();
    var totals = [];
    var grand = 0;

    trips.forEach(function (t) {
      var s = summarize(t);
      if (s.total !== 0 || s.items.length) {
        totals.push({ trip: t, sum: s });
        grand += s.total;
      }
    });
    totals.sort(function (a, b) { return b.sum.total - a.sum.total; });

    var allCats = {};
    totals.forEach(function (x) {
      Object.keys(x.sum.byCat).forEach(function (c) {
        allCats[c] = (allCats[c] || 0) + x.sum.byCat[c];
      });
    });
    var cats = Object.keys(allCats).sort(function (a, b) { return allCats[b] - allCats[a]; });
    var maxCat = cats.length ? Math.abs(allCats[cats[0]]) : 1;

    var html = '<div class="page">' +
      '<div class="page-head"><h1>费用总览</h1><p>所有旅行的支出汇总 · 统计币种 ' + base + '</p></div>' +
      '<div class="hero"><div class="hero-top"><div style="flex:1">' +
      '<div class="hero-eyebrow">TOTAL SPENDING</div>' +
      '<h2>' + U.fmtMinor(grand, base) + '</h2>' +
      '<div class="hero-sub">' + totals.length + ' 次旅行 · 平均每次 ' +
      (totals.length ? U.fmtMinor(Math.round(grand / totals.length), base) : '—') + '</div>' +
      '</div></div></div>' +
      (cats.length ? '<div class="card mt12"><div class="card-h"><h3>支出结构</h3></div>' +
        cats.slice(0, 8).map(function (c) {
          return '<div class="budget-row"><div class="budget-top"><span class="bn">' + U.esc(c) + '</span>' +
            '<span class="bv">' + U.fmtMinor(allCats[c], base) + '</span></div>' +
            UI.bar(Math.abs(allCats[c]) / maxCat, 'primary') + '</div>';
        }).join('') + '</div>' : '') +
      '<div class="section"><div class="section-h"><h2>按旅行</h2></div>' +
      (totals.length ? '<div class="col" style="gap:8px">' + totals.map(function (x) {
        return '<div class="item" data-open="' + U.attr(x.trip.id) + '">' +
          '<span class="item-ico" data-tone="gold">' + STJ.icon('flag', 18) + '</span>' +
          '<span class="item-main"><span class="item-title">' + U.esc(x.trip.title) + '</span>' +
          '<span class="item-sub"><span>' + x.sum.items.length + ' 笔</span>' +
          '<span>' + U.fmtDate(x.trip.startDate, 'md') + '</span>' +
          (x.sum.budget ? '<span>预算 ' + U.fmtMinor(x.sum.budget, base) + '</span>' : '') + '</span></span>' +
          '<span class="item-side gold strong">' + U.fmtMinor(x.sum.total, base) + '</span></div>';
      }).join('') + '</div>' : UI.empty({
        icon: 'wallet', title: '还没有费用记录', text: '在每次旅行的「预算与费用」里记第一笔。'
      })) + '</div>' +
      '<div class="row mt16" style="gap:8px">' +
      '<button class="btn block" data-csv-all>' + STJ.icon('download', 16) + '导出全部费用 CSV</button>' +
      '<button class="btn block" data-currency>' + STJ.icon('swap', 16) + '汇率设置</button></div>' +
      '<div style="height:30px"></div></div>';

    return {
      title: '费用总览', back: true, html: html,
      actions: '<button class="tb-btn" data-currency aria-label="汇率">' + STJ.icon('coin', 19) + '</button>',
      mount: function (root) {
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-currency]')) { STJ.settingsUI.ratesSheet(); return; }
          if (e.target.closest('[data-csv-all]')) {
            var n = STJ.exporter.exportCsv('expenses', null);
            UI.toast('已导出 ' + n + ' 笔费用');
            return;
          }
          var b = e.target.closest('[data-open]');
          if (b) STJ.router.go('trip/' + b.getAttribute('data-open') + '/expenses');
        });
      }
    };
  };

  STJ.expensesUI = {
    create: create, edit: function (rec) {
      var trip = R.get('trips', rec.tripId);
      if (trip) openForm(trip, rec);
    },
    openForm: openForm, budgetForm: budgetForm, summarize: summarize,
    catIcon: catIcon, catTone: catTone
  };
})(window);
