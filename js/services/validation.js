/* ============================================================================
   services/validation.js · 行程智能检查 · 住宿冲突检查 · 数据完整性检查
   说明书 8.6：检查结果仅作为建议，不得擅自修改用户安排；可逐条忽略。
   说明书 12.3：住宿冲突只做提示，不得自动修改或删除住宿记录。
   说明书 25.5：发现问题给出提示与修复建议，不得未经确认自动删除数据。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var U = STJ.util;

  /* ---------------- 地理距离 ---------------- */
  function distanceKm(a, b) {
    if (a == null || b == null || a.lat == null || b.lat == null) return null;
    var R = 6371;
    var dLat = (b.lat - a.lat) * Math.PI / 180;
    var dLng = (b.lng - a.lng) * Math.PI / 180;
    var la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return Math.round(R * 2 * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
  }

  /** 粗略通勤时间（分钟）：城市内 25km/h，城际 80km/h */
  function commuteMin(km) {
    if (km == null) return null;
    var speed = km > 40 ? 80 : 25;
    return Math.round(km / speed * 60) + 8;
  }

  /* ---------------- 营业时间解析 ---------------- */
  /** 支持 "09:00-17:00"、"09:00~17:00"、"9:00—17:00" 形式；跨午夜不处理 */
  function parseHours(text) {
    if (!text) return null;
    var m = /(\d{1,2})\s*[:：]\s*(\d{2})\s*[-~—–至]\s*(\d{1,2})\s*[:：]\s*(\d{2})/.exec(String(text));
    if (!m) return null;
    return { open: (+m[1]) * 60 + (+m[2]), close: (+m[3]) * 60 + (+m[4]) };
  }

  /* ---------------- 忽略记录 ---------------- */
  function dismissedKey(tripId) { return 'checks_dismissed_' + tripId; }
  function dismissed(tripId) { return STJ.repo.setting(dismissedKey(tripId), []) || []; }
  function dismiss(tripId, id) {
    var arr = dismissed(tripId);
    if (arr.indexOf(id) < 0) arr.push(id);
    return STJ.repo.setSetting(dismissedKey(tripId), arr);
  }
  function undismissAll(tripId) {
    return STJ.repo.setSetting(dismissedKey(tripId), []);
  }

  /* ---------------- 行程检查 ---------------- */
  /**
   * @param {string} tripId
   * @param {{date?:string}} [opt]
   * @returns {Array<{id,key,level,title,detail,date,itemIds}>}
   */
  function checkItinerary(tripId, opt) {
    opt = opt || {};
    var trip = STJ.repo.get('trips', tripId);
    if (!trip) return [];
    var items = STJ.repo.byTrip('itinerary', tripId);
    var config = STJ.repo.setting('check_config', {}) || {};
    var farKm = Number(config.farKm) || 50;
    var densityMax = Number(config.densityMax) || 8;
    var densityMin = Number(config.densityMin) || 600;

    var out = [];
    var skip = dismissed(tripId);

    function add(key, level, title, detail, date, itemIds) {
      var id = key + '|' + (date || '') + '|' + (itemIds || []).join(',');
      if (skip.indexOf(id) >= 0) return;
      out.push({ id: id, key: key, level: level, title: title, detail: detail, date: date, itemIds: itemIds || [] });
    }

    var dates = tripDates(trip);
    dates.forEach(function (date) {
      var day = items.filter(function (i) { return i.date === date && i.status !== '已取消'; })
        .sort(function (a, b) {
          var at = U.toMin(a.startTime), bt = U.toMin(b.startTime);
          if (at == null && bt == null) return (a.order || 0) - (b.order || 0);
          if (at == null) return 1;
          if (bt == null) return -1;
          return at - bt;
        });

      var timed = day.filter(function (i) { return U.toMin(i.startTime) != null; });
      var untimed = day.filter(function (i) { return U.toMin(i.startTime) == null; });

      /* 1. 时间重叠 */
      for (var i = 0; i < timed.length - 1; i++) {
        var a = timed[i], b = timed[i + 1];
        var aS = U.toMin(a.startTime);
        var aE = U.toMin(a.endTime) || (aS + (Number(a.duration) || defaultDur(a)));
        var bS = U.toMin(b.startTime);
        if (bS < aE) {
          add('overlap', 'warn', '行程时间重叠',
            '「' + a.title + '」预计到 ' + U.fromMin(aE) + '，与「' + b.title + '」的 ' + b.startTime + ' 重叠',
            date, [a.id, b.id]);
        }
      }

      /* 2/3. 相邻行程距离过远 · 交通时间不足
         交通类条目本身就是「从 A 到 B」，与前后条目距离远是正常的，
         不能据此提示距离过远，否则长途航班会被误报。 */
      for (var j = 0; j < timed.length - 1; j++) {
        var p = timed[j], q = timed[j + 1];
        if (p.type === '交通' || q.type === '交通') continue;
        var km = distanceKm(p, q);
        if (km == null) continue;
        var pE = U.toMin(p.endTime) || (U.toMin(p.startTime) + (Number(p.duration) || defaultDur(p)));
        var qS = U.toMin(q.startTime);
        var gap = qS - pE;
        if (km > farKm) {
          add('far', 'warn', '相邻行程距离过远',
            '「' + p.title + '」→「' + q.title + '」直线约 ' + km + ' km，建议确认交通方式',
            date, [p.id, q.id]);
        }
        var need = commuteMin(km);
        if (need != null && gap >= 0 && gap < need) {
          add('travel', 'err', '交通时间不足',
            '「' + p.title + '」→「' + q.title + '」约 ' + km + ' km，预计需 ' + U.durText(need) +
            '，但间隔只有 ' + U.durText(gap), date, [p.id, q.id]);
        }
      }

      /* 4. 预约时间冲突 */
      timed.forEach(function (it) {
        if (!it.bookingTime) return;
        var bt = U.toMin(it.bookingTime);
        if (bt == null) return;
        timed.forEach(function (other) {
          if (other.id === it.id) return;
          var os = U.toMin(other.startTime);
          var oe = U.toMin(other.endTime) || (os + (Number(other.duration) || defaultDur(other)));
          if (bt > os && bt < oe) {
            add('booking', 'warn', '预约时间冲突',
              '「' + it.title + '」的预约时间 ' + it.bookingTime + ' 落在「' + other.title + '」行程内',
              date, [it.id, other.id]);
          }
        });
      });

      /* 5. 营业时间冲突 */
      timed.forEach(function (it) {
        if (!it.placeId) return;
        var place = STJ.repo.get('places', it.placeId);
        if (!place || !place.hours) return;
        var h = parseHours(place.hours);
        if (!h) return;
        var s = U.toMin(it.startTime);
        if (s != null && (s < h.open || s >= h.close)) {
          add('hours', 'warn', '营业时间冲突',
            '「' + it.title + '」安排在 ' + it.startTime + '，而 ' + place.name + ' 开放时间为 ' + place.hours,
            date, [it.id]);
        }
      });

      /* 6. 住宿入住冲突 */
      var stay = STJ.repo.byTrip('accommodations', tripId).filter(function (a) {
        return a.checkIn && a.checkOut && (date >= a.checkIn && date < a.checkOut);
      })[0];
      if (stay) {
        var ci = U.toMin(stay.checkInTime || '15:00');
        var co = U.toMin(stay.checkOutTime || '12:00');
        timed.forEach(function (it) {
          if (it.type !== '酒店') return;
          var s = U.toMin(it.startTime);
          if (s == null) return;
          if (s < ci - 60 && date === stay.checkIn) {
            add('checkin', 'warn', '入住时间偏早',
              '「' + stay.name + '」通常 ' + (stay.checkInTime || '15:00') + ' 后入住，行程安排在 ' + it.startTime,
              date, [it.id]);
          }
        });
      }

      /* 8. 行程密度过高 */
      var loadMin = timed.reduce(function (sum, it) {
        return sum + (Number(it.duration) || defaultDur(it));
      }, 0);
      if (timed.length > densityMax || loadMin > densityMin) {
        add('density', 'warn', '行程密度偏高',
          '当天 ' + timed.length + ' 条行程，预计占用 ' + U.durText(loadMin) + '，建议留出机动时间',
          date, timed.map(function (x) { return x.id; }));
      }
    });

    /* 9. 日期遗漏（聚合为一条，避免逐日刷屏） */
    var emptyDates = dates.filter(function (date) {
      return !items.some(function (i) { return i.date === date && i.status !== '已取消'; });
    });
    if (emptyDates.length) {
      var futureEmpty = emptyDates.filter(function (d) { return d >= U.todayStr(); });
      var show = (futureEmpty.length ? futureEmpty : emptyDates).slice(0, 4)
        .map(function (d) { return U.fmtDate(d, 'md'); }).join('、');
      add('empty', 'muted',
        emptyDates.length === 1 ? '这一天还没有安排' : '有 ' + emptyDates.length + ' 天还没有安排',
        show + (emptyDates.length > 4 ? ' 等' : '') +
        (futureEmpty.length ? ' 还没有行程' : ' 没有留下记录'),
        null, []);
    }

    /* 7. 跨城衔接不足（城市切换当日）
       判定基准必须是「前一天最后停留的城市」，不能用当天第一条行程的城市：
       旅行日的第一条往往是出发地的航班，会把「大阪落地、当晚已到京都」
       误判成次日还要从大阪赶去京都。 */
    var byDate = {};
    items.forEach(function (it) {
      if (!it.city) return;
      (byDate[it.date] = byDate[it.date] || []).push(it);
    });
    Object.keys(byDate).forEach(function (dt) {
      byDate[dt].sort(function (a, b) {
        var am = U.toMin(a.startTime), bm = U.toMin(b.startTime);
        if (am == null && bm == null) return (a.order || 0) - (b.order || 0);
        if (am == null) return 1;
        if (bm == null) return -1;
        return am - bm;
      });
    });
    var dlist = Object.keys(byDate).sort();
    for (var k = 1; k < dlist.length; k++) {
      var prevList = byDate[dlist[k - 1]];
      var prevLast = prevList[prevList.length - 1].city;
      var curList = byDate[dlist[k]];
      var first = curList[0];
      if (!first || first.city === prevLast) continue;
      if (!first.startTime) continue;
      if (U.toMin(first.startTime) < 12 * 60) {
        add('crosscity', 'warn', '跨城衔接偏紧',
          dlist[k] + ' 从 ' + prevLast + ' 转到 ' + first.city +
          '，但当天 ' + first.startTime + ' 已安排「' + first.title + '」',
          dlist[k], [first.id]);
      }
    }

    return out;
  }

  function defaultDur(it) {
    if (it.type === '餐饮') return 60;
    if (it.type === '交通') return 60;
    if (it.type === '休息') return 40;
    return 90;
  }

  function tripDates(trip) {
    var out = [];
    var d0 = U.toDate(trip.startDate), d1 = U.toDate(trip.endDate);
    if (!d0) return out;
    var n = Math.max(1, U.diffDays(d0, d1) + 1);
    if (n > 400) n = 400;
    for (var i = 0; i < n; i++) out.push(U.dateStr(U.addDays(d0, i)));
    return out;
  }

  /* ---------------- 住宿检查（说明书 12.3） ---------------- */
  function checkAccommodation(tripId) {
    var trip = STJ.repo.get('trips', tripId);
    if (!trip) return [];
    var all = STJ.repo.byTrip('accommodations', tripId)
      .filter(function (a) { return a.checkIn && a.checkOut; })
      .sort(function (a, b) { return a.checkIn < b.checkIn ? -1 : 1; });
    var out = [];

    /* 同一时间段重复预订 */
    for (var i = 0; i < all.length - 1; i++) {
      for (var j = i + 1; j < all.length; j++) {
        var a = all[i], b = all[j];
        if (a.checkIn < b.checkOut && b.checkIn < a.checkOut) {
          out.push({
            key: 'dup', level: 'err', title: '住宿重复预订',
            detail: '「' + a.name + '」与「' + b.name + '」的住宿区间重叠',
            ids: [a.id, b.id]
          });
        }
      }
    }

    /* 入住日期遗漏：逐晚检查 */
    var d0 = U.toDate(trip.startDate), d1 = U.toDate(trip.endDate);
    var nights = Math.max(0, U.diffDays(d0, d1));
    var gaps = [];
    for (var n = 0; n < nights; n++) {
      var night = U.dateStr(U.addDays(d0, n));
      var covered = all.some(function (x) { return night >= x.checkIn && night < x.checkOut; });
      if (!covered) gaps.push(night);
    }
    if (gaps.length) {
      out.push({
        key: 'gap', level: 'warn', title: '有 ' + gaps.length + ' 晚没有住宿记录',
        detail: gaps.slice(0, 6).map(function (d) { return U.fmtDate(d, 'md'); }).join('、') +
          (gaps.length > 6 ? ' 等' : '') + ' 还没有登记住宿',
        ids: []
      });
    }

    /* 退房日期与交通安排冲突 */
    var transports = STJ.repo.byTrip('transport', tripId);
    all.forEach(function (h) {
      transports.forEach(function (t) {
        if (!t.departTime) return;
        var tDate = String(t.departTime).slice(0, 10);
        var tTime = U.toMin(String(t.departTime).slice(11, 16));
        if (tDate !== h.checkOut) return;
        var co = U.toMin(h.checkOutTime || '12:00');
        if (tTime != null && tTime < co) {
          out.push({
            key: 'checkout', level: 'warn', title: '退房时间与交通冲突',
            detail: '「' + h.name + '」' + (h.checkOutTime || '12:00') + ' 退房，但 ' +
              (t.title || t.mode) + ' 在 ' + String(t.departTime).slice(11, 16) + ' 出发',
            ids: [h.id, t.id]
          });
        }
      });
    });

    return out;
  }

  /* ---------------- 数据完整性（说明书 25.5） ---------------- */
  function checkIntegrity() {
    var issues = [];
    var trips = STJ.repo.all('trips');
    var tripIds = {};
    trips.forEach(function (t) { tripIds[t.id] = 1; });

    /* 无效旅行 ID */
    ['itinerary', 'expenses', 'todos', 'travel_diary', 'transport', 'accommodations',
      'bookings', 'travelers', 'packing_list', 'routes', 'media'].forEach(function (st) {
        STJ.repo.all(st).forEach(function (r) {
          if (r.tripId && !tripIds[r.tripId]) {
            issues.push({
              key: 'orphan', level: 'warn', store: st, id: r.id,
              title: '记录找不到所属旅行',
              detail: STJ.schema.STORES[st].label + '「' + (r.title || r.name || r.id) + '」的旅行 ID 已不存在',
              fix: '归入回收站或重新指定旅行'
            });
          }
        });
      });

    /* 无效地点 ID */
    var placeIds = {};
    STJ.repo.all('places').forEach(function (p) { placeIds[p.id] = 1; });
    STJ.repo.all('itinerary').forEach(function (r) {
      if (r.placeId && !placeIds[r.placeId]) {
        issues.push({
          key: 'place', level: 'muted', store: 'itinerary', id: r.id,
          title: '行程关联的地点已不存在',
          detail: '「' + r.title + '」引用的地点已被删除，行程本身保留',
          fix: '重新选择地点或忽略'
        });
      }
    });

    /* 异常日期 */
    trips.forEach(function (t) {
      if (t.startDate && t.endDate && t.endDate < t.startDate) {
        issues.push({
          key: 'date', level: 'err', store: 'trips', id: t.id,
          title: '日期区间异常',
          detail: '「' + t.title + '」结束日期早于出发日期',
          fix: '修正日期'
        });
      }
    });

    /* 金额异常：负数支出未标记退款 */
    STJ.repo.all('expenses').forEach(function (e) {
      if ((Number(e.amountMinor) || 0) < 0 && !e.isRefund) {
        issues.push({
          key: 'amount', level: 'warn', store: 'expenses', id: e.id,
          title: '金额为负数但未标记退款',
          detail: '「' + (e.title || '费用') + '」金额为负，可能影响统计口径',
          fix: '标记为退款或修正金额'
        });
      }
    });

    /* 重复订单 */
    var seen = {};
    STJ.repo.all('bookings').forEach(function (b) {
      var k = (b.no || '').trim();
      if (!k) return;
      if (seen[k]) {
        issues.push({
          key: 'dupbooking', level: 'warn', store: 'bookings', id: b.id,
          title: '订单编号重复',
          detail: '订单号 ' + k + ' 出现了两次，请核对',
          fix: '检查是否为同一订单重复录入'
        });
      }
      seen[k] = 1;
    });

    /* 缺失附件实体 */
    STJ.repo.all('attachments').forEach(function (a) {
      if (!a.size) {
        issues.push({
          key: 'attachment', level: 'muted', store: 'attachments', id: a.id,
          title: '附件缺少文件内容',
          detail: '「' + (a.name || a.id) + '」没有实际文件，可能已丢失',
          fix: '重新上传或删除该条'
        });
      }
    });

    /* 预算金额异常 */
    STJ.repo.all('budgets').forEach(function (b) {
      if (b.totalMinor != null && (Number(b.totalMinor) || 0) < 0) {
        issues.push({
          key: 'budget', level: 'warn', store: 'budgets', id: b.id,
          title: '预算金额异常',
          detail: '预算总额为负数',
          fix: '修正预算'
        });
      }
    });

    return issues;
  }

  STJ.validation = {
    distanceKm: distanceKm, commuteMin: commuteMin, parseHours: parseHours,
    checkItinerary: checkItinerary, checkAccommodation: checkAccommodation,
    checkIntegrity: checkIntegrity,
    dismiss: dismiss, dismissed: dismissed, undismissAll: undismissAll,
    tripDates: tripDates, defaultDur: defaultDur
  };
})(window);
