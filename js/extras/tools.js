/* ============================================================================
   extras/tools.js · 旅行工具集
   说明书 22.4：离线可用的小工具——汇率换算、时差计算、距离计算、
                预算计算器、倒计时、日期计算、行李重量记录。
   全部离线计算，除了「实时汇率」需要用户主动点击（默认不联网）。
   ========================================================================== */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  /* 时区表（UTC 偏移，小时） */
  var ZONES = [
    { name: '北京 / 香港 / 台北', off: 8 },
    { name: '东京 / 首尔', off: 9 },
    { name: '曼谷 / 雅加达', off: 7 },
    { name: '新加坡 / 吉隆坡', off: 8 },
    { name: '新德里', off: 5.5 },
    { name: '迪拜', off: 4 },
    { name: '伊斯坦布尔 / 莫斯科', off: 3 },
    { name: '巴黎 / 柏林 / 罗马', off: 1 },
    { name: '伦敦 / 里斯本', off: 0 },
    { name: '纽约', off: -5 },
    { name: '芝加哥', off: -6 },
    { name: '洛杉矶 / 温哥华', off: -8 },
    { name: '悉尼 / 墨尔本', off: 10 },
    { name: '奥克兰', off: 12 }
  ];

  function zoneNow(off) {
    var now = new Date();
    var utc = now.getTime() + now.getTimezoneOffset() * 60000;
    return new Date(utc + off * 3600000);
  }

  function hhmm(d) {
    return U.pad2(d.getHours()) + ':' + U.pad2(d.getMinutes());
  }

  var tab = 'fx';

  STJ.pages.tools = function () {
    var TABS = [
      { k: 'fx', label: '汇率' }, { k: 'tz', label: '时差' },
      { k: 'dist', label: '距离' }, { k: 'budget', label: '预算' },
      { k: 'count', label: '倒计时' }, { k: 'date', label: '日期' },
      { k: 'unit', label: '单位' }, { k: 'tax', label: '退税' },
      { k: 'weight', label: '行李' }
    ];

    var body = tab === 'fx' ? fxPanel()
      : tab === 'tz' ? tzPanel()
        : tab === 'dist' ? distPanel()
          : tab === 'budget' ? budgetPanel()
            : tab === 'count' ? countPanel()
              : tab === 'date' ? datePanel()
                : tab === 'unit' ? unitPanel()
                  : tab === 'tax' ? taxPanel()
                    : weightPanel();

    var html = '<div class="page">' +
      '<div class="page-head"><h1>旅行工具</h1><p>全部离线计算，只有「更新汇率」需要联网</p></div>' +
      '<div class="seg mb12">' + TABS.map(function (t) {
        return '<button class="' + (tab === t.k ? 'on' : '') + '" data-tab="' + t.k + '">' + t.label + '</button>';
      }).join('') + '</div>' +
      body + '<div style="height:70px"></div></div>';

    return {
      title: '旅行工具', back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var t = e.target.closest('[data-tab]');
          if (t) { tab = t.getAttribute('data-tab'); STJ.router.render(); return; }

          if (e.target.closest('[data-fx-update]')) {
            STJ.currency.fetchOnline().then(function () {
              UI.toast('汇率已更新');
              STJ.router.render();
            }).catch(function (err) {
              UI.toast('更新失败：' + (err.message || '网络不可用'), 'err');
            });
            return;
          }


          if (e.target.closest('[data-unit-calc]')) {
            var uval = Number(root.querySelector('#uVal').value) || 0;
            var ufrom = root.querySelector('#uFrom').value;
            var uto = root.querySelector('#uTo').value;
            var res = unitConvert(uval, ufrom, uto);
            root.querySelector('#uOut').innerHTML = '<div class="hero-stat"><div class="n gold">' +
              U.fmtNum(res) + '</div><div class="k">' + U.esc(ufrom) + ' → ' + U.esc(uto) + '</div></div>';
            return;
          }
          if (e.target.id === 'txCountry') {
            var pv = e.target.value.split('|');
            var rr = root.querySelector('#txRate'), ff = root.querySelector('#txFee');
            if (rr) rr.value = pv[0];
            if (ff) ff.value = pv[1];
            return;
          }
          if (e.target.closest('[data-tax-calc]')) {
            var amount = Number(root.querySelector('#txAmount').value) || 0;
            var rate = Number(root.querySelector('#txRate').value) || 0;
            var fee = Number(root.querySelector('#txFee').value) || 0;
            var cur = root.querySelector('#txCur').value || 'CNY';
            var back = amount * rate / 100;
            var net = back * (1 - fee / 100);
            root.querySelector('#txOut').innerHTML =
              '<div class="hero-stat"><div class="n gold">' + U.fmtMinor(Math.round(net * 100), cur) + '</div>' +
              '<div class="k">退税 ' + U.fmtMinor(Math.round(back * 100), cur) +
              ' · 手续费 ' + U.fmtMinor(Math.round((back - net) * 100), cur) + '</div></div>' +
              '<div class="tiny dim mt8">到手金额按（退税额 ×（1 − 手续费率））估算，实际以退税单为准。</div>';
            return;
          }
          if (e.target.closest('[data-tz-add]')) { addZone(); return; }

          if (e.target.closest('[data-fx-swap]')) {
            var sf = root.querySelector('#fxFrom'), st = root.querySelector('#fxTo');
            var tmp = sf.value; sf.value = st.value; st.value = tmp;
            root.querySelector('[data-fx-calc]').click();
            return;
          }

          if (e.target.closest('[data-fx-calc]')) {
            var amt = Number(root.querySelector('#fxAmt').value) || 0;
            var from = root.querySelector('#fxFrom').value;
            var to = root.querySelector('#fxTo').value;
            var out = U.toMinor(U.toMajor(U.toMinor(amt, from), from) * STJ.currency.rate(from, to), to);
            root.querySelector('#fxOut').innerHTML = '<div class="hero-stat"><div class="n gold">' +
              U.fmtMinor(out, to) + '</div><div class="k">1 ' + from + ' = ' +
              STJ.currency.rate(from, to) + ' ' + to + '</div></div>';
            return;
          }

          if (e.target.closest('[data-fx-save]')) { UI.toast('汇率已保存'); return; }

          if (e.target.closest('[data-dist-calc]')) {
            var lat1 = Number(root.querySelector('#dLat1').value);
            var lng1 = Number(root.querySelector('#dLng1').value);
            var lat2 = Number(root.querySelector('#dLat2').value);
            var lng2 = Number(root.querySelector('#dLng2').value);
            if (!isFinite(lat1) || !isFinite(lat2) || !isFinite(lng1) || !isFinite(lng2)) {
              UI.toast('请填写完整的经纬度', 'warn'); return;
            }
            var km = STJ.validation.distanceKm({ lat: lat1, lng: lng1 }, { lat: lat2, lng: lng2 });
            root.querySelector('#dOut').innerHTML = '<div class="hero-stat"><div class="n gold">' + km +
              ' km</div><div class="k">直线距离 · 约 ' + U.durText(STJ.validation.commuteMin(km)) + ' 车程</div></div>';
            return;
          }

          if (e.target.closest('[data-budget-calc]')) {
            var total = Number(root.querySelector('#bTotal').value) || 0;
            var days = Number(root.querySelector('#bDays').value) || 1;
            var pax = Number(root.querySelector('#bPax').value) || 1;
            var cur = root.querySelector('#bCur').value;
            root.querySelector('#bOut').innerHTML =
              '<div class="grid g2">' +
              '<div class="stat"><div class="k">每日</div><div class="v">' +
              U.fmtMinor(U.toMinor(U.toMajor(total, cur) / days, cur), cur, { noSym: true }) +
              '<small>' + cur + '</small></div></div>' +
              '<div class="stat"><div class="k">每人每天</div><div class="v">' +
              U.fmtMinor(U.toMinor(U.toMajor(total, cur) / days / pax, cur), cur, { noSym: true }) +
              '<small>' + cur + '</small></div></div></div>';
            return;
          }

          if (e.target.closest('[data-date-calc]')) {
            var d1 = root.querySelector('#dcFrom').value;
            var d2 = root.querySelector('#dcTo').value;
            if (!d1 || !d2) { UI.toast('请选择两个日期', 'warn'); return; }
            var diff = U.diffDays(d1, d2);
            root.querySelector('#dcOut').innerHTML = '<div class="note ok">' + STJ.icon('check', 16) +
              '<div>相差 <b>' + Math.abs(diff) + '</b> 天' + (diff < 0 ? '（第一个日期更晚）' : '') +
              '<br>含首尾共 <b>' + (Math.abs(diff) + 1) + '</b> 天</div></div>';
            return;
          }

          if (e.target.closest('[data-w-add]')) {
            var name = root.querySelector('#wName').value.trim();
            var kg = Number(root.querySelector('#wKg').value) || 0;
            if (!name || !kg) { UI.toast('填写物品与重量', 'warn'); return; }
            var list = R.setting('bag_weight', []) || [];
            list.push({ name: name, kg: kg });
            R.setSetting('bag_weight', list).then(function () { STJ.router.render(); });
            return;
          }

          var wdel = e.target.closest('[data-w-del]');
          if (wdel) {
            var idx = +wdel.getAttribute('data-w-del');
            var l2 = R.setting('bag_weight', []) || [];
            l2.splice(idx, 1);
            R.setSetting('bag_weight', l2).then(function () { STJ.router.render(); });
          }
        });

        root.addEventListener('change', function (e) {
          var r = e.target.closest('[data-fx-rate]');
          if (r) {
            STJ.currency.setRate(r.getAttribute('data-fx-rate'), r.value).then(function (ok) {
              UI.toast(ok ? r.getAttribute('data-fx-rate') + ' 汇率已保存' : '汇率无效', ok ? 'ok' : 'warn');
            });
            return;
          }
          if (e.target.id === 'fxBase') {
            STJ.currency.setBase(e.target.value).then(function () {
              UI.toast('统计币种已切换为 ' + e.target.value);
              STJ.router.render();
            });
            return;
          }
          if (e.target.id === 'txCountry') {
            var pv = e.target.value.split('|');
            if (root.querySelector('#txRate')) root.querySelector('#txRate').value = pv[0];
            if (root.querySelector('#txFee')) root.querySelector('#txFee').value = pv[1];
          }
        });
      }
    };
  };

  function fxPanel() {
    var codes = U.curOptions();
    var base = STJ.currency.base();
    var rates = STJ.currency.rates();
    return '<div class="card">' +
      '<div class="field"><label class="field-label">金额</label>' +
      '<input class="input" id="fxAmt" type="number" inputmode="decimal" step="any" value="1000"></div>' +
      '<div class="grid g2">' +
      '<div class="field"><label class="field-label">从</label><select class="select" id="fxFrom">' +
      codes.map(function (c) { return '<option value="' + U.attr(c.value) + '"' + (c.value === 'JPY' ? ' selected' : '') + '>' + U.esc(c.label) + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="field"><label class="field-label">到</label><select class="select" id="fxTo">' +
      codes.map(function (c) { return '<option value="' + U.attr(c.value) + '"' + (c.value === 'CNY' ? ' selected' : '') + '>' + U.esc(c.label) + '</option>'; }).join('') +
      '</select></div></div>' +
      '<div class="row mt8" style="gap:8px">' +
      '<button class="btn sm block" data-fx-calc>换算</button>' +
      '<button class="btn sm block" data-fx-swap>' + STJ.icon('swap', 14) + '反向换算</button>' +
      '</div>' +
      '<div id="fxOut" class="center mt12"></div>' +
      '<div class="row mt12" style="gap:8px">' +
      '<button class="btn sm block" data-fx-update>' + STJ.icon('cloud', 14) + '联网更新汇率</button>' +
      '</div>' +
      '<div class="tiny dim mt8">' + (STJ.currency.updatedAt()
        ? '上次联网更新：' + new Date(STJ.currency.updatedAt()).toLocaleString('zh-CN')
        : '当前使用手动汇率') + '</div></div>' +

      '<details class="card mt12"><summary class="small strong" style="cursor:pointer">汇率维护（1 外币 = ? ' + base + '）</summary>' +
      '<div class="field mt10"><label class="field-label">统计币种</label>' +
      '<select class="select" id="fxBase">' + codes.map(function (c) {
        return '<option value="' + U.attr(c.value) + '"' + (c.value === base ? ' selected' : '') + '>' + U.esc(c.label) + '</option>';
      }).join('') + '</select><div class="field-hint">所有统计与汇总按这个币种折算</div></div>' +
      '<div class="col" style="gap:6px;max-height:280px;overflow:auto">' +
      codes.filter(function (c) { return c.value !== base; }).map(function (c) {
        return '<div class="row" style="gap:8px">' +
          '<span class="tag" style="min-width:96px;text-align:center;flex:none">' + U.esc(c.label) + '</span>' +
          '<input class="input" type="number" step="any" min="0" style="flex:1;min-height:36px" ' +
          'data-fx-rate="' + U.attr(c.value) + '" value="' + (rates[c.value] || '') + '" placeholder="相对 ' + base + ' 汇率">' +
          '</div>';
      }).join('') + '</div>' +
      '<div class="tiny dim mt8">改完即存；每笔费用仍保存记录当时的汇率快照，不会用今天的汇率重算历史。</div>' +
      '</details>';
  }

  function customZones() { return U.prefGet('tools_zones', []) || []; }

  function addZone() {
    STJ.form.open({
      title: '新增地区时区',
      fields: [
        { key: 'name', label: '地区名称', required: true, span: 2, placeholder: '如：雷克雅未克' },
        { key: 'off', label: 'UTC 偏移（小时，可为小数）', type: 'number', step: '0.5', required: true, placeholder: '如 -3 或 5.5' }
      ],
      value: { off: 0 },
      onSubmit: function (v) {
        var list = customZones().slice();
        list.push({ name: v.name.trim(), off: Number(v.off) || 0, custom: true });
        U.pref('tools_zones', list);
        UI.toast('已添加'); STJ.router.render();
      }
    });
  }

  function tzPanel() {
    var tz = U.prefGet('tools_tz', 8);
    var list = ZONES.concat(customZones());
    var rows = list.map(function (z) {
      var local = zoneNow(z.off);
      var diff = z.off - (new Date().getTimezoneOffset() / -60);
      return '<div class="list-row">' +
        '<span class="lr-ico" data-tone="' + (z.off === tz ? 'ice' : 'muted') + '">' + STJ.icon('clock', 15) + '</span>' +
        '<span class="lr-name">' + U.esc(z.name) + '</span>' +
        '<span class="lr-val strong">' + hhmm(local) + '</span>' +
        '<span class="tiny dim" style="margin-left:8px;width:52px;text-align:right">' +
        (diff >= 0 ? '+' : '') + Math.round(diff * 10) / 10 + 'h</span></div>';
    }).join('');
    return '<div class="card"><div class="card-h"><h3>现在几点</h3>' +
      '<div class="h-act tiny dim">基准为本机时区</div></div>' + rows +
      '<button class="btn sm block mt12" data-tz-add>' + STJ.icon('plus', 14) + '新增地区</button>' +
      '<div class="tiny dim mt8">夏令时未单独处理，跨境行程请以当地官方时间为准。</div></div>';
  }

  var UNITS = {
    '重量': [['克', 1], ['千克', 1000], ['斤', 500], ['两', 50], ['吨', 1000000], ['磅', 453.59237], ['盎司', 28.3495231]],
    '长度': [['毫米', 0.001], ['厘米', 0.01], ['米', 1], ['千米', 1000], ['英寸', 0.0254], ['英尺', 0.3048], ['码', 0.9144], ['英里', 1609.344]],
    '面积': [['平方米', 1], ['平方厘米', 0.0001], ['公顷', 10000], ['亩', 666.6667], ['平方英尺', 0.09290304], ['平方英里', 2589988.11]],
    '体积': [['毫升', 0.001], ['升', 1], ['立方米', 1000], ['加仑（美）', 3.785411784], ['品脱（美）', 0.473176473]]
  };
  var UNIT_LIST = [];
  Object.keys(UNITS).forEach(function (g) {
    UNITS[g].forEach(function (u) { UNIT_LIST.push({ g: g, n: u[0], f: u[1] }); });
  });

  function unitConvert(v, fromName, toName) {
    var f = UNIT_LIST.filter(function (u) { return u.n === fromName; })[0];
    var t = UNIT_LIST.filter(function (u) { return u.n === toName; })[0];
    if (!f || !t) return 0;
    return v * f.f / t.f;
  }

  function unitPanel() {
    var opts = function (sel) {
      return UNIT_LIST.map(function (u) {
        return '<option value="' + U.attr(u.n) + '"' + (u.n === sel ? ' selected' : '') + '>' +
          U.esc(u.n) + '（' + u.g + '）</option>';
      }).join('');
    };
    return '<div class="card">' +
      '<div class="field"><label class="field-label">数值</label>' +
      '<input class="input" id="uVal" type="number" inputmode="decimal" step="any" value="1"></div>' +
      '<div class="grid g2">' +
      '<div class="field"><label class="field-label">从</label><select class="select" id="uFrom">' + opts('千克') + '</select></div>' +
      '<div class="field"><label class="field-label">到</label><select class="select" id="uTo">' + opts('斤') + '</select></div>' +
      '</div><button class="btn primary block" data-unit-calc>换算</button>' +
      '<div id="uOut" class="center mt12"></div>' +
      '<div class="tiny dim mt8">重量、长度、面积、体积常用单位都在列表里；1 斤 = 500 克，1 磅 ≈ 0.454 千克。</div></div>';
  }

  function taxPanel() {
    var opts = U.curOptions().map(function (c) {
      return '<option value="' + U.attr(c.value) + '"' + (c.value === 'EUR' ? ' selected' : '') + '>' + U.esc(c.label) + '</option>';
    }).join('');
    return '<div class="card">' +
      '<div class="field"><label class="field-label">购物金额（含税）</label>' +
      '<div class="input-row"><input class="input" id="txAmount" type="number" step="any" value="1000">' +
      '<select class="select" id="txCur" style="width:150px">' + opts + '</select></div></div>' +
      '<div class="field"><label class="field-label">国家 / 地区（自动带出税率与手续费，可改）</label>' +
      '<select class="select" id="txCountry">' +
      [['日本', 10, 1.55], ['韩国', 10, 3], ['新加坡', 8, 2], ['泰国', 7, 5], ['马来西亚', 6, 5],
        ['欧盟主要国家', 20, 5], ['英国', 20, 5], ['澳大利亚', 10, 5], ['中国台湾', 5, 5], ['其他', 12, 3]]
        .map(function (x) { return '<option value="' + x[1] + '|' + x[2] + '">' + x[0] + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="grid g2">' +
      '<div class="field"><label class="field-label">退税率 %</label><input class="input" id="txRate" type="number" step="0.1" value="10"></div>' +
      '<div class="field"><label class="field-label">手续费 %</label><input class="input" id="txFee" type="number" step="0.1" value="1.55"></div>' +
      '</div><button class="btn primary block" data-tax-calc>计算退税额</button>' +
      '<div id="txOut" class="center mt12"></div>' +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>各国起退金额与税率不同（如日本 10%、欧洲 10–25%），以商家开具的退税单为准；' +
      '退税通常需要在离境时办理，记得留出时间。</div></div></div>';
  }

  function distPanel() {
    return '<div class="card">' +
      '<div class="grid g2">' +
      '<div class="field"><label class="field-label">起点纬度</label><input class="input" id="dLat1" type="number" step="any" placeholder="35.0116"></div>' +
      '<div class="field"><label class="field-label">起点经度</label><input class="input" id="dLng1" type="number" step="any" placeholder="135.7681"></div>' +
      '<div class="field"><label class="field-label">终点纬度</label><input class="input" id="dLat2" type="number" step="any"></div>' +
      '<div class="field"><label class="field-label">终点经度</label><input class="input" id="dLng2" type="number" step="any"></div>' +
      '</div><button class="btn primary block" data-dist-calc>计算直线距离</button>' +
      '<div id="dOut" class="center mt12"></div>' +
      '<div class="tiny dim mt8">直线距离，与实际路线有差异。车程仅为粗略估算。</div></div>';
  }

  function budgetPanel() {
    var codes = U.curOptions();
    return '<div class="card">' +
      '<div class="field"><label class="field-label">总预算</label>' +
      '<div class="input-row"><input class="input" id="bTotal" type="number" step="any" value="10000">' +
      '<select class="select" id="bCur" style="width:96px">' +
      codes.map(function (c) {
        return '<option value="' + U.attr(c.value) + '"' + (c.value === 'CNY' ? ' selected' : '') + '>' +
          U.esc(c.label) + '</option>';
      }).join('') + '</select></div></div>' +
      '<div class="grid g2">' +
      '<div class="field"><label class="field-label">天数</label><input class="input" id="bDays" type="number" min="1" value="5"></div>' +
      '<div class="field"><label class="field-label">人数</label><input class="input" id="bPax" type="number" min="1" value="2"></div>' +
      '</div><button class="btn primary block" data-budget-calc>计算</button>' +
      '<div id="bOut" class="mt12"></div></div>';
  }

  function countPanel() {
    var trips = R.all('trips').filter(function (t) { return t.startDate >= U.todayStr(); })
      .sort(function (a, b) { return a.startDate < b.startDate ? -1 : 1; });
    return '<div class="card"><div class="card-h"><h3>出发倒计时</h3></div>' +
      (trips.length ? trips.slice(0, 5).map(function (t) {
        var d = U.diffDays(U.todayStr(), t.startDate);
        return '<div class="row" style="padding:9px 0;border-bottom:1px solid var(--line-soft)">' +
          '<div class="grow"><div class="small nowrap">' + U.esc(t.title) + '</div>' +
          '<div class="tiny dim">' + U.fmtDate(t.startDate, 'ymd') + '</div></div>' +
          '<div class="big ' + (d <= 3 ? 'gold' : '') + '">' + d + '<span class="tiny dim"> 天</span></div>' +
          '</div>';
      }).join('') + '<div class="mt12">' + UI.bar(0, 'primary') + '</div>' +
        '<div class="tiny dim mt8">按出发日期排序，只显示未来的旅行。</div>'
        : '<div class="tiny dim">还没有未来的旅行。</div>') +
      '</div>';
  }

  function datePanel() {
    return '<div class="card">' +
      '<div class="grid g2">' +
      '<div class="field"><label class="field-label">起始日期</label>' +
      '<input class="input" id="dcFrom" type="date" value="' + U.todayStr() + '"></div>' +
      '<div class="field"><label class="field-label">结束日期</label>' +
      '<input class="input" id="dcTo" type="date" value="' + U.dateStr(U.addDays(U.todayStr(), 7)) + '"></div>' +
      '</div><button class="btn primary block" data-date-calc>计算天数</button>' +
      '<div id="dcOut" class="mt12"></div></div>';
  }

  function weightPanel() {
    var list = R.setting('bag_weight', []) || [];
    var total = list.reduce(function (s, x) { return s + (Number(x.kg) || 0); }, 0);
    return '<div class="card">' +
      '<div class="card-h"><h3>行李重量</h3><div class="h-act gold strong">' + total.toFixed(1) + ' kg</div></div>' +
      '<div class="input-row mb12">' +
      '<input class="input" id="wName" placeholder="物品名，如 行李箱">' +
      '<input class="input" id="wKg" type="number" step="0.1" placeholder="kg" style="width:84px">' +
      '<button class="btn sm" data-w-add>' + STJ.icon('plus', 14) + '</button></div>' +
      (list.length ? list.map(function (x, i) {
        return '<div class="row" style="padding:7px 0;border-bottom:1px solid var(--line-soft)">' +
          '<span class="grow small">' + U.esc(x.name) + '</span>' +
          '<span class="mono small">' + Number(x.kg).toFixed(1) + ' kg</span>' +
          '<button class="btn xs ghost" data-w-del="' + i + '">' + STJ.icon('close', 12) + '</button></div>';
      }).join('') : '<div class="tiny dim">还没有记录。廉航对手提行李重量查得很严，先称一遍。</div>') +
      '<div class="tiny dim mt8">记录只保存在本机。</div></div>';
  }
})(window);
