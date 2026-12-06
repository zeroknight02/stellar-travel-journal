/* ============================================================================
   services/attachments.js · 通用附件（票据、截图、图片、交接照片）
   说明书条款：
   8.2  行程字段含「图片与附件」；11.2 交通含「备注 / 附件」；11.5 车辆交接照片；
   12.1 住宿含「备注 / 图片 / 附件」；13.2 订单含「订单截图 / 电子凭证」；
   14.2 费用含「票据照片」；17.2 照片必须保存实际文件内容；
   18.1 资料含「图片或附件」；25.3 删除附件需检查引用计数。
   设计：文件实体统一存 attachments 仓库（ownerType + ownerId + role），
        列表项通过 object URL 预览，删除走软删除进回收站。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  /* 单文件上限：超限必须提示，不得默认把大文件塞进浏览器数据库（17.3） */
  var MAX_BYTES = 12 * 1024 * 1024;

  function list(ownerType, ownerId) {
    return R.filter('attachments', function (a) {
      return a.ownerType === ownerType && a.ownerId === ownerId;
    }).sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
  }

  function saveOne(ownerType, ownerId, file, role) {
    if (!file) return Promise.resolve(null);
    if (file.size > MAX_BYTES) {
      return Promise.reject(new Error('「' + file.name + '」超过 12MB，请先压缩或改用「仅记录位置」'));
    }
    var rec = {
      id: R.makeId('attachments'),
      ownerType: ownerType,
      ownerId: ownerId,
      role: role || 'file',
      name: file.name || '附件',
      type: file.type || 'application/octet-stream',
      size: file.size || 0,
      createdAt: Date.now(),
      blob: file
    };
    return R.save('attachments', rec, { skipUndo: true }).then(function () { return rec; });
  }

  /** 批量写入，返回写入数量 */
  function saveFiles(ownerType, ownerId, fileList, role) {
    var arr = Array.prototype.slice.call(fileList || []);
    return arr.reduce(function (p, f) {
      return p.then(function (n) {
        return saveOne(ownerType, ownerId, f, role).then(function () { return n + 1; });
      });
    }, Promise.resolve(0));
  }

  function remove(id) {
    return R.remove('attachments', id, { undoLabel: '删除附件' }).then(function () {
      UI.toast('附件已删除，可在回收站恢复');
    });
  }

  function url(id) { return R.attachmentUrl(id); }

  /** 已有附件列表（可删除），用于表单 extraHtml */
  function listHtml(ownerType, ownerId, opt) {
    opt = opt || {};
    if (!ownerId) return '';
    return '<div class="field" style="grid-column:1/-1" data-att-box="' + U.attr(ownerType + ':' + ownerId) + '">' +
      '<label class="field-label">' + U.esc(opt.label || '已有附件') + '</label>' +
      '<div data-att-list="' + U.attr(ownerType + ':' + ownerId) + '">' + rowsHtml(ownerType, ownerId) + '</div>' +
      '</div>';
  }

  function rowsHtml(ownerType, ownerId) {
    var items = list(ownerType, ownerId);
    if (!items.length) return '<div class="tiny dim">还没有附件</div>';
    return items.map(function (a) {
      return '<div class="row" style="gap:8px;padding:5px 0">' +
        '<span class="lr-ico" style="width:26px;height:26px">' + STJ.icon(isImage(a) ? 'image' : 'doc', 14) + '</span>' +
        '<span style="flex:1;min-width:0" class="small nowrap">' + U.esc(a.name) + '</span>' +
        '<span class="tiny dim">' + U.fmtBytes(a.size) + '</span>' +
        '<button type="button" class="btn xs ghost" data-att-del="' + U.attr(a.id) + '" ' +
        'data-att-owner="' + U.attr(ownerType + ':' + ownerId) + '">删除</button>' +
        '</div>';
    }).join('');
  }

  function isImage(a) { return /^image\//.test(a.type || ''); }

  /* 删除按钮：文档级委托，删完只重绘这一块，不影响正在编辑的表单 */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-att-del]');
    if (!btn) return;
    e.preventDefault();
    var id = btn.getAttribute('data-att-del');
    var owner = btn.getAttribute('data-att-owner') || '';
    var parts = owner.split(':');
    remove(id).then(function () {
      var box = document.querySelector('[data-att-list="' + owner + '"]');
      if (box && parts.length === 2) box.innerHTML = rowsHtml(parts[0], parts[1]);
    });
  });

  /** 详情页用的附件卡片（含添加按钮） */
  function cardHtml(ownerType, ownerId, opt) {
    opt = opt || {};
    var key = ownerType + ':' + ownerId;
    return '<div class="card" data-att-card="' + U.attr(key) + '">' +
      '<div class="card-h"><h3>' + U.esc(opt.title || '附件') + '</h3>' +
      '<button class="btn xs soft" data-att-add="' + U.attr(key) + '" data-att-role="' + U.attr(opt.role || 'file') + '"' +
      (opt.accept ? ' data-att-accept="' + U.attr(opt.accept) + '"' : '') + '>' +
      STJ.icon('upload', 13) + '添加</button></div>' +
      '<div data-att-list="' + U.attr(key) + '">' + rowsHtml(ownerType, ownerId) + '</div></div>';
  }

  /* 添加按钮：选文件 → 写入 → 只重绘列表 */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-att-add]');
    if (!btn) return;
    e.preventDefault();
    var key = btn.getAttribute('data-att-add');
    var parts = key.split(':');
    if (parts.length !== 2) return;
    var role = btn.getAttribute('data-att-role') || 'file';
    var accept = btn.getAttribute('data-att-accept') || '';
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.multiple = true;
    if (accept) inp.accept = accept;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var files = inp.files;
      if (!files || !files.length) { document.body.removeChild(inp); return; }
      saveFiles(parts[0], parts[1], files, role).then(function (n) {
        var box = document.querySelector('[data-att-list="' + key + '"]');
        if (box) box.innerHTML = rowsHtml(parts[0], parts[1]);
        UI.toast('已添加 ' + n + ' 个附件');
      }).catch(function (err) {
        UI.toast(err.message || '附件保存失败', 'err', 5200);
      }).then(function () {
        document.body.removeChild(inp);
      });
    });
    inp.click();
  });

  STJ.attach = {
    MAX_BYTES: MAX_BYTES,
    list: list, saveOne: saveOne, saveFiles: saveFiles, remove: remove, url: url,
    listHtml: listHtml, cardHtml: cardHtml, isImage: isImage
  };
})(window);
