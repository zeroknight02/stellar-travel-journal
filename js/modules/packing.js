/* ============================================================================
   modules/packing.js · 行前准备 · 行李清单
   说明书 16.1：九个预设分类；每项含名称/分类/数量/重要程度/是否完成/备注；
                支持勾选、调整顺序、按分类查看、完成比例、复制历史清单。
   说明书 16.2：清单模板可创建、修改、套用，模板只生成结构，不强制固定项目。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  function catIcon(c) {
    return ({
      '证件资料': 'doc', '衣物鞋帽': 'backpack', '电子设备': 'key', '药品用品': 'shield',
      '日常用品': 'coin', '洗漱用品': 'sun', '摄影设备': 'camera', '户外装备': 'footprint', '其他': 'list'
    })[c] || 'list';
  }

  /** 分类下拉：预设 + 这次旅行里已经用过的自定义分类 */
  function catOptions(tripId) {
    var seen = {};
    var out = E.packCat.slice();
    out.forEach(function (c) { seen[c] = 1; });
    R.byTrip('packing_list', tripId).forEach(function (p) {
      if (p.category && !seen[p.category]) { seen[p.category] = 1; out.push(p.category); }
    });
    return out;
  }

  function fields(tripId) {
    return [
      { key: 'name', label: '物品名称', required: true, span: 2 },
      { key: 'category', label: '分类', type: 'select', options: catOptions(tripId), allowCustom: true,
        hint: '没有合适的分类？直接在下面输入新的分类名' },
      { key: 'group', label: '子分类 / 分组', placeholder: '如：急救包（可留空）', hint: '分类里再分层，例如 药品用品 › 急救包' },
      { key: 'qty', label: '数量', type: 'number', min: 1 },
      { key: 'level', label: '重要程度', type: 'select', options: E.packLevel },
      { key: 'notes', label: '备注', span: 2 }
    ];
  }

  function openForm(trip, rec, preset) {
    var isNew = !rec;
    STJ.form.open({
      title: isNew ? '添加物品' : '编辑物品',
      fields: fields(trip.id),
      value: rec ? Object.assign({}, rec) : Object.assign({ category: '日常用品', qty: 1, level: '建议' }, preset || {}),
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('packing_list', rec.id, { undoLabel: '删除物品' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      onSubmit: function (v) {
        var out = Object.assign({}, rec || {}, {
          tripId: trip.id,
          name: v.name.trim(),
          category: v.category || '其他',
          group: v.group || '',
          qty: Number(v.qty) || 1,
          level: v.level || '建议',
          done: rec ? !!rec.done : false,
          notes: v.notes || '',
          order: rec ? rec.order : (R.byTrip('packing_list', trip.id).length + 1) * 10
        });
        if (!out.id) { out.id = U.uid('pk'); out.createdAt = Date.now(); }
        return R.save('packing_list', out, { undoLabel: isNew ? '添加物品' : '编辑物品' }).then(function () {
          STJ.router.render();
        });
      }
    });
  }

  /* ---------------- 模板套用 ---------------- */
  function applyTemplate(trip) {
    var tps = R.all('templates').filter(function (t) { return t.type === '行李清单'; });
    var html = tps.length ? '<div class="col" style="gap:6px">' + tps.map(function (t) {
      return '<button class="list-row" data-tp="' + U.attr(t.id) + '">' +
        '<span class="lr-ico" data-tone="ok">' + STJ.icon('template', 17) + '</span>' +
        '<span class="lr-name">' + U.esc(t.name) + '</span>' +
        '<span class="lr-val">' + (t.items || []).length + ' 项</span></button>';
    }).join('') + '</div>'
      : '<p class="small muted">还没有行李清单模板。可以先手动加几项，再在「模板中心」把它们存成模板。</p>';

    var sh = UI.sheet({
      title: '套用清单模板', body: html + '<div class="note mt12">' + STJ.icon('info', 16) +
        '<div>套用只是把模板条目复制进来，之后可以随便改、随便删。</div></div>'
    });
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tp]');
      if (!b) return;
      var tp = R.get('templates', b.getAttribute('data-tp'));
      if (!tp) return;
      sh.close();
      var exist = R.byTrip('packing_list', trip.id).map(function (p) { return p.name; });
      var rows = (tp.items || []).filter(function (it) { return exist.indexOf(it.name) < 0; })
        .map(function (it, i) {
          return {
            id: U.uid('pk'), tripId: trip.id, name: it.name, category: it.category || '其他',
            qty: it.qty || 1, level: it.level || '建议', done: false, notes: '',
            order: (i + 1) * 10, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
          };
        });
      if (!rows.length) { UI.toast('模板里的条目都已在清单中'); return; }
      R.saveMany('packing_list', rows).then(function () {
        UI.toast('已添加 ' + rows.length + ' 项');
        STJ.router.render();
      });
    });
  }

  /* ---------------- 页面 ---------------- */
  /* ============================ 行前建议清单（说明书 22.3） ============================ */
  var BASE_ITEMS = [
    ['身份证', '证件资料', '必备'], ['手机充电器', '电子设备', '必备'],
    ['充电宝', '电子设备', '建议'], ['常用药', '药品用品', '必备'],
    ['洗漱用品', '洗漱用品', '必备'], ['换洗衣物', '衣物鞋帽', '必备']
  ];

  var TYPE_ITEMS = {
    '境外游': [['护照', '证件资料', '必备'], ['签证', '证件资料', '必备'], ['保险单', '证件资料', '建议'],
      ['转换插头', '电子设备', '必备'], ['外币现金', '证件资料', '建议'], ['机票行程单', '证件资料', '建议'],
      ['境外电话卡', '电子设备', '可选']],
    '自驾游': [['驾驶证', '证件资料', '必备'], ['行驶证', '证件资料', '必备'], ['车辆保险单', '证件资料', '建议'],
      ['备用钥匙', '其他', '建议'], ['车充', '电子设备', '建议'], ['三角警示牌', '其他', '建议']],
    '徒步旅行': [['登山鞋', '户外装备', '必备'], ['登山杖', '户外装备', '建议'], ['雨衣', '户外装备', '必备'],
      ['头灯', '户外装备', '必备'], ['急救包', '药品用品', '必备'], ['能量食品', '其他', '建议'], ['水壶', '户外装备', '必备']],
    '亲子游': [['儿童证件', '证件资料', '必备'], ['儿童常用药', '药品用品', '必备'], ['儿童零食', '其他', '建议'],
      ['玩具或绘本', '其他', '可选'], ['折叠推车', '其他', '可选'], ['湿巾', '日常用品', '必备']],
    '长期旅行': [['洗衣袋', '日常用品', '建议'], ['晾衣绳', '日常用品', '可选'], ['备用眼镜', '其他', '可选']]
  };

  var WINTER_ITEMS = [['羽绒服', '衣物鞋帽', '建议'], ['保暖内衣', '衣物鞋帽', '建议'],
    ['手套围巾', '衣物鞋帽', '建议'], ['暖宝宝', '日常用品', '可选']];

  function isWinter(trip) {
    var m = Number(String(trip.startDate || '').slice(5, 7));
    return m === 11 || m === 12 || m === 1 || m === 2;
  }

  function buildSuggestions(trip) {
    var out = BASE_ITEMS.slice();
    (TYPE_ITEMS[trip.type] || []).forEach(function (x) { out.push(x); });
    if (isWinter(trip)) WINTER_ITEMS.forEach(function (x) { out.push(x); });
    var exist = R.byTrip('packing_list', trip.id).map(function (p) { return p.name; });
    return out.filter(function (x) { return exist.indexOf(x[0]) < 0; })
      .map(function (x) { return { name: x[0], category: x[1], level: x[2], on: true }; });
  }

  function suggestPacking(trip) {
    var items = buildSuggestions(trip);
    if (!items.length) {
      UI.toast('建议项都已经在清单里了', 'warn', 3200);
      return;
    }

    function rows() {
      return items.map(function (it, i) {
        return '<label class="checkrow' + (it.on ? ' on' : '') + '" data-sg="' + i + '">' +
          '<span class="checkbox' + (it.on ? ' on' : '') + '">' + STJ.icon('check', 13) + '</span>' +
          '<span class="ck-label">' + U.esc(it.name) +
          '<span class="tiny dim"> · ' + U.esc(it.category) + ' · ' + U.esc(it.level) + '</span></span></label>';
      }).join('');
    }

    var sh = UI.sheet({
      title: '按旅行类型生成建议',
      body: '<p class="small muted">依据旅行类型「' + U.esc(trip.type || '未设置') + '」' +
        (isWinter(trip) ? '与出行季节' : '') + '生成。勾选后加入清单，加入前不会改动现有清单。</p>' +
        '<div class="col mt12" style="gap:2px" id="sgList">' + rows() + '</div>',
      footer: [
        { label: '取消', cls: 'ghost', onClick: function () { sh.close(); } },
        { label: '加入清单', cls: 'primary', icon: 'plus', onClick: function () {
          var picked = items.filter(function (it) { return it.on; });
          if (!picked.length) { UI.toast('先勾选要加入的条目', 'warn'); return; }
          var base = R.byTrip('packing_list', trip.id).length;
          var recs = picked.map(function (it, i) {
            return {
              id: U.uid('pk'), tripId: trip.id, name: it.name, category: it.category,
              qty: 1, level: it.level, done: false, order: (base + i + 1) * 10,
              notes: '', createdAt: Date.now()
            };
          });
          R.saveMany('packing_list', recs).then(function () {
            sh.close();
            UI.toast('已加入 ' + recs.length + ' 项');
            STJ.router.render();
          });
        } }
      ]
    });

    sh.body.addEventListener('click', function (e) {
      var row = e.target.closest('[data-sg]');
      if (!row) return;
      e.preventDefault();
      var i = Number(row.getAttribute('data-sg'));
      items[i].on = !items[i].on;
      row.classList.toggle('on', items[i].on);
      var cb = row.querySelector('.checkbox');
      if (cb) cb.classList.toggle('on', items[i].on);
    });
  }

  STJ.tripSection('packing', function (trip) {
    var list = R.byTrip('packing_list', trip.id);
    var done = list.filter(function (p) { return p.done; }).length;
    var ratio = list.length ? done / list.length : 0;

    var groups = U.groupBy(list, function (p) { return p.category || '其他'; });
    /* 分类顺序：预设在前，自定义分类按加入先后排在后面 */
    var cats = E.packCat.filter(function (c) { return (groups[c] || []).length; });
    Object.keys(groups).forEach(function (c) { if (cats.indexOf(c) < 0) cats.push(c); });

    function itemRow(it) {
      return '<div class="checkrow' + (it.done ? ' on' : '') + '" data-pk="' + U.attr(it.id) + '">' +
        '<span class="checkbox' + (it.done ? ' on' : '') + '">' + STJ.icon('check', 14) + '</span>' +
        '<span class="ck-label grow">' + U.esc(it.name) +
        (it.qty > 1 ? ' <span class="tag">×' + it.qty + '</span>' : '') +
        (it.level === '必备' ? ' <span class="badge" data-tone="err">必备</span>' : '') +
        (it.notes ? ' <span class="tiny dim">' + U.esc(U.truncate(it.notes, 14)) + '</span>' : '') +
        '</span>' +
        '<button class="btn xs ghost" data-pk-edit="' + U.attr(it.id) + '">' + STJ.icon('edit', 13) + '</button>' +
        '</div>';
    }

    var body = list.length
      ? '<div class="card mb12">' +
      '<div class="row" style="justify-content:space-between;margin-bottom:7px">' +
      '<span class="small">打包进度</span><span class="small strong">' + done + ' / ' + list.length + '</span></div>' +
      UI.bar(ratio, ratio === 1 ? 'ok' : 'primary') + '</div>' +
      cats.map(function (c) {
        var items = groups[c].sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
        var cd = items.filter(function (x) { return x.done; }).length;
        var open = U.prefGet('pk_open_' + trip.id + '_' + c, '1') !== '0';
        /* 分类内再按「子分类」分层：药品用品 › 急救包 › 绷带 */
        var sub = {};
        items.forEach(function (it) {
          var g = it.group || '';
          (sub[g] = sub[g] || []).push(it);
        });
        var subKeys = Object.keys(sub).sort(function (a, b) { return a ? (b ? 0 : 1) : -1; });
        return '<div class="card mb12"><div class="card-h">' +
          '<button class="lk-toggle" data-pk-toggle="' + U.attr(c) + '" data-trip="' + U.attr(trip.id) + '">' +
          '<h3>' + U.esc(c) + '</h3>' +
          '<span class="chev' + (open ? ' up' : '') + '">' + STJ.icon('chev', 15) + '</span></button>' +
          '<div class="h-act"><span class="tiny dim">' + cd + '/' + items.length + '</span></div></div>' +
          '<div style="display:' + (open ? 'block' : 'none') + '">' +
          subKeys.map(function (g) {
            if (!g) return sub[g].map(itemRow).join('');
            var sk = 'pk_sub_' + trip.id + '_' + c + '_' + g;
            var sopen = U.prefGet(sk, '1') !== '0';
            return '<button class="pk-sub" data-pk-sub-cat="' + U.attr(c) + '" data-pk-sub-name="' + U.attr(g) + '">' +
              '<span class="pk-sub-mark">' + (sopen ? '−' : '+') + '</span>' +
              '<span>' + U.esc(g) + '</span>' +
              '<em>' + sub[g].filter(function (x) { return x.done; }).length + '/' + sub[g].length + '</em></button>' +
              '<div style="display:' + (sopen ? 'block' : 'none') + '">' + sub[g].map(itemRow).join('') + '</div>';
          }).join('') +
          '<button class="pk-add" data-pk-add-cat="' + U.attr(c) + '">' + STJ.icon('plus', 12) + '在这个分类里加一项</button>' +
          '</div></div>';
      }).join('')
      : UI.empty({
        icon: 'backpack', title: '还没有行李清单',
        text: '先把证件、充电器、常用药列上。下次旅行可以直接复用。',
        actions: [
          { label: '按类型生成建议', onClick: function () { suggestPacking(trip); } },
          { label: '套用模板', onClick: function () { applyTemplate(trip); } },
          { label: '加第一项', icon: 'plus', cls: 'primary', onClick: function () { openForm(trip); } }
        ]
      });

    var out = STJ.sectionShell(trip, '行前清单', null,
      '<button class="btn sm" data-suggest>' + STJ.icon('sparkle', 15) + '建议</button>' +
      '<button class="btn sm" data-tpl>' + STJ.icon('template', 15) + '模板</button>' +
      '<button class="btn sm" data-add-cat>' + STJ.icon('list', 15) + '新增分类</button>' +
      '<button class="btn sm primary" data-add>' + STJ.icon('plus', 15) + '添加</button>',
      body);

    var oldMount = out.mount;
    out.mount = function (root, ctx) {
      root.addEventListener('click', function (e) {
        var subTg = e.target.closest('[data-pk-sub-cat]');
        if (subTg) {
          var sc = subTg.getAttribute('data-pk-sub-cat');
          var sg = subTg.getAttribute('data-pk-sub-name');
          var sk = 'pk_sub_' + trip.id + '_' + sc + '_' + sg;
          U.pref(sk, U.prefGet(sk, '1') !== '0' ? '0' : '1');
          STJ.router.render();
          return;
        }
        var edit = e.target.closest('[data-pk-edit]');
        if (edit) {
          e.stopPropagation();
          var rec = R.get('packing_list', edit.getAttribute('data-pk-edit'));
          if (rec) openForm(trip, rec);
          return;
        }
        var row = e.target.closest('[data-pk]');
        if (row) {
          var it = R.get('packing_list', row.getAttribute('data-pk'));
          if (!it) return;
          it.done = !it.done;
          R.save('packing_list', it, { undoLabel: it.done ? '勾选物品' : '取消勾选', silent: true })
            .then(function () { STJ.router.render(); });
          return;
        }
        var tg = e.target.closest('[data-pk-toggle]');
        if (tg) {
          var cat = tg.getAttribute('data-pk-toggle');
          var cur = U.prefGet('pk_open_' + trip.id + '_' + cat, '1') !== '0';
          U.pref('pk_open_' + trip.id + '_' + cat, cur ? '0' : '1');
          STJ.router.render();
          return;
        }
        var addCat = e.target.closest('[data-pk-add-cat]');
        if (addCat) { openForm(trip, null, { category: addCat.getAttribute('data-pk-add-cat') }); return; }
        if (e.target.closest('[data-add-cat]')) {
          openForm(trip, null, { category: '', name: '' });
          return;
        }
        if (e.target.closest('[data-add]')) { openForm(trip); return; }
        if (e.target.closest('[data-suggest]')) { suggestPacking(trip); return; }
        if (e.target.closest('[data-tpl]')) { applyTemplate(trip); }
      });
      if (oldMount) oldMount(root, ctx);
    };
    return out;
  });

  STJ.packingUI = { openForm: openForm, catIcon: catIcon };
})(window);
