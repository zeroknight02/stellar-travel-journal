/* ============================================================================
   modules/statistics.js · 统计与足迹
   说明书 19.2：所有统计必须从真实业务记录实时计算，数据不足时如实显示「暂无数据」。
   说明书 19.3：按国家 / 地区 / 城市三级统计，地图不可用时以文字列表完整呈现。
   说明书 19.4：偏好是基于有限记录的描述性统计，不得当作已验证的事实。
   说明书 19.5：年度报告可导出，导出前由用户选择包含内容。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  /* ---------------- 汇总计算 ---------------- */
  function compute() {
    var base = STJ.currency.base();
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    var expenses = R.all('expenses');

    var byYear = {};
    var typeCount = {};
    var cityVisit = {};
    var countryVisit = {};
    var transportCount = {};
    var lodgingCount = {};
    var placeCatCount = {};

    var totalDays = 0, totalSpend = 0;

    trips.forEach(function (t) {
      var year = (t.startDate || '').slice(0, 4) || '未知';
      byYear[year] = byYear[year] || { trips: 0, days: 0, spend: 0, cities: {} };
      byYear[year].trips++;
      var days = A.tripDays(t);
      totalDays += days;
      byYear[year].days += days;
      typeCount[t.type || '其他'] = (typeCount[t.type || '其他'] || 0) + 1;

      (t.destinations || []).forEach(function (d) {
        if (d.city) {
          cityVisit[d.city] = cityVisit[d.city] || { count: 0, first: t.startDate, last: t.startDate, country: d.country || '' };
          cityVisit[d.city].count++;
          if (t.startDate < cityVisit[d.city].first) cityVisit[d.city].first = t.startDate;
          if (t.startDate > cityVisit[d.city].last) cityVisit[d.city].last = t.startDate;
          byYear[year].cities[d.city] = 1;
        }
        if (d.country) {
          countryVisit[d.country] = countryVisit[d.country] || { count: 0, first: t.startDate, last: t.startDate };
          countryVisit[d.country].count++;
          if (t.startDate < countryVisit[d.country].first) countryVisit[d.country].first = t.startDate;
          if (t.startDate > countryVisit[d.country].last) countryVisit[d.country].last = t.startDate;
        }
      });

      R.byTrip('transport', t.id).forEach(function (tr) {
        transportCount[tr.mode] = (transportCount[tr.mode] || 0) + 1;
      });
      R.byTrip('accommodations', t.id).forEach(function (ac) {
        lodgingCount[ac.type || '其他'] = (lodgingCount[ac.type || '其他'] || 0) + 1;
      });
      R.byTrip('itinerary', t.id).forEach(function (it) {
        if (it.placeId) {
          var p = R.get('places', it.placeId);
          if (p) placeCatCount[p.category] = (placeCatCount[p.category] || 0) + 1;
        }
      });
    });

    // 费用按年
    var catSpend = {};
    expenses.forEach(function (e) {
      if (e.payStatus === '未付') return;
      var amt = STJ.currency.withRecordRate(e, base);
      totalSpend += amt;
      var y = (e.date || '').slice(0, 4) || '未知';
      byYear[y] = byYear[y] || { trips: 0, days: 0, spend: 0, cities: {} };
      byYear[y].spend += amt;
      catSpend[e.category || '其他'] = (catSpend[e.category || '其他'] || 0) + amt;
    });

    var cities = Object.keys(cityVisit);
    var countries = Object.keys(countryVisit);

    return {
      base: base, trips: trips.length, days: totalDays, spend: totalSpend,
      avgPerTrip: trips.length ? Math.round(totalSpend / trips.length) : 0,
      avgPerDay: totalDays ? Math.round(totalSpend / totalDays) : 0,
      byYear: byYear, typeCount: typeCount, cityVisit: cityVisit, countryVisit: countryVisit,
      transportCount: transportCount, lodgingCount: lodgingCount, placeCatCount: placeCatCount,
      catSpend: catSpend,
      cityCount: cities.length, countryCount: countries.length,
      domestic: trips.filter(function (t) { return t.type === '国内游' || t.type === '周边游'; }).length,
      abroad: trips.filter(function (t) { return t.type === '境外游'; }).length
    };
  }

  /**
   * 取计数前 N 名。值可能是数字（类型计数），也可能是对象（城市/国家访问记录），
   * 后者取 count，否则排序会变成 NaN、显示会变成 [object Object]。
   */
  function topOf(obj, n) {
    function val(k) {
      var v = obj[k];
      if (v && typeof v === 'object') return Number(v.count) || 0;
      return Number(v) || 0;
    }
    return Object.keys(obj).sort(function (a, b) { return val(b) - val(a); }).slice(0, n || 5)
      .map(function (k) { return { key: k, value: val(k) }; });
  }

  /* ---------------- 页面 ---------------- */
  STJ.pages.stats = function () {
    var s = compute();
    var years = Object.keys(s.byYear).sort().reverse();

    if (!s.trips) {
      return {
        title: '统计与足迹', back: true,
        html: '<div class="page">' + UI.empty({
          icon: 'chart', title: '还没有可统计的数据',
          text: '统计全部来自你的真实记录。完成第一次旅行后，这里会自动有内容。',
          actions: [{ label: '新建旅行', icon: 'plus', cls: 'primary', onClick: function () { STJ.pages.newTripForm(); } }]
        }) + '</div>'
      };
    }

    var typeMax = Math.max.apply(null, Object.keys(s.typeCount).map(function (k) { return s.typeCount[k]; }).concat([1]));
    var catKeys = Object.keys(s.catSpend).sort(function (a, b) { return s.catSpend[b] - s.catSpend[a]; });
    var catMax = catKeys.length ? Math.abs(s.catSpend[catKeys[0]]) : 1;

    var html = '<div class="page">' +
      '<div class="page-head"><h1>统计与足迹</h1><p>全部数字都从你的记录实时算出</p></div>' +

      '<div class="hero"><div class="hero-top"><div style="flex:1">' +
      '<div class="hero-eyebrow">YOUR JOURNEY SO FAR</div>' +
      '<h2>' + s.trips + ' 次旅行 · ' + s.days + ' 天</h2>' +
      '<div class="hero-sub">' + s.countryCount + ' 个国家 / 地区 · ' + s.cityCount + ' 座城市</div></div></div>' +
      '<div class="hero-stats">' +
      '<div class="hero-stat"><div class="n">' + s.domestic + '</div><div class="k">国内</div></div>' +
      '<div class="hero-stat"><div class="n gold">' + s.abroad + '</div><div class="k">境外</div></div>' +
      '<div class="hero-stat"><div class="n">' + U.fmtMinor(s.spend, s.base, { noSym: true }) + '</div>' +
      '<div class="k">总支出 ' + s.base + '</div></div>' +
      '</div></div>' +

      '<div class="grid g2 mt12">' +
      '<div class="stat"><div class="k">单次平均支出</div><div class="v">' +
      U.fmtMinor(s.avgPerTrip, s.base, { noSym: true }) + '<small>' + s.base + '</small></div></div>' +
      '<div class="stat"><div class="k">每日平均支出</div><div class="v">' +
      U.fmtMinor(s.avgPerDay, s.base, { noSym: true }) + '<small>' + s.base + '</small></div></div>' +
      '</div>' +

      '<div class="card mt12"><div class="card-h"><h3>旅行类型分布</h3></div>' +
      Object.keys(s.typeCount).sort(function (a, b) { return s.typeCount[b] - s.typeCount[a]; }).map(function (k) {
        return '<div class="budget-row"><div class="budget-top"><span class="bn">' + U.esc(k) + '</span>' +
          '<span class="bv">' + s.typeCount[k] + ' 次</span></div>' +
          UI.bar(s.typeCount[k] / typeMax, 'primary') + '</div>';
      }).join('') + '</div>' +

      (catKeys.length ? '<div class="card mt12"><div class="card-h"><h3>支出方向</h3>' +
        '<div class="h-act tiny dim">' + s.base + '</div></div>' +
        catKeys.slice(0, 8).map(function (k) {
          return '<div class="budget-row"><div class="budget-top"><span class="bn">' + U.esc(k) + '</span>' +
            '<span class="bv">' + U.fmtMinor(s.catSpend[k], s.base) + '</span></div>' +
            UI.bar(Math.abs(s.catSpend[k]) / catMax, 'gold') + '</div>';
        }).join('') + '</div>' : '') +

      '<div class="section"><div class="section-h"><h2>足迹地图</h2>' +
      '<div class="s-act tiny dim">' + s.cityCount + ' 座城市</div></div>' +
      '<div class="map" data-foot-map></div>' +
      '<div class="tiny dim mt8">地图来自 OpenStreetMap，需要联网；离线时只显示点位。</div></div>' +

      '<div class="section"><div class="section-h"><h2>旅行偏好</h2></div>' +
      '<div class="card"><dl>' +
      preferenceRows(s) +
      '</dl><div class="tiny dim mt8">以上是基于你有限记录的描述性统计，不是对你偏好的定论。</div></div></div>' +

      '<div class="section"><div class="section-h"><h2>年度相册</h2>' +
      '<div class="s-act"><button class="btn xs soft" data-annual>翻开</button></div></div>' +
      (years.length ? '<div class="card tight">' + years.map(function (y) {
        var v = s.byYear[y];
        return '<button class="list-row" data-year="' + U.attr(y) + '">' +
          '<span class="lr-ico" data-tone="ice">' + STJ.icon('chart', 16) + '</span>' +
          '<span class="lr-name">' + y + ' 年</span>' +
          '<span class="lr-val tiny">' + v.trips + ' 次 · ' + v.days + ' 天 · ' +
          U.fmtMinor(v.spend, s.base) + '</span>' +
          '<span class="chev">' + STJ.icon('chev', 16) + '</span></button>';
      }).join('') + '</div>' : '<div class="card flat"><div class="tiny dim">暂无数据</div></div>') +
      '</div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '统计与足迹', back: true, html: html,
      mount: function (root) {
        var host = root.querySelector('[data-foot-map]');
        if (host && !host.dataset.ready) {
          host.dataset.ready = '1';
          var pts = [];
          R.all('places').forEach(function (p) {
            if (p.lat != null && p.lng != null) pts.push({ lat: Number(p.lat), lng: Number(p.lng), label: p.name, tone: 'gold' });
          });
          R.all('itinerary').forEach(function (i) {
            if (i.lat != null && i.lng != null) pts.push({ lat: Number(i.lat), lng: Number(i.lng), label: i.title, tone: 'ice' });
          });
          if (!pts.length) {
            host.innerHTML = '<div class="tiny dim" style="padding:26px;text-align:center">还没有带坐标的地点</div>';
          } else {
            STJ.map.create(host, { points: pts, zoom: 4 });
          }
        }
        root.addEventListener('click', function (e) {
          var y = e.target.closest('[data-year]');
          if (y) { annualReport(y.getAttribute('data-year')); return; }
          if (e.target.closest('[data-annual]')) { annualReport(null); }
        });
      }
    };
  };

  function preferenceRows(s) {
    var rows = [];
    var topCity = topOf(s.cityVisit, 1)[0];
    var topType = topOf(s.typeCount, 1)[0];
    var topTrans = topOf(s.transportCount, 1)[0];
    var topLodge = topOf(s.lodgingCount, 1)[0];
    var topPlace = topOf(s.placeCatCount, 1)[0];
    var topCat = topOf(s.catSpend, 1)[0];

    function row(label, val) {
      return '<div class="kv"><dt>' + label + '</dt><dd>' + (val || '<span class="dim">数据不足</span>') + '</dd></div>';
    }
    return row('最常去的目的地', topCity ? U.esc(topCity.key) + '（' + topCity.value + ' 次）' : '') +
      row('最常选的旅行类型', topType ? U.esc(topType.key) + '（' + topType.value + ' 次）' : '') +
      row('最常坐的交通方式', topTrans ? U.esc(topTrans.key) + '（' + topTrans.value + ' 次）' : '') +
      row('最常住的住宿类型', topLodge ? U.esc(topLodge.key) + '（' + topLodge.value + ' 次）' : '') +
      row('最常去的场所类型', topPlace ? U.esc(topPlace.key) + '（' + topPlace.value + ' 次）' : '') +
      row('主要支出方向', topCat ? U.esc(topCat.key) + '（' + U.fmtMinor(topCat.value, s.base) + '）' : '');
  }

  /* ---------------- 年度相册（拟真） ---------------- */
  function annualReport(year) {
    STJ.router.go('album/' + (year || ''));
  }


  STJ.statisticsUI = { compute: compute, annualReport: annualReport, topOf: topOf };
})(window);
