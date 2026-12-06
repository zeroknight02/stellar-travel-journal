/* ============================================================================
   services/search.js · 全局搜索
   说明书 21.1：搜索旅行名称、目的地、城市、景点、酒店、餐厅、行程、费用、
              日记正文、订单编号、资料标题、附件名称；结果按类型分组并显示命中数量。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util;

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function hit(text, q) {
    if (!text) return false;
    return norm(text).indexOf(q) >= 0;
  }

  function snippet(text, q, len) {
    var s = String(text || '').replace(/\s+/g, ' ');
    var i = norm(s).indexOf(q);
    if (i < 0) return U.truncate(s, len || 48);
    var start = Math.max(0, i - 16);
    var out = s.slice(start, start + (len || 48));
    return (start > 0 ? '…' : '') + out + (start + (len || 48) < s.length ? '…' : '');
  }

  /**
   * @param {string} query
   * @param {{store?:string, tripId?:string, limit?:number}} [opt]
   */
  function search(query, opt) {
    opt = opt || {};
    var q = norm(query);
    var groups = [];
    if (q.length < 1) return { groups: groups, total: 0, query: query };
    var limit = opt.limit || 40;

    function addGroup(store, label, arr, mapper) {
      if (opt.store && opt.store !== store) return;
      var items = [];
      for (var i = 0; i < arr.length && items.length < limit; i++) {
        var r = mapper(arr[i]);
        if (r) items.push(r);
      }
      if (items.length) groups.push({ store: store, label: label, items: items, count: items.length });
    }

    var tripName = {};
    STJ.repo.all('trips').forEach(function (t) { tripName[t.id] = t.title; });

    /* 旅行 */
    addGroup('trips', '旅行', STJ.repo.all('trips'), function (t) {
      var destText = (t.destinations || []).map(function (d) {
        return [d.name, d.city, d.country].filter(Boolean).join(' ');
      }).join(' ');
      if (!hit(t.title, q) && !hit(destText, q) && !hit(t.notes, q) && !hit(t.intro, q)) return null;
      return {
        id: t.id, title: t.title,
        sub: [t.startDate, (t.destinations || []).map(function (d) { return d.name; }).join(' · '), t.status]
          .filter(Boolean).join(' · '),
        route: '#/trip/' + t.id, icon: 'flag', store: 'trips'
      };
    });

    /* 行程 */
    addGroup('itinerary', '行程', STJ.repo.all('itinerary'), function (it) {
      if (!hit(it.title, q) && !hit(it.placeName, q) && !hit(it.address, q) && !hit(it.notes, q)) return null;
      return {
        id: it.id, title: it.title,
        sub: [it.date, it.startTime, tripName[it.tripId]].filter(Boolean).join(' · '),
        route: '#/trip/' + it.tripId + '/itinerary', icon: 'calendar', store: 'itinerary',
        tripId: it.tripId
      };
    });

    /* 地点 */
    addGroup('places', '地点', STJ.repo.all('places'), function (p) {
      if (!hit(p.name, q) && !hit(p.city, q) && !hit(p.country, q) && !hit(p.address, q) && !hit(p.note, q)) return null;
      return {
        id: p.id, title: p.name,
        sub: [p.category, p.city, p.country].filter(Boolean).join(' · '),
        route: '#/places/' + p.id, icon: 'pin', store: 'places'
      };
    });

    /* 费用 */
    addGroup('expenses', '费用', STJ.repo.all('expenses'), function (e) {
      if (!hit(e.title, q) && !hit(e.note, q) && !hit(e.category, q)) return null;
      return {
        id: e.id, title: e.title,
        sub: [e.date, e.category, U.fmtMinor(e.amountMinor, e.currency), tripName[e.tripId]]
          .filter(Boolean).join(' · '),
        route: '#/trip/' + e.tripId + '/expenses', icon: 'wallet', store: 'expenses',
        tripId: e.tripId
      };
    });

    /* 订单 */
    addGroup('bookings', '订单', STJ.repo.all('bookings'), function (b) {
      if (!hit(b.title, q) && !hit(b.no, q) && !hit(b.platform, q) && !hit(b.note, q)) return null;
      return {
        id: b.id, title: b.title || (b.type + '订单'),
        sub: [b.type, b.no, b.status, tripName[b.tripId]].filter(Boolean).join(' · '),
        route: '#/trip/' + b.tripId + '/bookings', icon: 'ticket', store: 'bookings',
        tripId: b.tripId
      };
    });

    /* 日记 */
    addGroup('travel_diary', '日记', STJ.repo.all('travel_diary'), function (d) {
      if (!hit(d.title, q) && !hit(d.body, q) && !hit(d.placeName, q) && !(d.tags || []).some(function (t) { return hit(t, q); })) return null;
      return {
        id: d.id, title: d.title || (d.date + ' 的日记'),
        sub: [d.date, tripName[d.tripId], snippet(d.body, q, 34)].filter(Boolean).join(' · '),
        route: '#/diary/' + d.id, icon: 'diary', store: 'travel_diary',
        tripId: d.tripId
      };
    });

    /* 资料 / 攻略 */
    addGroup('guides', '资料', STJ.repo.all('guides'), function (g) {
      if (!hit(g.title, q) && !hit(g.summary, q) && !hit(g.body, q) && !hit(g.source, q)) return null;
      return {
        id: g.id, title: g.title,
        sub: [g.category, g.source, snippet(g.summary || g.body, q, 30)].filter(Boolean).join(' · '),
        route: '#/guides/' + g.id, icon: 'book', store: 'guides'
      };
    });

    /* 附件 */
    addGroup('attachments', '附件', STJ.repo.all('attachments'), function (a) {
      if (!hit(a.name, q)) return null;
      return {
        id: a.id, title: a.name,
        sub: [a.ownerType, U.fmtBytes(a.size)].filter(Boolean).join(' · '),
        route: '#/attachment/' + a.id, icon: 'doc', store: 'attachments'
      };
    });

    /* 交通 · 住宿 */
    addGroup('transport', '交通', STJ.repo.all('transport'), function (t) {
      if (!hit(t.title, q) && !hit(t.no, q) && !hit(t.company, q) && !hit(t.fromName, q) && !hit(t.toName, q)) return null;
      return {
        id: t.id, title: t.title || (t.mode + ' ' + (t.no || '')),
        sub: [t.mode, t.fromName, t.toName, t.departTime].filter(Boolean).join(' · '),
        route: '#/trip/' + t.tripId + '/transport', icon: 'plane', store: 'transport',
        tripId: t.tripId
      };
    });

    addGroup('accommodations', '住宿', STJ.repo.all('accommodations'), function (a) {
      if (!hit(a.name, q) && !hit(a.city, q) && !hit(a.address, q)) return null;
      return {
        id: a.id, title: a.name,
        sub: [a.city, a.checkIn, a.checkOut, tripName[a.tripId]].filter(Boolean).join(' · '),
        route: '#/trip/' + a.tripId + '/accommodations', icon: 'bed', store: 'accommodations',
        tripId: a.tripId
      };
    });

    var total = groups.reduce(function (s, g) { return s + g.count; }, 0);
    return { groups: groups, total: total, query: query };
  }

  /** 保存的筛选方案（说明书 21.2） */
  function savedFilters() { return STJ.repo.setting('saved_filters', []) || []; }
  function saveFilter(name, payload) {
    var arr = savedFilters();
    var i = -1;
    arr.forEach(function (x, idx) { if (x.name === name) i = idx; });
    var rec = { name: name, payload: payload, at: Date.now() };
    if (i >= 0) arr[i] = rec; else arr.push(rec);
    return STJ.repo.setSetting('saved_filters', arr);
  }
  function removeFilter(name) {
    return STJ.repo.setSetting('saved_filters', savedFilters().filter(function (x) { return x.name !== name; }));
  }

  STJ.search = { search: search, savedFilters: savedFilters, saveFilter: saveFilter, removeFilter: removeFilter, hit: hit, snippet: snippet };
})(window);
