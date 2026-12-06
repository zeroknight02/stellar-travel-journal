/* ============================================================================
   modules/dashboard.js · 首页仪表盘
   说明书 6.4：当前旅行 / 即将出发 / 正在准备 / 最近编辑、待办与订单、
               累计次数天数城市数与支出、快捷操作、日历视图。
   说明书 6.4 / 26.3：统计数据必须从真实业务记录计算，不得使用演示数据。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  function greeting() {
    var h = new Date().getHours();
    if (h < 5) return '夜深了';
    if (h < 9) return '早上好';
    if (h < 12) return '上午好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }

  function daysText(trip) {
    var today = U.todayStr();
    if (trip.startDate > today) {
      var d = U.diffDays(today, trip.startDate);
      return d === 0 ? '今天出发' : '还有 ' + d + ' 天出发';
    }
    if (trip.endDate < today) return '已结束 ' + U.diffDays(trip.endDate, today) + ' 天';
    return '第 ' + (U.diffDays(trip.startDate, today) + 1) + ' / ' + A.tripDays(trip) + ' 天';
  }

  /* ---------------- 累计统计 ---------------- */
  function globalStats() {
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    var days = 0, cities = {}, countries = {};
    trips.forEach(function (t) {
      days += A.tripDays(t);
      (t.destinations || []).forEach(function (d) {
        if (d.city) cities[d.city] = 1;
        if (d.country) countries[d.country] = 1;
      });
    });
    // 地点库也计入城市足迹
    R.all('places').forEach(function (p) {
      if (p.city) cities[p.city] = 1;
      if (p.country) countries[p.country] = 1;
    });
    var spend = 0;
    var base = STJ.currency.base();
    R.all('expenses').forEach(function (e) {
      if (e.payStatus === '未付') return;
      spend += STJ.currency.withRecordRate(e, base);
    });
    return {
      trips: trips.length, days: days,
      cities: Object.keys(cities).length,
      countries: Object.keys(countries).length,
      spend: spend, base: base
    };
  }

  /* ---------------- 卡块 ---------------- */
  function heroHtml(trip) {
    if (!trip) {
      return '<div class="hero">' +
        '<div class="hero-top"><div style="flex:1">' +
        '<div class="hero-eyebrow">STELLAR TRAVEL JOURNAL</div>' +
        '<h2>从下一个想去的地方开始</h2>' +
        '<div class="hero-sub">所有记录只保存在这台设备上，不联网也能用</div>' +
        '</div></div>' +
        '<div class="pill-row">' +
        '<button class="btn primary sm" data-act="newTrip">' + STJ.icon('plus', 15) + '新建旅行</button>' +
        '<button class="btn sm" data-act="newPlace">' + STJ.icon('pin', 15) + '收藏地点</button>' +
        '</div></div>';
    }
    var st = A.liveStatus(trip);
    var dest = A.destText(trip);
    var items = R.byTrip('itinerary', trip.id).filter(function (i) { return i.date === U.todayStr(); });
    return '<div class="hero">' +
      '<div class="hero-top">' +
      '<div style="flex:1;min-width:0">' +
      '<div class="hero-eyebrow">' + U.esc(st === '进行中' ? 'ON THE ROAD' : 'NEXT DEPARTURE') + '</div>' +
      '<h2 class="nowrap">' + U.esc(trip.title) + '</h2>' +
      '<div class="hero-sub nowrap">' + U.esc(dest || U.fmtDate(trip.startDate, 'mdw') + ' 出发') + '</div>' +
      '<div class="pill-row">' +
      '<span class="pill gold">' + STJ.icon('calendar', 13) + daysText(trip) + '</span>' +
      (items.length ? '<span class="pill">' + STJ.icon('calendar', 13) + '今日 ' + items.length + ' 项安排</span>' : '') +
      '</div></div>' +
      '<span class="status-flag" style="position:static;color:var(--' + (A.statusTone(st) === 'gold' ? 'gold' : 'ice') + ')">' +
      U.esc(st) + '</span>' +
      '</div>' +
      '<div class="hero-stats">' +
      '<div class="hero-stat"><div class="n">' + A.tripDays(trip) + '</div><div class="k">旅行天数</div></div>' +
      '<div class="hero-stat"><div class="n gold">' + U.fmtMinor(A.tripSpend(trip.id), STJ.currency.base(), { noSym: true }) + '</div>' +
      '<div class="k">支出 ' + STJ.currency.base() + '</div></div>' +
      '<div class="hero-stat"><div class="n">' + (R.byTrip('itinerary', trip.id).length) + '</div><div class="k">行程条目</div></div>' +
      '</div></div>';
  }

  function quickActions() {
    var acts = [
      { act: 'newTrip', label: '新建旅行', icon: 'flag', tone: 'primary' },
      { act: 'newItem', label: '新增行程', icon: 'calendar', tone: 'ice' },
      { act: 'newExpense', label: '记一笔', icon: 'wallet', tone: 'gold' },
      { act: 'newPlace', label: '新增地点', icon: 'pin', tone: 'accent' },
      { act: 'newTodo', label: '加待办', icon: 'tasks', tone: 'ok' },
      { act: 'newDiary', label: '写日记', icon: 'diary', tone: 'warn' }
    ];
    return '<div class="card tight"><div class="entry-grid">' + acts.map(function (a) {
      return '<button class="entry" data-act="' + a.act + '">' +
        '<span class="e-ico" data-tone="' + a.tone + '">' + STJ.icon(a.icon, 21) + '</span>' +
        '<span class="e-name">' + a.label + '</span></button>';
    }).join('') + '</div></div>';
  }

  function upcomingList() {
    var today = U.todayStr();
    var soon = U.dateStr(U.addDays(today, 45));
    /* 即将出发：30 天内出发、且已经进入准备阶段的旅行，全部列出 */
    var list = R.all('trips').filter(function (t) {
      return t.status !== '已取消' && t.status !== '已完成' &&
        t.startDate >= today && t.startDate <= soon;
    }).sort(function (a, b) { return a.startDate < b.startDate ? -1 : 1; }).slice(0, 1);

    /* 正在准备：还在规划/筹备中的（含 30 天以后的远期计划），
       与「即将出发」互斥，避免同一趟旅行在两个区块里重复出现 */
    var shown = {};
    list.forEach(function (t) { shown[t.id] = 1; });
    var preparing = R.all('trips').filter(function (t) {
      return (t.status === '准备中' || t.status === '已预订' || t.status === '规划中' || t.status === '想去') &&
        !shown[t.id];
    }).sort(function (a, b) { return a.startDate < b.startDate ? -1 : 1; });

    if (!list.length && !preparing.length) return '';

    var html = '';
    if (list.length) {
      html += UI.sectionHead('即将出发',
        '<button class="btn xs ghost" data-act="goTrips">全部 ' + STJ.icon('chev', 12) + '</button>');
      html += '<div class="col">' + list.map(function (t) { return STJ.views.tripCard(t, { compact: true }); }).join('') + '</div>';
    }
    if (preparing.length) {
      html += '<div class="mt12">' + UI.sectionHead('正在准备') + '</div>';
      html += '<div class="card tight">' + preparing.slice(0, 6).map(function (t) {
        return '<button class="list-row" data-open-trip="' + U.attr(t.id) + '">' +
          '<span class="lr-ico" data-tone="' + A.statusTone(A.liveStatus(t)) + '">' + STJ.icon('flag', 17) + '</span>' +
          '<span class="lr-name nowrap">' + U.esc(t.title) + '</span>' +
          '<span class="lr-val">' + U.fmtDate(t.startDate, 'md') + '</span>' +
          '<span class="chev">' + STJ.icon('chev', 16) + '</span></button>';
      }).join('') + '</div>';
    }
    return html;
  }

  function todoAndBooking() {
    var todos = R.all('todos').filter(function (t) { return !t.done; })
      .sort(function (a, b) {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate < b.dueDate ? -1 : 1;
      });
    var bookings = R.all('bookings').filter(function (b) {
      return ['待预订', '待付款', '已预订'].indexOf(b.status) >= 0 && b.status !== '已预订';
    });
    var payDue = R.all('bookings').filter(function (b) {
      return b.status === '待付款' || (b.payStatus === '未付' && b.status === '待使用');
    });

    if (!todos.length && !payDue.length) return '';

    var html = '';
    if (todos.length) {
      html += UI.sectionHead('待办', '<button class="btn xs ghost" data-act="goTodos">全部 ' +
        STJ.icon('chev', 12) + '</button>');
      html += '<div class="card tight">' + todos.slice(0, 4).map(function (t) {
        var overdue = t.dueDate && t.dueDate < U.todayStr();
        return '<button class="list-row" data-toggle-todo="' + U.attr(t.id) + '">' +
          '<span class="checkbox" style="pointer-events:none">' + STJ.icon('check', 14) + '</span>' +
          '<span class="lr-name nowrap" style="' + (overdue ? 'color:var(--err)' : '') + '">' + U.esc(t.title) + '</span>' +
          '<span class="lr-val" style="' + (overdue ? 'color:var(--err)' : '') + '">' +
          (t.dueDate ? (overdue ? '逾期 ' : '') + U.fmtDate(t.dueDate, 'md') : t.priority) + '</span>' +
          '</button>';
      }).join('') + '</div>';
    }
    if (payDue.length) {
      html += '<div class="mt12">' + UI.sectionHead('待处理订单') + '</div>';
      html += '<div class="card tight">' + payDue.slice(0, 3).map(function (b) {
        return '<button class="list-row" data-open-booking="' + U.attr(b.id) + '">' +
          '<span class="lr-ico" data-tone="warn">' + STJ.icon('ticket', 17) + '</span>' +
          '<span class="lr-name nowrap">' + U.esc(b.title || b.type) + '</span>' +
          '<span class="lr-val">' + U.esc(b.status) + '</span>' +
          '<span class="chev">' + STJ.icon('chev', 16) + '</span></button>';
      }).join('') + '</div>';
    }
    return html;
  }

  /* ---------------- 日历 ---------------- */
  function calendarCard() {
    var now = new Date();
    var key = 'home_cal';
    var state = U.prefGet(key, null) || { y: now.getFullYear(), m: now.getMonth() };
    var cells = U.monthMatrix(state.y, state.m);

    // 收集当月标记
    var marks = {};
    function mark(date, type) {
      if (!date) return;
      (marks[date] = marks[date] || {})[type] = 1;
    }
    R.all('trips').forEach(function (t) {
      if (t.status === '已取消') return;
      mark(t.startDate, 'start');
      mark(t.endDate, 'end');
      var d = U.toDate(t.startDate), e = U.toDate(t.endDate);
      var n = Math.min(60, U.diffDays(d, e));
      for (var i = 0; i <= n; i++) mark(U.dateStr(U.addDays(d, i)), 'trip');
    });
    R.all('transport').forEach(function (t) { mark(String(t.departTime || '').slice(0, 10), 'trans'); });
    R.all('accommodations').forEach(function (a) { mark(a.checkIn, 'stay'); mark(a.checkOut, 'stay'); });
    R.all('bookings').forEach(function (b) { mark(b.useDate, 'book'); });
    R.all('todos').forEach(function (t) { if (!t.done) mark(t.dueDate, 'todo'); });

    var html = '<div class="card">' +
      '<div class="card-h"><h3>' + state.y + ' 年 ' + (state.m + 1) + ' 月</h3>' +
      '<div class="h-act">' +
      '<button class="btn xs ghost" data-cal="-1">' + STJ.icon('back', 14) + '</button>' +
      '<button class="btn xs ghost" data-cal="0">今天</button>' +
      '<button class="btn xs ghost" data-cal="1">' + STJ.icon('chev', 14) + '</button>' +
      '</div></div>' +
      '<div class="cal">' + ['日', '一', '二', '三', '四', '五', '六'].map(function (w) {
        return '<div class="cw">' + w + '</div>';
      }).join('') + cells.map(function (d) {
        if (!d) return '<div class="cd blank"></div>';
        var ds = U.dateStr(d);
        var mk = marks[ds] || {};
        var cls = 'cd';
        if (ds === U.todayStr()) cls += ' today';
        if (mk.trip) cls += ' in-trip';
        if (mk.start) cls += ' start';
        var dots = '';
        if (mk.trans) dots += '<i class="dot ice"></i>';
        else if (mk.stay || mk.book) dots += '<i class="dot"></i>';
        else if (mk.todo) dots += '<i class="dot ice"></i>';
        return '<button class="' + cls + '" data-day="' + ds + '">' + d.getDate() +
          (dots ? '<span style="display:flex;gap:2px">' + dots + '</span>' : '') + '</button>';
      }).join('') + '</div>' +
      '<div class="row wrap mt8" style="gap:12px;font-size:11px;color:var(--text-sub)">' +
      '<span class="row" style="gap:4px"><i style="width:7px;height:7px;border-radius:2px;background:rgba(82,123,255,.4);display:block"></i>旅行期间</span>' +
      '<span class="row" style="gap:4px"><i style="width:7px;height:7px;border-radius:50%;background:var(--gold);display:block"></i>出发/返程</span>' +
      '<span class="row" style="gap:4px"><i style="width:7px;height:7px;border-radius:50%;background:var(--ice);display:block"></i>交通 / 待办</span>' +
      '</div></div>';

    return html;
  }

  /* ---------------- 页面 ---------------- */
  STJ.pages.home = function () {
    var trip = A.currentTrip();
    var g = globalStats();
    var reminders = A.reminders();

    var html = '<div class="page">' +
      '<div class="page-head"><h1>' + greeting() + '</h1>' +
      '<p>' + (g.trips ? '已经记录了 ' + g.trips + ' 次旅行 · ' + g.days + ' 天' : '还没有旅行记录，先建立第一次吧') + '</p></div>' +
      (STJ.demo ? STJ.demo.bannerHtml() : '') +
      heroHtml(trip) +
      (reminders.length ? '<div class="mt12">' + reminders.slice(0, 2).map(function (r) {
        return '<button class="note warn" style="width:100%;text-align:left;margin-bottom:8px;cursor:pointer" data-go="' + U.attr(r.route) + '">' +
          STJ.icon('bell', 16) + '<div>' + U.esc(r.text) + '</div></button>';
      }).join('') + '</div>' : '') +
      '<div class="mt16">' + quickActions() + '</div>' +
      '<div class="grid g2 mt12">' +
      '<div class="stat"><div class="k">' + STJ.icon('flag', 13) + '累计旅行</div><div class="v">' + g.trips + '<small>次</small></div>' +
      '<div class="d">' + (g.countries ? g.countries + ' 个国家 / 地区' : '还没有跨国记录') + '</div></div>' +
      '<div class="stat"><div class="k">' + STJ.icon('calendar', 13) + '累计天数</div><div class="v">' + g.days + '<small>天</small></div>' +
      '<div class="d">' + (g.trips ? '平均 ' + Math.round(g.days / g.trips) + ' 天 / 次' : '—') + '</div></div>' +
      '<div class="stat"><div class="k">' + STJ.icon('pin', 13) + '到访城市</div><div class="v">' + g.cities + '<small>座</small></div>' +
      '<div class="d">含地点资料库</div></div>' +
      '<div class="stat"><div class="k">' + STJ.icon('wallet', 13) + '累计支出</div><div class="v">' +
      U.fmtMinor(g.spend, g.base, { noSym: true }) + '<small>' + g.base + '</small></div>' +
      '<div class="d">来自费用记录，不含未付款</div></div>' +
      '</div>' +
      todoAndBooking() +
      upcomingList() +
      '<div class="mt16">' + calendarCard() + '</div>' +
      '</div>';

    return {
      title: '首页', back: false, html: html,
      bareTop: true,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var cal = e.target.closest('[data-cal]');
          if (cal) {
            var st = U.prefGet('home_cal', null) || { y: new Date().getFullYear(), m: new Date().getMonth() };
            var delta = Number(cal.getAttribute('data-cal'));
            if (delta === 0) { st = { y: new Date().getFullYear(), m: new Date().getMonth() }; }
            else {
              var nm = st.m + delta;
              var ny = st.y;
              if (nm < 0) { nm = 11; ny--; }
              if (nm > 11) { nm = 0; ny++; }
              st = { y: ny, m: nm };
            }
            U.pref('home_cal', st);
            STJ.router.render();
            return;
          }

          var day = e.target.closest('[data-day]');
          if (day) { dayDetail(day.getAttribute('data-day')); return; }

          var tripCard = e.target.closest('[data-trip]');
          if (tripCard) { STJ.router.go('trip/' + tripCard.getAttribute('data-trip')); return; }

          var go = e.target.closest('[data-go]');
          if (go) { STJ.router.go(go.getAttribute('data-go')); return; }

          var ot = e.target.closest('[data-open-trip]');
          if (ot) { A.openTrip(ot.getAttribute('data-open-trip')); return; }

          var oi = e.target.closest('[data-open-item]');
          if (oi) {
            var it = R.get('itinerary', oi.getAttribute('data-open-item'));
            if (it) STJ.itineraryUI.edit(it);
            return;
          }

          var ob = e.target.closest('[data-open-booking]');
          if (ob) {
            var bk = R.get('bookings', ob.getAttribute('data-open-booking'));
            if (bk) A.openTrip(bk.tripId, 'bookings');
            return;
          }

          var td = e.target.closest('[data-toggle-todo]');
          if (td) {
            var t = R.get('todos', td.getAttribute('data-toggle-todo'));
            if (t) {
              t.done = true;
              R.save('todos', t, { undoLabel: '完成待办' }).then(function () {
                UI.toast('已完成：' + t.title);
                STJ.router.render();
              });
            }
            return;
          }

          var act = e.target.closest('[data-act]');
          if (!act) return;
          var a = act.getAttribute('data-act');
          if (a === 'newTrip') STJ.pages.newTripForm();
          else if (a === 'newItem') STJ.itineraryUI.create(A.currentTrip());
          else if (a === 'newExpense') STJ.expensesUI.create(A.currentTrip());
          else if (a === 'newPlace') STJ.placesUI.create();
          else if (a === 'newTodo') STJ.todosUI.create(A.currentTrip());
          else if (a === 'newDiary') STJ.diaryUI.create(A.currentTrip());
          else if (a === 'goTrips') STJ.router.go('trips');
          else if (a === 'goTodos') STJ.router.go('todos');
        });
      }
    };
  };

  /* 点击某一天，列出当天关联内容 */
  function dayDetail(date) {
    var trips = R.all('trips').filter(function (t) {
      return t.status !== '已取消' && date >= t.startDate && date <= t.endDate;
    });
    var items = R.all('itinerary').filter(function (i) { return i.date === date; });
    var trans = R.all('transport').filter(function (t) { return String(t.departTime || '').slice(0, 10) === date; });
    var stays = R.all('accommodations').filter(function (a) { return a.checkIn === date || a.checkOut === date; });
    var books = R.all('bookings').filter(function (b) { return b.useDate === date; });
    var todos = R.all('todos').filter(function (t) { return !t.done && t.dueDate === date; });

    var html = '<div class="kv"><dt>日期</dt><dd>' + U.fmtDate(date, 'mdw') + '</dd></div>';
    if (trips.length) html += '<div class="kv"><dt>旅行</dt><dd>' + trips.map(function (t) {
      return '<a href="#/trip/' + t.id + '">' + U.esc(t.title) + '</a>';
    }).join('、') + '</dd></div>';
    if (items.length) html += '<div class="kv"><dt>行程</dt><dd>' + items.map(function (i) {
      return (i.startTime ? U.esc(i.startTime) + ' ' : '') + U.esc(i.title);
    }).join('<br>') + '</dd></div>';
    if (trans.length) html += '<div class="kv"><dt>交通</dt><dd>' + trans.map(function (t) {
      return U.esc((t.mode || '') + ' ' + (t.no || '') + ' ' + (t.fromName || '') + '→' + (t.toName || ''));
    }).join('<br>') + '</dd></div>';
    if (stays.length) html += '<div class="kv"><dt>住宿</dt><dd>' + stays.map(function (a) {
      return U.esc(a.name) + '（' + (a.checkIn === date ? '入住' : '退房') + '）';
    }).join('<br>') + '</dd></div>';
    if (books.length) html += '<div class="kv"><dt>订单</dt><dd>' + books.map(function (b) {
      return U.esc(b.title || b.type) + ' · ' + U.esc(b.status);
    }).join('<br>') + '</dd></div>';
    if (todos.length) html += '<div class="kv"><dt>待办</dt><dd>' + todos.map(function (t) {
      return U.esc(t.title);
    }).join('<br>') + '</dd></div>';
    if (!trips.length && !items.length && !trans.length && !stays.length && !books.length && !todos.length) {
      html = '<p class="small muted">' + U.fmtDate(date, 'full') + ' 没有关联的旅行记录。</p>';
    }

    UI.sheet({ title: U.fmtDate(date, 'full'), body: html });
  }

  STJ.dashboardUI = { globalStats: globalStats, dayDetail: dayDetail, greeting: greeting };
})(window);
