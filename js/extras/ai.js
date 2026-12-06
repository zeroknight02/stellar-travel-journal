/* ============================================================================
   extras/ai.js · AI 行程草稿（v47 保留模块）
   严格遵循说明书 22.5：
     · 默认不联网，必须由用户主动开启
     · 每次发送前列出将外发的数据范围
     · 不得自动上传全部旅行资料
     · AI 输出必须允许修改并标注来源
     · 不得直接覆盖用户原始记录
     · AI 不能替代官方签证政策、交通运营信息或实时预订信息的核验
   说明书 29：API 密钥不得直接写入公开前端代码——密钥只保存在本机 IndexedDB。
   ========================================================================== */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app;

  function cfg() {
    return {
      enabled: R.setting('ai_enabled', false) === true,
      endpoint: R.setting('ai_endpoint', '') || '',
      key: R.setting('ai_key', '') || '',
      model: R.setting('ai_model', '') || ''
    };
  }

  function saveCfg(next) {
    return Promise.all([
      R.setSetting('ai_enabled', !!next.enabled),
      R.setSetting('ai_endpoint', next.endpoint || ''),
      R.setSetting('ai_key', next.key || ''),
      R.setSetting('ai_model', next.model || '')
    ]);
  }

  /* ---------------- 配置面板 ---------------- */
  function configSheet() {
    var c = cfg();
    var html = '<div class="note warn mb12">' + STJ.icon('alert', 16) +
      '<div><b>这是可选功能，默认关闭。</b>开启后，你在下方点击「发送」时，' +
      '会把当前旅行的少量文字信息发送到你填写的接口地址。照片、附件、日记正文与费用明细都不会发送。</div></div>' +
      '<div class="field"><label class="field-label">启用 AI 草稿</label>' +
      '<div class="row" style="gap:10px"><button class="switch' + (c.enabled ? ' on' : '') +
      '" id="aiOn" aria-pressed="' + (c.enabled ? 'true' : 'false') + '"></button>' +
      '<span class="small muted">' + (c.enabled ? '已开启' : '已关闭') + '</span></div></div>' +
      '<div class="field"><label class="field-label">接口地址（OpenAI 兼容 /chat/completions）</label>' +
      '<input class="input" id="aiEp" value="' + U.attr(c.endpoint) + '" placeholder="https://api.openai.com/v1/chat/completions"></div>' +
      '<div class="field"><label class="field-label">模型名</label>' +
      '<input class="input" id="aiModel" value="' + U.attr(c.model) + '" placeholder="gpt-4o-mini"></div>' +
      '<div class="field"><label class="field-label">API Key</label>' +
      '<input class="input" id="aiKey" type="password" value="' + U.attr(c.key) + '" placeholder="sk-...">' +
      '<div class="field-hint">密钥只保存在本机数据库，不会写进代码，也不会随备份之外的方式外传。' +
      '但请注意：备份 ZIP 中会包含这个设置，分享备份前请先清空。</div></div>';

    var sh = UI.sheet({
      title: 'AI 设置', body: html,
      footer: [
        { label: '取消', cls: 'ghost', onClick: function (b, s) { s.close(); } },
        { label: '保存', cls: 'primary', icon: 'check', onClick: save }
      ]
    });

    var on = c.enabled;
    sh.body.querySelector('#aiOn').addEventListener('click', function () {
      on = !on;
      this.classList.toggle('on', on);
      this.setAttribute('aria-pressed', on ? 'true' : 'false');
      this.parentNode.querySelector('span.small').textContent = on ? '已开启' : '已关闭';
    });

    function save() {
      saveCfg({
        enabled: on,
        endpoint: sh.body.querySelector('#aiEp').value.trim(),
        model: sh.body.querySelector('#aiModel').value.trim(),
        key: sh.body.querySelector('#aiKey').value.trim()
      }).then(function () {
        sh.close();
        UI.toast('AI 设置已保存');
        STJ.router.render();
      });
    }
  }

  /* ---------------- 生成草稿 ---------------- */
  function startDraft(trip) {
    var c = cfg();
    if (!c.enabled) {
      UI.toast('AI 功能未开启，先到设置里开启并填写接口', 'warn', 4200);
      configSheet();
      return;
    }
    if (!c.endpoint || !c.key) {
      UI.toast('还缺接口地址或 API Key', 'warn');
      configSheet();
      return;
    }

    var items = R.byTrip('itinerary', trip.id);
    var payloadInfo = {
      tripTitle: trip.title,
      destination: A.destText(trip),
      startDate: trip.startDate,
      endDate: trip.endDate,
      days: A.tripDays(trip),
      travelers: trip.travelers,
      type: trip.type,
      existingTitles: items.slice(0, 12).map(function (i) { return i.title; }),
      interests: (trip.intro || '').slice(0, 120)
    };

    var html = '<div class="field"><label class="field-label">想让 AI 帮忙做什么</label>' +
      '<textarea class="textarea" id="aiAsk" rows="3" placeholder="例如：按地理顺序帮我排一份不要太赶的五天行程，每天 3 到 4 个点">' +
      '按地理顺序排一份节奏适中的行程，每天 3 到 4 个安排</textarea></div>' +
      '<div class="field"><label class="field-label">将发送出去的内容（只有这些）</label>' +
      '<pre style="margin:0;padding:11px;background:rgba(7,11,29,.6);border:1px solid var(--line);' +
      'border-radius:12px;font-size:11.5px;line-height:1.6;color:var(--text-sub);white-space:pre-wrap;' +
      'max-height:190px;overflow:auto">' + U.esc(JSON.stringify(payloadInfo, null, 1)) + '</pre>' +
      '<div class="field-hint">照片、附件、日记正文、费用明细、证件信息都不会发送。</div></div>' +
      '<div class="note mb12">' + STJ.icon('info', 16) +
      '<div>AI 生成的内容只作为<b>草稿</b>，会先显示在预览里由你逐条勾选，' +
      '确认后才写入行程，并标注来源。它不会覆盖你已有的任何记录。</div></div>' +
      '<div id="aiOut"></div>';

    var sh = UI.sheet({
      title: 'AI 生成行程草稿', body: html,
      footer: [
        { label: '关闭', cls: 'ghost', onClick: function (b, s) { s.close(); } },
        { label: '发送并生成', cls: 'primary', icon: 'sparkle', onClick: send }
      ]
    });

    function send() {
      var ask = sh.body.querySelector('#aiAsk').value.trim();
      var out = sh.body.querySelector('#aiOut');
      out.innerHTML = '<div class="card flat"><div class="small">正在请求…（需要联网）</div>' +
        '<div class="bar mt8"><i style="width:36%"></i></div></div>';

      var prompt = '你是旅行规划助手。请基于以下信息生成行程草稿。\n' +
        '只输出 JSON 数组，不要任何解释文字。每个元素格式：' +
        '{"date":"YYYY-MM-DD","startTime":"HH:MM","title":"地点或活动","type":"景点|餐饮|交通|购物|娱乐|休息|拍照|徒步|活动|其他","duration":分钟数,"notes":"一句话提示"}。\n\n' +
        '旅行信息：' + JSON.stringify(payloadInfo) + '\n' +
        '用户要求：' + ask + '\n' +
        '约束：日期必须在 ' + trip.startDate + ' 到 ' + trip.endDate + ' 之间；每天不超过 5 条；不要编造票价与营业时间。';

      fetch(c.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + c.key
        },
        body: JSON.stringify({
          model: c.model || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: '你是一个严谨的旅行规划助手，只输出可解析的 JSON。' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.6
        })
      }).then(function (r) {
        if (!r.ok) throw new Error('接口返回 ' + r.status);
        return r.json();
      }).then(function (j) {
        var text = j && j.choices && j.choices[0] && j.choices[0].message
          ? j.choices[0].message.content : '';
        if (!text) throw new Error('接口没有返回内容');
        var json = text.replace(/```json|```/g, '').trim();
        var arr;
        try { arr = JSON.parse(json); } catch (e) {
          throw new Error('返回内容不是有效 JSON，请换个问法再试');
        }
        if (!Array.isArray(arr)) throw new Error('返回格式不符合预期');
        renderPreview(arr, out, sh);
      }).catch(function (e) {
        out.innerHTML = '<div class="note err">' + STJ.icon('alert', 16) +
          '<div>生成失败：' + U.esc(e.message) +
          '<br><span class="tiny">可能是网络、密钥或跨域限制。也可以直接自己排，不影响任何功能。</span></div></div>';
      });
    }
  }

  function renderPreview(arr, out, sh) {
    var rows = arr.filter(function (x) { return x && x.title; }).slice(0, 40);
    if (!rows.length) { out.innerHTML = '<div class="note warn">没有解析出可用的行程。</div>'; return; }
    var sel = rows.map(function () { return true; });

    out.innerHTML = '<div class="card"><div class="card-h"><h3>草稿预览</h3>' +
      '<div class="h-act"><span class="badge" data-tone="accent">AI 生成</span></div></div>' +
      '<div class="tiny dim mb8">勾选要保留的条目，确认后才会写入行程</div>' +
      '<div id="aiRows">' + rows.map(function (r, i) {
        return '<label class="checkrow on" data-ai-row="' + i + '">' +
          '<span class="checkbox on">' + STJ.icon('check', 14) + '</span>' +
          '<span class="ck-label grow"><b>' + U.esc(r.date || '') + ' ' + U.esc(r.startTime || '') + '</b> ' +
          U.esc(r.title) + '<div class="tiny dim">' + U.esc(r.type || '') +
          (r.duration ? ' · ' + r.duration + ' 分钟' : '') +
          (r.notes ? ' · ' + U.esc(r.notes) : '') + '</div></span></label>';
      }).join('') + '</div>' +
      '<button class="btn primary block mt12" id="aiWrite">写入 ' + rows.length + ' 条到行程</button></div>';

    out.addEventListener('click', function (e) {
      var row = e.target.closest('[data-ai-row]');
      if (row) {
        var i = +row.getAttribute('data-ai-row');
        sel[i] = !sel[i];
        row.classList.toggle('on', sel[i]);
        row.querySelector('.checkbox').classList.toggle('on', sel[i]);
        return;
      }
      if (e.target.closest('#aiWrite')) {
        var trip = A.currentTrip();
        var picked = rows.filter(function (r, i) { return sel[i]; });
        var write = picked.map(function (r) {
          return {
            id: U.uid('it'), tripId: trip.id,
            date: (r.date >= trip.startDate && r.date <= trip.endDate) ? r.date : trip.startDate,
            order: 0, title: String(r.title).slice(0, 60),
            type: r.type || '其他', startTime: r.startTime || '',
            endTime: '', duration: Number(r.duration) || 0,
            status: '未开始', notes: (r.notes || '') + '（AI 生成草稿，请自行核对）',
            sourceAi: true, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null
          };
        });
        write.forEach(function (w, i) { w.order = (i + 1) * 10; });
        R.saveMany('itinerary', write).then(function () {
          sh.close();
          UI.toast('已写入 ' + write.length + ' 条草稿，请逐条核对');
          STJ.router.render();
        });
      }
    });
  }

  /* ---------------- 页面 ---------------- */
  STJ.pages.ai = function (ctx) {
    var trip = ctx.params.tripId ? R.get('trips', ctx.params.tripId) : A.currentTrip();
    var c = cfg();

    var html = '<div class="page">' +
      '<div class="page-head"><h1>AI 行程草稿</h1><p>可选功能 · 默认关闭 · 只发送必要的文字</p></div>' +
      '<div class="card">' +
      '<div class="row" style="gap:10px"><span class="item-ico" data-tone="accent">' +
      STJ.icon('sparkle', 20) + '</span>' +
      '<div class="grow"><div class="strong">' + (c.enabled ? '已开启' : '未开启') + '</div>' +
      '<div class="tiny dim">' + (c.enabled
        ? (c.endpoint ? '接口：' + U.esc(U.truncate(c.endpoint, 34)) : '还缺接口地址')
        : '需要你自己填写接口地址与 Key') + '</div></div>' +
      '<button class="btn sm" data-cfg>设置</button></div>' +
      '</div>' +

      '<div class="card mt12"><div class="card-h"><h3>生成草稿</h3></div>' +
      (trip ? '<div class="small">当前旅行：<b>' + U.esc(trip.title) + '</b></div>' +
        '<div class="tiny dim mt4">' + U.fmtDate(trip.startDate, 'md') + ' – ' +
        U.fmtDate(trip.endDate, 'md') + ' · ' + A.tripDays(trip) + ' 天</div>' +
        '<button class="btn primary block mt12" data-start>' + STJ.icon('sparkle', 16) + '开始生成</button>'
        : '<div class="tiny dim">还没有旅行，先建一次。</div>') +
      '</div>' +

      '<div class="card mt12"><div class="card-h"><h3>能力边界</h3></div>' +
      '<ul class="small muted" style="padding-left:16px;line-height:1.9">' +
      '<li>只做提示，不做决定；写入前必须由你确认</li>' +
      '<li>每次发送前都会列出将外发的数据范围</li>' +
      '<li>不会自动上传全部旅行资料，照片与日记正文不发送</li>' +
      '<li>生成内容会标注来源，且不会覆盖你的原始记录</li>' +
      '<li><b>不能替代</b>官方签证政策、交通运营信息与实时预订信息的核验</li>' +
      '</ul></div>' +
      '<div style="height:70px"></div></div>';

    return {
      title: 'AI 行程草稿', back: true, html: html,
      mount: function (root) {
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-cfg]')) { configSheet(); return; }
          if (e.target.closest('[data-start]')) {
            if (!trip) { UI.toast('先建立一次旅行', 'warn'); return; }
            startDraft(trip);
          }
        });
      }
    };
  };
})(window);
