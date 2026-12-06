/* ============================================================================
   utils/util.js · 基础工具
   原则：LocalStorage 只存界面偏好（说明书 4.3），业务数据一律走 IndexedDB。
   ============================================================================ */
(function (global) {
  'use strict';

  var STJ = global.STJ = global.STJ || {};

  /* 页面注册表必须最早存在：各模块在装载时就往这里挂函数 */
  STJ.pages = STJ.pages || {};
  STJ.views = STJ.views || {};
  /* 领域辅助对象也必须提前存在：各模块在装载时会持有它的引用 */
  STJ.app = STJ.app || {};

  /* ---------------- 标识 ---------------- */
  var seq = 0;
  function uid(prefix) {
    seq = (seq + 1) % 100000;
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' +
      seq.toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------------- 本地日期（说明书 25.4：日期以本地日期字符串存储） ---------------- */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function toDate(v) {
    if (v instanceof Date) return v;
    if (typeof v === 'number') return new Date(v);
    if (typeof v === 'string') {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
      if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
      var d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    }
    return null;
  }

  function dateStr(d) {
    var x = toDate(d) || new Date();
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }

  function todayStr() { return dateStr(new Date()); }

  function addDays(d, n) {
    var x = toDate(d) || new Date();
    return new Date(x.getFullYear(), x.getMonth(), x.getDate() + n);
  }

  function diffDays(a, b) {
    var x = toDate(a), y = toDate(b);
    if (!x || !y) return 0;
    var ux = Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
    var uy = Date.UTC(y.getFullYear(), y.getMonth(), y.getDate());
    return Math.round((uy - ux) / 86400000);
  }

  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function fmtDate(d, style) {
    var x = toDate(d);
    if (!x) return '';
    var y = x.getFullYear(), m = x.getMonth() + 1, day = x.getDate();
    switch (style) {
      case 'short': return (m) + '月' + day + '日';
      case 'md': return pad2(m) + '-' + pad2(day);
      case 'ymd': return y + '.' + pad2(m) + '.' + pad2(day);
      case 'full': return y + '年' + m + '月' + day + '日';
      case 'week': return '周' + WEEK[x.getDay()].slice(1);
      case 'mdw': return m + '月' + day + '日 ' + WEEK[x.getDay()];
      case 'iso': return dateStr(x);
      default: return dateStr(x);
    }
  }

  function monthLabel(year, month0) { return year + ' 年 ' + (month0 + 1) + ' 月'; }

  /** 日历矩阵：返回 6×7 的日期格（前导空位为 null） */
  function monthMatrix(year, month0) {
    var first = new Date(year, month0, 1);
    var startPad = first.getDay();
    var days = new Date(year, month0 + 1, 0).getDate();
    var cells = [];
    for (var i = 0; i < startPad; i++) cells.push(null);
    for (var d = 1; d <= days; d++) cells.push(new Date(year, month0, d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }

  /** 现在时间戳（ISO 8601，带时区偏移） */
  function nowIso() {
    var d = new Date();
    var off = -d.getTimezoneOffset();
    var sign = off >= 0 ? '+' : '-';
    var oh = pad2(Math.floor(Math.abs(off) / 60));
    var om = pad2(Math.abs(off) % 60);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) +
      sign + oh + ':' + om;
  }

  /** 'HH:MM' → 分钟数 */
  function toMin(t) {
    if (!t) return null;
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t).trim());
    if (!m) return null;
    return (+m[1]) * 60 + (+m[2]);
  }

  /** 分钟数 → 'HH:MM' */
  function fromMin(v) {
    if (v == null || isNaN(v)) return '';
    v = ((Math.round(v) % 1440) + 1440) % 1440;
    return pad2(Math.floor(v / 60)) + ':' + pad2(v % 60);
  }

  /** 时长友好显示 */
  function durText(min) {
    min = Number(min) || 0;
    if (min <= 0) return '';
    if (min < 60) return min + ' 分钟';
    var h = Math.floor(min / 60), m = Math.round(min % 60);
    return h + ' 小时' + (m ? ' ' + m + ' 分' : '');
  }

  /* ---------------- 金额（说明书 25.4 / 14.4） ---------------- */
  /* 最小货币单位整数存储；显示按币种小数位格式化；汇率六位小数 */
  var CURRENCIES = [
    { code: 'CNY', name: '人民币', sym: '¥', exp: 2 },
    { code: 'USD', name: '美元', sym: '$', exp: 2 },
    { code: 'EUR', name: '欧元', sym: '€', exp: 2 },
    { code: 'GBP', name: '英镑', sym: '£', exp: 2 },
    { code: 'JPY', name: '日元', sym: '¥', exp: 0 },
    { code: 'KRW', name: '韩元', sym: '₩', exp: 0 },
    { code: 'SGD', name: '新加坡元', sym: 'S$', exp: 2 },
    { code: 'THB', name: '泰铢', sym: '฿', exp: 2 },
    { code: 'MYR', name: '马来西亚林吉特', sym: 'RM', exp: 2 },
    { code: 'HKD', name: '港币', sym: 'HK$', exp: 2 },
    { code: 'MOP', name: '澳门元', sym: 'MOP$', exp: 2 },
    { code: 'TWD', name: '新台币', sym: 'NT$', exp: 2 },
    { code: 'VND', name: '越南盾', sym: '₫', exp: 0 },
    { code: 'IDR', name: '印尼盾', sym: 'Rp', exp: 0 },
    { code: 'PHP', name: '菲律宾比索', sym: '₱', exp: 2 },
    { code: 'AUD', name: '澳元', sym: 'A$', exp: 2 },
    { code: 'NZD', name: '新西兰元', sym: 'NZ$', exp: 2 },
    { code: 'CAD', name: '加元', sym: 'C$', exp: 2 },
    { code: 'CHF', name: '瑞士法郎', sym: 'CHF', exp: 2 },
    { code: 'AED', name: '阿联酋迪拉姆', sym: 'AED', exp: 2 },
    { code: 'TRY', name: '土耳其里拉', sym: '₺', exp: 2 },
    { code: 'INR', name: '印度卢比', sym: '₹', exp: 2 },
    { code: 'RUB', name: '卢布', sym: '₽', exp: 2 },
    { code: 'BRL', name: '雷亚尔', sym: 'R$', exp: 2 },
    { code: 'MXN', name: '墨西哥比索', sym: 'MX$', exp: 2 },
    { code: 'ZAR', name: '南非兰特', sym: 'R', exp: 2 },
    { code: 'EGP', name: '埃及镑', sym: 'E£', exp: 2 },
    { code: 'KWD', name: '科威特第纳尔', sym: 'KD', exp: 3 },
    { code: 'BHD', name: '巴林第纳尔', sym: 'BD', exp: 3 }
  ];
  var CUR_MAP = {};
  CURRENCIES.forEach(function (c) { CUR_MAP[c.code] = c; });

  /** 下拉用：人民币 ¥ / 日元 ¥（带符号与名称，避免只看到代码） */
  function curOptions() {
    return CURRENCIES.map(function (c) { return { value: c.code, label: c.name + ' ' + c.sym }; });
  }

  function curInfo(code) {
    return CUR_MAP[code] || { code: code || 'CNY', name: code || 'CNY', sym: code || '¥', exp: 2 };
  }

  /** 元 → 最小单位整数 */
  function toMinor(amount, code) {
    var exp = curInfo(code).exp;
    var n = Number(amount);
    if (!isFinite(n)) return 0;
    return Math.round(n * Math.pow(10, exp));
  }

  /** 普通数字格式化：最多 4 位小数，去掉末尾 0，带千分位 */
  function fmtNum(v) {
    var n = Number(v);
    if (!isFinite(n)) return '—';
    var s = n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  /** 最小单位整数 → 元 */
  function toMajor(minor, code) {
    var exp = curInfo(code).exp;
    return (Number(minor) || 0) / Math.pow(10, exp);
  }

  function fmtMinor(minor, code, opt) {
    opt = opt || {};
    var c = curInfo(code);
    var v = toMajor(minor, code);
    var s = v.toFixed(c.exp);
    // 千分位
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    s = parts.join('.');
    if (opt.noSym) return s;
    return c.sym + s;
  }

  function fmtMajor(amount, code, opt) {
    return fmtMinor(toMinor(amount, code), code, opt);
  }

  /* ---------------- 字符串 ---------------- */
  function esc(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /** 属性值转义（用于 data-* 等） */
  function attr(s) {
    return esc(s).replace(/`/g, '&#96;');
  }

  function truncate(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  function nl2br(s) { return esc(s).replace(/\n/g, '<br>'); }

  /** 首字（头像） */
  function initial(name) {
    var s = String(name || '').trim();
    if (!s) return '·';
    // 中文取末字更像称呼，英文取首字母
    if (/[\u4e00-\u9fa5]/.test(s)) return s.slice(-1);
    return s.slice(0, 1).toUpperCase();
  }

  /** 稳定哈希（用于头像配色） */
  function hash(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) { h = ((h << 5) - h + str.charCodeAt(i)) | 0; }
    return Math.abs(h);
  }

  /* ---------------- 数字 ---------------- */
  function num(v, d) {
    var n = Number(v);
    return isFinite(n) ? n : (d || 0);
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function pct(a, b) { return b ? clamp(a / b * 100, 0, 100) : 0; }

  /* ---------------- DOM ---------------- */
  function on(root, evt, sel, fn) {
    root.addEventListener(evt, function (e) {
      var t = e.target.closest(sel);
      if (t && root.contains(t)) fn.call(t, e, t);
    }, false);
  }

  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms || 260);
    };
  }

  function raf(fn) { return (global.requestAnimationFrame || setTimeout)(fn, 16); }

  /* ---------------- 界面偏好（LocalStorage，仅非关键设置） ---------------- */
  var PREF_PREFIX = 'stj_pref_';

  function pref(key, val) {
    try {
      if (val === undefined) {
        var raw = localStorage.getItem(PREF_PREFIX + key);
        if (raw == null) return null;
        try { return JSON.parse(raw); } catch (e) { return raw; }
      }
      localStorage.setItem(PREF_PREFIX + key, JSON.stringify(val));
      return val;
    } catch (e) {
      // LocalStorage 不可用或已满：不得影响业务数据（说明书 4.3）
      return null;
    }
  }

  function prefDel(key) {
    try { localStorage.removeItem(PREF_PREFIX + key); } catch (e) { }
  }

  /**
   * 读偏好并给默认值——只是读，绝不写回。
   * 注意不要用 pref(key, def) 来表达“读默认值”：pref 的第二参是写入，
   * 每次渲染都会把默认值写回去，把用户的选择覆盖掉（曾导致行程视图
   * 切换失灵、日历翻页重置、时区选择丢失、日记草稿被清空）。
   */
  function prefGet(key, def) {
    try {
      var raw = localStorage.getItem(PREF_PREFIX + key);
      if (raw == null) return def;
      try { return JSON.parse(raw); } catch (e) { return raw; }
    } catch (e) {
      return def;
    }
  }

  /* ---------------- 排序 / 分组 ---------------- */
  function groupBy(arr, fn) {
    var map = {};
    (arr || []).forEach(function (x) {
      var k = fn(x);
      (map[k] = map[k] || []).push(x);
    });
    return map;
  }

  function sortBy(arr, fn, desc) {
    return (arr || []).slice().sort(function (a, b) {
      var x = fn(a), y = fn(b);
      if (x === y) return 0;
      var r = x > y ? 1 : -1;
      return desc ? -r : r;
    });
  }

  function sum(arr, fn) {
    return (arr || []).reduce(function (s, x) { return s + (Number(fn ? fn(x) : x) || 0); }, 0);
  }

  function uniq(arr) {
    var seen = {}, out = [];
    (arr || []).forEach(function (x) {
      var k = String(x);
      if (!seen[k]) { seen[k] = 1; out.push(x); }
    });
    return out;
  }

  /* ---------------- 文件 ---------------- */
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1200);
  }

  function stamp() {
    var d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) +
      '-' + pad2(d.getHours()) + pad2(d.getMinutes());
  }

  STJ.util = {
    uid: uid, pad2: pad2,
    toDate: toDate, dateStr: dateStr, todayStr: todayStr, addDays: addDays, diffDays: diffDays,
    fmtDate: fmtDate, monthLabel: monthLabel, monthMatrix: monthMatrix, nowIso: nowIso,
    toMin: toMin, fromMin: fromMin, fmtNum: fmtNum, durText: durText, WEEK: WEEK,
    CURRENCIES: CURRENCIES, curOptions: curOptions, curInfo: curInfo, toMinor: toMinor, toMajor: toMajor,
    fmtMinor: fmtMinor, fmtMajor: fmtMajor,
    esc: esc, attr: attr, truncate: truncate, nl2br: nl2br, initial: initial, hash: hash,
    num: num, clamp: clamp, pct: pct,
    on: on, debounce: debounce, raf: raf,
    pref: pref, prefGet: prefGet, prefDel: prefDel,
    groupBy: groupBy, sortBy: sortBy, sum: sum, uniq: uniq,
    fmtBytes: fmtBytes, download: download, stamp: stamp
  };
})(window);
