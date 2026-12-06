/* ============================================================================
   modules/me.js · 我的（一级导航）
   汇总：统计足迹、旅行档案、回收站、备份恢复、设置，以及 v47 保留的特色模块
        （证件包 / 行程手账 / 回忆相册 / 美食打卡 / AI 草稿 / 旅行工具 / 世界点亮）。
   ========================================================================== */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  STJ.pages.me = function () {
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    var stats = STJ.statisticsUI.compute();
    var age = STJ.backup.backupAgeDays();
    var trash = R.trashList().length;
    var archived = trips.filter(function (t) { return t.archived; }).length;

    var groups = [
      {
        label: '数据与回顾', items: [
          { label: '统计与足迹', desc: stats.trips + ' 次 · ' + stats.days + ' 天 · ' + stats.cityCount + ' 城', icon: 'chart', tone: 'ice', go: 'stats' },
          { label: '世界点亮', desc: '星图上的足迹', icon: 'star', tone: 'gold', go: 'starmap' },
          { label: '旅行档案', desc: archived + ' 次已归档', icon: 'archive', tone: 'primary', go: 'archive' },
          { label: '回收站', desc: trash ? trash + ' 条待处理' : '空的', icon: 'trash', tone: trash ? 'warn' : 'muted', go: 'recycle' }
        ]
      },
      {
        label: '记录与创作', items: [
          { label: 'AI 行程草稿', desc: '默认关闭，需自己配 Key', icon: 'sparkle', tone: 'accent', go: 'ai' },
          { label: '旅行工具', desc: '汇率 / 时差 / 单位 / 退税', icon: 'tools', tone: 'ok', go: 'tools' }
        ]
      },
      {
        label: '系统', items: [
          {
            label: '备份与恢复', icon: 'backup', tone: (age == null || age > 30) ? 'warn' : 'primary',
            desc: age == null ? '还没备份过' : '上次 ' + age + ' 天前', go: 'backup'
          },
          { label: '设置', desc: '检查规则 · 存储 · 隐私', icon: 'settings', tone: 'muted', go: 'settings' },
          { label: '关于与隐私', desc: 'v' + STJ.schema.APP_BUILD, icon: 'info', tone: 'muted', go: 'about' }
        ]
      }
    ];

    var html = '<div class="page">' +
      '<div class="hero mb12"><div class="hero-top">' +
      '<div style="flex:1"><div class="hero-eyebrow">MY SPACE</div>' +
      '<h2>' + stats.trips + ' 次旅行，' + stats.days + ' 天</h2>' +
      '<div class="hero-sub">' + stats.countryCount + ' 个国家 / 地区 · ' + stats.cityCount + ' 座城市 · ' +
      U.fmtMinor(stats.spend, stats.base) + '</div></div></div>' +
      '<div class="pill-row">' +
      '<button class="pill" data-go="backup">' + STJ.icon('backup', 13) +
      (age == null ? '还没备份' : age + ' 天前备份') + '</button>' +
      '<button class="pill" data-go="search">' + STJ.icon('search', 13) + '全局搜索</button>' +
      '</div></div>' +

      groups.map(function (g) {
        return '<div class="card mb12"><div class="card-h"><h3>' + g.label + '</h3></div>' +
          g.items.map(function (it) {
            return '<button class="list-row" data-go="' + it.go + '">' +
              '<span class="lr-ico" data-tone="' + it.tone + '">' + STJ.icon(it.icon, 17) + '</span>' +
              '<span class="lr-name">' + it.label +
              '<div class="tiny dim">' + U.esc(it.desc || '') + '</div></span>' +
              '<span class="chev">' + STJ.icon('chev', 16) + '</span></button>';
          }).join('') + '</div>';
      }).join('') +

      '<div class="note mt16">' + STJ.icon('lock', 16) +
      '<div>所有数据只保存在这台设备。不上传、不同步、不需要注册。' +
      '换设备请用「备份与恢复」手动迁移。</div></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '我的', back: false, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var g = e.target.closest('[data-go]');
          if (g) STJ.router.go(g.getAttribute('data-go'));
        });
      }
    };
  };
})(window);
