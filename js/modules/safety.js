/* ============================================================================
   modules/safety.js · 旅行安全 与 出发前检查
   说明书 18.5：独立安全模块，记录紧急联系人、当地紧急电话、保险、医疗、药品、
                使领馆、住宿地址、接送信息、重要文件位置；
                隐私：最少记录原则、脱敏显示、默认不明文展示，需二次点击展开。
   说明书 16.4：出发前 24 小时生成检查视图，检查项可自行增删，结果不阻断任何操作。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  function keyOf(tripId) { return 'safety_' + tripId; }

  function load(tripId) {
    var v = R.setting(keyOf(tripId), null);
    return v || {
      emergencyContacts: [], localEmergency: '', insuranceCompany: '', insuranceNo: '',
      insurancePhone: '', hospitals: '', medicines: '', embassy: '',
      lodgingAddress: '', transferInfo: '', docsLocation: '', note: ''
    };
  }

  function save(tripId, data) {
    return R.setSetting(keyOf(tripId), data);
  }

  /* ---------------- 脱敏展示 ---------------- */
  function masked(val, reveal) {
    if (!val) return '<span class="dim">未填写</span>';
    if (reveal) return U.esc(val);
    var s = String(val);
    if (s.length <= 4) return '••••';
    return U.esc(s.slice(0, 2)) + '••••' + U.esc(s.slice(-2));
  }

  function row(label, val, id) {
    return '<div class="kv"><dt>' + label + '</dt><dd>' +
      '<span data-secret="' + U.attr(id) + '">' + masked(val, false) + '</span>' +
      (val ? ' <button class="btn xs ghost" data-reveal="' + U.attr(id) + '">查看</button>' : '') +
      '</dd></div>';
  }

  /* ---------------- 安全页 ---------------- */
  STJ.pages.safety = function (ctx) {
    var tripId = ctx.params.tripId;
    var trip = tripId ? R.get('trips', tripId) : A.currentTrip();

    if (!trip) {
      return {
        title: '旅行安全',
        html: '<div class="page">' + UI.empty({
          icon: 'shield', title: '还没有旅行',
          text: '安全资料按旅行分别保存。先建立一次旅行。',
          actions: [{ label: '新建旅行', icon: 'plus', cls: 'primary', onClick: function () { STJ.pages.newTripForm(); } }]
        }) + '</div>'
      };
    }

    var d = load(trip.id);
    var contacts = d.emergencyContacts || [];

    var html = '<div class="page">' +
      '<div class="row mb12" style="gap:8px">' +
      '<span class="small muted grow">' + U.esc(trip.title) + '</span>' +
      '<button class="btn sm" data-edit>' + STJ.icon('edit', 14) + '编辑</button></div>' +

      '<div class="note mb12">' + STJ.icon('lock', 16) +
      '<div>安全资料默认脱敏显示，点「查看」才展开。证件与保单号建议只记录后四位。</div></div>' +

      '<div class="card"><div class="card-h"><h3>紧急联系</h3></div><dl>' +
      row('当地紧急电话', d.localEmergency, 'localEmergency') +
      row('使领馆', d.embassy, 'embassy') +
      (contacts.length ? contacts.map(function (c, i) {
        return '<div class="kv"><dt>' + U.esc(c.name || '联系人') + '</dt><dd>' +
          masked(c.phone, false) + ' <button class="btn xs ghost" data-reveal="c' + i + '">查看</button>' +
          '<span data-secret="c' + i + '" style="display:none">' + U.esc(c.phone || '') + '</span>' +
          (c.rel ? '<span class="tiny dim"> · ' + U.esc(c.rel) + '</span>' : '') + '</dd></div>';
      }).join('') : '<div class="kv"><dt>紧急联系人</dt><dd class="dim">未填写</dd></div>') +
      '</dl></div>' +

      '<div class="card mt12"><div class="card-h"><h3>保险</h3></div><dl>' +
      row('保险公司', d.insuranceCompany, 'insuranceCompany') +
      row('保单号', d.insuranceNo, 'insuranceNo') +
      row('理赔电话', d.insurancePhone, 'insurancePhone') +
      '</dl></div>' +

      '<div class="card mt12"><div class="card-h"><h3>医疗与药</h3></div><dl>' +
      (d.hospitals ? '<div class="kv"><dt>医疗机构</dt><dd style="white-space:pre-wrap">' + U.esc(d.hospitals) + '</dd></div>' : '') +
      (d.medicines ? '<div class="kv"><dt>常用药品</dt><dd style="white-space:pre-wrap">' + U.esc(d.medicines) + '</dd></div>' : '') +
      (!d.hospitals && !d.medicines ? '<div class="kv"><dt>医疗信息</dt><dd class="dim">未填写</dd></div>' : '') +
      '</dl></div>' +

      '<div class="card mt12"><div class="card-h"><h3>行前要记的</h3></div><dl>' +
      (d.lodgingAddress ? '<div class="kv"><dt>住宿地址</dt><dd style="white-space:pre-wrap">' + U.esc(d.lodgingAddress) + '</dd></div>' : '') +
      (d.transferInfo ? '<div class="kv"><dt>接送信息</dt><dd style="white-space:pre-wrap">' + U.esc(d.transferInfo) + '</dd></div>' : '') +
      (d.docsLocation ? '<div class="kv"><dt>重要文件</dt><dd style="white-space:pre-wrap">' + U.esc(d.docsLocation) + '</dd></div>' : '') +
      (!d.lodgingAddress && !d.transferInfo && !d.docsLocation ? '<div class="kv"><dt>其他</dt><dd class="dim">未填写</dd></div>' : '') +
      '</dl></div>' +

      ((d.custom && d.custom.length) ? d.custom.map(function (x) {
        var lines = String(x.content || '').split(/\n+/).filter(function (l) { return l.trim(); });
        var rows2 = lines.length ? lines.map(function (l) {
          var m = l.split(/[:：]/);
          if (m.length > 1) {
            return '<div class="kv"><dt>' + U.esc(m[0].trim()) + '</dt><dd>' +
              U.esc(m.slice(1).join('：').trim()) + '</dd></div>';
          }
          /* 没有冒号时按常见标签拆：电话3657434 / 药物维生素 */
          var mm = l.match(/^(电话|手机|药物|药品|医疗机构|医院|地址|联系人|过敏|血型|备注|急救|报警|使领馆|保险公司|保单号)(.+)$/);
          if (mm) {
            return '<div class="kv"><dt>' + U.esc(mm[1]) + '</dt><dd>' + U.esc(mm[2].trim()) + '</dd></div>';
          }
          return '<div class="kv"><dt>备注</dt><dd>' + U.esc(l.trim()) + '</dd></div>';
        }).join('') : '<div class="kv"><dt>内容</dt><dd class="dim">未填写</dd></div>';
        return '<div class="card mt12"><div class="card-h"><h3>' + U.esc(x.title) + '</h3>' +
          '<button class="btn xs ghost" data-custom-edit="' + U.attr(x.id) + '">' + STJ.icon('edit', 12) + '编辑</button></div>' +
          '<dl>' + rows2 + '</dl></div>';
      }).join('') : '') +

      '<button class="btn block mt12" data-custom-add>' + STJ.icon('plus', 16) + '新增安全资料</button>' +

      '<div class="row mt16" style="gap:8px">' +
      '<button class="btn block" data-check>' + STJ.icon('check', 16) + '安全检查</button>' +
      '<button class="btn block" data-edit2>' + STJ.icon('edit', 16) + '编辑资料</button></div>' +
      '<div style="height:30px"></div></div>';

    function openEditor() {
      var fields = [
        { key: 'localEmergency', label: '当地紧急电话', span: 2, placeholder: '如 110 / 119 / 112' },
        { key: 'embassy', label: '使领馆 / 相关机构', span: 2 },
        { key: 'contact1Name', label: '紧急联系人 1', placeholder: '姓名' },
        { key: 'contact1Phone', label: '电话 1', type: 'tel' },
        { key: 'contact2Name', label: '紧急联系人 2', placeholder: '姓名' },
        { key: 'contact2Phone', label: '电话 2', type: 'tel' },
        { key: 'insuranceCompany', label: '保险公司' },
        { key: 'insuranceNo', label: '保单号' },
        { key: 'insurancePhone', label: '理赔电话', type: 'tel' },
        { key: 'hospitals', label: '医疗机构地址', type: 'textarea', span: 2, rows: 2 },
        { key: 'medicines', label: '常用药品清单', type: 'textarea', span: 2, rows: 2 },
        { key: 'lodgingAddress', label: '住宿地址', type: 'textarea', span: 2, rows: 2 },
        { key: 'transferInfo', label: '接送信息', type: 'textarea', span: 2, rows: 2 },
        { key: 'docsLocation', label: '重要文件存放位置', span: 2 },
        { key: 'note', label: '备注', type: 'textarea', span: 2, rows: 2 }
      ];
      var val = Object.assign({}, d, {
        contact1Name: contacts[0] ? contacts[0].name : '',
        contact1Phone: contacts[0] ? contacts[0].phone : '',
        contact2Name: contacts[1] ? contacts[1].name : '',
        contact2Phone: contacts[1] ? contacts[1].phone : ''
      });

      STJ.form.open({
        title: '安全资料', fields: fields, value: val,
        onSubmit: function (v) {
          var next = Object.assign({}, d, {
            localEmergency: v.localEmergency || '', embassy: v.embassy || '',
            insuranceCompany: v.insuranceCompany || '', insuranceNo: v.insuranceNo || '',
            insurancePhone: v.insurancePhone || '',
            hospitals: v.hospitals || '', medicines: v.medicines || '',
            lodgingAddress: v.lodgingAddress || '', transferInfo: v.transferInfo || '',
            docsLocation: v.docsLocation || '', note: v.note || '',
            emergencyContacts: [
              { name: v.contact1Name || '', phone: v.contact1Phone || '', rel: '' },
              { name: v.contact2Name || '', phone: v.contact2Phone || '', rel: '' }
            ].filter(function (c) { return c.name || c.phone; })
          });
          return save(trip.id, next).then(function () {
            UI.toast('安全资料已保存');
            STJ.router.render();
          });
        }
      });
    }

    return {
      title: '旅行安全', back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-custom-add]')) { customForm(trip, null); return; }
          var ce = e.target.closest('[data-custom-edit]');
          if (ce) {
            var hit = (d.custom || []).filter(function (x) { return x.id === ce.getAttribute('data-custom-edit'); })[0];
            customForm(trip, hit || null);
            return;
          }
          if (e.target.closest('[data-edit]') || e.target.closest('[data-edit2]')) { openEditor(); return; }
          if (e.target.closest('[data-check]')) { safetyCheck(trip); return; }
          var rv = e.target.closest('[data-reveal]');
          if (rv) {
            var id = rv.getAttribute('data-reveal');
            var target = root.querySelector('[data-secret="' + id + '"]');
            if (!target) return;
            if (id.charAt(0) === 'c') {
              target.style.display = target.style.display === 'none' ? 'inline' : 'none';
              rv.textContent = target.style.display === 'none' ? '查看' : '隐藏';
              return;
            }
            var raw = id === 'localEmergency' ? d.localEmergency
              : id === 'embassy' ? d.embassy
                : id === 'insuranceCompany' ? d.insuranceCompany
                  : id === 'insuranceNo' ? d.insuranceNo
                    : id === 'insurancePhone' ? d.insurancePhone : '';
            var revealed = rv.textContent === '隐藏';
            target.innerHTML = revealed ? masked(raw, false) : masked(raw, true);
            rv.textContent = revealed ? '查看' : '隐藏';
          }
        });
      }
    };
  };

  /** 自定义安全条目：用户可以无限新增（当地报警流程、药品清单、习俗禁忌等） */
  function customForm(trip, item) {
    STJ.form.open({
      title: item ? '编辑安全资料' : '新增安全资料',
      fields: [
        { key: 'title', label: '标题', required: true, span: 2, placeholder: '如：药品与过敏史 / 当地报警流程' },
        { key: 'content', label: '内容', type: 'textarea', span: 2, rows: 5,
          hint: '每行一条，用「：」分隔，如 药物：维生素；也可直接写 药物维生素' }
      ],
      value: item ? Object.assign({}, item) : { title: '', content: '' },
      onDelete: item ? function (sh) {
        sh.close();
        UI.confirm('删除「' + item.title + '」？', { danger: true, okText: '删除' }).then(function (ok) {
          if (!ok) return;
          var cur = load(trip.id);
          var list = (cur.custom || []).filter(function (x) { return x.id !== item.id; });
          save(trip.id, Object.assign({}, cur, { custom: list })).then(function () {
            UI.toast('已删除'); STJ.router.render();
          });
        });
      } : null,
      onSubmit: function (v) {
        var cur = load(trip.id);
        var list = (cur.custom || []).slice();
        if (item) {
          list = list.map(function (x) {
            return x.id === item.id ? { id: x.id, title: v.title.trim(), content: v.content || '' } : x;
          });
        } else {
          list.push({ id: U.uid('safe'), title: v.title.trim(), content: v.content || '' });
        }
        return save(trip.id, Object.assign({}, cur, { custom: list })).then(function () {
          UI.toast('已保存'); STJ.router.render();
        });
      }
    });
  }

  /* ---------------- 安全检查 ---------------- */
  var SAFETY_ITEMS = ['证件检查', '保险检查', '紧急联系人检查', '交通住宿确认', '重要资料备份'];

  function safetyCheck(trip) {
    var key = 'safety_check_' + trip.id;
    var state = R.setting(key, {}) || {};
    var html = '<div class="col" style="gap:2px">' + SAFETY_ITEMS.map(function (it) {
      return '<label class="checkrow' + (state[it] ? ' on' : '') + '" data-sitem="' + U.attr(it) + '">' +
        '<span class="checkbox' + (state[it] ? ' on' : '') + '">' + STJ.icon('check', 14) + '</span>' +
        '<span class="ck-label">' + it + '</span></label>';
    }).join('') + '</div>' +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>检查结果只用于提醒自己，不会阻断任何操作。</div></div>';

    var sh = UI.sheet({ title: '安全检查', body: html });
    sh.body.addEventListener('click', function (e) {
      var row = e.target.closest('[data-sitem]');
      if (!row) return;
      var k = row.getAttribute('data-sitem');
      state[k] = !state[k];
      row.classList.toggle('on', state[k]);
      row.querySelector('.checkbox').classList.toggle('on', state[k]);
      R.setSetting(key, state);
    });
  }

  /* ---------------- 出发前检查（16.4） ---------------- */
  var DEFAULT_CHECK = ['证件是否齐全', '交通是否确认', '住宿是否确认', '订单是否核实',
    '行李是否整理', '设备是否充电', '保险是否确认', '重要联系人是否保存'];

  STJ.tripSection('checklist', function (trip) {
    var key = 'pre_departure_' + trip.id;
    var state = R.setting(key, null);
    if (!state) {
      state = {};
      DEFAULT_CHECK.forEach(function (k) { state[k] = false; });
    }
    var keys = Object.keys(state);
    var done = keys.filter(function (k) { return state[k]; }).length;
    var hoursLeft = U.diffDays(U.todayStr(), trip.startDate) * 24;

    var body = '<div class="card mb12">' +
      '<div class="row" style="justify-content:space-between;margin-bottom:7px">' +
      '<span class="small">检查进度</span><span class="small strong">' + done + ' / ' + keys.length + '</span></div>' +
      UI.bar(keys.length ? done / keys.length : 0, done === keys.length ? 'ok' : 'primary') +
      '<div class="tiny dim mt8">' + (hoursLeft <= 24 && hoursLeft >= -24
        ? '距离出发不到 24 小时，逐项过一遍更安心。'
        : '出发前 24 小时内系统会提醒你做这次检查。') + '</div></div>' +
      '<div class="card">' + keys.map(function (k) {
        return '<div class="checkrow' + (state[k] ? ' on' : '') + '" data-citem="' + U.attr(k) + '">' +
          '<span class="checkbox' + (state[k] ? ' on' : '') + '">' + STJ.icon('check', 14) + '</span>' +
          '<span class="ck-label grow">' + U.esc(k) + '</span>' +
          '<button class="btn xs ghost" data-cdel="' + U.attr(k) + '">' + STJ.icon('close', 12) + '</button>' +
          '</div>';
      }).join('') + '</div>' +
      '<button class="btn block mt12" data-cadd>' + STJ.icon('plus', 16) + '添加检查项</button>';

    var out = STJ.sectionShell(trip, '出发前检查', done + ' / ' + keys.length + ' 已完成', '', body);

    var oldMount = out.mount;
    out.mount = function (root, ctx) {
      root.addEventListener('click', function (e) {
        var del = e.target.closest('[data-cdel]');
        if (del) {
          e.stopPropagation();
          delete state[del.getAttribute('data-cdel')];
          R.setSetting(key, state).then(function () { STJ.router.render(); });
          return;
        }
        var row = e.target.closest('[data-citem]');
        if (row) {
          var k = row.getAttribute('data-citem');
          state[k] = !state[k];
          R.setSetting(key, state).then(function () { STJ.router.render(); });
          return;
        }
        if (e.target.closest('[data-cadd]')) {
          UI.dialog({
            title: '添加检查项', html: '<input class="input" id="newCheck" placeholder="例如：确认手机漫游已开通">',
            okText: '添加'
          }).then(function (ok) {
            if (!ok) return;
            var v = document.getElementById('newCheck');
            var text = v ? v.value.trim() : '';
            if (!text) return;
            state[text] = false;
            R.setSetting(key, state).then(function () { STJ.router.render(); });
          });
        }
      });
      if (oldMount) oldMount(root, ctx);
    };
    return out;
  });

  STJ.safetyUI = { load: load, save: save, safetyCheck: safetyCheck, DEFAULT_CHECK: DEFAULT_CHECK };
})(window);
