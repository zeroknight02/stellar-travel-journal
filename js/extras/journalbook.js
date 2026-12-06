/* ============================================================================
   extras/journalbook.js · 行程手账（拟真手账本）
   v62：
   · 默认「大头书」模式：合上是厚书封面，点开左右跨页，可翻页；
   · 每个 DAY 从新的跨页开始，每页 2 条，5 条 = 左2 + 右2 + 下页左1、右空；
   · 可切换「长页模式」，保留原来的长页面与打印 / 存 PDF；
   · 只读取已有行程与日记，不改动业务数据。
   ========================================================================== */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  var SIDE_KEY = 'jb_side_';
  var ORDER_KEY = 'jb_order_';
  var MODE_KEY = 'jb_mode_';
  var PAGE_KEY = 'jb_page_';

  function firstImage(ownerType, ownerId) {
    var a = R.filter('attachments', function (x) {
      return x.ownerType === ownerType && x.ownerId === ownerId && STJ.attach.isImage(x);
    })[0];
    return a ? a.id : '';
  }

  /** 手账素材优先用图片，没有图片时用视频 */
  function firstMedia(ownerType, ownerId) {
    var list = R.filter('attachments', function (x) {
      return x.ownerType === ownerType && x.ownerId === ownerId &&
        (STJ.attach.isImage(x) || /^video\//.test(x.type || ''));
    });
    var img = list.filter(function (x) { return STJ.attach.isImage(x); })[0];
    var a = img || list[0];
    return a ? { id: a.id, video: !STJ.attach.isImage(a) } : null;
  }

  function coverOf(trip) {
    var a = R.filter('attachments', function (x) {
      return x.ownerType === 'journalbook' && x.ownerId === trip.id && x.role === 'cover';
    })[0];
    if (a) return a.id;
    return firstImage('trip', trip.id) || '';
  }

  /** 条目 = 行程 + 日记，按日期与时间排序 */
  function entries(trip) {
    var out = [];
    R.byTrip('itinerary', trip.id).forEach(function (i) {
      if (i.parentId) return;
      var m = firstMedia('itinerary', i.id);
      out.push({
        kind: 'item', id: i.id, date: i.date, time: i.startTime || '99:99',
        title: i.title, place: i.placeName || '', text: i.notes || '',
        photo: m ? m.id : '', video: !!(m && m.video)
      });
    });
    R.byTrip('travel_diary', trip.id).forEach(function (d) {
      if (d.draft || !(d.body || '').trim()) return;
      var m = firstMedia('travel_diary', d.id);
      out.push({
        kind: 'diary', id: d.id, date: d.date, time: '23:30',
        title: d.title || (U.fmtDate(d.date, 'md') + ' 的日记'),
        place: d.placeName || '', text: d.body, photo: m ? m.id : '', video: !!(m && m.video)
      });
    });
    out.sort(function (a, b) {
      return (a.date + a.time) < (b.date + b.time) ? -1 : 1;
    });
    var order = U.prefGet(ORDER_KEY + trip.id, null);
    if (order && order.length) {
      var pos = {};
      order.forEach(function (id, i) { pos[id] = i; });
      out.sort(function (a, b) {
        var pa = pos[a.id] == null ? 9999 : pos[a.id];
        var pb = pos[b.id] == null ? 9999 : pos[b.id];
        return pa - pb;
      });
    }
    return out;
  }

  function noteFor(e) {
    var t = (e.text || '').replace(/\s+/g, ' ').trim();
    return t ? U.truncate(t, 120) : '';
  }

  function modeOf(trip) { return U.prefGet(MODE_KEY + trip.id, 'book') === 'long' ? 'long' : 'book'; }

  function dayLabel(trip, date) {
    var dIdx = U.diffDays(trip.startDate, date) + 1;
    return 'Day' + dIdx + ' ' + U.fmtDate(date, 'mdw');
  }

  /** 把条目按「天」切页：每天从新的跨页开始，每页放 1 或 2 个活动 */
  function perPageOf(trip) {
    return Number(U.prefGet('jb_per_' + trip.id, 2)) === 1 ? 1 : 2;
  }

  function mediaFor(trip, e) {
    if (e.photo) return { id: e.photo, video: e.video };
    /* 没有直接附件时，用同地点上传的图片，保证每条活动都有图 */
    var place = R.all('places').filter(function (p) { return p.name === e.place; })[0];
    if (place) {
      var a = R.filter('attachments', function (x) {
        return x.ownerType === 'places' && x.ownerId === place.id && STJ.attach.isImage(x);
      })[0];
      if (a) return { id: a.id, video: false };
    }
    var cover = coverOf(trip);
    return cover ? { id: cover, video: false } : null;
  }

  function buildSpreads(trip, per) {
    per = per || perPageOf(trip);
    var list = entries(trip);
    var byDate = [];
    var last = null;
    list.forEach(function (e) {
      if (!last || last.date !== e.date) { last = { date: e.date, items: [] }; byDate.push(last); }
      last.items.push(e);
    });
    var spreads = [];
    byDate.forEach(function (day) {
      var pages = [];
      for (var i = 0; i < day.items.length; i += per) {
        var chunk = day.items.slice(i, i + per).map(function (x, k) {
          return Object.assign({}, x, { n: i + k });
        });
        pages.push({
          date: day.date,
          header: i === 0 ? dayLabel(trip, day.date) : '',
          items: chunk
        });
      }
      for (var p = 0; p < pages.length; p += 2) {
        spreads.push([pages[p], pages[p + 1] || null]);
      }
    });
    return spreads;
  }

  function bookEntryHtml(trip, e, pageSide, idx) {
    var m = mediaFor(trip, e);
    /* 左页：第 1 个图在右、第 2 个在左；右页镜像：第 1 个在左、第 2 个在右 */
    var photoRight = pageSide === 'left' ? (idx % 2 === 0) : (idx % 2 !== 0);
    var side = photoRight ? 'ph-right' : 'ph-left';
    return '<div class="bk-entry ' + side + '" data-nb-entry="' + U.attr(e.id) + '">' +
      '<div class="bk-photo">' +
      (m ? (m.video
        ? '<video class="bk-vid" data-nb-vid="' + U.attr(m.id) + '" muted playsinline loop preload="metadata"></video>'
        : '<img data-nb-img="' + U.attr(m.id) + '" alt="">')
        : '<div class="bk-photo-ph">' + STJ.icon(e.kind === 'diary' ? 'diary' : 'image', 22) + '</div>') +
      '</div>' +
      '<div class="bk-text">' +
      '<div class="bk-eh">' +
      '<span class="bk-time">' + (e.time === '99:99' ? '灵活' : U.esc(e.time)) + '</span>' +
      (e.kind === 'diary' ? '<span class="bk-tag">日记</span>' : '') +
      '</div>' +
      '<div class="bk-et">' + U.esc(e.title) + '</div>' +
      (e.place ? '<div class="bk-ep">' + STJ.icon('pin', 10) + U.esc(e.place) + '</div>' : '') +
      (noteFor(e) ? '<div class="bk-en">' + U.esc(U.truncate(noteFor(e), 64)) + '</div>' : '') +
      '</div></div>';
  }

  function pageHtml(trip, p, side) {
    var cls = side === 'right' ? 'bk-right' : 'bk-left';
    if (!p) return '<div class="bk-page bk-page-empty ' + cls + '"></div>';
    return '<div class="bk-page ' + cls + '">' +
      (p.header ? '<div class="bk-dayhead">' + U.esc(p.header) + '</div>' : '') +
      '<div class="bk-entries">' + p.items.map(function (e, i) { return bookEntryHtml(trip, e, side, i); }).join('') + '</div>' +
      '<div class="bk-folio"></div></div>';
  }

  function closedBookHtml(trip, cover) {
    return '<div class="bk-closed-wrap">' +
      '<div class="bk-closed" data-nb-open>' +
      '<div class="bk-back-cover"></div>' +
      '<div class="bk-pages-edge"></div>' +
      '<div class="bk-front">' +
      (cover ? '<img data-nb-img="' + U.attr(cover) + '" alt="">' : '<div class="bk-cover-pattern"></div>') +
      '<div class="bk-front-in">' +
      '<div class="bk-front-eyebrow">TRAVEL NOTEBOOK</div>' +
      '<h2>' + U.esc(trip.title) + '</h2>' +
      '<div class="bk-front-meta">' + U.fmtDate(trip.startDate, 'ymd') + ' – ' + U.fmtDate(trip.endDate, 'md') +
      ' · ' + A.tripDays(trip) + ' 天</div>' +
      '<div class="bk-front-open">点击翻开</div>' +
      '</div></div>' +
      '<div class="bk-spine"></div>' +
      '</div>' +
      '<div class="row mt12" style="gap:8px">' +
      '<button class="btn block" data-nb-pick>' + STJ.icon('image', 15) + '换封面</button>' +
      '<button class="btn block" data-nb-toggle-mode>' + STJ.icon('list', 15) + '长页模式</button>' +
      '</div></div>';
  }

  function bookHtml(trip) {
    var cover = coverOf(trip);
    var per = perPageOf(trip);
    var spreads = buildSpreads(trip, per);
    var opened = U.prefGet('jb_open_' + trip.id, '0') === '1';
    if (!opened) return closedBookHtml(trip, cover);

    var total = spreads.length;
    var idx = Math.max(0, Math.min(total - 1, Number(U.prefGet(PAGE_KEY + trip.id, 0)) || 0));
    var spread = spreads[idx] || [null, null];

    if (!total) {
      return '<div class="page nb-wrap"><div class="bk-empty">' + UI.empty({
        icon: 'edit', title: '这本书还是空的',
        text: '排进行程、写几篇日记，手账会自动长出来。'
      }) + '</div><div class="row mt12">' +
        '<button class="btn block" data-nb-toggle-mode>长页模式</button></div></div>';
    }

    return '<div class="page nb-wrap bk-wrap">' +
      '<div class="bk-toolbar">' +
      '<button class="btn xs" data-nb-close>' + STJ.icon('back', 13) + '合上</button>' +
      '<span class="bk-pageinfo">第 ' + (idx + 1) + ' / ' + total + ' 页</span>' +
      '<button class="btn xs" data-nb-per>' + STJ.icon('book', 13) + '一面 ' + per + ' 个</button>' +
      '<button class="btn xs" data-nb-toggle-mode>' + STJ.icon('list', 13) + '长页</button>' +
      '</div>' +
      '<div class="bk-book">' +
      '<div class="bk-spine-mid"></div>' +
      pageHtml(trip, spread[0], 'left') + pageHtml(trip, spread[1], 'right') +
      '</div>' +
      '<div class="bk-nav">' +
      '<button class="btn block" data-nb-page="-1"' + (idx === 0 ? ' disabled' : '') + '>' +
      STJ.icon('back', 14) + '上一页</button>' +
      '<button class="btn primary block" data-nb-page="1"' + (idx >= total - 1 ? ' disabled' : '') + '>' +
      '下一页' + STJ.icon('chev', 14) + '</button>' +
      '</div>' +
      '<div class="tiny dim center mt8">每个 DAY 从新的跨页开始 · 一面 ' + per + ' 个活动 · 图片左右交叉</div>' +
      '</div>';
  }

  function notebookHtml(trip) {
    var list = entries(trip);
    var cover = coverOf(trip);
    var sides = U.prefGet(SIDE_KEY + trip.id, {}) || {};
    var spend = A.tripSpend(trip.id);
    var base = STJ.currency.base();
    var photos = R.byTrip('media', trip.id).length;
    var dayCount = (STJ.itineraryUI ? STJ.itineraryUI.daysOf(trip).length : A.tripDays(trip));

    var rows = '';
    var lastDate = '';
    list.forEach(function (e, idx) {
      if (e.date !== lastDate) {
        lastDate = e.date;
        var dIdx = U.diffDays(trip.startDate, e.date) + 1;
        rows += '<div class="nb-day"><span>DAY ' + dIdx + '</span><em>' + U.fmtDate(e.date, 'mdw') + '</em></div>';
      }
      var side = sides[e.id] || (idx % 2 === 0 ? 'left' : 'right');
      rows += '<div class="nb-entry ' + (side === 'right' ? 'side-right' : 'side-left') + '" data-nb-entry="' + U.attr(e.id) + '">' +
        '<div class="nb-photo">' +
        (e.photo ? (e.video
          ? '<video class="nb-vid" data-nb-vid="' + U.attr(e.photo) + '" muted playsinline controls preload="metadata"></video>'
          : '<img data-nb-img="' + U.attr(e.photo) + '" alt="">')
          : '<div class="nb-nophoto">' + STJ.icon(e.kind === 'diary' ? 'diary' : 'image', 20) + '</div>') +
        '</div>' +
        '<div class="nb-text">' +
        '<div class="nb-time">' + (e.time === '99:99' ? '灵活' : U.esc(e.time)) +
        (e.kind === 'diary' ? ' · 日记' : '') + '</div>' +
        '<h4>' + U.esc(e.title) + '</h4>' +
        (e.place ? '<div class="nb-place">' + STJ.icon('pin', 11) + U.esc(e.place) + '</div>' : '') +
        (noteFor(e) ? '<p>' + U.esc(noteFor(e)) + '</p>' : '') +
        '<div class="nb-ctl">' +
        '<button data-nb-side="' + U.attr(e.id) + '">' + (side === 'right' ? '图换到左' : '图换到右') + '</button>' +
        '<button data-nb-up="' + U.attr(e.id) + '" aria-label="上移">↑</button>' +
        '<button data-nb-down="' + U.attr(e.id) + '" aria-label="下移">↓</button>' +
        '</div></div></div>';
    });

    return '<div class="page nb-wrap">' +
      '<div class="nb" id="nbBook">' +
      '<div class="nb-cover" data-nb-cover>' +
      (cover ? '<img data-nb-img="' + U.attr(cover) + '" alt="">'
        : '<div class="nb-cover-empty">' + STJ.icon('image', 24) + '<span>选一张封面</span></div>') +
      '<div class="nb-cover-in">' +
      '<div class="nb-eyebrow">TRAVEL NOTEBOOK</div>' +
      '<h2>' + U.esc(trip.title) + '</h2>' +
      '<div class="nb-cmeta">' + U.fmtDate(trip.startDate, 'ymd') + ' – ' + U.fmtDate(trip.endDate, 'ymd') +
      ' · ' + A.tripDays(trip) + ' 天</div>' +
      '</div>' +
      '<button class="nb-pick" data-nb-pick>换封面</button>' +
      '</div>' +

      '<div class="nb-strip">' +
      '<span><b>' + dayCount + '</b>天</span>' +
      '<span><b>' + list.length + '</b>条记录</span>' +
      '<span><b>' + photos + '</b>张照片</span>' +
      '<span><b>' + U.fmtMinor(spend, base, { noSym: true }) + '</b>' + base + '</span>' +
      '</div>' +

      '<div class="nb-pages">' +
      (list.length ? rows : UI.empty({
        icon: 'edit', title: '这一页还是空的',
        text: '排进行程、写几篇日记，手账会自动长出来。'
      })) +
      '</div>' +

      '<div class="nb-foot">只读取已有的行程与日记生成，不改动任何记录 · 位置调整记在本机</div>' +
      '</div>' +
      '<div class="row mt12" style="gap:8px">' +
      '<button class="btn block" data-nb-toggle-mode>' + STJ.icon('book', 15) + '书本模式</button>' +
      '<button class="btn block" data-nb-print>' + STJ.icon('download', 16) + '打印 / 存 PDF</button>' +
      '<button class="btn primary block" data-nb-mark>' + STJ.icon('star', 16) + '收藏这一本</button>' +
      '</div>' +
      '<div style="height:40px"></div></div>';
  }

  function pageHtmlFor(trip) {
    return modeOf(trip) === 'long' ? notebookHtml(trip) : bookHtml(trip);
  }

  function paint(root) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-nb-img]'), function (img) {
      R.attachmentUrl(img.getAttribute('data-nb-img')).then(function (u) { if (u) img.src = u; });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-nb-vid]'), function (vid) {
      R.attachmentUrl(vid.getAttribute('data-nb-vid')).then(function (u) { if (u) vid.src = u; });
    });
  }

  function pickImage(cb) {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      document.body.removeChild(inp);
      if (f) cb(f);
    });
    inp.click();
  }

  function bind(root, trip) {
    paint(root);
    root.addEventListener('click', function (e) {
      if (e.target.closest('[data-nb-open]')) {
        U.pref('jb_open_' + trip.id, '1');
        U.pref(PAGE_KEY + trip.id, 0);
        STJ.router.render();
        return;
      }
      if (e.target.closest('[data-nb-close]')) {
        U.pref('jb_open_' + trip.id, '0');
        STJ.router.render();
        return;
      }
      if (e.target.closest('[data-nb-toggle-mode]')) {
        U.pref(MODE_KEY + trip.id, modeOf(trip) === 'long' ? 'book' : 'long');
        STJ.router.render();
        return;
      }
      if (e.target.closest('[data-nb-per]')) {
        U.pref('jb_per_' + trip.id, perPageOf(trip) === 1 ? '2' : '1');
        U.pref(PAGE_KEY + trip.id, 0);
        STJ.router.render();
        return;
      }
      var pageBtn = e.target.closest('[data-nb-page]');
      if (pageBtn) {
        var total = buildSpreads(trip).length;
        var idx = Math.max(0, Math.min(total - 1, Number(U.prefGet(PAGE_KEY + trip.id, 0)) || 0));
        var next = Math.max(0, Math.min(total - 1, idx + Number(pageBtn.getAttribute('data-nb-page'))));
        U.pref(PAGE_KEY + trip.id, next);
        STJ.router.render();
        return;
      }

      if (e.target.closest('[data-nb-pick]')) {
        pickImage(function (f) {
          var old = R.filter('attachments', function (x) {
            return x.ownerType === 'journalbook' && x.ownerId === trip.id && x.role === 'cover';
          })[0];
          var p = old ? STJ.attach.remove(old.id) : Promise.resolve();
          p.then(function () { return STJ.attach.saveOne('journalbook', trip.id, f, 'cover'); })
            .then(function () { UI.toast('封面已更新'); STJ.router.render(); });
        });
        return;
      }

      var side = e.target.closest('[data-nb-side]');
      if (side) {
        var sid = side.getAttribute('data-nb-side');
        var map = U.prefGet(SIDE_KEY + trip.id, {}) || {};
        var list = entries(trip);
        var idx2 = 0;
        list.forEach(function (x, i) { if (x.id === sid) idx2 = i; });
        map[sid] = (map[sid] || (idx2 % 2 === 0 ? 'left' : 'right')) === 'left' ? 'right' : 'left';
        U.pref(SIDE_KEY + trip.id, map);
        STJ.router.render();
        return;
      }

      var up = e.target.closest('[data-nb-up]');
      var down = e.target.closest('[data-nb-down]');
      if (up || down) {
        var id = (up || down).getAttribute(up ? 'data-nb-up' : 'data-nb-down');
        var arr = entries(trip).map(function (x) { return x.id; });
        var at = arr.indexOf(id);
        var to = up ? at - 1 : at + 1;
        if (at < 0 || to < 0 || to >= arr.length) return;
        arr.splice(to, 0, arr.splice(at, 1)[0]);
        U.pref(ORDER_KEY + trip.id, arr);
        STJ.router.render();
        return;
      }

      if (e.target.closest('[data-nb-print]')) { printBook(trip); return; }

      if (e.target.closest('[data-nb-mark]')) {
        var marked = R.find('favorites', function (f) {
          return f.type === 'journalbook' && f.targetId === trip.id;
        });
        if (marked) {
          R.remove('favorites', marked.id, { undoLabel: '取消收藏手账' }).then(function () {
            UI.toast('已取消收藏'); STJ.router.render();
          });
        } else {
          R.save('favorites', {
            id: U.uid('jb'), type: 'journalbook', targetId: trip.id,
            name: trip.title + ' 手账', note: '', createdAt: Date.now()
          }, { undoLabel: '收藏手账' }).then(function () {
            UI.toast('已收藏'); STJ.router.render();
          });
        }
        return;
      }

      var entry = e.target.closest('[data-nb-entry]');
      if (entry) {
        var eid = entry.getAttribute('data-nb-entry');
        var rec = R.get('itinerary', eid);
        if (rec) { STJ.itineraryUI.edit(rec); return; }
        var d = R.get('travel_diary', eid);
        if (d) STJ.router.go('diary/' + d.id);
      }
    });
  }

  function printBook(trip) {
    var css = '<style>' +
      'body{font-family:-apple-system,"PingFang SC",sans-serif;background:#F6F1E4;color:#2B2416;' +
      'max-width:680px;margin:0 auto;padding:26px 20px}' +
      '.nb-cover{position:relative;height:220px;border-radius:12px;overflow:hidden;background:#1B2450;margin-bottom:14px}' +
      '.nb-cover img{width:100%;height:100%;object-fit:cover}' +
      '.nb-cover-in{position:absolute;left:16px;bottom:14px;color:#fff}' +
      '.nb-cover-in h2{margin:4px 0;font-size:24px}' +
      '.nb-eyebrow{font-size:9px;letter-spacing:3px;opacity:.7}' +
      '.nb-strip{display:flex;gap:18px;font-size:12px;margin-bottom:14px;color:#5B4B2E}' +
      '.nb-strip b{font-size:16px;margin-right:3px}' +
      '.nb-day{display:flex;gap:10px;align-items:baseline;margin:16px 0 8px;border-bottom:1px solid #D8CDB4;padding-bottom:4px}' +
      '.nb-day span{font-size:10px;letter-spacing:2px;color:#8A5A12}' +
      '.nb-day em{font-style:normal;font-size:12px;color:#5B4B2E}' +
      '.nb-entry{display:flex;gap:12px;margin-bottom:14px;align-items:flex-start}' +
      '.nb-entry.side-right{flex-direction:row-reverse}' +
      '.nb-photo{width:38%;aspect-ratio:4/3;background:#E2D8C2;border-radius:8px;overflow:hidden;flex:none}' +
      '.nb-photo img{width:100%;height:100%;object-fit:cover}' +
      '.nb-nophoto{width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#B9AA8A}' +
      '.nb-text{flex:1;min-width:0}' +
      '.nb-time{font-size:10px;color:#8A5A12;letter-spacing:.6px}' +
      '.nb-text h4{margin:2px 0 3px;font-size:15px}' +
      '.nb-place{font-size:10.5px;color:#6B5A38}' +
      '.nb-text p{margin:5px 0 0;font-size:11.5px;line-height:1.7;color:#4A3E28}' +
      '.nb-ctl,.nb-pick{display:none}' +
      '.nb-foot{margin-top:18px;font-size:10px;color:#8A7A58;text-align:center}' +
      '</style>';
    var w = window.open('', '_blank');
    if (!w) { UI.toast('浏览器阻止了新窗口', 'warn'); return; }
    w.document.write('<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>' +
      U.esc(trip.title) + ' 手账</title>' + css + '</head><body>' + notebookHtml(trip) + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.print(); } catch (e) { } }, 500);
  }

  /* 旅行内的「行程手账」分区 */
  STJ.tripSection('journalbook', function (trip) {
    return {
      title: '行程手账',
      subtitle: trip.title + ' · ' + A.tripDays(trip) + ' 天',
      back: true,
      html: pageHtmlFor(trip),
      mount: function (root) { bind(root, trip); }
    };
  });

  /* 独立路由（兼容旧入口） */
  STJ.pages.journalbook = function (ctx) {
    var trip = ctx.params.tripId ? R.get('trips', ctx.params.tripId) : A.currentTrip();
    if (!trip) {
      return {
        title: '行程手账', back: true,
        html: '<div class="page">' + UI.empty({
          icon: 'edit', title: '还没有旅行',
          text: '手账是一次旅行一本，先在旅行里打开。'
        }) + '</div>'
      };
    }
    return {
      title: '行程手账', back: true,
      html: pageHtmlFor(trip),
      mount: function (root) { bind(root, trip); }
    };
  };
})(window);
