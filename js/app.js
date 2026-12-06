/* ============================================================================
   app.js · 启动流程与全局领域辅助
   说明书条款：
   4.2  IndexedDB 是唯一业务数据库；不得在启动异常时自动清空或重建
   23.4 Service Worker 版本管理，新版本提示刷新而不是强制刷新
   4.5  如实告知存储风险，长时间未备份时提醒
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  /* ============================ 领域辅助 ============================ */
  var app = STJ.app;   /* 对象在 util.js 中已创建，这里只填充方法 */

  /** 旅行天数（允许手动覆盖，说明书 7.1） */
  app.tripDays = function (trip) {
    if (!trip) return 0;
    if (trip.daysOverride) return Math.max(1, Number(trip.daysOverride) || 1);
    return Math.max(1, U.diffDays(trip.startDate, trip.endDate) + 1);
  };

  /** 按日期推导的实时状态（用于展示，不写回数据） */
  app.liveStatus = function (trip) {
    if (!trip) return '';
    if (trip.status === '已取消' || trip.status === '已完成') return trip.status;
    var today = U.todayStr();
    if (trip.startDate > today) {
      if (U.diffDays(today, trip.startDate) <= 7 && trip.status !== '想去') return '即将出发';
      return trip.status;
    }
    if (trip.endDate < today) return '已完成';
    return '进行中';
  };

  app.statusTone = function (s) { return STJ.schema.TONE[s] || 'muted'; };

  /** 当前旅行：优先进行中，其次即将出发，再次最近编辑 */
  app.currentTrip = function () {
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    if (!trips.length) return null;
    var today = U.todayStr();
    var ongoing = trips.filter(function (t) { return t.startDate <= today && t.endDate >= today; });
    if (ongoing.length) return ongoing[0];
    var upcoming = trips.filter(function (t) { return t.startDate > today; })
      .sort(function (a, b) { return a.startDate < b.startDate ? -1 : 1; });
    if (upcoming.length) return upcoming[0];
    /* 没有进行中、也没有未来行程：取离今天最近的一次（按出发日期） */
    return trips.slice().sort(function (a, b) {
      return Math.abs(U.diffDays(today, a.startDate)) - Math.abs(U.diffDays(today, b.startDate));
    })[0];
  };

  app.tripLabel = function (id) {
    var t = id ? R.get('trips', id) : null;
    return t ? t.title : '未归属';
  };

  app.destText = function (trip) {
    if (!trip) return '';
    var ds = trip.destinations || [];
    if (!ds.length) return '';
    return ds.map(function (d) { return d.name; }).filter(Boolean).join(' · ');
  };

  /** 旅行总支出（以费用记录为唯一统计来源，说明书 14.6） */
  app.tripSpend = function (tripId, opt) {
    opt = opt || {};
    var base = opt.currency || STJ.currency.base();
    var list = R.byTrip('expenses', tripId);
    var total = 0;
    list.forEach(function (e) {
      if (!opt.includeUnpaid && e.payStatus === '未付') return;
      total += STJ.currency.withRecordRate(e, base);
    });
    return total;
  };

  app.tripSpendByCategory = function (tripId) {
    var base = STJ.currency.base();
    var out = {};
    R.byTrip('expenses', tripId).forEach(function (e) {
      if (e.payStatus === '未付') return;
      var amt = STJ.currency.withRecordRate(e, base);
      var k = e.category || '其他';
      out[k] = (out[k] || 0) + amt;
    });
    return out;
  };

  app.tripBudget = function (tripId) {
    var b = R.find('budgets', function (x) { return x.tripId === tripId; });
    if (b) return b;
    var trip = R.get('trips', tripId);
    if (trip && trip.budget) {
      return { tripId: tripId, totalMinor: trip.budget, currency: trip.currency, items: [] };
    }
    return null;
  };

  app.itemTypeTone = function (type) {
    return ({
      '景点': 'ice', '餐饮': 'gold', '酒店': 'accent', '交通': 'primary',
      '购物': 'warn', '娱乐': 'ok', '休息': 'muted', '拍照': 'ice',
      '徒步': 'ok', '活动': 'accent', '其他': 'muted'
    })[type] || 'muted';
  };

  app.itemTypeIcon = function (type) {
    return ({
      '景点': 'pin', '餐饮': 'scissors', '酒店': 'bed', '交通': 'train',
      '购物': 'wallet', '娱乐': 'ticket', '休息': 'moon', '拍照': 'camera',
      '徒步': 'footprint', '活动': 'star', '其他': 'dots'
    })[type] || 'pin';
  };

  /** 打开某次旅行的某个分区 */
  app.openTrip = function (tripId, section) {
    STJ.router.go('trip/' + tripId + (section ? '/' + section : ''));
  };

  /** 生成一次旅行的每日框架（缺失补齐，不删除已有） */
  app.ensureTripDays = function (trip) {
    var exist = {};
    R.byTrip('trip_days', trip.id).forEach(function (d) { exist[d.date] = 1; });
    var out = [];
    var n = app.tripDays(trip);
    for (var i = 0; i < n; i++) {
      var date = U.dateStr(U.addDays(trip.startDate, i));
      if (!exist[date]) {
        out.push({
          id: 'day_' + trip.id + '_' + date, tripId: trip.id, date: date, index: i,
          title: '', notes: '', createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
        });
      }
    }
    if (!out.length) return Promise.resolve(0);
    return R.saveBundle({ trip_days: out }, null).then(function () { return out.length; });
  };

  /* ============================ 启动 ============================ */
  function hideSplash() {
    var sp = document.getElementById('splash');
    if (!sp) return;
    sp.classList.add('out');
    setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 460);
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return; // 本地直开不支持 SW
    navigator.serviceWorker.register('./service-worker.js').then(function (reg) {
      reg.addEventListener('updatefound', function () { });
      // 发现新版本时提示刷新，不强制刷新（说明书 23.4）
      reg.onupdatefound = function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBar();
          }
        });
      };
    }).catch(function (e) {
      console.warn('[星轨绘卷] Service Worker 注册失败（不影响使用）', e);
    });
  }

  function showUpdateBar() {
    var bar = document.getElementById('netbar');
    if (!bar) return;
    bar.innerHTML = '有新版本可用 <button class="btn xs" style="margin-left:10px;background:rgba(0,0,0,.18);border-color:transparent;color:#2A1F06" id="swReload">立即刷新</button>';
    bar.classList.add('show');
    var b = document.getElementById('swReload');
    if (b) {
      b.onclick = function () {
        if (navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'SKIP_WAITING' });
        }
        location.reload();
      };
    }
  }

  /* ---------------- 出发前提醒（说明书 13.4 / 16.4） ---------------- */
  var REM_KEY = 'reminders_shown';
  function runChecks() {
    var today = U.todayStr();
    var shown = R.setting(REM_KEY, {}) || {};
    var changed = false;
    var items = [];

    R.all('trips').forEach(function (t) {
      if (t.status === '已取消') return;
      var d = U.diffDays(today, t.startDate);
      if (d === 0) items.push({ key: 'start_' + t.id, text: '「' + t.title + '」今天出发', route: 'trip/' + t.id });
      else if (d === 1) items.push({ key: 'd1_' + t.id, text: '「' + t.title + '」明天出发', route: 'trip/' + t.id });
      if (t.endDate === today) items.push({ key: 'end_' + t.id, text: '「' + t.title + '」今天结束', route: 'trip/' + t.id });

      // 出发前 24 小时检查
      if (d === 0 || (d === 1 && new Date().getHours() >= 12)) {
        var done = R.setting('pre_departure_' + t.id, false);
        if (!done) items.push({ key: 'predep_' + t.id, text: '「' + t.title + '」出发前检查还没做', route: 'trip/' + t.id + '/checklist' });
      }
    });

    R.all('bookings').forEach(function (b) {
      if (b.status === '已取消' || b.status === '已退款') return;
      if (!b.cancelDeadline) return;
      var dd = U.diffDays(today, b.cancelDeadline);
      if (dd === 3 || dd === 0) {
        items.push({
          key: 'bk_' + b.id + '_' + dd,
          text: '「' + (b.title || b.type) + '」' + (dd === 0 ? '今天' : '3 天后') + '到取消截止',
          route: 'trip/' + b.tripId + '/bookings'
        });
      }
    });

    R.all('todos').forEach(function (td) {
      if (td.done || !td.dueDate) return;
      var dd = U.diffDays(today, td.dueDate);
      if (dd === 0) items.push({ key: 'todo_' + td.id + '_' + today, text: '待办今天到期：' + td.title, route: td.tripId ? 'trip/' + td.tripId + '/todos' : 'todos' });
      else if (dd < 0) items.push({ key: 'todo_late_' + td.id + '_' + today, text: '待办已逾期：' + td.title, route: td.tripId ? 'trip/' + td.tripId + '/todos' : 'todos' });
    });

    var fresh = items.filter(function (i) {
      if (shown[i.key]) return false;
      shown[i.key] = today;
      changed = true;
      return true;
    });
    // 清理过期标记
    Object.keys(shown).forEach(function (k) { if (shown[k] !== today) { delete shown[k]; changed = true; } });
    if (changed) R.setSetting(REM_KEY, shown);

    return fresh;
  }

  /** 应用内提醒列表（浏览器通知只作增强，不承诺送达） */
  app.reminders = function () { return runChecks(); };

  /* ---------------- 首次使用引导 ---------------- */
  function firstRunGuide() {
    if (R.setting('guide_seen', false)) return;
    R.setSetting('guide_seen', true);
    UI.sheet({
      title: '欢迎登上星轨绘卷',
      body: '<div class="note">' + STJ.icon('info', 16) + '<div>这是一个只属于你的旅行空间：<b>所有数据只保存在本机浏览器</b>，不上传、不注册、不联网也能用。</div></div>' +
        '<div class="mt12">' +
        '<div class="kv"><dt>第一步</dt><dd>建立一次旅行，填出发与结束日期</dd></div>' +
        '<div class="kv"><dt>第二步</dt><dd>在每日行程里排活动，系统会帮你查时间冲突</dd></div>' +
        '<div class="kv"><dt>第三步</dt><dd>出发前到「设置 → 备份与恢复」导出一次 ZIP</dd></div>' +
        '</div>' +
        '<div class="note warn mt12">' + STJ.icon('alert', 16) + '<div>清理浏览器网站数据、卸载浏览器、更换设备都会让数据消失。' +
        '<b>定期导出备份</b>是唯一可靠的保险。</div></div>',
      footer: [
        { label: '先随便看看', cls: 'ghost', onClick: function (b, s) { s.close(); } },
        {
          label: '新建第一次旅行', cls: 'primary', icon: 'plus',
          onClick: function (b, s) { s.close(); STJ.pages.newTripForm(); }
        }
      ]
    });
  }

  /* ---------------- 安装引导（iOS 添加到主屏幕） ---------------- */
  function maybeA2HS() {
    var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !global.MSStream;
    var standalone = global.navigator.standalone ||
      (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches);
    if (!isIOS || standalone) return;
    if (R.setting('a2hs_dismissed', false)) return;
    setTimeout(function () {
      UI.sheet({
        title: '把星轨绘卷装到桌面',
        body: '<p class="small muted">在 Safari 中点击底部的 <b>分享</b> 按钮，选择「添加到主屏幕」，' +
          '之后就能像 App 一样全屏打开，断网也能用。</p>' +
          '<div class="note mt12">' + STJ.icon('info', 16) + '<div>注意：桌面图标的存储与 Safari 是同一份，' +
          '但清理 Safari 网站数据同样会让数据消失，记得备份。</div></div>',
        footer: [
          { label: '不再提示', cls: 'ghost', onClick: function (b, s) { R.setSetting('a2hs_dismissed', true); s.close(); } },
          { label: '知道了', cls: 'primary', onClick: function (b, s) { s.close(); } }
        ]
      });
    }, 2200);
  }

  /* ---------------- 备份提醒（说明书 24.6） ---------------- */
  function backupReminder() {
    var days = STJ.backup.backupAgeDays();
    var hasData = R.all('trips').length > 0;
    if (!hasData) return;
    if (days == null) {
      UI.toast('还没有做过备份，建议现在导出一次', 'warn', 5000);
      return;
    }
    if (days >= 30) {
      UI.toast('已经 ' + days + ' 天没有备份了，建议导出一次', 'warn', 5200);
    }
  }

  /* ---------------- 全局快捷键 ---------------- */
  function bindKeys() {
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if (typing) return;
      if (e.key === '/') { e.preventDefault(); STJ.router.go('search'); }
      if (e.key === 'Escape') {
        var cur = document.getElementById('sheet-root');
        if (cur && cur.children.length) return;
      }
      // ⌘/Ctrl + Z 撤销
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (!R.canUndo()) return;
        e.preventDefault();
        R.undo().then(function (op) {
          if (op) { UI.toast('已撤销：' + op.label); STJ.router.render(); }
        });
      }
    });
  }

  /* ---------------- 引导启动 ---------------- */
  function boot() {
    var t0 = Date.now();
    STJ.db.open()
      .then(function (idb) {
        if (!idb) {
          UI.toast('本地数据库不可用，数据无法长期保存，请检查浏览器设置', 'err', 9000);
          return null;
        }
        return STJ.migrations.run();
      })
      .then(function (mig) {
        if (mig && mig.report) {
          setTimeout(function () {
            var r = mig.report;
            UI.toast('已接管旧版数据：' + r.trips + ' 次旅行、' + r.itinerary + ' 条行程、' + r.expenses + ' 笔费用', 'ok', 6000);
          }, 900);
        }
        return R.loadAll();
      })
      .then(function () {
        return R.setMeta('last_open', { at: Date.now(), build: STJ.schema.APP_BUILD, dbVersion: STJ.schema.DB_VER });
      })
      /* 示例数据：仅当数据库为空且用户未主动关闭时生成一次（模块可整体移除） */
      .then(function () {
        return STJ.demo ? STJ.demo.autoSeedIfEmpty() : null;
      })
      .then(function () {
        // 持久化存储申请（失败也无妨，只是提示）
        return STJ.db.requestPersist().catch(function () { return false; });
      })
      .then(function () {
        STJ.router.start();
        hideSplash();
        UI.updateNet();
        window.addEventListener('online', UI.updateNet);
        window.addEventListener('offline', UI.updateNet);

        registerSW();
        bindKeys();

        setTimeout(function () {
          firstRunGuide();
          maybeA2HS();
          backupReminder();
        }, 600);

        // 出发前检查，每 30 分钟一次
        setTimeout(function () {
          var list = runChecks();
          if (list.length) {
            UI.toast(list[0].text + (list.length > 1 ? '（还有 ' + (list.length - 1) + ' 条提醒）' : ''), 'warn', 5600);
          }
        }, 2600);
        setInterval(function () { runChecks(); }, 30 * 60 * 1000);

        // 启动耗时（仅控制台，便于性能验收）
        console.log('[星轨绘卷] 启动完成，用时 ' + (Date.now() - t0) + 'ms');
      })
      .catch(function (e) {
        console.error('[星轨绘卷] 启动失败', e);
        hideSplash();
        var el = document.getElementById('app');
        if (el) {
          el.innerHTML = '<div class="page" style="padding-top:40px"><div class="card">' +
            '<h3 style="margin-bottom:10px">启动失败</h3>' +
            '<p class="small muted">' + U.esc(e.message || String(e)) + '</p>' +
            '<div class="note warn mt12">' + STJ.icon('alert', 16) +
            '<div>你的数据没有被删除。可以尝试刷新页面；如果问题重复出现，请先导出备份再排查。</div></div>' +
            '<button class="btn primary block mt12" onclick="location.reload()">刷新页面</button>' +
            '</div></div>';
        }
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
