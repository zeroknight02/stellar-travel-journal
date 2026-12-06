/* ============================================================================
   modules/settings.js · 设置 / 存储状态 / 完整性检查 / 关于与隐私
   v61：币种与汇率已移到「旅行工具」，设置页不再保留入口。
   说明书 4.5：如实说明配额、持久化申请可能被拒绝、清理浏览器数据会丢数据。
   说明书 22.5 / 29：所有联网功能默认关闭，不得成为核心业务前提。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  /* ---------------- 汇率设置 ---------------- */
  function ratesSheet() {
    var rates = STJ.currency.rates();
    var base = STJ.currency.base();
    var codes = U.curOptions();

    var html = '<div class="field"><label class="field-label">统计币种</label>' +
      '<select class="select" id="fxBase">' + codes.map(function (c) {
        return '<option value="' + U.attr(c.value) + '"' + (c.value === base ? ' selected' : '') + '>' +
          U.esc(c.label) + '</option>';
      }).join('') + '</select>' +
      '<div class="field-hint">所有统计与汇总按这个币种折算</div></div>' +
      '<div class="note mb12">' + STJ.icon('info', 16) +
      '<div>汇率 1 单位外币 = ? 元人民币。汇率<b>由你手动维护</b>，联网更新只是辅助，默认关闭。' +
      '每笔费用保存当时的汇率快照，不会用今天的汇率重算历史。</div></div>' +
      '<div class="col" style="gap:6px" id="fxList"></div>' +
      '<button class="btn block mt12" data-fx-online>' + STJ.icon('cloud', 16) + '联网更新汇率（可选）</button>' +
      '<div class="tiny dim mt8" id="fxStatus">' +
      (STJ.currency.updatedAt() ? '上次联网更新：' + new Date(STJ.currency.updatedAt()).toLocaleString('zh-CN')
        : '从未联网更新过，当前使用手动汇率') + '</div>';

    var sh = UI.sheet({
      title: '币种与汇率', body: html,
      footer: [{ label: '完成', cls: 'primary', onClick: function (b, s) { s.close(); STJ.router.render(); } }]
    });

    function renderList() {
      var box = sh.body.querySelector('#fxList');
      box.innerHTML = codes.filter(function (c) { return c.value !== 'CNY'; }).map(function (c) {
        return '<div class="row" style="gap:8px">' +
          '<span class="tag" style="min-width:96px;text-align:center;flex:none">' + U.esc(c.label) + '</span>' +
          '<input class="input" type="number" step="any" min="0" style="flex:1;min-height:38px" ' +
          'data-fx="' + U.attr(c.value) + '" value="' + (rates[c.value] || '') + '" placeholder="相对 CNY 汇率">' +
          '</div>';
      }).join('');
      box.querySelectorAll('[data-fx]').forEach(function (el) {
        el.addEventListener('change', function () {
          var code = el.getAttribute('data-fx');
          STJ.currency.setRate(code, el.value).then(function (ok) {
            if (ok) { rates[code] = Number(el.value); UI.toast(code + ' 汇率已更新', 'ok', 1200); }
            else UI.toast('汇率无效', 'warn');
          });
        });
      });
    }
    renderList();

    sh.body.querySelector('#fxBase').addEventListener('change', function () {
      STJ.currency.setBase(this.value).then(function () {
        UI.toast('统计币种已切换为 ' + this.value);
      }.bind(this));
    });

    sh.body.querySelector('[data-fx-online]').addEventListener('click', function () {
      var btn = this;
      btn.disabled = true;
      btn.textContent = '更新中…';
      STJ.currency.fetchOnline().then(function () {
        rates = STJ.currency.rates();
        renderList();
        UI.toast('汇率已更新');
        sh.body.querySelector('#fxStatus').textContent = '上次联网更新：' + new Date().toLocaleString('zh-CN');
      }).catch(function (e) {
        UI.toast('更新失败：' + (e.message || '网络不可用'), 'err', 4200);
      }).then(function () {
        btn.disabled = false;
        btn.innerHTML = STJ.icon('cloud', 16) + '<span>联网更新汇率（可选）</span>';
      });
    });
  }

  /* ---------------- 设置页 ---------------- */
  STJ.pages.settings = function () {
    var cfg = R.setting('check_config', {}) || {};
    var lastBackup = STJ.backup.lastBackupAt();
    var age = STJ.backup.backupAgeDays();
    var memMode = STJ.db.isMemoryMode();

    var html = '<div class="page">' +
      '<div class="page-head"><h1>设置</h1><p>数据、检查规则与隐私</p></div>' +

      (memMode ? '<div class="note err mb12">' + STJ.icon('alert', 16) +
        '<div><b>当前无法访问本地数据库</b>，所有修改只存在内存中，关闭页面就会丢失。' +
        '请检查浏览器隐私设置后刷新。</div></div>' : '') +

      '<div class="section"><div class="section-h"><h2>数据与存储</h2></div>' +
      '<div class="card"><div id="storageBox"><div class="skel" style="height:52px"></div></div>' +
      '<div class="row mt12" style="gap:8px">' +
      '<button class="btn sm block" data-persist>' + STJ.icon('lock', 14) + '申请持久化</button>' +
      '<button class="btn sm block" data-backup>' + STJ.icon('backup', 14) + '备份与恢复</button></div>' +
      '<div class="tiny dim mt8">上次备份：' + (lastBackup
        ? U.fmtDate(new Date(lastBackup), 'ymd') + (age > 30 ? '（已经 ' + age + ' 天，建议现在备份）' : '')
        : '从未备份') + '</div>' +
      '</div></div>' +

      '<div class="section"><div class="section-h"><h2>行程检查规则</h2></div>' +
      '<div class="card"><div class="grid g2">' +
      '<div class="field" style="margin:0"><label class="field-label">距离过远阈值</label>' +
      '<input class="input" type="number" min="1" id="cfgFar" value="' + (cfg.farKm || 50) + '">' +
      '<div class="field-hint">相邻行程超过这个距离就提醒（公里）</div></div>' +
      '<div class="field" style="margin:0"><label class="field-label">单日行程上限</label>' +
      '<input class="input" type="number" min="1" id="cfgMax" value="' + (cfg.densityMax || 8) + '">' +
      '<div class="field-hint">超过就提示密度偏高（条）</div></div>' +
      '</div><button class="btn sm mt12" data-save-cfg>保存规则</button>' +
      '<div class="tiny dim mt8">检查结果只作提醒，不会自动修改你的安排。</div></div></div>' +

      (STJ.demo ? STJ.demo.settingsHtml() : '') +
      '<div class="section"><div class="section-h"><h2>数据工具</h2></div>' +
      '<div class="card tight">' +
      rowBtn('shield', '数据完整性检查', '检查孤立记录、异常日期、重复订单', 'integrity') +
      rowBtn('swap', '撤销上一步', R.canUndo() ? '最近：' + R.peekUndo().label : '暂无可撤销操作', 'undo') +
      rowBtn('doc', '清空所有数据', '不可撤销，请先备份', 'wipe') +
      '</div></div>' +

      '<div class="section"><div class="section-h"><h2>关于</h2></div>' +
      '<div class="card tight">' +
      rowBtn('info', '关于星轨绘卷与隐私说明', '版本 ' + STJ.schema.APP_BUILD, 'about') +
      '</div></div>' +

      '<div class="note warn mt16">' + STJ.icon('alert', 16) +
      '<div><b>存储风险，必须知道：</b><br>' +
      '· 浏览器清理网站数据会导致数据丢失；<br>' +
      '· iOS 存储紧张时系统可能清理站点数据；<br>' +
      '· 卸载或重置设备会造成丢失；<br>' +
      '· 换设备不会自动迁移，只能靠备份文件手动搬。<br>' +
      '配额由浏览器与系统决定，星轨绘卷不承诺固定容量。</div></div>' +

      '<div class="center tiny dim" style="padding:24px 0 8px">星轨绘卷 · Stellar Travel Journal · v' +
      STJ.schema.APP_BUILD + '</div>' +
      '<div style="height:70px"></div></div>';

    function rowBtn(icon, name, desc, key) {
      return '<button class="list-row" data-tool="' + key + '">' +
        '<span class="lr-ico">' + STJ.icon(icon, 17) + '</span>' +
        '<span class="lr-name">' + name + '<div class="tiny dim">' + U.esc(desc) + '</div></span>' +
        '<span class="chev">' + STJ.icon('chev', 16) + '</span></button>';
    }

    return {
      title: '设置', back: true, html: html,
      mount: function (root) {
        // 存储状态
        STJ.db.estimate().then(function (e) {
          var box = root.querySelector('#storageBox');
          if (!box) return;
          if (!e.supported) {
            box.innerHTML = '<div class="small muted">浏览器未提供存储用量信息。</div>';
            return;
          }
          var pct = e.quota ? e.usage / e.quota : 0;
          box.innerHTML = '<div class="row" style="justify-content:space-between;margin-bottom:6px">' +
            '<span class="small">已用空间</span>' +
            '<span class="small strong">' + U.fmtBytes(e.usage) + ' / ' + U.fmtBytes(e.quota) + '</span></div>' +
            UI.bar(pct, pct > .85 ? 'err' : pct > .6 ? 'warn' : 'primary') +
            '<div class="tiny dim mt8">剩余 ' + U.fmtBytes(Math.max(0, e.quota - e.usage)) + '</div>';
        });
        STJ.db.persisted().then(function (p) {
          var btn = root.querySelector('[data-persist]');
          if (btn && p === true) {
            btn.innerHTML = STJ.icon('check', 14) + '<span>已获得持久化存储</span>';
            btn.disabled = true;
          }
        });

        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-persist]')) {
            STJ.db.requestPersist().then(function (ok) {
              UI.toast(ok ? '已获得持久化存储，但清理网站数据仍会删除数据'
                : '浏览器拒绝了持久化申请，这不影响使用，但更要注意备份', ok ? 'ok' : 'warn', 5000);
              STJ.router.render();
            });
            return;
          }

          if (e.target.closest('[data-save-cfg]')) {
            var far = Number(root.querySelector('#cfgFar').value) || 50;
            var max = Number(root.querySelector('#cfgMax').value) || 8;
            R.setSetting('check_config', { farKm: far, densityMax: max }).then(function () {
              UI.toast('检查规则已保存');
            });
            return;
          }

          var tool = e.target.closest('[data-tool]');
          if (!tool) return;
          var k = tool.getAttribute('data-tool');

          if (k === 'backup') STJ.router.go('backup');
          else if (k === 'about') STJ.router.go('about');
          else if (k === 'undo') {
            if (!R.canUndo()) { UI.toast('暂无可撤销的操作', 'warn'); return; }
            var op = R.peekUndo();
            UI.confirm('撤销「' + op.label + '」？', { okText: '撤销' }).then(function (ok) {
              if (!ok) return;
              R.undo().then(function (o) {
                UI.toast('已撤销：' + (o ? o.label : ''));
                STJ.router.render();
              });
            });
          } else if (k === 'integrity') integritySheet();
          else if (k === 'wipe') wipeAll();
        });
      }
    };
  };

  /* ---------------- 完整性检查 ---------------- */
  function integritySheet() {
    var issues = STJ.validation.checkIntegrity();
    var html = issues.length
      ? '<div class="col" style="gap:8px">' + issues.map(function (i) {
        return '<div class="card flat" style="padding:12px" data-tone="' + (i.level === 'err' ? 'err' : 'warn') + '">' +
          '<div class="row top" style="gap:8px">' +
          '<span style="color:var(--' + (i.level === 'err' ? 'err' : 'warn') + ');margin-top:1px">' +
          STJ.icon('alert', 15) + '</span>' +
          '<div class="grow"><div class="small strong">' + U.esc(i.title) + '</div>' +
          '<div class="tiny dim mt4">' + U.esc(i.detail) + '</div>' +
          (i.fix ? '<div class="tiny mt4" style="color:var(--ice)">建议：' + U.esc(i.fix) + '</div>' : '') +
          '</div></div></div>';
      }).join('') + '</div>' +
        '<div class="note mt12">' + STJ.icon('info', 16) +
        '<div>发现问题不会自动删除任何数据。需要你自己确认后处理。</div></div>'
      : '<div class="note ok">' + STJ.icon('check', 16) +
        '<div>没有发现孤立记录、异常日期、重复订单或金额异常。</div></div>';

    UI.sheet({ title: '数据完整性检查', body: html });
  }

  /* ---------------- 清空所有数据 ---------------- */
  function wipeAll() {
    var counts = {
      trips: R.all('trips').length, itinerary: R.all('itinerary').length,
      expenses: R.all('expenses').length, media: R.all('media').length
    };
    UI.dialog({
      title: '清空所有数据',
      html: '<p class="small muted">这会删除本机数据库里的全部内容：</p>' +
        '<div class="mt8">' +
        '<div class="kv"><dt>旅行</dt><dd>' + counts.trips + ' 次</dd></div>' +
        '<div class="kv"><dt>行程</dt><dd>' + counts.itinerary + ' 条</dd></div>' +
        '<div class="kv"><dt>费用</dt><dd>' + counts.expenses + ' 笔</dd></div>' +
        '<div class="kv"><dt>照片</dt><dd>' + counts.media + ' 个</dd></div>' +
        '</div>' +
        '<div class="note err mt12">' + STJ.icon('alert', 16) +
        '<div><b>不可撤销。</b>请先导出一份完整备份。清空后回收站也会一起清空。</div></div>' +
        '<div class="field mt12"><label class="field-label">输入「清空」确认</label>' +
        '<input class="input" id="wipeConfirm" placeholder="清空"></div>',
      actions: [
        { label: '取消', cls: 'ghost', value: false },
        { label: '去备份', cls: '', value: 'backup' },
        { label: '确认清空', cls: 'danger', value: true }
      ]
    }).then(function (v) {
      if (v === 'backup') { STJ.router.go('backup'); return; }
      if (!v) return;
      var inp = document.getElementById('wipeConfirm');
      if (!inp || inp.value.trim() !== '清空') { UI.toast('请输入「清空」两个字确认', 'warn'); return; }
      var stores = STJ.schema.STORE_NAMES;
      stores.reduce(function (p, st) {
        return p.then(function () { return STJ.db.clear(st); });
      }, Promise.resolve()).then(function () {
        return R.loadAll();
      }).then(function () {
        UI.toast('已清空所有数据');
        STJ.router.go('home');
      });
    });
  }

  /* ---------------- 关于与隐私 ---------------- */
  STJ.pages.about = function () {
    var stats = {
      trips: R.all('trips').length,
      records: STJ.schema.STORE_NAMES.reduce(function (s, st) { return s + R.all(st).length; }, 0)
    };
    var html = '<div class="page">' +
      '<div class="hero mb12"><div class="hero-top"><div style="flex:1">' +
      '<div class="hero-eyebrow">STELLAR TRAVEL JOURNAL</div>' +
      '<h2>星轨绘卷</h2>' +
      '<div class="hero-sub">以星轨为引，以旅行为卷</div></div>' +
      '<img src="./assets/images/brand.jpg" alt="星轨绘卷" ' +
      'style="width:64px;height:auto;flex:none;display:block;object-fit:contain;' +
      'filter:drop-shadow(0 6px 16px rgba(0,0,0,.5))">' +
      '</div>' +
      '<div class="hero-stats">' +
      '<div class="hero-stat"><div class="n">v' + STJ.schema.APP_BUILD + '</div><div class="k">版本</div></div>' +
      '<div class="hero-stat"><div class="n">' + stats.trips + '</div><div class="k">旅行</div></div>' +
      '<div class="hero-stat"><div class="n gold">' + stats.records + '</div><div class="k">记录总数</div></div>' +
      '</div></div>' +

      '<div class="card"><div class="card-h"><h3>数据在哪</h3></div>' +
      '<p class="small muted" style="line-height:1.75">所有内容都保存在这台设备的浏览器数据库里' +
      '（IndexedDB：<b>stellar_travel_journal_db</b>）。不上传、不同步、不需要注册。' +
      '换设备只能通过导出备份再导入完成迁移。</p></div>' +

      '<div class="card mt12"><div class="card-h"><h3>会联网吗</h3></div>' +
      '<p class="small muted" style="line-height:1.75">默认不联网。只有你主动点击时才会访问外部服务：' +
      '汇率更新（open.er-api.com）、地图导航跳转、AI 辅助（需自己在设置里填 Key）。' +
      '这些都不是核心功能，断网时全部可以跳过。</p></div>' +

      '<div class="card mt12"><div class="card-h"><h3>不会做什么</h3></div>' +
      '<p class="small muted" style="line-height:1.75">不做在线预订，不做社交分享，不做账号体系；' +
      '不把地图、天气、汇率的临时结果当作唯一数据源；不会在你不知情时修改行程、费用或订单。</p></div>' +

      '<div class="card mt12"><div class="card-h"><h3>备份是你的责任</h3></div>' +
      '<p class="small muted" style="line-height:1.75">浏览器存储不是永久备份。清理网站数据、卸载浏览器、' +
      '换设备都会让数据消失。<b>建议每 30 天导出一次 ZIP 备份</b>，存到「文件」App 或电脑上。</p>' +
      '<button class="btn block mt12" data-backup>' + STJ.icon('backup', 16) + '去备份</button></div>' +

      '<div class="center tiny dim" style="padding:26px 0 8px;line-height:1.9">' +
      '十年后打开它，那些旅程还在。</div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '关于', back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-backup]')) STJ.router.go('backup');
        });
      }
    };
  };

  STJ.settingsUI = { ratesSheet: ratesSheet, integritySheet: integritySheet, wipeAll: wipeAll };
})(window);
