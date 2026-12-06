/* ============================================================================
   modules/recycle.js · 回收站
   说明书 21.4：查看已删除记录、恢复、永久删除、清空；
                恢复一次旅行时，其行程、费用、日记与附件必须一并恢复；
                显示删除时间与来源，保留 30 天后可清理，清理前需再次确认。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  var KEEP_DAYS = 30;

  STJ.pages.recycle = function () {
    var list = R.trashList();
    var now = Date.now();

    var tripTrash = list.filter(function (x) { return x.store === 'trips'; });
    var others = list.filter(function (x) { return x.store !== 'trips'; });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>回收站</h1><p>' + list.length + ' 条记录 · 保留 ' + KEEP_DAYS + ' 天后可清理</p></div>' +
      (list.length ? '<div class="row mb12" style="gap:8px">' +
        '<button class="btn sm" data-purge-expired>' + STJ.icon('trash', 14) + '清理过期</button>' +
        '<button class="btn sm danger" data-empty>' + STJ.icon('trash', 14) + '清空回收站</button></div>'
        : '') +
      (tripTrash.length ? '<div class="mb12"><div class="tiny dim mb8">被删除的旅行（可整段恢复）</div>' +
        tripTrash.map(function (x) {
          var days = Math.floor((now - x.deletedAt) / 86400000);
          return '<div class="card mb12"><div class="row" style="gap:8px">' +
            '<span class="item-ico" data-tone="err">' + STJ.icon('flag', 18) + '</span>' +
            '<div class="grow"><div class="small strong">' + U.esc(x.name) + '</div>' +
            '<div class="tiny dim">删除于 ' + new Date(x.deletedAt).toLocaleString('zh-CN') +
            ' · 已 ' + days + ' 天</div></div></div>' +
            '<div class="row mt8" style="gap:8px">' +
            '<button class="btn sm block" data-restore-trip="' + U.attr(x.id) + '">' +
            STJ.icon('swap', 14) + '恢复全部关联</button>' +
            '<button class="btn sm danger" data-purge="trips|' + U.attr(x.id) + '">永久删除</button>' +
            '</div></div>';
        }).join('') + '</div>' : '') +
      (others.length ? '<div class="mb12"><div class="tiny dim mb8">其他记录</div>' +
        '<div class="card tight">' + others.map(function (x) {
          var days = Math.floor((now - x.deletedAt) / 86400000);
          return '<div class="list-row" data-other="' + x.store + '|' + x.id + '">' +
            '<span class="lr-ico" data-tone="muted">' + STJ.icon('doc', 16) + '</span>' +
            '<span class="lr-name nowrap" style="flex:2">' + U.esc(U.truncate(x.name, 22)) + '</span>' +
            '<span class="lr-val tiny">' + U.esc(x.storeLabel) + ' · ' + days + ' 天前</span>' +
            '</div>';
        }).join('') + '</div></div>' : '') +
      (!list.length ? UI.empty({
        icon: 'trash', title: '回收站是空的',
        text: '删除的行程、费用、日记都会先放到这里，30 天内可以恢复。'
      }) : '') +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>超过 ' + KEEP_DAYS + ' 天的记录会在你点击「清理过期」时被永久删除，系统不会自动删除。</div></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '回收站', back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var rt = e.target.closest('[data-restore-trip]');
          if (rt) {
            R.restoreTrip(rt.getAttribute('data-restore-trip')).then(function () {
              UI.toast('旅行及关联记录已恢复');
              STJ.router.render();
            });
            return;
          }

          var pg = e.target.closest('[data-purge]');
          if (pg) {
            var pair = pg.getAttribute('data-purge').split('|');
            UI.confirm('永久删除后无法恢复。确定删除这条记录？', { danger: true, okText: '永久删除' })
              .then(function (ok) {
                if (!ok) return;
                R.purge(pair[0], pair[1]).then(function () {
                  UI.toast('已永久删除');
                  STJ.router.render();
                });
              });
            return;
          }

          var other = e.target.closest('[data-other]');
          if (other) {
            var p = other.getAttribute('data-other').split('|');
            var rec = R.get(p[0], p[1], true);
            UI.dialog({
              title: '这条记录',
              html: '<div class="small muted">' + U.esc(STJ.schema.STORES[p[0]].label) + '</div>' +
                '<div class="mt8 small">' + U.esc(rec && (rec.title || rec.name || rec.text) || p[1]) + '</div>' +
                (rec && rec.deletedAt ? '<div class="tiny dim mt8">删除于 ' +
                  new Date(rec.deletedAt).toLocaleString('zh-CN') + '</div>' : ''),
              actions: [
                { label: '关闭', cls: 'ghost', value: 'cancel' },
                { label: '永久删除', cls: 'danger', value: 'purge' },
                { label: '恢复', cls: 'primary', value: 'restore' }
              ]
            }).then(function (c) {
              if (c === 'restore') {
                R.restore(p[0], p[1]).then(function () {
                  UI.toast('已恢复');
                  STJ.router.render();
                });
              } else if (c === 'purge') {
                R.purge(p[0], p[1]).then(function () {
                  UI.toast('已永久删除');
                  STJ.router.render();
                });
              }
            });
            return;
          }

          if (e.target.closest('[data-purge-expired]')) {
            UI.confirm('清理 ' + KEEP_DAYS + ' 天以前的记录？此操作不可撤销。', { danger: true, okText: '清理' })
              .then(function (ok) {
                if (!ok) return;
                R.purgeExpired(KEEP_DAYS).then(function (n) {
                  UI.toast(n ? '已清理 ' + n + ' 条' : '没有超过 ' + KEEP_DAYS + ' 天的记录');
                  STJ.router.render();
                });
              });
            return;
          }

          if (e.target.closest('[data-empty]')) {
            UI.confirm('清空回收站会永久删除所有已删除记录，无法恢复。确定继续？',
              { danger: true, okText: '清空' }).then(function (ok) {
              if (!ok) return;
              var jobs = R.trashList().map(function (x) { return { s: x.store, id: x.id }; });
              jobs.reduce(function (p, j) {
                return p.then(function () { return R.purge(j.s, j.id); });
              }, Promise.resolve()).then(function () {
                UI.toast('回收站已清空');
                STJ.router.render();
              });
            });
          }
        });
      }
    };
  };
})(window);
