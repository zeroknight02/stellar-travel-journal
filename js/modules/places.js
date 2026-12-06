/* ============================================================================
   modules/places.js · 地点资料库
   说明书第九章：地点分类、地点字段、收藏管理、复用规则（主档案只存「这个地方怎样」）。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  var filter = { cat: 'all', q: '', fav: false };

  function catTone(cat) {
    return ({
      '景点': 'ice', '博物馆': 'accent', '历史建筑': 'accent', '自然景观': 'ok',
      '公园': 'ok', '商场': 'warn', '市集': 'warn', '餐厅': 'gold',
      '咖啡馆': 'gold', '酒店': 'primary', '民宿': 'primary', '交通站点': 'muted',
      '机场': 'muted', '火车站': 'muted', '码头': 'muted', '徒步路线': 'ok', '其他': 'muted'
    })[cat] || 'muted';
  }

  /* 首图：每个地点取第一张图片附件作为封面（说明书 9.2「图片多张，首图为封面」） */
  function firstPhotoMap() {
    var map = {};
    R.filter('attachments', function (a) {
      return a.ownerType === 'places' && /^image\//.test(a.type || '');
    }).forEach(function (a) {
      if (!map[a.ownerId]) map[a.ownerId] = a.id;
    });
    return map;
  }

  function photoIdsOf(placeId) {
    return R.filter('attachments', function (a) {
      return a.ownerType === 'places' && a.ownerId === placeId && /^image\//.test(a.type || '');
    }).map(function (a) { return a.id; });
  }

  function catIcon(cat) {
    return ({
      '景点': 'pin', '博物馆': 'book', '历史建筑': 'archive', '自然景观': 'globe',
      '公园': 'globe', '商场': 'wallet', '市集': 'wallet', '餐厅': 'scissors',
      '咖啡馆': 'scissors', '酒店': 'bed', '民宿': 'bed', '交通站点': 'train',
      '机场': 'plane', '火车站': 'train', '码头': 'route', '徒步路线': 'footprint', '其他': 'pin'
    })[cat] || 'pin';
  }

  /* ---------------- 表单 ---------------- */
  function fields() {
    return [
      { key: 'name', label: '名称', required: true, span: 2, placeholder: '中文名，必要可加原文名' },
      { key: 'category', label: '分类', type: 'select', options: E.placeCat },
      { key: 'country', label: '国家或地区', placeholder: '如：日本' },
      { key: 'city', label: '城市', placeholder: '如：京都' },
      { key: 'address', label: '详细地址', span: 2 },
      { key: 'lat', label: '纬度', type: 'number', step: 'any', placeholder: '如 35.0116' },
      { key: 'lng', label: '经度', type: 'number', step: 'any', placeholder: '如 135.7681' },
      { key: 'phone', label: '联系电话', type: 'tel' },
      { key: 'website', label: '官方网站', placeholder: 'https://' },
      { key: 'hours', label: '开放时间', span: 2, placeholder: '如 09:00-17:00，支持分段说明' },
      { key: 'freeEntry', label: '门票免费', type: 'switch' },
      { key: 'ticketMinor', label: '门票价格', type: 'money', currencyKey: 'ticketCurrency', visible: function (v) { return !v.freeEntry; } },
      { key: 'duration', label: '推荐游玩时长', placeholder: '如 2 小时' },
      { key: 'rating', label: '个人评分', type: 'rating' },
      { key: 'transport', label: '交通说明', span: 2, placeholder: '怎么去，坐什么车' },
      { key: 'sourceUrl', label: '来源链接', span: 2, placeholder: '信息从哪来' },
      { key: 'tags', label: '标签', type: 'tags', span: 2 },
      { key: 'note', label: '个人备注', type: 'textarea', span: 2, rows: 2, placeholder: '注意事项、小贴士' }
    ];
  }

  function openForm(place) {
    var isNew = !place;
    var sh = STJ.form.open({
      title: isNew ? '新增地点' : '编辑地点',
      fields: fields(),
      value: place ? Object.assign({}, place) : {
        category: '景点', freeEntry: false, rating: 0,
        ticketCurrency: STJ.currency.base(), tags: []
      },
      submitText: isNew ? '保存' : '保存',
      onDelete: isNew ? null : function (s) {
        s.close();
        var used = R.all('itinerary').filter(function (i) { return i.placeId === place.id; });
        var msg = used.length
          ? '有 ' + used.length + ' 条行程引用了这个地点。删除后行程本身保留，只是解除关联。'
          : '确定删除「' + place.name + '」？会进入回收站，可恢复。';
        UI.confirm(msg, { danger: true, okText: '删除' }).then(function (ok) {
          if (!ok) return;
          R.remove('places', place.id, { undoLabel: '删除地点' }).then(function () {
            UI.toast('已删除');
            STJ.router.go('places');
          });
        });
      },
      extraHtml: place ? STJ.attach.listHtml('places', place.id, { label: '已有图片' }) : '',
      onSubmit: function (v, files) {
        var rec = Object.assign({}, place || {}, {
          name: v.name.trim(),
          category: v.category || '其他',
          country: v.country || '',
          city: v.city || '',
          address: v.address || '',
          lat: v.lat === '' || v.lat == null ? null : Number(v.lat),
          lng: v.lng === '' || v.lng == null ? null : Number(v.lng),
          phone: v.phone || '',
          website: v.website || '',
          hours: v.hours || '',
          freeEntry: !!v.freeEntry,
          ticketMinor: Number(v.ticketMinor) || 0,
          ticketCurrency: v.ticketCurrency || 'CNY',
          duration: v.duration || '',
          rating: Number(v.rating) || 0,
          transport: v.transport || '',
          sourceUrl: v.sourceUrl || '',
          tags: v.tags || [],
          note: v.note || ''
        });
        if (!rec.id) { rec.id = U.uid('pl'); rec.favorite = false; rec.createdAt = Date.now(); }
        return R.save('places', rec, { undoLabel: isNew ? '新增地点' : '编辑地点' }).then(function () {
          return STJ.attach.saveFiles('places', rec.id, files && files.files, 'image');
        }).then(function () {
          UI.toast(isNew ? '地点已保存' : '已保存');
          STJ.router.render();
        });
      }
    });
    return sh;
  }

  /* ---------------- 卡片 ---------------- */
  function placeCard(p, opt) {
    opt = opt || {};
    var thumb = opt.photoId
      ? '<span class="item-thumb"><img data-photo="' + U.attr(opt.photoId) + '" alt="" loading="lazy"></span>'
      : '<span class="item-ico" data-tone="' + catTone(p.category) + '">' + STJ.icon(catIcon(p.category), 19) + '</span>';
    return '<div class="item" data-place="' + U.attr(p.id) + '">' +
      thumb +
      '<span class="item-main">' +
      '<span class="item-title">' + U.esc(p.name) +
      (p.favorite ? ' <span style="color:var(--gold)">' + STJ.icon('star', 12) + '</span>' : '') + '</span>' +
      '<span class="item-sub">' +
      '<span>' + U.esc(p.category) + '</span>' +
      (p.city ? '<span>· ' + U.esc(p.country ? p.country + ' ' + p.city : p.city) + '</span>' : '') +
      (p.duration ? '<span>· ' + U.esc(p.duration) + '</span>' : '') +
      (p.freeEntry ? '<span>· 免费</span>' : (p.ticketMinor ? '<span>· ' + U.fmtMinor(p.ticketMinor, p.ticketCurrency) + '</span>' : '')) +
      '</span></span>' +
      (p.rating ? '<span class="item-side gold tiny">' + p.rating + '.0</span>' : '') +
      '</div>';
  }

  /* ---------------- 列表页 ---------------- */
  STJ.pages.places = function (ctx) {
    if (ctx.params.id) return detail(ctx.params.id);

    var all = R.all('places');
    var list = all.slice();
    if (filter.cat !== 'all') list = list.filter(function (p) { return p.category === filter.cat; });
    if (filter.fav) list = list.filter(function (p) { return p.favorite; });
    if (filter.q) {
      var q = filter.q.toLowerCase();
      list = list.filter(function (p) {
        return (p.name + ' ' + p.city + ' ' + p.country + ' ' + p.note).toLowerCase().indexOf(q) >= 0;
      });
    }

    var photos = firstPhotoMap();
    var groups = U.groupBy(list, function (p) { return p.city || '未分类城市'; });
    var cities = Object.keys(groups).sort();

    var html = '<div class="page">' +
      '<div class="page-head"><h1>地点资料库</h1><p>' + all.length + ' 个地点，可以跨旅行复用</p></div>' +
      '<div class="input-row mb12">' +
      '<input class="input" id="placeSearch" placeholder="搜索名称、城市或备注" value="' + U.attr(filter.q) + '">' +
      '<button class="btn icon" data-act="new" aria-label="新增地点">' + STJ.icon('plus', 18) + '</button></div>' +
      '<div class="hscroll mb12">' +
      '<button class="chip' + (filter.cat === 'all' && !filter.fav ? ' on' : '') + '" data-cat="all">全部</button>' +
      '<button class="chip' + (filter.fav ? ' on' : '') + '" data-fav>收藏' + STJ.icon('star', 12) + '</button>' +
      E.placeCat.map(function (c) {
        return '<button class="chip' + (filter.cat === c ? ' on' : '') + '" data-cat="' + U.attr(c) + '">' + c + '</button>';
      }).join('') + '</div>' +
      (list.length ? cities.map(function (city) {
        var open = U.prefGet('pl_city_' + city, '1') !== '0';
        return '<div class="mb12"><button class="grp-head" data-pl-city="' + U.attr(city) + '">' +
          '<span class="gh-name">' + U.esc(city) + '</span>' +
          '<span class="gh-n">' + groups[city].length + ' 个</span>' +
          '<span class="chev' + (open ? ' up' : '') + '">' + STJ.icon('chev', 15) + '</span></button>' +
          '<div style="display:' + (open ? 'block' : 'none') + '">' +
          groups[city].map(function (p) {
            return placeCard(p, { photoId: photos[p.id] });
          }).join('') + '</div></div>';
      }).join('') : UI.empty({
        icon: 'pin', title: all.length ? '没有符合条件的地点' : '还没有收藏任何地点',
        text: all.length ? '换个分类或清空搜索试试。' : '把想去的餐厅、想住的酒店先存进来，规划行程时直接挑。',
        actions: [{ label: '新增地点', icon: 'plus', cls: 'primary', onClick: function () { openForm(null); } }]
      })) +
      '<div style="height:30px"></div></div>';

    return {
      title: '地点资料库', back: true, html: html,
      actions: '<button class="tb-btn" data-go-dest aria-label="目的地资料">' + STJ.icon('globe', 19) + '</button>',
      mount: function (root) {
        var input = root.querySelector('#placeSearch');
        if (input) input.addEventListener('input', U.debounce(function () {
          filter.q = input.value.trim();
          STJ.router.render();
          var again = document.getElementById('placeSearch');
          if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
        }, 280));

        root.querySelectorAll('[data-photo]').forEach(function (img) {
          R.attachmentUrl(img.getAttribute('data-photo')).then(function (u) { if (u) img.src = u; });
        });

        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-go-dest]')) { STJ.router.go('destinations'); return; }

          var gh = e.target.closest('[data-pl-city]');
          if (gh) {
            var city = gh.getAttribute('data-pl-city');
            var open = U.prefGet('pl_city_' + city, '1') !== '0';
            U.pref('pl_city_' + city, open ? '0' : '1');
            STJ.router.render();
            return;
          }

          var c = e.target.closest('[data-cat]');
          if (c) { filter.cat = c.getAttribute('data-cat'); filter.fav = false; STJ.router.render(); return; }
          if (e.target.closest('[data-fav]')) { filter.fav = !filter.fav; filter.cat = 'all'; STJ.router.render(); return; }
          if (e.target.closest('[data-act="new"]')) { openForm(null); return; }

          var card = e.target.closest('[data-place]');
          if (card) { STJ.router.go('places/' + card.getAttribute('data-place')); return; }
        });
      }
    };
  };

  /* ---------------- 详情 ----------------
     说明书 9.4：主档案只保存「这个地方本身是什么样」，
     每次旅行的访问日期、实际消费、体验评价必须独立记录，不写回主档案。 */
  function detail(id) {
    var p = R.get('places', id);
    if (!p) {
      return { title: '地点不存在', html: '<div class="page">' + UI.empty({ icon: 'alert', title: '找不到这个地点', text: '它可能已被删除。' }) + '</div>' };
    }
    var used = R.all('itinerary').filter(function (i) { return i.placeId === p.id; });
    var visits = {};
    used.forEach(function (i) {
      var t = R.get('trips', i.tripId);
      if (!t) return;
      visits[t.id] = visits[t.id] || { trip: t, dates: [] };
      visits[t.id].dates.push(i.date);
    });

    var photos = photoIdsOf(p.id);
    var html = '<div class="page">' +
      '<div class="card">' +
      '<div class="row top" style="gap:10px">' +
      '<span class="item-ico" data-tone="' + catTone(p.category) + '" style="width:46px;height:46px">' +
      STJ.icon(catIcon(p.category), 22) + '</span>' +
      '<div class="grow"><h2 style="font-size:19px">' + U.esc(p.name) + '</h2>' +
      '<div class="small muted mt4">' + U.esc(p.category) +
      (p.city ? ' · ' + U.esc(p.country ? p.country + ' ' + p.city : p.city) : '') + '</div></div>' +
      '<button class="btn sm ghost" data-fav-toggle aria-label="收藏">' +
      STJ.icon('star', 18) + '</button></div>' +
      (p.rating ? '<div class="row mt8" style="gap:3px;color:var(--gold)">' +
        Array.from({ length: 5 }).map(function (_, i) {
          return '<span style="opacity:' + (i < p.rating ? 1 : .25) + '">' + STJ.icon('star', 14) + '</span>';
        }).join('') + '</div>' : '') +
      '</div>' +

      (photos.length ? '<div class="photo-strip mt12" data-strip>' + photos.map(function (id) {
        return '<img data-photo="' + U.attr(id) + '" alt="" loading="lazy">';
      }).join('') + '</div>' : '') +

      '<div class="card mt12"><dl>' +
      kv('地址', p.address) + kv('开放时间', p.hours) +
      kv('门票', p.freeEntry ? '免费' : (p.ticketMinor ? U.fmtMinor(p.ticketMinor, p.ticketCurrency) : '')) +
      kv('推荐时长', p.duration) + kv('电话', p.phone, 'tel') +
      kv('网站', p.website, 'url') + kv('交通', p.transport) +
      kv('来源', p.sourceUrl, 'url') + kv('标签', (p.tags || []).join('、')) +
      kv('备注', p.note) +
      (p.lat != null ? kv('坐标', p.lat + ', ' + p.lng) : '') +
      '</dl></div>' +

      '<div class="section">' + UI.sectionHead('到访记录',
        '<button class="btn xs soft" data-add-to-trip>加入旅行</button>') +
        (Object.keys(visits).length ? '<div class="card tight">' + Object.keys(visits).map(function (k) {
          var v = visits[k];
          return '<button class="list-row" data-open-trip="' + U.attr(k) + '">' +
            '<span class="lr-ico" data-tone="' + A.statusTone(A.liveStatus(v.trip)) + '">' + STJ.icon('flag', 17) + '</span>' +
            '<span class="lr-name nowrap">' + U.esc(v.trip.title) + '</span>' +
            '<span class="lr-val">' + v.dates.length + ' 次</span></button>';
        }).join('') + '</div>' : '<div class="card flat"><div class="tiny dim">还没有在任何行程里用过这个地点。</div></div>') +
        '</div>' +

      '<div class="row mt16" style="gap:8px">' +
      '<button class="btn block" data-nav>' + STJ.icon('map', 16) + '地图导航</button>' +
      '<button class="btn primary block" data-edit>' + STJ.icon('edit', 16) + '编辑</button></div>' +
      '<div style="height:30px"></div></div>';

    function kv(label, val, type) {
      if (!val) return '';
      var body = val;
      if (type === 'url' && /^https?:/.test(val)) {
        body = '<a href="' + U.attr(val) + '" target="_blank" rel="noopener">' + U.esc(val) + '</a>';
      } else if (type === 'tel') {
        body = '<a href="tel:' + U.attr(val) + '">' + U.esc(val) + '</a>';
      } else {
        body = U.esc(val);
      }
      return '<div class="kv"><dt>' + label + '</dt><dd>' + body + '</dd></div>';
    }

    return {
      title: p.name, back: true, html: html,
      actions: '<button class="tb-btn" data-del aria-label="删除">' + STJ.icon('trash', 18) + '</button>',
      mount: function (root) {
        root.querySelectorAll('[data-photo]').forEach(function (img) {
          R.attachmentUrl(img.getAttribute('data-photo')).then(function (u) { if (u) img.src = u; });
        });
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-edit]')) { openForm(p); return; }
          if (e.target.closest('[data-fav-toggle]')) {
            p.favorite = !p.favorite;
            R.save('places', p, { undoLabel: '收藏地点' }).then(function () {
              UI.toast(p.favorite ? '已收藏' : '已取消收藏');
              STJ.router.render();
            });
            return;
          }
          if (e.target.closest('[data-del]')) {
            UI.confirm('删除「' + p.name + '」？会进入回收站。', { danger: true, okText: '删除' }).then(function (ok) {
              if (!ok) return;
              R.remove('places', p.id, { undoLabel: '删除地点' }).then(function () {
                UI.toast('已删除');
                STJ.router.go('places');
              });
            });
            return;
          }
          if (e.target.closest('[data-nav]')) {
            if (p.lat == null) { UI.toast('这个地点还没有坐标', 'warn'); return; }
            window.open('https://uri.amap.com/marker?position=' + p.lng + ',' + p.lat +
              '&name=' + encodeURIComponent(p.name) + '&callnative=1', '_blank', 'noopener');
            return;
          }
          if (e.target.closest('[data-add-to-trip]')) { addToTrip(p); return; }
          var ot = e.target.closest('[data-open-trip]');
          if (ot) STJ.router.go('trip/' + ot.getAttribute('data-open-trip'));
        });
      }
    };
  }

  /* 说明书 9.3：收藏可一键加入某次旅行的待排行程 */
  function addToTrip(p) {
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    if (!trips.length) { UI.toast('先建立一次旅行', 'warn'); STJ.pages.newTripForm(); return; }
    var html = '<p class="small muted">选择要加入的旅行，之后可以在行程里调整日期与时间。</p>' +
      '<div class="col mt12" style="gap:6px">' + trips.map(function (t) {
        return '<button class="list-row" data-pick="' + U.attr(t.id) + '">' +
          '<span class="lr-ico">' + STJ.icon('flag', 17) + '</span>' +
          '<span class="lr-name nowrap">' + U.esc(t.title) + '</span>' +
          '<span class="lr-val">' + U.fmtDate(t.startDate, 'md') + '</span></button>';
      }).join('') + '</div>';
    var sh = UI.sheet({ title: '加入旅行', body: html });
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pick]');
      if (!b) return;
      var trip = R.get('trips', b.getAttribute('data-pick'));
      sh.close();
      if (!trip) return;
      return R.save('itinerary', {
        id: U.uid('it'), tripId: trip.id, date: trip.startDate,
        order: (R.byTrip('itinerary', trip.id).length + 1) * 10,
        title: p.name, type: p.category === '餐厅' || p.category === '咖啡馆' ? '餐饮'
          : p.category === '酒店' || p.category === '民宿' ? '酒店'
            : p.category === '交通站点' || p.category === '机场' || p.category === '火车站' ? '交通' : '景点',
        startTime: '', endTime: '', placeId: p.id, placeName: p.name, address: p.address,
        lat: p.lat, lng: p.lng, city: p.city, estCost: p.freeEntry ? 0 : (p.ticketMinor || 0),
        currency: p.ticketCurrency || 'CNY', status: '未开始', notes: '', bookingStatus: '未预约'
      }, { undoLabel: '加入行程' }).then(function () {
        UI.toast('已加入「' + trip.title + '」的待排行程');
      });
    });
  }

  STJ.placesUI = {
    create: function () { return openForm(null); },
    edit: openForm, card: placeCard, catTone: catTone, catIcon: catIcon, addToTrip: addToTrip
  };
})(window);
