/* ============================================================================
   router.js · 哈希路由
   说明书 6.3：页面层级控制在三层以内（一级列表 → 二级详情 → 三级编辑）。
   使用 hash 路由，浏览器与 iOS 侧滑返回都能正常工作。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util;

  var routes = [];          // {pattern, keys, name}
  var pages = STJ.pages = STJ.pages || {};
  var current = null;       // {name, params, path}

  var lastPath = null;

  /* 应用内返回栈：只记录本应用自己的跳转。
     不直接用浏览器历史返回——浏览器历史里可能有应用外的页面，
     history.back() 会把用户带出应用，而且直接打开链接时历史为空。 */
  var navStack = [];

  /**
   * 注册路由。pattern 形如 'trip/:id/:section?'，可选段以 ? 结尾。
   */
  /**
   * 注册路由。pattern 形如 'trip/:id/:section?'，可选段以 ? 结尾。
   * 注意：parse() 给出的 path 不带前导斜杠，这里的分段正则最后才拼上 '\/'
   * 作为分隔符，首段不加，避免 'home' 匹配不上 '\/home'。
   */
  function route(pattern, name) {
    var keys = [];
    var parts = pattern.split('/').filter(Boolean);
    var re = '^';
    parts.forEach(function (seg, i) {
      var lead = i === 0 ? '' : '\\/';
      if (seg.charAt(0) === ':') {
        var optional = seg.slice(-1) === '?';
        var key = seg.replace(/^:/, '').replace(/\?$/, '');
        keys.push({ key: key, optional: optional });
        re += optional ? '(?:\\/([^\\/]+))?' : lead + '([^\\/]+)';
      } else {
        re += lead + seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }
    });
    re += '$';
    routes.push({ re: new RegExp(re), keys: keys, name: name, pattern: pattern });
  }

  function parse(hash) {
    var raw = String(hash || '').replace(/^#\/?/, '');
    var qi = raw.indexOf('?');
    var query = {};
    if (qi >= 0) {
      raw.slice(qi + 1).split('&').forEach(function (kv) {
        if (!kv) return;
        var p = kv.split('=');
        query[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
      });
      raw = raw.slice(0, qi);
    }
    var segs = raw.split('/').filter(function (s) { return s !== ''; });
    var path = segs.join('/');
    if (!path) return { name: 'home', params: {}, path: 'home', query: query };

    for (var i = 0; i < routes.length; i++) {
      var r = routes[i];
      var m = r.re.exec(path);
      if (m) {
        var params = {};
        r.keys.forEach(function (k, idx) {
          if (m[idx + 1] != null) params[k.key] = decodeURIComponent(m[idx + 1]);
        });
        return { name: r.name, params: params, path: path, query: query };
      }
    }
    return { name: 'notfound', params: { path: path }, path: path, query: query };
  }

  /* ---------------- 导航 ---------------- */
  function go(path, opt) {
    opt = opt || {};
    var hash = path.indexOf('#') === 0 ? path : '#/' + String(path).replace(/^\//, '');
    var prev = location.hash || '#/home';
    if (opt.replace) {
      history.replaceState({}, '', hash);
    } else {
      if (hash === prev) { render(); return; }
      history.pushState({}, '', hash);
      navStack.push(prev);
      if (navStack.length > 60) navStack.shift();
    }
    render();
  }

  function replace(path) { go(path, { replace: true }); }

  /* 一级功能主界面：返回即回到首页（用户的层级约定）。
     这些页面不再“原路退回”，因为它们本身就是各功能区的入口层。 */
  var FEATURE_MAINS = ['places', 'destinations', 'guides', 'photos', 'templates', 'safety',
    'phrasebook', 'inspiration', 'documents', 'checkins', 'journalbook', 'memories', 'starmap',
    'ai', 'tools', 'expenses', 'bookings', 'todos', 'stats', 'archive', 'search', 'recycle',
    'backup', 'settings', 'about'];

  /* 资料库子页 / 我的子页：返回各自的主界面，而不是首页（v62 用户指定） */
  var LIBRARY_PAGES = ['places', 'destinations', 'safety', 'guides', 'photos',
    'phrasebook', 'inspiration', 'templates', 'documents'];
  var MY_PAGES = ['stats', 'starmap', 'archive', 'recycle', 'ai', 'tools', 'backup', 'settings', 'about'];

  /**
   * 返回目标（固定层级，不依赖跳转路径）：
   * · 旅行的分区页 / 带 tripId 的页面 → 回到该旅行详情；
   * · 列表里的详情页 → 回到它的列表主界面；
   * · 一级功能主界面 → 回到首页；
   * · 其余（旅行详情、日记详情、附件查看等）→ 用应用内栈按来源返回。
   */
  function backTarget(ctx) {
    if (!ctx) return null;
    var n = ctx.name, prm = ctx.params || {};
    if (n === 'trip' && prm.section) return 'trip/' + prm.id;
    if (prm.tripId && n !== 'itinerary') return 'trip/' + prm.tripId;
    if (n === 'guides' && ctx.query && ctx.query.from) return 'trip/' + ctx.query.from;
    if (n === 'places' && prm.id) return 'places';
    if (n === 'destinations' && prm.id) return 'destinations';
    if (n === 'guides' && prm.id) return 'guides';
    if (n === 'album') return 'stats';
    if (LIBRARY_PAGES.indexOf(n) >= 0) return 'library';
    if (MY_PAGES.indexOf(n) >= 0) return 'me';
    if (FEATURE_MAINS.indexOf(n) >= 0) return 'home';
    return null;
  }

  /**
   * 回到固定层级时同步栈：截断到目标页那一步，
   * 这样「回到上级」之后再按返回，仍然能回到上级的上一页，
   * 而不是一路掉回首页（用户反馈的“该回上个页面的却回了首页”）。
   */
  function trimTo(target) {
    var want = '#/' + String(target).replace(/^#\/?/, '');
    for (var i = navStack.length - 1; i >= 0; i--) {
      if (navStack[i] === want) { navStack = navStack.slice(0, i); return; }
    }
    navStack = [];
  }

  function back() {
    var to = backTarget(current);
    if (to) {
      trimTo(to);
      go(to, { replace: true });
      return;
    }
    if (navStack.length) {
      go(navStack.pop(), { replace: true });
      return;
    }
    go('home', { replace: true });
  }

  /* ---------------- 渲染 ---------------- */
  var mounted = [];
  /* 渲染后的钩子：用于异步填充图片地址、懒加载地图等（模块只需注册一次） */
  var afterRenderFns = [];
  function afterRender(fn) { if (typeof fn === 'function') afterRenderFns.push(fn); }
  function cleanup() {
    mounted.forEach(function (fn) { try { fn(); } catch (e) { } });
    mounted = [];
  }
  function onUnmount(fn) { mounted.push(fn); }

  function render() {
    var ctx = parse(location.hash);
    var page = pages[ctx.name];
    if (!page) {
      var nf = pages.notfound || pages.home;
      if (!nf) return;
      page = nf;
    }
    current = ctx;

    // 记录滚动位置
    if (lastPath) {
      var app = document.getElementById('app');
      if (app) STJ.ui.rememberScroll(lastPath);
    }

    cleanup();

    /* 每次渲染都换一个新的 #app 节点：
       页面 mount 里的 addEventListener 会随旧节点一起销毁，
       否则上一页的事件处理会累积到下一页（点击串页）。 */
    var appOld = document.getElementById('app');
    var app = appOld.cloneNode(false);
    appOld.parentNode.replaceChild(app, appOld);

    var out;
    try {
      out = page(ctx);
    } catch (e) {
      console.error('[星轨绘卷] 页面渲染失败：' + ctx.name, e);
      out = {
        title: '出错了',
        html: '<div class="page"><div class="card">' +
          STJ.ui.note('这个页面渲染失败：<b>' + U.esc(e.message || String(e)) + '</b><br>你的数据没有被改动。', 'err') +
          '<button class="btn primary block mt12" onclick="STJ.router.go(\'home\')">回到首页</button></div></div>'
      };
    }
    if (out == null) out = { html: '' };
    if (typeof out === 'string') out = { html: out };

    renderChrome(out);
    app.innerHTML = out.html;
    app.setAttribute('data-page', ctx.name);

    if (out.mount) {
      try { out.mount(app, ctx); } catch (e) {
        console.error('[星轨献卷] 页面挂载失败：' + ctx.name, e);
        STJ.ui.toast('页面加载异常：' + e.message, 'err', 5000);
      }
    }

    renderTabbar(ctx);
    renderSidenav(ctx);

    // 滚动
    if (out.keepScroll && lastPath) {
      STJ.ui.restoreScroll(lastPath);
    } else {
      window.scrollTo(0, 0);
    }
    lastPath = ctx.path;

    if (out.title) document.title = out.title + ' · 星轨绘卷';

    // 供其他模块读取当前上下文
    STJ.router.currentPage = ctx;

    /* 渲染后钩子（图片填充等异步工作） */
    afterRenderFns.forEach(function (fn) {
      try { fn(app, ctx); } catch (e) { console.error('[星轨绘卷] 渲染后钩子失败', e); }
    });
  }

  /* ---------------- 顶栏 ---------------- */
  var chrome = { title: '', sub: '', actions: '', back: true };

  function renderChrome(out) {
    chrome.title = out.title || '星轨绘卷';
    chrome.sub = out.subtitle || '';
    chrome.actions = out.actions || '';
    chrome.back = out.back !== false && current && current.name !== 'home' &&
      ['home', 'trips', 'itinerary', 'library', 'me'].indexOf(current.name) < 0;

    var bar = document.getElementById('topbar');
    if (!bar) return;

    /* 一级页面用自己的大标题开头，顶栏只留操作按钮，避免标题重复 */
    if (out.bareTop) {
      bar.innerHTML = '<div class="topbar-in topbar-bare">' +
        '<div class="tb-acts">' + chrome.actions + '</div></div>';
      return;
    }

    /* 页面自带 .page-head 大标题时，顶栏不再重复标题，只保留返回与操作 */
    var hasOwnHead = typeof out.html === 'string' && out.html.indexOf('class="page-head"') >= 0;
    var showTitle = !hasOwnHead;

    bar.innerHTML = '<div class="topbar-in">' +
      (chrome.back ? '<button class="tb-back" data-back aria-label="返回">' + STJ.icon('back', 21) + '</button>' : '') +
      (showTitle ? '<div class="tb-title"><h1>' + U.esc(chrome.title) + '</h1>' +
        (chrome.sub ? '<div class="tb-sub">' + U.esc(chrome.sub) + '</div>' : '') + '</div>'
        : '<div class="tb-title"></div>') +
      '<div class="tb-acts">' + chrome.actions + '</div></div>';

    var b = bar.querySelector('[data-back]');
    if (b) b.onclick = function () { back(); };
  }

  /** 页面内部可动态改顶栏 */
  function setChrome(opt) {
    Object.assign(chrome, opt || {});
    var bar = document.getElementById('topbar');
    if (!bar) return;
    var h = bar.querySelector('.tb-title h1');
    var s = bar.querySelector('.tb-sub');
    if (h && opt.title) h.textContent = opt.title;
    if (s && opt.subtitle !== undefined) {
      if (opt.subtitle) s.textContent = opt.subtitle;
      else if (s.parentNode) s.parentNode.removeChild(s);
    }
    var a = bar.querySelector('.tb-acts');
    if (a && opt.actions !== undefined) a.innerHTML = opt.actions;
  }

  /* ---------------- 底部标签 ---------------- */
  var TABS = [
    { name: 'home', label: '首页', icon: 'home' },
    { name: 'trips', label: '我的旅行', icon: 'flag' },
    { name: 'itinerary', label: '行程', icon: 'calendar' },
    { name: 'library', label: '资料库', icon: 'library' },
    { name: 'me', label: '我的', icon: 'user' }
  ];

  var TAB_OF = {
    home: 'home', trips: 'trips', trip: 'trips', itinerary: 'itinerary', library: 'library',
    places: 'library', destinations: 'library', guides: 'library', photos: 'library',
    templates: 'library', safety: 'library', phrasebook: 'library', inspiration: 'library',
    me: 'me', settings: 'me', recycle: 'me', backup: 'me', stats: 'me', archive: 'me',
    tools: 'me', documents: 'me', checkins: 'me', journalbook: 'me', memories: 'me',
    starmap: 'me', ai: 'me', about: 'me', search: 'me'
  };

  function renderTabbar(ctx) {
    var bar = document.getElementById('tabbar');
    if (!bar) return;
    var active = TAB_OF[ctx.name] || '';
    bar.innerHTML = TABS.map(function (t) {
      return '<button class="tab' + (t.name === active ? ' on' : '') + '" data-tab="' + t.name + '">' +
        STJ.icon(t.icon, 22) + '<span>' + t.label + '</span></button>';
    }).join('');
    if (!bar.dataset.bound) {
      bar.dataset.bound = '1';
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('[data-tab]');
        if (!b) return;
        go(b.getAttribute('data-tab'));
      });
    }
  }

  /* ---------------- 侧栏 ---------------- */
  var SIDE = [
    {
      label: '旅行', items: [
        { name: 'home', label: '首页', icon: 'home' },
        { name: 'trips', label: '我的旅行', icon: 'flag' },
        { name: 'itinerary', label: '每日行程', icon: 'calendar' }
      ]
    },
    {
      label: '资料库', items: [
        { name: 'places', label: '地点', icon: 'pin' },
        { name: 'destinations', label: '目的地资料', icon: 'globe' },
        { name: 'guides', label: '攻略知识库', icon: 'book' },
        { name: 'photos', label: '照片与影像', icon: 'image' },
        { name: 'templates', label: '模板中心', icon: 'template' },
        { name: 'safety', label: '旅行安全', icon: 'shield' }
      ]
    },
    {
      label: '记录与分析', items: [
        { name: 'expenses', label: '费用总览', icon: 'wallet' },
        { name: 'bookings', label: '订单总览', icon: 'ticket' },
        { name: 'todos', label: '待办总览', icon: 'tasks' },
        { name: 'stats', label: '统计与足迹', icon: 'chart' },
        { name: 'archive', label: '旅行档案', icon: 'archive' }
      ]
    },
    {
      label: '系统', items: [
        { name: 'search', label: '全局搜索', icon: 'search' },
        { name: 'recycle', label: '回收站', icon: 'trash' },
        { name: 'backup', label: '备份与恢复', icon: 'backup' },
        { name: 'settings', label: '设置', icon: 'settings' }
      ]
    }
  ];

  function renderSidenav(ctx) {
    var nav = document.getElementById('sidenav');
    if (!nav) return;
    var active = TAB_OF[ctx.name] || ctx.name;
    var html = '<div class="sn-brand"><div class="sn-mark sn-mark-img">' +
      '<img src="./assets/images/brand.jpg" alt="星轨绘卷">' + '</div>' +
      '<div><div class="sn-name">星轨绘卷</div><div class="sn-en">STELLAR JOURNAL</div></div></div>';

    SIDE.forEach(function (g) {
      html += '<div class="sn-group"><div class="sn-label">' + g.label + '</div>' +
        g.items.map(function (it) {
          var on = (it.name === active) ||
            (it.name === 'trips' && ctx.name === 'trip');
          return '<button class="sn-item' + (on ? ' on' : '') + '" data-sn="' + it.name + '">' +
            STJ.icon(it.icon, 17) + '<span class="sn-n">' + it.label + '</span></button>';
        }).join('') + '</div>';
    });

    html += '<div class="sn-foot">' +
      '<button class="sn-item" data-sn="about">' + STJ.icon('info', 17) +
      '<span class="sn-n">关于与隐私</span></button></div>';

    nav.innerHTML = html;
    nav.onclick = function (e) {
      var b = e.target.closest('[data-sn]');
      if (b) go(b.getAttribute('data-sn'));
    };
  }

  /* ---------------- 顶栏按钮转发 ----------------
     页面把事件委托绑在 #app 上，而顶栏在 #app 之外。
     这里把顶栏按钮的点击重新派发到 #app，页面处理器就能接住。 */
  function bindChromeForward() {
    var bar = document.getElementById('topbar');
    if (!bar || bar.dataset.forward) return;
    bar.dataset.forward = '1';
    bar.addEventListener('click', function (e) {
      var btn = e.target.closest('button, a');
      if (!btn) return;
      var app = document.getElementById('app');
      if (!app) return;
      var clone;
      try {
        clone = new MouseEvent('click', { bubbles: true, cancelable: true, view: window, button: 0 });
        Object.defineProperty(clone, 'target', { value: btn, configurable: true });
        Object.defineProperty(clone, 'currentTarget', { value: bar, configurable: true });
      } catch (err) {
        return;
      }
      app.dispatchEvent(clone);
    });
  }

  /* ---------------- 启动 ---------------- */
  /* 浏览器物理返回（侧滑 / 后退键）：新地址等于栈顶说明是往回走，同步弹栈 */
  function onHashChange() {
    var h = location.hash || '#/home';
    if (navStack.length && navStack[navStack.length - 1] === h) navStack.pop();
    render();
  }

  function start() {
    bindChromeForward();
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onHashChange);

    // 路由表
    route('home', 'home');
    route('trips', 'trips');
    route('trip/:id/:section?', 'trip');
    route('itinerary/:tripId?', 'itinerary');
    route('library', 'library');
    route('me', 'me');
    route('places/:id?', 'places');
    route('destinations/:id?', 'destinations');
    route('guides/:id?', 'guides');
    route('photos/:tripId?', 'photos');
    route('templates', 'templates');
    route('safety/:tripId?', 'safety');
    route('phrasebook', 'phrasebook');
    route('inspiration', 'inspiration');
    route('documents', 'documents');
    route('checkins/:tripId?', 'checkins');
    route('journalbook/:tripId?', 'journalbook');
    route('memories/:tripId?', 'memories');
    route('starmap', 'starmap');
    route('ai/:tripId?', 'ai');
    route('tools', 'tools');
    route('expenses/:tripId?', 'expenses');
    route('bookings/:tripId?', 'bookings');
    route('todos/:tripId?', 'todos');
    route('stats', 'stats');
    route('album/:year?', 'album');
    route('archive', 'archive');
    route('diary/:id', 'diaryDetail');
    route('attachment/:id', 'attachmentView');
    route('search', 'search');
    route('recycle', 'recycle');
    route('backup', 'backup');
    route('settings', 'settings');
    route('about', 'about');

    if (!location.hash) {
      history.replaceState({}, '', '#/home');
    }
    render();
  }

  /* 未知路由：给出明确说明，而不是静默回退到首页 */
  pages.notfound = function (ctx) {
    return {
      title: '页面不存在',
      back: true,
      html: '<div class="page">' + STJ.ui.empty({
        icon: 'alert',
        title: '这个地址没有对应页面',
        text: '可能是版本升级后链接变了：' + (ctx.params && ctx.params.path ? '（' + ctx.params.path + '）' : ''),
        actions: [
          { label: '回到首页', cls: 'primary', onClick: function () { go('home', { replace: true }); } }
        ]
      }) + '</div>'
    };
  };

  STJ.router = {
    route: route, go: go, replace: replace, back: back, render: render, start: start,
    parse: parse, setChrome: setChrome, onUnmount: onUnmount, afterRender: afterRender,
    current: function () { return current; },
    TABS: TABS, TAB_OF: TAB_OF
  };
})(window);
