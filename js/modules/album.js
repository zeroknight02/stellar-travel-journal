/* ============================================================================
   modules/album.js · 年度相册（拟真手账相册）
   v60：一个旅行一张卡片，翻开是左右两页，每页 1/2 张卡片（一屏 2/4 张）。
        封面由用户自己选；卡片照片默认取该次旅行的照片，可自行替换。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  function attachment(ownerType, ownerId, role) {
    return R.filter('attachments', function (a) {
      return a.ownerType === ownerType && a.ownerId === ownerId && a.role === role;
    })[0] || null;
  }

  /** 卡片照片：优先用户指定 → 该旅行的照片 → 旅行封面 → 无 */
  function cardPhoto(trip) {
    var own = attachment('album_card', trip.id, 'photo');
    if (own) return own.id;
    var media = R.filter('media', function (m) { return m.tripId === trip.id && m.kind !== '视频'; });
    var pool = [];
    media.forEach(function (m) {
      var att = m.thumbId || m.attachmentId;
      if (att) pool.push(att);
    });
    var spots = R.byTrip('itinerary', trip.id).filter(function (i) { return i.type === '景点'; });
    if (pool.length) {
      var h = U.hash(trip.id + '|' + (spots[0] ? spots[0].id : ''));
      return pool[h % pool.length];
    }
    var cover = attachment('trip', trip.id, 'cover');
    if (cover) return cover.id;
    /* 再退一步：本次旅行行程里上传的图片，保证卡片有照片 */
    var ids = {};
    R.byTrip('itinerary', trip.id).forEach(function (i) { ids[i.id] = 1; });
    var any = R.filter('attachments', function (a) {
      return STJ.attach.isImage(a) && a.ownerType === 'itinerary' && ids[a.ownerId];
    })[0];
    return any ? any.id : '';
  }

  function highlightOf(trip) {
    var sum = R.find('favorites', function (f) { return f.type === 'summary' && f.targetId === trip.id; });
    if (sum && sum.data) {
      return sum.data.bestExperience || sum.data.favoritePlace || sum.data.overall || '';
    }
    return trip.intro || '';
  }

  function cardHtml(trip, idx) {
    var photo = cardPhoto(trip);
    var days = A.tripDays(trip);
    var dest = A.destText(trip);
    var spend = A.tripSpend(trip.id);
    var base = STJ.currency.base();
    var hi = highlightOf(trip);
    return '<article class="alb-card" data-alb-trip="' + U.attr(trip.id) + '">' +
      '<div class="alb-photo">' +
      (photo ? '<img data-alb-img="' + U.attr(photo) + '" alt="">'
        : '<div class="alb-noimg">' + STJ.icon('image', 22) + '<span>还没有照片</span></div>') +
      '<button class="alb-pick" data-alb-pick="' + U.attr(trip.id) + '">换照片</button>' +
      '<span class="alb-no">' + (idx + 1) + '</span>' +
      '</div>' +
      '<div class="alb-body">' +
      '<div class="alb-date">' + U.fmtDate(trip.startDate, 'ymd') + (trip.endDate !== trip.startDate ? ' – ' + U.fmtDate(trip.endDate, 'md') : '') + '</div>' +
      '<h3>' + U.esc(trip.title) + '</h3>' +
      '<div class="alb-meta">' + days + ' 天' + (dest ? ' · ' + U.esc(U.truncate(dest, 18)) : '') + '</div>' +
      (spend ? '<div class="alb-spend">' + U.fmtMinor(spend, base) + '</div>' : '') +
      (hi ? '<p class="alb-note">' + U.esc(U.truncate(hi, 46)) + '</p>' : '') +
      '</div></article>';
  }

  function cardDetailHtml(trip) {
    var photo = cardPhoto(trip);
    var days = A.tripDays(trip);
    var dest = A.destText(trip);
    var spend = A.tripSpend(trip.id);
    var base = STJ.currency.base();
    var hi = highlightOf(trip);
    return '<div class="alb-card alb-card-detail">' +
      '<div class="alb-photo">' +
      (photo ? '<img data-alb-img="' + U.attr(photo) + '" alt="">'
        : '<div class="alb-noimg">' + STJ.icon('image', 30) + '<span>还没有照片</span></div>') +
      '</div><div class="alb-body">' +
      '<div class="alb-date">' + U.fmtDate(trip.startDate, 'ymd') +
      (trip.endDate !== trip.startDate ? ' – ' + U.fmtDate(trip.endDate, 'md') : '') + '</div>' +
      '<h3>' + U.esc(trip.title) + '</h3>' +
      '<div class="alb-meta">' + days + ' 天' + (dest ? ' · ' + U.esc(dest) : '') + '</div>' +
      (spend ? '<div class="alb-spend">' + U.fmtMinor(spend, base) + '</div>' : '') +
      (hi ? '<p class="alb-note">' + U.esc(hi) + '</p>' : '') +
      '</div></div>';
  }

  function tcSerial(trip, idx) {
    return 'NO.' + String(idx + 1).padStart(2, '0') + ' / ' + (trip.startDate || '').slice(0, 4);
  }

  function tcCardHtml(trip, idx) {
    var photo = cardPhoto(trip);
    var days = A.tripDays(trip);
    var dest = A.destText(trip);
    var spend = A.tripSpend(trip.id);
    var base = STJ.currency.base();
    var hi = highlightOf(trip);
    return '<div class="tc-card">' +
      '<div class="tc-edge"></div>' +
      '<div class="tc-top"><span>STELLAR TRAVEL JOURNAL</span><em>' + U.esc(tcSerial(trip, idx)) + '</em></div>' +
      '<div class="tc-photo">' +
      (photo ? '<img data-tc-img="' + U.attr(photo) + '" alt="">'
        : '<div class="tc-noimg">' + STJ.icon('image', 26) + '<span>还没有照片</span></div>') +
      '<button class="tc-pick" data-tc-pick="' + U.attr(trip.id) + '">换照片</button>' +
      '</div>' +
      '<div class="tc-body">' +
      '<div class="tc-date">' + U.fmtDate(trip.startDate, 'ymd') +
      (trip.endDate !== trip.startDate ? ' – ' + U.fmtDate(trip.endDate, 'md') : '') + ' · ' + days + ' DAYS</div>' +
      '<h2>' + U.esc(trip.title) + '</h2>' +
      (dest ? '<div class="tc-dest">' + STJ.icon('pin', 11) + U.esc(U.truncate(dest, 22)) + '</div>' : '') +
      '<div class="tc-stats">' +
      '<div><b>' + days + '</b><span>天</span></div>' +
      '<div><b>' + (spend ? U.fmtMinor(spend, base, { noSym: true }) : '—') + '</b><span>' + base + '</span></div>' +
      '</div>' +
      (hi ? '<p class="tc-note">' + U.esc(U.truncate(hi, 72)) + '</p>' : '') +
      '</div>' +
      '<div class="tc-foot"><span>STJ · TRAVEL CARD</span><span>' + U.esc(trip.title.slice(0, 8)) + '</span></div>' +
      '</div>';
  }

  function openCard(trip, idx) {
    var old = document.querySelector('.tc-overlay');
    if (old) old.parentNode.removeChild(old);
    var box = document.createElement('div');
    box.className = 'tc-overlay';
    box.innerHTML = '<div class="tc-wrap">' + tcCardHtml(trip, idx) +
      '<div class="tc-acts">' +
      '<button class="btn sm" data-tc-print>' + STJ.icon('download', 14) + '打印 / 存 PDF</button>' +
      '<button class="btn sm primary" data-tc-close>关闭</button>' +
      '</div></div>';
    document.body.appendChild(box);
    var img = box.querySelector('[data-tc-img]');
    if (img) R.attachmentUrl(img.getAttribute('data-tc-img')).then(function (u) { if (u) img.src = u; });
    box.addEventListener('click', function (e) {
      if (e.target.closest('[data-tc-close]') || e.target === box) { box.parentNode.removeChild(box); return; }
      if (e.target.closest('[data-tc-print]')) { window.print(); return; }
      var pick = e.target.closest('[data-tc-pick]');
      if (pick) {
        pickFile(function (file) {
          var oldAtt = attachment('album_card', trip.id, 'photo');
          var p = oldAtt ? STJ.attach.remove(oldAtt.id) : Promise.resolve();
          p.then(function () { return STJ.attach.saveOne('album_card', trip.id, file, 'photo'); })
            .then(function () { UI.toast('卡片照片已替换'); openCard(trip, idx); STJ.router.render(); });
        });
      }
    });
  }

  STJ.pages.album = function (ctx) {
    var s = STJ.statisticsUI ? STJ.statisticsUI.compute() : null;
    var years = s ? Object.keys(s.byYear).sort().reverse() : [];
    var year = ctx.params.year || '';
    var trips = R.all('trips').filter(function (t) {
      return t.status !== '已取消' && (!year || (t.startDate || '').indexOf(year) === 0);
    }).sort(function (a, b) { return (a.startDate || '') < (b.startDate || '') ? 1 : -1; });

    if (!trips.length) {
      return {
        title: '年度相册', back: true,
        html: '<div class="page">' + UI.empty({
          icon: 'camera', title: '相册还是空的',
          text: '有旅行记录之后，这些旅行会自动排进相册。'
        }) + '</div>'
      };
    }

    var bookId = year || 'all';
    var perPage = Number(U.prefGet('alb_per_' + bookId, 2)) === 1 ? 1 : 2;
    var cover = attachment('album', bookId, 'cover');
    var pages = [];
    for (var i = 0; i < trips.length; i += perPage * 2) pages.push(trips.slice(i, i + perPage * 2));
    var pageNo = 0;

    function spreadHtml() {
      var rows = pages[pageNo] || [];
      var left = rows.slice(0, perPage), right = rows.slice(perPage);
      function page(list, side) {
        return '<div class="alb-page ' + side + '">' +
          (list.length ? list.map(function (t, k) { return cardHtml(t, pageNo * perPage * 2 + (side === 'left' ? k : perPage + k)); }).join('')
            : '<div class="alb-blank">' + STJ.icon('sparkle', 20) + '<span>这一页留白</span></div>') +
          '</div>';
      }
      return '<div class="alb-spread">' + page(left, 'left') + '<div class="alb-spine"></div>' + page(right, 'right') + '</div>' +
        '<div class="alb-pager">' +
        '<button class="btn sm ghost" data-alb-prev' + (pageNo === 0 ? ' disabled' : '') + '>' + STJ.icon('back', 14) + '上一页</button>' +
        '<span class="tiny dim">' + (pageNo + 1) + ' / ' + pages.length + '</span>' +
        '<button class="btn sm ghost" data-alb-next' + (pageNo >= pages.length - 1 ? ' disabled' : '') + '>下一页' + STJ.icon('chev', 14) + '</button>' +
        '</div>';
    }

    var html = '<div class="page">' +
      '<div class="page-head"><h1>' + (year ? year + ' 年相册' : '旅行相册') + '</h1>' +
      '<p>' + trips.length + ' 次旅行 · 一个旅行一张卡片</p></div>' +
      '<div class="row mb10" style="gap:6px"><button class="btn xs" data-alb-per>' +
      (perPage === 1 ? '一面 1 张 · 一页 2 张' : '一面 2 张 · 一页 4 张') + '</button></div>' +

      '<div class="alb-cover" data-alb-cover>' +
      (cover ? '<img data-alb-img="' + U.attr(cover.id) + '" alt="">'
        : '<div class="alb-cover-empty">' + STJ.icon('image', 26) + '<span>点击选择相册封面</span></div>') +
      '<div class="alb-cover-in"><div class="alb-eyebrow">STELLAR TRAVEL JOURNAL</div>' +
      '<h2>' + (year ? year + ' 年' : '这些年的旅行') + '</h2>' +
      '<div class="alb-sub">' + trips.length + ' 次旅行 · ' +
      (s ? Object.keys(s.byYear).length : 0) + ' 个年度</div></div>' +
      '<button class="alb-pick" data-alb-pick-cover>' + (cover ? '更换封面' : '选择封面') + '</button>' +
      '</div>' +

      (years.length ? '<div class="row wrap mt10" style="gap:6px">' +
        '<button class="btn xs' + (year ? '' : ' primary') + '" data-alb-year="">全部</button>' +
        years.map(function (y) {
          return '<button class="btn xs' + (y === year ? ' primary' : '') + '" data-alb-year="' + y + '">' + y + '</button>';
        }).join('') + '</div>' : '') +

      '<div class="mt12" data-alb-book>' + spreadHtml() + '</div>' +
      '<div class="tiny dim mt8">点卡片只查看这张卡片，不会跳转旅行；「换照片」只影响相册里的这一张，不改动旅行的照片。</div>' +
      '<div style="height:60px"></div></div>';

    return {
      title: year ? year + ' 年相册' : '旅行相册', back: true, html: html,
      mount: function (root) {
        function paint() {
          Array.prototype.forEach.call(root.querySelectorAll('[data-alb-img]'), function (img) {
            R.attachmentUrl(img.getAttribute('data-alb-img')).then(function (u) { if (u) img.src = u; });
          });
        }
        paint();

        function refreshBook() {
          var book = root.querySelector('[data-alb-book]');
          if (book) book.innerHTML = spreadHtml();
          paint();
        }

        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-alb-per]')) {
            U.pref('alb_per_' + bookId, perPage === 1 ? '2' : '1');
            STJ.router.render();
            return;
          }
          if (e.target.closest('[data-alb-prev]')) { if (pageNo > 0) { pageNo--; refreshBook(); } return; }
          if (e.target.closest('[data-alb-next]')) { if (pageNo < pages.length - 1) { pageNo++; refreshBook(); } return; }
          var y = e.target.closest('[data-alb-year]');
          if (y) { STJ.router.go('album/' + (y.getAttribute('data-alb-year') || '')); return; }

          if (e.target.closest('[data-alb-pick-cover]') || (e.target.closest('[data-alb-cover]') && !e.target.closest('[data-alb-pick]'))) {
            pickFile(function (file) {
              STJ.attach.saveOne('album', bookId, file, 'cover').then(function () {
                UI.toast('封面已更新'); STJ.router.render();
              });
            });
            return;
          }

          var pick = e.target.closest('[data-alb-pick]');
          if (pick) {
            e.stopPropagation();
            var tid = pick.getAttribute('data-alb-pick');
            pickFile(function (file) {
              var old = attachment('album_card', tid, 'photo');
              var done = old ? STJ.attach.remove(old.id) : Promise.resolve();
              done.then(function () { return STJ.attach.saveOne('album_card', tid, file, 'photo'); })
                .then(function () { UI.toast('卡片照片已替换'); STJ.router.render(); });
            });
            return;
          }

          var card = e.target.closest('[data-alb-trip]');
          if (card) {
            var trip = R.get('trips', card.getAttribute('data-alb-trip'));
            if (!trip) return;
            var idx = trips.indexOf(trip);
            openCard(trip, idx < 0 ? 0 : idx);
          }
        });
      }
    };
  };

  function pickFile(cb) {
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

  /* 统计页的「翻开」入口指向这里 */
  STJ.albumUI = { open: function (year) { STJ.router.go('album/' + (year || '')); } };
})(window);
