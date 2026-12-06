/* ============================================================================
   database/schema.js · 对象仓库定义
   依据说明书 25.1：24 个对象仓库。名称按命名规范统一为下划线；
   业务边界与关联关系不得改变。额外仓库仅用于说明书 22.6 允许的长期扩展。
   ============================================================================ */
(function (global) {
  'use strict';
  var STJ = global.STJ = global.STJ || {};

  var DB_NAME = 'stellar_travel_journal_db';
  var DB_VER = 1;
  var APP_BUILD = 64;
  var SCHEMA_VER = 1;

  /** 每个仓库：主键 + 索引 [索引名, 字段路径] */
  var STORES = {
    /* —— 旅行核心 —— */
    trips: {
      key: 'id',
      idx: [['status', 'status'], ['startDate', 'startDate'], ['endDate', 'endDate'], ['archived', 'archived']],
      label: '旅行计划'
    },
    trip_days: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['date', 'date']],
      label: '旅行日期框架'
    },
    itinerary: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['date', 'date'], ['order', 'order'], ['type', 'type'], ['status', 'status']],
      label: '每日行程条目'
    },

    /* —— 地点与目的地 —— */
    places: {
      key: 'id',
      idx: [['category', 'category'], ['city', 'city'], ['country', 'country'], ['name', 'name']],
      label: '地点资料'
    },
    destinations: {
      key: 'id',
      idx: [['level', 'level'], ['parentId', 'parentId'], ['name', 'name']],
      label: '国家地区城市资料'
    },
    routes: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['date', 'date']],
      label: '路线记录'
    },

    /* —— 交通 · 住宿 · 订单 —— */
    transport: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['departTime', 'departTime'], ['mode', 'mode']],
      label: '交通安排'
    },
    accommodations: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['checkIn', 'checkIn'], ['city', 'city']],
      label: '住宿记录'
    },
    bookings: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['type', 'type'], ['status', 'status'], ['useDate', 'useDate']],
      label: '预订订单'
    },

    /* —— 费用 —— */
    expenses: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['date', 'date'], ['category', 'category'], ['payer', 'payer']],
      label: '费用明细'
    },
    budgets: {
      key: 'id',
      idx: [['tripId', 'tripId']],
      label: '预算设置'
    },
    travelers: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['role', 'role']],
      label: '同行人员'
    },
    settlements: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['travelerId', 'travelerId'], ['status', 'status']],
      label: '分摊与结算'
    },

    /* —— 行前 —— */
    packing_list: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['category', 'category'], ['done', 'done']],
      label: '行李清单'
    },
    todos: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['dueDate', 'dueDate'], ['done', 'done'], ['priority', 'priority']],
      label: '待办事项'
    },

    /* —— 记录 —— */
    travel_diary: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['date', 'date']],
      label: '旅行日记'
    },
    media: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['date', 'date'], ['placeId', 'placeId'], ['kind', 'kind']],
      label: '照片与影像索引'
    },
    attachments: {
      key: 'id',
      idx: [['ownerType', 'ownerType'], ['ownerId', 'ownerId']],
      label: '文件与附件'
    },
    guides: {
      key: 'id',
      idx: [['category', 'category'], ['destinationId', 'destinationId'], ['title', 'title']],
      label: '攻略与资料'
    },
    favorites: {
      key: 'id',
      idx: [['type', 'type'], ['targetId', 'targetId']],
      label: '收藏'
    },
    templates: {
      key: 'id',
      idx: [['type', 'type']],
      label: '模板'
    },
    travel_statistics: {
      key: 'key',
      idx: [['scope', 'scope'], ['period', 'period']],
      label: '统计缓存'
    },

    /* —— 系统 —— */
    settings: { key: 'key', idx: [], label: '业务设置' },
    metadata: { key: 'key', idx: [], label: '版本与系统元数据' },

    /* —— 说明书 22.6 允许的长期扩展（不改变既有业务边界） —— */
    x_checkins: {
      key: 'id',
      idx: [['tripId', 'tripId'], ['kind', 'kind']],
      label: '打卡记录'
    },
    x_phrases: {
      key: 'id',
      idx: [['tag', 'tag']],
      label: '常用语'
    }
  };

  var STORE_NAMES = Object.keys(STORES);

  /* 软删除索引（说明书 25.3：所有删除默认为软删除） */
  var SOFT_STORES = ['trips', 'itinerary', 'trip_days', 'places', 'destinations', 'routes',
    'transport', 'accommodations', 'bookings', 'expenses', 'budgets', 'travelers',
    'settlements', 'packing_list', 'todos', 'travel_diary', 'media', 'attachments',
    'guides', 'favorites', 'templates', 'x_checkins', 'x_phrases'];

  /* ---------------- 枚举（说明书附录 A） ---------------- */
  var ENUM = {
    tripStatus: ['想去', '规划中', '准备中', '已预订', '即将出发', '进行中', '已完成', '已取消'],
    tripType: ['国内游', '境外游', '周边游', '自驾游', '徒步旅行', '亲子游', '家庭旅行',
      '情侣旅行', '独自旅行', '商务出行', '长期旅行', '主题旅行', '其他'],
    itemType: ['景点', '餐饮', '酒店', '交通', '购物', '娱乐', '休息', '拍照', '徒步', '活动', '其他'],
    itemStatus: ['未开始', '进行中', '已完成', '已取消', '跳过'],
    bookingStatus: ['待预订', '已预订', '待付款', '已付款', '待使用', '已使用', '已取消', '退款中', '已退款'],
    payStatus: ['未付', '已付', '已退'],
    payStatusFull: ['未付', '部分付', '已付', '到店付', '已退'],
    lodgingType: ['酒店', '民宿', '青旅', '公寓', '亲友家', '其他'],
    splitMode: ['平均分摊', '指定金额', '按比例', '指定参与人员'],
    settleStatus: ['未结算', '部分结算', '已结算'],
    travelerRole: ['组织者', '同行人', '家庭成员', '儿童', '其他'],
    guideCat: ['目的地攻略', '景点介绍', '餐饮推荐', '酒店推荐', '交通攻略', '签证信息',
      '旅行安全', '购物攻略', '文化习俗', '个人经验', '其他'],
    bookingType: ['机票', '火车票', '汽车票', '酒店', '景点门票', '演出门票', '活动预约',
      '租车', '旅行团', '保险', '其他'],
    expenseCat: ['机票', '火车票', '汽车票', '租车', '公共交通', '酒店住宿', '餐饮',
      '景点门票', '娱乐活动', '购物', '保险', '签证', '通信', '停车', '油费', '过路费', '其他'],
    placeCat: ['景点', '博物馆', '历史建筑', '自然景观', '公园', '商场', '市集', '餐厅',
      '咖啡馆', '酒店', '民宿', '交通站点', '机场', '火车站', '码头', '徒步路线', '其他'],
    transportMode: ['飞机', '高铁', '普通火车', '长途汽车', '地铁', '公交', '出租车', '网约车',
      '租车', '自驾', '轮渡', '接送服务', '徒步', '其他'],
    routeMode: ['步行', '自行车', '公共交通', '地铁', '公交', '火车', '汽车', '自驾',
      '出租车', '网约车', '轮渡', '飞机', '其他'],
    packCat: ['证件资料', '衣物鞋帽', '电子设备', '药品用品', '日常用品', '洗漱用品',
      '摄影设备', '户外装备', '其他'],
    packLevel: ['必备', '建议', '可选'],
    priority: ['高', '中', '低'],
    mediaKind: ['照片', '视频', '录音'],
    templateType: ['旅行计划', '每日行程', '行李清单', '旅行待办', '费用预算', '旅行总结',
      '目的地资料', '自驾路线', '境外旅行', '周末短途']
  };

  /* 枚举取值 → 语义色（状态色只对应各自语义，说明书 2.5） */
  var TONE = {
    '想去': 'muted', '规划中': 'ice', '准备中': 'primary', '已预订': 'accent',
    '即将出发': 'gold', '进行中': 'ok', '已完成': 'muted', '已取消': 'err',
    '未开始': 'muted', '跳过': 'warn',
    '待预订': 'muted', '待付款': 'warn', '已付款': 'ok', '待使用': 'ice',
    '已使用': 'muted', '退款中': 'warn', '已退款': 'err', '已预订': 'accent',
    '未付': 'warn', '已付': 'ok', '已退': 'err', '部分付': 'warn', '到店付': 'ice',
    '未结算': 'warn', '部分结算': 'ice', '已结算': 'ok',
    '高': 'err', '中': 'warn', '低': 'muted',
    '必备': 'err', '建议': 'warn', '可选': 'muted',
    '组织者': 'gold', '同行人': 'ice', '家庭成员': 'primary', '儿童': 'accent', '其他': 'muted'
  };

  STJ.schema = {
    DB_NAME: DB_NAME,
    DB_VER: DB_VER,
    APP_BUILD: APP_BUILD,
    SCHEMA_VER: SCHEMA_VER,
    STORES: STORES,
    STORE_NAMES: STORE_NAMES,
    SOFT_STORES: SOFT_STORES,
    ENUM: ENUM,
    TONE: TONE,
  };
})(window);
