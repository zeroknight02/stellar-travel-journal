/* ============================================================================
   modules/routes.js · 路线记录
   说明书 10.2 字段：起点 / 终点 / 中途地点（有序）/ 交通方式 / 预计时间 /
                    预计距离 / 实际耗时 / 路线备注。
   本文件同时提供通用「记录分区」渲染器 STJ.recSection，供交通、住宿、订单等模块复用。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo, A = STJ.app, E = STJ.schema.ENUM;

  /* ============================ 通用记录分区 ============================ */
  /**
   * @param {{trip:object, store:string, title:string, subtitle?:string, addLabel?:string,
   *          emptyIcon?:string, emptyTitle:string, emptyText:string,
   *          renderCard:Function, openForm:Function, sort?:Function,
   *          filters?:Array, filterState?:object, extraHtml?:string, onMount?:Function}} cfg
   */
  function recSection(cfg) {
    var list = R.byTrip(cfg.store, cfg.trip.id);
    if (cfg.sort) list = list.slice().sort(cfg.sort);

    var filterHtml = '';
    if (cfg.filters && cfg.filters.length) {
      filterHtml = '<div class="hscroll mb12">' + cfg.filters.map(function (f) {
        return '<button class="chip' + (cfg.filterState && cfg.filterState[f.key] === f.value ? ' on' : '') +
          '" data-rf="' + U.attr(f.key) + '" data-rv="' + U.attr(f.value) + '">' + U.esc(f.label) + '</button>';
      }).join('') + '</div>';
    }

    var html = '<div class="page">' +
      (filterHtml || '') +
      (cfg.extraHtml || '') +
      (list.length
        ? '<div class="col" style="gap:8px">' + list.map(cfg.renderCard).join('') + '</div>'
        : UI.empty({
          icon: cfg.emptyIcon || 'list',
          title: cfg.emptyTitle,
          text: cfg.emptyText,
          actions: [{ label: cfg.addLabel || '新增', icon: 'plus', cls: 'primary', onClick: function () { cfg.openForm(null); } }]
        })) +
      '<div style="height:70px"></div></div>';

    return {
      title: cfg.title,
      subtitle: cfg.subtitle || (cfg.trip.title + ' · ' + A.tripDays(cfg.trip) + ' 天'),
      back: true,
      html: html,
      actions: '<button class="tb-btn" data-add aria-label="' + (cfg.addLabel || '新增') + '">' +
        STJ.icon('plus', 20) + '</button>',
      mount: function (root) {
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-add]')) { cfg.openForm(null); return; }
          var f = e.target.closest('[data-rf]');
          if (f && cfg.filterState) {
            cfg.filterState[f.getAttribute('data-rf')] = f.getAttribute('data-rv');
            STJ.router.render();
            return;
          }
          var card = e.target.closest('[data-rec]');
          if (card) {
            var rec = R.get(cfg.store, card.getAttribute('data-rec'));
            if (rec) cfg.openForm(rec);
            return;
          }
          if (cfg.onMount) cfg.onMount(root, e);
        });
      }
    };
  }

  STJ.recSection = recSection;

  /* ============================ 路线 ============================ */
  function fields(trip) {
    return [
      { key: 'date', label: '所属日期', type: 'date', default: trip.startDate },
      { key: 'mode', label: '交通方式', type: 'select', options: E.routeMode },
      { key: 'fromName', label: '起点', required: true, span: 2, placeholder: '地点名或坐标' },
      { key: 'toName', label: '终点', required: true, span: 2, placeholder: '地点名或坐标' },
      { key: 'viaText', label: '中途地点', span: 2, placeholder: '按顺序填写，用逗号分隔' },
      { key: 'estMin', label: '预计时间', type: 'number', min: 0, hint: '分钟' },
      { key: 'estKm', label: '预计距离', type: 'number', min: 0, step: 'any', hint: '公里' },
      { key: 'actualMin', label: '实际耗时', type: 'number', min: 0, hint: '旅行后回填，分钟' },
      { key: 'note', label: '路线备注', type: 'textarea', span: 2, rows: 2, placeholder: '换乘方式、注意事项' }
    ];
  }

  function openForm(trip, rec) {
    var isNew = !rec;
    STJ.form.open({
      title: isNew ? '新增路线' : '编辑路线',
      fields: fields(trip),
      value: rec ? Object.assign({}, rec, { viaText: (rec.via || []).join('，') })
        : { date: trip.startDate, mode: '步行' },
      onDelete: isNew ? null : function (s) {
        s.close();
        R.remove('routes', rec.id, { undoLabel: '删除路线' }).then(function () {
          UI.toast('已删除'); STJ.router.render();
        });
      },
      onSubmit: function (v) {
        var out = Object.assign({}, rec || {}, {
          tripId: trip.id,
          date: v.date || trip.startDate,
          mode: v.mode || '其他',
          fromName: v.fromName.trim(),
          toName: v.toName.trim(),
          via: (v.viaText || '').split(/[,，、]+/).map(function (s) { return s.trim(); }).filter(Boolean),
          estMin: Number(v.estMin) || 0,
          estKm: Number(v.estKm) || 0,
          actualMin: Number(v.actualMin) || 0,
          note: v.note || ''
        });
        if (!out.id) { out.id = U.uid('rt'); out.createdAt = Date.now(); }
        return R.save('routes', out, { undoLabel: isNew ? '新增路线' : '编辑路线' }).then(function () {
          UI.toast(isNew ? '路线已保存' : '已保存');
          STJ.router.render();
        });
      }
    });
  }

  function card(rec) {
    return '<div class="item" data-rec="' + U.attr(rec.id) + '">' +
      '<span class="item-ico" data-tone="primary">' + STJ.icon('route', 19) + '</span>' +
      '<span class="item-main">' +
      '<span class="item-title">' + U.esc(rec.fromName) + ' → ' + U.esc(rec.toName) + '</span>' +
      '<span class="item-sub">' +
      (rec.date ? '<span>' + U.fmtDate(rec.date, 'md') + '</span>' : '') +
      '<span>' + U.esc(rec.mode) + '</span>' +
      (rec.estMin ? '<span>' + U.durText(rec.estMin) + '</span>' : '') +
      (rec.estKm ? '<span>' + rec.estKm + ' km</span>' : '') +
      (rec.via && rec.via.length ? '<span>经 ' + U.esc(rec.via.join('、')) + '</span>' : '') +
      '</span></span></div>';
  }

  /* 旅行详情分区 */
  STJ.tripSection('routes', function (trip) {
    return recSection({
      trip: trip, store: 'routes', title: '路线记录',
      emptyIcon: 'route', emptyTitle: '还没有路线记录',
      emptyText: '把「从 A 到 B 怎么走」记下来，实际耗时日后可以回填。',
      addLabel: '新增路线', renderCard: card,
      openForm: function (rec) { openForm(trip, rec); },
      sort: function (a, b) { return (a.date || '') < (b.date || '') ? -1 : 1; }
    });
  });

  STJ.routesUI = { openForm: openForm, card: card, recSection: recSection };
})(window);
