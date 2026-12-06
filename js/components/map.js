/* ============================================================================
   components/map.js · 真实地图（Carto / OSM 瓦片，不引入第三方库）
   - 支持拖动、滚轮缩放、双指捏合缩放、双击放大；
   - 经纬度用 Web Mercator 投影，标记点跟随地图移动；
   - 瓦片默认 Carto Voyager（全球），可回退高德 / OSM France，需要联网；离线时保留标记与提示，不影响其它功能。
   用法：STJ.map.render(el, { points:[{lat,lng,label,tone}], zoom, center, onPick })
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util;

  var TILE = 256;
  var MIN_Z = 3, MAX_Z = 18;

  /* WGS-84 → GCJ-02：高德底图用火星坐标，不做纠偏标记会偏 300–600 米 */
  var PI = Math.PI, A = 6378245.0, EE = 0.00669342162296594323;
  function outOfChina(lat, lng) { return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271; }
  function tLat(x, y) {
    var r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    r += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
    r += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3;
    r += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3;
    return r;
  }
  function tLng(x, y) {
    var r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    r += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
    r += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3;
    r += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3;
    return r;
  }
  function wgs2gcj(lat, lng) {
    if (outOfChina(lat, lng)) return { lat: lat, lng: lng };
    var dLat = tLat(lng - 105, lat - 35), dLng = tLng(lng - 105, lat - 35);
    var rad = lat / 180 * PI, magic = Math.sin(rad);
    magic = 1 - EE * magic * magic;
    var sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180) / ((A * (1 - EE)) / (magic * sqrtMagic) * PI);
    dLng = (dLng * 180) / (A / sqrtMagic * Math.cos(rad) * PI);
    return { lat: lat + dLat, lng: lng + dLng };
  }

  function tileUrl(src, z, x, y) {
    if (src === 'amap') {
      var s0 = 1 + ((x + y) % 4);
      return 'https://webrd0' + s0 + '.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=' + x + '&y=' + y + '&z=' + z;
    }
    if (src === 'osm') return 'https://a.tile.openstreetmap.fr/osmfr/' + z + '/' + x + '/' + y + '.png';
    /* Carto Voyager：全球覆盖、无需 Key，国内可访问 */
    return 'https://basemaps.cartocdn.com/rastertiles/voyager/' + z + '/' + x + '/' + y + '.png';
  }

  function lngToX(lng, z) { return (lng + 180) / 360 * Math.pow(2, z); }
  function latToY(lat, z) {
    var r = lat * Math.PI / 180;
    return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z);
  }
  function xToLng(x, z) { return x / Math.pow(2, z) * 360 - 180; }
  function yToLat(y, z) {
    var n = Math.PI - 2 * Math.PI * y / Math.pow(2, z);
    return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }

  function esc(s) { return U.esc(s == null ? '' : s); }

  function create(host, opt) {
    opt = opt || {};
    var rawPoints = (opt.points || []).filter(function (p) {
      return p && p.lat != null && p.lng != null && isFinite(p.lat) && isFinite(p.lng);
    });
    var src = opt.source === 'amap' ? 'amap' : opt.source === 'osm' ? 'osm' : 'carto';
    var triedFallback = false;
    var hasCn = rawPoints.some(function (p) { return !outOfChina(p.lat, p.lng); });
    var points = [];
    var center = { lat: 35.0, lng: 135.8 };
    var zoom = opt.zoom || (rawPoints.length > 1 ? 11 : 13);
    var useFit = !opt.center && rawPoints.length > 1;

    function project(p) { return src === 'amap' ? wgs2gcj(p.lat, p.lng) : { lat: p.lat, lng: p.lng }; }
    function rebuild() {
      points = rawPoints.map(function (p) {
        var q = project(p);
        q.label = p.label; q.tone = p.tone; q.itemId = p.itemId;
        return q;
      });
      var c0 = opt.center || (rawPoints[0] ? { lat: rawPoints[0].lat, lng: rawPoints[0].lng } : { lat: 35.0, lng: 135.8 });
      center = project(c0);
    }
    rebuild();

    host.innerHTML = '<div class="map" data-map>' +
      '<div class="map-canvas"><div class="map-tiles"></div><div class="map-pins"></div></div>' +
      '<div class="map-ctl">' +
      '<button class="map-btn" data-map-in aria-label="放大">+</button>' +
      '<button class="map-btn" data-map-out aria-label="缩小">−</button>' +
      '<button class="map-btn" data-map-fit aria-label="回到全部点">◎</button>' +
      '</div>' +
      '<div class="map-hint">拖动移动 · 滚轮/双指缩放 · 双击放大</div>' +
      '<div class="map-off" hidden>地图瓦片需要联网（可在有网时查看），当前只显示坐标点</div>' +
      '</div>';

    var map = host.querySelector('[data-map]');
    var canvas = host.querySelector('.map-canvas');
    var tiles = host.querySelector('.map-tiles');
    var pins = host.querySelector('.map-pins');
    var off = host.querySelector('.map-off');

    var W = 0, H = 0;
    var tileCache = {};
    var dragging = false, last = null, moved = false;
    var pointers = {}, pinchStart = null;
    var curZ = Math.round(zoom), frac = 0;

    function size() {
      var r = map.getBoundingClientRect();
      W = Math.max(200, Math.round(r.width));
      H = Math.max(180, Math.round(r.height));
    }

    function centerPixel(z) {
      return { x: lngToX(center.lng, z) * TILE, y: latToY(center.lat, z) * TILE };
    }

    function drawTiles() {
      var z = curZ;
      var c = centerPixel(z);
      var left = c.x - W / 2, top = c.y - H / 2;
      var x0 = Math.floor(left / TILE), x1 = Math.floor((left + W) / TILE);
      var y0 = Math.floor(top / TILE), y1 = Math.floor((top + H) / TILE);
      var n = Math.pow(2, z);
      var html = '';
      var anyFail = false;
      for (var y = y0; y <= y1; y++) {
        if (y < 0 || y >= n) continue;
        for (var x = x0; x <= x1; x++) {
          var tx = ((x % n) + n) % n;
          var key = z + '/' + tx + '/' + y;
          var px = Math.round(x * TILE - left), py = Math.round(y * TILE - top);
          html += '<img class="map-tile" src="' + tileUrl(src, z, tx, y) + '" ' +
            'style="left:' + px + 'px;top:' + py + 'px;width:' + TILE + 'px;height:' + TILE + 'px" ' +
            'alt="" referrerpolicy="no-referrer" data-tile="' + key + '">';
        }
      }
      tiles.innerHTML = html;
      var loaded = 0, failed = 0;
      Array.prototype.forEach.call(tiles.querySelectorAll('img'), function (img) {
        var k = img.getAttribute('data-tile');
        if (tileCache[k] === 'fail') { img.style.visibility = 'hidden'; failed++; return; }
        img.onload = function () { tileCache[k] = 'ok'; loaded++; };
        img.onerror = function () {
          tileCache[k] = 'fail';
          img.style.visibility = 'hidden';
          failed++;
          /* 底图在部分网络下不可达：自动切到高德（含坐标纠偏），只尝试一次 */
          maybeSwitch();
        };
      });
      var total = tiles.querySelectorAll('img').length;
      function maybeSwitch() {
        if (triedFallback || loaded > 0 || failed < Math.min(3, total)) return;
        triedFallback = true;
        src = src === 'carto' ? (hasCn ? 'amap' : 'osm') : (src === 'amap' ? 'osm' : 'amap');
        rebuild();
        draw();
      }
      setTimeout(maybeSwitch, 4200);
      setTimeout(function () {
        if (loaded === 0) {
          off.hidden = false;
          off.innerHTML = '地图瓦片加载失败（当前网络可能无法访问底图）。点位与下方清单仍然可用，请检查网络后重进本页。';
        } else {
          off.hidden = true;
        }
      }, 5200);
    }

    function drawPins() {
      var z = curZ;
      var c = centerPixel(z);
      var left = c.x - W / 2, top = c.y - H / 2;
      pins.innerHTML = points.map(function (p, i) {
        var x = lngToX(p.lng, z) * TILE - left;
        var y = latToY(p.lat, z) * TILE - top;
        if (x < -40 || x > W + 40 || y < -40 || y > H + 40) return '';
        return '<button class="map-pin" data-pin="' + i + '" data-tone="' + (p.tone || 'ice') + '" ' +
          'style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px">' +
          '<i></i>' + (p.label ? '<span>' + esc(p.label) + '</span>' : '') + '</button>';
      }).join('');
    }

    function draw() { drawTiles(); drawPins(); }

    function fit() {
      if (!points.length) return;
      var minLat = Math.min.apply(null, points.map(function (p) { return p.lat; }));
      var maxLat = Math.max.apply(null, points.map(function (p) { return p.lat; }));
      var minLng = Math.min.apply(null, points.map(function (p) { return p.lng; }));
      var maxLng = Math.max.apply(null, points.map(function (p) { return p.lng; }));
      center = { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };
      var z = MAX_Z;
      for (; z >= MIN_Z; z--) {
        var dx = Math.abs(lngToX(maxLng, z) - lngToX(minLng, z)) * TILE;
        var dy = Math.abs(latToY(minLat, z) - latToY(maxLat, z)) * TILE;
        if (dx < W * 0.78 && dy < H * 0.72) break;
      }
      curZ = Math.max(MIN_Z, Math.min(MAX_Z, z));
      draw();
    }

    /* ---------------- 交互 ---------------- */
    function zoomBy(dz) {
      curZ = Math.max(MIN_Z, Math.min(MAX_Z, curZ + dz));
      draw();
    }

    canvas.addEventListener('pointerdown', function (e) {
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var keys = Object.keys(pointers);
      moved = false;
      if (keys.length === 1) { dragging = true; last = { x: e.clientX, y: e.clientY }; }
      if (keys.length === 2) {
        var a = pointers[keys[0]], b = pointers[keys[1]];
        pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y), z: curZ };
        dragging = false;
      }
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var keys = Object.keys(pointers);
      if (keys.length === 2 && pinchStart) {
        var a = pointers[keys[0]], b = pointers[keys[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        var nz = pinchStart.z + Math.log2(Math.max(0.2, d / Math.max(1, pinchStart.d)));
        var r = Math.round(nz);
        if (r !== curZ) { curZ = Math.max(MIN_Z, Math.min(MAX_Z, r)); draw(); }
        e.preventDefault();
        return;
      }
      if (!dragging || !last) return;
      var dx = e.clientX - last.x, dy = e.clientY - last.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      last = { x: e.clientX, y: e.clientY };
      var c = centerPixel(curZ);
      center = { lat: yToLat((c.y - dy) / TILE, curZ), lng: xToLng((c.x - dx) / TILE, curZ) };
      draw();
      e.preventDefault();
    });

    function up(e) {
      delete pointers[e.pointerId];
      if (!Object.keys(pointers).length) { dragging = false; last = null; pinchStart = null; }
      if (Object.keys(pointers).length === 1) {
        var k = Object.keys(pointers)[0];
        dragging = true; last = { x: pointers[k].x, y: pointers[k].y };
      }
    }
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', function (e) { if (pointers[e.pointerId]) up(e); });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });

    canvas.addEventListener('dblclick', function (e) { e.preventDefault(); zoomBy(1); });

    map.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-map-in]');
      if (btn) { zoomBy(1); return; }
      btn = e.target.closest('[data-map-out]');
      if (btn) { zoomBy(-1); return; }
      btn = e.target.closest('[data-map-fit]');
      if (btn) { useFit = true; fit(); return; }
      var pin = e.target.closest('[data-pin]');
      if (pin && !moved) {
        var p = points[Number(pin.getAttribute('data-pin'))];
        if (p && opt.onPick) opt.onPick(p);
      }
    });

    /* 尺寸变化时重绘（旋转屏幕 / 分栏变化） */
    var ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(function () { size(); if (useFit) fit(); else draw(); });
      ro.observe(map);
    }
    window.addEventListener('resize', function () { size(); draw(); });

    size();
    if (useFit) fit(); else draw();

    return {
      redraw: function () { size(); draw(); },
      destroy: function () { if (ro) ro.disconnect(); }
    };
  }

  STJ.map = { create: create };
})(window);
