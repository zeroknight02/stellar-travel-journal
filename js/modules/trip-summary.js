/* ============================================================================
   modules/trip-summary.js · 旅行总结 与 附件查看
   说明书 17.4：旅行结束后可创建总结，内容包括总体评价、最喜欢的地点、
                最满意的体验、最遗憾的安排、最值得推荐的餐厅与酒店、实际总花费、
                照片精选、下次建议、给未来的自己的一段话；
                总结页应自动汇总客观数据，与主观评价并列呈现。
   附件查看：说明书 17.2 要求附件保存实际文件内容，这里负责读回并预览 / 下载。
   ========================================================================== */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  var TYPE = 'summary';

  function load(tripId) {
    var rec = R.find('favorites', function (f) { return f.type === TYPE && f.targetId === tripId; });
    return rec || null;
  }

  function objective(trip) {
    var base = STJ.currency.base();
    var items = R.byTrip('itinerary', trip.id);
    var photos = R.byTrip('media', trip.id).filter(function (m) { return m.kind === '照片'; });
    var cities = {};
    (trip.destinations || []).forEach(function (d) { if (d.city) cities[d.city] = 1; });
    var visited = {};
    items.forEach(function (i) {
      if (i.placeId) {
        var p = R.get('places', i.placeId);
        if (p && p.city) visited[p.city] = 1;
      }
    });
    return {
      days: A.tripDays(trip),
      cityCount: Object.keys(cities).length || Object.keys(visited).length,
      itemCount: items.length,
      spend: A.tripSpend(trip.id),
      photos: photos.length,
      base: base
    };
  }

  function openForm(trip) {
    var rec = load(trip.id);
    var data = rec && rec.data ? rec.data : {};
    var o = objective(trip);

    STJ.form.open({
      title: '旅行总结',
      fields: [
        { key: 'overall', label: '旅行总体评价', type: 'textarea', span: 2, rows: 3, placeholder: '这次旅行怎么样？' },
        { key: 'favoritePlace', label: '最喜欢的地点', span: 2 },
        { key: 'bestExperience', label: '最满意的体验', type: 'textarea', span: 2, rows: 2 },
        { key: 'regret', label: '最遗憾的安排', type: 'textarea', span: 2, rows: 2 },
        { key: 'bestFood', label: '最值得推荐的餐厅' },
        { key: 'bestStay', label: '最值得推荐的酒店' },
        { key: 'nextTime', label: '下次旅行建议', type: 'textarea', span: 2, rows: 2 },
        { key: 'letter', label: '给未来的自己', type: 'textarea', span: 2, rows: 3 }
      ],
      value: data,
      submitText: '保存总结',
      extraHtml: '<div class="note">' + STJ.icon('info', 16) +
        '<div>客观数据会自动汇总，不需要你手填：<b>' + o.days + ' 天 · ' + o.cityCount +
        ' 座城市 · ' + o.itemCount + ' 条行程 · ' + U.fmtMinor(o.spend, o.base) +
        ' · ' + o.photos + ' 张照片</b></div></div>',
      onSubmit: function (v) {
        var out = {
          id: rec ? rec.id : U.uid('sum'),
          type: TYPE, targetId: trip.id,
          name: trip.title + ' 的总结',
          note: v.overall || '',
          data: v,
          createdAt: rec ? rec.createdAt : Date.now()
        };
        return R.save('favorites', out, { undoLabel: '保存旅行总结' }).then(function () {
          UI.toast('总结已保存');
          STJ.router.render();
        });
      }
    });
  }

  /* ---------------- 分区页 ---------------- */
  STJ.tripSection('summary', function (trip) {
    var rec = load(trip.id);
    var data = (rec && rec.data) || {};
    var o = objective(trip);

    function block(label, val) {
      if (!val) return '';
      return '<div class="kv"><dt>' + label + '</dt><dd style="white-space:pre-wrap">' + U.esc(val) + '</dd></div>';
    }

    var body = '<div class="hero mb12"><div class="hero-top"><div style="flex:1">' +
      '<div class="hero-eyebrow">TRIP SUMMARY</div>' +
      '<h2>' + U.esc(trip.title) + '</h2>' +
      '<div class="hero-sub">' + U.fmtDate(trip.startDate, 'ymd') + ' – ' + U.fmtDate(trip.endDate, 'ymd') + '</div>' +
      '</div></div>' +
      '<div class="hero-stats">' +
      '<div class="hero-stat"><div class="n">' + o.days + '</div><div class="k">天</div></div>' +
      '<div class="hero-stat"><div class="n">' + o.cityCount + '</div><div class="k">座城市</div></div>' +
      '<div class="hero-stat"><div class="n">' + o.itemCount + '</div><div class="k">条行程</div></div>' +
      '</div>' +
      '<div class="hero-stats" style="border-top:none;padding-top:0">' +
      '<div class="hero-stat"><div class="n gold">' + U.fmtMinor(o.spend, o.base, { noSym: true }) + '</div>' +
      '<div class="k">总花费 ' + o.base + '</div></div>' +
      '<div class="hero-stat"><div class="n">' + o.photos + '</div><div class="k">张照片</div></div>' +
      '<div class="hero-stat"><div class="n">' + (data.overall ? '✓' : '—') + '</div><div class="k">已写总结</div></div>' +
      '</div></div>' +
      (rec
        ? '<div class="card"><div class="card-h"><h3>我写的</h3>' +
        '<div class="h-act"><button class="btn xs ghost" data-edit>' + STJ.icon('edit', 13) + '编辑</button></div></div>' +
        '<dl>' + block('总体评价', data.overall) + block('最喜欢', data.favoritePlace) +
        block('最满意', data.bestExperience) + block('最遗憾', data.regret) +
        block('推荐餐厅', data.bestFood) + block('推荐酒店', data.bestStay) +
        block('下次建议', data.nextTime) + block('给未来的自己', data.letter) +
        '</dl></div>'
        : UI.empty({
          icon: 'star', title: '还没有写总结',
          text: '把这次旅行的感受记下来。客观数据已经自动汇总在下面，只需要写你的部分。',
          actions: [{ label: '写总结', icon: 'edit', cls: 'primary', onClick: function () { openForm(trip); } }]
        }));

    return STJ.sectionShell(trip, '旅行总结', '自动汇总 + 你的主观记录', '', body);
  });

  /* ---------------- 附件查看（说明书 17.2） ---------------- */
  STJ.pages.attachmentView = function (ctx) {
    var rec = R.get('attachments', ctx.params.id);
    if (!rec) {
      return {
        title: '附件不存在',
        html: '<div class="page">' + UI.empty({
          icon: 'doc', title: '找不到这个附件',
          text: '它可能已被删除，或来自尚未恢复的备份。'
        }) + '</div>'
      };
    }
    var isImg = /^image\//.test(rec.type || '');
    var isVid = /^video\//.test(rec.type || '');
    var isAud = /^audio\//.test(rec.type || '');

    var html = '<div class="page">' +
      '<div class="card"><div id="attBox" class="center">' +
      '<div class="skel" style="height:180px;border-radius:12px"></div></div>' +
      '<div class="mt12"><div class="small">' + U.esc(rec.name || '附件') + '</div>' +
      '<div class="tiny dim">' + U.esc(rec.type || '未知类型') + ' · ' + U.fmtBytes(rec.size || 0) +
      (rec.ownerType ? ' · 来自 ' + U.esc(rec.ownerType) : '') + '</div></div>' +
      '</div>' +
      '<button class="btn block mt12" data-dl>' + STJ.icon('download', 16) + '下载文件</button>' +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>附件内容保存在本机数据库里。若这里显示缺失，说明文件实体没有被写入，' +
      '可用 ZIP 备份恢复。</div></div>' +
      '<div style="height:30px"></div></div>';

    return {
      title: rec.name || '附件', back: true, html: html,
      mount: function (root) {
        R.attachmentUrl(rec.id).then(function (url) {
          var box = root.querySelector('#attBox');
          if (!box) return;
          if (!url) {
            box.innerHTML = '<div class="note err">' + STJ.icon('alert', 16) +
              '<div>文件内容缺失</div></div>';
            return;
          }
          if (isImg) box.innerHTML = '<img src="' + url + '" style="max-width:100%;border-radius:12px" alt="">';
          else if (isVid) box.innerHTML = '<video src="' + url + '" controls playsinline style="max-width:100%;border-radius:12px"></video>';
          else if (isAud) box.innerHTML = '<audio src="' + url + '" controls style="width:100%"></audio>';
          else box.innerHTML = '<div style="padding:28px 0">' + STJ.icon('doc', 40) + '</div>' +
            '<div class="tiny dim">这种格式无法在浏览器里预览，请下载后查看</div>';
        });
        root.addEventListener('click', function (e) {
          if (!e.target.closest('[data-dl]')) return;
          R.attachmentBlob(rec.id).then(function (b) {
            if (!b) { UI.toast('文件内容缺失', 'err'); return; }
            U.download(b, rec.name || ('attachment-' + rec.id));
          });
        });
      }
    };
  };

  STJ.tripSummaryUI = { open: function (trip) { STJ.router.go('trip/' + trip.id + '/summary'); }, load: load, objective: objective };
})(window);
