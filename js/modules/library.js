/* ============================================================================
   modules/library.js · 资料库（一级导航）
   说明书 6.2：手机端底部五个入口之一；平板与桌面端由侧边导航展开全部模块。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  STJ.pages.library = function () {
    var n = {
      places: R.all('places').length,
      destinations: R.all('destinations').length,
      guides: R.all('guides').length,
      photos: R.all('media').length,
      templates: R.all('templates').length,
      phrases: R.all('x_phrases').length,
      favorites: R.all('favorites').length,
      safety: R.all('trips').filter(function (t) { return !t.archived; }).length
    };

    var groups = [
      {
        label: '目的地与地点', items: [
          { name: 'places', label: '地点', icon: 'pin', tone: 'ice', n: n.places, route: 'places' },
          { name: 'destinations', label: '目的地资料', icon: 'globe', tone: 'primary', n: n.destinations, route: 'destinations' },
          { name: 'safety', label: '旅行安全', icon: 'shield', tone: 'ok', n: n.safety, route: 'safety' }
        ]
      },
      {
        label: '知识与影像', items: [
          { name: 'guides', label: '攻略知识库', icon: 'book', tone: 'ok', n: n.guides, route: 'guides' },
          { name: 'photos', label: '照片与影像', icon: 'image', tone: 'ice', n: n.photos, route: 'photos' },
          { name: 'phrasebook', label: '离线常用语', icon: 'lang', tone: 'accent', n: n.phrases, route: 'phrasebook' },
          { name: 'inspiration', label: '灵感池', icon: 'sparkle', tone: 'gold', n: n.favorites, route: 'inspiration' }
        ]
      },
      {
        label: '复用结构', items: [
          { name: 'templates', label: '模板中心', icon: 'template', tone: 'primary', n: n.templates, route: 'templates' },
          { name: 'documents', label: '证件包', icon: 'lock', tone: 'warn', n: 0, route: 'documents' }
        ]
      }
    ];

    var html = '<div class="page">' +
      '<div class="page-head"><h1>资料库</h1><p>地点、攻略、照片与模板都在这里，可以跨旅行复用</p></div>' +
      groups.map(function (g) {
        return '<div class="card mb12"><div class="card-h"><h3>' + g.label + '</h3></div>' +
          '<div class="entry-grid">' + g.items.map(function (it) {
            return '<button class="entry" data-go="' + it.route + '">' +
              '<span class="e-ico" data-tone="' + it.tone + '">' + STJ.icon(it.icon, 21) +
              (it.n ? '<span class="e-badge">' + (it.n > 99 ? '99+' : it.n) + '</span>' : '') + '</span>' +
              '<span class="e-name">' + it.label + '</span></button>';
          }).join('') + '</div></div>';
      }).join('') +
      '<div style="height:70px"></div></div>';

    return {
      title: '资料库', back: false, html: html,
      bareTop: true,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var g = e.target.closest('[data-go]');
          if (g) { STJ.router.go(g.getAttribute('data-go')); return; }
          var p = e.target.closest('[data-place]');
          if (p) STJ.router.go('places/' + p.getAttribute('data-place'));
        });
      }
    };
  };
})(window);
