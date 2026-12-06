/* ============================================================================
   modules/media.js · 照片与影像
   说明书 17.2：必须保存实际文件内容（存入 IndexedDB 附件仓库），不得只存临时路径；
                提供压缩选项，在用户确认后生成压缩副本用于列表展示，原图保留。
   说明书 17.3：大文件必须设置体积提示与上限，展示剩余空间，
                允许「仅记录元数据与外部位置」而不入库。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  var MAX_IMAGE_MB = 12;
  var MAX_AV_MB = 60;
  var THUMB_MAX = 720;

  /* ---------------- 图片压缩 ---------------- */
  function compress(file, maxEdge, quality) {
    return new Promise(function (resolve) {
      if (!/^image\//.test(file.type)) { resolve(null); return; }
      if (file.type === 'image/gif') { resolve(null); return; }
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var scale = Math.min(1, maxEdge / Math.max(w, h));
        if (scale >= 1 && file.size < 400 * 1024) { URL.revokeObjectURL(url); resolve(null); return; }
        var cw = Math.round(w * scale), ch = Math.round(h * scale);
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        var ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, cw, ch);
        cv.toBlob(function (blob) {
          URL.revokeObjectURL(url);
          resolve(blob ? { blob: blob, width: cw, height: ch } : null);
        }, 'image/jpeg', quality || 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }

  function imageSize(file) {
    return new Promise(function (resolve) {
      if (!/^image\//.test(file.type)) { resolve({ w: 0, h: 0 }); return; }
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () { resolve({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(url); };
      img.onerror = function () { resolve({ w: 0, h: 0 }); URL.revokeObjectURL(url); };
      img.src = url;
    });
  }

  /* ---------------- 上传 ---------------- */
  function pickAndUpload(trip) {
    var est = null;
    STJ.db.estimate().then(function (e) { est = e; });

    var html = '<div class="drop-zone" id="mz">' + STJ.icon('image', 28) +
      '<div class="mt8 small">点击选择照片或视频</div>' +
      '<div class="tiny dim mt4">支持多选。照片存在浏览器本地数据库里，不会上传到任何服务器。</div></div>' +
      '<input type="file" id="mfile" accept="image/*,video/*,audio/*" multiple style="display:none">' +
      '<div class="field mt12"><label class="field-label">压缩后保存副本用于列表</label>' +
      '<div class="row" style="gap:10px"><button class="switch on" id="mCompress" aria-pressed="true"></button>' +
      '<span class="small muted" id="mCompressTip">开启：原图保留，另存一份压缩副本用于快速浏览</span></div></div>' +
      '<div class="field"><label class="field-label">关联日期</label>' +
      '<input class="input" type="date" id="mDate" value="' + U.todayStr() + '"></div>' +
      '<div class="field"><label class="field-label">关联地点（可选）</label>' +
      '<select class="select" id="mPlace"><option value="">不关联</option>' +
      R.all('places').map(function (p) {
        return '<option value="' + U.attr(p.id) + '">' + U.esc(p.name) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label class="field-label">说明（可选）</label>' +
      '<input class="input" id="mCaption" placeholder="给这张照片一句说明"></div>' +
      '<div class="note" id="mSpace">' + STJ.icon('info', 16) + '<div>正在读取存储空间…</div></div>';

    var sh = UI.sheet({
      title: '添加照片 / 影像', body: html,
      footer: [
        { label: '取消', cls: 'ghost', onClick: function () { sh.close(); } },
        { label: '开始上传', cls: 'primary', icon: 'upload', onClick: start }
      ]
    });

    var compressOn = true;
    var files = [];
    var dz = sh.body.querySelector('#mz');
    var input = sh.body.querySelector('#mfile');

    STJ.db.estimate().then(function (e) {
      var box = sh.body.querySelector('#mSpace');
      if (!box) return;
      if (!e.supported) { box.innerHTML = STJ.icon('info', 16) + '<div>浏览器没有提供空间信息。建议单次上传不超过 50 张照片。</div>'; return; }
      box.innerHTML = STJ.icon('info', 16) + '<div>已用 <b>' + U.fmtBytes(e.usage) + '</b> / 配额约 ' +
        U.fmtBytes(e.quota) + '（剩余 ' + U.fmtBytes(Math.max(0, e.quota - e.usage)) + '）。' +
        '配额由浏览器与系统决定，不承诺固定容量。</div>';
    });

    dz.addEventListener('click', function () { input.click(); });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('over'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('over'); });
    dz.addEventListener('drop', function (e) {
      e.preventDefault();
      dz.classList.remove('over');
      if (e.dataTransfer.files && e.dataTransfer.files.length) {
        files = Array.prototype.slice.call(e.dataTransfer.files);
        showPicked();
      }
    });
    input.addEventListener('change', function () {
      files = Array.prototype.slice.call(input.files || []);
      showPicked();
    });

    sh.body.querySelector('#mCompress').addEventListener('click', function () {
      compressOn = !compressOn;
      this.classList.toggle('on', compressOn);
      this.setAttribute('aria-pressed', compressOn ? 'true' : 'false');
      sh.body.querySelector('#mCompressTip').textContent = compressOn
        ? '开启：原图保留，另存一份压缩副本用于快速浏览'
        : '关闭：只保存原图，列表加载会慢一些';
    });

    function showPicked() {
      if (!files.length) return;
      var total = files.reduce(function (s, f) { return s + f.size; }, 0);
      dz.innerHTML = STJ.icon('check', 26) + '<div class="mt8 small">已选择 ' + files.length + ' 个文件 · ' +
        U.fmtBytes(total) + '</div><div class="tiny dim mt4">点击可重新选择</div>';
    }

    function start() {
      if (!files.length) { UI.toast('先选择文件', 'warn'); return; }
      var date = sh.body.querySelector('#mDate').value || U.todayStr();
      var placeId = sh.body.querySelector('#mPlace').value || null;
      var caption = sh.body.querySelector('#mCaption').value.trim();

      var tooBig = files.filter(function (f) {
        var mb = f.size / 1048576;
        return /^image\//.test(f.type) ? mb > MAX_IMAGE_MB : mb > MAX_AV_MB;
      });
      if (tooBig.length) {
        UI.toast('有 ' + tooBig.length + ' 个文件超过体积上限（图片 ' + MAX_IMAGE_MB +
          'MB / 音视频 ' + MAX_AV_MB + 'MB）', 'warn', 5000);
        files = files.filter(function (f) { return tooBig.indexOf(f) < 0; });
        if (!files.length) return;
      }

      var btn = sh.root.querySelector('.sheet-foot .btn:last-child');
      if (btn) { btn.disabled = true; btn.textContent = '上传中…'; }

      var done = 0;
      var medias = [], atts = [];
      var chain = files.reduce(function (p, f) {
        return p.then(function () {
          return processOne(f).then(function () { done++; });
        });
      }, Promise.resolve());

      function processOne(file) {
        var kind = /^image\//.test(file.type) ? '照片' : /^video\//.test(file.type) ? '视频' : '录音';
        var mediaId = U.uid('md');
        return imageSize(file).then(function (dim) {
          var originalAtt = {
            id: U.uid('att'), ownerType: 'media', ownerId: mediaId, role: 'original',
            name: file.name, type: file.type, size: file.size, blob: file,
            createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
          };
          atts.push(originalAtt);

          var thumbAtt = null;
          var step = compressOn && kind === '照片'
            ? compress(file, THUMB_MAX, 0.82).then(function (res) {
              if (!res) return null;
              thumbAtt = {
                id: U.uid('att'), ownerType: 'media', ownerId: mediaId, role: 'thumb',
                name: 'thumb.jpg', type: 'image/jpeg', size: res.blob.size, blob: res.blob,
                createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
              };
              atts.push(thumbAtt);
              return res;
            })
            : Promise.resolve(null);

          return step.then(function () {
            medias.push({
              id: mediaId, tripId: trip ? trip.id : null, date: date, placeId: placeId,
              kind: kind, name: file.name, mime: file.type, size: file.size,
              width: dim.w || 0, height: dim.h || 0,
              caption: caption, tags: [],
              attachmentId: originalAtt.id,
              thumbId: thumbAtt ? thumbAtt.id : null,
              createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
            });
          });
        });
      }

      chain.then(function () {
        return R.saveBundle({ attachments: atts, media: medias }, '添加照片');
      }).then(function () {
        sh.close();
        UI.toast('已添加 ' + medias.length + ' 个文件');
        STJ.router.render();
      }).catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = '重试上传'; }
        UI.toast('上传失败：' + (e.message || '存储空间可能不足'), 'err', 5200);
      });
    }
  }

  /* ---------------- 预览 ---------------- */
  function preview(media) {
    var html = '<div id="pvBox" class="center"><div class="skel" style="height:200px"></div></div>' +
      '<div class="mt12"><div class="small">' + U.esc(media.name) + '</div>' +
      '<div class="tiny dim">' + U.fmtDate(media.date, 'mdw') + ' · ' + U.fmtBytes(media.size) +
      (media.width ? ' · ' + media.width + '×' + media.height : '') + '</div></div>' +
      (media.caption ? '<p class="small muted mt8">' + U.esc(media.caption) + '</p>' : '') +
      '<div class="input-row mt12"><input class="input" id="pvCap" placeholder="添加说明" value="' +
      U.attr(media.caption || '') + '"><button class="btn sm" id="pvCapSave">保存</button></div>';

    var sh = UI.sheet({
      title: media.kind, body: html,
      footer: [
        { label: '删除', cls: 'danger', icon: 'trash', onClick: function (b, s) { s.close(); remove(media); } },
        { label: '下载原文件', cls: '', icon: 'download', onClick: function () { download(media); } }
      ]
    });

    R.attachmentUrl(media.attachmentId || media.thumbId).then(function (url) {
      var box = sh.body.querySelector('#pvBox');
      if (!box) return;
      if (!url) { box.innerHTML = '<div class="note err">文件内容缺失，可能未被正确保存。</div>'; return; }
      if (media.kind === '照片') {
        box.innerHTML = '<img src="' + url + '" style="max-width:100%;border-radius:12px" alt="">';
      } else if (media.kind === '视频') {
        box.innerHTML = '<video src="' + url + '" controls playsinline style="max-width:100%;border-radius:12px"></video>';
      } else {
        box.innerHTML = '<audio src="' + url + '" controls style="width:100%"></audio>';
      }
    });

    sh.body.querySelector('#pvCapSave').addEventListener('click', function () {
      media.caption = sh.body.querySelector('#pvCap').value.trim();
      R.save('media', media, { undoLabel: '修改说明', silent: true }).then(function () {
        UI.toast('已保存');
      });
    });
  }

  function download(media) {
    R.attachmentBlob(media.attachmentId).then(function (b) {
      if (!b) { UI.toast('文件内容缺失', 'err'); return; }
      U.download(b, media.name || ('media-' + media.id));
    });
  }

  function remove(media) {
    UI.confirm('删除这个文件？会进入回收站，附件实体同时移除。', { danger: true, okText: '删除' }).then(function (ok) {
      if (!ok) return;
      var bundle = {};
      bundle.media = [Object.assign({}, media, { deletedAt: Date.now() })];
      var atts = R.all('attachments').filter(function (a) { return a.ownerType === 'media' && a.ownerId === media.id; });
      if (atts.length) {
        bundle.attachments = atts.map(function (a) { return Object.assign({}, a, { deletedAt: Date.now() }); });
      }
      R.saveBundle(bundle, '删除照片').then(function () {
        UI.toast('已删除');
        STJ.router.render();
      });
    });
  }

  /* ---------------- 列表 ---------------- */
  /* 分批渲染：一次最多画一屏多一点，避免几千个节点同时进 DOM */
  var PAGE_BATCH = 90;
  var photoLimit = PAGE_BATCH;
  var photoLimitKey = null;
  var mediaLimit = PAGE_BATCH;
  var mediaLimitTrip = null;

  function gridHtml(list) {
    if (!list.length) {
      return UI.empty({
        icon: 'image', title: '还没有照片',
        text: '照片会保存在浏览器本地数据库里，离线也能看。',
        actions: [{ label: '添加照片', icon: 'upload', cls: 'primary', onClick: function () {
          pickAndUpload(A.currentTrip());
        } }]
      });
    }
    return '<div class="ph-grid">' + list.map(function (m) {
      return '<div class="ph" data-media="' + U.attr(m.id) + '" style="aspect-ratio:1;cursor:pointer">' +
        '<div class="skel" style="width:100%;height:100%"></div>' +
        (m.kind !== '照片' ? '<span style="position:absolute;left:6px;bottom:6px;background:rgba(0,0,0,.6);' +
          'color:#fff;font-size:10px;padding:2px 6px;border-radius:4px">' + m.kind + '</span>' : '') +
        '</div>';
    }).join('') + '</div>';
  }

  /* 缩略图只给进入视口的格子创建 object URL（说明书 28.4：缩略图不阻塞主线程） */
  var thumbUrls = [];
  var thumbGen = 0;   /* 离开页面后到达的异步结果必须丢弃，否则会把已释放的 URL 写进新节点 */
  var thumbIO = null;

  function ensureIO() {
    if (thumbIO || typeof IntersectionObserver === 'undefined') return thumbIO;
    thumbIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        thumbIO.unobserve(en.target);
        paintThumb(en.target);
      });
    }, { rootMargin: '240px 0px' });
    return thumbIO;
  }

  function paintThumb(el) {
    var m = R.get('media', el.getAttribute('data-media'));
    if (!m) return;
    var gen = thumbGen;
    var attId = m.thumbId || m.attachmentId;
    R.attachmentUrl(attId).then(function (url) {
      if (!url) return;
      if (gen !== thumbGen || !el.isConnected) return;
      /* 记录的是附件 id 而不是 URL：URL 由 repo 统一缓存，
         直接 revoke 会让下一次打开同一张图拿到已失效的地址 */
      thumbUrls.push(attId);
      var holder = el.querySelector('.skel');
      if (holder) holder.outerHTML = '<img src="' + url + '" alt="" loading="lazy">';
    });
  }

  function loadThumbs(root) {
    var els = Array.prototype.slice.call(root.querySelectorAll('[data-media]'));
    var obs = ensureIO();
    if (!obs) { els.slice(0, 60).forEach(paintThumb); return; }
    els.forEach(function (el) { obs.observe(el); });
  }

  function releaseThumbs() {
    thumbGen++;
    thumbUrls.forEach(function (id) { R.revokeUrl(id); });
    thumbUrls = [];
  }

  STJ.tripSection('media', function (trip) {
    if (mediaLimitTrip !== trip.id) { mediaLimit = PAGE_BATCH; mediaLimitTrip = trip.id; }
    var allList = R.byTrip('media', trip.id).sort(function (a, b) {
      return (b.date || '') < (a.date || '') ? -1 : 1;
    });
    var list = allList.slice(0, mediaLimit);
    var groups = U.groupBy(list, function (m) { return m.date || '未标注日期'; });
    var dates = Object.keys(groups).sort().reverse();

    var body = list.length ? dates.map(function (d) {
      return '<div class="mb12"><div class="tiny dim mb8">' + U.esc(d === '未标注日期' ? d : U.fmtDate(d, 'mdw')) +
        ' · ' + groups[d].length + '</div>' + gridHtml(groups[d]) + '</div>';
    }).join('') : gridHtml([]);

    if (allList.length > list.length) {
      body += '<button class="btn block mt8" data-more-media>' + STJ.icon('chev', 15) +
        '还有 ' + (allList.length - list.length) + ' 个，显示更多</button>';
    }

    var out = STJ.sectionShell(trip, '照片与附件', list.length + ' 个文件',
      '<button class="btn sm primary" data-upload>' + STJ.icon('upload', 15) + '添加</button>', body);

    var oldMount = out.mount;
    out.mount = function (root, ctx) {
      loadThumbs(root);
      STJ.router.onUnmount(releaseThumbs);
      root.addEventListener('click', function (e) {
        if (e.target.closest('[data-more-media]')) {
          mediaLimit += PAGE_BATCH;
          STJ.router.render();
          return;
        }
        if (e.target.closest('[data-upload]')) { pickAndUpload(trip); return; }
        var el = e.target.closest('[data-media]');
        if (el) {
          var m = R.get('media', el.getAttribute('data-media'));
          if (m) preview(m);
        }
      });
      if (oldMount) oldMount(root, ctx);
    };
    return out;
  });

  /* 全局相册 */
  STJ.pages.photos = function (ctx) {
    var tripId = ctx.params.tripId;
    var key = tripId || 'all';
    if (photoLimitKey !== key) { photoLimit = PAGE_BATCH; photoLimitKey = key; }
    var list = tripId ? R.byTrip('media', tripId) : R.all('media');
    list = list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var trip = tripId ? R.get('trips', tripId) : null;
    var shown = list.slice(0, photoLimit);

    /* 全部模式下按旅行分组：一个旅行的照片放在一起 */
    var body;
    if (trip) {
      body = gridHtml(shown);
    } else {
      var g = U.groupBy(shown, function (m) { return m.tripId || ''; });
      var order = Object.keys(g).sort(function (a, b) {
        var ta = R.get('trips', a), tb = R.get('trips', b);
        return (tb && tb.startDate || '') < (ta && ta.startDate || '') ? -1 : 1;
      });
      body = order.map(function (tid) {
        var t2 = R.get('trips', tid);
        var open = U.prefGet('ph_fold_' + (tid || 'none'), '1') !== '0';
        return '<button class="grp-head" data-photo-fold="' + U.attr(tid || '') + '">' +
          '<span class="gh-name">' + U.esc(t2 ? t2.title : '未关联旅行') + '</span>' +
          (t2 ? '<span class="tiny dim">' + U.fmtDate(t2.startDate, 'ymd') + '</span>' : '') +
          '<span class="gh-n">' + g[tid].length + ' 个</span>' +
          '<span class="chev' + (open ? ' up' : '') + '">' + STJ.icon('chev', 15) + '</span></button>' +
          '<div style="display:' + (open ? 'block' : 'none') + '">' + gridHtml(g[tid]) + '</div>';
      }).join('');
    }

    var html = '<div class="page">' +
      '<div class="page-head"><h1>照片与影像</h1><p>' + list.length + ' 个文件' +
      (trip ? ' · ' + U.esc(trip.title) : ' · 按旅行分组') +
      (list.length > shown.length ? '（已显示 ' + shown.length + '）' : '') + '</p></div>' +
      body +
      (list.length > shown.length
        ? '<button class="btn block mt12" data-more-photos>' +
          STJ.icon('chev', 15) + '还有 ' + (list.length - shown.length) + ' 个，显示更多</button>' : '') +
      '<div class="note mt12">' + STJ.icon('lock', 16) +
      '<div>照片保存在本机浏览器数据库，不会上传。清理浏览器数据会一起丢失，<b>重要照片请另存一份</b>。</div></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '照片与影像', back: true, html: html,
      actions: '<button class="tb-btn" data-upload aria-label="添加">' + STJ.icon('upload', 19) + '</button>',
      mount: function (root) {
        loadThumbs(root);
        STJ.router.onUnmount(releaseThumbs);
        root.addEventListener('click', function (e) {
          var pf = e.target.closest('[data-photo-fold]');
          if (pf) {
            var pid = pf.getAttribute('data-photo-fold') || 'none';
            U.pref('ph_fold_' + pid, U.prefGet('ph_fold_' + pid, '1') !== '0' ? '0' : '1');
            STJ.router.render();
            return;
          }
          if (e.target.closest('[data-more-photos]')) {
            photoLimit += PAGE_BATCH;
            STJ.router.render();
            return;
          }
          if (e.target.closest('[data-upload]')) {
            if (!trip && !A.currentTrip()) { UI.toast('先建立一次旅行', 'warn'); return; }
            pickAndUpload(trip || A.currentTrip());
            return;
          }
          var el = e.target.closest('[data-media]');
          if (el) {
            var m = R.get('media', el.getAttribute('data-media'));
            if (m) preview(m);
          }
        });
      }
    };
  };

  STJ.mediaUI = { upload: pickAndUpload, preview: preview, compress: compress, gridHtml: gridHtml, loadThumbs: loadThumbs };
})(window);
