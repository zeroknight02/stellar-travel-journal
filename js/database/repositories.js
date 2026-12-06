/* ============================================================================
   database/repositories.js · 领域仓储层
   说明书 26.2：数据访问层只暴露领域方法，不暴露原始表结构；业务模块不直接操作仓库。
   说明书 25.3：所有删除默认软删除（deletedAt），回收站保留 30 天。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var S = STJ.schema, U = STJ.util;

  /* 内存缓存：启动时一次性读入，写入时同步更新。
     附件二进制不进缓存，按需读取，避免内存膨胀（说明书 28.4 性能要求）。 */
  var cache = {};
  var loaded = false;

  S.STORE_NAMES.forEach(function (n) { cache[n] = []; });

  function strip(store, rec) {
    if (!rec) return rec;
    if (store === 'attachments' && rec.blob) {
      var c = {};
      for (var k in rec) { if (k !== 'blob') c[k] = rec[k]; }
      return c;
    }
    return rec;
  }

  /* ---------------- 载入 ---------------- */
  function loadAll() {
    return Promise.all(S.STORE_NAMES.map(function (n) {
      return STJ.db.getAll(n).then(function (arr) {
        cache[n] = (arr || []).map(function (r) { return strip(n, r); });
      }).catch(function () { cache[n] = []; });
    })).then(function () {
      loaded = true;
      return true;
    });
  }

  function ensure() {
    if (loaded) return Promise.resolve(true);
    return loadAll();
  }

  /* ---------------- 读 ---------------- */
  function raw(store) { return cache[store] || (cache[store] = []); }

  /** 列表（默认过滤软删除） */
  function all(store, opt) {
    opt = opt || {};
    var arr = raw(store);
    if (opt.includeDeleted) return arr.slice();
    return arr.filter(function (r) { return !r.deletedAt; });
  }

  /** 按字段等值筛选 */
  function where(store, field, value, opt) {
    return all(store, opt).filter(function (r) { return r[field] === value; });
  }

  function byTrip(store, tripId, opt) {
    return where(store, 'tripId', tripId, opt);
  }

  /**
   * 按主键取单条。默认不返回已软删除的记录；
   * includeDeleted=true 时连回收站里的记录一起找（恢复 / 撤销用）。
   */
  function get(store, id, includeDeleted) {
    var arr = raw(store);
    var key = S.STORES[store].key;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i][key] === id) {
        if (!includeDeleted && arr[i].deletedAt) return null;
        return arr[i];
      }
    }
    return null;
  }

  /** 不受软删除影响（撤销 / 恢复专用） */
  function getRaw(store, id) { return get(store, id, true); }

  function find(store, fn) {
    var arr = all(store);
    for (var i = 0; i < arr.length; i++) { if (fn(arr[i])) return arr[i]; }
    return null;
  }

  function filter(store, fn) { return all(store).filter(fn); }

  /* ---------------- 写 ---------------- */
  function touch(rec) {
    var now = Date.now();
    if (!rec.id && S.STORES._) { }
    if (!rec.createdAt) rec.createdAt = now;
    rec.updatedAt = now;
    return rec;
  }

  /** 生成主键（非 id 主键的仓库用 key） */
  function keyOf(store) { return S.STORES[store].key; }

  function makeId(store, prefix) {
    var k = keyOf(store);
    return k === 'id' ? U.uid(prefix || store.slice(0, 3)) : (prefix || store) + '_' + Date.now();
  }

  /**
   * 保存（新增或更新）。返回 Promise<记录>。
   * @param {string} store
   * @param {object} rec
   * @param {{undoLabel?:string, silent?:boolean, skipUndo?:boolean}} [opt]
   */
  function save(store, rec, opt) {
    opt = opt || {};
    var k = keyOf(store);
    if (!rec[k]) rec[k] = makeId(store);
    var prev = getRaw(store, rec[k]);
    touch(rec);
    if (!prev) rec.deletedAt = rec.deletedAt || null;

    if (!opt.skipUndo) pushUndo(opt.undoLabel || '修改', store, prev ? clone(prev) : null, rec[k]);

    var stored = rec;
    return STJ.db.put(store, rec).then(function () {
      var idx = -1;
      var arr = raw(store);
      for (var i = 0; i < arr.length; i++) { if (arr[i][k] === stored[k]) { idx = i; break; } }
      var cached = strip(store, stored);
      if (idx >= 0) arr[idx] = cached; else arr.push(cached);
      return stored;
    }).then(function () {
      if (!opt.silent) saveState('ok');
      return stored;
    }).catch(function (e) {
      saveState('fail', store);
      throw e;
    });
  }

  /** 批量保存（同一事务） */
  function saveMany(store, list, opt) {
    opt = opt || {};
    if (!list.length) return Promise.resolve([]);
    list.forEach(function (r) {
      var k = keyOf(store);
      if (!r[k]) r[k] = makeId(store);
      r.createdAt = r.createdAt || Date.now();
      r.updatedAt = Date.now();
    });
    return STJ.db.bulkPut(store, list).then(function () {
      var arr = raw(store), k = keyOf(store);
      list.forEach(function (r) {
        var idx = -1;
        for (var i = 0; i < arr.length; i++) { if (arr[i][k] === r[k]) { idx = i; break; } }
        var c = strip(store, r);
        if (idx >= 0) arr[idx] = c; else arr.push(c);
      });
      saveState('ok');
      return list;
    }).catch(function (e) { saveState('fail', store); throw e; });
  }

  /** 软删除 */
  function remove(store, id, opt) {
    opt = opt || {};
    var rec = get(store, id);
    if (!rec) return Promise.resolve(false);
    var prev = clone(rec);
    rec.deletedAt = Date.now();
    rec.updatedAt = Date.now();
    pushUndo(opt.undoLabel || '删除', store, prev, id);
    return STJ.db.put(store, rec).then(function () {
      saveState('ok');
      return true;
    }).catch(function (e) { saveState('fail', store); throw e; });
  }

  /** 恢复 */
  function restore(store, id) {
    var rec = getRaw(store, id);
    if (!rec) return Promise.resolve(false);
    rec.deletedAt = null;
    rec.updatedAt = Date.now();
    return STJ.db.put(store, rec).then(function () { saveState('ok'); return true; });
  }

  /** 永久删除 */
  function purge(store, id) {
    return STJ.db.del(store, id).then(function () {
      var arr = raw(store), k = keyOf(store);
      var idx = -1;
      for (var i = 0; i < arr.length; i++) { if (arr[i][k] === id) { idx = i; break; } }
      if (idx >= 0) arr.splice(idx, 1);
      return true;
    });
  }

  /* ---------------- 多表事务写入 ---------------- */
  /**
   * @param {Object<string, object[]>} bundle  仓库名 → 记录数组
   * @param {string} [undoLabel]
   */
  function saveBundle(bundle, undoLabel) {
    var stores = Object.keys(bundle).filter(function (k) { return bundle[k] && bundle[k].length; });
    if (!stores.length) return Promise.resolve(true);
    stores.forEach(function (st) {
      var k = keyOf(st);
      bundle[st].forEach(function (r) {
        if (!r[k]) r[k] = makeId(st);
        r.createdAt = r.createdAt || Date.now();
        r.updatedAt = Date.now();
        if (r.deletedAt === undefined) r.deletedAt = null;
      });
    });
    if (undoLabel) {
      var entries = [];
      stores.forEach(function (st) {
        bundle[st].forEach(function (r) {
          entries.push({ store: st, id: r[keyOf(st)], prev: clone(getRaw(st, r[keyOf(st)])) });
        });
      });
      undoStack.push({ label: undoLabel, at: Date.now(), entries: entries });
      if (undoStack.length > 15) undoStack.shift();
    }
    return STJ.db.tx(stores, 'readwrite', function (c) {
      stores.forEach(function (st) {
        bundle[st].forEach(function (r) { c.put(st, r); });
      });
    }).then(function () {
      stores.forEach(function (st) {
        var arr = raw(st), k = keyOf(st);
        bundle[st].forEach(function (r) {
          var idx = -1;
          for (var i = 0; i < arr.length; i++) { if (arr[i][k] === r[k]) { idx = i; break; } }
          var c = strip(st, r);
          if (idx >= 0) arr[idx] = c; else arr.push(c);
        });
      });
      saveState('ok');
      return true;
    }).catch(function (e) { saveState('fail'); throw e; });
  }

  /* ---------------- 撤销（说明书 21.5） ---------------- */
  var undoStack = [];

  function pushUndo(label, store, prev, id) {
    undoStack.push({ label: label, at: Date.now(), entries: [{ store: store, id: id, prev: prev }] });
    if (undoStack.length > 15) undoStack.shift();
  }

  function canUndo() { return undoStack.length > 0; }
  function peekUndo() { return undoStack[undoStack.length - 1] || null; }

  function undo() {
    var op = undoStack.pop();
    if (!op) return Promise.resolve(null);
    var tasks = op.entries.map(function (e) {
      if (e.prev) {
        e.prev.updatedAt = Date.now();
        return STJ.db.put(e.store, e.prev).then(function () {
          var arr = raw(e.store), k = keyOf(e.store);
          var idx = -1;
          for (var i = 0; i < arr.length; i++) { if (arr[i][k] === e.prev[k]) { idx = i; break; } }
          var c = strip(e.store, e.prev);
          if (idx >= 0) arr[idx] = c; else arr.push(c);
        });
      }
      return STJ.db.del(e.store, e.id).then(function () {
        var arr = raw(e.store), k = keyOf(e.store);
        for (var i = arr.length - 1; i >= 0; i--) { if (arr[i][k] === e.id) arr.splice(i, 1); }
      });
    });
    return Promise.all(tasks).then(function () { return op; });
  }

  function clearUndo() { undoStack = []; }

  function clone(v) {
    if (v == null) return v;
    try { return structuredClone(v); } catch (e) {
      try { return JSON.parse(JSON.stringify(v)); } catch (e2) { return v; }
    }
  }

  /* ---------------- 保存状态条（说明书 4.4） ---------------- */
  var saveTimer = null;
  function saveState(st) {
    var el = document.getElementById('saveBar');
    if (!el) return;
    if (st === 'saving') {
      clearTimeout(saveTimer);
      el.className = 'save-bar show';
      el.textContent = '保存中…';
    } else if (st === 'ok') {
      var d = new Date();
      el.className = 'save-bar show ok';
      el.textContent = '已保存 ' + U.pad2(d.getHours()) + ':' + U.pad2(d.getMinutes()) + ':' + U.pad2(d.getSeconds());
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () { el.className = 'save-bar'; }, 1600);
    } else {
      el.className = 'save-bar show fail';
      el.innerHTML = '保存失败，数据未写入 <button class="sb-retry" onclick="STJ.repo.retryLast()">重试</button>';
    }
  }

  function retryLast() {
    // 由具体页面重新提交；这里给出明确指引而不是假装成功
    if (STJ.ui && STJ.ui.toast) STJ.ui.toast('请重新点击保存按钮完成写入', 'warn', 3600);
    var el = document.getElementById('saveBar');
    if (el) el.className = 'save-bar';
  }

  /* ---------------- 旅行的附件归属（说明书 25.2 / 25.3） ----------------
     附件按 ownerType + ownerId 挂在各自的业务记录上；
     一次旅行的附件 = 旅行自身（封面等）+ 各关联记录名下的附件。 */
  var ATTACH_OWNER_STORES = ['itinerary', 'travel_diary', 'media', 'expenses', 'bookings',
    'transport', 'accommodations', 'routes', 'x_checkins', 'todos', 'packing_list'];

  function tripAttachments(tripId, includeDeleted) {
    var map = {};
    ATTACH_OWNER_STORES.forEach(function (st) {
      byTrip(st, tripId).forEach(function (r) { map[st + ':' + r.id] = 1; });
    });
    return all('attachments', { includeDeleted: true }).filter(function (a) {
      if (!(includeDeleted || !a.deletedAt)) return false;
      if (a.ownerType === 'trip') return a.ownerId === tripId;
      return !!map[a.ownerType + ':' + a.ownerId];
    });
  }

  /* ---------------- 级联删除 / 恢复（说明书 7.6 / 25.3） ---------------- */
  var TRIP_CHILD = ['trip_days', 'itinerary', 'routes', 'transport', 'accommodations', 'bookings',
    'expenses', 'budgets', 'travelers', 'settlements', 'packing_list', 'todos',
    'travel_diary', 'media', 'x_checkins'];

  /** 统计一次旅行关联的记录数量（删除前展示影响范围） */
  function tripChildCounts(tripId) {
    var out = {};
    TRIP_CHILD.forEach(function (st) {
      out[st] = byTrip(st, tripId).length;
    });
    out.attachments = tripAttachments(tripId, false).length;
    return out;
  }

  /** 级联软删除：主体 + 关联，全部进回收站，恢复时按 tripId 一并找回 */
  function removeTripCascade(tripId, alsoBody) {
    var now = Date.now();
    var bundle = {};
    var targets = alsoBody ? ['trips'].concat(TRIP_CHILD) : ['trips'];
    targets.forEach(function (st) {
      if (st === 'trips') {
        var t = get('trips', tripId);
        if (!t) return;
        t.deletedAt = now; t.updatedAt = now;
        bundle.trips = [t];
      } else {
        var list = byTrip(st, tripId).map(function (r) {
          r.deletedAt = now; r.updatedAt = now; return r;
        });
        if (list.length) bundle[st] = list;
      }
    });
    if (alsoBody) {
      var atts = tripAttachments(tripId, false).map(function (a) {
        a.deletedAt = now; a.updatedAt = now; return a;
      });
      if (atts.length) bundle.attachments = atts;
    }
    return saveBundle(bundle, '删除旅行');
  }

  function restoreTrip(tripId) {
    var bundle = {};
    ['trips'].concat(TRIP_CHILD).forEach(function (st) {
      if (st === 'trips') {
        var t = getRaw('trips', tripId);
        if (!t) return;
        t.deletedAt = null; t.updatedAt = Date.now();
        bundle.trips = [t];
      } else {
        var list = where(st, 'tripId', tripId, { includeDeleted: true })
          .filter(function (r) { return r.deletedAt; })
          .map(function (r) { r.deletedAt = null; r.updatedAt = Date.now(); return r; });
        if (list.length) bundle[st] = list;
      }
    });
    var atts = tripAttachments(tripId, true).filter(function (a) { return a.deletedAt; })
      .map(function (a) { a.deletedAt = null; a.updatedAt = Date.now(); return a; });
    if (atts.length) bundle.attachments = atts;
    return saveBundle(bundle, '恢复旅行');
  }

  /* ---------------- 回收站 ---------------- */
  function trashList() {
    var out = [];
    S.SOFT_STORES.forEach(function (st) {
      raw(st).forEach(function (r) {
        if (r.deletedAt) {
          out.push({
            store: st, storeLabel: S.STORES[st].label,
            id: r[S.STORES[st].key], rec: r,
            name: r.title || r.name || r.text || S.STORES[st].label,
            deletedAt: r.deletedAt
          });
        }
      });
    });
    return U.sortBy(out, function (x) { return x.deletedAt; }, true);
  }

  /** 清理超过 30 天的回收站记录 */
  function purgeExpired(days) {
    days = days || 30;
    var limit = Date.now() - days * 86400000;
    var jobs = [];
    S.SOFT_STORES.forEach(function (st) {
      raw(st).forEach(function (r) {
        if (r.deletedAt && r.deletedAt < limit) {
          jobs.push({ store: st, id: r[S.STORES[st].key] });
        }
      });
    });
    return jobs.reduce(function (p, j) {
      return p.then(function () { return purge(j.store, j.id); });
    }, Promise.resolve()).then(function () { return jobs.length; });
  }

  /* ---------------- 附件 ---------------- */
  /** 读取附件二进制（不进缓存） */
  function attachmentBlob(id) {
    return STJ.db.get('attachments', id).then(function (r) { return r ? r.blob : null; });
  }

  /** 读取附件的 ObjectURL（自动缓存，避免重复创建） */
  var urlCache = {};
  function attachmentUrl(id) {
    if (urlCache[id]) return Promise.resolve(urlCache[id]);
    return attachmentBlob(id).then(function (b) {
      if (!b) return '';
      var url = URL.createObjectURL(b);
      urlCache[id] = url;
      return url;
    });
  }

  function revokeUrl(id) {
    if (urlCache[id]) { try { URL.revokeObjectURL(urlCache[id]); } catch (e) { } delete urlCache[id]; }
  }

  /* ---------------- 元数据 ---------------- */
  function meta(key) {
    return Promise.resolve(get('metadata', key));
  }
  function setMeta(key, val) {
    return save('metadata', Object.assign({ key: key }, val), { skipUndo: true, silent: true });
  }

  /* ---------------- 设置（业务设置走 IndexedDB） ---------------- */
  function setting(key, def) {
    var r = get('settings', key);
    return r ? r.value : def;
  }
  function setSetting(key, value) {
    return save('settings', { key: key, value: value }, { skipUndo: true, silent: true });
  }

  STJ.repo = {
    loadAll: loadAll, ensure: ensure, getRaw: getRaw,
    all: all, where: where, byTrip: byTrip, get: get, find: find, filter: filter,
    save: save, saveMany: saveMany, saveBundle: saveBundle,
    remove: remove, restore: restore, purge: purge,
    undo: undo, canUndo: canUndo, peekUndo: peekUndo, clearUndo: clearUndo,
    saveState: saveState, retryLast: retryLast,
    tripChildCounts: tripChildCounts, removeTripCascade: removeTripCascade, restoreTrip: restoreTrip,
    trashList: trashList, purgeExpired: purgeExpired,
    attachmentBlob: attachmentBlob, attachmentUrl: attachmentUrl, revokeUrl: revokeUrl,
    meta: meta, setMeta: setMeta, setting: setting, setSetting: setSetting,
    TRIP_CHILD: TRIP_CHILD, makeId: makeId, keyOf: keyOf,
    tripAttachments: tripAttachments
  };
})(window);
