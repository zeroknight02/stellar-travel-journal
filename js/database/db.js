/* ============================================================================
   database/db.js · IndexedDB 访问层
   说明书强制条款：
   4.4  只有事务确认提交成功后，界面才能提示保存成功；多表操作同一事务
   4.5  navigator.storage.estimate / persist，并向用户如实告知风险
   25.6 数据库版本独立管理，迁移失败保留原数据，不得自动重建
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var S = STJ.schema;

  var db = null;             // IDBDatabase
  var openPromise = null;
  var openFailedAt = 0;      // 打开失败冷却，避免反复重试拖死启动
  var COOLDOWN = 15000;
  var memoryMode = false;    // 极端情况下退回内存（明确告警，不静默）
  var mem = {};

  /* ---------------- 打开 ---------------- */
  /**
   * 建表 / 补索引。必须传 upgrade 事务（req.transaction），
   * 只有 upgrade 事务能对已存在的仓库补建索引。
   */
  function buildStores(idb, upgradeTx) {
    Object.keys(S.STORES).forEach(function (name) {
      var def = S.STORES[name];
      var store;
      try {
        /* createObjectStore 在 IDBDatabase 上；取已有仓库要经 upgrade 事务 */
        if (upgradeTx.objectStoreNames.contains(name)) {
          store = upgradeTx.objectStore(name);
        } else {
          store = idb.createObjectStore(name, { keyPath: def.key });
        }
      } catch (e) {
        console.warn('[星轨绘卷] 建立仓库失败：' + name, e);
        return;
      }
      def.idx.forEach(function (pair) {
        if (pair[0] === def.key || pair[1] === def.key) return;
        try {
          if (!store.indexNames.contains(pair[0])) {
            store.createIndex(pair[0], pair[1], { unique: false });
          }
        } catch (e) { }
      });
      if (S.SOFT_STORES.indexOf(name) >= 0) {
        try {
          if (!store.indexNames.contains('deletedAt')) {
            store.createIndex('deletedAt', 'deletedAt', { unique: false });
          }
        } catch (e) { }
      }
    });
  }

  function open() {
    if (db) return Promise.resolve(db);
    if (openPromise) return openPromise;
    if (Date.now() - openFailedAt < COOLDOWN && memoryMode) {
      return Promise.resolve(null);
    }

    openPromise = new Promise(function (resolve) {
      var settled = false;
      function done(v) { if (settled) return; settled = true; resolve(v); }
      var timer = setTimeout(function () {
        // 超时不等于失败，继续等待；但先让启动流程往下走
        STJ.ui && STJ.ui.toast && STJ.ui.toast('数据库打开较慢，请稍候…', 'warn');
      }, 8000);

      var req;
      try {
        req = indexedDB.open(S.DB_NAME, S.DB_VER);
      } catch (e) {
        clearTimeout(timer);
        enterMemory(e);
        done(null);
        return;
      }

      req.onupgradeneeded = function (ev) {
        var oldVersion = ev.oldVersion || 0;
        try {
          buildStores(req.result, req.transaction);
        } catch (e) {
          console.error('[星轨绘卷] 数据库结构升级失败', e);
          STJ.ui && STJ.ui.toast && STJ.ui.toast('数据库结构升级失败：' + e.message, 'err', 6000);
        }
        // 记录结构版本，供迁移逻辑使用
        try {
          req.transaction.objectStore('metadata').put({
            key: 'schema', dbVersion: S.DB_VER, schemaVersion: S.SCHEMA_VER,
            upgradedFrom: oldVersion, at: Date.now()
          });
        } catch (e) { }
      };

      req.onsuccess = function () {
        clearTimeout(timer);
        db = req.result;
        db.onversionchange = function () {
          try { db.close(); } catch (e) { }
          db = null; openPromise = null;
          STJ.ui && STJ.ui.toast && STJ.ui.toast('数据库已在其他标签页升级，请刷新本页', 'warn', 6000);
        };
        db.onclose = function () { db = null; openPromise = null; };
        done(db);
      };

      req.onerror = function () {
        clearTimeout(timer);
        openFailedAt = Date.now(); openPromise = null;
        enterMemory(req.error);
        done(null);
      };

      req.onblocked = function () {
        STJ.ui && STJ.ui.toast && STJ.ui.toast('另一个标签页正在占用数据库，请关闭后刷新', 'warn', 6000);
      };
    });

    return openPromise;
  }

  function enterMemory(err) {
    memoryMode = true;
    STJ.schema.MEMORY_MODE = true;
    console.warn('[星轨绘卷] IndexedDB 不可用，已退回内存模式：', err && err.message);
    STJ.ui && STJ.ui.toast && STJ.ui.toast(
      '无法访问本地数据库，当前修改只保存在内存中，关闭页面即丢失。请检查浏览器隐私设置或存储空间。',
      'err', 9000
    );
  }

  /* ---------------- 事务 ---------------- */
  /**
   * 在单个事务内执行多个仓库操作（说明书 4.4）
   * @param {string[]} stores
   * @param {'readonly'|'readwrite'} mode
   * @param {(ctx:{store:Function, put:Function, del:Function, get:Function})=>void} fn
   */
  function tx(stores, mode, fn) {
    return open().then(function (idb) {
      if (!idb) return memoryTx(stores, mode, fn);
      return new Promise(function (resolve, reject) {
        var t;
        try {
          t = idb.transaction(stores, mode);
        } catch (e) { reject(e); return; }
        var aborted = false;
        var ctx = {
          store: function (name) { return t.objectStore(name); },
          put: function (name, rec) { return t.objectStore(name).put(rec); },
          del: function (name, key) { return t.objectStore(name).delete(key); },
          get: function (name, key) {
            var r = t.objectStore(name).get(key);
            var box = { value: undefined };
            r.onsuccess = function () { box.value = r.result; };
            return box;
          }
        };
        t.oncomplete = function () { if (!aborted) resolve(true); };
        t.onerror = function () { aborted = true; reject(t.error || new Error('事务失败')); };
        t.onabort = function () { aborted = true; reject(t.error || new Error('事务已中止')); };
        try {
          fn(ctx);
        } catch (e) {
          aborted = true;
          try { t.abort(); } catch (x) { }
          reject(e);
        }
      });
    });
  }

  /* 内存模式：接口兼容，语义近似（无真正事务回滚） */
  function memoryTx(stores, mode, fn) {
    stores.forEach(function (s) { if (!mem[s]) mem[s] = new Map(); });
    var pending = [];
    var ctx = {
      store: function (name) { return null; },
      put: function (name, rec) {
        var k = rec[S.STORES[name].key];
        pending.push(function () { mem[name].set(k, clone(rec)); });
      },
      del: function (name, key) { pending.push(function () { mem[name].delete(key); }); },
      get: function (name, key) { return { value: clone(mem[name] && mem[name].get(key)) }; }
    };
    try { fn(ctx); } catch (e) { return Promise.reject(e); }
    pending.forEach(function (p) { p(); });
    return Promise.resolve(true);
  }

  function clone(v) {
    if (v == null) return v;
    try { return structuredClone(v); } catch (e) {
      try { return JSON.parse(JSON.stringify(v)); } catch (e2) { return v; }
    }
  }

  /* ---------------- 单仓库便捷方法 ---------------- */
  function req2promise(r) {
    return new Promise(function (res, rej) {
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function get(store, key) {
    return open().then(function (idb) {
      if (!idb) return clone(mem[store] && mem[store].get(key));
      return req2promise(idb.transaction(store, 'readonly').objectStore(store).get(key));
    });
  }

  function getAll(store) {
    return open().then(function (idb) {
      if (!idb) return Array.from((mem[store] || new Map()).values()).map(clone);
      return req2promise(idb.transaction(store, 'readonly').objectStore(store).getAll());
    });
  }

  function getAllBy(store, index, value) {
    return open().then(function (idb) {
      if (!idb) {
        return Array.from((mem[store] || new Map()).values())
          .filter(function (r) { return r[index] === value; }).map(clone);
      }
      var st = idb.transaction(store, 'readonly').objectStore(store);
      if (!st.indexNames.contains(index)) {
        return req2promise(st.getAll()).then(function (all) {
          return all.filter(function (r) { return r[index] === value; });
        });
      }
      return req2promise(st.index(index).getAll(value));
    });
  }

  function put(store, rec) {
    return tx([store], 'readwrite', function (c) { c.put(store, rec); });
  }

  function bulkPut(store, list) {
    return tx([store], 'readwrite', function (c) {
      (list || []).forEach(function (r) { c.put(store, r); });
    });
  }

  function del(store, key) {
    return tx([store], 'readwrite', function (c) { c.del(store, key); });
  }

  function clear(store) {
    return open().then(function (idb) {
      if (!idb) { mem[store] = new Map(); return true; }
      return new Promise(function (res, rej) {
        var t = idb.transaction(store, 'readwrite');
        t.objectStore(store).clear();
        t.oncomplete = function () { res(true); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }

  function count(store) {
    return open().then(function (idb) {
      if (!idb) return (mem[store] || new Map()).size;
      return req2promise(idb.transaction(store, 'readonly').objectStore(store).count());
    });
  }

  /* ---------------- 存储状态（说明书 4.5） ---------------- */
  function estimate() {
    if (!navigator.storage || !navigator.storage.estimate) {
      return Promise.resolve({ supported: false });
    }
    return navigator.storage.estimate().then(function (e) {
      return { supported: true, usage: e.usage || 0, quota: e.quota || 0 };
    }).catch(function () { return { supported: false }; });
  }

  function persisted() {
    if (!navigator.storage || !navigator.storage.persisted) return Promise.resolve(null);
    return navigator.storage.persisted().catch(function () { return null; });
  }

  function requestPersist() {
    if (!navigator.storage || !navigator.storage.persist) return Promise.resolve(false);
    return navigator.storage.persist().catch(function () { return false; });
  }

  /* ---------------- 删除整个数据库（仅用于「清空所有数据」并二次确认） ---------------- */
  function destroy() {
    return open().then(function () {
      return new Promise(function (res) {
        if (db) { try { db.close(); } catch (e) { } }
        db = null; openPromise = null;
        var r = indexedDB.deleteDatabase(S.DB_NAME);
        r.onsuccess = r.onerror = r.onblocked = function () { res(true); };
      });
    });
  }

  STJ.db = {
    open: open, tx: tx,
    get: get, getAll: getAll, getAllBy: getAllBy,
    put: put, bulkPut: bulkPut, del: del, clear: clear, count: count,
    estimate: estimate, persisted: persisted, requestPersist: requestPersist,
    destroy: destroy,
    isMemoryMode: function () { return memoryMode; }
  };
})(window);
