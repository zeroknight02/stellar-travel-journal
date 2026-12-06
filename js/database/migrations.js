/* ============================================================================
   database/migrations.js · 结构迁移
   说明书条款：
   25.6 结构变更必须按版本顺序执行、每步放入事务、失败保留旧数据并回退；
        不得无条件删除旧数据库，不得因启动异常自动重建
   4.4  不得因程序启动异常而自动清空或重建数据库

   说明：本项目自始以 stellar_travel_journal_db 为唯一业务库，
   不接管任何历史数据库（无历史数据需要兼容）。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var S = STJ.schema;

  /* ---------------- 结构迁移步骤表 ----------------
     每项：{ to: 目标 DB_VER, run: function(ctx) }
     DB_VER 递增时在此按 to 升序追加一步；已执行到的版本记录在 metadata。 */
  var STEPS = [];

  function getMeta(key) {
    return STJ.db.get('metadata', key).then(function (r) { return r || null; });
  }

  function putMeta(rec) {
    rec.key = rec.key || 'meta';
    return STJ.db.put('metadata', rec);
  }

  /* ---------------- 主入口 ---------------- */
  function run() {
    return STJ.db.open().then(function (idb) {
      if (!idb) return { ok: false, reason: 'no-indexeddb' };
      return getMeta('migration').then(function (done) {
        var doneVer = done && done.schemaVersion ? done.schemaVersion : 0;
        var pending = STEPS.filter(function (s) { return s.to > doneVer; });
        if (!pending.length) {
          return putMeta({ key: 'migration', schemaVersion: S.DB_VER, at: Date.now() })
            .then(function () { return { ok: true }; });
        }
        return pending.reduce(function (p, step) {
          return p.then(function () {
            return step.run({ db: STJ.db }).then(function () {
              return putMeta({ key: 'migration', schemaVersion: step.to, at: Date.now() });
            });
          });
        }, Promise.resolve());
      });
    }).catch(function (e) {
      console.error('[星轨绘卷] 迁移失败，原数据保持不变', e);
      return { ok: false, reason: e.message };
    });
  }

  STJ.migrations = { run: run, getMeta: getMeta, putMeta: putMeta };
})(window);
