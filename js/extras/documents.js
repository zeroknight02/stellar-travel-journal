/* ============================================================================
   extras/documents.js · 证件包（v47 保留模块）
   护照、签证、身份证、驾照、保险单的到期提醒与脱敏存档。
   隐私遵循说明书 18.5：默认脱敏，需二次点击展开；只记录必要字段。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  var KEY = 'documents';

  function load() { return R.setting(KEY, []) || []; }
  function saveDocs(arr) { return R.setSetting(KEY, arr); }

  function daysLeft(expiry) {
    if (!expiry) return null;
    return U.diffDays(U.todayStr(), expiry);
  }

  function tone(d) {
    if (d == null) return 'muted';
    if (d < 0) return 'err';
    if (d <= 30) return 'err';
    if (d <= 90) return 'warn';
    if (d <= 190) return 'ice';
    return 'ok';
  }

  function openForm(doc) {
    var isNew = !doc;
    var arr = load();
    STJ.form.open({
      title: isNew ? '添加证件' : '编辑证件',
      fields: [
        { key: 'type', label: '证件类型', type: 'select', options: ['护照', '签证', '身份证', '驾照', '保险单', '其他'], required: true },
        { key: 'name', label: '持有人', placeholder: '姓名' },
        { key: 'no', label: '证件号码', span: 2, hint: '建议只填后四位，完整号码风险更高' },
        { key: 'issue', label: '签发日期', type: 'date' },
        { key: 'expiry', label: '到期日期', type: 'date', required: true },
        { key: 'country', label: '签发国家 / 地区' },
        { key: 'note', label: '备注', type: 'textarea', span: 2, rows: 2, placeholder: '存放位置、签证类型、多次入境等' }
      ],
      value: doc ? Object.assign({}, doc) : { type: '护照' },
      onDelete: isNew ? null : function (s) {
        s.close();
        UI.confirm('删除这条证件记录？', { danger: true, okText: '删除' }).then(function (ok) {
          if (!ok) return;
          saveDocs(load().filter(function (d) { return d.id !== doc.id; })).then(function () {
            UI.toast('已删除'); STJ.router.render();
          });
        });
      },
      onSubmit: function (v) {
        var out = Object.assign({}, doc || {}, {
          type: v.type, name: v.name || '', no: v.no || '',
          issue: v.issue || '', expiry: v.expiry || '', country: v.country || '',
          note: v.note || ''
        });
        if (!out.id) out.id = U.uid('doc');
        var next;
        if (isNew) next = arr.concat([out]);
        else next = arr.map(function (d) { return d.id === out.id ? out : d; });
        return saveDocs(next).then(function () {
          UI.toast('已保存'); STJ.router.render();
        });
      }
    });
  }

  STJ.pages.documents = function () {
    var docs = load().sort(function (a, b) {
      var da = daysLeft(a.expiry), db = daysLeft(b.expiry);
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db;
    });

    var soon = docs.filter(function (d) {
      var left = daysLeft(d.expiry);
      return left != null && left <= 190;
    });

    var html = '<div class="page">' +
      '<div class="page-head"><h1>证件包</h1><p>' + docs.length + ' 份证件记录</p></div>' +
      (soon.length ? '<div class="note warn mb12">' + STJ.icon('alert', 16) +
        '<div>' + soon.map(function (d) {
          var left = daysLeft(d.expiry);
          return U.esc(d.type + (d.name ? '（' + d.name + '）' : '')) +
            (left < 0 ? ' 已过期 ' + (-left) + ' 天' : ' 还有 ' + left + ' 天到期');
        }).join('；') + '</div></div>' : '') +
      (docs.length ? '<div class="col" style="gap:8px">' + docs.map(function (d) {
        var left = daysLeft(d.expiry);
        return '<div class="card" data-doc="' + U.attr(d.id) + '" style="cursor:pointer">' +
          '<div class="row" style="gap:10px">' +
          '<span class="item-ico" data-tone="' + tone(left) + '" style="width:40px;height:40px">' +
          STJ.icon('lock', 19) + '</span>' +
          '<div class="grow"><div class="row" style="gap:6px">' +
          '<span class="strong">' + U.esc(d.type) + '</span>' +
          (d.name ? '<span class="tiny dim">' + U.esc(d.name) + '</span>' : '') +
          '<span class="spacer"></span>' +
          UI.badge(left < 0 ? '已过期' : left + ' 天') + '</div>' +
          '<div class="tiny dim mt4">' +
          (d.no ? '号码 <span data-doc-no="' + U.attr(d.id) + '">••••••</span> · ' : '') +
          '到期 ' + U.fmtDate(d.expiry, 'ymd') +
          (d.country ? ' · ' + U.esc(d.country) : '') + '</div>' +
          (d.note ? '<div class="tiny dim mt4">' + U.esc(d.note) + '</div>' : '') +
          '</div></div></div>';
      }).join('') + '</div>' : UI.empty({
        icon: 'lock', title: '还没有证件记录',
        text: '记录护照与签证的到期时间，出发前就不会临时发现过期。号码建议只填后四位。',
        actions: [{ label: '添加证件', icon: 'plus', cls: 'primary', onClick: function () { openForm(null); } }]
      })) +
      '<div class="note mt12">' + STJ.icon('lock', 16) +
      '<div>证件号码默认脱敏显示，点一下才展开。资料只保存在本机，不会上传。</div></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '证件包', back: true, html: html,
      actions: '<button class="tb-btn" data-add aria-label="添加">' + STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        var revealed = {};
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-add]')) { openForm(null); return; }

          var noEl = e.target.closest('[data-doc-no]');
          if (noEl) {
            e.stopPropagation();
            var id = noEl.getAttribute('data-doc-no');
            var d = load().filter(function (x) { return x.id === id; })[0];
            if (!d) return;
            revealed[id] = !revealed[id];
            noEl.textContent = revealed[id] ? d.no : '••••••';
            return;
          }

          var card = e.target.closest('[data-doc]');
          if (card) {
            var rec = load().filter(function (x) { return x.id === card.getAttribute('data-doc'); })[0];
            if (rec) openForm(rec);
          }
        });
      }
    };
  };
})(window);
