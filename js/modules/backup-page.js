/* ============================================================================
   modules/backup-page.js · 备份与恢复
   说明书 24.4 恢复流程：选择文件 → 校验 → 展示数据概况 → 选择模式 →
                     提示先备份当前数据 → 执行 → 校验结果 → 生成报告
   说明书 24.3 校验失败必须说明原因，不得直接开始导入。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  var pending = null;   // {ok, payload, blobs, summary, errors, warnings}

  STJ.pages.backup = function () {
    var age = STJ.backup.backupAgeDays();
    var last = STJ.backup.lastBackupAt();
    var lastRestore = R.get('metadata', 'last_restore');

    var html = '<div class="page">' +
      '<div class="page-head"><h1>备份与恢复</h1>' +
      '<p>数据只在你手里。定期导出是唯一可靠的保险</p></div>' +

      (age == null || age > 30
        ? '<div class="note warn mb12">' + STJ.icon('alert', 16) +
        '<div>' + (age == null ? '还没有做过备份。' : '已经 ' + age + ' 天没有备份了。') +
        '建议现在导出一次完整备份。<b>浏览器存储不是永久备份。</b></div></div>' : '') +

      '<div class="section"><div class="section-h"><h2>导出</h2></div>' +
      '<div class="card">' +
      '<div class="col" style="gap:8px">' +
      '<button class="btn primary block" data-exp="zip">' + STJ.icon('backup', 17) + '完整备份 ZIP（含全部附件）</button>' +
      '<button class="btn block" data-exp="json">' + STJ.icon('doc', 17) + '结构化数据 JSON（不含文件实体）</button>' +
      '<button class="btn block" data-exp="trip">' + STJ.icon('flag', 17) + '单次旅行包（只导出一次旅行）</button>' +
      '<button class="btn block" data-exp="csv">' + STJ.icon('download', 17) + '导出 CSV（费用 / 行程 / 地点 / 订单）</button>' +
      '</div>' +
      '<div class="tiny dim mt12">' +
      (last ? '上次导出：' + new Date(last).toLocaleString('zh-CN') + '（' + age + ' 天前）' : '还没有导出过') +
      '</div>' +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>ZIP 里包含 backup.json 与 attachments/ 目录下的实际文件。' +
      '<b>不会</b>自动上传到任何地方，文件会存到你选择的位置。</div></div>' +
      '</div></div>' +

      '<div class="section"><div class="section-h"><h2>恢复</h2></div>' +
      '<div class="card">' +
      '<div class="drop-zone" id="dz">' + STJ.icon('upload', 26) +
      '<div class="mt8 small">选择备份文件（.zip 或 .json）</div>' +
      '<div class="tiny dim mt4">导入前会先校验格式、版本与完整性</div></div>' +
      '<input type="file" id="bfile" accept=".zip,.json,application/zip,application/json" style="display:none">' +
      '<div id="verifyBox" class="mt12"></div>' +
      '</div></div>' +

      (lastRestore ? '<div class="section"><div class="section-h"><h2>上次恢复</h2></div>' +
        '<div class="card flat"><div class="small">' +
        new Date(lastRestore.at).toLocaleString('zh-CN') + ' · 模式：' +
        ({ overwrite: '完整覆盖', merge: '合并', trip: '指定旅行' }[lastRestore.mode] || lastRestore.mode) +
        '</div><div class="tiny dim mt4">导入 ' +
        Object.keys((lastRestore.report && lastRestore.report.imported) || {}).length + ' 类记录，附件 ' +
        ((lastRestore.report && lastRestore.report.attachments) || 0) + ' 个</div></div></div>' : '') +

      '<div class="section"><div class="section-h"><h2>跨设备迁移</h2></div>' +
      '<div class="card"><ol class="small muted" style="padding-left:18px;line-height:1.9">' +
      '<li>在旧设备导出 ZIP 备份</li>' +
      '<li>通过「文件」App、隔空投送或数据线传到新设备</li>' +
      '<li>在新设备打开星轨绘卷 → 备份与恢复 → 选择该文件</li>' +
      '<li>选择「合并」或「完整覆盖」，确认后完成</li>' +
      '</ol>' +
      '<div class="note mt12">' + STJ.icon('info', 16) +
      '<div>这是<b>手动迁移，不是自动同步</b>。迁移后两台设备的数据各自独立演进，' +
      '不会互相同步。</div></div></div></div>' +

      '<div style="height:70px"></div></div>';

    return {
      title: '备份与恢复', back: true, html: html,
      mount: function (root) {
        var dz = root.querySelector('#dz');
        var file = root.querySelector('#bfile');
        var box = root.querySelector('#verifyBox');

        dz.addEventListener('click', function () { file.click(); });
        dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('over'); });
        dz.addEventListener('dragleave', function () { dz.classList.remove('over'); });
        dz.addEventListener('drop', function (e) {
          e.preventDefault();
          dz.classList.remove('over');
          if (e.dataTransfer.files && e.dataTransfer.files[0]) handle(e.dataTransfer.files[0], box);
        });
        file.addEventListener('change', function () {
          if (file.files && file.files[0]) handle(file.files[0], box);
        });

        root.addEventListener('click', function (e) {
          var exp = e.target.closest('[data-exp]');
          if (!exp) return;
          var kind = exp.getAttribute('data-exp');
          if (kind === 'zip') doExport('zip', 'all');
          else if (kind === 'json') doExport('json', 'all');
          else if (kind === 'trip') tripPicker();
          else if (kind === 'csv') csvPicker();
        });
      }
    };
  };

  /* ---------------- 导出 ---------------- */
  function doExport(kind, scope, tripId) {
    UI.toast('正在打包…', '', 1500);
    var p = kind === 'zip'
      ? STJ.backup.exportZip(scope, tripId)
      : STJ.backup.exportJson(scope, tripId);
    return p.then(function (res) {
      return STJ.backup.markBackup(kind).then(function () {
        UI.toast('已导出' + (res.attachments != null ? '（含 ' + res.attachments + ' 个附件）' : '') +
          '，共 ' + res.count + ' 条记录', 'ok', 5000);
        STJ.router.render();
      });
    }).catch(function (e) {
      UI.toast('导出失败：' + (e.message || '未知原因'), 'err', 5200);
    });
  }

  function tripPicker() {
    var trips = R.all('trips');
    if (!trips.length) { UI.toast('还没有旅行可以导出', 'warn'); return; }
    var html = '<div class="col" style="gap:6px">' + trips.map(function (t) {
      return '<button class="list-row" data-pick="' + U.attr(t.id) + '">' +
        '<span class="lr-ico">' + STJ.icon('flag', 17) + '</span>' +
        '<span class="lr-name nowrap">' + U.esc(t.title) + '</span>' +
        '<span class="lr-val tiny">' + U.fmtDate(t.startDate, 'md') + '</span></button>';
    }).join('') + '</div>';
    var sh = UI.sheet({ title: '选择要导出的旅行', body: html });
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pick]');
      if (!b) return;
      sh.close();
      doExport('zip', 'trip', b.getAttribute('data-pick'));
    });
  }

  function csvPicker() {
    var stores = [
      { k: 'expenses', label: '费用' }, { k: 'itinerary', label: '行程' },
      { k: 'places', label: '地点' }, { k: 'bookings', label: '订单' },
      { k: 'todos', label: '待办' }, { k: 'diary', label: '日记' }
    ];
    var html = '<div class="col" style="gap:6px">' + stores.map(function (s) {
      return '<button class="list-row" data-csv="' + s.k + '">' +
        '<span class="lr-ico">' + STJ.icon('doc', 17) + '</span>' +
        '<span class="lr-name">' + s.label + '</span>' +
        '<span class="lr-val tiny">全部旅行</span></button>';
    }).join('') + '</div>' +
      '<div class="tiny dim mt12">CSV 用于表格查看与分析。含附件的内容请用 ZIP 备份。</div>';
    var sh = UI.sheet({ title: '导出 CSV', body: html });
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-csv]');
      if (!b) return;
      var st = b.getAttribute('data-csv');
      sh.close();
      var n = STJ.exporter.exportCsv(st, null);
      UI.toast('已导出 ' + n + ' 条记录');
    });
  }

  /* ---------------- 校验 + 恢复 ---------------- */
  function handle(f, box) {
    box.innerHTML = '<div class="card flat"><div class="row" style="gap:8px">' +
      '<span class="skel" style="width:20px;height:20px;border-radius:50%"></span>' +
      '<span class="small">正在校验 ' + U.esc(f.name) + '…</span></div></div>';

    STJ.backup.verify(f).then(function (res) {
      pending = res;
      if (!res.ok) {
        box.innerHTML = '<div class="card" style="border-color:rgba(239,115,125,.5)">' +
          '<div class="card-h"><h3 style="color:var(--err)">无法导入</h3></div>' +
          res.errors.map(function (e) {
            return '<div class="row" style="gap:7px;margin-bottom:6px"><span style="color:var(--err)">' +
              STJ.icon('alert', 14) + '</span><span class="small">' + U.esc(e) + '</span></div>';
          }).join('') +
          '<div class="tiny dim mt8">文件没有被导入，现有数据完全不受影响。</div></div>';
        return;
      }
      var s = res.summary;
      box.innerHTML = '<div class="card">' +
        '<div class="card-h"><h3>校验通过</h3><div class="h-act">' +
        '<span class="badge" data-tone="ok">可用</span></div></div>' +
        '<dl>' +
        kv('备份时间', s.exportedAt ? new Date(s.exportedAt).toLocaleString('zh-CN') : '未知') +
        kv('范围', s.scope === 'trip' ? '单次旅行' : '全部数据') +
        kv('程序版本', 'v' + s.build) +
        kv('数据版本', '格式 ' + s.formatVersion + ' / 结构 ' + s.dbVersion) +
        kv('记录总数', s.totalRecords) +
        kv('旅行 / 行程 / 费用', s.trips + ' / ' + s.itinerary + ' / ' + s.expenses) +
        kv('附件', (s.attachmentCount || 0) + ' 个') +
        kv('校验值', s.checksumAlgo || '无') +
        '</dl>' +
        (res.warnings.length ? '<div class="note warn mt12">' + STJ.icon('alert', 16) +
          '<div>' + res.warnings.map(U.esc).join('<br>') + '</div></div>' : '') +
        '<div class="row mt12" style="gap:8px">' +
        '<button class="btn block" data-cancel>取消</button>' +
        '<button class="btn primary block" data-mode>选择恢复方式</button></div></div>';

      box.querySelector('[data-cancel]').onclick = function () {
        pending = null;
        box.innerHTML = '';
      };
      box.querySelector('[data-mode]').onclick = function () { chooseMode(res, box); };
    });
  }

  function kv(l, v) {
    return '<div class="kv"><dt>' + l + '</dt><dd>' + U.esc(v == null ? '—' : v) + '</dd></div>';
  }

  function chooseMode(res, box) {
    var s = res.summary;
    var html = '<p class="small muted">选择恢复方式。不确定时选「合并」，它不会删除你现有的数据。</p>' +
      '<div class="col mt12" style="gap:8px">' +
      '<button class="btn block" data-mode="merge">' + STJ.icon('swap', 16) + '合并恢复（推荐）</button>' +
      '<button class="btn block danger" data-mode="overwrite">' + STJ.icon('alert', 16) + '完整覆盖恢复</button>' +
      (s.scope === 'trip' || s.tripId ? '<button class="btn block" data-mode="trip">' +
        STJ.icon('flag', 16) + '只导入这一次旅行</button>' : '') +
      '</div>' +
      '<div class="note warn mt12">' + STJ.icon('alert', 16) +
      '<div>执行前请确认已导出当前数据的备份。恢复过程不会删除旧数据库，但覆盖模式会清空当前记录。</div></div>';

    var sh = UI.sheet({ title: '恢复方式', body: html });
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (!b) return;
      var mode = b.getAttribute('data-mode');
      sh.close();
      if (mode === 'overwrite') confirmOverwrite(res, box);
      else if (mode === 'trip') runRestore(res, { mode: 'trip', tripId: res.payload.tripId }, box);
      else conflictChoice(res, box);
    });
  }

  function confirmOverwrite(res, box) {
    UI.dialog({
      title: '完整覆盖恢复',
      text: '这会先清空当前设备上的全部记录，再写入备份内容。当前数据将无法恢复，除非你刚刚导出过备份。',
      okText: '我已备份，继续', cancelText: '取消', danger: true
    }).then(function (ok) {
      if (!ok) return;
      conflictChoice(res, box, true);
    });
  }

  function conflictChoice(res, box, overwrite) {
    var html = '<p class="small muted">如果备份里和本机有同 ID 的记录，怎么处理？</p>' +
      '<div class="col mt12" style="gap:8px">' +
      '<button class="btn block primary" data-c="newer">保留较新的修改（推荐）</button>' +
      '<button class="btn block" data-c="skip">保留本机现有记录</button></div>';
    var sh = UI.sheet({ title: '冲突处理', body: html });
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-c]');
      if (!b) return;
      sh.close();
      runRestore(res, {
        mode: overwrite ? 'overwrite' : 'merge',
        conflict: b.getAttribute('data-c')
      }, box);
    });
  }

  function runRestore(res, opt, box) {
    box.innerHTML = '<div class="card flat"><div class="small">正在恢复，请不要关闭页面…</div>' +
      '<div class="bar mt8"><i style="width:40%"></i></div></div>';

    STJ.backup.restore(res, opt).then(function (report) {
      return STJ.backup.restoreAttachments(res).then(function (n) {
        report.attachments = n;
        return report;
      });
    }).then(function (report) {
      var imported = Object.keys(report.imported).reduce(function (s, k) { return s + report.imported[k]; }, 0);
      var skipped = Object.keys(report.skipped).reduce(function (s, k) { return s + report.skipped[k]; }, 0);

      box.innerHTML = '<div class="card" style="border-color:rgba(88,201,165,.45)">' +
        '<div class="card-h"><h3 style="color:var(--ok)">恢复完成</h3></div>' +
        '<dl>' +
        kv('方式', { overwrite: '完整覆盖', merge: '合并', trip: '指定旅行' }[report.mode]) +
        kv('写入记录', imported) +
        kv('跳过记录', skipped) +
        kv('附件写入', report.attachments) +
        kv('耗时', ((report.finishedAt - report.startedAt) / 1000).toFixed(1) + ' 秒') +
        '</dl>' +
        (report.notes.length ? '<div class="tiny dim mt8">' + report.notes.map(U.esc).join('<br>') + '</div>' : '') +
        '<button class="btn primary block mt12" data-go>回到首页</button></div>';

      box.querySelector('[data-go]').onclick = function () { STJ.router.go('home'); };
      pending = null;
      UI.toast('恢复完成，共写入 ' + imported + ' 条记录', 'ok', 4800);
    }).catch(function (e) {
      box.innerHTML = '<div class="card" style="border-color:rgba(239,115,125,.5)">' +
        '<div class="card-h"><h3 style="color:var(--err)">恢复失败</h3></div>' +
        '<p class="small muted">' + U.esc(e.message || '未知原因') + '</p>' +
        '<div class="note warn mt12">' + STJ.icon('alert', 16) +
        '<div>失败时不会清空原有数据（覆盖模式已清空的部分需要重新导入一次）。</div></div></div>';
      UI.toast('恢复失败：' + (e.message || ''), 'err', 5200);
    });
  }

  STJ.backupPageUI = { doExport: doExport };
})(window);
