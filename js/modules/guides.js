/* ============================================================================
   modules/guides.js · 攻略知识库
   说明书第十八章：
     18.1 每条资料含标题/分类/目的地/来源/原始链接/正文或摘要/附件/收藏时间/核对时间/备注
     18.3 只保存 URL 不等于离线可读，界面必须说清楚
     18.4 知识沉淀：可从已完成旅行沉淀经验，规划新旅行时按目的地推荐历史经验
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, E = STJ.schema.ENUM;

  var filter = { cat: 'all', q: '', dest: '' };

  function fields() {
    return [
      { key: 'title', label: '标题', required: true, span: 2 },
      { key: 'category', label: '分类', type: 'select', options: E.guideCat },
      { key: 'destinationId', label: '所属目的地', type: 'select', options: [{ value: '', label: '不指定' }].concat(
        R.all('destinations').map(function (d) { return { value: d.id, label: d.name }; })
      ) },
      { key: 'source', label: '来源', placeholder: '小红书 / 官网 / 朋友推荐' },
      { key: 'url', label: '原始链接', placeholder: 'https://' },
      { key: 'summary', label: '摘要', type: 'textarea', span: 2, rows: 2 },
      { key: 'body', label: '正文 / 笔记', type: 'textarea', span: 2, rows: 6 },
      { key: 'files', label: '图片（可多张）', type: 'file', multiple: true, accept: 'image/*', span: 2 },
      { key: 'tags', label: '标签', type: 'tags', span: 2 },
      { key: 'verifiedAt', label: '最近核对日期', type: 'date' },
      { key: 'note', label: '备注', type: 'textarea', span: 2, rows: 2 }
    ];
  }

  function openForm(rec) {
    var isNew = !rec;
    STJ.form.open({
      title: isNew ? '新增资料' : '编辑资料',
      fields: fields(),
      value: rec ? Object.assign({}, rec) : { category: '目的地攻略', verifiedAt: U.todayStr() },
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('guides', rec.id, { undoLabel: '删除资料' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      extraHtml: rec ? STJ.attach.listHtml('guides', rec.id, { label: '已有图片与附件' }) : '',
      onSubmit: function (v, files) {
        var out = Object.assign({}, rec || {}, {
          title: v.title.trim(), category: v.category || '其他',
          destinationId: v.destinationId || '', source: v.source || '', url: v.url || '',
          summary: v.summary || '', body: v.body || '', tags: v.tags || [],
          verifiedAt: v.verifiedAt || '', note: v.note || ''
        });
        if (!out.id) { out.id = U.uid('gd'); out.createdAt = Date.now(); }
        return R.save('guides', out, { undoLabel: isNew ? '新增资料' : '编辑资料' }).then(function () {
          return STJ.attach.saveFiles('guides', out.id, files && files.files, 'image');
        }).then(function () {
          UI.toast('已保存'); STJ.router.render();
        });
      }
    });
  }

  function thumbOf(g) {
    var list = R.filter('attachments', function (a) {
      return a.ownerType === 'guides' && a.ownerId === g.id && STJ.attach.isImage(a);
    });
    return list.length ? list[U.hash(g.id) % list.length] : null;
  }

  function card(g) {
    var th = thumbOf(g);
    return '<div class="item" data-guide="' + U.attr(g.id) + '">' +
      (th ? '<span class="g-thumb" data-g-thumb="' + U.attr(th.id) + '"></span>'
        : '<span class="item-ico" data-tone="ok">' + STJ.icon('book', 19) + '</span>') +
      '<span class="item-main">' +
      '<span class="item-title">' + U.esc(g.title) + '</span>' +
      '<span class="item-sub"><span>' + U.esc(g.category) + '</span>' +
      (g.source ? '<span>· ' + U.esc(g.source) + '</span>' : '') +
      (g.verifiedAt ? '<span>· 核对 ' + U.fmtDate(g.verifiedAt, 'md') + '</span>' : '') +
      '</span></span></div>';
  }

  /* ---------------- 详情 ---------------- */
  function detail(g) {
    var dest = g.destinationId ? R.get('destinations', g.destinationId) : null;
    var html = '<div class="card">' +
      '<h3 style="font-size:17px">' + U.esc(g.title) + '</h3>' +
      '<div class="tiny dim mt4">' + U.esc(g.category) +
      (dest ? ' · ' + U.esc(dest.name) : '') +
      (g.source ? ' · ' + U.esc(g.source) : '') + '</div>' +
      (g.summary ? '<p class="small muted mt12">' + U.esc(g.summary) + '</p>' : '') +
      (g.body ? '<div class="mt12" style="white-space:pre-wrap;font-size:14px;line-height:1.8">' +
        U.esc(g.body) + '</div>' : '') +
      ((g.tags || []).length ? '<div class="row wrap mt12" style="gap:6px">' +
        g.tags.map(function (t) { return '<span class="tag">' + U.esc(t) + '</span>'; }).join('') + '</div>' : '') +
      '</div>' +
      (g.note ? '<div class="card mt12"><div class="tiny dim">备注</div>' +
        '<p class="small mt4">' + U.esc(g.note) + '</p></div>' : '') +
      (g.url ? '<div class="note mt12">' + STJ.icon('info', 16) +
        '<div>原始链接需要联网才能打开。<b>只保存网址不等于离线可读</b>——' +
        '想离线看，把关键内容复制到上面的「正文」里。</div></div>' +
        '<a class="btn block mt8" href="' + U.attr(g.url) + '" target="_blank" rel="noopener">' +
        STJ.icon('share', 16) + '打开原始链接</a>' : '') +
      (g.verifiedAt && U.diffDays(g.verifiedAt, U.todayStr()) > 180
        ? '<div class="note warn mt12">' + STJ.icon('alert', 16) +
        '<div>这条资料已经很久没核对了，信息可能已变化。</div></div>' : '');

    UI.sheet({
      title: '资料详情', body: html,
      footer: [
        { label: '删除', cls: 'danger', icon: 'trash', onClick: function (b, s) {
          s.close();
          R.remove('guides', g.id, { undoLabel: '删除资料' }).then(function () {
            UI.toast('已删除'); STJ.router.render();
          });
        } },
        { label: '编辑', cls: 'primary', icon: 'edit', onClick: function (b, s) { s.close(); openForm(g); } }
      ]
    });
  }

  /* ---------------- 页面 ---------------- */
  STJ.pages.guides = function (ctx) {
    var fromTrip = ctx && ctx.query ? ctx.query.from : '';
    var all = R.all('guides').filter(function (g) {
      return !fromTrip || !g.tripId || g.tripId === fromTrip;
    });
    var list = all.slice();
    if (filter.cat !== 'all') list = list.filter(function (g) { return g.category === filter.cat; });
    if (filter.q) {
      var q = filter.q.toLowerCase();
      list = list.filter(function (g) {
        return (g.title + ' ' + g.summary + ' ' + g.body + ' ' + (g.tags || []).join(' '))
          .toLowerCase().indexOf(q) >= 0;
      });
    }
    list.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>' + (fromTrip ? '旅行资料' : '攻略知识库') + '</h1><p>' + all.length + ' 条资料</p></div>' +
      '<div class="input-row mb12">' +
      '<input class="input" id="gSearch" placeholder="搜索标题、正文或标签" value="' + U.attr(filter.q) + '">' +
      '<button class="btn icon" data-add aria-label="新增">' + STJ.icon('plus', 18) + '</button></div>' +
      '<div class="hscroll mb12">' +
      '<button class="chip' + (filter.cat === 'all' ? ' on' : '') + '" data-cat="all">全部</button>' +
      E.guideCat.map(function (c) {
        return '<button class="chip' + (filter.cat === c ? ' on' : '') + '" data-cat="' + U.attr(c) + '">' + c + '</button>';
      }).join('') + '</div>' +
      (list.length ? '<div class="col" style="gap:8px">' + list.map(card).join('') + '</div>'
        : UI.empty({
          icon: 'book', title: all.length ? '没有符合条件的资料' : '还没有收藏攻略',
          text: all.length ? '换个关键词或分类试试。' : '把有用的攻略、餐厅推荐、交通经验存进来，下次规划直接翻。',
          actions: [{ label: '新增资料', icon: 'plus', cls: 'primary', onClick: function () { openForm(null); } }]
        })) +
      '<div style="height:70px"></div></div>';

    return {
      title: fromTrip ? '旅行资料' : '攻略知识库', back: true, html: html,
      actions: '<button class="tb-btn" data-add aria-label="新增">' + STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        root.querySelectorAll('[data-g-thumb]').forEach(function (el) {
          R.attachmentUrl(el.getAttribute('data-g-thumb')).then(function (u) {
            if (u) el.innerHTML = '<img src="' + u + '" alt="" loading="lazy">';
          });
        });
        var inp = root.querySelector('#gSearch');
        if (inp) inp.addEventListener('input', U.debounce(function () {
          filter.q = inp.value.trim();
          STJ.router.render();
          var again = document.getElementById('gSearch');
          if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
        }, 280));

        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-add]')) { openForm(null); return; }
          var c = e.target.closest('[data-cat]');
          if (c) { filter.cat = c.getAttribute('data-cat'); STJ.router.render(); return; }
          var g = e.target.closest('[data-guide]');
          if (g) {
            var rec = R.get('guides', g.getAttribute('data-guide'));
            if (rec) detail(rec);
          }
        });
      }
    };
  };

  /* 规划新旅行时按目的地推荐历史经验（18.4） */
  function recommendFor(destName) {
    if (!destName) return [];
    var q = String(destName).toLowerCase();
    return R.all('guides').filter(function (g) {
      var dest = g.destinationId ? R.get('destinations', g.destinationId) : null;
      var text = (g.title + ' ' + g.summary + ' ' + (g.tags || []).join(' ') + ' ' + (dest ? dest.name : '')).toLowerCase();
      return text.indexOf(q) >= 0;
    }).slice(0, 5);
  }

  STJ.guidesUI = { openForm: openForm, detail: detail, card: card, recommendFor: recommendFor };
})(window);
