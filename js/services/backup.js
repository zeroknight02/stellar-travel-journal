/* ============================================================================
   services/backup.js · 备份 · 校验 · 恢复 · 迁移
   说明书 24 章强制要求：
     24.1  ZIP 备份不得只保存附件路径而遗漏实际文件；JSON 必须包含版本信息与完整性校验值
     24.3  恢复前必须校验格式 / 标识 / 版本 / 完整性 / 记录数 / 附件数 / 关联关系
     24.4  三种恢复模式：完整覆盖、合并、指定旅行导入；合并需处理 ID 冲突
     5.2   禁止把备份自动写入项目仓库（本模块只由用户点击触发下载）
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};
  var S = STJ.schema, U = STJ.util;

  var APP_ID = 'stellar-travel-journal';   /* 备份格式标识，与仓库名保持一致 */
  var FORMAT_VERSION = 2;

  /* ============================ 校验值 ============================ */
  function fnv1a(str) {
    var h1 = 0x811c9dc5, h2 = 0x01000193;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 ^= c; h1 = (h1 * 0x01000193) >>> 0;
      h2 = (h2 ^ (c + i)) >>> 0; h2 = (h2 * 0x85ebca6b) >>> 0;
    }
    return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
  }

  function hashText(str) {
    if (global.crypto && global.crypto.subtle && global.crypto.subtle.digest) {
      var buf = new TextEncoder().encode(str);
      return global.crypto.subtle.digest('SHA-256', buf).then(function (d) {
        var arr = new Uint8Array(d), hex = '';
        for (var i = 0; i < arr.length; i++) hex += ('0' + arr[i].toString(16)).slice(-2);
        return { algo: 'SHA-256', value: hex };
      }).catch(function () {
        return { algo: 'FNV1a-64', value: fnv1a(str) };
      });
    }
    return Promise.resolve({ algo: 'FNV1a-64', value: fnv1a(str) });
  }

  /* ============================ 导出 ============================ */
  function collect(scope, tripId) {
    var data = {};
    var counts = {};
    var tripSet = null;

    if (scope === 'trip' && tripId) {
      tripSet = { tripId: 1 };
    }

    S.STORE_NAMES.forEach(function (store) {
      if (store === 'travel_statistics') return; // 可重建，不进备份
      var rows;
      if (scope === 'trip' && tripId) {
        if (store === 'trips') rows = STJ.repo.all('trips').filter(function (r) { return r.id === tripId; });
        else if (store === 'places' || store === 'destinations' || store === 'guides' ||
          store === 'templates' || store === 'attachments' || store === 'x_phrases' ||
          store === 'favorites' || store === 'settings' || store === 'metadata') {
          rows = [];
        } else {
          rows = STJ.repo.filter(store, function (r) { return r.tripId === tripId; });
        }
      } else if (store === 'metadata') {
        rows = STJ.repo.all('metadata').filter(function (r) {
          return r.key !== 'migration' || true;
        });
      } else if (store === 'settings') {
        rows = STJ.repo.all('settings');
      } else {
        rows = STJ.repo.all(store);
      }
      if (rows && rows.length) {
        data[store] = rows.map(function (r) { return JSON.parse(JSON.stringify(r)); });
        counts[store] = rows.length;
      }
    });

    // 单次旅行包需带上被引用的地点与相关附件
    if (scope === 'trip' && tripId) {
      var placeIds = {};
      (data.itinerary || []).forEach(function (i) { if (i.placeId) placeIds[i.placeId] = 1; });
      (data.travel_diary || []).forEach(function (d) { if (d.placeId) placeIds[d.placeId] = 1; });
      var places = STJ.repo.all('places').filter(function (p) { return placeIds[p.id]; });
      if (places.length) { data.places = places; counts.places = places.length; }

      /* 附件范围：旅行自身 + 全部关联记录名下的附件（说明书 24.1） */
      var atts = STJ.repo.tripAttachments(tripId, false);
      if (atts.length) { data.attachments = atts; counts.attachments = atts.length; }
    }

    return { data: data, counts: counts };
  }

  /** 生成备份负载（含校验值） */
  function buildPayload(scope, tripId) {
    var pack = collect(scope, tripId);
    var body = JSON.stringify(pack.data);
    return hashText(body).then(function (sum) {
      return {
        app: APP_ID,
        appName: '星轨绘卷',
        format: 'backup',
        formatVersion: FORMAT_VERSION,
        build: S.APP_BUILD,
        dbVersion: S.DB_VER,
        schemaVersion: S.SCHEMA_VER,
        exportedAt: U.nowIso(),
        exportedAtMs: Date.now(),
        scope: scope === 'trip' ? 'trip' : 'all',
        tripId: tripId || null,
        counts: pack.counts,
        totalRecords: Object.keys(pack.counts).reduce(function (s, k) { return s + pack.counts[k]; }, 0),
        attachmentCount: (pack.counts.attachments || 0),
        checksum: sum,
        data: pack.data
      };
    });
  }

  /** 导出 JSON */
  function exportJson(scope, tripId, filename) {
    return buildPayload(scope, tripId).then(function (payload) {
      var text = JSON.stringify(payload, null, 1);
      U.download(new Blob([text], { type: 'application/json' }), filename ||
        ('星轨绘卷-备份-' + U.stamp() + '.json'));
      return { size: text.length, count: payload.totalRecords };
    });
  }

  /* ---------------- ZIP 打包（store 模式，无压缩，兼容性最好） ---------------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(u8) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function dosTime(d) {
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    var date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time: time, date: date };
  }

  /** files: [{name, u8}] → Blob */
  function zipFiles(files) {
    var enc = new TextEncoder();
    var chunks = [];
    var central = [];
    var offset = 0;
    var dt = dosTime(new Date());

    files.forEach(function (f) {
      var nameBytes = enc.encode(f.name);
      var crc = crc32(f.u8);
      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);      // UTF-8 文件名
      dv.setUint16(8, 0, true);           // store
      dv.setUint16(10, dt.time, true);
      dv.setUint16(12, dt.date, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, f.u8.length, true);
      dv.setUint32(22, f.u8.length, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      chunks.push(local, f.u8);

      var cen = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dt.time, true);
      cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, f.u8.length, true);
      cv.setUint32(24, f.u8.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cen.set(nameBytes, 46);
      central.push(cen);

      offset += local.length + f.u8.length;
    });

    var cenSize = central.reduce(function (s, c) { return s + c.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cenSize, true);
    ev.setUint32(16, offset, true);

    return new Blob(chunks.concat(central, [eocd]), { type: 'application/zip' });
  }

  /** 解析 ZIP（支持 store 与 deflate） */
  function unzip(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf);
      var dv = new DataView(buf);
      // 找 EOCD
      var eocd = -1;
      for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
        if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
      }
      if (eocd < 0) throw new Error('不是有效的 ZIP 文件');
      var count = dv.getUint16(eocd + 10, true);
      var cenOff = dv.getUint32(eocd + 16, true);

      var entries = [];
      var p = cenOff;
      for (var n = 0; n < count; n++) {
        if (dv.getUint32(p, true) !== 0x02014b50) break;
        var method = dv.getUint16(p + 10, true);
        var compSize = dv.getUint32(p + 20, true);
        var nameLen = dv.getUint16(p + 28, true);
        var extraLen = dv.getUint16(p + 30, true);
        var commentLen = dv.getUint16(p + 32, true);
        var localOff = dv.getUint32(p + 42, true);
        var name = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nameLen));
        entries.push({ name: name, method: method, compSize: compSize, localOff: localOff });
        p += 46 + nameLen + extraLen + commentLen;
      }

      var tasks = entries.map(function (e) {
        if (e.name.slice(-1) === '/') return Promise.resolve({ name: e.name, u8: new Uint8Array(0) });
        var lh = e.localOff;
        var lnameLen = dv.getUint16(lh + 26, true);
        var lextra = dv.getUint16(lh + 28, true);
        var start = lh + 30 + lnameLen + lextra;
        var raw = u8.subarray(start, start + e.compSize);
        if (e.method === 0) return Promise.resolve({ name: e.name, u8: raw });
        if (e.method === 8) {
          if (!global.DecompressionStream) {
            return Promise.reject(new Error('该 ZIP 使用了压缩格式，当前浏览器不支持解压，请改用 JSON 备份'));
          }
          var ds = new DecompressionStream('deflate-raw');
          var stream = new Blob([raw]).stream().pipeThrough(ds);
          return new Response(stream).arrayBuffer().then(function (ab) {
            return { name: e.name, u8: new Uint8Array(ab) };
          });
        }
        return Promise.reject(new Error('不支持的压缩方式：' + e.method));
      });

      return Promise.all(tasks);
    });
  }

  function extOf(mime, name) {
    var m = String(mime || '');
    if (m.indexOf('image/jpeg') === 0) return 'jpg';
    if (m.indexOf('image/png') === 0) return 'png';
    if (m.indexOf('image/webp') === 0) return 'webp';
    if (m.indexOf('image/heic') === 0) return 'heic';
    if (m.indexOf('video/mp4') === 0) return 'mp4';
    if (m.indexOf('audio/') === 0) return 'm4a';
    if (m.indexOf('application/pdf') === 0) return 'pdf';
    var e = /\.([a-z0-9]{2,5})$/i.exec(String(name || ''));
    return e ? e[1].toLowerCase() : 'bin';
  }

  /** 导出 ZIP（结构化数据 + 全部附件实体） */
  function exportZip(scope, tripId, opt) {
    opt = opt || {};
    return buildPayload(scope, tripId).then(function (payload) {
      var atts = STJ.repo.all('attachments');
      if (scope === 'trip') {
        var ids = {};
        (payload.data.attachments || []).forEach(function (a) { ids[a.id] = 1; });
        atts = atts.filter(function (a) { return ids[a.id]; });
      }
      // 读实体
      return Promise.all(atts.map(function (a) {
        return STJ.db.get('attachments', a.id).then(function (full) {
          return { meta: a, blob: full && full.blob };
        });
      })).then(function (list) {
        var files = [];
        var enc = new TextEncoder();
        var index = [];
        list.forEach(function (x, i) {
          if (!x.blob) return;
          var ext = extOf(x.blob.type, x.meta.name);
          var path = 'attachments/' + x.meta.id + '.' + ext;
          index.push({ id: x.meta.id, path: path, size: x.blob.size });
          files.push({ name: path, u8: null, _blob: x.blob });
        });

        payload.attachmentsIndex = index;
        payload.filesNote = 'attachments/ 目录存放附件实际文件，backup.json 的 attachmentsIndex 提供 id→文件映射';

        var readme = '星轨绘卷 · 备份包\n' +
          '导出时间：' + payload.exportedAt + '\n' +
          '范围：' + (payload.scope === 'trip' ? '单次旅行' : '全部数据') + '\n' +
          '记录数：' + payload.totalRecords + '\n' +
          '附件数：' + index.length + '\n\n' +
          '文件说明：\n' +
          '  backup.json       结构化业务数据（含版本与完整性校验值）\n' +
          '  attachments/      附件与照片的实际文件\n\n' +
          '恢复方式：在「设置 → 备份与恢复」中选择本 ZIP 文件。\n' +
          '本文件只保存在你选择的位置，星轨绘卷不会自动上传任何数据。\n';

        var tasks = files.map(function (f) {
          return f._blob.arrayBuffer().then(function (ab) {
            return { name: f.name, u8: new Uint8Array(ab) };
          });
        });

        return Promise.all(tasks).then(function (blobFiles) {
          var json = JSON.stringify(payload, null, 1);
          var all = [{ name: 'backup.json', u8: enc.encode(json) },
            { name: 'README.txt', u8: enc.encode(readme) }].concat(blobFiles);
          var blob = zipFiles(all);
          var fname = opt.filename || (
            scope === 'trip'
              ? '星轨绘卷-' + ((STJ.repo.get('trips', tripId) || {}).title || '单次旅行') + '-备份-' + U.stamp() + '.zip'
              : '星轨绘卷-完整备份-' + U.stamp() + '.zip'
          );
          U.download(blob, fname);
          return { size: blob.size, count: payload.totalRecords, attachments: index.length };
        });
      });
    });
  }

  /* ============================ 校验 ============================ */
  /**
   * @param {File} file
   * @returns {Promise<{ok:boolean, errors:string[], warnings:string[], payload:object, blobs:Object}>}
   */
  function verify(file) {
    var name = String(file.name || '').toLowerCase();
    var isZip = name.endsWith('.zip') || file.type === 'application/zip';

    var read = isZip
      ? unzip(file).then(function (entries) {
        var map = {};
        entries.forEach(function (e) { map[e.name] = e; });
        var bj = map['backup.json'];
        if (!bj) throw new Error('ZIP 中没有找到 backup.json，可能不是星轨绘卷的备份包');
        var payload = JSON.parse(new TextDecoder('utf-8').decode(bj.u8));
        var blobs = {};
        Object.keys(map).forEach(function (k) {
          if (k.indexOf('attachments/') === 0 && k.slice(-1) !== '/') {
            var id = k.replace('attachments/', '').replace(/\.[^.]+$/, '');
            blobs[id] = { name: k, u8: map[k].u8 };
          }
        });
        return { payload: payload, blobs: blobs };
      })
      : file.text().then(function (t) {
        var payload;
        try { payload = JSON.parse(t); } catch (e) {
          throw new Error('文件不是有效的 JSON，无法解析');
        }
        return { payload: payload, blobs: {} };
      });

    return read.then(function (res) {
      var payload = res.payload;
      var errors = [], warnings = [];

      if (!payload || typeof payload !== 'object') errors.push('文件内容为空或格式不正确');
      else {
        if (payload.app !== APP_ID) {
          errors.push('该文件不是星轨绘卷的备份（缺少项目标识 ' + APP_ID + '）');
        }
        if (payload.format && payload.format !== 'backup') errors.push('文件类型不是备份文件');
        if ((payload.formatVersion || 0) > FORMAT_VERSION) {
          errors.push('备份文件的数据版本（V' + payload.formatVersion + '）高于当前程序支持的版本，请先升级程序');
        }
        if ((payload.schemaVersion || 0) > S.SCHEMA_VER) {
          errors.push('备份的数据库结构版本较新，请升级程序后再恢复');
        }
        if (!payload.data || typeof payload.data !== 'object') errors.push('备份中缺少业务数据');
      }

      if (errors.length) {
        return { ok: false, errors: errors, warnings: warnings, payload: payload, blobs: res.blobs };
      }

      // 完整性校验
      var body = JSON.stringify(payload.data);
      var checked = payload.checksum
        ? hashText(body).then(function (sum) {
          if (sum.algo !== payload.checksum.algo) {
            warnings.push('校验算法不一致（备份为 ' + payload.checksum.algo + '，当前为 ' + sum.algo + '），已跳过完整性校验');
            return { skipped: true };
          }
          if (sum.value !== payload.checksum.value) {
            errors.push('文件完整性校验失败：内容与校验值不一致，文件可能已损坏或被修改');
            return { failed: true };
          }
          return { ok: true };
        })
        : Promise.resolve().then(function () {
          warnings.push('备份文件未包含完整性校验值（可能来自旧版本）');
          return { skipped: true };
        });

      return checked.then(function (c) {
        // 记录数核对
        var counts = payload.counts || {};
        Object.keys(counts).forEach(function (k) {
          var actual = (payload.data[k] || []).length;
          if (actual !== counts[k]) {
            warnings.push('「' + (S.STORES[k] ? S.STORES[k].label : k) + '」记录数与备份清单不一致（' +
              actual + ' / 应有 ' + counts[k] + '），可能部分记录缺失');
          }
        });

        // 附件核对
        var attCount = (payload.data.attachments || []).length;
        var blobCount = Object.keys(res.blobs || {}).length;
        if (attCount && blobCount < attCount) {
          warnings.push('附件清单 ' + attCount + ' 个，备份包内实际文件 ' + blobCount +
            ' 个' + (blobCount === 0 ? '（JSON 备份不含文件实体，恢复后需重新上传）' : '，缺失的附件将保留索引'));
        }

        // 关联关系核对
        var tripIds = {};
        (payload.data.trips || []).forEach(function (t) { tripIds[t.id] = 1; });
        var orphan = 0;
        ['itinerary', 'expenses', 'todos', 'travel_diary', 'transport', 'accommodations',
          'bookings', 'travelers', 'packing_list', 'routes', 'media'].forEach(function (st) {
            (payload.data[st] || []).forEach(function (r) {
              if (r.tripId && !tripIds[r.tripId]) orphan++;
            });
          });
        if (orphan > 0) warnings.push('存在 ' + orphan + ' 条记录的所属旅行不在备份内，恢复后将成为孤立记录');

        return {
          ok: errors.length === 0,
          errors: errors, warnings: warnings,
          payload: payload, blobs: res.blobs,
          summary: summarize(payload)
        };
      });
    }).catch(function (e) {
      return { ok: false, errors: [e.message || '读取文件失败'], warnings: [], payload: null, blobs: {} };
    });
  }

  function summarize(payload) {
    var c = payload.counts || {};
    return {
      appName: payload.appName,
      exportedAt: payload.exportedAt,
      scope: payload.scope,
      tripId: payload.tripId,
      build: payload.build,
      dbVersion: payload.dbVersion,
      formatVersion: payload.formatVersion,
      checksumAlgo: payload.checksum && payload.checksum.algo,
      totalRecords: payload.totalRecords,
      attachmentCount: payload.attachmentCount,
      trips: c.trips || 0,
      itinerary: c.itinerary || 0,
      expenses: c.expenses || 0,
      places: c.places || 0,
      diary: c.travel_diary || 0,
      counts: c
    };
  }

  /* ============================ 恢复 ============================ */
  var RESTORE_ORDER = S.STORE_NAMES.filter(function (s) { return s !== 'travel_statistics'; });

  /**
   * @param {{payload:object, blobs:object}} verified
   * @param {{mode:'overwrite'|'merge'|'trip', conflict:'newer'|'skip', tripId?:string}} opt
   */
  function restore(verified, opt) {
    opt = opt || {};
    var payload = verified.payload;
    var data = payload.data || {};
    var blobs = verified.blobs || {};
    var report = {
      mode: opt.mode, imported: {}, skipped: {}, replaced: {}, attachments: 0,
      startedAt: Date.now(), notes: []
    };

    var mode = opt.mode || 'merge';
    var conflict = opt.conflict || 'newer';

    // 指定旅行导入：只取该旅行相关记录
    var scopeTrip = mode === 'trip' ? (opt.tripId || payload.tripId) : null;

    return Promise.resolve().then(function () {
      if (mode === 'overwrite') {
        return RESTORE_ORDER.reduce(function (p, st) {
          return p.then(function () { return STJ.db.clear(st); });
        }, Promise.resolve()).then(function () {
          report.notes.push('已按「完整覆盖」清空原有数据');
        });
      }
      return null;
    }).then(function () {
      var stores = RESTORE_ORDER.filter(function (st) { return data[st] && data[st].length; });
      return stores.reduce(function (p, st) {
        return p.then(function () { return importStore(st); });
      }, Promise.resolve());
    }).then(function () {
      // 重新载入缓存
      return STJ.repo.loadAll();
    }).then(function () {
      report.finishedAt = Date.now();
      return STJ.repo.setMeta('last_restore', {
        at: Date.now(), mode: mode, report: {
          imported: report.imported, skipped: report.skipped,
          attachments: report.attachments
        }
      }).then(function () { return report; });
    });

    function importStore(st) {
      var key = S.STORES[st].key;
      var rows = data[st].slice();

      if (scopeTrip) {
        if (st === 'trips') rows = rows.filter(function (r) { return r.id === scopeTrip; });
        else if (['places', 'destinations', 'guides', 'templates', 'settings', 'metadata',
          'attachments', 'favorites', 'x_phrases'].indexOf(st) < 0) {
          rows = rows.filter(function (r) { return r.tripId === scopeTrip; });
        } else {
          rows = [];
        }
      }

      var toWrite = [];
      rows.forEach(function (rec) {
        var existing = STJ.repo.getRaw(st, rec[key]);
        if (existing) {
          if (mode === 'overwrite') {
            toWrite.push(rec);
            return;
          }
          if (conflict === 'skip') {
            report.skipped[st] = (report.skipped[st] || 0) + 1;
            return;
          }
          // newer：以较新修改时间为准
          var a = Number(existing.updatedAt) || 0;
          var b = Number(rec.updatedAt) || 0;
          if (b > a) { toWrite.push(rec); report.replaced[st] = (report.replaced[st] || 0) + 1; }
          else { report.skipped[st] = (report.skipped[st] || 0) + 1; }
        } else {
          toWrite.push(rec);
        }
      });

      if (!toWrite.length) return Promise.resolve();

      return STJ.db.bulkPut(st, toWrite).then(function () {
        report.imported[st] = (report.imported[st] || 0) + toWrite.length;
      });
    }
  }

  /** 把 ZIP 中的附件实体写入 attachments 仓库 */
  function restoreAttachments(verified) {
    var blobs = verified.blobs || {};
    var ids = Object.keys(blobs);
    if (!ids.length) return Promise.resolve(0);
    var count = 0;
    return ids.reduce(function (p, id) {
      return p.then(function () {
        return STJ.db.get('attachments', id).then(function (rec) {
          if (!rec) return null; // 索引里没有的孤立文件，不写入
          var b = new Blob([blobs[id].u8]);
          rec.blob = b;
          rec.size = b.size;
          if (!rec.type) rec.type = b.type;
          return STJ.db.put('attachments', rec).then(function () { count++; });
        });
      });
    }, Promise.resolve()).then(function () { return count; });
  }

  /* ---------------- 备份提醒（说明书 24.6） ---------------- */
  function lastBackupAt() {
    var m = STJ.repo.get('metadata', 'last_backup');
    return m ? m.at : 0;
  }
  function markBackup(kind) {
    return STJ.repo.setMeta('last_backup', { at: Date.now(), kind: kind || 'zip' });
  }
  function backupAgeDays() {
    var at = lastBackupAt();
    if (!at) return null;
    return Math.floor((Date.now() - at) / 86400000);
  }

  STJ.backup = {
    APP_ID: APP_ID,
    FORMAT_VERSION: FORMAT_VERSION,
    buildPayload: buildPayload,
    exportJson: exportJson,
    exportZip: exportZip,
    verify: verify,
    restore: restore,
    restoreAttachments: restoreAttachments,
    lastBackupAt: lastBackupAt,
    markBackup: markBackup,
    backupAgeDays: backupAgeDays,
    zipFiles: zipFiles,
    unzip: unzip,
    summarize: summarize
  };
})(window);
