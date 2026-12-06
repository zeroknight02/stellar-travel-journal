/* ============================================================================
   utils/icons.js · 内联线性图标
   说明书 2.7：统一宇宙探索与旅行主题的线性图标，线宽 / 圆角 / 视觉重量一致。
   规格：24×24 viewBox，stroke=currentColor，stroke-width 1.8，圆头圆角。
   ============================================================================ */
(function (global) {
  'use strict';

  var P = {
    /* —— 导航 —— */
    home: '<path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-5v6h-4A1.5 1.5 0 0 1 4 19z"/>',
    flag: '<path d="M5 21V4.5"/><path d="M5 5.2c3.2-1.6 6 1.4 9.2 0 1.4-.6 2.4-.7 3.3-.4v8.8c-.9-.3-1.9-.2-3.3.4-3.2 1.4-6-1.6-9.2 0z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 9.5h17M8 3.2v3.6M16 3.2v3.6"/>',
    library: '<path d="M4 5.5c0-1 .8-1.8 1.8-1.8h3.4c1 0 1.8.8 1.8 1.8v14H5.8A1.8 1.8 0 0 1 4 17.7z"/><path d="M11 5.5c0-1 .8-1.8 1.8-1.8h3.4c1 0 1.8.8 1.8 1.8v14h-7"/><path d="M18 5.2l2.3.6c.9.2 1.5 1.2 1.3 2.1l-3.4 12"/>',
    user: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20.2c.7-3.6 3.7-5.6 7.2-5.6s6.5 2 7.2 5.6"/>',
    person: '<circle cx="12" cy="8" r="3.5"/><path d="M5.5 20c.6-3.4 3.4-5.3 6.5-5.3s5.9 1.9 6.5 5.3"/>',

    /* —— 业务 —— */
    pin: '<path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/>',
    map: '<path d="M9 4.4 3.6 6.6v13.2L9 17.6l6 2.2 5.4-2.2V4.4L15 6.6z"/><path d="M9 4.4v13.2M15 6.6v13.2"/>',
    route: '<circle cx="5.5" cy="6" r="2.2"/><circle cx="18.5" cy="18" r="2.2"/><path d="M7.7 6h5.1a3.1 3.1 0 0 1 0 6.2h-1.6a3 3 0 0 0 0 6H16"/>',
    plane: '<path d="M10.2 13.8 4 11.6c-.6-.2-.6-1.1 0-1.3l2-.7c.2-.1.5 0 .6.1l3.4 2.4 4.7-1.6-6.1-4.7c-.3-.3-.3-.7 0-1l.8-.7c.2-.2.6-.2.9 0l8.6 5.4 3-.9c.8-.2 1.5.3 1.5 1s-.5 1.3-1.2 1.5l-2.9 1-1.7 9.2c-.1.5-.6.8-1 .6l-1-.5c-.2-.1-.3-.3-.3-.5l-.5-6.3-4.5 1.6-.7 3.3c-.1.3-.5.5-.8.3l-.8-.4z"/>',
    train: '<rect x="6" y="3.5" width="12" height="13.5" rx="3.2"/><path d="M6 11h12M9 20.5l2-3.5M15 20.5l-2-3.5"/><circle cx="9.2" cy="14" r=".9" fill="currentColor" stroke="none"/><circle cx="14.8" cy="14" r=".9" fill="currentColor" stroke="none"/>',
    car: '<path d="M4 16.5v-3.2c0-.6.2-1.1.5-1.6l1.9-2.9c.3-.5.9-.8 1.5-.8h8.2c.6 0 1.2.3 1.5.8l1.9 2.9c.3.5.5 1 .5 1.6v3.2"/><path d="M4 16.5h16M7 16.5v1.8c0 .4-.3.7-.7.7H5.7c-.4 0-.7-.3-.7-.7v-1.8M17 16.5v1.8c0 .4.3.7.7.7h.6c.4 0 .7-.3.7-.7v-1.8"/><path d="M4.6 12.4h14.8"/><circle cx="7.8" cy="14.4" r=".8" fill="currentColor" stroke="none"/><circle cx="16.2" cy="14.4" r=".8" fill="currentColor" stroke="none"/>',
    bed: '<path d="M3.5 19v-8.2M3.5 15h17v4M20.5 15v-2.2a2.4 2.4 0 0 0-2.4-2.4h-6.3V15"/><circle cx="7.2" cy="12.4" r="1.9"/>',
    ticket: '<path d="M4 8.4V6.6c0-.6.5-1.1 1.1-1.1h13.8c.6 0 1.1.5 1.1 1.1v1.8a3.6 3.6 0 0 0 0 7.2v1.8c0 .6-.5 1.1-1.1 1.1H5.1c-.6 0-1.1-.5-1.1-1.1v-1.8a3.6 3.6 0 0 0 0-7.2z"/><path d="M14 6v2M14 11v2M14 16v2" stroke-dasharray="1 2.4"/>',
    wallet: '<path d="M3.6 8.2c0-1.2 1-2.2 2.2-2.2h11.4c1 0 1.8.8 1.8 1.8v1.1"/><rect x="3.6" y="8.2" width="16.8" height="11.4" rx="2.6"/><path d="M16.4 14.2h2.6"/><circle cx="16.4" cy="14.2" r="1.1" fill="currentColor" stroke="none"/>',
    coin: '<circle cx="12" cy="12" r="7.6"/><path d="M12 8v8M9.8 10.2h3.4a1.8 1.8 0 0 1 0 3.6h-3.4"/>',
    backpack: '<path d="M7 8.4V7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.4"/><rect x="4.6" y="8.4" width="14.8" height="11.6" rx="3"/><path d="M4.6 13.4h14.8"/><path d="M10 4.6v1.2h4V4.6"/>',
    check: '<path d="M4.8 12.6l4.6 4.6L19.4 7"/>',
    tasks: '<path d="M4 7.2l1.9 1.9 3.2-3.4M4 16.4l1.9 1.9 3.2-3.4"/><path d="M12.6 7.6h7.4M12.6 16.8h7.4"/>',
    diary: '<path d="M6 3.8h11a2 2 0 0 1 2 2v14.4H6a2 2 0 0 1-2-2V5.8a2 2 0 0 1 2-2z"/><path d="M8 3.8v16.4M11 8h5M11 11.6h5"/>',
    camera: '<path d="M3.6 9.4c0-1.2 1-2.2 2.2-2.2h1.7l1.4-2h6.2l1.4 2h1.7c1.2 0 2.2 1 2.2 2.2v7.4c0 1.2-1 2.2-2.2 2.2H5.8c-1.2 0-2.2-1-2.2-2.2z"/><circle cx="12" cy="13" r="3.4"/>',
    image: '<rect x="3.6" y="4.6" width="16.8" height="14.8" rx="3"/><circle cx="8.6" cy="9.4" r="1.6"/><path d="M4.2 16.6l4.6-4 4.2 3.6 3-2.6 3.6 3.2"/>',
    video: '<rect x="3.4" y="5.6" width="12.8" height="12.8" rx="2.6"/><path d="M16.2 10.2l4.4-2.4v8.4l-4.4-2.4z"/>',
    play: '<path d="M8.6 5.4l10 6.6-10 6.6z"/>',
    book: '<path d="M4 5.4c0-.9.7-1.6 1.6-1.6H11v15.8H5.6c-.9 0-1.6-.7-1.6-1.6z"/><path d="M13 3.8h5.4c.9 0 1.6.7 1.6 1.6v12.6c0 .9-.7 1.6-1.6 1.6H13z"/>',
    shield: '<path d="M12 3.4l7.4 2.8v6.1c0 4-3 7.1-7.4 8.3-4.4-1.2-7.4-4.3-7.4-8.3V6.2z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/>',
    template: '<rect x="3.6" y="4.2" width="16.8" height="15.6" rx="3"/><path d="M3.6 9.4h16.8M9.4 9.4v10.4"/>',
    chart: '<path d="M4 20V4"/><path d="M4 20h16"/><rect x="7" y="12.4" width="3" height="5.2" rx="1"/><rect x="12.2" y="8.6" width="3" height="9" rx="1"/><rect x="17.4" y="5" width="2.6" height="12.6" rx="1"/>',
    globe: '<circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8"/><path d="M12 3.6c2.4 2.4 3.6 5.3 3.6 8.4S14.4 18 12 20.4C9.6 18 8.4 15.1 8.4 12S9.6 6 12 3.6z"/>',
    archive: '<rect x="3.6" y="4.2" width="16.8" height="4.4" rx="1.8"/><path d="M5.2 8.6v9.6c0 1 .8 1.8 1.8 1.8h10c1 0 1.8-.8 1.8-1.8V8.6"/><path d="M10 12.6h4"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.4"/><path d="M15.6 15.6L20 20"/>',
    trash: '<path d="M4.6 7h14.8M9.4 7V5.4c0-.7.5-1.2 1.2-1.2h2.8c.7 0 1.2.5 1.2 1.2V7"/><path d="M6.4 7l.8 12c0 1 .8 1.7 1.8 1.7h6c1 0 1.8-.7 1.8-1.7l.8-12"/><path d="M10.2 10.6v6.2M13.8 10.6v6.2"/>',
    backup: '<ellipse cx="12" cy="6.2" rx="7.4" ry="2.8"/><path d="M4.6 6.2v5.6c0 1.5 3.3 2.8 7.4 2.8s7.4-1.3 7.4-2.8V6.2"/><path d="M4.6 11.8v5.6c0 1.5 3.3 2.8 7.4 2.8s7.4-1.3 7.4-2.8v-5.6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.2 14.2a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.6V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.6 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.6 1z"/>',
    sparkle: '<path d="M12 3.6l1.9 5 5 1.9-5 1.9-1.9 5-1.9-5-5-1.9 5-1.9z"/><path d="M18.6 15.4l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    star: '<path d="M12 3.8l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
    clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.6V12l3 1.8"/>',
    bell: '<path d="M6.6 10.4a5.4 5.4 0 0 1 10.8 0c0 4 1.4 5.4 1.4 5.4H5.2s1.4-1.4 1.4-5.4z"/><path d="M10.2 19a2 2 0 0 0 3.6 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    chev: '<path d="M9.5 5.5l6.5 6.5-6.5 6.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    edit: '<path d="M15.6 4.6l3.8 3.8L9 18.8l-4.6 1 1-4.6z"/><path d="M13.4 6.8l3.8 3.8"/>',
    more: '<circle cx="5.4" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.6" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
    filter: '<path d="M4 6h16l-6.2 7.2v5.4l-3.6 2v-7.4z"/>',
    drag: '<circle cx="9" cy="7" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="7" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="17" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="17" r="1.3" fill="currentColor" stroke="none"/>',
    copy: '<rect x="8.4" y="8.4" width="11.2" height="11.2" rx="2.4"/><path d="M15.6 8.4V6.2c0-1-.8-1.8-1.8-1.8H6.2c-1 0-1.8.8-1.8 1.8v7.6c0 1 .8 1.8 1.8 1.8h2.2"/>',
    upload: '<path d="M12 16.4V4.8M12 4.8L7.6 9.2M12 4.8l4.4 4.4"/><path d="M4.6 15v3c0 1.2 1 2.2 2.2 2.2h10.4c1.2 0 2.2-1 2.2-2.2v-3"/>',
    download: '<path d="M12 4.6v11.6M12 16.2l-4.4-4.4M12 16.2l4.4-4.4"/><path d="M4.6 15v3c0 1.2 1 2.2 2.2 2.2h10.4c1.2 0 2.2-1 2.2-2.2v-3"/>',
    share: '<circle cx="17.4" cy="6" r="2.6"/><circle cx="6.6" cy="12" r="2.6"/><circle cx="17.4" cy="18" r="2.6"/><path d="M9 10.8l6-3.4M9 13.2l6 3.4"/>',
    alert: '<path d="M12 4.4l8.4 14.6H3.6z"/><path d="M12 9.6v4.2"/><circle cx="12" cy="16.6" r=".9" fill="currentColor" stroke="none"/>',
    info: '<circle cx="12" cy="12" r="8.4"/><path d="M12 11v5.2"/><circle cx="12" cy="8.2" r=".9" fill="currentColor" stroke="none"/>',
    wifi: '<path d="M4.4 9.4a11 11 0 0 1 15.2 0"/><path d="M7.2 12.6a7 7 0 0 1 9.6 0"/><path d="M10 15.8a3.4 3.4 0 0 1 4 0"/><circle cx="12" cy="18.8" r="1" fill="currentColor" stroke="none"/>',
    doc: '<path d="M6.4 3.8h7.2l4.4 4.4v12H6.4z"/><path d="M13.4 3.8v4.6h4.4"/><path d="M9 12.6h6M9 16h4.4"/>',
    scissors: '<circle cx="6.4" cy="6.4" r="2.4"/><circle cx="6.4" cy="17.6" r="2.4"/><path d="M8.4 7.8L19.6 18M8.4 16.2L19.6 6"/>',
    scale: '<path d="M12 4.4v15.2M7 19.6h10"/><path d="M4.2 8.6h15.6"/><path d="M4.2 8.6l-2 5.2h4z"/><path d="M19.8 8.6l-2 5.2h4z"/>',
    lang: '<path d="M4 6.4h9M8.4 4v2.4"/><path d="M11.6 6.4c0 5.2-3.2 9.4-7.6 11.6"/><path d="M4.6 11.4c1.6 3.2 4.4 5.4 7.6 5.8"/><path d="M13.4 20l4-10.4 4 10.4M15 16.4h4.8"/>',
    moon: '<path d="M19.4 14.6A8 8 0 0 1 9.4 4.6a8 8 0 1 0 10 10z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
    tools: '<circle cx="12" cy="12" r="8.4"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
    dots: '<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    swap: '<path d="M4.6 8.4h13.2l-3-3M19.4 15.6H6.2l3 3"/>',
    list: '<path d="M8.4 6.6h11.2M8.4 12h11.2M8.4 17.4h11.2"/><circle cx="4.6" cy="6.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.6" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.6" cy="17.4" r="1.1" fill="currentColor" stroke="none"/>',
    lock: '<rect x="5.4" y="10.4" width="13.2" height="9.4" rx="2.6"/><path d="M8.4 10.4V7.8a3.6 3.6 0 0 1 7.2 0v2.6"/>',
    key: '<circle cx="8.2" cy="15.8" r="3.6"/><path d="M10.8 13.2L20 4M16.4 7.6l2.2 2.2M14 10l2.2 2.2"/>',
    cloud: '<path d="M7.4 18.4h9.4a3.9 3.9 0 0 0 .4-7.8 5.4 5.4 0 0 0-10.4 1.2 3.4 3.4 0 0 0 .6 6.6z"/>',
    fuel: '<path d="M5.4 20V6.4c0-1 .8-1.8 1.8-1.8h4c1 0 1.8.8 1.8 1.8V20"/><path d="M4 20h10.4M5.4 11.4h6.2"/><path d="M13 8.6h2.4a2 2 0 0 1 2 2v6.2a1.7 1.7 0 0 0 3.4 0V10l-2-2.4"/>',
    footprint: '<path d="M7.6 4.6c1.6 0 2.6 1.6 2.6 3.6 0 2.2-1 3.6-2.6 3.6S4.8 10.4 4.8 8.2c0-2 1.2-3.6 2.8-3.6z"/><path d="M4.6 13.8c0-1 .7-1.8 1.7-1.8h2.4c1 0 1.7.8 1.7 1.8v3.4c0 1.6-1.2 2.8-2.9 2.8s-2.9-1.2-2.9-2.8z"/><path d="M16.4 7.4c1.6 0 2.8 1.6 2.8 3.6 0 2.2-1 3.6-2.6 3.6s-2.6-1.4-2.6-3.6c0-2 1-3.6 2.4-3.6z"/><path d="M13.6 16.8c0-1 .7-1.8 1.7-1.8h2.4c1 0 1.7.8 1.7 1.8v2.6c0 1.6-1.2 2.8-2.9 2.8s-2.9-1.2-2.9-2.8z"/>'
  };

  /**
   * 生成图标 SVG。
   * @param {string} name 图标名
   * @param {number} [size] 像素尺寸（默认跟随 CSS）
   * @param {string} [cls] 附加 class
   */
  function icon(name, size, cls) {
    var d = P[name] || P.info;
    var s = size ? ' width="' + size + '" height="' + size + '"' : '';
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24"' + s +
      ' fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      d + '</svg>';
  }

  /** 品牌飞船徽标（用于侧栏与关于页） */
  function brand(size) {
    var s = size || 24;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" aria-hidden="true">' +
      '<circle cx="16.4" cy="7.4" r="3.4" fill="#F4C76A" opacity=".92"/>' +
      '<ellipse cx="16.4" cy="7.4" rx="7.6" ry="3.2" transform="rotate(-24 16.4 7.4)" stroke="#F4C76A" stroke-opacity=".7" stroke-width="1"/>' +
      '<path d="M3.4 15.6l7-2.6 3-4.2 2 5.4-3.6 1.4-1 4.6-1.8-1.4z" fill="#F4F6FF"/>' +
      '<path d="M3.4 15.6l3.4-6" stroke="#8EDBFF" stroke-width="1.4" stroke-linecap="round"/>' +
      '</svg>';
  }

  STJ.icon = icon;
  STJ.brand = brand;
  STJ.ICONS = P;
})(window);
