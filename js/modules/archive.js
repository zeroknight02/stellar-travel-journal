/* ============================================================================
   modules/archive.js · 旅行档案
   说明书 19.1：归档只是状态标记，不是只读锁定；归档后仍可查看与修改；
                归档旅行默认排序靠后，并提供「仅看未归档」筛选。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  var onlyArchived = true;

  STJ.pages.archive = function () {
    var all = R.all('trips');
    var archived = all.filter(function (t) { return t.archived; });
    var list = onlyArchived ? archived : all;

    list = list.slice().sort(function (a, b) {
      if (!!a.archived !== !!b.archived) return a.archived ? 1 : -1;
      return (b.endDate || '') < (a.endDate || '') ? -1 : 1;
    });

    var totalDays = archived.reduce(function (s, t) { return s + A.tripDays(t); }, 0);
    var totalSpend = 0;
    var base = STJ.currency.base();
    archived.forEach(function (t) { totalSpend += A.tripSpend(t.id); });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>旅行档案</h1>' +
      '<p>' + archived.length + ' 次已归档旅行 · 共 ' + totalDays + ' 天 · ' + U.fmtMinor(totalSpend, base) + '</p></div>' +
      '<div class="seg mb12">' +
      '<button class="' + (onlyArchived ? 'on' : '') + '" data-f="archived">已归档</button>' +
      '<button class="' + (!onlyArchived ? 'on' : '') + '" data-f="all">全部旅行</button>' +
      '</div>' +
      '<div class="note mb12">' + STJ.icon('info', 16) +
      '<div>归档只是标记，<b>不是只读</b>。归档的旅行仍然可以查看、修改、补日记。</div></div>' +
      (list.length ? '<div class="grid g2">' + list.map(function (t) {
        return STJ.views.tripCard(t);
      }).join('') + '</div>'
        : UI.empty({
          icon: 'archive', title: onlyArchived ? '还没有归档的旅行' : '还没有旅行',
          text: onlyArchived ? '旅行结束后在详情页「更多」里选择归档，档案会集中在这里。'
            : '先建立第一次旅行。',
          actions: onlyArchived ? [{ label: '看全部旅行', cls: 'primary', onClick: function () { onlyArchived = false; STJ.router.render(); } }]
            : [{ label: '新建旅行', icon: 'plus', cls: 'primary', onClick: function () { STJ.pages.newTripForm(); } }]
        })) +
      '<div style="height:70px"></div></div>';

    return {
      title: '旅行档案', back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var f = e.target.closest('[data-f]');
          if (f) { onlyArchived = f.getAttribute('data-f') === 'archived'; STJ.router.render(); return; }
          var card = e.target.closest('[data-trip]');
          if (card) STJ.router.go('trip/' + card.getAttribute('data-trip'));
        });
        root.querySelectorAll('[data-cover]').forEach(function (img) {
          R.attachmentUrl(img.getAttribute('data-cover')).then(function (url) {
            if (url) img.src = url;
          });
        });
      }
    };
  };
})(window);
