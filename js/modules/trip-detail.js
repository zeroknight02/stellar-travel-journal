/* ============================================================================
   modules/trip-detail.js · 旅行详情
   说明书 7.5：统一展示 15 个分区，每个分区显示关键摘要与数量角标，
              空分区显示引导性空状态；6.3 记住用户上次停留的分区。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  /* 分区定义：name → {label, icon, tone, module, count(tripId), emptyText} */
  var SECTIONS = [
    { name: 'itinerary', label: '每日行程', icon: 'calendar', tone: 'ice', empty: '还没有排任何活动' },
    { name: 'map', label: '地图路线', icon: 'map', tone: 'primary', empty: '还没有带坐标的行程' },
    { name: 'routes', label: '路线记录', icon: 'route', tone: 'primary', empty: '还没有记录路线' },
    { name: 'transport', label: '交通安排', icon: 'plane', tone: 'primary', empty: '还没有录入交通' },
    { name: 'accommodations', label: '住宿安排', icon: 'bed', tone: 'accent', empty: '还没有登记住宿' },
    { name: 'bookings', label: '订单资料', icon: 'ticket', tone: 'warn', empty: '还没有订单' },
    { name: 'expenses', label: '预算与费用', icon: 'wallet', tone: 'gold', empty: '还没有记过费用' },
    { name: 'packing', label: '行前清单', icon: 'backpack', tone: 'ok', empty: '还没有建行李清单' },
    { name: 'todos', label: '待办事项', icon: 'tasks', tone: 'warn', empty: '还没有待办' },
    { name: 'diary', label: '旅行日记', icon: 'diary', tone: 'accent', empty: '还没有写日记' },
    { name: 'media', label: '照片与附件', icon: 'image', tone: 'ice', empty: '还没有照片' },
    { name: 'guides', label: '旅行资料', icon: 'book', tone: 'ok', empty: '还没有收藏资料' },
    { name: 'checkins', label: '美食与手信', icon: 'star', tone: 'gold', empty: '还没有打卡记录' },
    { name: 'journalbook', label: '行程手账', icon: 'edit', tone: 'accent', empty: '还没有生成手账' },
    { name: 'memories', label: '回忆相册', icon: 'camera', tone: 'ice', empty: '还没有整理相册' },
    { name: 'summary', label: '旅行总结', icon: 'star', tone: 'gold', empty: '还没有写总结' }
  ];

  function countOf(name, trip) {
    switch (name) {
      case 'map': return R.byTrip('itinerary', trip.id).filter(function (i) { return i.lat != null; }).length;
      case 'packing': return R.byTrip('packing_list', trip.id).length;
      case 'media': return R.byTrip('media', trip.id).length;
      case 'diary': return R.byTrip('travel_diary', trip.id).length;
      case 'summary': {
        var s = R.find('favorites', function (f) { return f.type === 'summary' && f.targetId === trip.id; });
        return s ? 1 : 0;
      }
      case 'journalbook': {
        var j = R.find('favorites', function (f) { return f.type === 'journalbook' && f.targetId === trip.id; });
        return j ? 1 : 0;
      }
      case 'checkins': return R.byTrip('x_checkins', trip.id).length;
      case 'guides': return R.all('guides').filter(function (g) {
        return !g.tripId || g.tripId === trip.id;
      }).length;
      default: return R.byTrip(name, trip.id).length;
    }
  }

  /* ---------------- 顶部信息卡 ---------------- */
  function coverOf(trip) {
    return R.filter('attachments', function (a) {
      return a.ownerType === 'trip' && a.ownerId === trip.id && a.role === 'cover';
    })[0] || null;
  }

  /* 状态建议：按日期推导，只提示不自动改（说明书 7.3） */
  function statusSuggestion(trip) {
    var live = A.liveStatus(trip);
    if (!live || live === trip.status || trip.status === '已取消') return null;
    var why = live === '进行中' ? '今天在旅行日期区间内'
      : live === '已完成' ? '旅行结束日期已过'
        : live === '即将出发' ? '距出发不超过 7 天' : '';
    if (!why) return null;
    return { status: live, why: why };
  }

  function headCard(trip) {
    var st = A.liveStatus(trip);
    var base = STJ.currency.base();
    var spent = A.tripSpend(trip.id);
    var budget = A.tripBudget(trip.id);
    var total = budget ? budget.totalMinor : 0;
    var pct = total ? Math.min(100, Math.round(spent / total * 100)) : 0;
    var dest = A.destText(trip);
    var cover = coverOf(trip);
    var sg = statusSuggestion(trip);

    return '<div class="card" style="padding:0;overflow:hidden">' +
      (cover ? '<img data-trip-cover="' + U.attr(cover.id) + '" alt="" ' +
        'style="width:100%;height:150px;object-fit:cover;display:block">' : '') +
      '<div class="row" style="justify-content:flex-end;gap:6px;padding:8px 12px 0">' +
      '<button class="btn xs ghost" data-cover-set="' + U.attr(trip.id) + '">' +
      STJ.icon('image', 13) + (cover ? '更换封面' : '设置封面') + '</button>' +
      (cover ? '<button class="btn xs ghost" data-cover-del="' + U.attr(cover.id) + '">移除</button>' : '') +
      '</div>' +
      '<div style="padding:4px 14px 16px">' +
      '<div class="row top" style="gap:10px">' +
      '<div class="grow"><h2 style="font-size:20px">' + U.esc(trip.title) + '</h2>' +
      '<div class="trip-meta mt8">' +
      '<span class="m">' + STJ.icon('calendar', 13) + U.fmtDate(trip.startDate, 'ymd') + ' – ' + U.fmtDate(trip.endDate, 'ymd') + '</span>' +
      '<span class="m">' + STJ.icon('clock', 13) + A.tripDays(trip) + ' 天</span>' +
      (trip.travelers ? '<span class="m">' + STJ.icon('person', 13) + trip.travelers + ' 人</span>' : '') +
      '</div>' +
      (dest ? '<div class="tiny dim mt4">' + STJ.icon('pin', 12) + ' ' + U.esc(dest) + '</div>' : '') +
      '</div>' +
      UI.badge(st) + '</div>' +

      (trip.intro ? '<p class="small muted mt12" style="line-height:1.65">' + U.esc(trip.intro) + '</p>' : '') +

      (sg ? '<div class="note mt12">' + STJ.icon('sparkle', 16) +
        '<div>按日期判断，现在应该是「<b>' + U.esc(sg.status) + '</b>」（' + U.esc(sg.why) + '）。' +
        '<button class="btn xs soft mt8" data-status-adopt="' + U.attr(sg.status) + '">采纳并更新状态</button></div></div>' : '') +

      (total ? '<div class="mt12"><div class="budget-top"><span class="bn">预算使用</span>' +
        '<span class="bv' + (spent > total ? ' over' : '') + '">' +
        U.fmtMinor(spent, base) + ' / ' + U.fmtMinor(total, base) + '</span></div>' +
        UI.bar(spent / total, spent > total ? 'err' : pct > 80 ? 'warn' : 'primary') +
        (spent > total ? '<div class="tiny mt4" style="color:var(--err)">已超支 ' +
          U.fmtMinor(spent - total, base) + '</div>' : '') + '</div>'
        : '<div class="row mt12" style="gap:12px">' +
        '<div><div class="tiny dim">已记录支出</div><div class="big gold">' + U.fmtMinor(spent, base) + '</div></div>' +
        '<span class="spacer"></span>' +
        '<button class="btn sm" data-act="setBudget">' + STJ.icon('wallet', 14) + '设预算</button></div>') +
      '</div></div>';
  }

  /* ---------------- 分区宫格 ---------------- */
  function tiles(trip) {
    return '<div class="tiles">' + SECTIONS.map(function (s) {
      var n = countOf(s.name, trip);
      return '<button class="tile" data-sec="' + s.name + '">' +
        '<span class="t-ico" data-tone="' + s.tone + '">' + STJ.icon(s.icon, 17) + '</span>' +
        '<span class="t-name">' + s.label + '</span>' +
        '<span class="t-meta">' + (n ? n + ' 条' : '空') + '</span>' +
        '</button>';
    }).join('') + '</div>';
  }

  /* ---------------- 检查提示 ---------------- */
  function checkBanner(trip) {
    var checks = STJ.validation.checkItinerary(trip.id);
    var stays = STJ.validation.checkAccommodation(trip.id);
    var all = checks.concat(stays);
    if (!all.length) return '';
    var errs = all.filter(function (c) { return c.level === 'err'; });
    return '<div class="card mt12" data-tone="' + (errs.length ? 'err' : 'warn') + '" style="border-color:color-mix(in srgb,' +
      (errs.length ? 'var(--err)' : 'var(--warn)') + ' 42%, transparent)">' +
      '<div class="card-h"><h3>' + (errs.length ? '有 ' + errs.length + ' 处需要留意' : '安排上有 ' + all.length + ' 条提醒') + '</h3>' +
      '<div class="h-act"><button class="btn xs ghost" data-sec="checklist">查看</button></div></div>' +
      '<div class="col" style="gap:6px">' + all.slice(0, 3).map(function (c) {
        return '<div class="row" style="gap:7px;align-items:flex-start">' +
          '<span style="color:var(--' + (c.level === 'err' ? 'err' : c.level === 'warn' ? 'warn' : 'text-sub') + ');margin-top:2px">' +
          STJ.icon('alert', 14) + '</span>' +
          '<div class="grow"><div class="small">' + U.esc(c.title) + '</div>' +
          '<div class="tiny dim">' + U.esc(c.detail) + '</div></div></div>';
      }).join('') + '</div></div>';
  }

  /* ---------------- 更多菜单 ---------------- */
  function moreMenu(trip) {
    var html = '<div class="col" style="gap:2px">' +
      row('edit', 'edit', '编辑旅行信息') +
      row('copy', 'copy', '复制旅行计划') +
      row('archive', 'archive', trip.archived ? '取消归档' : '归档这次旅行') +
      row('ics', 'calendar', '导出日历（ICS）') +
      row('html', 'doc', '导出中文行程单') +
      row('htmlEn', 'doc', '导出英文行程单（签证用）') +
      row('gpx', 'map', '导出 GPX 路线') +
      row('csv', 'download', '导出费用 CSV') +
      row('delete', 'trash', '删除这次旅行') +
      '</div>';

    function row(key, icon, label) {
      return '<button class="list-row" data-more="' + key + '">' +
        '<span class="lr-ico">' + STJ.icon(icon, 17) + '</span>' +
        '<span class="lr-name">' + label + '</span>' +
        '<span class="chev">' + STJ.icon('chev', 16) + '</span></button>';
    }

    var sh = UI.sheet({ title: '更多操作', body: html });
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-more]');
      if (!b) return;
      var k = b.getAttribute('data-more');
      sh.close();
      if (k === 'edit') STJ.tripsUI.openForm(trip);
      else if (k === 'copy') STJ.tripsUI.duplicateTrip(trip);
      else if (k === 'archive') STJ.tripsUI.toggleArchive(trip);
      else if (k === 'delete') STJ.tripsUI.removeTrip(trip);
      else if (k === 'ics') {
        var n = STJ.exporter.exportIcs(trip.id);
        if (n) { UI.toast('已导出 ' + n + ' 个日程'); STJ.backup.markBackup('ics'); }
        else UI.toast('这次旅行还没有可导出的日程', 'warn');
      } else if (k === 'html') STJ.exporter.exportItineraryHtml(trip.id, { lang: 'zh' });
      else if (k === 'htmlEn') STJ.exporter.exportItineraryHtml(trip.id, { lang: 'en' });
      else if (k === 'gpx') {
        var g = STJ.exporter.exportGpx(trip.id);
        if (g) UI.toast('已导出 ' + g + ' 个坐标点');
        else UI.toast('没有带经纬度的行程，先在地点里补坐标', 'warn');
      } else if (k === 'csv') {
        var c = STJ.exporter.exportCsv('expenses', trip.id);
        UI.toast('已导出 ' + c + ' 笔费用');
      }
    });
  }

  /* ---------------- 页面 ---------------- */
  /* 封面选择：只保留一张 cover（说明书 7.1） */
  function pickCover(trip) {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) { document.body.removeChild(inp); return; }
      var olds = R.filter('attachments', function (a) {
        return a.ownerType === 'trip' && a.ownerId === trip.id && a.role === 'cover';
      });
      var chain = olds.reduce(function (p, a) {
        return p.then(function () { return STJ.attach.remove(a.id); });
      }, Promise.resolve());
      chain.then(function () {
        return STJ.attach.saveOne('trip', trip.id, f, 'cover');
      }).then(function () {
        UI.toast('封面已更新');
        STJ.router.render();
      }).catch(function (e) {
        UI.toast(e.message || '封面上传失败', 'err', 5200);
      }).then(function () {
        document.body.removeChild(inp);
      });
    });
    inp.click();
  }

  STJ.pages.trip = function (ctx) {
    var trip = R.get('trips', ctx.params.id);
    if (!trip) {
      return {
        title: '旅行不存在',
        html: '<div class="page">' + UI.empty({
          icon: 'alert', title: '找不到这次旅行',
          text: '它可能已被删除。可以到回收站看看。',
          actions: [
            { label: '去回收站', onClick: function () { STJ.router.go('recycle'); } },
            { label: '回到列表', cls: 'primary', onClick: function () { STJ.router.go('trips'); } }
          ]
        }) + '</div>'
      };
    }

    // 记住上次停留分区（说明书 6.3）
    U.pref('last_section_' + trip.id, ctx.params.section || 'basic');

    var sec = ctx.params.section;
    if (sec && sec !== 'basic') {
      var render = SECTION_RENDER[sec];
      if (render) {
        var out = render(trip, ctx);
        if (out) {
          out.back = true;
          return out;
        }
      }
    }

    var html = '<div class="page">' +
      headCard(trip) +
      checkBanner(trip) +
      '<div class="section">' + UI.sectionHead('分区') + tiles(trip) + '</div>' +
      (trip.notes ? '<div class="card mt12"><div class="card-h"><h3>备注</h3></div>' +
        '<p class="small muted" style="white-space:pre-wrap">' + U.esc(trip.notes) + '</p></div>' : '') +
      '<div style="height:30px"></div></div>';

    return {
      title: trip.title,
      subtitle: U.fmtDate(trip.startDate, 'mdw') + ' · ' + A.tripDays(trip) + ' 天 · ' + A.liveStatus(trip),
      back: true,
      actions: '<button class="tb-btn" data-more-btn aria-label="更多">' + STJ.icon('more', 20) + '</button>',
      html: html,
      mount: function (root) {
        var cv = root.querySelector('[data-trip-cover]');
        if (cv) {
          R.attachmentUrl(cv.getAttribute('data-trip-cover')).then(function (u) { if (u) cv.src = u; });
        }
        root.addEventListener('click', function (e) {
          var sec2 = e.target.closest('[data-sec]');
          if (sec2) {
            var s = sec2.getAttribute('data-sec');
            if (s === 'summary') { STJ.tripSummaryUI.open(trip); return; }
            if (s === 'journalbook') { STJ.router.go('journalbook/' + trip.id); return; }
            if (s === 'memories') { STJ.router.go('memories/' + trip.id); return; }
            if (s === 'checkins') { STJ.router.go('checkins/' + trip.id); return; }
            if (s === 'media') { STJ.router.go('photos/' + trip.id); return; }
            if (s === 'guides') { STJ.router.go('guides?from=' + trip.id); return; }
            if (s === 'map') { STJ.router.go('trip/' + trip.id + '/map'); return; }
            if (s === 'checklist') { STJ.router.go('trip/' + trip.id + '/checklist'); return; }
            STJ.router.go('trip/' + trip.id + '/' + s);
            return;
          }

          var it = e.target.closest('[data-item]');
          if (it) {
            var rec = R.get('itinerary', it.getAttribute('data-item'));
            if (rec) STJ.itineraryUI.edit(rec);
            return;
          }

          var act = e.target.closest('[data-act]');
          if (act && act.getAttribute('data-act') === 'setBudget') {
            STJ.expensesUI.budgetForm(trip);
            return;
          }

          if (e.target.closest('[data-more-btn]')) { moreMenu(trip); return; }

          var cs = e.target.closest('[data-cover-set]');
          if (cs) { pickCover(trip); return; }

          var cd = e.target.closest('[data-cover-del]');
          if (cd) {
            STJ.attach.remove(cd.getAttribute('data-cover-del')).then(function () { STJ.router.render(); });
            return;
          }

          var ad = e.target.closest('[data-status-adopt]');
          if (ad) {
            var st2 = ad.getAttribute('data-status-adopt');
            R.save('trips', Object.assign({}, trip, { status: st2, updatedAt: Date.now() }), { undoLabel: '更新旅行状态' })
              .then(function () {
                UI.toast('状态已更新为「' + st2 + '」');
                STJ.router.render();
              });
            return;
          }
        });
      }
    };
  };

  /* ---------------- 分区渲染器注册表 ---------------- */
  var SECTION_RENDER = {};
  STJ.tripSection = function (name, fn) { SECTION_RENDER[name] = fn; };

  /* 通用分区外壳 */
  STJ.sectionShell = function (trip, title, sub, actionsHtml, bodyHtml) {
    return {
      title: title,
      subtitle: sub || (trip.title + ' · ' + A.tripDays(trip) + ' 天'),
      html: '<div class="page">' +
        (actionsHtml ? '<div class="row mb12" style="justify-content:flex-end">' + actionsHtml + '</div>' : '') +
        bodyHtml + '<div style="height:30px"></div></div>',
      back: true
    };
  };

  STJ.tripDetailUI = { SECTIONS: SECTIONS, countOf: countOf, headCard: headCard, moreMenu: moreMenu };
})(window);
