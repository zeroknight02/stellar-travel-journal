/* ============================================================================
   modules/destinations.js · 目的地三级资料
   说明书 9.5：国家 / 地区 / 城市三级，可记录简介、季节、气候、语言、货币、时区、
                插座、交通、习俗、消费、安全、签证、入境、网络、紧急联系方式。
   涉及签证入境等易变信息必须记录来源与最后核对日期，
   界面需显示「信息可能已过期」提示，不得把过期资料当作实时政策。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  var LEVELS = { country: '国家 / 地区', region: '地区 / 省州', city: '城市' };
  var EXPIRE_DAYS = 180;

  function isExpired(d) {
    if (!d || !d.verifiedAt) return true;
    return U.diffDays(d.verifiedAt, U.todayStr()) > EXPIRE_DAYS;
  }

  function fields(level, parents) {
    var f = [
      { key: 'name', label: '名称', required: true, span: 2 },
      { key: 'level', label: '层级', type: 'select', options: [
        { value: 'country', label: '国家 / 地区' },
        { value: 'region', label: '地区 / 省州' },
        { value: 'city', label: '城市' }
      ], required: true }
    ];
    if (level !== 'country' || (parents && parents.length)) {
      f.push({
        key: 'parentId', label: '上级', type: 'select',
        options: [{ value: '', label: '无（顶级）' }].concat(parents.map(function (p) {
          return { value: p.id, label: p.name };
        }))
      });
    }
    f = f.concat([
      { key: 'intro', label: '目的地简介', type: 'textarea', span: 2, rows: 3 },
      { key: 'bestSeason', label: '最佳旅行季节' },
      { key: 'climate', label: '当地气候' },
      { key: 'language', label: '语言' },
      { key: 'currency', label: '货币', placeholder: '如 JPY' },
      { key: 'timezone', label: '时区', placeholder: '如 UTC+9' },
      { key: 'plug', label: '电源插头类型', placeholder: '如 A 型，100V' },
      { key: 'localTransport', label: '当地交通', span: 2 },
      { key: 'customs', label: '文化习俗', type: 'textarea', span: 2, rows: 2 },
      { key: 'costLevel', label: '消费水平' },
      { key: 'safety', label: '安全注意事项', type: 'textarea', span: 2, rows: 2 },
      { key: 'visa', label: '签证要求', type: 'textarea', span: 2, rows: 2 },
      { key: 'entry', label: '入境要求', type: 'textarea', span: 2, rows: 2 },
      { key: 'network', label: '网络通信' },
      { key: 'emergency', label: '常用联系方式', placeholder: '报警 / 急救 / 使领馆' },
      { key: 'source', label: '信息来源', span: 2, placeholder: '信息从哪来（官网 / 使领馆公告）' },
      { key: 'verifiedAt', label: '最后核对日期', type: 'date' }
    ]);
    return f;
  }

  function openForm(rec, presetLevel, presetParent) {
    var isNew = !rec;
    var level = rec ? rec.level : (presetLevel || 'country');
    var parents = R.all('destinations').filter(function (d) { return d.id !== (rec && rec.id); });

    STJ.form.open({
      title: isNew ? '新增目的地资料' : '编辑目的地资料',
      fields: fields(level, parents),
      value: rec ? Object.assign({}, rec) : {
        level: level, parentId: presetParent || '', verifiedAt: U.todayStr()
      },
      onDelete: isNew ? null : function (s) {
        s.close();
        var kids = R.all('destinations').filter(function (d) { return d.parentId === rec.id; });
        UI.confirm(kids.length ? '它下面还有 ' + kids.length + ' 个子级资料，删除后子级会变成顶级。继续删除？'
          : '删除「' + rec.name + '」？', { danger: true, okText: '删除' }).then(function (ok) {
          if (!ok) return;
          R.remove('destinations', rec.id, { undoLabel: '删除目的地' }).then(function () {
            UI.toast('已删除');
            STJ.router.go('destinations');
          });
        });
      },
      onSubmit: function (v) {
        var out = Object.assign({}, rec || {}, {
          name: v.name.trim(),
          level: v.level || level,
          parentId: v.parentId || '',
          intro: v.intro || '', bestSeason: v.bestSeason || '', climate: v.climate || '',
          language: v.language || '', currency: v.currency || '', timezone: v.timezone || '',
          plug: v.plug || '', localTransport: v.localTransport || '', customs: v.customs || '',
          costLevel: v.costLevel || '', safety: v.safety || '',
          visa: v.visa || '', entry: v.entry || '', network: v.network || '',
          emergency: v.emergency || '',
          source: v.source || '', verifiedAt: v.verifiedAt || ''
        });
        if (!out.id) { out.id = U.uid('dst'); out.createdAt = Date.now(); }
        return R.save('destinations', out, { undoLabel: isNew ? '新增目的地' : '编辑目的地' }).then(function () {
          UI.toast('已保存');
          STJ.router.render();
        });
      }
    });
  }

  /* ---------------- 详情 ---------------- */
  function detail(d) {
    var kids = R.all('destinations').filter(function (x) { return x.parentId === d.id; });
    var parent = d.parentId ? R.get('destinations', d.parentId) : null;
    var expired = isExpired(d);

    function kv(label, val) {
      if (!val) return '';
      return '<div class="kv"><dt>' + label + '</dt><dd style="white-space:pre-wrap">' + U.esc(val) + '</dd></div>';
    }

    var html = '<div class="page">' +
      '<div class="card">' +
      '<div class="row" style="gap:8px">' +
      '<span class="item-ico" data-tone="primary" style="width:44px;height:44px">' + STJ.icon('globe', 22) + '</span>' +
      '<div class="grow"><h2 style="font-size:19px">' + U.esc(d.name) + '</h2>' +
      '<div class="small muted mt4">' + U.esc(LEVELS[d.level] || '') +
      (parent ? ' · 属于 ' + U.esc(parent.name) : '') + '</div></div></div>' +
      (expired ? '<div class="note warn mt12">' + STJ.icon('alert', 16) +
        '<div>签证、入境等政策可能已经变化。这份资料' +
        (d.verifiedAt ? '最后核对于 ' + U.fmtDate(d.verifiedAt, 'ymd') : '还没有记录核对日期') +
        '，<b>请以官方信息为准</b>。</div></div>'
        : '<div class="tiny dim mt8">最后核对 ' + U.fmtDate(d.verifiedAt, 'ymd') + ' · 来源 ' +
        U.esc(d.source || '未填写') + '</div>') +
      '</div>' +
      '<div class="card mt12"><dl>' +
      kv('简介', d.intro) + kv('最佳季节', d.bestSeason) + kv('气候', d.climate) +
      kv('语言', d.language) + kv('货币', d.currency) + kv('时区', d.timezone) +
      kv('电源插座', d.plug) + kv('当地交通', d.localTransport) + kv('文化习俗', d.customs) +
      kv('消费水平', d.costLevel) + kv('安全注意', d.safety) +
      kv('签证要求', d.visa) + kv('入境要求', d.entry) + kv('网络通信', d.network) +
      kv('紧急联系', d.emergency) +
      '</dl></div>' +
      (kids.length ? '<div class="section">' + UI.sectionHead('下级资料') +
        '<div class="card tight">' + kids.map(function (k) {
          return '<button class="list-row" data-dst="' + U.attr(k.id) + '">' +
            '<span class="lr-ico" data-tone="ice">' + STJ.icon('pin', 16) + '</span>' +
            '<span class="lr-name">' + U.esc(k.name) + '</span>' +
            '<span class="lr-val tiny">' + U.esc(LEVELS[k.level] || '') + '</span></button>';
        }).join('') + '</div></div>' : '') +
      '<div class="row mt16" style="gap:8px">' +
      '<button class="btn block" data-add-kid>' + STJ.icon('plus', 16) + '加子级</button>' +
      '<button class="btn primary block" data-edit>' + STJ.icon('edit', 16) + '编辑</button></div>' +
      '<div style="height:30px"></div></div>';

    return {
      title: d.name, back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-edit]')) { openForm(d); return; }
          if (e.target.closest('[data-add-kid]')) {
            openForm(null, d.level === 'country' ? 'region' : 'city', d.id);
            return;
          }
          var k = e.target.closest('[data-dst]');
          if (k) STJ.router.go('destinations/' + k.getAttribute('data-dst'));
        });
      }
    };
  }

  /* ---------------- 列表（树） ---------------- */
  STJ.pages.destinations = function (ctx) {
    if (ctx.params.id) return detail(R.get('destinations', ctx.params.id) || { name: '未找到', level: 'country' });

    var all = R.all('destinations');
    var roots = all.filter(function (d) { return !d.parentId; });
    var childrenOf = function (id) { return all.filter(function (d) { return d.parentId === id; }); };

    function nodeHtml(d, depth) {
      var kids = childrenOf(d.id);
      var expired = isExpired(d);
      var open = depth> 0 ? true : (U.prefGet('dst_open_' + d.id, '1') !== '0');
      return '<div style="padding-left:' + (depth * 14) + 'px">' +
        '<div class="list-row" data-dst="' + U.attr(d.id) + '">' +
        '<span class="lr-ico" data-tone="' + (depth === 0 ? 'primary' : depth === 1 ? 'ice' : 'muted') + '">' +
        STJ.icon(depth === 0 ? 'globe' : 'pin', 16) + '</span>' +
        '<span class="lr-name">' + U.esc(d.name) + '</span>' +
        (expired ? '<span class="tag" style="color:var(--warn);border-color:rgba(233,182,92,.4)">待核对</span>' : '') +
        (kids.length && depth === 0
          ? '<button class="grp-mini" data-dst-toggle="' + U.attr(d.id) + '">' +
            kids.length + ' 个' + STJ.icon('chev', 13) + '</button>'
          : (kids.length ? '<span class="lr-val tiny">' + kids.length + '</span>' : '')) +
        '</div>' +
        '<div style="display:' + (open ? 'block' : 'none') + '">' +
        kids.map(function (k) { return nodeHtml(k, depth + 1); }).join('') + '</div>' +
        '</div>';
    }

    var html = '<div class="page">' +
      '<div class="page-head"><h1>目的地资料</h1><p>' + all.length + ' 条资料 · 国家 / 地区 / 城市三级</p></div>' +
      (roots.length ? '<div class="card tight">' + roots.map(function (d) { return nodeHtml(d, 0); }).join('') + '</div>'
        : UI.empty({
          icon: 'globe', title: '还没有目的地资料',
          text: '先建立国家，再加城市。签证与入境信息记得写下核对日期与来源。',
          actions: [{ label: '新增国家', icon: 'plus', cls: 'primary', onClick: function () { openForm(null, 'country'); } }]
        })) +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>资料超过 ' + EXPIRE_DAYS + ' 天未核对会标记「待核对」。星轨绘卷不是官方信息源，' +
      '签证与入境请以官方公告为准。</div></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '目的地资料', back: true, html: html,
      actions: '<button class="tb-btn" data-add aria-label="新增">' + STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-add]')) { openForm(null, 'country'); return; }
          var tg = e.target.closest('[data-dst-toggle]');
          if (tg) {
            var did = tg.getAttribute('data-dst-toggle');
            var open = U.prefGet('dst_open_' + did, '1') !== '0';
            U.pref('dst_open_' + did, open ? '0' : '1');
            STJ.router.render();
            return;
          }
          var d = e.target.closest('[data-dst]');
          if (d) STJ.router.go('destinations/' + d.getAttribute('data-dst'));
        });
      }
    };
  };

  STJ.destinationsUI = { openForm: openForm, isExpired: isExpired, LEVELS: LEVELS };
})(window);
