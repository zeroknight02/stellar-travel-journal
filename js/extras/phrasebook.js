/* ============================================================================
   extras/phrasebook.js · 离线常用语（v47 保留模块）
   说明书 22.4 的离线工具之一。内置常用语完全离线可用，用户自加的存 x_phrases。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  var BUILTIN = [
    { tag: '基本', zh: '你好', ja: 'こんにちは', romaji: 'konnichiwa', en: 'Hello' },
    { tag: '基本', zh: '谢谢', ja: 'ありがとうございます', romaji: 'arigatou gozaimasu', en: 'Thank you' },
    { tag: '基本', zh: '对不起 / 打扰一下', ja: 'すみません', romaji: 'sumimasen', en: 'Excuse me / Sorry' },
    { tag: '基本', zh: '请问会说中文吗', ja: '中国語は話せますか', romaji: 'chuugokugo wa hanasemasu ka', en: 'Do you speak Chinese?' },
    { tag: '基本', zh: '我不太会日语', ja: '日本語がよく分かりません', romaji: 'nihongo ga yoku wakarimasen', en: "I don't understand Japanese well" },
    { tag: '餐饮', zh: '请给我菜单', ja: 'メニューをください', romaji: 'menyuu o kudasai', en: 'Menu, please' },
    { tag: '餐饮', zh: '这个多少钱', ja: 'これはいくらですか', romaji: 'kore wa ikura desu ka', en: 'How much is this?' },
    { tag: '餐饮', zh: '好吃', ja: 'おいしいです', romaji: 'oishii desu', en: 'Delicious' },
    { tag: '餐饮', zh: '请不要放香菜', ja: 'パクチー抜きでお願いします', romaji: 'pakuchii nuki de onegaishimasu', en: 'No cilantro, please' },
    { tag: '餐饮', zh: '买单', ja: 'お会計お願いします', romaji: 'okaikei onegaishimasu', en: 'Check, please' },
    { tag: '交通', zh: '去这里怎么走', ja: 'ここへはどう行けばいいですか', romaji: 'koko e wa dou ikeba ii desu ka', en: 'How do I get here?' },
    { tag: '交通', zh: '这班车到吗', ja: 'この電車は行きますか', romaji: 'kono densha wa ikimasu ka', en: 'Does this train go there?' },
    { tag: '交通', zh: '请帮我叫出租车', ja: 'タクシーを呼んでください', romaji: 'takushii o yonde kudasai', en: 'Please call a taxi' },
    { tag: '购物', zh: '可以刷卡吗', ja: 'カードは使えますか', romaji: 'kaado wa tsukaemasu ka', en: 'Can I pay by card?' },
    { tag: '购物', zh: '可以免税吗', ja: '免税できますか', romaji: 'menzei dekimasu ka', en: 'Is this tax-free?' },
    { tag: '购物', zh: '我可以试穿吗', ja: '試着してもいいですか', romaji: 'shichaku shite mo ii desu ka', en: 'Can I try this on?' },
    { tag: '紧急', zh: '请帮帮我', ja: '助けてください', romaji: 'tasukete kudasai', en: 'Please help me' },
    { tag: '紧急', zh: '我身体不舒服', ja: '気分が悪いです', romaji: 'kibun ga warui desu', en: "I don't feel well" },
    { tag: '紧急', zh: '医院在哪里', ja: '病院はどこですか', romaji: 'byouin wa doko desu ka', en: 'Where is the hospital?' },
    { tag: '紧急', zh: '我丢了护照', ja: 'パスポートをなくしました', romaji: 'pasupooto o nakushimashita', en: 'I lost my passport' }
  ];

  var TAGS = ['全部', '基本', '餐饮', '交通', '购物', '紧急', '自定义'];
  var tag = '全部';

  function custom() { return R.all('x_phrases'); }

  function openForm(rec) {
    var isNew = !rec;
    STJ.form.open({
      title: isNew ? '添加常用语' : '编辑常用语',
      fields: [
        { key: 'zh', label: '中文', required: true, span: 2 },
        { key: 'translation', label: '译文', span: 2 },
        { key: 'read', label: '读音 / 拼音' },
        { key: 'tag', label: '分类', type: 'select', options: TAGS.slice(1) },
        { key: 'lang', label: '语言', placeholder: '如 日语 / 泰语' }
      ],
      value: rec ? Object.assign({}, rec) : { tag: '自定义' },
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('x_phrases', rec.id, { undoLabel: '删除常用语' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      onSubmit: function (v) {
        var out = Object.assign({}, rec || {}, {
          text: v.zh, zh: v.zh, translation: v.translation || '',
          read: v.read || '', tag: v.tag || '自定义', lang: v.lang || '', custom: true
        });
        if (!out.id) { out.id = U.uid('ph'); out.createdAt = Date.now(); }
        return R.save('x_phrases', out, { undoLabel: isNew ? '添加常用语' : '编辑常用语' }).then(function () {
          UI.toast('已保存'); STJ.router.render();
        });
      }
    });
  }

  STJ.pages.phrasebook = function () {
    var mine = custom();
    var list = tag === '自定义' ? mine
      : tag === '全部' ? BUILTIN.concat(mine.map(function (m) {
        return { tag: m.tag || '自定义', zh: m.zh || m.text, ja: m.translation, romaji: m.read, custom: true, id: m.id };
      }))
        : BUILTIN.filter(function (b) { return b.tag === tag; }).concat(mine.filter(function (m) {
          return (m.tag || '自定义') === tag;
        }).map(function (m) {
          return { tag: m.tag, zh: m.zh || m.text, ja: m.translation, romaji: m.read, custom: true, id: m.id };
        }));

    var groups = U.groupBy(list, function (x) { return x.tag; });
    var keys = Object.keys(groups);

    var html = '<div class="page">' +
      '<div class="page-head"><h1>离线常用语</h1><p>' + BUILTIN.length + ' 条内置 · ' +
      mine.length + ' 条自定义 · 完全离线可用</p></div>' +
      '<div class="hscroll mb12">' + TAGS.map(function (t) {
        return '<button class="chip' + (tag === t ? ' on' : '') + '" data-tag="' + U.attr(t) + '">' + t + '</button>';
      }).join('') + '</div>' +
      keys.map(function (k) {
        return '<div class="mb12"><div class="tiny dim mb8">' + U.esc(k) + '</div>' +
          groups[k].map(function (x) {
            return '<div class="card tight mb8" data-phrase="' + U.attr(x.zh) + '">' +
              '<div class="row" style="gap:8px;align-items:flex-start">' +
              '<div class="grow"><div class="small strong">' + U.esc(x.zh) + '</div>' +
              (x.ja ? '<div class="mt4" style="font-size:15px;color:var(--ice)">' + U.esc(x.ja) + '</div>' : '') +
              (x.romaji ? '<div class="tiny dim mt4">' + U.esc(x.romaji) + '</div>' : '') +
              (x.en ? '<div class="tiny dim mt4">' + U.esc(x.en) + '</div>' : '') +
              '</div>' +
              (x.custom && x.id ? '<button class="btn xs ghost" data-edit-phrase="' + U.attr(x.id) + '">' +
                STJ.icon('edit', 13) + '</button>' : '<button class="btn xs ghost" data-copy="' +
                U.attr(x.ja || x.zh) + '">' + STJ.icon('copy', 13) + '</button>') +
              '</div></div>';
          }).join('') + '</div>';
      }).join('') +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>内置条目以日语为主，覆盖基本、餐饮、交通、购物、紧急五类。' +
      '离线可用，打开就能指给对方看。</div></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: '离线常用语', back: true, html: html,
      actions: '<button class="tb-btn" data-add aria-label="添加">' + STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        root.addEventListener('click', function (e) {
          var t = e.target.closest('[data-tag]');
          if (t) { tag = t.getAttribute('data-tag'); STJ.router.render(); return; }
          if (e.target.closest('[data-add]')) { openForm(null); return; }
          var ed = e.target.closest('[data-edit-phrase]');
          if (ed) {
            var rec = R.get('x_phrases', ed.getAttribute('data-edit-phrase'));
            if (rec) openForm(rec);
            return;
          }
          var cp = e.target.closest('[data-copy]');
          if (cp) { UI.copy(cp.getAttribute('data-copy')); }
        });
      }
    };
  };
})(window);
