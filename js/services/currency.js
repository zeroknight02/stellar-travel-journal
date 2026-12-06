/* ============================================================================
   services/currency.js · 多币种与汇率
   说明书 14.4 / 25.4 铁律：
     1) 每笔费用永久保留原始金额与原始币种，折算金额只是派生值；
     2) 每笔折算保存所用汇率与汇率日期，汇率变化不得覆盖历史记录；
     3) 汇率由用户手动维护，联网汇率仅为可选辅助且默认关闭。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util;

  var KEY = 'fx_rates';
  /* 出厂参考汇率（相对 CNY），仅作为用户未维护时的初始占位，界面上必须标注「参考值」 */
  var SEED = {
    CNY: 1, USD: 7.12, EUR: 7.78, GBP: 9.06, JPY: 0.0475, KRW: 0.0052,
    SGD: 5.31, THB: 0.202, MYR: 1.55, HKD: 0.915, MOP: 0.888, TWD: 0.223,
    VND: 0.00028, IDR: 0.00045, PHP: 0.124, AUD: 4.68, NZD: 4.28, CAD: 5.22,
    CHF: 8.05, AED: 1.94, TRY: 0.21, INR: 0.085, RUB: 0.078, BRL: 1.28,
    MXN: 0.39, ZAR: 0.39, EGP: 0.15, KWD: 23.2, BHD: 18.9
  };

  function rates() {
    var saved = STJ.repo.setting(KEY, null);
    if (!saved || typeof saved !== 'object') return Object.assign({}, SEED);
    return Object.assign({}, SEED, saved);
  }

  function saveRates(obj) {
    return STJ.repo.setSetting(KEY, obj);
  }

  function setRate(code, value) {
    var r = rates();
    var n = Number(value);
    if (!isFinite(n) || n <= 0) return Promise.resolve(false);
    r[code] = Math.round(n * 1e6) / 1e6; // 汇率保留六位小数
    return saveRates(r).then(function () { return true; });
  }

  /** 基准币种（统计口径） */
  function base() { return STJ.repo.setting('base_currency', 'CNY') || 'CNY'; }
  function setBase(code) { return STJ.repo.setSetting('base_currency', code); }

  /** 1 单位 from = ? 单位 to（相对 CNY 表；六位小数） */
  function rate(from, to) {
    if (!from || !to || from === to) return 1;
    var r = rates();
    var f = from === 'CNY' ? 1 : (r[from] || 1);
    var t = to === 'CNY' ? 1 : (r[to] || 1);
    return Math.round((f / t) * 1e6) / 1e6;
  }

  /** 最小单位换算，四舍五入到目标币种最小单位 */
  function convert(amountMinor, from, to) {
    if (!from || !to || from === to) return Math.round(Number(amountMinor) || 0);
    var major = U.toMajor(amountMinor, from);
    var out = major * rate(from, to);
    return U.toMinor(out, to);
  }

  /** 记录一笔费用时生成汇率快照（写入记录后不再变动） */
  function snapshot(from, to, date) {
    return {
      rate: rate(from, to),
      rateDate: date || U.todayStr(),
      baseCurrency: to
    };
  }

  /** 用记录内保存的汇率重算（而不是用当前汇率） */
  function withRecordRate(rec, to) {
    var from = rec.currency || to;
    if (from === to) return Math.round(Number(rec.amountMinor) || 0);
    var r = Number(rec.rate);
    if (!r || !isFinite(r) || r <= 0) r = rate(from, to);
    var major = U.toMajor(rec.amountMinor, from);
    return U.toMinor(major * r, to);
  }

  /** 联网更新（默认关闭；仅在用户明确点击时调用） */
  function fetchOnline() {
    if (!navigator.onLine) return Promise.reject(new Error('当前无网络连接'));
    return fetch('https://open.er-api.com/v6/latest/CNY', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('汇率服务返回 ' + r.status);
        return r.json();
      })
      .then(function (j) {
        if (!j || !j.rates) throw new Error('汇率数据格式异常');
        var next = rates();
        Object.keys(j.rates).forEach(function (code) {
          if (next[code] != null && j.rates[code] > 0) {
            next[code] = Math.round((1 / j.rates[code]) * 1e6) / 1e6;
          }
        });
        return saveRates(next).then(function () {
          return STJ.repo.setMeta('fx_updated_at', { at: Date.now() }).then(function () { return true; });
        });
      });
  }

  function updatedAt() {
    var m = STJ.repo.get('metadata', 'fx_updated_at');
    return m ? m.at : 0;
  }

  STJ.currency = {
    rates: rates, setRate: setRate, rate: rate, convert: convert,
    base: base, setBase: setBase, snapshot: snapshot, withRecordRate: withRecordRate,
    fetchOnline: fetchOnline, updatedAt: updatedAt, SEED: SEED
  };
})(window);
