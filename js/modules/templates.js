/* ============================================================================
   modules/templates.js · 模板中心
   说明书第二十章：
     20.1 十类模板；20.2 创建/编辑/复制/删除，可把现有旅行另存为模板；
          创建新旅行时可选模板生成基础内容，模板只生成结构，不带日期与金额；
     20.3 可导出为 JSON 分享，导入时校验格式与版本，不得覆盖同名模板。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  var TYPE_ICON = {
    '旅行计划': 'flag', '每日行程': 'calendar', '行李清单': 'backpack', '旅行待办': 'tasks',
    '费用预算': 'wallet', '旅行总结': 'star', '目的地资料': 'globe', '自驾路线': 'car',
    '境外旅行': 'plane', '周末短途': 'sun'
  };

  function itemShape(type) {
    switch (type) {
      case '行李清单': return { name: '', category: '日常用品', qty: 1, level: '建议' };
      case '旅行待办': return { title: '', priority: '中' };
      case '每日行程': return { title: '', type: '景点', duration: 90 };
      case '费用预算': return { category: '餐饮', ratio: 10 };
      case '自驾路线': return { fromName: '', toName: '', mode: '自驾', estKm: 0 };
      default: return { title: '' };
    }
  }

  function itemFields(type) {
    switch (type) {
      case '行李清单':
        return [
          { key: 'name', label: '物品', required: true, span: 2 },
          { key: 'category', label: '分类', type: 'select', options: E.packCat },
          { key: 'qty', label: '数量', type: 'number', min: 1 },
          { key: 'level', label: '重要程度', type: 'select', options: E.packLevel }
        ];
      case '旅行待办':
        return [
          { key: 'title', label: '待办', required: true, span: 2 },
          { key: 'priority', label: '优先级', type: 'select', options: E.priority }
        ];
      case '每日行程':
        return [
          { key: 'title', label: '行程名称', required: true, span: 2 },
          { key: 'type', label: '类型', type: 'select', options: E.itemType },
          { key: 'duration', label: '预计时长', type: 'number', min: 0, hint: '分钟' }
        ];
      case '费用预算':
        return [
          { key: 'category', label: '分类', type: 'select', options: E.expenseCat },
          { key: 'ratio', label: '预算占比', type: 'number', min: 0, hint: '百分比，用于按比例估算' }
        ];
      case '自驾路线':
        return [
          { key: 'fromName', label: '起点', required: true },
          { key: 'toName', label: '终点', required: true },
          { key: 'mode', label: '交通方式', type: 'select', options: E.routeMode },
          { key: 'estKm', label: '预计距离', type: 'number', min: 0 }
        ];
      default:
        return [{ key: 'title', label: '条目', required: true, span: 2 }];
    }
  }

  /* ---------------- 编辑器 ---------------- */
  function openEditor(rec, presetType) {
    var isNew = !rec;
    var type = rec ? rec.type : (presetType || '行李清单');
    var items = rec ? (rec.items || []).slice() : [];

    var html = '<div class="field"><label class="field-label">模板名称</label>' +
      '<input class="input" id="tpName" value="' + U.attr(rec ? rec.name : '') + '" placeholder="如：境外旅行必备"></div>' +
      '<div class="field"><label class="field-label">模板类型</label>' +
      '<select class="select" id="tpType">' + E.templateType.map(function (t) {
        return '<option' + (t === type ? ' selected' : '') + '>' + t + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label class="field-label">模板条目</label>' +
      '<div id="tpItems" class="col" style="gap:6px"></div>' +
      '<button type="button" class="btn sm mt8" id="tpAdd">' + STJ.icon('plus', 14) + '添加条目</button>' +
      '<div class="field-hint">模板只生成结构，不带入具体日期与金额</div></div>' +
      '<div class="field"><label class="field-label">说明</label>' +
      '<textarea class="textarea" id="tpDesc" rows="2" placeholder="这个模板适用什么场景">' +
      U.esc(rec ? rec.desc || '' : '') + '</textarea></div>';

    var sh = UI.sheet({
      title: isNew ? '新建模板' : '编辑模板', body: html,
      footer: [
        { label: '取消', cls: 'ghost', onClick: function () { sh.close(); } },
        { label: '保存', cls: 'primary', icon: 'check', onClick: save }
      ]
    });

    var curType = type;
    sh.body.querySelector('#tpType').addEventListener('change', function () {
      curType = this.value;
      renderItems();
    });

    function renderItems() {
      var box = sh.body.querySelector('#tpItems');
      box.innerHTML = items.length ? items.map(function (it, i) {
        return '<div class="row" style="gap:6px">' +
          '<span class="grow small" style="padding:8px 10px;background:var(--surface-3);border-radius:8px">' +
          U.esc(it.name || it.title || it.category || '（空条目）') +
          (it.qty > 1 ? ' ×' + it.qty : '') + (it.level ? ' · ' + U.esc(it.level) : '') +
          '</span>' +
          '<button class="btn xs ghost" data-tpi="' + i + '">' + STJ.icon('edit', 12) + '</button>' +
          '<button class="btn xs danger" data-tpd="' + i + '">' + STJ.icon('trash', 12) + '</button></div>';
      }).join('') : '<div class="tiny dim">还没有条目</div>';

      box.querySelectorAll('[data-tpd]').forEach(function (b) {
        b.addEventListener('click', function () {
          items.splice(+b.getAttribute('data-tpd'), 1);
          renderItems();
        });
      });
      box.querySelectorAll('[data-tpi]').forEach(function (b) {
        b.addEventListener('click', function () {
          editItem(+b.getAttribute('data-tpi'));
        });
      });
    }

    function editItem(idx) {
      var it = idx >= 0 ? items[idx] : itemShape(curType);
      var fields = itemFields(curType).map(function (f) {
        return Object.assign({}, f, {
          required: false
        });
      });
      STJ.form.open({
        title: idx >= 0 ? '编辑条目' : '添加条目',
        fields: fields,
        value: it,
        onSubmit: function (v) {
          var shape = itemShape(curType);
          var out = Object.assign(shape, v);
          if (idx >= 0) items[idx] = out; else items.push(out);
          renderItems();
        }
      });
    }

    sh.body.querySelector('#tpAdd').addEventListener('click', function () { editItem(-1); });
    renderItems();

    function save() {
      var name = sh.body.querySelector('#tpName').value.trim();
      if (!name) { UI.toast('给模板起个名字', 'warn'); return; }
      var out = {
        id: rec ? rec.id : U.uid('tp'),
        type: curType, name: name,
        desc: sh.body.querySelector('#tpDesc').value.trim(),
        items: items,
        builtin: false
      };
      R.save('templates', out, { undoLabel: isNew ? '新建模板' : '编辑模板' }).then(function () {
        sh.close();
        UI.toast('模板已保存');
        STJ.router.render();
      });
    }
  }

  /* ---------------- 应用模板 ---------------- */
  function apply(tpl) {
    var trips = R.all('trips').filter(function (t) { return t.status !== '已取消'; });
    if (!trips.length) { UI.toast('先建立一次旅行', 'warn'); STJ.pages.newTripForm(); return; }

    var html = '<p class="small muted">把「' + U.esc(tpl.name) + '」套用到哪次旅行？</p>' +
      '<div class="col mt12" style="gap:6px">' + trips.map(function (t) {
        return '<button class="list-row" data-apply="' + U.attr(t.id) + '">' +
          '<span class="lr-ico">' + STJ.icon('flag', 17) + '</span>' +
          '<span class="lr-name nowrap">' + U.esc(t.title) + '</span>' +
          '<span class="lr-val tiny">' + U.fmtDate(t.startDate, 'md') + '</span></button>';
      }).join('') + '</div>';
    var sh = UI.sheet({ title: '套用模板', body: html });

    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-apply]');
      if (!b) return;
      var trip = R.get('trips', b.getAttribute('data-apply'));
      sh.close();
      if (trip) doApply(trip, tpl);
    });
  }

  function doApply(trip, tpl) {
    var bundle = {};
    var items = tpl.items || [];

    if (tpl.type === '行李清单' || tpl.type === '境外旅行' || tpl.type === '周末短途') {
      bundle.packing_list = items.map(function (it, i) {
        return {
          id: U.uid('pk'), tripId: trip.id, name: it.name || it.title || '物品',
          category: it.category || '日常用品', qty: it.qty || 1, level: it.level || '建议',
          done: false, notes: '', order: (i + 1) * 10,
          createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
        };
      });
    } else if (tpl.type === '旅行待办') {
      bundle.todos = items.map(function (it) {
        return {
          id: U.uid('td'), tripId: trip.id, title: it.title || '待办',
          dueDate: '', priority: it.priority || '中', done: false, notes: '',
          createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
        };
      });
    } else if (tpl.type === '每日行程') {
      bundle.itinerary = items.map(function (it, i) {
        return {
          id: U.uid('it'), tripId: trip.id, date: trip.startDate, order: (i + 1) * 10,
          title: it.title || '行程', type: it.type || '景点', startTime: '', endTime: '',
          duration: it.duration || 90, status: '未开始', estCost: 0, currency: trip.currency,
          bookingStatus: '未预约', createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
        };
      });
    } else if (tpl.type === '费用预算') {
      var base = STJ.currency.base();
      var per = 100;
      bundle.budgets = [{
        id: U.uid('bg'), tripId: trip.id, currency: trip.currency || base,
        totalMinor: 0,
        items: items.map(function (it) {
          return { category: it.category, minor: 0, ratio: it.ratio || 0 };
        }),
        createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
      }];
    } else if (tpl.type === '自驾路线') {
      bundle.routes = items.map(function (it) {
        return {
          id: U.uid('rt'), tripId: trip.id, date: trip.startDate,
          fromName: it.fromName || '', toName: it.toName || '', mode: it.mode || '自驾',
          estKm: it.estKm || 0, estMin: 0, actualMin: 0, via: [], note: '',
          createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
        };
      });
    } else {
      UI.toast('这类模板目前只能查看，还不能自动套用', 'warn');
      return;
    }

    R.saveBundle(bundle, '套用模板').then(function () {
      UI.toast('已套用到「' + trip.title + '」');
      STJ.router.go('trip/' + trip.id);
    });
  }

  /* ---------------- 页面 ---------------- */
  STJ.pages.templates = function () {
    var all = R.all('templates');
    var groups = U.groupBy(all, function (t) { return t.type; });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>模板中心</h1><p>' + all.length + ' 个模板</p></div>' +
      '<div class="note mb12">' + STJ.icon('info', 16) +
      '<div>模板只生成结构，不带入具体日期与金额。套用后可以随便改、随便删。</div></div>' +
      '<div class="tiles mb12">' + E.templateType.map(function (t) {
        var n = (groups[t] || []).length;
        return '<button class="tile" data-new="' + U.attr(t) + '">' +
          '<span class="t-ico" data-tone="primary">' + STJ.icon(TYPE_ICON[t] || 'template', 17) + '</span>' +
          '<span class="t-name">' + t + '</span>' +
          '<span class="t-meta">' + (n ? n + ' 个模板' : '点击新建') + '</span></button>';
      }).join('') + '</div>' +
      (all.length ? E.templateType.filter(function (t) { return (groups[t] || []).length; }).map(function (t) {
        return '<div class="mb12"><div class="tiny dim mb8">' + t + '</div>' +
          (groups[t] || []).map(function (tp) {
            return '<div class="item" data-tpl="' + U.attr(tp.id) + '">' +
              '<span class="item-ico" data-tone="ok">' + STJ.icon(TYPE_ICON[t] || 'template', 18) + '</span>' +
              '<span class="item-main"><span class="item-title">' + U.esc(tp.name) + '</span>' +
              '<span class="item-sub"><span>' + (tp.items || []).length + ' 个条目</span>' +
              (tp.desc ? '<span>· ' + U.esc(U.truncate(tp.desc, 20)) + '</span>' : '') + '</span></span>' +
              '<span class="item-side tiny dim">套用</span></div>';
          }).join('') + '</div>';
      }).join('') : '') +
      '<div class="row mt16" style="gap:8px">' +
      '<button class="btn block" data-export>' + STJ.icon('download', 16) + '导出全部模板</button>' +
      '<button class="btn block" data-import>' + STJ.icon('upload', 16) + '导入模板</button></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '模板中心', back: true, html: html,
      actions: '<button class="tb-btn" data-new="" aria-label="新建模板">' + STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var n = e.target.closest('[data-new]');
          if (n) { openEditor(null, n.getAttribute('data-new') || '行李清单'); return; }
          if (e.target.closest('[data-export]')) {
            var data = {
              app: 'stellar-travel-journal', type: 'templates',
              version: 1, exportedAt: U.nowIso(),
              templates: R.all('templates').map(function (t) {
                return { type: t.type, name: t.name, desc: t.desc, items: t.items };
              })
            };
            U.download(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }),
              '星轨绘卷-模板-' + U.stamp() + '.json');
            UI.toast('已导出 ' + data.templates.length + ' 个模板');
            return;
          }
          if (e.target.closest('[data-import]')) { importTemplates(); return; }

          var t = e.target.closest('[data-tpl]');
          if (t) {
            var tp = R.get('templates', t.getAttribute('data-tpl'));
            if (tp) templateMenu(tp);
          }
        });
      }
    };
  };

  function templateMenu(tp) {
    var items = (tp.items || []).map(function (it) {
      return '<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line-soft)">' +
        '<span class="small">' + U.esc(it.name || it.title || it.category || '条目') + '</span>' +
        (it.qty > 1 ? '<span class="spacer"></span><span class="tiny dim">×' + it.qty + '</span>' : '') +
        '</div>';
    }).join('');
    var html = '<div class="tiny dim mb8">' + U.esc(tp.type) + ' · ' + (tp.items || []).length + ' 个条目</div>' +
      (items || '<div class="tiny dim">空模板</div>') +
      (tp.desc ? '<p class="small muted mt12">' + U.esc(tp.desc) + '</p>' : '');

    var sh = UI.sheet({
      title: tp.name, body: html,
      footer: [
        { label: '删除', cls: 'danger', onClick: function (b, s) {
          s.close();
          R.purge('templates', tp.id).then(function () {
            UI.toast('模板已删除'); STJ.router.render();
          });
        } },
        { label: '编辑', cls: '', onClick: function (b, s) { s.close(); openEditor(tp); } },
        { label: '套用', cls: 'primary', onClick: function (b, s) { s.close(); apply(tp); } }
      ]
    });
  }

  function importTemplates() {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = function () {
      var f = inp.files[0];
      if (!f) return;
      f.text().then(function (txt) {
        var data;
        try { data = JSON.parse(txt); } catch (e) { UI.toast('文件不是有效 JSON', 'err'); return; }
        if (!data || data.type !== 'templates' || !Array.isArray(data.templates) ||
            (data.app && data.app !== STJ.backup.APP_ID)) {
          UI.toast('不是星轨绘卷的模板文件', 'err', 4000);
          return;
        }
        var exist = R.all('templates').map(function (t) { return t.name; });
        var add = [], skip = 0;
        data.templates.forEach(function (t) {
          if (!t || !t.name) return;
          if (exist.indexOf(t.name) >= 0) { skip++; return; } // 不覆盖同名
          add.push({
            id: U.uid('tp'), type: t.type || '行李清单', name: t.name,
            desc: t.desc || '', items: t.items || [], builtin: false
          });
        });
        if (!add.length) { UI.toast('没有新增模板（' + skip + ' 个同名已跳过）', 'warn'); return; }
        R.saveMany('templates', add).then(function () {
          UI.toast('导入 ' + add.length + ' 个模板' + (skip ? '，跳过 ' + skip + ' 个同名' : ''));
          STJ.router.render();
        });
      });
    };
    inp.click();
  }

  /* 把现有旅行另存为模板（20.2） */
  function fromTrip(trip) {
    var packing = R.byTrip('packing_list', trip.id).map(function (p) {
      return { name: p.name, category: p.category, qty: p.qty, level: p.level };
    });
    var todos = R.byTrip('todos', trip.id).map(function (t) {
      return { title: t.title, priority: t.priority };
    });

    UI.dialog({
      title: '另存为模板',
      text: '把「' + trip.title + '」的行李清单（' + packing.length + ' 项）与待办（' + todos.length +
        ' 项）存成模板？不会带入日期与金额。',
      okText: '创建模板'
    }).then(function (ok) {
      if (!ok) return;
      var created = [];
      if (packing.length) {
        created.push(R.save('templates', {
          id: U.uid('tp'), type: '行李清单', name: trip.title + ' 的清单',
          desc: '由「' + trip.title + '」另存', items: packing, builtin: false
        }));
      }
      if (todos.length) {
        created.push(R.save('templates', {
          id: U.uid('tp'), type: '旅行待办', name: trip.title + ' 的待办',
          desc: '由「' + trip.title + '」另存', items: todos, builtin: false
        }));
      }
      Promise.all(created).then(function () {
        UI.toast('已创建 ' + created.length + ' 个模板');
        STJ.router.render();
      });
    });
  }

  STJ.templatesUI = { openEditor: openEditor, apply: apply, doApply: doApply, fromTrip: fromTrip };
})(window);
