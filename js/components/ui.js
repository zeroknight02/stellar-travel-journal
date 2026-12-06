/* ============================================================================
   components/ui.js · 交互组件
   说明书 3.7：保存成功 / 失败 / 删除 / 导出都必须有明确反馈；
               不得出现无法关闭的弹窗、点击无反应。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util;

  /* ---------------- Toast ---------------- */
  function toast(msg, type, ms) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    while (root.children.length >= 3) root.removeChild(root.firstElementChild);
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    root.appendChild(el);
    var life = ms || (type === 'err' ? 4200 : 2400);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 240);
    }, life);
  }

  /* ---------------- 抽屉 / 弹窗 ---------------- */
  var openStack = [];

  /**
   * 打开抽屉。
   * @param {{title:string, body:string|HTMLElement, footer?:Array, onMount?:Function, size?:string, dismissible?:boolean}} opt
   * @returns {{root:HTMLElement, body:HTMLElement, close:Function, setTitle:Function}}
   */
  function sheet(opt) {
    opt = opt || {};
    var mask = document.createElement('div');
    mask.className = 'mask';

    var box = document.createElement('div');
    box.className = 'sheet';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');

    var html = '<div class="sheet-grip"></div><div class="sheet-h"><h3></h3>' +
      '<button class="x" type="button" aria-label="关闭">' + STJ.icon('close', 16) + '</button></div>' +
      '<div class="sheet-body"></div>';
    box.innerHTML = html;
    box.querySelector('h3').textContent = opt.title || '';

    var body = box.querySelector('.sheet-body');
    if (typeof opt.body === 'string') body.innerHTML = opt.body;
    else if (opt.body instanceof HTMLElement) body.appendChild(opt.body);

    if (opt.footer && opt.footer.length) {
      var foot = document.createElement('div');
      foot.className = 'sheet-foot';
      opt.footer.forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn ' + (b.cls || '');
        if (b.icon) btn.innerHTML = STJ.icon(b.icon, 16) + '<span>' + U.esc(b.label) + '</span>';
        else btn.textContent = b.label;
        if (b.disabled) btn.disabled = true;
        btn.addEventListener('click', function () {
          if (b.onClick) b.onClick(btn, api);
        });
        foot.appendChild(btn);
      });
      box.appendChild(foot);
    }

    document.getElementById('sheet-root').appendChild(mask);
    document.getElementById('sheet-root').appendChild(box);
    document.body.classList.add('lock');

    var api = {
      root: box, body: body,
      close: function () { close(); },
      setTitle: function (t) { box.querySelector('h3').textContent = t; },
      setFooter: function () { }
    };

    function close() {
      box.classList.remove('show');
      mask.classList.remove('show');
      var idx = openStack.indexOf(api);
      if (idx >= 0) openStack.splice(idx, 1);
      setTimeout(function () {
        if (box.parentNode) box.parentNode.removeChild(box);
        if (mask.parentNode) mask.parentNode.removeChild(mask);
        if (!openStack.length) document.body.classList.remove('lock');
      }, 260);
      document.removeEventListener('keydown', onKey);
    }

    function onKey(e) { if (e.key === 'Escape' && opt.dismissible !== false) close(); }
    document.addEventListener('keydown', onKey);

    box.querySelector('.x').addEventListener('click', function () {
      if (opt.dismissible === false) return;
      close();
    });
    mask.addEventListener('click', function () {
      if (opt.dismissible === false) return;
      close();
    });

    openStack.push(api);
    U.raf(function () {
      requestAnimationFrame(function () { box.classList.add('show'); mask.classList.add('show'); });
    });

    if (opt.onMount) opt.onMount(body, api);
    return api;
  }

  /** 居中对话框 */
  function dialog(opt) {
    opt = opt || {};
    var mask = document.createElement('div');
    mask.className = 'mask';
    var box = document.createElement('div');
    box.className = 'dialog';
    box.setAttribute('role', 'alertdialog');

    var acts = opt.actions || [
      { label: opt.cancelText || '取消', cls: 'ghost', value: false },
      { label: opt.okText || '确定', cls: opt.danger ? 'danger' : 'primary', value: true }
    ];

    box.innerHTML = '<h3></h3>' +
      (opt.html ? '<div class="dlg-body">' + opt.html + '</div>' : '<p></p>') +
      '<div class="dlg-acts"></div>';
    box.querySelector('h3').textContent = opt.title || '确认';
    if (!opt.html) box.querySelector('p').textContent = opt.text || '';

    var actRoot = box.querySelector('.dlg-acts');
    var resolver = null;
    var p = new Promise(function (res) { resolver = res; });

    acts.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (a.cls || 'ghost');
      b.textContent = a.label;
      b.addEventListener('click', function () { finish(a.value); });
      actRoot.appendChild(b);
    });

    function finish(v) {
      box.classList.remove('show');
      mask.classList.remove('show');
      setTimeout(function () {
        if (box.parentNode) box.parentNode.removeChild(box);
        if (mask.parentNode) mask.parentNode.removeChild(mask);
        if (!openStack.length) document.body.classList.remove('lock');
      }, 220);
      document.removeEventListener('keydown', onKey);
      resolver(v);
    }
    function onKey(e) {
      if (e.key === 'Escape') finish(acts[0] ? acts[0].value : false);
      if (e.key === 'Enter') finish(acts[acts.length - 1].value);
    }
    document.addEventListener('keydown', onKey);

    mask.addEventListener('click', function () { finish(acts[0] ? acts[0].value : false); });
    document.getElementById('sheet-root').appendChild(mask);
    document.getElementById('sheet-root').appendChild(box);
    document.body.classList.add('lock');
    openStack.push({ close: function () { finish(acts[0] ? acts[0].value : false); } });
    U.raf(function () {
      requestAnimationFrame(function () { box.classList.add('show'); mask.classList.add('show'); });
    });
    var focusBtn = actRoot.querySelector('.btn:last-child');
    if (focusBtn) setTimeout(function () { focusBtn.focus(); }, 120);

    return p;
  }

  function confirm(text, opt) {
    opt = opt || {};
    return dialog({
      title: opt.title || '确认操作',
      text: text,
      okText: opt.okText || '确定',
      cancelText: opt.cancelText || '取消',
      danger: !!opt.danger
    });
  }

  function alert(text, opt) {
    opt = opt || {};
    return dialog({
      title: opt.title || '提示',
      text: text,
      actions: [{ label: '知道了', cls: 'primary', value: true }]
    });
  }

  /* ---------------- 空状态 ----------------
     返回 HTML 字符串（调用方一律做字符串拼接）；
     操作按钮通过全局注册表 + 文档级委托绑定，避免把 DOM 节点混进模板。 */
  var emptySeq = 0;
  var emptyReg = {};

  function empty(opt) {
    opt = opt || {};
    var key = 'e' + (++emptySeq);
    var acts = opt.actions || [];
    emptyReg[key] = acts;

    var actHtml = '';
    if (acts.length) {
      actHtml = '<div class="e-act">' + acts.map(function (a, i) {
        return '<button class="btn ' + (a.cls || (i === 0 ? 'primary' : '')) + ' sm" ' +
          'data-empty-act="' + i + '" data-empty-key="' + key + '">' +
          (a.icon ? STJ.icon(a.icon, 15) : '') + U.esc(a.label) + '</button>';
      }).join('') + '</div>';
    }

    return '<div class="empty">' +
      '<div class="e-art">' + STJ.icon(opt.icon || 'sparkle', 30) + '</div>' +
      '<h4>' + U.esc(opt.title || '这里还空着') + '</h4>' +
      '<p>' + U.esc(opt.text || '') + '</p>' + actHtml + '</div>';
  }

  /* 空状态按钮的文档级委托：页面不必为它单独绑定 */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-empty-act]');
    if (!btn) return;
    var key = btn.getAttribute('data-empty-key');
    var idx = Number(btn.getAttribute('data-empty-act'));
    var acts = emptyReg[key];
    if (acts && acts[idx] && acts[idx].onClick) acts[idx].onClick();
  });

  /* ---------------- 小片段 ---------------- */
  function badge(text, tone) {
    if (!text) return '';
    var t = tone || STJ.schema.TONE[text] || 'muted';
    return '<span class="badge" data-tone="' + t + '">' + U.esc(text) + '</span>';
  }

  function count(n, zeroCls) {
    return '<span class="count' + (!n ? ' zero' : '') + '">' + (n > 99 ? '99+' : n) + '</span>';
  }

  function bar(ratio, tone) {
    var w = U.clamp(Math.round(ratio * 100), 0, 100);
    return '<div class="bar"' + (tone ? ' data-tone="' + tone + '"' : '') + '><i style="width:' + w + '%"></i></div>';
  }

  function note(html, type) {
    var ic = type === 'warn' ? 'alert' : type === 'err' ? 'alert' : type === 'ok' ? 'check' : 'info';
    return '<div class="note ' + (type || '') + '">' + STJ.icon(ic, 16) + '<div>' + html + '</div></div>';
  }

  function sectionHead(title, actionsHtml) {
    return '<div class="section-h"><h2>' + U.esc(title) + '</h2>' +
      (actionsHtml ? '<div class="s-act">' + actionsHtml + '</div>' : '') + '</div>';
  }

  /* ---------------- 金额 / 日期快捷 ---------------- */
  function money(minor, cur) { return U.fmtMinor(minor, cur); }

  /* ---------------- 剪贴板 ---------------- */
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { toast('已复制'); return true; })
        .catch(function () { fallbackCopy(text); return false; });
    }
    fallbackCopy(text);
    return Promise.resolve(true);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('复制失败，请手动选择', 'warn'); }
    document.body.removeChild(ta);
  }

  /* ---------------- 网络状态（说明书 23.3：外部服务不可用必须明确提示） ---------------- */
  function updateNet() {
    var el = document.getElementById('netbar');
    if (!el) return;
    if (navigator.onLine) {
      el.classList.remove('show');
    } else {
      el.textContent = '当前处于离线状态 · 本地数据可正常查看与编辑';
      el.classList.add('show');
    }
  }

  /* ---------------- 滚动位置记忆 ---------------- */
  var scrollMemo = {};
  function rememberScroll(key) {
    scrollMemo[key] = window.scrollY || document.documentElement.scrollTop || 0;
  }
  function restoreScroll(key) {
    var y = scrollMemo[key];
    if (y == null) return;
    setTimeout(function () { window.scrollTo(0, y); }, 0);
  }

  /* ---------------- 批量操作工具条（说明书 21.3） ---------------- */
  var batchEl = null;
  /**
   * @param {{count:number, total?:number, actions:Array<{label,cls,onClick}>, onCancel:Function}} opt
   */
  function batchBar(opt) {
    batchRemove();
    if (!opt) return null;
    var el = document.createElement('div');
    el.className = 'batch-bar';
    el.innerHTML = '<div class="bb-in">' +
      '<span class="bb-count">已选 <b>' + (opt.count || 0) + '</b>' + (opt.total ? ' / ' + opt.total : '') + '</span>' +
      '<span class="spacer"></span>' +
      (opt.actions || []).map(function (a, i) {
        return '<button class="btn xs ' + (a.cls || '') + '" data-bb="' + i + '">' + U.esc(a.label) + '</button>';
      }).join('') +
      '<button class="btn xs ghost" data-bb-cancel>取消</button></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-bb]');
      if (b) {
        var a = opt.actions[+b.getAttribute('data-bb')];
        if (a && a.onClick) a.onClick();
        return;
      }
      if (e.target.closest('[data-bb-cancel]') && opt.onCancel) opt.onCancel();
    });
    batchEl = el;
    U.raf(function () { el.classList.add('show'); });
    return el;
  }

  function batchRemove() {
    if (batchEl && batchEl.parentNode) batchEl.parentNode.removeChild(batchEl);
    batchEl = null;
  }

  STJ.ui = {
    batchBar: batchBar, batchRemove: batchRemove,
    toast: toast, sheet: sheet, dialog: dialog, confirm: confirm, alert: alert,
    empty: empty, badge: badge, count: count, bar: bar, note: note,
    sectionHead: sectionHead, money: money, copy: copy,
    updateNet: updateNet,
    rememberScroll: rememberScroll, restoreScroll: restoreScroll
  };
})(window);
