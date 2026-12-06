/* ============================================================================
   extras/demo.js · 示例数据（功能演示用，可整体移除）
   ----------------------------------------------------------------------------
   设计原则
   1. 全部示例记录都带 __demo: true，主键统一以 dm_ 开头；附件 blob 同样带标记。
   2. 只有「数据库为空且用户没有主动关闭」时才自动生成一次；清除后写 opt_out，
      永不再自动出现。
   3. 清除时用硬删除（不走回收站），并清空撤销栈，确保一点痕迹都不留。
   4. 本模块自带样式无关的 DOM（复用现有 .note/.btn 类），不需要额外 CSS 文件。

   彻底移除本功能时，按下面清单删 6 处即可（删除后无任何残留）：
   ① 删除文件 js/extras/demo.js
   ② index.html：删除 <script src="./js/extras/demo.js"></script>
   ③ service-worker.js：删除 './js/extras/demo.js',
   ④ js/modules/dashboard.js：删除 (STJ.demo ? STJ.demo.bannerHtml() : '') 一行
   ⑤ js/modules/settings.js：删除 (STJ.demo ? STJ.demo.settingsHtml() : '') 一行
   ⑥ js/app.js：删除 STJ.demo ? STJ.demo.autoSeedIfEmpty() : Promise.resolve() 一行
   浏览器里已经写入的示例数据，用「设置 → 清除示例数据」清空；
   或直接调用 STJ.demo.clear({ markOptOut: true })。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ;
  var U = STJ.util, UI = STJ.ui, R = STJ.repo;

  var FLAG = '__demo';
  var PREFIX = 'dm_';
  /* 开关放在 localStorage（与界面偏好同级），不写进业务数据库，
     这样清除示例后业务库里一条记录都不剩 */
  var LS_OFF = 'stj_demo_off';
  var LS_SEEDED = 'stj_demo_seeded';

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { } }

  var busy = false;

  function isDemo(r) { return !!(r && r[FLAG] === true); }
  function d(offset) { return U.dateStr(U.addDays(U.todayStr(), offset)); }
  function minor(amount, cur) { return U.toMinor(amount, cur || 'CNY'); }
  function id(s) { return PREFIX + s; }

  /* 汇率：1 单位外币 = ? CNY（演示用固定值，可在设置里改） */
  var RATE = { CNY: 1, JPY: 0.048, KRW: 0.0052, USD: 7.1 };

  function countSync() {
    var n = 0;
    STJ.schema.STORE_NAMES.forEach(function (s) {
      var arr = R.all(s);
      for (var i = 0; i < arr.length; i++) if (isDemo(arr[i])) n++;
    });
    var docs = R.setting('documents', null);
    if (Array.isArray(docs)) {
      docs.forEach(function (x) { if (isDemo(x)) n++; });
    }
    var safety = R.setting('safety_' + id('trip_kyoto'), null);
    if (safety && isDemo(safety)) n++;
    return n;
  }

  function hasDemo() { return countSync() > 0; }

  /* ============================ 示例照片 ============================ */
  var PHOTOS = [
    { key: 'kiyomizu', label: '清水寺', sub: '京都 · 东山', c1: '#8E2C1E', c2: '#F2B27B', place: 'dm_p_kiyomizu' },
    { key: 'fushimi', label: '千本鸟居', sub: '伏见稻荷大社', c1: '#B03A2E', c2: '#F6C6A6' },
    { key: 'arashiyama', label: '岚山竹林', sub: '京都 · 嵯峨野', c1: '#1F5C43', c2: '#A8D5A2' },
    { key: 'nishiki', label: '锦市场', sub: '京都的早餐', c1: '#8A5A12', c2: '#F3D08A', place: 'dm_p_nishiki' },
    { key: 'gion', label: '祇园的傍晚', sub: '京都 · 花见小路', c1: '#3B2A55', c2: '#D9A6C4' },
    { key: 'osaka', label: '大阪城', sub: '天守阁', c1: '#4A5B2E', c2: '#D6C68A' },
    { key: 'myeongdong', label: '明洞街头', sub: '首尔 · 2026 春', c1: '#21486B', c2: '#9CC6E8', place: 'dm_p_myeongdong' },
    { key: 'nseoul', label: '南山首尔塔', sub: '首尔的夜', c1: '#1B2A4A', c2: '#7F9BD6' },
    { key: 'gwangjang', label: '广藏市场', sub: '绿豆煎饼', c1: '#6B3A1E', c2: '#EBBD8A' },
    { key: 'yalong', label: '亚龙湾', sub: '海南 · 三亚', c1: '#0E5C6B', c2: '#A6E3DE' },
    { key: 'road', label: '环岛公路', sub: '海南 · 东线', c1: '#24506B', c2: '#BFD9E8' },
    { key: 'sunset', label: '海棠湾日落', sub: '海南 · 三亚', c1: '#5B2A4A', c2: '#F5B98A' }
  ];

  function makePhoto(p) {
    var cv = document.createElement('canvas');
    cv.width = 720; cv.height = 540;
    var x = cv.getContext('2d');
    var g = x.createLinearGradient(0, 0, 720, 540);
    g.addColorStop(0, p.c1);
    g.addColorStop(1, p.c2);
    x.fillStyle = g;
    x.fillRect(0, 0, 720, 540);

    /* 柔和光斑，避免看起来像纯色块 */
    for (var i = 0; i < 5; i++) {
      var r = 120 + i * 60;
      var rg = x.createRadialGradient(120 + i * 130, 90 + (i % 3) * 150, 0, 120 + i * 130, 90 + (i % 3) * 150, r);
      rg.addColorStop(0, 'rgba(255,255,255,.16)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = rg;
      x.fillRect(0, 0, 720, 540);
    }

    x.fillStyle = 'rgba(255,255,255,.94)';
    x.textAlign = 'center';
    x.font = '600 56px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    x.fillText(p.label, 360, 288);
    x.fillStyle = 'rgba(255,255,255,.72)';
    x.font = '400 26px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    x.fillText(p.sub, 360, 334);
    x.strokeStyle = 'rgba(255,255,255,.35)';
    x.lineWidth = 1;
    x.strokeRect(28, 28, 664, 484);

    return new Promise(function (res) {
      cv.toBlob(function (b) { res(b); }, 'image/jpeg', 0.82);
    });
  }

  /* ============================ 造数 ============================ */
  function seed() {
    if (busy) return Promise.resolve(0);
    busy = true;
    var T = {
      kyoto: id('trip_kyoto'),
      seoul: id('trip_seoul'),
      hainan: id('trip_hainan'),
      mogan: id('trip_mogan')
    };
    var tv = {
      lin: id('tv_lin'), lun: id('tv_lun'), yu: id('tv_yu'),
      sol: id('tv_sol'), mom: id('tv_mom')
    };

    var kyotoStart = d(-2), seoulStart = d(-240), hainanStart = d(33), moganStart = d(18);

    var trips = [
      {
        id: T.kyoto, title: '京都赏枫五日', startDate: kyotoStart, endDate: d(2), origin: '上海',
        travelers: 3, type: '境外游', status: '进行中', currency: 'CNY', mainTransport: '飞机',
        budget: minor(18000), tags: ['红叶', '美食', '摄影'],
        destinations: [
          { name: '京都', city: '京都', country: '日本', days: 3 },
          { name: '大阪', city: '大阪', country: '日本', days: 2 }
        ],
        intro: '第一次在关西看红叶，想把东山和岚山都走一遍。',
        notes: 'ICOCA 在机场买；京都巴士一日券很划算；岚山小火车要提前订。',
        archived: false
      },
      {
        id: T.seoul, title: '首尔四日', startDate: seoulStart, endDate: U.dateStr(U.addDays(seoulStart, 3)),
        origin: '北京', travelers: 2, type: '境外游', status: '已完成', currency: 'CNY',
        mainTransport: '飞机', budget: minor(7000), tags: ['美食', '演出'],
        destinations: [{ name: '首尔', city: '首尔', country: '韩国', days: 4 }],
        intro: '看一场乱打秀，把广藏市场吃到扶墙。', notes: '', archived: false
      },
      {
        id: T.hainan, title: '海南环岛自驾', startDate: hainanStart,
        endDate: U.dateStr(U.addDays(hainanStart, 6)), origin: '广州', travelers: 4,
        type: '自驾游', status: '准备中', currency: 'CNY', mainTransport: '租车',
        budget: minor(11000), tags: ['亲子', '自驾'],
        destinations: [
          { name: '三亚', city: '三亚', country: '中国', days: 4 },
          { name: '海口', city: '海口', country: '中国', days: 3 }
        ],
        intro: '带孩子看海，东线慢慢开。', notes: '租车要带驾照原件；春节前高速免费。', archived: false
      },
      {
        id: T.mogan, title: '莫干山周末', startDate: moganStart,
        endDate: U.dateStr(U.addDays(moganStart, 1)), origin: '杭州', travelers: 2,
        type: '周边游', status: '想去', currency: 'CNY', mainTransport: '自驾',
        budget: minor(2000), tags: ['民宿', '徒步'],
        destinations: [{ name: '莫干山', city: '湖州', country: '中国', days: 2 }],
        intro: '找个带院子的民宿发呆。', notes: '', archived: false
      }
    ];

    var travelers = [
      { id: tv.lin, tripId: T.kyoto, name: '小林', role: '组织者', weight: 1, contact: '138****2211', joinFrom: kyotoStart, joinTo: d(2), note: '管账' },
      { id: tv.lun, tripId: T.kyoto, name: '阿伦', role: '同行人', weight: 1, contact: '139****8832', joinFrom: kyotoStart, joinTo: d(2), note: '拍照' },
      { id: tv.yu, tripId: T.kyoto, name: '小雨', role: '家庭成员', weight: 1, contact: '', joinFrom: kyotoStart, joinTo: d(2), note: '负责找餐厅' },
      { id: tv.sol, tripId: T.seoul, name: '小林', role: '组织者', weight: 1, joinFrom: seoulStart, joinTo: U.dateStr(U.addDays(seoulStart, 3)) },
      { id: tv.mom, tripId: T.hainan, name: '妈妈', role: '家庭成员', weight: 1, joinFrom: hainanStart, joinTo: U.dateStr(U.addDays(hainanStart, 6)) }
    ];

    /* 行程：日期按旅行起始日偏移，今天一定有安排，首页「今天」才有内容 */
    function it(o) {
      var start = o.base === 'seoul' ? seoulStart : o.base === 'hainan' ? hainanStart : kyotoStart;
      return {
        id: id(o.k), tripId: T[o.base || 'kyoto'],
        date: U.dateStr(U.addDays(start, o.day)), order: (o.order || 1) * 10,
        title: o.title, type: o.type, startTime: o.st || '', endTime: o.et || '',
        duration: o.du || 0, status: o.status || '未开始',
        placeName: o.place || o.title, address: o.addr || '',
        lat: o.lat || null, lng: o.lng || null,
        city: o.city || '京都',
        estCost: o.cost != null ? minor(o.cost, o.cur || 'CNY') : 0,
        currency: o.cur || 'CNY',
        transport: o.transport || '', phone: '', bookingNeed: o.need || '无需预约',
        bookingStatus: o.need === '需要预约' ? '已预约' : '无需预约',
        notes: o.notes || ''
      };
    }

    var itinerary = [
      /* 京都 · 第 1 天 */
      it({ k: 'i_k1', day: 0, order: 1, title: '上海 → 大阪关西', type: '交通', st: '08:30', et: '12:00', status: '已完成', place: '浦东机场 T1', lat: 31.1443, lng: 121.8083, city: '大阪', cost: 2400, notes: 'MU515，32A 靠窗' }),
      it({ k: 'i_k2', day: 0, order: 2, title: '关西机场 → 京都站', type: '交通', st: '13:14', et: '14:34', status: '已完成', place: '关西机场', lat: 34.4347, lng: 135.2440, city: '京都', cost: 380 }),
      it({ k: 'i_k3', day: 0, order: 3, title: '锦市场吃晚饭', type: '餐饮', st: '18:00', et: '19:30', status: '已完成', place: '锦市场', lat: 35.0050, lng: 135.7649, cost: 8600, cur: 'JPY', need: '无需预约', notes: '玉子烧、鳗鱼饭、抹茶点心' }),
      /* 第 2 天 */
      it({ k: 'i_k4', day: 1, order: 1, title: '伏见稻荷大社', type: '景点', st: '08:00', et: '10:30', status: '已完成', place: '伏见稻荷大社', lat: 34.9671, lng: 135.7727, cost: 3000, cur: 'JPY', notes: '七点前到人少' }),
      it({ k: 'i_k5', day: 1, order: 2, title: '东福寺看通天桥', type: '景点', st: '11:00', et: '12:30', status: '已完成', place: '东福寺', lat: 34.9765, lng: 135.7735, cost: 1000, cur: 'JPY' }),
      it({ k: 'i_k6', day: 1, order: 3, title: '祇园散步', type: '景点', st: '16:00', et: '18:00', status: '已完成', place: '花见小路', lat: 35.0036, lng: 135.7752 }),
      /* 第 3 天 = 今天 */
      it({ k: 'i_k7', day: 2, order: 1, title: '清水寺看红叶', type: '景点', st: '09:00', et: '11:00', status: '进行中', place: '清水寺', addr: '京都府京都市東山区清水1-294', lat: 34.9949, lng: 135.7850, cost: 1200, cur: 'JPY', notes: '和服已租，9 点在店门口集合' }),
      it({ k: 'i_k8', day: 2, order: 2, title: '二年坂三年坂', type: '购物', st: '11:30', et: '12:20', status: '未开始', place: '二年坂', lat: 34.9966, lng: 135.7818 }),
      it({ k: 'i_k9', day: 2, order: 3, title: '怀石料理「岚山」', type: '餐饮', st: '12:40', et: '14:10', status: '未开始', place: '祇园', lat: 35.0037, lng: 135.7750, need: '需要预约', cost: 12000, cur: 'JPY' }),
      it({ k: 'i_k10', day: 2, order: 4, title: '岚山小火车', type: '娱乐', st: '15:30', et: '17:00', status: '未开始', place: 'トロッコ嵯峨駅', lat: 35.0180, lng: 135.6800, need: '需要预约', cost: 2640, cur: 'JPY' }),
      /* 第 4 天 */
      it({ k: 'i_k11', day: 3, order: 1, title: '岚山竹林', type: '景点', st: '08:30', et: '10:00', status: '未开始', place: '嵯峨野竹林', lat: 35.0170, lng: 135.6710 }),
      it({ k: 'i_k12', day: 3, order: 2, title: '天龙寺庭园', type: '景点', st: '10:30', et: '12:00', status: '未开始', place: '天龙寺', lat: 35.0158, lng: 135.6738, cost: 500, cur: 'JPY' }),
      it({ k: 'i_k13', day: 3, order: 3, title: '入住温泉旅馆', type: '酒店', st: '17:00', et: '18:00', status: '未开始', place: '岚山温泉旅馆', lat: 35.0130, lng: 135.6780 }),
      /* 第 5 天 */
      it({ k: 'i_k14', day: 4, order: 1, title: '大阪城天守阁', type: '景点', st: '10:00', et: '12:00', status: '未开始', place: '大阪城', lat: 34.6873, lng: 135.5259, city: '大阪' }),
      it({ k: 'i_k15', day: 4, order: 2, title: '道顿堀吃串炸', type: '餐饮', st: '18:00', et: '19:30', status: '未开始', place: '道顿堀', lat: 34.6687, lng: 135.5013, city: '大阪', cost: 4800, cur: 'JPY' }),
      it({ k: 'i_k16', day: 4, order: 3, title: '关西 → 上海', type: '交通', st: '21:00', et: '22:40', status: '未开始', place: '关西机场', lat: 34.4347, lng: 135.2440, city: '大阪' }),
      /* 首尔（已完成，用于统计与回忆） */
      it({ k: 'i_s1', base: 'seoul', day: 0, order: 1, title: '仁川机场 → 明洞', type: '交通', st: '10:00', et: '11:30', status: '已完成', place: '仁川机场', lat: 37.4602, lng: 126.4407, city: '首尔' }),
      it({ k: 'i_s2', base: 'seoul', day: 0, order: 2, title: '明洞街头小吃', type: '餐饮', st: '18:00', et: '20:00', status: '已完成', place: '明洞', lat: 37.5636, lng: 126.9834, city: '首尔', cost: 24000, cur: 'KRW' }),
      it({ k: 'i_s3', base: 'seoul', day: 1, order: 1, title: '景福宫 + 韩服', type: '景点', st: '09:30', et: '12:30', status: '已完成', place: '景福宫', lat: 37.5796, lng: 126.9770, city: '首尔', cost: 3000, cur: 'KRW' }),
      it({ k: 'i_s4', base: 'seoul', day: 1, order: 2, title: '广藏市场', type: '餐饮', st: '17:00', et: '19:00', status: '已完成', place: '广藏市场', lat: 37.5703, lng: 126.9996, city: '首尔', cost: 18000, cur: 'KRW' }),
      it({ k: 'i_s5', base: 'seoul', day: 2, order: 1, title: '乱打秀', type: '娱乐', st: '20:00', et: '21:30', status: '已完成', place: '明洞剧场', lat: 37.5630, lng: 126.9850, city: '首尔' }),
      it({ k: 'i_s6', base: 'seoul', day: 3, order: 1, title: '南山首尔塔', type: '景点', st: '16:00', et: '18:00', status: '已完成', place: 'N 首尔塔', lat: 37.5512, lng: 126.9882, city: '首尔' }),
      /* 海南（准备中） */
      it({ k: 'i_h1', base: 'hainan', day: 0, order: 1, title: '广州 → 三亚', type: '交通', st: '09:00', et: '10:40', status: '未开始', place: '白云机场', lat: 23.3924, lng: 113.2988, city: '广州' }),
      it({ k: 'i_h2', base: 'hainan', day: 1, order: 1, title: '亚龙湾浮潜', type: '活动', st: '10:00', et: '12:00', status: '未开始', place: '亚龙湾', lat: 18.2297, lng: 109.6389, city: '三亚', need: '需要预约' }),
      it({ k: 'i_h3', base: 'hainan', day: 4, order: 1, title: '东线自驾到海口', type: '交通', st: '09:00', et: '13:00', status: '未开始', place: '文昌', lat: 19.5433, lng: 110.7978, city: '文昌' }),
      it({ k: 'i_h4', base: 'hainan', day: 6, order: 1, title: '海口 → 广州', type: '交通', st: '18:00', et: '19:30', status: '未开始', place: '美兰机场', lat: 19.9349, lng: 110.4590, city: '海口' })
    ];

    var transport = [
      {
        id: id('tr_k1'), tripId: T.kyoto, mode: '飞机', title: '上海 → 大阪 关西',
        fromName: '浦东机场', toName: '关西机场', fromTz: 'UTC+8', toTz: 'UTC+9',
        departTime: kyotoStart + 'T08:30', arriveTime: kyotoStart + 'T12:00',
        company: '东方航空', no: 'MU515', seat: '32A', passengers: '3 人',
        priceMinor: minor(2400), currency: 'CNY', payStatus: '已付',
        terminalFrom: 'T1 航站楼', terminalTo: 'T1 航站楼', checkinTime: kyotoStart + 'T06:30',
        luggage: '23kg ×3', ticketInfo: '电子客票 781-2345678901', notes: '值机提前 2 小时'
      },
      {
        id: id('tr_k2'), tripId: T.kyoto, mode: '高铁', title: '关西机场 → 京都站（HARUKA）',
        fromName: '关西机场站', toName: '京都站', departTime: kyotoStart + 'T13:14',
        arriveTime: kyotoStart + 'T14:34', company: 'JR 西日本', no: 'HARUKA 26',
        seat: '自由席 4 号车', priceMinor: minor(380), currency: 'CNY', payStatus: '已付',
        carriage: '4 号车', railNote: 'ICOCA & HARUKA 套票'
      },
      {
        id: id('tr_k3'), tripId: T.kyoto, mode: '飞机', title: '大阪 关西 → 上海',
        fromName: '关西机场', toName: '浦东机场', fromTz: 'UTC+9', toTz: 'UTC+8',
        departTime: d(2) + 'T21:00', arriveTime: d(2) + 'T22:40', company: '东方航空',
        no: 'MU516', seat: '28K', passengers: '3 人', priceMinor: minor(2100),
        currency: 'CNY', payStatus: '已付', ticketInfo: '电子客票 781-2345678902'
      },
      {
        id: id('tr_s1'), tripId: T.seoul, mode: '飞机', title: '北京 → 首尔 仁川',
        fromName: '首都机场 T3', toName: '仁川机场', departTime: seoulStart + 'T09:20',
        arriveTime: seoulStart + 'T12:30', company: '大韩航空', no: 'KE854',
        seat: '41A', priceMinor: minor(1880), currency: 'CNY', payStatus: '已付'
      },
      {
        id: id('tr_h1'), tripId: T.hainan, mode: '租车', title: '三亚机场租车（7 天）',
        fromName: '凤凰机场', toName: '凤凰机场', departTime: hainanStart + 'T11:00',
        arriveTime: d(39) + 'T10:00', company: '某租车', no: 'ORDER-20261220',
        rentCompany: '神舟租车', pickupPlace: '凤凰机场 T1 门店', returnPlace: '凤凰机场 T1 门店',
        pickupTime: hainanStart + 'T11:00', returnTime: d(39) + 'T10:00',
        carModel: '大众 途观 L', plate: '琼A·8D6K2', insurance: '全险（含三者 100 万）',
        mileageStart: 23150, mileageEnd: 0, fuelCost: minor(600), tollCost: minor(120),
        priceMinor: minor(2100), currency: 'CNY', payStatus: '未付',
        luggage: '后备箱 2 个 28 寸', notes: '取车时拍 4 角照片，还车前加满油'
      }
    ];

    var accommodations = [
      {
        id: id('ac_k1'), tripId: T.kyoto, name: '京都四条乌丸酒店', type: '酒店',
        city: '京都', country: '日本', address: '京都市下京区四条通', phone: '+81 75-000-0000',
        checkIn: kyotoStart, checkOut: d(1), checkInTime: '15:00', checkOutTime: '11:00',
        guests: 3, rooms: 1, roomType: '双床房 + 加床', platform: '官网', no: 'HTL-88213',
        priceMinor: minor(3600), currency: 'CNY', taxIncluded: true, payStatus: '已付',
        freeCancelUntil: U.dateStr(U.addDays(kyotoStart, -3)), rating: 4,
        lat: 35.0036, lng: 135.7590, notes: '离地铁四条站 3 分钟'
      },
      {
        id: id('ac_k2'), tripId: T.kyoto, name: '岚山温泉旅馆', type: '民宿',
        city: '京都', country: '日本', address: '京都市右京区嵯峨', checkIn: d(1), checkOut: d(2),
        checkInTime: '16:00', checkOutTime: '10:00', guests: 3, rooms: 1, roomType: '和室',
        platform: '电话', no: 'RY-0091', priceMinor: minor(1800), currency: 'CNY',
        taxIncluded: true, payStatus: '到店付', rating: 5, lat: 35.0130, lng: 135.6780,
        notes: '含早晚餐，有露天风吕'
      },
      {
        id: id('ac_s1'), tripId: T.seoul, name: '明洞九树酒店', type: '酒店', city: '首尔',
        country: '韩国', checkIn: seoulStart, checkOut: U.dateStr(U.addDays(seoulStart, 3)),
        checkInTime: '15:00', checkOutTime: '12:00', guests: 2, rooms: 1,
        priceMinor: minor(2400), currency: 'CNY', payStatus: '已付', rating: 4,
        lat: 37.5620, lng: 126.9840
      },
      {
        id: id('ac_h1'), tripId: T.hainan, name: '三亚海棠湾度假酒店', type: '酒店', city: '三亚',
        country: '中国', checkIn: hainanStart, checkOut: d(36), checkInTime: '15:00',
        checkOutTime: '12:00', guests: 4, rooms: 2, roomType: '海景家庭房',
        platform: '某平台', no: 'HT-20261220', priceMinor: minor(5600), currency: 'CNY',
        payStatus: '未付', freeCancelUntil: d(20), rating: 5, lat: 18.4000, lng: 109.7400
      }
    ];

    var bookings = [
      {
        id: id('bk_k1'), tripId: T.kyoto, title: '清水寺夜间特别拜观', type: '景点门票',
        platform: '官网', no: 'QR-8871-2026', bookDate: U.dateStr(U.addDays(kyotoStart, -14)),
        useDate: d(2), useTime: '18:00', amountMinor: minor(1200), currency: 'JPY',
        payStatus: '已付款', status: '已预订', cancelDeadline: U.dateStr(U.addDays(kyotoStart, -2)),
        linked: 'itinerary:' + id('i_k7'), notes: '二维码存在相册'
      },
      {
        id: id('bk_k2'), tripId: T.kyoto, title: '怀石料理「岚山」', type: '活动预约',
        platform: '电话', no: 'RSV-1123', bookDate: U.dateStr(U.addDays(kyotoStart, -20)),
        useDate: d(2), useTime: '12:40', amountMinor: minor(12000), currency: 'JPY',
        payStatus: '已付款', status: '待使用', cancelDeadline: U.dateStr(U.addDays(kyotoStart, -1)),
        linked: 'itinerary:' + id('i_k9'), notes: '两位素食，已提前说明'
      },
      {
        id: id('bk_k3'), tripId: T.kyoto, title: '岚山小火车（嵯峨→龟冈）', type: '火车票',
        platform: '官网', no: 'TRK-5567', bookDate: U.dateStr(U.addDays(kyotoStart, -18)),
        useDate: d(2), useTime: '15:30', amountMinor: minor(2640), currency: 'JPY',
        payStatus: '已付款', status: '已预订', linked: 'itinerary:' + id('i_k10')
      },
      {
        id: id('bk_s1'), tripId: T.seoul, title: '乱打秀 NANTA 门票', type: '演出门票',
        platform: '某平台', no: 'NT-77120', bookDate: U.dateStr(U.addDays(seoulStart, -30)),
        useDate: U.dateStr(U.addDays(seoulStart, 2)), amountMinor: minor(560), currency: 'CNY',
        payStatus: '已付款', status: '已使用'
      },
      {
        id: id('bk_h1'), tripId: T.hainan, title: '三亚海棠湾度假酒店', type: '酒店',
        platform: '某平台', no: 'HT-20261220', bookDate: d(-3), useDate: hainanStart,
        amountMinor: minor(5600), currency: 'CNY', payStatus: '未付', status: '待付款',
        cancelDeadline: d(20), notes: '到店付更便宜，正在比价'
      }
    ];

    function exp(o) {
      var cur = o.cur || 'CNY';
      var amt = minor(o.amount, cur);
      var rate = RATE[cur] || 1;
      return {
        id: id(o.k), tripId: T[o.base || 'kyoto'], date: o.date,
        title: o.title, category: o.category, amountMinor: amt, currency: cur,
        rate: rate, rateDate: o.date, baseCurrency: 'CNY',
        baseAmountMinor: Math.round(amt * rate),
        payMethod: o.payMethod || '移动支付', payStatus: o.payStatus || '已付',
        payer: o.payer || tv.lin,
        participants: o.parts || [tv.lin, tv.lun, tv.yu],
        splitMode: o.split || '平均分摊', isRefund: false,
        bookingId: o.bookingId || '', files: [], note: o.note || ''
      };
    }

    var expenses = [
      exp({ k: 'e_k1', date: kyotoStart, title: '上海往返大阪机票（3 人）', category: '机票', amount: 4800, payer: tv.lin, note: '含税' }),
      exp({ k: 'e_k2', date: kyotoStart, title: 'HARUKA 机场快线', category: '火车票', amount: 760, payer: tv.lun }),
      exp({ k: 'e_k3', date: kyotoStart, title: '酒店三晚', category: '酒店住宿', amount: 3600, payer: tv.lin, bookingId: id('ac_k1') }),
      exp({ k: 'e_k4', date: kyotoStart, title: '锦市场晚饭', category: '餐饮', amount: 8600, cur: 'JPY', payer: tv.yu }),
      exp({ k: 'e_k5', date: d(-1), title: '伏见稻荷御守', category: '购物', amount: 3000, cur: 'JPY', payer: tv.lun }),
      exp({ k: 'e_k6', date: d(-1), title: '东福寺门票', category: '景点门票', amount: 1000, cur: 'JPY', payer: tv.lin }),
      exp({ k: 'e_k7', date: d(-1), title: '祇园茶屋点心', category: '餐饮', amount: 2400, cur: 'JPY', payer: tv.yu }),
      exp({ k: 'e_k8', date: d(0), title: '清水寺门票 + 和服租赁', category: '娱乐活动', amount: 15600, cur: 'JPY', payer: tv.lin }),
      exp({ k: 'e_k9', date: d(0), title: '怀石料理（订金）', category: '餐饮', amount: 12000, cur: 'JPY', payer: tv.lun, payStatus: '已付' }),
      exp({ k: 'e_k10', date: d(0), title: '岚山小火车', category: '娱乐活动', amount: 2640, cur: 'JPY', payer: tv.lin }),
      exp({ k: 'e_k11', date: d(1), title: '温泉旅馆（到店付）', category: '酒店住宿', amount: 1800, payer: tv.lin, payStatus: '到店付', bookingId: id('ac_k2') }),
      exp({ k: 'e_k12', date: d(2), title: '大阪城门票', category: '景点门票', amount: 1800, cur: 'JPY', payer: tv.yu, payStatus: '未付' }),
      exp({ k: 'e_s1', base: 'seoul', date: seoulStart, title: '往返机票', category: '机票', amount: 3760, payer: tv.sol, parts: [tv.sol] }),
      exp({ k: 'e_s2', base: 'seoul', date: seoulStart, title: '明洞小吃', category: '餐饮', amount: 24000, cur: 'KRW', payer: tv.sol, parts: [tv.sol] }),
      exp({ k: 'e_s3', base: 'seoul', date: U.dateStr(U.addDays(seoulStart, 1)), title: '韩服租赁', category: '娱乐活动', amount: 30000, cur: 'KRW', payer: tv.sol, parts: [tv.sol] }),
      exp({ k: 'e_s4', base: 'seoul', date: U.dateStr(U.addDays(seoulStart, 1)), title: '广藏市场', category: '餐饮', amount: 18000, cur: 'KRW', payer: tv.sol, parts: [tv.sol] }),
      exp({ k: 'e_h1', base: 'hainan', date: hainanStart, title: '机票（4 人）', category: '机票', amount: 4200, payer: tv.mom, parts: [tv.mom], payStatus: '已付' }),
      exp({ k: 'e_h2', base: 'hainan', date: hainanStart, title: '租车 7 天（预估）', category: '租车', amount: 2100, payer: tv.mom, parts: [tv.mom], payStatus: '未付' })
    ];

    var packing = [
      { k: 'pk1', name: '护照 + 签证', category: '证件资料', level: '必备', done: true },
      { k: 'pk2', name: 'ICOCA 交通卡', category: '证件资料', level: '必备', done: true },
      { k: 'pk3', name: '转换插头（日本 A 型）', category: '电子设备', level: '必备', done: true },
      { k: 'pk4', name: '充电宝（20000mAh）', category: '电子设备', level: '必备', done: true },
      { k: 'pk5', name: '羽绒服 / 保暖内衣', category: '衣物鞋帽', level: '必备', done: true },
      { k: 'pk6', name: '舒适步行鞋', category: '衣物鞋帽', level: '必备', done: true },
      { k: 'pk7', name: '常用药（肠胃 / 感冒）', category: '药品用品', level: '建议', done: false },
      { k: 'pk8', name: '折叠伞', category: '日常用品', level: '建议', done: false },
      { k: 'pk9', name: '相机 + 备用电池', category: '摄影设备', level: '可选', done: true },
      { k: 'pk10', name: '保温杯', category: '日常用品', level: '可选', done: false }
    ].map(function (p) {
      return { id: id(p.k), tripId: T.kyoto, name: p.name, category: p.category, qty: 1, level: p.level, done: p.done, order: 10, notes: '' };
    }).concat([
      { id: id('pk_h1'), tripId: T.hainan, name: '驾照原件', category: '证件资料', qty: 1, level: '必备', done: false, order: 10 },
      { id: id('pk_h2'), tripId: T.hainan, name: '儿童防晒霜', category: '药品用品', qty: 2, level: '必备', done: false, order: 20 },
      { id: id('pk_h3'), tripId: T.hainan, name: '泳衣', category: '衣物鞋帽', qty: 4, level: '建议', done: false, order: 30 },
      { id: id('pk_h4'), tripId: T.hainan, name: '车载手机支架', category: '电子设备', qty: 1, level: '可选', done: false, order: 40 }
    ]);

    var todos = [
      { id: id('td1'), tripId: T.kyoto, title: '预约岚山小火车', dueDate: U.dateStr(U.addDays(kyotoStart, -18)), priority: '高', done: true, notes: '已订 15:30 班次' },
      { id: id('td2'), tripId: T.kyoto, title: '换 5 万日元现金', dueDate: U.dateStr(U.addDays(kyotoStart, -3)), priority: '中', done: true, notes: '' },
      { id: id('td3'), tripId: T.kyoto, title: '确认温泉旅馆到店付款方式', dueDate: d(1), priority: '中', done: false, notes: '只收现金' },
      { id: id('td4'), tripId: T.kyoto, title: '回程前退税', dueDate: d(2), priority: '低', done: false, notes: '关西机场 T1 免税柜台' },
      { id: id('td5'), tripId: T.hainan, title: '预约亚龙湾浮潜', dueDate: d(14), priority: '高', done: false, notes: '' },
      { id: id('td6'), tripId: T.hainan, title: '比较租车价格', dueDate: d(-2), priority: '中', done: false, notes: '神舟 vs 一嗨' },
      { id: id('td7'), tripId: T.hainan, title: '给孩子请假 3 天', dueDate: d(7), priority: '低', done: false, notes: '' }
    ];

    var diary = [
      {
        id: id('dt1'), tripId: T.kyoto, date: d(-2), title: '落地第一晚，锦市场太好吃了',
        placeName: '锦市场', weather: '多云', mood: '😋 满足', rating: 5,
        tags: ['美食', '初到'], body: '飞机落地时天已经阴了。拖着箱子从京都站走到四条，路边的枫树红得不太真实。\n\n晚上在锦市场一路吃过去：玉子烧、鳗鱼饭、抹茶点心。小雨说这条街可以逛三天。'
      },
      {
        id: id('dt2'), tripId: T.kyoto, date: d(-1), title: '千本鸟居，早上七点值得',
        placeName: '伏见稻荷大社', weather: '晴', mood: '😌 放松', rating: 5,
        tags: ['红叶', '摄影'], body: '七点到的，鸟居里几乎没人。走到半山腰回头，整条朱红色的隧道只有我们三个人。\n\n东福寺的通天桥稍微晚了一点，人多，但红叶确实密。'
      },
      {
        id: id('dt3'), tripId: T.kyoto, date: d(0), title: '和服逛清水寺',
        placeName: '清水寺', weather: '晴', mood: '🤩 兴奋', rating: 4,
        tags: ['和服'], body: '九点在店门口集合换和服，走到清水寺大概十分钟。舞台前面全是人，但枫叶是真的红。\n\n下午临时加了岚山小火车，希望能抢到票。'
      },
      {
        id: id('dt4'), tripId: T.seoul, date: seoulStart, title: '首尔初印象',
        placeName: '明洞', weather: '晴', mood: '😊 开心', rating: 4,
        tags: ['初到'], body: '明洞的小吃摊比想象中多，辣炒年糕和鱼饼汤都很好吃。'
      },
      {
        id: id('dt5'), tripId: T.seoul, date: U.dateStr(U.addDays(seoulStart, 1)), title: '穿韩服逛景福宫',
        placeName: '景福宫', weather: '多云', mood: '😌 放松', rating: 5,
        tags: ['韩服', '历史'], body: '穿韩服可以免门票，光化门前的广场很适合拍照。'
      }
    ];

    var places = [
      { id: id('p_kiyomizu'), name: '清水寺', category: '景点', country: '日本', city: '京都', address: '京都府京都市東山区清水1-294', lat: 34.9949, lng: 135.7850, hours: '06:00-18:00', ticketMinor: minor(400, 'JPY'), duration: 120, rating: 5, tags: ['红叶', '世界遗产'], note: '夜间特别拜观需另购票' },
      { id: id('p_fushimi'), name: '伏见稻荷大社', category: '景点', country: '日本', city: '京都', address: '京都府京都市伏見区深草藪之内町68', lat: 34.9671, lng: 135.7727, hours: '全天', freeEntry: true, duration: 150, rating: 5, tags: ['鸟居', '免费'], note: '七点前到人最少' },
      { id: id('p_arashiyama'), name: '嵯峨野竹林', category: '自然景观', country: '日本', city: '京都', lat: 35.0170, lng: 135.6710, hours: '全天', freeEntry: true, duration: 60, rating: 4, tags: ['竹林'] },
      { id: id('p_nishiki'), name: '锦市场', category: '市集', country: '日本', city: '京都', address: '京都市中京区錦小路通', lat: 35.0050, lng: 135.7649, hours: '09:00-18:00', duration: 90, rating: 5, tags: ['小吃', '早餐'], note: '很多店周三休息' },
      { id: id('p_gion'), name: '花见小路', category: '历史建筑', country: '日本', city: '京都', lat: 35.0036, lng: 135.7752, hours: '全天', freeEntry: true, duration: 45, rating: 4, tags: ['散步'] },
      { id: id('p_osaka'), name: '大阪城天守阁', category: '历史建筑', country: '日本', city: '大阪', lat: 34.6873, lng: 135.5259, hours: '09:00-17:00', ticketMinor: minor(600, 'JPY'), duration: 120, rating: 4 },
      { id: id('p_myeongdong'), name: '明洞', category: '市集', country: '韩国', city: '首尔', lat: 37.5636, lng: 126.9834, hours: '10:00-22:00', duration: 180, rating: 4, tags: ['小吃', '购物'] },
      { id: id('p_yalong'), name: '亚龙湾', category: '自然景观', country: '中国', city: '三亚', lat: 18.2297, lng: 109.6389, hours: '全天', freeEntry: true, duration: 240, rating: 5, tags: ['海滩', '浮潜'] }
    ];

    var destinations = [
      { id: id('ds_jp'), name: '日本', level: 'country', parentId: '', intro: '关西红叶季 11 月中到 12 月初最佳。', bestSeason: '3-4 月 / 11-12 月', language: '日语', currency: 'JPY', timezone: 'UTC+9', plug: 'A 型 100V', visa: '需签证（单次 / 三年多次）', safety: '治安良好，注意地震预警', costLevel: '高', verifiedAt: d(-30) },
      { id: id('ds_kyoto'), name: '京都', level: 'city', parentId: id('ds_jp'), intro: '千年古都，寺庙与庭园密集。', bestSeason: '11 月下旬', language: '日语', currency: 'JPY', timezone: 'UTC+9', localTransport: '巴士 + 地铁 + 步行', costLevel: '高', verifiedAt: d(-30) },
      { id: id('ds_osaka'), name: '大阪', level: 'city', parentId: id('ds_jp'), intro: '关西交通枢纽，吃的东西最多。', bestSeason: '全年', language: '日语', currency: 'JPY', timezone: 'UTC+9', costLevel: '中', verifiedAt: d(-30) },
      { id: id('ds_kr'), name: '韩国', level: 'country', parentId: '', intro: '首尔四季节分明，春季樱花。', bestSeason: '4 月 / 10 月', language: '韩语', currency: 'KRW', timezone: 'UTC+9', plug: 'C/F 型 220V', visa: '需签证（部分免签）', costLevel: '中', verifiedAt: d(-200) },
      { id: id('ds_seoul'), name: '首尔', level: 'city', parentId: id('ds_kr'), intro: '宫殿、市场与演出都集中。', bestSeason: '4 月', currency: 'KRW', timezone: 'UTC+9', costLevel: '中', verifiedAt: d(-200) },
      { id: id('ds_cn'), name: '中国', level: 'country', parentId: '', intro: '国内长线首选自驾与高铁。', bestSeason: '全年', language: '中文', currency: 'CNY', timezone: 'UTC+8', costLevel: '中', verifiedAt: d(-10) },
      { id: id('ds_hainan'), name: '海南', level: 'region', parentId: id('ds_cn'), intro: '环岛高速贯通，东线海景最好。', bestSeason: '11-3 月', language: '中文', currency: 'CNY', timezone: 'UTC+8', localTransport: '自驾', costLevel: '中', verifiedAt: d(-10) }
    ];

    var guides = [
      { id: id('gd1'), title: '关西机场到京都怎么走最省', category: '交通攻略', source: '自己整理', summary: 'HARUKA 套票最省心；行李多别坐巴士。', body: '1. HARUKA：75 分钟直达京都站，ICOCA & HARUKA 套票约 3600 日元。\n2. 机场巴士：直达京都站八条口，约 90 分钟，堵车风险。\n3. 南海电铁 + 阪急：最便宜但要换乘两次。', tags: ['交通', '机场'], destinationId: id('ds_kyoto'), verifiedAt: d(-25) },
      { id: id('gd2'), title: '京都红叶季避开人潮的 5 个时段', category: '目的地攻略', source: '朋友推荐', summary: '开门前 30 分钟到，或者干脆去小众寺院。', body: '· 清水寺：7:00 前\n· 伏见稻荷：7:00 前或 17:00 后\n· 东福寺：8:30 开门就进\n· 岚山：工作日上午\n· 备选：真如堂、常寂光寺', tags: ['红叶', '排队'], destinationId: id('ds_kyoto'), verifiedAt: d(-25) },
      { id: id('gd3'), title: '日本签证材料清单（2026）', category: '签证信息', source: '官方', summary: '护照、照片、在职证明、流水、行程表。', body: '1. 护照原件（有效期 6 个月以上）\n2. 白底照片 4.5×4.5\n3. 在职证明 + 营业执照复印件\n4. 近 6 个月银行流水（余额 3 万以上）\n5. 行程表（含航班与酒店）', tags: ['签证'], destinationId: id('ds_jp'), verifiedAt: d(-60) },
      { id: id('gd4'), title: '京都怀石料理怎么点不踩雷', category: '餐饮推荐', source: '个人经验', summary: '午市套餐性价比最高，提前说明忌口。', body: '午市怀石通常 5000-8000 日元，比晚市便宜一半。预订时说明素食、过敏。', tags: ['美食'], destinationId: id('ds_kyoto'), verifiedAt: d(-20) }
    ];

    var templates = [
      {
        id: id('tp1'), type: '行李清单', name: '境外旅行必备', desc: '日韩东南亚通用',
        items: [
          { name: '护照 + 签证', category: '证件资料', level: '必备', qty: 1 },
          { name: '转换插头', category: '电子设备', level: '必备', qty: 1 },
          { name: '充电宝', category: '电子设备', level: '必备', qty: 1 },
          { name: '常用药', category: '药品用品', level: '建议', qty: 1 },
          { name: '折叠伞', category: '日常用品', level: '可选', qty: 1 }
        ]
      },
      {
        id: id('tp2'), type: '每日行程', name: '城市一日游模板', desc: '上午景点 / 中午市场 / 下午博物馆',
        items: [
          { title: '早餐', type: '餐饮', startTime: '08:00', duration: 60, estCost: 0 },
          { title: '上午景点', type: '景点', startTime: '09:30', duration: 120, estCost: 0 },
          { title: '午餐', type: '餐饮', startTime: '12:00', duration: 90, estCost: 0 },
          { title: '下午博物馆', type: '景点', startTime: '14:00', duration: 120, estCost: 0 },
          { title: '晚餐', type: '餐饮', startTime: '18:30', duration: 90, estCost: 0 }
        ]
      },
      {
        id: id('tp3'), type: '费用预算', name: '关西五日预算模板', desc: '按 3 人、人均 5000 估算',
        items: [
          { name: '机票', priority: '高', ratio: 40 },
          { name: '住宿', priority: '高', ratio: 25 },
          { name: '餐饮', priority: '中', ratio: 20 },
          { name: '门票与交通', priority: '中', ratio: 15 }
        ]
      }
    ];

    var favorites = [
      { id: id('ins1'), type: 'inspiration', targetId: null, name: '北海道冬季流冰', note: '2 月网走坐破冰船，顺便去札幌雪祭。', tags: ['冬季', '摄影'], priority: 5 },
      { id: id('ins2'), type: 'inspiration', targetId: null, name: '冰岛环岛自驾', note: '10 天，环岛一号公路，看极光要靠运气。', tags: ['自驾', '极光'], priority: 4 },
      { id: id('ins3'), type: 'inspiration', targetId: null, name: '京都住一个月', note: '避开樱花季，租个带厨房的小公寓。', tags: ['长期旅行'], priority: 3 },
      {
        id: id('sum_kyoto'), type: 'summary', targetId: T.kyoto, name: '京都赏枫五日 的总结',
        note: '红叶比想象中更密，人也比想象中更多；下次想住到岚山去。',
        data: {
          overall: '五天走完东山和岚山，节奏偏紧但值得。', favoritePlace: '伏见稻荷大社',
          bestExperience: '早上七点的千本鸟居，几乎没有人',
          regret: '清水寺去得晚，舞台前全是人',
          bestFood: '锦市场的玉子烧', bestStay: '岚山温泉旅馆（含早晚餐）',
          nextTime: '把京都放到 11 月底，避开周末，多留一天给岚山',
          letter: '下次别急着打卡，找家咖啡馆坐一下午也好。'
        }
      },
      {
        id: id('sum_seoul'), type: 'summary', targetId: T.seoul, name: '首尔四日 的总结',
        note: '城市干净，地铁方便，下次想去看樱花。',
        data: {
          overall: '四天刚好，节奏不紧。', favoritePlace: '景福宫',
          bestExperience: '穿韩服免门票进景福宫', regret: '没去成汉江公园',
          bestFood: '广藏市场的绿豆煎饼', bestStay: '明洞九树酒店（位置好）',
          nextTime: '四月初来，顺便看樱花', letter: '下次记得多带一个胃。'
        }
      }
    ];

    var routes = [
      { id: id('rt1'), tripId: T.kyoto, date: kyotoStart, mode: '火车', fromName: '关西机场', toName: '京都站', viaText: 'HARUKA', estMin: 75, actualMin: 80, estKm: 75, note: '自由席有座' },
      { id: id('rt2'), tripId: T.kyoto, date: d(0), mode: '公交', fromName: '四条乌丸', toName: '清水寺', viaText: '206 路', estMin: 20, actualMin: 25, estKm: 3.2, note: '下车走 8 分钟上坡' },
      { id: id('rt3'), tripId: T.hainan, date: hainanStart + '', mode: '自驾', fromName: '三亚', toName: '海口', viaText: '东线高速', estMin: 180, estKm: 260, note: '中途在文昌吃椰子鸡' }
    ];

    var checkins = [
      { id: id('ck1'), tripId: T.kyoto, kind: '美食', name: '锦市场 玉子烧', date: d(-2), rating: 5, place: '锦市场', costMinor: minor(600, 'JPY'), currency: 'JPY', note: '现烤的，甜口' },
      { id: id('ck2'), tripId: T.kyoto, kind: '美食', name: '祇园 抹茶芭菲', date: d(-1), rating: 4, place: '祇园', costMinor: minor(1400, 'JPY'), currency: 'JPY', note: '略甜' },
      { id: id('ck3'), tripId: T.kyoto, kind: '手信', name: '抹茶饼干（给同事）', date: d(-1), rating: 4, place: '京都站', costMinor: minor(2400, 'JPY'), currency: 'JPY', note: '买了 6 盒' },
      { id: id('ck4'), tripId: T.kyoto, kind: '穿搭', name: '和服（蓝染）', date: d(0), rating: 5, place: '清水寺', costMinor: minor(5800, 'JPY'), currency: 'JPY', note: '含发型' }
    ];

    var phrases = [
      { id: id('ph1'), zh: '请问有素食吗？', translation: 'ベジタリアン料理はありますか', read: 'bejitarian ryouri wa arimasu ka', tag: '餐饮', lang: '日语', custom: true },
      { id: id('ph2'), zh: '可以刷卡吗？', translation: 'カードは使えますか', read: 'kaado wa tsukaemasu ka', tag: '支付', lang: '日语', custom: true },
      { id: id('ph3'), zh: '最近的站在哪里？', translation: '一番近い駅はどこですか', read: 'ichiban chikai eki wa doko desu ka', tag: '交通', lang: '日语', custom: true }
    ];

    var docs = [
      { id: id('doc1'), type: '护照', name: '小林 · 护照', no: 'E12345678', issue: '2020-08-12', expiry: '2030-08-11', country: '中国', note: '放在随身包内层' },
      { id: id('doc2'), type: '签证', name: '日本单次签证', no: 'JP-2026-0091', issue: d(-40), expiry: U.dateStr(U.addDays(U.todayStr(), 88)), country: '日本', note: '单次 15 天' },
      { id: id('doc3'), type: '驾照', name: '国际驾照 IDP', no: 'IDP-2026-771', issue: d(-90), expiry: U.dateStr(U.addDays(U.todayStr(), 300)), country: '日本', note: '租车用' }
    ];

    var S = STJ.schema;
    var steps = [];

    /* 先清掉上一套示例，避免重复叠加 */
    steps.push(function () { return clear({ silent: true }); });

    steps.push(function () {
      trips.forEach(function (t) { t[FLAG] = true; });
      return R.saveMany('trips', trips);
    });
    steps.push(function () {
      return trips.reduce(function (p, t) {
        return p.then(function () { return STJ.app.ensureTripDays(t); }).then(function () {
          var days = R.byTrip('trip_days', t.id);
          days.forEach(function (x) { x[FLAG] = true; });
          return R.saveMany('trip_days', days);
        });
      }, Promise.resolve());
    });

    var bundle = [
      ['travelers', travelers], ['itinerary', itinerary], ['transport', transport],
      ['accommodations', accommodations], ['bookings', bookings], ['expenses', expenses],
      ['packing_list', packing], ['todos', todos], ['travel_diary', diary],
      ['places', places], ['destinations', destinations], ['guides', guides],
      ['templates', templates], ['favorites', favorites], ['routes', routes],
      ['x_checkins', checkins], ['x_phrases', phrases]
    ];
    bundle.forEach(function (pair) {
      steps.push(function () {
        pair[1].forEach(function (r) { r[FLAG] = true; });
        return R.saveMany(pair[0], pair[1]);
      });
    });

    /* 照片：生成实体 → 附件 → 媒体索引 */
    steps.push(function () {
      var tripOf = function (key) {
        if (key === 'myeongdong' || key === 'nseoul' || key === 'gwangjang') return T.seoul;
        if (key === 'yalong' || key === 'road' || key === 'sunset') return T.hainan;
        return T.kyoto;
      };
      var dateOf = function (key) {
        if (key === 'myeongdong') return seoulStart;
        if (key === 'nseoul') return U.dateStr(U.addDays(seoulStart, 3));
        if (key === 'gwangjang') return U.dateStr(U.addDays(seoulStart, 1));
        if (key === 'yalong' || key === 'road') return U.dateStr(U.addDays(hainanStart, 1));
        if (key === 'sunset') return U.dateStr(U.addDays(hainanStart, 2));
        return d(0);
      };
      var blobs = {};
      return PHOTOS.reduce(function (p, ph, idx) {
        return p.then(function () { return makePhoto(ph); }).then(function (blob) {
          if (!blob) return null;
          blobs[ph.key] = blob;
          var attId = id('att_' + ph.key);
          var mid = id('md_' + ph.key);
          return R.save('attachments', {
            id: attId, ownerType: 'media', ownerId: mid, role: 'original',
            name: ph.label + '.jpg', type: 'image/jpeg', size: blob.size,
            createdAt: Date.now() + idx, [FLAG]: true, blob: blob
          }).then(function () {
            return R.save('media', {
              id: mid, tripId: tripOf(ph.key), date: dateOf(ph.key), kind: '照片',
              name: ph.label + '.jpg', caption: ph.sub, size: blob.size,
              attachmentId: attId, createdAt: Date.now() + idx, [FLAG]: true
            });
          }).then(function () {
            /* 地点首图：把这些图挂到对应地点上 */
            if (!ph.place) return null;
            return R.save('attachments', {
              id: id('att_place_' + ph.key), ownerType: 'places', ownerId: ph.place,
              role: 'image', name: ph.label + '.jpg', type: 'image/jpeg', size: blob.size,
              createdAt: Date.now() + idx, [FLAG]: true, blob: blob
            });
          });
        });
      }, Promise.resolve()).then(function () {
        /* 旅行封面：挑一张同城照片挂成封面，让 7.1 的封面能力直接可见 */
        var covers = [
          { key: 'kiyomizu', trip: T.kyoto, name: '京都' },
          { key: 'nseoul', trip: T.seoul, name: '首尔' },
          { key: 'yalong', trip: T.hainan, name: '三亚' }
        ];
        return Promise.all(covers.map(function (c) {
          var blob = blobs[c.key];
          if (!blob) return null;
          return R.save('attachments', {
            id: id('att_cover_' + c.key), ownerType: 'trip', ownerId: c.trip,
            role: 'cover', name: c.name + '封面.jpg', type: 'image/jpeg',
            size: blob.size, createdAt: Date.now(), [FLAG]: true, blob: blob
          });
        }));
      });
    });

    /* 设置类：证件、安全信息 */
    steps.push(function () {
      return R.setSetting('documents', docs.map(function (x) { x[FLAG] = true; return x; }));
    });
    steps.push(function () {
      return R.setSetting('safety_' + T.kyoto, {
        localEmergency: '110（警察）/ 119（消防急救）',
        embassy: '中国驻大阪总领事馆 +81-6-6445-9481',
        insuranceCompany: '某保险 · 境外旅行险', insuranceNo: 'POL-2026-77812',
        insurancePhone: '+86 400-000-0000',
        hospitals: '京都大学医学部附属病院（24h 急诊）',
        medicines: '退烧药、肠胃药、创可贴放在行李箱夹层',
        lodgingAddress: '京都市下京区四条通（酒店前台可寄存）',
        transferInfo: '关西机场 T1 → JR 关西机场站 → HARUKA → 京都站',
        docsLocation: '护照在随身包内层，复印件在行李箱',
        note: '地震时先躲桌下，听从酒店广播',
        [FLAG]: true
      });
    });
    steps.push(function () {
      lsSet(LS_SEEDED, String(Date.now()));
    });
    steps.push(function () {
      R.clearUndo();
      R.saveState('ok');
    });

    return steps.reduce(function (p, fn) { return p.then(fn); }, Promise.resolve())
      .then(function () {
        busy = false;
        return countSync();
      })
      .catch(function (e) {
        busy = false;
        console.error('[demo] 生成示例数据失败', e);
        throw e;
      });
  }

  /* ============================ 清除 ============================ */
  function clear(opt) {
    opt = opt || {};
    if (busy) return Promise.resolve(0);
    busy = true;
    var removed = 0;

    var chain = STJ.schema.STORE_NAMES.reduce(function (p, store) {
      return p.then(function () {
        return STJ.db.getAll(store).then(function (arr) {
          var key = STJ.schema.STORES[store].key;
          var ids = (arr || []).filter(isDemo).map(function (r) { return r[key]; });
          if (!ids.length) return null;
          removed += ids.length;
          /* 硬删除，不经回收站 */
          return ids.reduce(function (q, one) {
            return q.then(function () { return STJ.db.del(store, one); });
          }, Promise.resolve());
        });
      });
    }, Promise.resolve());

    /* 设置里内嵌的示例：证件列表、安全信息、标记位 */
    chain = chain.then(function () {
      var list = R.setting('documents', null);
      if (Array.isArray(list)) {
        var kept = list.filter(function (x) { return !isDemo(x); });
        if (kept.length !== list.length) {
          removed += list.length - kept.length;
          /* 只剩示例时整条设置一起删掉，不留空数组 */
          if (!kept.length) return STJ.db.del('settings', 'documents');
          return R.setSetting('documents', kept);
        }
      }
    }).then(function () {
      return STJ.db.getAll('settings').then(function (arr) {
        var keys = (arr || []).filter(function (r) {
          return (r.key || '').indexOf('safety_' + PREFIX) === 0 || isDemo(r.value);
        }).map(function (r) { return r.key; });
        if (!keys.length) return null;
        removed += keys.length;
        return keys.reduce(function (q, k) {
          return q.then(function () { return STJ.db.del('settings', k); });
        }, Promise.resolve());
      });
    }).then(function () {
      return R.loadAll();
    }).then(function () {
      R.clearUndo();
      R.saveState('ok');
      lsDel(LS_SEEDED);
      if (opt.markOptOut) lsSet(LS_OFF, '1');
    }).then(function () {
      busy = false;
      return removed;
    }).catch(function (e) {
      busy = false;
      console.error('[demo] 清除示例数据失败', e);
      throw e;
    });

    return chain;
  }

  /* ============================ 自动生成 ============================ */
  function autoSeedIfEmpty() {
    if (lsGet(LS_OFF)) return Promise.resolve(false);
    if (lsGet(LS_SEEDED)) return Promise.resolve(false);
    if (R.all('trips').length) return Promise.resolve(false);
    if (hasDemo()) return Promise.resolve(false);
    /* 首页横幅本身已经说明「这是示例数据」，不再叠 toast 打扰 */
    return seed().then(function () { return true; }).catch(function () { return false; });
  }

  /* ============================ UI 片段 ============================ */
  function bannerHtml() {
    var n = countSync();
    if (!n) return '';
    return '<div class="note mt12" data-demo-banner>' + STJ.icon('sparkle', 16) +
      '<div style="flex:1;min-width:0">' +
      '<b>以下是示例数据，用来演示全部功能</b>' +
      '<div class="tiny" style="margin-top:3px;opacity:.82">共 ' + n + ' 条，可以随便点、随便改，都是假的。</div>' +
      '<div class="row" style="gap:8px;margin-top:9px;flex-wrap:wrap">' +
      '<button class="btn xs" data-demo-clear>一键清除示例数据</button>' +
      '<button class="btn xs ghost" data-demo-reset>换一套新的</button>' +
      '</div></div></div>';
  }

  function settingsHtml() {
    var n = countSync();
    return '<div class="section"><div class="section-h"><h2>示例数据</h2></div>' +
      '<div class="card tight">' +
      '<button class="list-row" data-demo-seed>' +
      '<span class="lr-ico">' + STJ.icon('sparkle', 17) + '</span>' +
      '<span class="lr-name">' + (n ? '重新生成示例数据' : '载入示例数据') +
      '<div class="tiny dim">覆盖旅行、行程、费用、住宿、订单、照片、攻略等全部功能</div></span>' +
      '<span class="chev">' + STJ.icon('chev', 16) + '</span></button>' +
      (n ? '<button class="list-row" data-demo-clear>' +
        '<span class="lr-ico" style="color:var(--err)">' + STJ.icon('trash', 17) + '</span>' +
        '<span class="lr-name">清除示例数据' +
        '<div class="tiny dim">当前有 ' + n + ' 条示例记录，清除后不留任何痕迹</div></span>' +
        '<span class="chev">' + STJ.icon('chev', 16) + '</span></button>' : '') +
      '</div>' +
      '<div class="tiny dim mt8">示例数据带独立标记，与你自己的记录完全分开，清除时不会动到真实数据。</div>' +
      '</div>';
  }

  function afterChange(msg) {
    STJ.router.render();
    if (msg) UI.toast(msg, 'ok', 4200);
  }

  function doClear(opt) {
    opt = opt || {};
    return clear({ markOptOut: opt.markOptOut !== false }).then(function (n) {
      afterChange(n ? '已清除 ' + n + ' 条示例数据' : '没有需要清除的示例数据');
      return n;
    });
  }

  function doSeed() {
    UI.toast('正在生成示例数据…', '', 1800);
    return seed().then(function (n) {
      afterChange('已生成 ' + n + ' 条示例数据');
      return n;
    }).catch(function (e) {
      UI.toast('生成失败：' + (e.message || '未知原因'), 'err', 5000);
    });
  }

  /* 文档级委托：首页横幅与设置页共用，页面本身不需要写事件绑定 */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-demo-clear]');
    if (b) {
      UI.confirm('清除全部示例数据？你自己的记录不受影响。删除后不可恢复。',
        { danger: true, okText: '清除' }).then(function (ok) {
        if (ok) doClear({ markOptOut: true });
      });
      return;
    }
    var r = e.target.closest('[data-demo-reset]');
    if (r) {
      UI.confirm('重新生成一套示例数据？当前示例会被替换。',
        { okText: '重新生成' }).then(function (ok) {
        if (ok) doSeed();
      });
      return;
    }
    var s = e.target.closest('[data-demo-seed]');
    if (s) {
      UI.confirm('载入示例数据？会写入一批演示用的旅行记录，可随时一键清除。',
        { okText: '载入' }).then(function (ok) {
        if (ok) doSeed();
      });
    }
  });

  /** 彻底移除本功能前的一次性清理：清掉开关与残留示例（业务库也扫一遍） */
  function purgeAll() {
    lsDel(LS_OFF);
    lsDel(LS_SEEDED);
    return clear({ markOptOut: false });
  }

  STJ.demo = {
    FLAG: FLAG,
    purgeAll: purgeAll,
    PREFIX: PREFIX,
    seed: seed,
    clear: clear,
    count: countSync,
    has: hasDemo,
    autoSeedIfEmpty: autoSeedIfEmpty,
    bannerHtml: bannerHtml,
    settingsHtml: settingsHtml,
    doSeed: doSeed,
    doClear: doClear
  };
})(window);
