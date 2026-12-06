/* ============================================================================
   modules/search-page.js · 全局搜索
   说明书 21.1：按类型分组、显示命中数量、点击直达详情；支持进一步筛选。
   说明书 21.2：常用筛选条件可保存为「筛选方案」。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  var state = { q: '', store: 'all' };
  var GROUP_ICON = {
    trips: 'flag', itinerary: 'calendar', places: 'pin', expenses: 'wallet',
    bookings: 'ticket', travel_diary: 'diary', guides: 'book', attachments: 'doc',
    transport: 'plane', accommodations: 'bed'
  };

  STJ.pages.search = function () {
    var res = state.q ? STJ.search.search(state.q, { store: state.store === 'all' ? null : state.store }) : { groups: [], total: 0 };
    var filters = STJ.search.savedFilters();

    var html = '<div class="page">' +
      '<div class="page-head"><h1>全局搜索</h1><p>旅行、行程、地点、费用、订单、日记、资料、附件</p></div>' +
      '<div class="input-row mb12">' +
      '<input class="input" id="sq" placeholder="输入关键词，例如：京都 / 拉面 / 订单号" value="' + U.attr(state.q) + '" autofocus>' +
      (state.q ? '<button class="btn icon" data-clear aria-label="清空">' + STJ.icon('close', 18) + '</button>' : '') +
      '</div>' +
      (filters.length ? '<div class="hscroll mb12">' + filters.map(function (f) {
        return '<button class="chip" data-saved="' + U.attr(f.name) + '">' + STJ.icon('filter', 12) +
          U.esc(f.name) + '</button>';
      }).join('') + '</div>' : '') +
      (state.q && res.total
        ? '<div class="row mb8" style="justify-content:space-between">' +
        '<span class="tiny dim">共 ' + res.total + ' 条结果</span>' +
        '<button class="btn xs ghost" data-save-filter>' + STJ.icon('filter', 12) + '存为筛选方案</button></div>' +
        res.groups.map(function (g) {
          return '<div class="mb12"><div class="tiny dim mb8">' + g.label + ' · ' + g.count + '</div>' +
            '<div class="card tight">' + g.items.map(function (it) {
              return '<button class="list-row" data-go="' + U.attr(it.route) + '">' +
                '<span class="lr-ico" data-tone="ice">' + STJ.icon(GROUP_ICON[it.store] || 'doc', 16) + '</span>' +
                '<span class="lr-name nowrap" style="flex:2">' + U.esc(it.title || '未命名') + '</span>' +
                '<span class="lr-val nowrap tiny" style="flex:3;text-align:right">' + U.esc(it.sub || '') + '</span>' +
                '</button>';
            }).join('') + '</div></div>';
        }).join('')
        : state.q
          ? UI.empty({
            icon: 'search', title: '没有找到「' + U.esc(state.q) + '」',
            text: '试试更短的关键词，或者换个说法。搜索覆盖旅行名、城市、行程标题、费用名称、订单号、日记正文。'
          })
          : UI.empty({
            icon: 'search', title: '搜点什么',
            text: '可以搜旅行名、目的地、景点、酒店、餐厅、行程、费用、日记正文、订单编号、资料标题、附件名。'
          })) +
      '<div style="height:70px"></div></div>';

    return {
      title: '全局搜索', back: true, html: html,
      mount: function (root) {
        var inp = root.querySelector('#sq');
        function apply(v) {
          state.q = v.trim();
          STJ.router.render();
          var again = document.getElementById('sq');
          if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
        }
        if (inp) {
          inp.addEventListener('input', U.debounce(function () { apply(inp.value); }, 320));
          inp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); apply(inp.value); }
          });
        }
        root.addEventListener('click', function (e) {
          if (e.target.closest('[data-clear]')) { state.q = ''; STJ.router.render(); return; }
          var go = e.target.closest('[data-go]');
          if (go) { STJ.router.go(go.getAttribute('data-go')); return; }
          var sv = e.target.closest('[data-saved]');
          if (sv) {
            var name = sv.getAttribute('data-saved');
            var f = STJ.search.savedFilters().filter(function (x) { return x.name === name; })[0];
            if (f && f.payload && f.payload.q) { state.q = f.payload.q; STJ.router.render(); }
            return;
          }
          if (e.target.closest('[data-save-filter]')) {
            UI.dialog({
              title: '保存筛选方案',
              html: '<input class="input" id="fname" placeholder="例如：今年境外游" value="' + U.attr(state.q) + '">',
              okText: '保存'
            }).then(function (ok) {
              if (!ok) return;
              var el = document.getElementById('fname');
              var nm = el ? el.value.trim() : '';
              if (!nm) return;
              STJ.search.saveFilter(nm, { q: state.q }).then(function () {
                UI.toast('已保存筛选方案');
                STJ.router.render();
              });
            });
          }
        });
      }
    };
  };
})(window);
