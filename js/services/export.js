/* ============================================================================
   services/export.js · 导出
   说明书 24.1：CSV 用于表格查看与分析；费用、地点、订单、行程可按表导出。
   说明书 13.4：浏览器通知不可靠，提供导出 ICS 文件的替代方案。
   说明书 22.4 / 10.1：GPX 用于路线导出，HTML 行程单用于打印与签证材料。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util;

  /* ---------------- CSV ---------------- */
  function csvCell(v) {
    if (v == null) return '';
    var s = String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCsv(rows) {
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  }

  function downloadCsv(rows, filename) {
    // 加 BOM，Excel 打开不乱码
    var blob = new Blob(['\ufeff' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    U.download(blob, filename);
  }

  var CSV_COLUMNS = {
    expenses: ['日期', '名称', '分类', '金额', '币种', '折算金额', '折算币种', '汇率', '汇率日期',
      '支付方式', '支付人', '支付状态', '备注'],
    itinerary: ['日期', '开始时间', '结束时间', '名称', '类型', '地点', '地址', '交通方式',
      '预计花费', '币种', '时长(分钟)', '状态', '备注'],
    places: ['名称', '分类', '国家', '城市', '地址', '纬度', '经度', '电话', '网址', '开放时间',
      '门票', '币种', '推荐时长', '评分', '备注'],
    bookings: ['名称', '类型', '平台', '订单号', '预订日期', '使用日期', '金额', '币种',
      '支付状态', '订单状态', '备注'],
    todos: ['名称', '所属旅行', '截止日期', '优先级', '状态', '备注'],
    diary: ['日期', '标题', '地点', '天气', '心情', '评分', '正文']
  };

  function travelerName(id) {
    var t = id ? STJ.repo.get('travelers', id) : null;
    return t ? t.name : '';
  }

  function buildRows(store, tripId) {
    var base = STJ.currency.base();
    var list = tripId ? STJ.repo.byTrip(store, tripId) : STJ.repo.all(store);

    if (store === 'expenses') {
      return [CSV_COLUMNS.expenses].concat(list.map(function (e) {
        var conv = STJ.currency.withRecordRate(e, base);
        return [e.date, e.title, e.category, U.toMajor(e.amountMinor, e.currency), e.currency,
          U.toMajor(conv, base), base, e.rate || 1, e.rateDate || '',
          e.payMethod, travelerName(e.payer), e.payStatus, e.note];
      }));
    }
    if (store === 'itinerary') {
      return [CSV_COLUMNS.itinerary].concat(list
        .sort(function (a, b) { return (a.date + (a.startTime || '99')) < (b.date + (b.startTime || '99')) ? -1 : 1; })
        .map(function (i) {
          var place = i.placeId ? STJ.repo.get('places', i.placeId) : null;
          return [i.date, i.startTime, i.endTime, i.title, i.type,
            place ? place.name : i.placeName, i.address, i.transport,
            U.toMajor(i.estCost || 0, i.currency), i.currency, i.duration, i.status, i.notes];
        }));
    }
    if (store === 'places') {
      return [CSV_COLUMNS.places].concat(list.map(function (p) {
        return [p.name, p.category, p.country, p.city, p.address, p.lat, p.lng, p.phone,
          p.website, p.hours, p.freeEntry ? '免费' : U.toMajor(p.ticketMinor || 0, p.ticketCurrency),
          p.ticketCurrency, p.duration, p.rating, p.note];
      }));
    }
    if (store === 'bookings') {
      return [CSV_COLUMNS.bookings].concat(list.map(function (b) {
        return [b.title, b.type, b.platform, b.no, b.bookDate, b.useDate,
          U.toMajor(b.amountMinor || 0, b.currency), b.currency, b.payStatus, b.status, b.note];
      }));
    }
    if (store === 'todos') {
      return [CSV_COLUMNS.todos].concat(list.map(function (t) {
        var trip = t.tripId ? STJ.repo.get('trips', t.tripId) : null;
        return [t.title, trip ? trip.title : '', t.dueDate, t.priority, t.done ? '已完成' : '未完成', t.notes];
      }));
    }
    if (store === 'diary') {
      return [CSV_COLUMNS.diary].concat(list.map(function (d) {
        return [d.date, d.title, d.placeName, d.weather, d.mood, d.rating,
          String(d.body || '').replace(/\n/g, ' ')];
      }));
    }
    return [['无数据']];
  }

  function exportCsv(store, tripId, filename) {
    var rows = buildRows(store, tripId);
    var name = filename || (STJ.schema.STORES[store].label + '-' + U.stamp() + '.csv');
    downloadCsv(rows, name);
    return rows.length - 1;
  }

  /* ---------------- ICS ---------------- */
  function icsDate(dateStr, timeStr) {
    var d = dateStr.replace(/-/g, '');
    var t = (timeStr || '09:00').replace(':', '') + '00';
    return d + 'T' + t;
  }

  function icsEsc(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;')
      .replace(/,/g, '\\,').replace(/\n/g, '\\n');
  }

  function buildIcs(tripId) {
    var trip = STJ.repo.get('trips', tripId);
    if (!trip) return '';
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//星轨绘卷//Stellar Travel Journal//CN',
      'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsEsc(trip.title)];

    function ev(uid, date, start, end, title, desc, loc) {
      if (!date) return;
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + uid + '@stellar-travel-journal');
      lines.push('DTSTAMP:' + icsDate(U.todayStr(), '00:00'));
      lines.push('DTSTART:' + icsDate(date, start));
      if (end && end.length <= 5) lines.push('DTEND:' + icsDate(date, end));
      lines.push('SUMMARY:' + icsEsc(title));
      if (desc) lines.push('DESCRIPTION:' + icsEsc(desc));
      if (loc) lines.push('LOCATION:' + icsEsc(loc));
      lines.push('END:VEVENT');
    }

    STJ.repo.byTrip('itinerary', tripId).forEach(function (i) {
      ev(i.id, i.date, i.startTime || '09:00', i.endTime, i.title,
        [i.type, i.notes].filter(Boolean).join(' · '), i.address || i.placeName);
    });

    STJ.repo.byTrip('transport', tripId).forEach(function (t) {
      var d = String(t.departTime || '').slice(0, 10);
      var tm = String(t.departTime || '').slice(11, 16);
      ev('tr_' + t.id, d, tm, '', (t.mode || '交通') + ' ' + (t.no || '') + ' ' +
        (t.fromName || '') + ' → ' + (t.toName || ''), t.note, t.fromName);
    });

    STJ.repo.byTrip('accommodations', tripId).forEach(function (a) {
      ev('ac_' + a.id, a.checkIn, a.checkInTime || '15:00', '', '入住 ' + a.name, a.address, a.address);
      ev('ac_out_' + a.id, a.checkOut, a.checkOutTime || '12:00', '', '退房 ' + a.name, a.address, a.address);
    });

    STJ.repo.byTrip('bookings', tripId).forEach(function (b) {
      if (!b.useDate) return;
      ev('bk_' + b.id, b.useDate, b.useTime || '09:00', '', '订单：' + (b.title || b.type),
        [b.no, b.platform].filter(Boolean).join(' · '), '');
    });

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  function exportIcs(tripId) {
    var trip = STJ.repo.get('trips', tripId);
    var text = buildIcs(tripId);
    if (!text) return 0;
    var blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
    U.download(blob, (trip ? trip.title : '行程') + '-' + U.stamp() + '.ics');
    return (text.match(/BEGIN:VEVENT/g) || []).length;
  }

  /* ---------------- GPX ---------------- */
  function exportGpx(tripId) {
    var trip = STJ.repo.get('trips', tripId);
    var items = STJ.repo.byTrip('itinerary', tripId)
      .filter(function (i) { return i.lat != null && i.lng != null; })
      .sort(function (a, b) {
        return (a.date + (a.startTime || '')) < (b.date + (b.startTime || '')) ? -1 : 1;
      });
    if (!items.length) return 0;

    var wpts = items.map(function (i) {
      return '  <wpt lat="' + i.lat + '" lon="' + i.lng + '"><name>' + xmlEsc(i.title) + '</name>' +
        '<desc>' + xmlEsc(i.date + ' ' + (i.startTime || '')) + '</desc></wpt>';
    }).join('\n');
    var trkpts = items.map(function (i) {
      return '      <trkpt lat="' + i.lat + '" lon="' + i.lng + '"><name>' + xmlEsc(i.title) + '</name></trkpt>';
    }).join('\n');

    var gpx = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<gpx version="1.1" creator="星轨绘卷 Stellar Travel Journal" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      '  <metadata><name>' + xmlEsc(trip ? trip.title : '行程') + '</name></metadata>\n' +
      wpts + '\n  <trk><name>' + xmlEsc(trip ? trip.title : '行程') + '</name><trkseg>\n' +
      trkpts + '\n  </trkseg></trk>\n</gpx>';
    U.download(new Blob([gpx], { type: 'application/gpx+xml' }), (trip ? trip.title : 'route') + '.gpx');
    return items.length;
  }

  function xmlEsc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------------- HTML 行程单 ---------------- */
  /**
   * @param {string} tripId
   * @param {{lang:'zh'|'en', includeCost:boolean}} opt
   */
  function buildItineraryHtml(tripId, opt) {
    opt = opt || {};
    var trip = STJ.repo.get('trips', tripId);
    if (!trip) return '';
    var en = opt.lang === 'en';
    var items = STJ.repo.byTrip('itinerary', tripId).sort(function (a, b) {
      return (a.date + (a.startTime || '99:99')) < (b.date + (b.startTime || '99:99')) ? -1 : 1;
    });
    var byDate = U.groupBy(items, function (i) { return i.date; });
    var dates = Object.keys(byDate).sort();
    var destText = (trip.destinations || []).map(function (d) { return d.name; }).filter(Boolean).join(' / ');

    var rows = dates.map(function (d, di) {
      var dayItems = byDate[d];
      var list = dayItems.map(function (i) {
        var place = i.placeId ? STJ.repo.get('places', i.placeId) : null;
        return '<tr><td class="t">' + U.esc(i.startTime || '—') + (i.endTime ? '–' + U.esc(i.endTime) : '') +
          '</td><td><b>' + U.esc(i.title) + '</b>' +
          (i.address || (place && place.address) ? '<div class="addr">' +
            U.esc(i.address || (place && place.address)) + '</div>' : '') +
          (i.notes ? '<div class="note">' + U.esc(i.notes) + '</div>' : '') +
          '</td><td class="c">' + U.esc(i.type) + '</td>' +
          (opt.includeCost ? '<td class="c">' + (i.estCost ? U.fmtMinor(i.estCost, i.currency) : '—') + '</td>' : '') +
          '</tr>';
      }).join('');
      return '<h3>' + (en ? 'Day ' + (di + 1) : '第 ' + (di + 1) + ' 天') + ' · ' +
        U.esc(U.fmtDate(d, en ? 'ymd' : 'mdw')) + '</h3>' +
        '<table><thead><tr><th>' + (en ? 'Time' : '时间') + '</th><th>' +
        (en ? 'Activity' : '安排') + '</th><th>' + (en ? 'Type' : '类型') + '</th>' +
        (opt.includeCost ? '<th>' + (en ? 'Est. cost' : '预计花费') + '</th>' : '') +
        '</tr></thead><tbody>' + list + '</tbody></table>';
    }).join('');

    var stays = STJ.repo.byTrip('accommodations', tripId).map(function (a) {
      return '<li><b>' + U.esc(a.name) + '</b> ' + U.esc(a.checkIn) + ' → ' + U.esc(a.checkOut) +
        (a.address ? '<div class="addr">' + U.esc(a.address) + '</div>' : '') + '</li>';
    }).join('');

    var trans = STJ.repo.byTrip('transport', tripId).map(function (t) {
      return '<li><b>' + U.esc(t.mode || '') + ' ' + U.esc(t.no || '') + '</b> ' +
        U.esc(t.fromName || '') + ' → ' + U.esc(t.toName || '') +
        '<div class="addr">' + U.esc(t.departTime || '') + (t.arriveTime ? ' → ' + U.esc(t.arriveTime) : '') + '</div></li>';
    }).join('');

    return '<!DOCTYPE html><html lang="' + (en ? 'en' : 'zh-CN') + '"><head><meta charset="utf-8">' +
      '<title>' + U.esc(trip.title) + '</title><style>' +
      'body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1a1a1a;max-width:760px;margin:32px auto;padding:0 22px;line-height:1.6}' +
      'h1{font-size:24px;margin-bottom:4px}h2{font-size:16px;margin:26px 0 8px;border-bottom:1px solid #ddd;padding-bottom:5px}' +
      'h3{font-size:14px;margin:18px 0 6px;color:#333}.meta{color:#666;font-size:13px}' +
      'table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px}' +
      'th,td{border:1px solid #e2e2e2;padding:7px 9px;text-align:left;vertical-align:top}' +
      'th{background:#f6f7f9;font-weight:600;font-size:12px;color:#555}' +
      'td.t{white-space:nowrap;width:78px;color:#444}.c{text-align:center;white-space:nowrap}' +
      '.addr{color:#777;font-size:12px;margin-top:2px}.note{color:#8a6d3b;font-size:12px;margin-top:2px}' +
      'ul{padding-left:18px;font-size:13px}li{margin-bottom:6px}' +
      '@media print{body{margin:0;max-width:none}h3{page-break-after:avoid}}' +
      '</style></head><body>' +
      '<h1>' + U.esc(trip.title) + '</h1>' +
      '<div class="meta">' + U.esc(trip.startDate) + ' → ' + U.esc(trip.endDate) +
      (destText ? ' · ' + U.esc(destText) : '') + ' · ' + (en ? 'Stellar Travel Journal' : '星轨绘卷') + '</div>' +
      (trans ? '<h2>' + (en ? 'Transportation' : '交通') + '</h2><ul>' + trans + '</ul>' : '') +
      (stays ? '<h2>' + (en ? 'Accommodation' : '住宿') + '</h2><ul>' + stays + '</ul>' : '') +
      '<h2>' + (en ? 'Daily Itinerary' : '每日行程') + '</h2>' + rows +
      '</body></html>';
  }

  function exportItineraryHtml(tripId, opt) {
    var html = buildItineraryHtml(tripId, opt);
    if (!html) return false;
    var trip = STJ.repo.get('trips', tripId);
    U.download(new Blob([html], { type: 'text/html;charset=utf-8' }),
      (trip ? trip.title : '行程') + (opt && opt.lang === 'en' ? '-EN' : '') + '.html');
    return true;
  }

  function openItineraryPrint(tripId, opt) {
    var html = buildItineraryHtml(tripId, opt);
    var w = window.open('', '_blank');
    if (!w) { STJ.ui.toast('浏览器阻止了新窗口，请允许弹窗后重试', 'warn'); return; }
    w.document.write(html);
    w.document.close();
    setTimeout(function () { try { w.print(); } catch (e) { } }, 600);
  }

  STJ.exporter = {
    exportCsv: exportCsv, buildRows: buildRows, CSV_COLUMNS: CSV_COLUMNS,
    exportIcs: exportIcs, buildIcs: buildIcs,
    exportGpx: exportGpx,
    buildItineraryHtml: buildItineraryHtml,
    exportItineraryHtml: exportItineraryHtml,
    openItineraryPrint: openItineraryPrint,
    downloadCsv: downloadCsv, toCsv: toCsv
  };
})(window);
