/* ============================================================================
   extras/memories.js · 回忆相册（地点剪辑）
   v62：
   · 每个地点从该地点上传的照片/视频里随机选 1 个；
   · 合成 30 秒横屏剪辑（每个地点等分时长），可配本地音乐；
   · 生成后可预览、导出、删除。全部在本机完成，不上传。
   ========================================================================== */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  function placeNameOf(m) {
    var p = m.placeId ? R.get('places', m.placeId) : null;
    return p ? p.name : (m.placeName || '未标注地点');
  }

  function mediaList(trip) {
    return R.byTrip('media', trip.id).filter(function (m) {
      return !m.source || m.source !== 'memories';
    });
  }

  /** 按地点分组，每个地点用 hash 稳定随机选 1 个素材 */
  function picksOf(trip) {
    var groups = {};
    mediaList(trip).forEach(function (m) {
      var key = m.placeId || ('n:' + placeNameOf(m));
      (groups[key] = groups[key] || { key: key, name: placeNameOf(m), list: [] }).list.push(m);
    });
    return Object.keys(groups).sort().map(function (k) {
      var g = groups[k];
      var idx = U.hash(trip.id + '|' + k) % g.list.length;
      return { key: k, name: g.name, media: g.list[idx], count: g.list.length };
    });
  }

  function musicOf(trip) {
    return R.filter('attachments', function (a) {
      return a.ownerType === 'trip' && a.ownerId === trip.id && a.role === 'memories_music';
    })[0] || null;
  }

  function clipsOf(trip) {
    return R.byTrip('media', trip.id).filter(function (m) { return m.source === 'memories'; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }

  function placeRow(p, i) {
    var m = p.media;
    var isVideo = /^video\//.test(m.mime || '') || m.kind === '视频';
    return '<div class="mem-place">' +
      '<div class="mem-thumb" data-mem-thumb="' + U.attr(isVideo ? m.attachmentId : (m.thumbId || m.attachmentId)) + '" data-video="' + (isVideo ? '1' : '0') + '">' +
      (isVideo ? '<span class="mem-play">' + STJ.icon('play', 18) + '</span>' : '') + '</div>' +
      '<div class="grow" style="min-width:0"><div class="small nowrap">' + (i + 1) + '. ' + U.esc(p.name) + '</div>' +
      '<div class="tiny dim">' + (isVideo ? '视频' : '照片') + ' · 该地点共 ' + p.count + ' 个素材，随机选中</div></div>' +
      '</div>';
  }

  function clipRow(m) {
    return '<div class="mem-clip" data-mem-clip="' + U.attr(m.id) + '">' +
      '<video class="mem-video" data-mem-video="' + U.attr(m.attachmentId) + '" controls playsinline preload="metadata"></video>' +
      '<div class="tiny dim mt8">' + U.fmtDate(new Date(m.createdAt).toISOString().slice(0, 10), 'ymd') +
      ' · 30 秒</div>' +
      '<div class="row mt8" style="gap:8px">' +
      '<button class="btn sm block" data-mem-export="' + U.attr(m.id) + '">' + STJ.icon('download', 14) + '导出</button>' +
      '<button class="btn sm block" data-mem-del="' + U.attr(m.id) + '">' + STJ.icon('trash', 14) + '删除</button>' +
      '</div></div>';
  }

  STJ.pages.memories = function (ctx) {
    var trip = ctx.params.tripId ? R.get('trips', ctx.params.tripId) : A.currentTrip();
    if (!trip) {
      return {
        title: '回忆相册', back: true,
        html: '<div class="page">' + UI.empty({
          icon: 'camera', title: '还没有旅行',
          text: '回忆相册按旅行生成，先在旅行里打开。'
        }) + '</div>'
      };
    }

    var picks = picksOf(trip);
    var music = musicOf(trip);
    var clips = clipsOf(trip);

    var body = picks.length
      ? '<div class="card mb12"><div class="card-h"><h3>地点素材</h3>' +
        '<div class="h-act tiny dim">' + picks.length + ' 个地点 · 共 30 秒</div></div>' +
        '<div class="tiny dim mb8">每去一个地点，从该地点上传的照片/视频中随机选一个；每个地点都会出现。</div>' +
        picks.map(placeRow).join('') +
        '<div class="note mt10">' + STJ.icon('info', 14) +
        '<div>想换素材：到「照片与附件」里给这个地点再加一张，系统会重新随机。</div></div></div>' +

        '<div class="card mb12"><div class="card-h"><h3>配乐</h3>' +
        '<button class="btn xs" data-mem-music>' + STJ.icon('upload', 12) + (music ? '更换' : '上传') + '</button></div>' +
        (music ? '<div class="row"><span class="grow small nowrap">' + U.esc(music.name) + '</span>' +
          '<button class="btn xs ghost" data-mem-music-del>移除</button></div>'
          : '<div class="tiny dim">可以上传一首本地音乐（mp3 / m4a / wav），没有也能生成无声视频。</div>') +
        '</div>' +

        '<button class="btn primary block" data-mem-build>' + STJ.icon('video', 16) + '生成 30 秒剪辑</button>' +
        '<div class="tiny dim center mt8" data-mem-status>生成过程约 30 秒，请保持页面在前台。</div>'
      : UI.empty({
        icon: 'camera', title: '还没有可用的地点素材',
        text: '先在「照片与附件」里按地点上传照片或视频，每个地点至少一个才能合成。',
        actions: [{ label: '去添加照片', icon: 'upload', cls: 'primary', onClick: function () {
          STJ.router.go('trip/' + trip.id + '/media');
        } }]
      });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>回忆相册</h1><p>' + U.esc(trip.title) +
      ' · 每个地点 1 个素材 · 30 秒</p></div>' +
      body +
      (clips.length ? '<div class="section-h mt16"><h2>已生成的剪辑</h2></div>' +
        clips.map(clipRow).join('') : '') +
      '<div style="height:70px"></div></div>';

    return {
      title: '回忆相册', back: true, html: html,
      mount: function (root) {
        paint(root, picks, clips);
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-mem-music]')) { pickMusic(trip); return; }
          if (e.target.closest('[data-mem-music-del]')) {
            var m0 = musicOf(trip);
            if (!m0) return;
            STJ.attach.remove(m0.id).then(function () {
              UI.toast('已移除配乐'); STJ.router.render();
            });
            return;
          }
          if (e.target.closest('[data-mem-build]')) { build(trip, picks, root); return; }
          var ex = e.target.closest('[data-mem-export]');
          if (ex) { exportClip(ex.getAttribute('data-mem-export')); return; }
          var del = e.target.closest('[data-mem-del]');
          if (del) { deleteClip(del.getAttribute('data-mem-del')); return; }
        });
      }
    };
  };

  function paint(root, picks, clips) {
    root.querySelectorAll('[data-mem-thumb]').forEach(function (el) {
      R.attachmentUrl(el.getAttribute('data-mem-thumb')).then(function (u) {
        if (!u) return;
        if (el.getAttribute('data-video') === '1') {
          var v = document.createElement('video');
          v.src = u; v.muted = true; v.playsInline = true; v.preload = 'metadata';
          el.insertBefore(v, el.firstChild);
        } else {
          var img = document.createElement('img');
          img.src = u; img.alt = ''; img.loading = 'lazy';
          el.insertBefore(img, el.firstChild);
        }
      });
    });
    root.querySelectorAll('[data-mem-video]').forEach(function (v) {
      R.attachmentUrl(v.getAttribute('data-mem-video')).then(function (u) { if (u) v.src = u; });
    });
  }

  function pickMusic(trip) {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'audio/*';
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      document.body.removeChild(inp);
      if (!f) return;
      var old = musicOf(trip);
      var p = old ? STJ.attach.remove(old.id) : Promise.resolve();
      p.then(function () { return STJ.attach.saveOne('trip', trip.id, f, 'memories_music'); })
        .then(function () { UI.toast('配乐已保存'); STJ.router.render(); });
    });
    inp.click();
  }

  function exportClip(id) {
    var m = R.get('media', id);
    if (!m) return;
    R.attachmentUrl(m.attachmentId).then(function (u) {
      if (!u) { UI.toast('视频文件不存在', 'warn'); return; }
      var a = document.createElement('a');
      a.href = u;
      a.download = '回忆剪辑-' + (m.date || '') + '.webm';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    });
  }

  function deleteClip(id) {
    var m = R.get('media', id);
    if (!m) return;
    UI.confirm('删除这段剪辑？视频文件会一并删除。', { danger: true, okText: '删除' }).then(function (ok) {
      if (!ok) return;
      var p = m.attachmentId ? STJ.attach.remove(m.attachmentId) : Promise.resolve();
      p.then(function () { return R.remove('media', id, { undoLabel: '删除回忆剪辑' }); })
        .then(function () { UI.toast('已删除'); STJ.router.render(); });
    });
  }

  function build(trip, picks, root) {
    if (!picks.length) return;
    if (typeof MediaRecorder === 'undefined') {
      UI.toast('当前浏览器不支持本机合成视频', 'err', 4200); return;
    }
    var btn = root.querySelector('[data-mem-build]');
    var status = root.querySelector('[data-mem-status]');
    if (btn) { btn.disabled = true; btn.textContent = '准备素材…'; }
    if (status) status.textContent = '正在准备素材…';

    var cvs = document.createElement('canvas');
    cvs.width = 960; cvs.height = 540;
    var ctx = cvs.getContext('2d');
    var urls = [];
    var items = picks.map(function (p) {
      var isVideo = /^video\//.test(p.media.mime || '') || p.media.kind === '视频';
      return { name: p.name, id: p.media.attachmentId, video: isVideo, el: null };
    });

    Promise.all(items.map(function (it) {
      return R.attachmentUrl(it.id).then(function (u) {
        if (!u) return null;
        urls.push(u);
        return new Promise(function (resolve) {
          if (it.video) {
            var v = document.createElement('video');
            v.src = u; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.loop = true;
            v.addEventListener('loadeddata', function () { resolve(v); }, { once: true });
            v.addEventListener('error', function () { resolve(null); }, { once: true });
            setTimeout(function () { resolve(v); }, 5000);
          } else {
            var img = new Image();
            img.onload = function () { resolve(img); };
            img.onerror = function () { resolve(null); };
            img.src = u;
          }
        }).then(function (el) { it.el = el; });
      });
    })).then(function () {
      return new Promise(function (resolve) {
        var chosen = items.filter(function (it) { return it.el; });
        if (!chosen.length) { resolve(null); return; }
        var per = 30 / chosen.length;
        var stream = cvs.captureStream(30);
        var audioCtx = null, audioEl = null;
        var music = musicOf(trip);
        var audioReady = music ? R.attachmentUrl(music.id).then(function (u) {
          return new Promise(function (res) {
            if (!u) return res(null);
            audioEl = new Audio(u);
            audioEl.loop = true;
            try {
              audioCtx = new (window.AudioContext || window.webkitAudioContext)();
              var src = audioCtx.createMediaElementSource(audioEl);
              var dest = audioCtx.createMediaStreamDestination();
              src.connect(dest);
              var track = dest.stream.getAudioTracks()[0];
              if (track) stream.addTrack(track);
              audioEl.play().catch(function () { });
            } catch (e) { }
            res(true);
          });
        }) : Promise.resolve(false);

        audioReady.then(function () {
          var mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
            .filter(function (m) { return MediaRecorder.isTypeSupported(m); })[0] || '';
          var rec;
          try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4200000 } : undefined); }
          catch (err) { resolve(null); return; }
          var chunks = [];
          rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onstop = function () {
            try { if (audioEl) audioEl.pause(); if (audioCtx) audioCtx.close(); } catch (e) { }
            var blob = new Blob(chunks, { type: 'video/webm' });
            resolve(blob.size ? blob : null);
          };
          rec.start(1000);
          if (status) status.textContent = '正在合成 30 秒视频…';
          if (btn) btn.textContent = '合成中…';

          var start = performance.now();
          var current = -1;
          function frame(now) {
            var t = (now - start) / 1000;
            if (t >= 30) { try { rec.stop(); } catch (e) { resolve(null); } return; }
            var idx = Math.min(chosen.length - 1, Math.floor(t / per));
            var local = (t - idx * per) / per;
            var it = chosen[idx];
            if (idx !== current) {
              current = idx;
              if (it.video && it.el && it.el.play) {
                try { it.el.currentTime = 0; it.el.play().catch(function () { }); } catch (e) { }
              }
            }
            drawFrame(ctx, it, local);
            requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        });
      });
    }).then(function (blob) {
      if (!blob) {
        UI.toast('合成失败：素材无法读取或浏览器不支持', 'err', 4600);
        if (btn) { btn.disabled = false; btn.innerHTML = STJ.icon('video', 16) + '重新生成'; }
        return;
      }
      var attId = U.uid('att');
      var mediaId = U.uid('mem');
      var today = U.todayStr();
      R.save('attachments', {
        id: attId, ownerType: 'media', ownerId: mediaId, role: 'video',
        name: '回忆剪辑.webm', type: 'video/webm', size: blob.size, blob: blob,
        createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
      }).then(function () {
        return R.save('media', {
          id: mediaId, tripId: trip.id, date: today, placeId: null,
          kind: '视频', name: '回忆剪辑.webm', mime: 'video/webm', size: blob.size,
          source: 'memories', attachmentId: attId, thumbId: null,
          createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
        }, { undoLabel: '生成回忆剪辑' });
      }).then(function () {
        UI.toast('剪辑已生成', 'ok', 2200);
        STJ.router.render();
      });
    });
  }

  function drawFrame(ctx, it, local) {
    ctx.clearRect(0, 0, 960, 540);
    ctx.fillStyle = '#070B1D';
    ctx.fillRect(0, 0, 960, 540);
    var el = it.el;
    if (el) {
      var iw = el.videoWidth || el.naturalWidth || 960;
      var ih = el.videoHeight || el.naturalHeight || 540;
      var scale = Math.max(960 / iw, 540 / ih) * (1.02 + local * 0.08);
      var w = iw * scale, h = ih * scale;
      var x = (960 - w) / 2, y = (540 - h) / 2;
      try { ctx.drawImage(el, x, y, w, h); } catch (e) { }
    }
    var grad = ctx.createLinearGradient(0, 320, 0, 540);
    grad.addColorStop(0, 'rgba(5,10,28,0)');
    grad.addColorStop(1, 'rgba(5,10,28,.82)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 300, 960, 240);
    ctx.fillStyle = 'rgba(244,199,106,.9)';
    ctx.font = '600 14px -apple-system,"PingFang SC",sans-serif';
    ctx.fillText('STELLAR TRAVEL JOURNAL', 46, 452);
    ctx.fillStyle = '#F6EEDC';
    ctx.font = '700 30px -apple-system,"PingFang SC",sans-serif';
    var name = it.name || '';
    if (name.length > 20) name = name.slice(0, 20) + '…';
    ctx.fillText(name, 46, 492);
  }
})(window);
