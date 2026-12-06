/* ============================================================================
   extras/starmap.js · 世界点亮
   v60：改成真实地图（与「统计与足迹」里的足迹地图同一套组件），
       不再使用示意图，也不再有点击进入的「星图」子页面。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  function points() {
    var out = [];
    R.all('places').forEach(function (p) {
      if (p.lat != null && p.lng != null) {
        out.push({ lat: Number(p.lat), lng: Number(p.lng), label: p.name, tone: 'gold' });
      }
    });
    R.all('itinerary').forEach(function (i) {
      if (i.lat != null && i.lng != null) {
        out.push({ lat: Number(i.lat), lng: Number(i.lng), label: i.title, tone: 'ice' });
      }
    });
    return out;
  }

  STJ.pages.starmap = function () {
    var pts = points();
    var countries = {};
    var cities = {};
    R.all('trips').filter(function (t) { return t.status !== '已取消'; }).forEach(function (t) {
      (t.destinations || []).forEach(function (d) {
        if (d.country) countries[d.country] = 1;
        if (d.city) cities[d.city] = 1;
      });
    });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>世界点亮</h1>' +
      '<p>' + Object.keys(countries).length + ' 个国家 / 地区 · ' + Object.keys(cities).length + ' 座城市</p></div>' +
      (pts.length
        ? '<div class="map" data-world-map></div>' +
          '<div class="tiny dim mt8">地图来自 OpenStreetMap，需要联网；离线时只显示点位。</div>'
        : UI.empty({
          icon: 'star', title: '地图还没有点亮',
          text: '在旅行的「目的地」里填上城市，或在地点资料里填写经纬度，这里就会出现它们。'
        })) +
      '<div style="height:60px"></div></div>';

    return {
      title: '世界点亮', back: true, html: html,
      mount: function (root) {
        var host = root.querySelector('[data-world-map]');
        if (!host || host.dataset.ready) return;
        host.dataset.ready = '1';
        STJ.map.create(host, { points: pts, zoom: 3 });
      }
    };
  };
})(window);
