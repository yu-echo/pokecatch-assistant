// ==UserScript==
// @name         PokeCatch Assistant / 全图鉴与推图助手
// @namespace    local.pokecatch.assistant
// @version      261226.3
// @description  Bilingual story, Pokédex, roaming, team and berry automation / 中英双语推图、图鉴、神兽、队伍和果子自动化。
// @match        https://pokecatch-online.netlify.app/*
// @match        https://pokecatch-online.pages.dev/*
// @match        https://pokecatch-online.app/*
// @run-at       document-idle
// @grant        GM_notification
// @grant        GM_xmlhttpRequest
// @grant        GM_openInTab
// @homepageURL  https://github.com/yu-echo/pokecatch-assistant
// @updateURL    https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js
// @downloadURL  https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js
// ==/UserScript==

(() => {
  "use strict";

  if (window.__pokeCatchAssistant) return;

  const DATA = /*__GAME_DATA__*/;
  const SAVE_KEY = "gachamon-save-v1";
  const SETTINGS_KEY = "pca.settings.v1";
  const LOG_KEY = "pca.logs.v1";
  const SESSION_KEY = "pca.session.v1";
  const PANEL_ID = "pca-panel";
  const VERSION = "261226.3";
  // 私人构建：指自己的仓库。上游 stdAri/pokecatch-assistant 停在 v0.17.4（2026-11-21 后无提交），
  // 那个版本的数据基线早就对不上线上游戏，链接再指过去只会把人带进坑里。
  const PROJECT_URL = "https://github.com/yu-echo/pokecatch-assistant";
  const ISSUES_URL = `${PROJECT_URL}/issues/new`;
  // 自动更新：@updateURL 指本仓库 main 上的 dist 产物（仓库是公开的，raw 不需要令牌）。
  // 除了等 Tampermonkey 自己查，脚本每次启动也会自己去比对一次版本号（见 checkRemoteVersion）。
  const UPDATE_URL = "https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js";
  // 版本清单：构建时生成的小 JSON（version / note / history），只有几百字节。
  // 参考 PokeCatch-Helper 的 version.json：一次请求就知道最新版本号、这一版更新了什么、最近几版记录；
  // 拿不到（还没推 / 网络不通）再退回读脚本头部 1KB 的 @version，版本号不能漏。
  const UPDATE_INFO_URL = "https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/version.json";
  const UPDATE_CACHE_KEY = "pca.update-check.v1";
  const UPDATE_GAP = 6 * 60 * 60_000; // 六小时最多查一次，别每开一页就发请求
  const UPDATE_LIVE_GAP = 30 * 60_000; // 页面一直开着：可见时每半小时查一次，别等刷新
  const UPDATE_RETRY_GAP = 10 * 60_000; // 查失败后十分钟重试，别等六小时
  // 「以后再说」按版本号记：忽略的是这一版，下一版出来照样提示。
  const UPDATE_DISMISS_KEY = "pca.update-dismissed.v1";
  // 已经弹过桌面通知的版本号：每个版本只提醒一次（跨刷新记住）。
  const UPDATE_NOTIFIED_KEY = "pca.update-notified.v1";
  // 2026-12-05 早：官方又打包了一次（d9070633e4 → 79501d32e8），同样只是换混淆种子 ——
  // 新旧包各构建一遍再 diff，全文件只有 appBuild / langBuild 两个字段不同。
  // 逐字比对过 —— 长度、30 个关键选择器/字段的出现次数全部相同，只有混淆器的
  // 随机种子不同（变量名映射 + 移位参数），功能没变。旧包留在列表里，
  // 免得 CDN 还发着旧文件时被误判成「未验证」。
  // 2026-12-12：线上又打包了一次（4a1547283b → 95e43dca13），同样只换哈希 —— 数据逐字段无差异。
  // 2026-12-10：线上又打包了一次（8a5d825966 → 4a1547283b）。同样只换哈希 —— 用新包重建后
  // 与旧包逐字段比对 DATA：species 906 / chapters 102 / moves 663 / specialZones 56 /
  // encounters 74 / habitats 265 / battle 参数全部相同，0 章有差异，新物种 0 个。
  // 旧包留在列表里，免得 CDN 还发着旧文件时被误判成「未验证」。
  // 2026-12-16：线上换包（95e43dca13 → 784c82c0ab）。数据不再是「只换哈希」：
  //   · 新增阿尔宙斯妖精形态 #49317（species 906 → 907，rank 同步多一条）；
  //   · 好友狩猎区（Safari des Amis）的出没表从 day/night/rain 改成 storm（+ 少数 5.0 权重）。
  //   · 章节 102 / moves / specialZones / mega / casino 全部相同 —— 只修了这几处数据。
  //   · 玩法侧改动（v0.6.24~.249）：卡洛斯联盟后糖果工厂每天可跑 2 趟、宝可方块每天 2 次攻击；
  //     糖果取消每日 Super Bonbon 上限（SB_DAY=1e9）；零点后当日计划由云端下发，加载中状态是 "day"。
  // 旧包留在列表里，免得 CDN 还发着旧文件时被误判成「未验证」。
  // 2026-12-16 晚：线上又换包（784c82c0ab → 242da9ca97）。数据几乎照旧，逐字段仅 3 处：
  //   · 章节 67（七宝市 Maillard）第 5 步的等级带 [20,21] → [18,20]；
  //   · 推币机天空币间隔 every 100 → 50，bins 权重 30/66/80/66/30 → 24/80/64/80/24；
  //   · lang 包 0 条差异；species / chapters / mega / specialZones / habitats / battle 全部相同。
  // 旧包留在列表里，免得 CDN 还发着旧文件时被误判成「未验证」。
  // 2026-12-20：线上连换几包（242da9ca97 → 1c6ca6eb54 / d8f0c00f1d → 3e8639af06，游戏 v0.6.29）。
  //   数据逐字段比只有 2 处改动：mega.spotFresh.from 30 → 35；mega.chapter.pity.shinyFrom 5 → 10。
  //   species / chapters / specialZones / habitats / battle / casino 全部照旧；宝可方块选择器照旧。
  //   旧包留在列表里，免得 CDN 还发着旧文件时被误判成「未验证」。
  // 2026-12-25：线上换包（3e8639af06 → 84d26a2ecc，boot BUILD d26d21e3d6）。
  //   用新包重建 DATA 逐字段比对：除了 appBuild / langBuild 两个字段外完全相同（归一化后两份构建产物逐字节一致）。
  //   新包多了运行时的 `SPECIALS`（圣诞皮卡丘 90125 / 插画家皮卡丘 90225 / Pika'Squette 90025）；
  //   构建脚本现在会把它们并进 species（见 scripts/build.mjs），DATA 基线改指 84d26a2ecc，旧包留在列表里。
  const COMPATIBLE_APP_BUILDS = new Set([DATA.appBuild, "c66a5bfb29", "3e8639af06", "242da9ca97", "d8f0c00f1d", "1c6ca6eb54", "784c82c0ab", "4a1547283b", "04653a29e3", "d013573e60", "d9070633e4", "6cf4932077", "f382fb907a", "f0f2fa4e23", "c6e894e455", "355cbfe644", "7acad22262", "021c85dbba", "6e45170313", "95e43dca13", "ed54d3cde5"]);
  const ROAMING_GROUPS = DATA.roamingGroups;
  const ROAMING_LEGENDARIES = ROAMING_GROUPS.flatMap(({ ids }) => ids);
  const REGION_ORDER = ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"];
  // 页签分四组：导航只剩 4 个大标签 + 组内子页签，组内仍是原来的 10 个 data-tabpanel / tab key
  // （selectPanelTab 的白名单、各测试与存档里的 activeTab 语义都不变，只改「怎么摆」）。
  const TAB_GROUPS = [
    { key: "adventure", tabs: ["push", "collect"] },
    { key: "grow", tabs: ["training", "berries", "pension"] },
    { key: "play", tabs: ["underground", "mega", "casino", "raid"] },
    { key: "system", tabs: ["diagnostics"] },
  ];
  const TAB_GROUP_LABEL_KEYS = {
    adventure: "groupAdventure", grow: "groupGrow", play: "groupPlay", system: "groupSystem",
  };

  function tabGroupKey(tab) {
    return TAB_GROUPS.find((group) => group.tabs.includes(tab))?.key || TAB_GROUPS[0].key;
  }
  const COLLECTION_QUEUE_LIMIT = 5;
  const DEFAULT_LEVEL_WEIGHT = 0.22;
  // 整章配队的候选池上限。12 只时坐标下降一轮只要 72 次模拟，但候选是**按当前地区**
  // 过滤过的（真机 2026-12-05：合众 47 只，其余地区 372 只因 link.side 用不了），
  // 12 只等于把 35 只可用个体直接排除在搜索空间外。坐标下降是 O(6N)，
  // N=48 也只有 288 次纯算术模拟，远低于 worker 的 5 秒预算。
  const TEAM_POOL_LIMIT = 48;
  // ── 内置攻略阵容 ─────────────────────────────────────────────────────
  // 来源：pokecatch攻略.pdf（机器生成的 C++ 战斗模拟结果，游戏数据 v0.5.18 / build adf601dce2）。
  // 基准：全部 shiny=false / rank=0 / taste=null / 无增益树果 / 等级不超过本章 levelCap；
  //      主线零传说、零游戏城兑换、遵守地区隔离。
  // 结构：region.client {
  //   starter: { 草主: 开局主角名, ... }（自动选路线用）
  //   草主/火主/水主: [{ c:[首章,末章], lv:参考等级, t:[六只中文名] }] }
  // 名字→图鉴 id 在运行时用 DATA.species 反查；反查不到的记进 runtime.guideUnmapped，不静默丢。
  const GUIDE_TEAMS = {
    kanto: {
      starter: {"草主":"妙蛙种子", "火主":"小火龙", "水主":"杰尼龟"},
      草主: [{c:[0,0],lv:20,t:["妙蛙草","地鼠","拉达","皮卡丘","大针蜂","比比鸟"]}, {c:[1,1],lv:24,t:["魔墙人偶","暴鲤龙","皮卡丘","大针蜂","拉达","妙蛙草"]}, {c:[2,2],lv:30,t:["魔墙人偶","暴鲤龙","穿山王","皮卡丘","拉达","妙蛙草"]}, {c:[3,5],lv:38,t:["大嘴蝠","暴鲤龙","妙蛙花","顽皮雷弹","穿山王","魔墙人偶"]}, {c:[6,8],lv:62,t:["化石翼龙","暴鲤龙","妙蛙花","顽皮雷弹","呆壳兽","多刺菊石兽"]}, {c:[9,13],lv:96,t:["化石翼龙","暴鲤龙","妙蛙花","顽皮雷弹","呆壳兽","多刺菊石兽"]}],
      火主: [{c:[0,0],lv:20,t:["拉达","地鼠","皮卡丘","大针蜂","比比鸟","火恐龙"]}, {c:[1,1],lv:24,t:["魔墙人偶","暴鲤龙","拉达","大针蜂","皮卡丘","火恐龙"]}, {c:[2,2],lv:30,t:["魔墙人偶","大嘴蝠","暴鲤龙","穿山王","皮卡丘","火恐龙"]}, {c:[3,5],lv:38,t:["大嘴蝠","暴鲤龙","喷火龙","顽皮雷弹","穿山王","魔墙人偶"]}, {c:[6,8],lv:62,t:["化石翼龙","暴鲤龙","喷火龙","顽皮雷弹","呆壳兽","多刺菊石兽"]}, {c:[9,13],lv:98,t:["化石翼龙","暴鲤龙","喷火龙","顽皮雷弹","呆壳兽","多刺菊石兽"]}],
      水主: [{c:[0,0],lv:20,t:["卡咪龟","地鼠","拉达","皮卡丘","大针蜂","比比鸟"]}, {c:[1,1],lv:24,t:["魔墙人偶","暴鲤龙","皮卡丘","大针蜂","拉达","卡咪龟"]}, {c:[2,2],lv:30,t:["魔墙人偶","暴鲤龙","穿山王","皮卡丘","拉达","卡咪龟"]}, {c:[3,5],lv:38,t:["大嘴蝠","暴鲤龙","水箭龟","顽皮雷弹","穿山王","魔墙人偶"]}, {c:[6,8],lv:62,t:["化石翼龙","暴鲤龙","水箭龟","顽皮雷弹","呆壳兽","多刺菊石兽"]}, {c:[9,13],lv:97,t:["化石翼龙","暴鲤龙","水箭龟","顽皮雷弹","呆壳兽","多刺菊石兽"]}],
    },
    johto: {
      starter: {"草主":"菊草叶", "火主":"火球鼠", "水主":"小锯鳄"},
      草主: [{c:[14,14],lv:18,t:["小拉达","鬼斯","榛果球","波克比","鲤鱼王","月桂叶"]}, {c:[15,16],lv:24,t:["穿山王","暴鲤龙","沼王","拉达","鬼斯","月桂叶"]}, {c:[17,19],lv:38,t:["电龙","大竺葵","暴鲤龙","树才怪","穿山王","沼王"]}, {c:[20,21],lv:58,t:["穿山王","沼王","三合一磁怪","树才怪","暴鲤龙","大竺葵"]}, {c:[22,22],lv:66,t:["树才怪","穿山王","三合一磁怪","沼王","暴鲤龙","大竺葵"]}, {c:[23,23],lv:70,t:["穿山王","三合一磁怪","呆壳兽","刺龙王","暴鲤龙","大竺葵"]}, {c:[24,24],lv:75,t:["快龙","大竺葵","三合一磁怪","呆壳兽","刺龙王","暴鲤龙"]}, {c:[25,29],lv:96,t:["快龙","大竺葵","三合一磁怪","呆壳兽","刺龙王","暴鲤龙"]}],
      火主: [{c:[14,14],lv:18,t:["火岩鼠","鬼斯","小拉达","榛果球","波克比","鲤鱼王"]}, {c:[15,16],lv:24,t:["穿山王","暴鲤龙","沼王","拉达","鬼斯","火岩鼠"]}, {c:[17,19],lv:38,t:["电龙","火暴兽","暴鲤龙","树才怪","穿山王","沼王"]}, {c:[20,21],lv:58,t:["穿山王","沼王","三合一磁怪","树才怪","暴鲤龙","火暴兽"]}, {c:[22,22],lv:66,t:["树才怪","穿山王","三合一磁怪","沼王","暴鲤龙","火暴兽"]}, {c:[23,23],lv:70,t:["穿山王","三合一磁怪","呆壳兽","刺龙王","暴鲤龙","火暴兽"]}, {c:[24,24],lv:75,t:["快龙","火暴兽","三合一磁怪","呆壳兽","刺龙王","暴鲤龙"]}, {c:[25,29],lv:96,t:["快龙","火暴兽","三合一磁怪","呆壳兽","刺龙王","暴鲤龙"]}],
      水主: [{c:[14,14],lv:18,t:["蓝鳄","鬼斯","小拉达","榛果球","波克比","鲤鱼王"]}, {c:[15,16],lv:24,t:["穿山王","暴鲤龙","沼王","拉达","鬼斯","蓝鳄"]}, {c:[17,19],lv:38,t:["电龙","大力鳄","暴鲤龙","树才怪","穿山王","沼王"]}, {c:[20,21],lv:58,t:["穿山王","沼王","三合一磁怪","树才怪","暴鲤龙","大力鳄"]}, {c:[22,22],lv:66,t:["树才怪","穿山王","三合一磁怪","沼王","暴鲤龙","大力鳄"]}, {c:[23,23],lv:70,t:["穿山王","三合一磁怪","呆壳兽","刺龙王","暴鲤龙","大力鳄"]}, {c:[24,24],lv:75,t:["快龙","大力鳄","三合一磁怪","呆壳兽","刺龙王","暴鲤龙"]}, {c:[25,29],lv:95,t:["快龙","大力鳄","三合一磁怪","呆壳兽","刺龙王","暴鲤龙"]}],
    },
    hoenn: {
      starter: {"草主":"木守宫", "火主":"火稚鸡", "水主":"水跃鱼"},
      草主: [{c:[31,31],lv:18,t:["玛力露丽","森林蜥蜴","过动猿","大狼犬","莲帽小童","蘑蘑菇"]}, {c:[32,32],lv:22,t:["大嘴蝠","暴鲤龙","勇基拉","过动猿","蘑蘑菇","森林蜥蜴"]}, {c:[33,34],lv:27,t:["过动猿","斗笠菇","暴鲤龙","铁掌力士","勇基拉","森林蜥蜴"]}, {c:[35,35],lv:37,t:["请假王","蜥蜴王","暴鲤龙","铁掌力士","雷电兽","斗笠菇"]}, {c:[36,39],lv:42,t:["请假王","暴鲤龙","蜥蜴王","铁掌力士","雷电兽","三合一磁怪"]}, {c:[40,42],lv:62,t:["请假王","蜥蜴王","暴鲤龙","铁掌力士","帝牙海狮","三合一磁怪"]}, {c:[43,47],lv:95,t:["请假王","蜥蜴王","暴鲤龙","铁掌力士","帝牙海狮","三合一磁怪"]}],
      火主: [{c:[31,31],lv:18,t:["玛力露丽","力壮鸡","过动猿","大狼犬","莲帽小童","蘑蘑菇"]}, {c:[32,32],lv:22,t:["大嘴蝠","暴鲤龙","勇基拉","过动猿","蘑蘑菇","力壮鸡"]}, {c:[33,34],lv:27,t:["过动猿","斗笠菇","暴鲤龙","铁掌力士","勇基拉","力壮鸡"]}, {c:[35,36],lv:37,t:["请假王","火焰鸡","暴鲤龙","铁掌力士","雷电兽","斗笠菇"]}, {c:[37,39],lv:47,t:["暴鲤龙","请假王","火焰鸡","沙漠蜻蜓","雷电兽","三合一磁怪"]}, {c:[40,42],lv:62,t:["暴鲤龙","请假王","火焰鸡","沙漠蜻蜓","帝牙海狮","三合一磁怪"]}, {c:[43,47],lv:94,t:["暴鲤龙","请假王","火焰鸡","沙漠蜻蜓","帝牙海狮","三合一磁怪"]}],
      水主: [{c:[31,31],lv:18,t:["玛力露丽","沼跃鱼","过动猿","大狼犬","莲帽小童","蘑蘑菇"]}, {c:[32,32],lv:22,t:["大嘴蝠","暴鲤龙","勇基拉","过动猿","蘑蘑菇","沼跃鱼"]}, {c:[33,34],lv:27,t:["过动猿","斗笠菇","暴鲤龙","铁掌力士","勇基拉","沼跃鱼"]}, {c:[35,35],lv:37,t:["请假王","巨沼怪","暴鲤龙","铁掌力士","雷电兽","斗笠菇"]}, {c:[36,39],lv:42,t:["请假王","暴鲤龙","巨沼怪","铁掌力士","雷电兽","三合一磁怪"]}, {c:[40,42],lv:62,t:["帝牙海狮","请假王","巨沼怪","暴鲤龙","铁掌力士","三合一磁怪"]}, {c:[43,47],lv:95,t:["帝牙海狮","请假王","巨沼怪","暴鲤龙","铁掌力士","三合一磁怪"]}],
    },
    sinnoh: {
      starter: {"草主":"草苗龟", "火主":"小火焰猴", "水主":"波加曼"},
      草主: [{c:[48,48],lv:18,t:["树林龟","勒克猫","勇基拉","盾甲龙","小拳石","超音蝠"]}, {c:[49,51],lv:22,t:["大嘴蝠","勒克猫","暴鲤龙","勇基拉","盾甲龙","树林龟"]}, {c:[52,55],lv:37,t:["暴鲤龙","伦琴猫","沙奈朵","黑鲁加","护城龙","土台龟"]}, {c:[56,57],lv:57,t:["沙奈朵","暴鲤龙","黑鲁加","护城龙","象牙猪","土台龟"]}, {c:[58,59],lv:67,t:["象牙猪","沙奈朵","黑鲁加","暴鲤龙","暴雪王","土台龟"]}, {c:[60,64],lv:96,t:["象牙猪","沙奈朵","黑鲁加","暴鲤龙","暴雪王","土台龟"]}],
      火主: [{c:[48,48],lv:18,t:["猛火猴","勒克猫","勇基拉","盾甲龙","小拳石","超音蝠"]}, {c:[49,51],lv:22,t:["大嘴蝠","勒克猫","暴鲤龙","勇基拉","盾甲龙","猛火猴"]}, {c:[52,55],lv:37,t:["暴鲤龙","伦琴猫","沙奈朵","黑鲁加","护城龙","烈焰猴"]}, {c:[56,57],lv:57,t:["沙奈朵","伦琴猫","暴鲤龙","黑鲁加","象牙猪","烈焰猴"]}, {c:[58,59],lv:67,t:["象牙猪","沙奈朵","伦琴猫","暴鲤龙","暴雪王","烈焰猴"]}, {c:[60,64],lv:97,t:["象牙猪","沙奈朵","伦琴猫","暴鲤龙","暴雪王","烈焰猴"]}],
      水主: [{c:[48,48],lv:18,t:["波皇子","勒克猫","勇基拉","盾甲龙","小拳石","超音蝠"]}, {c:[49,51],lv:22,t:["大嘴蝠","勒克猫","暴鲤龙","勇基拉","盾甲龙","波皇子"]}, {c:[52,55],lv:37,t:["暴鲤龙","伦琴猫","沙奈朵","黑鲁加","护城龙","帝王拿波"]}, {c:[56,57],lv:57,t:["沙奈朵","暴鲤龙","黑鲁加","护城龙","象牙猪","帝王拿波"]}, {c:[58,59],lv:67,t:["象牙猪","沙奈朵","黑鲁加","暴鲤龙","暴雪王","帝王拿波"]}, {c:[60,64],lv:97,t:["象牙猪","沙奈朵","黑鲁加","暴鲤龙","暴雪王","帝王拿波"]}],
    },
    unova: {
      starter: {"草主":"藤藤蛇", "火主":"暖暖猪", "水主":"水水獭"},
      草主: [{c:[66,66],lv:18,t:["哈约克","青藤蛇","冷水猴","扒手猫","探探鼠"]}, {c:[67,67],lv:22,t:["步哨鼠","酷豹","哈约克","咕咕鸽","石丸子","青藤蛇"]}, {c:[68,68],lv:27,t:["地幔岩","酷豹","铁骨土人","哈约克","咕咕鸽","青藤蛇"]}, {c:[69,69],lv:32,t:["长毛狗","铁骨土人","高傲雉鸡","地幔岩","混混鳄","青藤蛇"]}, {c:[70,70],lv:38,t:["达摩狒狒","始祖大鸟","蟾蜍王","长毛狗","混混鳄","君主蛇"]}, {c:[71,71],lv:43,t:["始祖大鸟","流氓鳄","蟾蜍王","达摩狒狒","长毛狗","君主蛇"]}, {c:[72,74],lv:48,t:["电蜘蛛","始祖大鸟","双倍多多冰","达摩狒狒","坚果哑铃","君主蛇"]}, {c:[75,75],lv:63,t:["劈斩司令","双倍多多冰","电蜘蛛","坚果哑铃","始祖大鸟","君主蛇"]}, {c:[76,76],lv:70,t:["坚果哑铃","始祖大鸟","电蜘蛛","劈斩司令","泥巴鱼","君主蛇"]}, {c:[76,76],lv:70,t:["坚果哑铃","始祖大鸟","勇士雄鹰","秃鹰娜","大宇怪","君主蛇"]}, {c:[77,82],lv:97,t:["坚果哑铃","始祖大鸟","勇士雄鹰","秃鹰娜","大宇怪","君主蛇"]}],
      火主: [{c:[66,66],lv:18,t:["哈约克","炒炒猪","花椰猴","扒手猫","探探鼠"]}, {c:[67,67],lv:22,t:["步哨鼠","酷豹","哈约克","咕咕鸽","石丸子","炒炒猪"]}, {c:[68,68],lv:27,t:["地幔岩","酷豹","铁骨土人","哈约克","咕咕鸽","炒炒猪"]}, {c:[69,69],lv:32,t:["长毛狗","铁骨土人","高傲雉鸡","地幔岩","混混鳄","炒炒猪"]}, {c:[70,70],lv:38,t:["达摩狒狒","始祖大鸟","蟾蜍王","长毛狗","混混鳄","炎武王"]}, {c:[71,71],lv:43,t:["始祖大鸟","流氓鳄","蟾蜍王","达摩狒狒","长毛狗","炎武王"]}, {c:[72,72],lv:48,t:["电蜘蛛","始祖大鸟","流氓鳄","双倍多多冰","坚果哑铃","炎武王"]}, {c:[73,74],lv:55,t:["电蜘蛛","始祖大鸟","双倍多多冰","齿轮怪","坚果哑铃","炎武王"]}, {c:[75,75],lv:63,t:["劈斩司令","双倍多多冰","电蜘蛛","坚果哑铃","始祖大鸟","炎武王"]}, {c:[76,76],lv:70,t:["坚果哑铃","始祖大鸟","电蜘蛛","劈斩司令","泥巴鱼","炎武王"]}, {c:[76,76],lv:70,t:["坚果哑铃","始祖大鸟","勇士雄鹰","秃鹰娜","大宇怪","炎武王"]}, {c:[77,82],lv:96,t:["坚果哑铃","始祖大鸟","勇士雄鹰","秃鹰娜","大宇怪","炎武王"]}],
      水主: [{c:[66,66],lv:18,t:["哈约克","双刃丸","爆香猴","扒手猫","探探鼠"]}, {c:[67,67],lv:22,t:["步哨鼠","酷豹","哈约克","咕咕鸽","石丸子","双刃丸"]}, {c:[68,68],lv:27,t:["地幔岩","酷豹","铁骨土人","哈约克","咕咕鸽","双刃丸"]}, {c:[69,69],lv:32,t:["长毛狗","铁骨土人","高傲雉鸡","地幔岩","混混鳄","双刃丸"]}, {c:[70,70],lv:38,t:["达摩狒狒","始祖大鸟","蟾蜍王","长毛狗","混混鳄","大剑鬼"]}, {c:[71,71],lv:43,t:["始祖大鸟","流氓鳄","蟾蜍王","达摩狒狒","长毛狗","大剑鬼"]}, {c:[72,74],lv:48,t:["电蜘蛛","始祖大鸟","双倍多多冰","达摩狒狒","坚果哑铃","大剑鬼"]}, {c:[75,75],lv:63,t:["劈斩司令","双倍多多冰","电蜘蛛","坚果哑铃","始祖大鸟","大剑鬼"]}, {c:[76,76],lv:70,t:["坚果哑铃","始祖大鸟","电蜘蛛","劈斩司令","泥巴鱼","大剑鬼"]}, {c:[76,76],lv:70,t:["坚果哑铃","始祖大鸟","勇士雄鹰","秃鹰娜","大宇怪","大剑鬼"]}, {c:[77,82],lv:97,t:["坚果哑铃","始祖大鸟","勇士雄鹰","秃鹰娜","大宇怪","大剑鬼"]}],
    },
    // 卡洛斯（2026-12-08 新地区，章节 84–101）。阵容来自用户提供的攻略（111.txt）：
    // 攻略只写了一条路线「✨ 请选火主」，1–7 关各给一套，第 8 关当时还没写。
    //   关卡 → 章节对应：1关=虫虫徽章 84、2关=岩壁徽章 87、3关=战斗徽章 88、
    //   4关=植物徽章 89、5关=电压徽章 90、6关=妖精徽章 91、7关=超能徽章 92、8关=冰山徽章 94。
    // 攻略里「花叶蒂」是 670（花洁夫人的前一阶），第 2 关那一行把花叶蒂写了两遍 ——
    // 第六只按攻略其余关卡的规律当作花洁夫人补上，重复的那一只不重复入队。
    kalos: {
      starter: {"火主":"火狐狸"},
      // 第 1 关攻略只有一句「请选火主」，没有阵容表；这里借第 2 关那套（84–86 等级区间连续）。
      火主: [
        {c:[84,86],lv:16,t:["长尾火狐","暴鲤龙","掘地兔","土龙弟弟","花叶蒂"]},
        {c:[87,87],lv:32,t:["暴鲤龙","花叶蒂","长尾火狐","掘地兔","土龙弟弟","花洁夫人"]},
        {c:[88,88],lv:37,t:["暴鲤龙","花叶蒂","长尾火狐","掘地兔","勇基拉","花洁夫人"]},
        {c:[89,89],lv:42,t:["毒刺水母","大嘴鸥","长尾火狐","彩粉蝶","花洁夫人","暴鲤龙"]},
        {c:[90,90],lv:47,t:["铁掌力士","大嘴鸥","暴鲤龙","咚咚鼠","摔角鹰人","花洁夫人"]},
        {c:[91,91],lv:52,t:["电龙","岩殿居蟹","妖火红狐","随风球","花洁夫人","暴鲤龙"]},
        {c:[92,95],lv:57,t:["沙漠蜻蜓","三地鼠","妖火红狐","花洁夫人","暴鲤龙","尖牙陆鲨"]},
        // 96 起是四天王 / 冠军：攻略还没给阵容，沿用第 7 关那套当保底（等级按章节 ace 上调）。
        {c:[96,101],lv:96,t:["沙漠蜻蜓","三地鼠","妖火红狐","花洁夫人","暴鲤龙","尖牙陆鲨"]},
      ],
    },
  };
  const COLLECTION_LEVEL_WEIGHT = 1.2;
  const ROAMING_PREFERRED_LEVEL = 90;

  const BERRIES = {
    "razz-berry": { family: "capture", zh: "蔓莓果（捕获率 ×1.25）", en: "Razz Berry (catch rate ×1.25)" },
    "golden-razz-berry": { family: "capture", zh: "金色蔓莓果（捕获率 ×1.5）", en: "Golden Razz Berry (catch rate ×1.5)" },
    "nanab-berry": { family: "rare", zh: "蕉香果（区域稀有种类 ×2）", en: "Nanab Berry (regional rare species ×2)" },
    "enigma-berry": { family: "dex", zh: "谜芝果（本地区未捕获种类 ×3）", en: "Enigma Berry (uncaught regional species ×3)" },
    "pinap-berry": { family: "xp", zh: "凰梨果（战斗经验 +25%）", en: "Pinap Berry (battle XP +25%)" },
    "lansat-berry": { family: "money", zh: "兰萨果（金币 +25%）", en: "Lansat Berry (money +25%)" },
    "starf-berry": { family: "shiny", zh: "星桃果（野生异色 ×2）", en: "Starf Berry (wild shiny rate ×2)" },
    "rowap-berry": { family: "roam", zh: "雾莲果（徘徊宝可梦停留 30 分钟）", en: "Rowap Berry (roamers stay for 30 min)" },
  };

  const PENSION_BERRIES = {
    "berry-oran": { zh: "橙橙果", en: "Oran Berry", effectZh: "培育屋产蛋进度 +5 分钟", effectEn: "Day Care egg progress +5 min" },
    "berry-pecha": { zh: "桃桃果", en: "Pecha Berry", effectZh: "培育屋产蛋进度 +15 分钟", effectEn: "Day Care egg progress +15 min" },
    "berry-sitrus": { zh: "文柚果", en: "Sitrus Berry", effectZh: "培育屋产蛋进度 +30 分钟", effectEn: "Day Care egg progress +30 min" },
    "belue-berry": { zh: "靛莓果", en: "Belue Berry", effectZh: "百变怪下一颗蛋的异色率 ×2", effectEn: "Ditto's next egg Shiny rate ×2" },
  };

  const TEXT = {
    zh: {
      assistant: "PokéCatch 助手", auto: "跟随游戏", expand: "打开助手", collapse: "关闭", progress: "进度",
      pushTab: "推图", collectTab: "收集", trainingTab: "培养", teamTab: "阵容", berriesTab: "果子", pensionTab: "培育屋", ugTab: "地下", raidTab: "活动", diagnosticsTab: "诊断",
      autoCandy: "糖果工厂", autoCandyOn: "每天自动配队并开跑",
      autoCandyNote: "游戏在这个页面不提供「优化」按钮，所以助手用游戏自己的属性克制标记（PC 格上的 ▲）挑 6 只，再点游戏自己的「开始挑战」。一天一次，跑完即止。",
      autoCandyScreen: "请在团体战 → 糖果工厂页面操作",
      autoBloc: "宝可方块", autoBlocOn: "每天自动配队并攻击",
      autoBlocNote: "有首领时用游戏自带的「优化」直接配队，再点游戏自己的「攻击」；没有首领时不动手。",
      autoSkipCandy: "今天已经跑过了", autoSkipBloc: "今天已经打过，或没有首领",
      blocLocked: "还没解锁（要先打通合众）",
      candyLocked: "还没解锁（要先打通丰缘）",
      autoTower: "对战塔", autoTowerOn: "每周自动开跑一趟",
      autoTowerNote: "塔不用选队：游戏自己从 PC 里按种族值从强到弱上，每物种只上一次、中途不回复，差 10 级以上的自动休息。助手只点游戏自己的「开始 / 继续」，绝不点「放弃」。一周一趟 —— 本周已经有成绩就不再開（重爬第 1 层不发任何奖励）。",
      autoSkipTower: "本周已经跑过了",
      towerLocked: "还没解锁（要先打通丰缘联盟）",
      towerWaitingRaid: "等今天的团体战打完",
      towerRunning: "塔在冒险页里跑，等它自己结束",
      towerBusy: "按钮暂时不可用（云端锁定，或 PC 里没有可出战的宝可梦）",
      towerGaveUpWeek: "连续没认出状态，本周跳过",
      towerSkippedWeek: "本周已跳过",
      towerShopTab: "停在商店页签，先切回塔",
      weeklyTowerLocked: "🔒 丰缘联盟通关后开放",
      weeklyTowerReady: "本周可开跑",
      weeklyTowerRunning: "进行中 · 第 {n} 层",
      weeklyTowerBest: "本周最高 {n} 层",
      weeklyTowerSkipped: "本周已跳过",
      candyTeamHint: "用游戏自己的克制标记选队",
      dailyTitle: "今日清单", dailyDone: "已完成", dailyTodo: "待办",
      dailyPension: "培育屋", dailyCandy: "糖果工厂", dailyBloc: "宝可方块", dailyUg: "地下通道",
      dailyPensionOk: "没有要孵的蛋", dailyCandyOk: "今天的 run 跑完了", dailyBlocOk: "今天的攻击打完了",
      dailyUgOk: "次数用完、槽位也空了", dailyUgLeft: "还能派 {n} 趟", dailyPensionLeft: "还有 {n} 颗蛋到点",
      dailyOff: "未开启", dailyUgLocked: "还没解锁", dailyCandyTodo: "今天还没跑", dailyBlocTodo: "今天还没打",
      dailyCandyRunning: "进行中，会接着点继续挑战", dailyCandySkipped: "连续没认出状态，今天跳过",
      dailyCandyOneLeft: "第 1 趟跑完了，还能再跑 1 趟（卡洛斯）",
      dailyCandyWaitingBusy: "等推图 / 收集停下来就跑",
      dailyCandyWaitingRaid: "等今天的团体战打完",
      dailyRaidWaitingCandy: "等糖果挑战跑完",
      dailyHoldQueued: "每日优先，下一个就跑它",
      dailyHoldWaiting: "先做完今天的每日任务，再接着目标",
      autoUnderground: "自动远征", autoUndergroundOn: "每天自动派出并领取",
      ugAutoFloor: "起点层", ugAutoFloorMax: "最高解锁", ugAutoGeodes: "顺带把晶洞全开",
      ugAutoBuySlot: "碎片够就买一个远征槽位",
      autoUndergroundNote: "用游戏自带的「优化」选三只，跑完自动领取，再接着派下一趟；团灭那一趟游戏会退还次数。只在你不打战斗时动手，每 15 秒最多一次。",
      autoPension: "培育屋自动", autoPensionOn: "自动喂果 / 催蛋",
      penAutoHatch: "孵化已就绪的蛋", penAutoShiny: "该用靛莓果时喂 1 颗",
      penAutoBerry: "自动喂普通果加速", penBerryReserve: "普通果保留",
      penHatchNote: "孵化单独生效：蛋到点就会孵，不用先打开「培育屋自动」。",
      penBlockedOffline: "孵蛋要服务器确认，现在连不上；服务器回来会自动孵",
      penBlockedAuth: "孵蛋要登录账号，现在没登录",
      penBlockedSoon: "服务器让我们等几分钟再孵这颗蛋",
      autoPensionNote: "靛莓果只在「不吃果是普通、吃一颗就变闪」的那一颗上喂，每颗库存都花在能翻盘的位置。",
      autoSkipBusy: "推图 / 收集任务在跑，先让路",
      autoSkipBattle: "战斗进行中，等这一场打完",
      autoWaitUi: "等待游戏界面加载完（导航和主屏挂好后再静置 8 秒）",
      autoSkipPension: "没有要孵的蛋，也不用喂果",
      pensionWaiting: "最快一颗还要 {n} 分钟到点",
      autoSkipUnderground: "今天次数用完了，或槽位都在跑",
      ugGaveUpToday: "今天已经放弃过了（连续 3 次没认出页面状态）；把「自动地下通道」取消再勾上可以再试",
      ugWaitNext: "{n} 秒后再看",
      ugTitle: "地下通道情报", ugLocked: "地下通道在拿到「森林徽章」后开放，先推剧情。",
      ugToday: "今日剩余", ugSlots: "槽位占用", ugBest: "最深层数", ugGeodes: "晶洞待开", ugGeodeOpened: "今日已敲",
      ugRunning: "远征进度", ugNoRunning: "当前没有正在进行的远征。", ugDone: "已结束，等待领取", ugLeft: "剩余", ugFloor: "第",
      ugFrom: "起点层", ugTo: "目标层", ugForecast: "收益预估", ugMoney: "金钱", ugItemShards: "碎片",
      ugTime: "预计耗时", ugGuards: "守卫层数", ugLevel: "敌人强度", ugLoot: "产出", ugExpect: "期望值",
      ugForecastNote: "按第 {n} 层的掉落权重表算期望，假设三人全程存活；实际是随机，只看大概量级。",
      ugTeam: "主题配队建议", ugTheme: "主题", ugPicks: "推荐个体", ugAtk: "首发输出",
      ugTeamNote: "括号里是「敌方属性打这个个体的倍率」，×越小越抗。排序综合了抗打与输出，只统计 70 级以上的个体。",
      ugMilestones: "层数里程碑",
      ugNote: "只读存档做推算，不代替游戏结算，也不会改动存档。",
      startPush: "开始推图", pauseResume: "暂停/继续", stop: "停止",
      pushNote: "从当前地区的剧情前沿持续推进；推图期间不会追踪神兽。",
      pensionTitle: "培育屋蛋闪预测", pensionNote: "亲本和物种仍是本地哈希推算（trainer.since:id + 蛋序号 k），只读存档、不改变任何结果；亲本顺序以培育屋当前排列为准，换人后立即重算。**异色结果由服务器掷骰子**（蛋里的 so 字段），开蛋之前谁也算不出来 —— 所以这里只给概率。",
      pensionEmpty: "培育屋里还没有能产蛋的宝可梦（百变怪 + 至少一只可产蛋成员才会开始出蛋）。",
      pensionNoDitto: "缺少百变怪：培育屋不会出蛋。",
      pensionMembers: "培育屋成员", pensionLayable: "可产蛋", pensionCannotLay: "不产蛋",
      pensionIncubator: "孵化栏", pensionEggGoal: "产蛋进度", pensionPerEgg: "每颗需", pensionShinyCharges: "闪光果层数",
      pensionCurrentEggs: "孵化栏内已产出的蛋", pensionNoCurrentEggs: "孵化栏空着",
      pensionSlots: "槽位", pensionHatchIn: "还需", pensionShinyYes: "闪光", pensionShinyNo: "普通", pensionShinyUnknown: "未定",
      pensionFuture: "接下来会产出的蛋", pensionFutureCount: "预测颗数",
      pensionIndex: "序号", pensionParent: "亲本（哈希已定）", pensionRate: "闪光率", pensionResult: "结果", pensionEta: "距产出",
      pensionServerDecided: "服务器决定",
      pensionCompareTitle: "亲代交换对比", pensionCompareNote: "把指定位置的成员换成闪光个体后，这批蛋的**期望**异色率变化。层数按当前闪光果计算，未考虑期间继续喂果。比的是概率，不是「会不会闪」—— 那一颗由服务器掷。",
      pensionSwapNone: "当前配置下这批蛋的期望异色率是 {from}，换哪个亲本都提不上去。",
      pensionSwapAdvice: "把第 {slot} 位（{name}）换成闪光个体，期望异色率从 {from} 提到 {to}。",
      pensionBerryAdvice: "再喂 {n} 颗靛莓果（闪光果），期望异色率到 {to}。",
      pensionAlreadyBest: "现有配置已是最优，换谁都一样。",
      pensionLegendLocked: "传说 / 幻兽不产蛋", pensionParentShiny: "✨ 闪光亲本", pensionMon: "宝可梦", pensionState: "状态",
      prioritizeDailyRaid: "每天优先完成团体战",
      prioritizeDailyRaidNote: "启动任一自动任务后，每天先完成可用的异色团体战；己方队伍用游戏原生“优化”，盟友由游戏自己补齐（好友借出的宝可梦，空位由训练家补上），不会改动第五队。",
      autoReloadTitle: "更新与回场",
      autoReloadUpdate: "游戏更新后自动刷新并继续",
      watchdog: "挂机守护（崩溃页 / 失联 / 游戏卡死时自动重载）",
      watchdogNote: "页面变成「喔唷，崩溃啦」、脚本失联超过一小时（标签页被冻结 / 休眠 / 挂起），或者游戏自己的心跳停了（冒险页开着、存档里的 lastTick 三分钟没动 —— 游戏冻结了，只有刷新能救）就自动重载一次。十分钟内最多三次，再不行就停手并通知你。不新开定时器，也不会碰存档 —— 只刷新网页。",
      autoResume: "刷新后自动接着跑原来的任务",
      multiTabGuard: "多页互斥（同一份存档开两个游戏页时，旧的那页自动让路）",
      autoReloadNote: "换包时刷新一次页面，标题页自动点「继续」（登录态还在，等于自动登录），再关掉「欢迎回来」窗口。游戏自己弹的「有新版本！」窗口也会替你点「重新加载」（游戏会先存档）。遇到战斗会等这场打完；一分钟内只刷一次，防止缓存把旧包发回来时来回刷。",
      autoTapFx: "自动跳过孵化等全屏过场",
      autoTapFxNote: "孵化、实验室链接、团体战抽签、礼物、徽章、晶洞这些铺满屏幕的过场，底部写着「点击继续」。原本会一直停在那里等你去点——现在会自动点掉。有游戏自带的「跳过」时先按「跳过」，一次快进完整段。",
      dailyRaid: "每日团体战", raidTeamMissing: "请先在团体战页面配置2只宝可梦", raidAlliesMissing: "请先在团体战页面选择2名盟友",
      dailyRaidOk: "今天打完了", dailyRaidActive: "进行中", dailyRaidTodo: "还没打", dailyRaidWait: "入口暂不可用，稍后重试",
      dailyHowto: "说明与运行记录",
      // 每周玩法：2026-12-09 用户给的三张活动卡（对战塔 / 世界首领 / 传说超级团体战）。
      // 先只登记界面 —— 自动进入、配队这些等真机测过再说。
      weeklyTitle: "每周玩法",
      weeklyTower: "对战塔", weeklyTowerCycle: "每周一换周",
      weeklyTowerNote: "游戏自己从 PC 里按强弱上、每物种只上一次、中途不回复。助手只负责点「开始 / 继续」，奖励（对战点数、异色蛋、边框）由游戏自己发。",
      weeklyBoss: "世界首领 · 阿尔宙斯", weeklyBossCycle: "每周六 07:00 换期",
      weeklyBossNote: "护盾期每天 3 次攻击、每次游戏自己换下一队；破盾后开放 24 小时、每期只能捕获一次。助手用游戏自己的自动编队点「攻击」，每天最多 3 次（等存档 wb.n 加一才算数）；破盾后**自动配好攻略阵容**（6 只：格斗系高伤主力 + 幽灵系免疫制裁光砾，满编 6 只怒气涨得最慢）再点「挑战阿尔宙斯」进捕获战（每球 1%）。没通过就重配再打，**当天连败 10 次就跳过**。",
      weeklyLegend: "传说超级团体战", weeklyLegendCycle: "每周二",
      weeklyLegendLocked: "🔒 卡洛斯联盟通关后开放",
      weeklyLegendOpen: "已开放 · 每周二刷新",
      weeklyLegendReady: "可以参战",
      weeklyBossManual: "今日可打（勾选右侧开关自动）",
      weeklyBossReady: "今日可打（自动）",
      weeklyBossLocked: "🔒 通关神奥联盟后开放",
      worldBossDone: "今日已打完",
      worldBossLockedToday: "今天去不了（活动页没入口）",
      worldBossSkipped: "今天连败 10 次，已跳过",
      worldBossCaught: "阿尔宙斯捕获成功！",
      worldBossTeamSet: "已自动配好攻略阵容（6 只：格斗主力 + 幽灵免疫）",
      worldBossTryFail: "第 {n}/10 次没通过，重新配队再打",
      weeklyPending: "待接入",
      autoWorldBoss: "世界首领 · 阿尔宙斯",
      autoWorldBossOn: "每周自动打世界首领（护盾期 3 次 / 破盾后自动配攻略阵容进捕获战）",
      autoWorldBossNote: "活动页首页的「世界首领」横幅 → 子页。护盾期点游戏自己的「攻击」（编队由游戏按当日未休息的最强个体自动填，每天 3 次，每次等存档 wb.n 加一才点下一次）；破盾后的 24 小时会先自动配好攻略阵容（6 只：格斗系高伤 + 幽灵系免疫全场 AOE，游戏自己的一键优化配出来的队打不过）再点「挑战阿尔宙斯 / Réessayer」进区域 493 的捕获战。没通过（战败或 1% 的球没中）记一次，当天连败 10 次就跳过（worldBossSkipDay），重新勾选开关可清掉计数再试。",
      worldBossTodo: "今天还没打世界首领，稍后会去",
      worldBossNoEntry: "活动页找不到世界首领入口",
      worldBossAttack: "已点世界首领攻击，正在等结算",
      worldBossJoined: "已进世界首领捕获战",
      autoMegaRaid: "传说超级团体战",
      autoMegaRaidOn: "每周自动配队并参战",
      autoMegaRaidNote: "活动页 →「传说超级团体战」抽屉，用游戏自带的「优化」配好队，再点游戏自己的出发键。进去以后和糖果工厂一样由游戏自己跑，助手不插手战斗。每周一趟，本周已经参战就不再开。",
      megaRaidLocked: "还没通关卡洛斯联盟",
      megaRaidNeedBase: "缺宝可梦：{name}（要先拥有它才能进）",
      megaRaidNoEntry: "本周进不去（缺对应宝可梦或未通关）",
      megaRaidRunning: "已在战斗中，跟随即可",
      megaRaidDone: "本周已参战",
      megaRaidWait: "本期条件没满足",
      megaRaidNoEnter: "点了出发但没进战斗，下轮再试",
      megaRaidJoined: "已配队并出发",
      megaRaidTodo: "本周还没参战，稍后会去",
      weeklyNote: "三项每周玩法（对战塔 / 世界首领 / 传说超级团体战）都已接入自动化：点每行右侧的勾选框开启，取消立即停。",
      // 超级进化（只读面板）
      megaTab: "超级进化",
      megaTitle: "超级进化 · 石头与可用个体",
      megaNote: "只读：助手不替你 mega、也不取回石头。挡 mega 的是这五条 —— 个体在培育屋 / 在探险队 / 在交换中 / 升过星（要先退星）/ 跨地区。异色石只能给异色个体，每队只能有一只 mega。",
      megaKalosDone: "卡洛斯联盟已通关：所有来源都在掉石头。",
      megaKalosLocked: "🔒 卡洛斯联盟还没通关：现在一颗石头都不会掉，先把卡洛斯打穿。",
      megaStateReady: "现在可 mega",
      megaStateBlocked: "被拦住了",
      megaStateNeedGem: "缺石头",
      megaStateNoMon: "有石头没个体",
      megaStateUsed: "已 mega",
      megaShiny: "异色",
      megaStock: "库存 {ready} 颗可用 / {used} 颗已用",
      megaCanUse: "可 mega：{name} Lv.{lv}（共 {n} 只）",
      megaHasMon: "有这只：{name} Lv.{lv}（共 {n} 只），缺石头",
      megaAlready: "已有 {n} 只 mega 形态",
      megaEmpty: "存档里还没有任何超级进化相关的石头或个体。",
      megaNoSave: "读不到存档。",
      megaNoStone: "游戏里没有对应的石头，拿不到",
      megaOpalTitle: "蛋白石库存",
      megaOpalNote: "地下第 5 档宝石，只给 supreme mega 升星用。合计 {n} 颗。",
      megaNoOpal: "一颗蛋白石都没有。",
      megaLegendTitle: "没有石头的 mega",
      megaLegendNote: "这几只是 mega 形态，但游戏里没有对应石头 —— 别去白找。",
      megaDropTitle: "超级石掉落预测（只读）",
      megaDropNote: "按游戏自己的固定随机序列往后推：野外看 mega.n、章节首领战看 mega.r、定点看 mega.q、至尊晶洞看 under.opened[4]。天气 / 地点 / 队伍条件不参与推算，以游戏内为准；只列计数来源里还没集齐的石头。",
      megaDropEmpty: "没有可推算的石头（计数来源的石头都集齐了，或只剩非计数来源）。",
      megaDropLeft: "还需约 {n} {unit}",
      megaDropShinyLeft: "异色还需约 {n} {unit}",
      megaDropNextNormal: "下一颗：普通",
      megaDropNextShiny: "下一颗：异色",
      megaDropOther: "同池先出 {name}（约 {n} {unit}）",
      megaDropFar: "6000 次内推不出",
      megaDropPendingWait: "地点上有一颗等着，去捡",
      megaDropPendingSpot: "已触发，等结算",
      megaDropCool: "冷却中，还差 {n} 场战斗",
      megaDropKindWild: "野外掉落",
      megaDropKindChapter: "章节首领战",
      megaDropKindSpot: "定点判定",
      megaDropKindGeode: "至尊晶洞",
      megaRaidTitle: "超级石首领战 · 轮换时段（只读）",
      megaRaidNote: "按游戏自己的小时轮换规则（mraid:+key、WEATHER.chance）推算：还要章节已解锁、天气对得上、队伍条件满足才会真刷，以游戏内为准。异色石已到手的场次已隐藏。",
      megaRaidNow: "现在开放",
      megaRaidUpcoming: "1 小时内开放",
      megaRaidUntil: "至 {time} · 剩 {left}",
      megaRaidStarts: "{time} 开始 · {left}后",
      megaRaidWeather: "需要 {when}",
      megaRaidToday: "今日全部时段（{n}）",
      megaRaidEmpty: "今天按轮换规则没有开放的场次。",
      megaRaidHidden: "已隐藏 {n} 个异色石已到手的场次。",
      // 升星宝石缺口（只读）
      rankTitle: "升星 · 宝石缺口",
      rankNote: "只读：助手不替你升星、不动宝石。升到第 N 星要 N 颗，升满 ★5 共 15 颗；同属性 3 换 1 往上一档，最多合到稀有（传说宝石合不出来）。低阶宝石只折「低阶目标用剩的」。",
      rankLevelNote: "升星要求：个体直接在盒子里 + 等级 100。升星后等级回 5 级。升过星就 mega 不了。",
      rankTarget: "目标星级",
      rankShowAll: "显示全部个体（默认只看闪光和神兽）",
      rankStockTitle: "宝石库存",
      rankStockNote: "存档里现有的全部宝石，按档位从高到低。",
      rankNoGems: "一颗宝石都没有。",
      rankEmpty: "没有符合条件的个体（默认只看闪光和神兽，可以勾上「显示全部」）。",
      rankNoSave: "读不到存档。",
      // 游戏城 + 宝可方块（只读）
      casinoTab: "游戏城",
      casinoSlotsTitle: "老虎机 · 赔率",
      casinoSlotsNote: "只读：助手不替你投币。底注 {bet}，3 条 reel 各 {size} 格、5 条线全打；三连同符号按赔率 × 倍率算，线头两个树莓果赔 {twoBerry}×、线头两个瓦斯弹赔 {twoKoki}×。",
      casinoLinesNote: "赔付线 {lines}。按 reel 表均匀分布估算，一局至少出一条三连的概率约 {total}%（量级参考，游戏实际停止逻辑未公开）。",
      casinoMultTitle: "倍率档位（6 档）",
      casinoMysteryTitle: "神秘道具 · 4 档权重",
      casinoMysteryNote: "老虎机和弹珠台共用这一份权重表，百分比是档内占比。",
      casinoPusherTitle: "推币机",
      casinoPusherNote: "一枚硬币 {coin} jetons；天空每 {every} 枚掉一个物品，槽位 {mega} 是 mega 石头。",
      casinoHousesTitle: "各城老虎机与兑换",
      casinoHousesNote: "括号里是兑换要花的 jetons。",
      tasteTitle: "宝可方块",
      tasteNote: "只读：助手不替你喂方块。每项最多 {max} 级、同时只能养 {raised} 项（超了会顶掉最低的那项），总加成上限 {cap}%。倍率直接乘进种族值。",
      tasteShopNote: "普通方块 {price} ₽、神秘糖果 {mystery} ₽，都要合众解锁。",
      tasteEmpty: "还没有喂过方块的宝可梦。",
      selectCollection: "选择收集任务", dexCollection: "普通图鉴收集", roamOnly: "神兽收集", combined: "普通 + 神兽协同",
      collectionNote: "三个入口互相独立：神兽收集只处理神兽。协同模式优先追踪已出现的徘徊神兽，再按手填顺序或固定地点收集。",
      ordinaryTargets: "普通野外目标", region: "地区", currentRegion: "当前地区", allRegions: "所有已解锁地区", customRegions: "自定义地区",
      autoPushCollection: "为全收集自动推图",
      autoPushCollectionNote: "当前没有可抓目标、但仍有目标被剧情锁定时，推进到下一次解锁后立即重新扫描；不会连续快速推图。",
      manualPlaceholder: "手动优先编号，如 214,201-H,493-A", apply: "应用",
      targetNote: "只会加入尚未捕获、且在所选范围内存在获取地点的目标；剧情未解锁时可由全收集推图逐步解锁，按填写顺序优先。",
      collectionQueue: "当前待抓队列", queueEmpty: "当前没有可立即捕获的自动目标", waitingCondition: "等待条件", moneyFarm: "刷钱等待天气",
      storyLocked: "剧情尚未解锁",
      dexProgress: "图鉴进度", dexCopyMissing: "复制缺失编号", dexComplete: "图鉴已满", dexOtherRegion: "其他来源",
      dexCopied: "缺失编号已复制", dexNothingLeft: "图鉴已满，没有缺失编号",
      roamers: "徘徊神兽", fixedLegendaryHeading: "固定地点与其他传说／幻兽", roamerNote: "收集遵循上方地区范围。实时徘徊目标优先，未出现时挑战满足条件的固定地点。",
      teamCopy: "阵容与队伍复制", lockTeam: "锁定第五队，不自动覆盖", team: "队伍", copy: "复制", regenerate: "重新生成当前目标阵容",
      guideTeam: "攻略阵容（按章节自动上阵）",
      guideHint: "开启后「重新生成阵容」直接按内置攻略上阵；推图卡关时先试攻略阵容，成员不齐就自动切到图鉴收集。攻略覆盖 Ch.0–96（卡洛斯只收录到第 96 章，97–101 章没有攻略）。",
      guideRoute: "攻略路线",
      guideRouteAuto: "自动（按地区 + 手里的御三家）",
      guideNoRow: "这一章不在攻略覆盖范围内",
      guideRouteLabel: "{region} · {kind} · 参考 Lv.{lv}",
      guideReady: "六只齐了，可以上阵",
      guideMissing: "缺 {list}",
      guideLineupHead: "六只：",
      guideStandSuffix: "（替补 {mon}，练到 {need} 进化）",
      guideEvoSuffix: "（替补 {mon}，已是进化型）",
      guideMissingSuffix: "（缺）",
      guideNoNeed: "需道具进化",
      guideStandInReady: "正主缺 {n} 只，先用同族的顶上",
      guideSupplementStatus: "推图补员：还缺 {list}",
      guideSupplementWaiting: "推图补员等条件：还缺 {list}",
      autoBuddyTitle: "自动伙伴练级", autoBuddy: "自动选择并轮换伙伴宝可梦",
      autoBuddyScope: "伙伴候选范围", autoBuddyScopeAll: "队伍内外全部", autoBuddyScopeTeam: "仅队伍内", autoBuddyScopeBox: "仅队伍外（电脑中）",
      autoBuddyNote: "从所选范围中选择综合能力最高、且未达到该地区徽章等级上限的宝可梦；达到上限或100级后自动选择下一只。战斗和事件进行中不会切换。",
      buddyNone: "当前没有伙伴", buddyComplete: "所选范围内的宝可梦均已达到等级上限",
      trainingTitle: "培养候选池", trainingEnable: "启用候选池，自动配队优先使用已勾选的个体",
      trainingPower: "最低综合能力值", trainingPowerHelp: "综合能力值 = 当前形态六项种族值总和 × 异色加成 × 地下强化加成。它只用于筛选培养对象，不代表胜率；填 0 表示不设门槛。",
      trainingEligible: "只显示当前地区可出战成员", trainingSearch: "搜索名称或图鉴编号",
      trainingSelectVisible: "全选当前结果", trainingSelectTeam: "选入当前队伍", trainingClear: "清空选择", trainingRefresh: "刷新列表",
      trainingSave: "保存候选池", trainingReset: "撤销未保存", trainingNoSave: "进入游戏并创建存档后即可配置培养候选池。",
      trainingDisabled: "候选池未启用，自动配队仍使用全部当前可出战成员。",
      duplicateKeepTitle: "重复宝可梦保留", enableDuplicateKeeps: "全部开启", disableDuplicateKeeps: "全部关闭", cancelDuplicateKeeps: "取消批量操作",
      duplicateKeepRegions: "处理地区",
      duplicateKeepNote: "逐编号检查当前可访问、可重复获取的非传说宝可梦；已符合目标状态的编号会跳过。游戏实际按进化家族共享开关，异色与普通个体也共用设置。重复宝可梦会少一次约3级的家族经验。",
      duplicateKeepIdle: "尚未执行", duplicateKeepConfirmOn: "逐编号检查并为选中地区的宝可梦开启“保留重复”？", duplicateKeepConfirmOff: "逐编号检查并关闭选中地区宝可梦的“保留重复”？",
      berryTitle: "战斗增益果子（全部默认关闭）", reserve: "最低保留数量", berryNote: "右侧数字为最低保留量；普通与金色捕获果同时开启时优先金色。",
      stock: "库存", pensionBerryTitle: "培育屋专用果子", pensionBerryButton: "前往培育屋使用", pensionBerryNote: "这些果子只显示效果和库存，需要在培育屋满足条件时手动使用；助手不会自动消耗。",
      notifications: "通知", sound: "页面提示音", desktop: "桌面通知", diagnostic: "诊断", noError: "无异常", copyDiagnostic: "复制诊断", logs: "日志",
      logArchive: "日志存档", persistLogs: "把日志存进浏览器（刷新不丢）", persistLogsNote: "只在有新日志时写，每 8 秒最多一次、关页面再补写一次。默认 500 条约 74 KB、一次写盘约 9 毫秒，对推图没有影响；选 1000 条一次约 16 毫秒。关掉后日志只留在当前页面，刷新就没了。", logLimitLabel: "最多保留条数", logCopy: "复制全部", logDownload: "下载 .log", logClear: "清空",
      author: "作者",
      selfCheck: "自检", selfCheckResult: "自检结果", updateAvailable: "有新版本，点这里去更新", checkUpdate: "查更新", exportSave: "存档", exportSaveNote: "只读导出游戏存档（JSON 下载），助手不会写回游戏。", selfCheckNote: "只读，不碰页面也不改设置。把页面、进度、任务、队伍、每日任务、地下和当日记账一次摊开，卡住时贴给别人就能定位。", selfCheckRun: "跑一次自检", selfCheckCopy: "复制结果", selfCheckEmpty: "还没跑过。",
      updateBanner: "已发布新版本 {v}（当前 v{c}）", updateNow: "更新", updateLater: "以后再说",
      updateAutoOpen: "发现新版本就自动打开安装页",
      updateAutoOpenNote: "刷新页面时自动查一次；打开的是安装页，由 Tampermonkey 装。不装也不影响——旧版本照常能用到你愿意更新为止。",
      autoCheckingUpdate: "刷新即检查更新…",
      updateAutoCheck: "自动检查更新",
      updateAutoCheckNote: "刷新页面时查一次；页面一直开着时每 30 分钟再查一次（只在标签页可见时）。发现新版本会写日志并弹一次桌面通知（每个版本只提醒一次）。关掉后仍可用上面的「查更新」手动查。",
      updateNoneYet: "还没查过更新。",
      updateCheckedStatus: "上次检查 {time}：{result}",
      updateFailStatus: "上次检查 {time}：失败（{why}）",
      updateLatestStatus: "已是最新 v{v}",
      updateFoundStatus: "发现新版本 {v}",
      updateProblemClosed: "更新源上还没有这一版（404 / 未推送）",
      updateProblemBusy: "更新源忙或暂时挂了（429 / 5xx）",
      updateProblemOffline: "连不上更新源（网络或超时）",
      updateProblemOther: "未知错误",
      updateHistoryNote: "最近几个版本（来自远端 version.json）：",
      updateHistoryEmpty: "还没有更新记录：拿不到远端版本清单时只显示版本号。",
      updateNewerTag: "可更新",
      statusTitle: "当前任务状态", task: "任务", target: "目标", place: "位置", attempts: "尝试", buffs: "增益", fifthTeam: "第五队", idle: "空闲", notGenerated: "未生成",
      notAppeared: "未出现", caught: "已捕获", appearing: "出现中", minutes: "分", moveUp: "上移", moveDown: "下移",
      targetPrompt: "输入编号或名称后，这里会显示对应的宝可梦。", unknownPokemon: "无对应宝可梦", available: "可加入",
      specialLocation: "特殊地点", specialRegionLocked: "地区尚未解锁", specialOutsideScope: "不在所选地区范围", specialConditionLocked: "特殊条件尚未满足",
      managedRoamer: "徘徊神兽，由下方优先级管理", caughtSkip: "已捕获，不会加入", noWildPlace: "当前范围没有可用野外地点", legendaryWild: "神兽/幻兽 · 可作为野外目标",
      kanto: "关都", johto: "城都", hoenn: "丰缘", sinnoh: "神奥", unova: "合众", kalos: "卡洛斯",
      waitingRoamers: "等待神兽出现或固定地点解锁", paused: "暂停", working: "操作中", cumulative: "累计", suggestion: "建议", game: "游戏", data: "数据",
      groupAdventure: "冒险", groupGrow: "养成", groupPlay: "玩法", groupSystem: "系统",
      chapterCatchTitle: "本章能抓什么", chapterCatchHeading: "{region} · {name} · 上限 Lv.{cap}",
      chapterCatchWild: "{w} 个野生点", chapterCatchEmpty: "这章没有野生路线",
      chapterCatchNote: "按当前时段 / 天气 / 季节把栖息地权重折算成每场遇敌的概率；橙色是还没抓到的。",
      sourceTitle: "获取途径", sourcePlaceholder: "输入编号或名称，看它在哪抓（例：25 / 皮卡丘）", sourceClear: "清空",
      sourceHint: "搜索后点候选，查看野外地点、固定地点与特殊条件。", sourceNoMatch: "没有对应的宝可梦", sourcePick: "匹配",
      sourceCaught: "已捕获", sourceMissing: "未捕获",
      sourceWild: "野外（按当前时段 / 天气 / 季节，越靠前越好遇）", sourceFixed: "固定地点", sourceSpecial: "特殊地点 / 神兽区",
      sourceRoaming: "游走神兽：在对应地区地图上随机出现，解锁后在「收集 → 徘徊神兽」里追踪",
      sourceElsewhere: "现在遇不到：图鉴里有出没记录，换个时段 / 天气 / 季节再查。",
      sourceNone: "已解锁章节里没有野生或固定途径（可能靠进化、赠礼、蛋或交换）。",
      sourceMore: "还有 {n} 处", sourceRate: "约 {n} 场一遇 · 一轮（{w} 个野生点）约 {r} 轮",
      sourceWeatherOnly: "仅此天气", sourceMet: "条件已满足", sourceUnmet: "条件未满足：{why}",
      sourceNote: "只读：按已解锁章节和你现在的游戏时钟估算（概率 = 该种权重 ÷ 该路线当次全部权重之和），不点游戏任何东西。",
      familyTitle: "家族图鉴 · 特殊形态", familyPlaceholder: "输入名字、编号、属性或形态（例：25 / 喷火龙 / 火）", familyClear: "清空",
      familyHint: "搜索后点候选，或从下方缺的家族里点一只，看整个进化家族、每只的形态与图鉴状态。",
      familyNoMatch: "没有对应的宝可梦", familyPick: "匹配",
      familyStatBase: "基础 {c}/{t}", familyStatForms: "特殊形态 {c}/{t}", familyStatShiny: "异色 {n}",
      familyOverviewBase: "基础物种：已捕获 {c}/{t}", familyOverviewForms: "特殊形态：已捕获 {c}/{t}",
      familyMissing: "还没抓到的家族（先列前 {n} 个）", familyAllCaught: "基础图鉴已经全部抓到。",
      familyOwned: "拥有 {n}", familyShiny: "异色", familyEvolvesTo: "进化为",
      familyKindMega: "超级进化", familyKindSingle: "独占形态", familyKindForm: "特殊形态",
      familyBaseNote: "普通形态：特殊形态在图鉴里单独记录，抓到普通形态不会自动点亮它们；点上面的形态看说明。",
      familyNote: "只读：按本地存档的图鉴记录统计；特殊形态编号沿用基础物种的全国编号，不进化、不点游戏控件。",
      taskQueueTitle: "任务队列", taskQueueAdd: "添加", taskQueueEmpty: "队列是空的：选一个任务和预算分钟（0 = 不限时）加进来。",
      taskQueueNote: "按顺序跑下面的任务：一项自己收工或预算到点就接下一项；点「停止」只暂停当前这一项，再点「启动队列」从这一项接着跑。点任务卡上的「停止」等于暂停队列，按「启动队列」继续。",
      taskQueueStart: "启动队列", taskQueuePause: "暂停队列", taskQueueResume: "继续队列", taskQueueSkip: "跳过当前", taskQueueClear: "清空队列",
      taskQueueRunAt: "正在跑 {i}/{n}", taskQueuePausedAt: "已暂停在 {i}/{n}", taskQueueIdle: "未启动", taskQueueDone: "全部跑完", taskQueueBudgetUnit: "分钟",
      taskQueueItem: "{type} · 预算 {m} 分钟", taskQueueItemFree: "{type} · 不限时", taskQueueSkipOne: "跳过", taskQueueRemove: "移除",
      huntTitle: "追捕队列", huntAdd: "加入追捕", huntRemove: "移出追捕", huntStart: "开始追捕", huntClear: "清空",
      huntEmpty: "追捕队列是空的：在「获取途径」里点「加入追捕」，或者按图鉴收集的顺序自动抓。",
      huntNote: "按顺序把队列里的宝可梦排到最前面（优先于手动目标）：收集时会一直走到能抓它的路线反复打，抓到一只就轮到下一只；队列全抓到自动收工。",
      huntCaught: "已抓到", huntWaiting: "暂时遇不到", huntReady: "可追捕", huntQueued: "队列 {i}", huntEmptyStart: "追捕队列是空的，先加一只",
      huntStarted: "追捕队列已启动（{n} 只待抓）", huntAdded: "已加入追捕队列：{name}", huntRemoved: "已从追捕队列移出：{name}", huntDoneAll: "追捕队列已清空",
      itemFarmTitle: "指定道具刷取", itemFarmNone: "不指定（只看缺的前置道具）", itemFarmNote: "选一个道具设为优先刷取：在「神兽收集 / 协同收集」运行时，助手会按最短路程去刷它的掉落节点，拿到即停。下表按路程估的每小时轮次排序（每场按约 15 秒估）。",
      itemFarmRate: "{step} 步 · 约 {sec} 秒/轮 · 约 {hour} 轮/小时", itemFarmLocked: "章节未解锁", itemFarmBadge: "缺徽章：{badge}", itemFarmOwns: "缺前置神兽",
      itemFarmHeld: "已持有", itemFarmElite: "精英战 · {zone}", itemFarmMet: "条件已满足", itemFarmUnmet: "条件未满足：{why}", itemFarmChosen: "已设为优先刷取（神兽收集 / 协同收集 时生效）",
      itemFarmAutoPicked: "已经设为优先刷取：{name}（在神兽收集 / 协同收集里自动刷，拿到即停）",
      roamersTitle: "游走传说", roamersNote: "8 只游走传说按上面的优先级追踪：显示当前地图位置、剩余时间与需要的天气；「开始追踪」走神兽收集模式（包里带着大师球时不启动，避免自动把大师球扔出去；手动切章会立刻停）。",
      roamAuto: "开始追踪（神兽收集）", roamMasterBall: "包里还有大师球（{n} 颗）：先把大师球用完或存起来，再启动游走传说自动追踪",
      roamStopChapter: "检测到手动切换章节，游走传说追踪已停", roamWeatherNeed: "刷 {weather} 天气", roamAt: "{chapter}{zone} · 还剩 {min} 分",
      roamStatusLocked: "先通关 {region} 联盟", roamStatusOut: "不在所选地区范围", roamStatusWaiting: "等待出现",
      farmTitle: "刷图收益排行（练级 / 刷钱）", farmHeadPlace: "地点", farmHeadLevel: "等级", farmHeadWild: "野生点", farmHeadScore: "收益指数/分", farmHeadGate: "换图门槛",
      farmScoreLine: "Lv.{level} · {wild} 点 · 约 {sec} 秒/轮", farmGateNext: "下一张：{name}", farmGateLast: "本地区最后一张",
      farmNow: "当前图：{name}（第 {rank} 名）", farmBest: "收益最高：{name}（第 {rank} 名 · 指数 {score}）", farmStay: "已在收益最高的图", farmSwitch: "换到 {name} 收益指数 {from} → {to}",
      farmNote: "指数 = 该图野生点最高路线的 等级 × 野生点数 ÷ 预估一轮分钟（每场按 20 秒、每步路程 4 秒估）。只读，只统计已解锁章节；换图门槛写的是本地区下一张图（打完当前前沿解锁）。",
      shinyTitle: "路闪预测（当前地图）", shinyPerBattle: "平均 {n} 场出一只异色", shinyRates: "当前每场 {now} · 星桃果 {berry}",
      shinyDexDone: "地区异色图鉴已完成（×2）", shinyDexTodo: "地区异色图鉴未完成（基础 1/2048）", shinyBuff: "星桃果 buff 生效中（×2）",
      shinyPure: "纯野战：约 {battles} 场 · 约 {minutes}", shinyMap: "整章一轮（含 {extra} 个非野生节点）：约 {minutes}",
      shinyStarf: "星桃果：约 {battles} 场 · 纯野战约 {minutes} · 整章约 {map}", shinyRound: "一轮 {w} 个野生点",
      shinyNote: "按 1/2048 × 地区异色图鉴（完成 ×2）× 星桃果（异色 buff ×2）算每场异色概率；场次与分钟是期望值，每场按 20 秒估算。只读。",
      pensionColsTitle: "孵蛋三列", pensionColReady: "已生成蛋（倒计时）", pensionColReadyNow: "可孵化", pensionColNext: "下一枚自然蛋", pensionColBerry: "喂靛莓果才闪的蛋",
      pensionColBerryCount: "接下来 {n} 颗吃靛莓果加成（异色率 ×2）", pensionColBerryRate: "加成后每颗 {rate}%", pensionColBerryNone: "靛莓果加成已用完（还能喂到 {n} 颗）",
      pensionNextGrid: "接下来 {n} 颗蛋（橙色 = 吃靛莓果加成）",
      ugPlanTitle: "地下全天计划", ugPlanLeft: "今日剩余次数", ugPlanRunning: "正在跑", ugPlanGeodes: "待敲晶洞",
      ugPlanNoDispatch: "今天没次数再派（或栏位已满）：等跑完再收。", ugPlanTrip: "第 {i} 趟 → 槽位 {bay} · {theme} · {from} → {to} · 约 {min}",
      ugPlanGeodeExpect: "接下来 {n} 趟预计开出晶洞：", ugPlanNote: "只读计划：按当前最佳层数、今日剩余次数和栏位算；每趟的时间是整趟所有层跑完的耗时，不代打。",
      worthTitle: "最值得练的", worthTeam: "第五队战力 {team} · 最弱 {name} Lv.{lv}（{power}）",
      worthEmpty: "第五队为空或没有可练的候选。", worthJoin: "已在队里", worthReplace: "换下 {name}",
      worthRow: "{name} Lv.{lv} → {cap} · {who} · 战力 {from} → {to}（+{gain}）",
      worthSpeed: "全队 +{team}%，平均清场约快 {fast}%", worthLevels: "还需 {n} 级",
      worthNote: "只读测算：战力 = 血量×0.5 + 攻 + 防 + 特攻 + 特防 + 速度（含异色 / 升星倍率），把候选练到当前等级上限后换掉队里战力最低的一只；清场提速按全队战力反比线性估算。不代练、不换队。",
      growthTitle: "培养方向", growthEmpty: "没有可评估的队伍成员。",
      growthHead: "{name} Lv.{lv}/{cap} · 现在 {now}",
      growthLevel: "只升级到上限：{power}（+{gain}）",
      growthStep: "一步进化 {name} Lv.{lv}：{power}（{gain}）· {cond}",
      growthMax: "进化后练满 {name} Lv.{cap}：{power}（+{gain}，比只升级多 {more}）",
      growthCondOk: "条件已满足", growthCondItem: "缺 {item}（现有 {have}）", growthCondLevel: "要先练到 Lv.{lv}",
      growthNoEvo: "没有进化形态", growthSame: "≈ 只升级，不单独列",
      growthNote: "只读测算：每项是独立假设，收益不能相加。一步进化按该形态在当前等级（不足进化等级取进化等级）算，进化后练满按等级上限算；比只升级多出的部分 ≤1% 记作 ≈（与不培养相近）。交换等特殊条件以游戏内为准。",
      segmentTitle: "分段模板（按回复点切分）", segmentNone: "这一章没有可用的战斗序列。",
      segmentHead: "第 {ch} 章 {name} · {n} 段 · 共 {battles} 场",
      segmentRow: "第 {i} 段 · {battles} 场（野 {wild} / 训 {trainers} / 首领 {bosses}）{heal}",
      segmentHeal: " · 之后回复：{name}", segmentLast: " · 末尾（无回复点）",
      segmentSaved: "模板：{battles} 场 ✓", segmentSavedDiff: "模板 {battles} 场 ≠ 现在", segmentUnsaved: "未保存模板",
      segmentTeamOk: "模板队伍与当前一致", segmentTeamDiff: "模板队伍与当前不同",
      segmentOk: "模板与当前章节一致", segmentStale: "章节已变，模板对不上（重新保存）", segmentNoSaved: "这一章还没保存分段模板",
      segmentSave: "保存并核对", segmentCheck: "重新核对", segmentClear: "清除模板",
      segmentNote: "按游戏战斗序列里的回复点把本章切成若干段（每段列出战斗场次与类型）；模板存在助手设置里，只记录段落结构和当时的第五队，不改存档、不自动换队。",
      miniReset: "重置迷你条位置", miniResetNote: "把顶部迷你条放回顶栏原位；直接拖动迷你条可贴左 / 右边缘（留 6px），松手后记住位置；拖动不会误触展开。",
    },
    en: {
      assistant: "PokéCatch Assistant", auto: "Follow game", expand: "Open assistant", collapse: "Close", progress: "Progress",
      pushTab: "Story", collectTab: "Collect", trainingTab: "Training", teamTab: "Team", berriesTab: "Berries", pensionTab: "Day Care", ugTab: "Underground", raidTab: "Events", diagnosticsTab: "Diagnostics",
      autoCandy: "Candy Factory", autoCandyOn: "Pick a team and start the run every day",
      autoCandyNote: "The game hides its Optimise button here, so the assistant uses the game's own type-effectiveness marks (the ▲ on PC tiles) to pick 6, then taps the game's own Start button. One run a day.",
      autoCandyScreen: "Open Raids → Candy Factory to use this",
      autoBloc: "Pokéblock boss", autoBlocOn: "Pick a team and attack every day",
      autoBlocNote: "With a boss up it uses the game's own Optimise, then taps the game's own Attack. Does nothing when no boss is up.",
      autoSkipCandy: "Already ran today", autoSkipBloc: "Already attacked, or no boss today",
      blocLocked: "locked (clear the Unova league first)",
      candyLocked: "locked (clear the Hoenn league first)",
      autoTower: "Battle Tower", autoTowerOn: "Start one run every week",
      autoTowerNote: "The tower needs no team picking: the game itself sends your PC from strongest to weakest, one per species, with no healing, and benches anything more than 10 levels under the floor. The assistant only taps the game's own Start / Resume and never taps Abandon. One run a week — it stops once the week already has a result, because climbing again from floor 1 pays nothing.",
      autoSkipTower: "already ran this week",
      towerLocked: "locked (clear the Hoenn league first)",
      towerWaitingRaid: "waits for today's raid to finish",
      towerRunning: "the run is going on the adventure page, waiting for it to end",
      towerBusy: "button temporarily disabled (cloud hold, or no usable Pokémon in the PC)",
      towerGaveUpWeek: "unrecognised, skipped this week",
      towerSkippedWeek: "skipped this week",
      towerShopTab: "on the shop tab, switching back to the tower",
      weeklyTowerLocked: "🔒 Opens after beating the Hoenn League",
      weeklyTowerReady: "ready to run this week",
      weeklyTowerRunning: "in progress · floor {n}",
      weeklyTowerBest: "best this week: floor {n}",
      weeklyTowerSkipped: "skipped this week",
      candyTeamHint: "Picked with the game's own effectiveness marks",
      dailyTitle: "Today", dailyDone: "done", dailyTodo: "to do",
      dailyPension: "Day Care", dailyCandy: "Candy Factory", dailyBloc: "Pokéblock boss", dailyUg: "Underground",
      dailyPensionOk: "nothing to hatch", dailyCandyOk: "today's run is done", dailyBlocOk: "today's attack is done",
      dailyUgOk: "no runs left, no bays busy", dailyUgLeft: "{n} runs left", dailyPensionLeft: "{n} eggs ready",
      dailyOff: "off", dailyUgLocked: "locked", dailyCandyTodo: "not run yet", dailyBlocTodo: "not fought yet",
      dailyCandyRunning: "in progress, will keep resuming", dailyCandySkipped: "unrecognised, skipped today",
      dailyCandyOneLeft: "first run done, one more left (Kalos)",
      dailyCandyWaitingBusy: "runs once push/collect stops",
      dailyCandyWaitingRaid: "waits for today's raid to finish",
      dailyRaidWaitingCandy: "waits for the candy run to finish",
      dailyHoldQueued: "dailies first, this one is next",
      dailyHoldWaiting: "finishing today's dailies before the main task",
      autoUnderground: "Auto expeditions", autoUndergroundOn: "Send and collect every day",
      ugAutoFloor: "Start floor", ugAutoFloorMax: "Deepest unlocked", ugAutoGeodes: "Crack every geode too",
      ugAutoBuySlot: "Buy one extra bay when shards allow",
      autoUndergroundNote: "Picks the trio with the game's own Optimise, collects finished runs and sends the next one. A wiped run is refunded by the game. Only acts while you are out of battle, at most once per 15 s.",
      autoPension: "Day Care auto", autoPensionOn: "Feed berries / speed up eggs",
      penAutoHatch: "Hatch ready eggs", penAutoShiny: "Feed a Belue Berry when it flips the result",
      penAutoBerry: "Feed normal berries", penBerryReserve: "Keep in stock",
      penHatchNote: "Hatching is independent: a ready egg hatches without the Day Care master switch.",
      penBlockedOffline: "Hatching needs server confirmation; unreachable now, it will resume by itself",
      penBlockedAuth: "Hatching needs a signed-in account",
      penBlockedSoon: "The server asked us to wait a few minutes before hatching this egg",
      autoPensionNote: "A Belue Berry is only fed when it turns a normal egg shiny, so each one is spent where it changes the outcome.",
      autoSkipBusy: "Story / collect task is running, staying out of the way",
      autoSkipBattle: "Battle in progress, waiting for it to end",
      autoWaitUi: "Waiting for the game UI to finish loading (then an 8 s settle)",
      autoSkipPension: "No egg ready and no berry worth feeding",
      pensionWaiting: "next egg ready in {n} min",
      autoSkipUnderground: "No runs left today, or every bay is busy",
      ugGaveUpToday: "Gave up for today after 3 unrecognised pages; untick and retick \"auto Underground\" to try again",
      ugWaitNext: "next check in {n}s",
      ugTitle: "Underground intel", ugLocked: "The Underground opens with the Forest badge. Continue the story first.",
      ugToday: "Runs left", ugSlots: "Slots used", ugBest: "Deepest floor", ugGeodes: "Geodes to crack", ugGeodeOpened: "Cracked today",
      ugRunning: "Active runs", ugNoRunning: "No expedition is running.", ugDone: "Finished, waiting to claim", ugLeft: "left", ugFloor: "Floor",
      ugFrom: "Start", ugTo: "Target", ugForecast: "Loot estimate", ugMoney: "Money", ugItemShards: "Shards",
      ugTime: "Est. time", ugGuards: "Guard floors", ugLevel: "Enemy power", ugLoot: "Drop", ugExpect: "Expected",
      ugForecastNote: "Expected values from the floor {n} loot weights, assuming the trio survives the whole run. Actual drops are random.",
      ugTeam: "Team suggestion by theme", ugTheme: "Theme", ugPicks: "Suggested", ugAtk: "Lead damage",
      ugTeamNote: "The bracket is the multiplier the theme's types deal to that Pokemon; lower is tankier. Ranking blends bulk and damage; only level 70+ are listed.",
      ugMilestones: "Floor milestones",
      ugNote: "Reads the save to compute; never settles runs or writes to the save.",
      startPush: "Start story", pauseResume: "Pause / Resume", stop: "Stop",
      pushNote: "Continue from the current region's story frontier; roaming legendaries are not tracked in Story mode.",
      pensionTitle: "Day Care egg Shiny forecast", pensionNote: "Species and parents are still derived from the game's own hash (trainer.since:id plus the egg index k); the save is only read and parent order follows the Day Care as it is right now. The Shiny outcome itself is rolled by the server (the egg's `so` field), so nothing can know it before hatching — only the odds are shown here.",
      pensionEmpty: "No breeding-capable Pokemon in the Day Care yet (Ditto plus at least one eligible partner is required).",
      pensionNoDitto: "Ditto missing: the Day Care will not lay eggs.",
      pensionMembers: "Day Care residents", pensionLayable: "Can lay", pensionCannotLay: "Cannot lay",
      pensionIncubator: "Incubator", pensionEggGoal: "Egg progress", pensionPerEgg: "Per egg", pensionShinyCharges: "Belue charges",
      pensionCurrentEggs: "Eggs already in the incubator", pensionNoCurrentEggs: "Incubator is empty",
      pensionSlots: "Slot", pensionHatchIn: "Hatch in", pensionShinyYes: "Shiny", pensionShinyNo: "Normal", pensionShinyUnknown: "Undetermined",
      pensionFuture: "Upcoming eggs", pensionFutureCount: "Forecast size",
      pensionIndex: "Index", pensionParent: "Parent (hash-decided)", pensionRate: "Shiny odds", pensionResult: "Result", pensionEta: "Lays in",
      pensionServerDecided: "server-rolled",
      pensionCompareTitle: "Parent swap comparison", pensionCompareNote: "How the expected Shiny odds of this window change if the resident in that slot were a Shiny individual. Charges use the current Belue count; extra berries are not assumed. This compares odds, not outcomes — the server rolls each egg.",
      pensionSwapNone: "Expected Shiny odds for this window are {from}; no parent swap raises them.",
      pensionSwapAdvice: "Swapping slot {slot} ({name}) for a Shiny individual raises expected Shiny odds from {from} to {to}.",
      pensionBerryAdvice: "Feeding {n} more Belue Berry brings expected Shiny odds to {to}.",
      pensionAlreadyBest: "The current setup is already optimal; swapping changes nothing.",
      pensionLegendLocked: "Legendary / mythical cannot lay", pensionParentShiny: "✨ Shiny parent", pensionMon: "Pokémon", pensionState: "State",
      prioritizeDailyRaid: "Prioritize the daily raid",
      prioritizeDailyRaidNote: "Before any automatic task, complete the daily Shiny raid first: optimize your own side with the game's own control, while the game fills the allies itself (friend-lent Pokemon, trainers for empty spots). Team 5 is never changed.",
      autoReloadTitle: "Updates & relaunch",
      autoReloadUpdate: "Reload and resume when the game ships a new build",
      watchdog: "Idle watchdog (reload on a crash page, an hour of silence, or a frozen game)",
      watchdogNote: "Reloads once when the page turns into \"Aw, snap\", when the script has been silent for over an hour (tab frozen, suspended or throttled to death), or when the game's own heartbeat freezes (the adventure screen is open and the save's lastTick has not moved for three minutes — only a reload brings the game back). At most three reloads per ten minutes, then it stops and notifies you. No extra timers, and it never touches the save — it only reloads the page.",
      autoResume: "Resume the previous task after a reload",
      multiTabGuard: "Tab guard (when two game tabs share one save, let the older one step aside)",
      autoReloadNote: "Reloads once when the build changes, clicks Continue on the title screen (the session is still there, so this is effectively an auto sign-in) and closes the Welcome back window. The game's own “Update available” window gets clicked too (the game saves first). It waits for the current battle to end, and reloads at most once a minute so a cached old bundle cannot cause a loop.",
      autoTapFx: "Auto-skip hatching and other full-screen cutscenes",
      autoTapFxNote: "Hatching, lab links, the daily raid draw, gifts, badges and geodes all end on a full-screen layer that says \"Tap to continue\" and waits for you. They are now clicked automatically. When the game offers its own Skip button, that is used first so the whole sequence fast-forwards in one go.",
      dailyRaid: "Daily raid", raidTeamMissing: "Configure two Pokemon on the Raids page first", raidAlliesMissing: "Choose two allies on the Raids page first",
      dailyRaidOk: "cleared today", dailyRaidActive: "in progress", dailyRaidTodo: "not done yet", dailyRaidWait: "entry unavailable, retrying",
      dailyHowto: "Notes & last run",
      weeklyTitle: "Weekly activities",
      weeklyTower: "Battle Tower", weeklyTowerCycle: "new week every Monday",
      weeklyTowerNote: "The game sends your PC from strongest to weakest, one per species, with no healing. The assistant only taps Start / Resume; the game hands out the rewards (BP, shiny eggs, frames) itself.",
      weeklyBoss: "World boss · Arceus", weeklyBossCycle: "new edition every Saturday 07:00",
      weeklyBossNote: "3 attacks a day during the shield (the game swaps in the next team itself); once the shield falls it stays open 24 h and one capture is allowed per edition. The assistant taps the game's own Attack (the team is auto-filled from your strongest rested Pokémon, 3 a day, waiting for wb.n to tick up each time); after the shield breaks it first builds the guide team (6 mons: hard-hitting Fighting types + Ghost types immune to the field-wide Judgment) and then taps Fight Arceus to enter the capture battle (1% per Ball). Failed attempts are retried with a fresh team and the assistant skips the rest of the day after 10 failures.",
      weeklyLegend: "Legendary super raid", weeklyLegendCycle: "every Tuesday",
      weeklyLegendLocked: "🔒 Opens after beating the Kalos League",
      weeklyLegendOpen: "Open · resets every Tuesday",
      weeklyLegendReady: "ready to join",
      weeklyBossManual: "available today (tick the switch on the right)",
      weeklyBossReady: "available today (auto)",
      weeklyBossLocked: "🔒 Opens after beating the Sinnoh League",
      worldBossDone: "done for today",
      worldBossLockedToday: "cannot go today (no entry on the events page)",
      worldBossSkipped: "skipped today after 10 failed attempts",
      worldBossCaught: "Arceus captured!",
      worldBossTeamSet: "guide team set automatically (6 mons: Fighting attackers + Ghost immunity)",
      worldBossTryFail: "attempt {n}/10 failed, rebuilding the team and trying again",
      weeklyPending: "not wired up",
      autoWorldBoss: "World boss · Arceus",
      autoWorldBossOn: "Fight the world boss every day (3 shield attacks / auto guide team for the capture battle)",
      autoWorldBossNote: "Events home → the world boss banner → its sub-page. During the shield it taps the game's own Attack (the team is auto-filled with your strongest rested Pokémon, 3 a day, and the next tap only happens once wb.n ticks up); in the 24 h after the shield falls it first sets the guide team (6 mons: high-damage Fighting types + Ghost types immune to the field-wide AOE — the game's own Optimise button loses) and then taps Fight Arceus / Réessayer to enter the capture battle in zone 493. Each failed attempt (defeat, or the 1% Ball missing) counts once; after 10 failures in a day it skips the rest of the day (worldBossSkipDay). Re-ticking the switch clears the counter and tries again.",
      worldBossTodo: "world boss not done yet today",
      worldBossNoEntry: "no world boss entry on the events page",
      worldBossAttack: "tapped attack, waiting for the server to settle",
      worldBossJoined: "entered the world boss capture battle",
      autoMegaRaid: "Legendary super raid",
      autoMegaRaidOn: "Join it every week with an optimised team",
      autoMegaRaidNote: "Raids → the legendary super raid drawer; it presses the game's own Optimise, then the game's own join button. Once inside the game runs the fight itself, like the Candy Factory — the assistant never plays the battle. One run a week; it stops once this week already has one.",
      megaRaidLocked: "Kalos League not cleared yet",
      megaRaidNeedBase: "missing Pokémon: {name} (you must own it to join)",
      megaRaidNoEntry: "cannot join this week (missing Pokémon or league not cleared)",
      megaRaidRunning: "already fighting — follow it",
      megaRaidDone: "joined this week",
      megaRaidWait: "this edition's requirements are not met",
      megaRaidNoEnter: "tapped join but no battle started, retrying later",
      megaRaidJoined: "team set, joined",
      megaRaidTodo: "not joined this week yet",
      weeklyNote: "All three weekly activities (Battle Tower / world boss / legendary super raid) are automated: tick the box on the right of each row to turn it on, untick to stop at once.",
      // Mega Evolution (read-only panel)
      megaTab: "Mega",
      megaTitle: "Mega Evolution · gems and usable Pokémon",
      megaNote: "Read-only: the assistant never mega-evolves or takes a gem back for you. Five things block a mega — the Pokémon sitting in the daycare, on an expedition, in a trade, being ranked up (undo the rank first), or being region-locked. A shiny gem only works on a shiny Pokémon, and each team holds at most one mega.",
      megaKalosDone: "Kalos League cleared: every source is dropping gems.",
      megaKalosLocked: "🔒 Kalos League not cleared yet: no gem drops at all until you beat Kalos.",
      megaStateReady: "can mega now",
      megaStateBlocked: "blocked",
      megaStateNeedGem: "no gem",
      megaStateNoMon: "gem, no Pokémon",
      megaStateUsed: "already mega",
      megaShiny: "shiny",
      megaStock: "{ready} ready / {used} used",
      megaCanUse: "can mega: {name} Lv.{lv} ({n} in total)",
      megaHasMon: "you have {name} Lv.{lv} ({n} in total), no gem yet",
      megaAlready: "{n} already in mega form",
      megaEmpty: "This save has no mega gems or candidates yet.",
      megaNoSave: "Save not readable.",
      megaNoStone: "the game has no gem for it — unobtainable",
      megaOpalTitle: "Opal stock",
      megaOpalNote: "Tier-5 underground gems, only used to rank up supreme megas. {n} in total.",
      megaNoOpal: "No opals at all.",
      megaLegendTitle: "Megas without a gem",
      megaLegendNote: "These have a mega form but the game ships no gem for it — don't go looking.",
      megaDropTitle: "Mega-stone drop predictions (read-only)",
      megaDropNote: "Projected with the game's own fixed roll sequence: wild uses mega.n, chapter bosses mega.r, fixed spots mega.q, tier-5 geodes under.opened[4]. Weather / location / team requirements are not modelled — the game decides. Only counter-based stones not yet collected are listed.",
      megaDropEmpty: "Nothing to project (counter-based stones are all collected, or only non-counter sources remain).",
      megaDropLeft: "about {n} {unit} left",
      megaDropShinyLeft: "shiny in about {n} {unit}",
      megaDropNextNormal: "next: normal",
      megaDropNextShiny: "next: shiny",
      megaDropOther: "same pool first: {name} (about {n} {unit})",
      megaDropFar: "no hit within 6000",
      megaDropPendingWait: "one is waiting at the spot — go pick it up",
      megaDropPendingSpot: "triggered, awaiting resolution",
      megaDropCool: "on cooldown, {n} more battles",
      megaDropKindWild: "Wild drop",
      megaDropKindChapter: "Chapter boss",
      megaDropKindSpot: "Fixed spot",
      megaDropKindGeode: "Tier-5 geode",
      megaRaidTitle: "Mega-stone boss rotation (read-only)",
      megaRaidNote: "Projected with the game's hourly rotation (mraid:+key, WEATHER.chance). It still needs the chapter unlocked, the right weather and the team requirement — the game decides. Gems whose shiny is already owned are hidden.",
      megaRaidNow: "Open now",
      megaRaidUpcoming: "Opens within the hour",
      megaRaidUntil: "until {time} · {left} left",
      megaRaidStarts: "starts {time} · in {left}",
      megaRaidWeather: "needs {when}",
      megaRaidToday: "All windows today ({n})",
      megaRaidEmpty: "No open window today under the rotation rule.",
      megaRaidHidden: "{n} boss(es) hidden — shiny gem already owned.",
      // Rank-up gem gap (read-only)
      rankTitle: "Rank-up · gem gap",
      rankNote: "Read-only: the assistant never ranks up or touches gems. Rank N costs N gems, a full ★5 costs 15; same-type gems fuse 3:1 up one tier, up to Rare (legendary gems cannot be fused). Lower-tier gems only count what lower-tier targets left over.",
      rankLevelNote: "Requirements: the Pokémon must sit in the PC box at level 100. Ranking up resets it to level 5, and a ranked Pokémon cannot mega evolve.",
      rankTarget: "Target rank",
      rankShowAll: "Show every Pokémon (defaults to Shiny and legendaries only)",
      rankStockTitle: "Gem stock",
      rankStockNote: "Every gem in the save, highest tier first.",
      rankNoGems: "No gems at all.",
      rankEmpty: "No matching Pokémon (only Shiny and legendaries are shown by default — tick \"Show every Pokémon\").",
      rankNoSave: "Save not readable.",
      // Casino + Pokéblocks (read-only)
      casinoTab: "Casino",
      casinoSlotsTitle: "Slots · paytable",
      casinoSlotsNote: "Read-only: the assistant never inserts a coin. Base bet {bet}, 3 reels of {size} stops, all 5 lines play every spin; three matching symbols pay pay × multiplier, two Razz Berries at the start of a line pay {twoBerry}× and two Koffing pay {twoKoki}×.",
      casinoLinesNote: "Paylines {lines}. Assuming a uniform stop over the reel strips, one spin hits at least one triple about {total}% of the time (order of magnitude only — the real stop logic is not public).",
      casinoMultTitle: "Multiplier tiers (6)",
      casinoMysteryTitle: "Mystery items · 4 weight tiers",
      casinoMysteryNote: "Slots and pachinko share this table; percentages are within-tier shares.",
      casinoPusherTitle: "Coin pusher",
      casinoPusherNote: "One coin is {coin} jetons; the sky drops an item every {every} coins, and slot {mega} is the mega gem.",
      casinoHousesTitle: "Casinos and prize counters",
      casinoHousesNote: "Jetons needed are in brackets.",
      tasteTitle: "Pokéblocks",
      tasteNote: "Read-only: the assistant never feeds a block. Each stat caps at {max} levels, only {raised} stats can be raised at once (the lowest one gets dropped), and the total bonus caps at {cap}%. The multiplier goes straight into the base stats.",
      tasteShopNote: "Plain blocks cost {price} ₽, Mystery Candy {mystery} ₽, both need Unova unlocked.",
      tasteEmpty: "No Pokémon has been fed a block yet.",
      selectCollection: "Choose a collection task", dexCollection: "Pokédex collection", roamOnly: "Legendary collection", combined: "Pokédex + legendaries",
      collectionNote: "Legendary collection focuses on Legendary Pokémon. Combined prioritizes active roamers, then manual targets and fixed locations.",
      ordinaryTargets: "Ordinary wild targets", region: "Region", currentRegion: "Current region", allRegions: "All unlocked regions", customRegions: "Custom regions",
      autoPushCollection: "Advance story for Pokédex completion",
      autoPushCollectionNote: "When no target is catchable but story-locked targets remain, advance only to the next unlock and rescan immediately.",
      manualPlaceholder: "Priority numbers, e.g. 214,201-H,493-A", apply: "Apply",
      targetNote: "Only uncaught targets with a location in scope are added. Story-locked locations can be unlocked by collection story advancement.",
      collectionQueue: "Current catch queue", queueEmpty: "No automatic target is immediately available", waitingCondition: "Waiting for conditions", moneyFarm: "Farming money while waiting for weather",
      storyLocked: "Story not yet unlocked",
      dexProgress: "Pokédex progress", dexCopyMissing: "Copy missing numbers", dexComplete: "Pokédex complete", dexOtherRegion: "Other sources",
      dexCopied: "Missing numbers copied", dexNothingLeft: "Pokédex is complete; nothing missing",
      roamers: "Roaming legendaries", fixedLegendaryHeading: "Fixed locations and other Legendary or Mythical Pokémon", roamerNote: "Uses the selected regions. Active roamers take priority, then available fixed encounters.",
      teamCopy: "Team recommendation and copy", lockTeam: "Lock Team 5; never overwrite it", team: "Team", copy: "Copy", regenerate: "Regenerate team for current target",
      guideTeam: "Guide teams (auto line-up per chapter)",
      guideHint: "With this on, \"Regenerate\" applies the built-in guide team. When the story push cannot clear a chapter it tries the guide team first, and switches to Pokédex collection if members are missing. The guide covers Ch.0–96 (Kalos only up to chapter 96; 97–101 have no guide).",
      guideRoute: "Guide route",
      guideRouteAuto: "Auto (region + the starter you actually own)",
      guideNoRow: "This chapter is outside the guide's coverage",
      guideRouteLabel: "{region} · {kind} · ref Lv.{lv}",
      guideReady: "all six available",
      guideMissing: "missing {list}",
      guideLineupHead: "six: ",
      guideStandSuffix: " (stand-in {mon}, evolves at {need})",
      guideEvoSuffix: " (stand-in {mon}, already evolved)",
      guideMissingSuffix: " (missing)",
      guideNoNeed: "item evo",
      guideStandInReady: "{n} missing, filled with same-family stand-ins",
      guideSupplementStatus: "Story supplement: missing {list}",
      guideSupplementWaiting: "Story supplement waiting: missing {list}",
      autoBuddyTitle: "Automatic Buddy training", autoBuddy: "Automatically choose and rotate the Buddy",
      autoBuddyScope: "Buddy candidate range", autoBuddyScopeAll: "Team and PC", autoBuddyScopeTeam: "Team only", autoBuddyScopeBox: "PC only (outside team)",
      autoBuddyNote: "Chooses the highest combined-stat Pokemon in the selected range that is below its regional badge level cap, then rotates at the cap or level 100. It never switches during battles or events.",
      buddyNone: "No Buddy selected", buddyComplete: "Every Pokemon in the selected range is at its level cap",
      trainingTitle: "Training candidate pool", trainingEnable: "Enable the pool; automatic teams prefer checked individuals",
      trainingPower: "Minimum combined stat value", trainingPowerHelp: "Combined stat value = the current form's six base stats × Shiny bonus × Underground rank bonus. It filters training candidates; it is not a win rate. Use 0 for no threshold.",
      trainingEligible: "Only show members usable in the current region", trainingSearch: "Search name or Pokédex number",
      trainingSelectVisible: "Select visible", trainingSelectTeam: "Add current team", trainingClear: "Clear", trainingRefresh: "Refresh",
      trainingSave: "Save candidate pool", trainingReset: "Discard draft", trainingNoSave: "Enter the game and create a save before configuring training candidates.",
      trainingDisabled: "The candidate pool is off; automatic teams use every currently available member.",
      duplicateKeepTitle: "Keep duplicates", enableDuplicateKeeps: "Enable all", disableDuplicateKeeps: "Disable all", cancelDuplicateKeeps: "Cancel bulk action",
      duplicateKeepRegions: "Regions to process",
      duplicateKeepNote: "Checks each accessible, repeatable non-Legendary Pokédex number and skips entries already in the requested state. The game shares this setting across an evolution family and between Shiny and regular Pokemon. One duplicate worth about three family levels is retained.",
      duplicateKeepIdle: "Not run", duplicateKeepConfirmOn: "Check every accessible Pokédex number in the selected regions and enable Keep duplicates?", duplicateKeepConfirmOff: "Check every accessible Pokédex number in the selected regions and disable Keep duplicates?",
      berryTitle: "Battle berries (all off by default)", reserve: "Minimum reserve", berryNote: "The number on the right is the reserve. Golden Razz is preferred when both catch berries are enabled.",
      stock: "Stock", pensionBerryTitle: "Day Care berries", pensionBerryButton: "Open Day Care", pensionBerryNote: "These berries show their effects and stock here, but must be used manually in the Day Care. The assistant never auto-consumes them.",
      notifications: "Notifications", sound: "Page sound", desktop: "Desktop notifications", diagnostic: "Diagnostics", noError: "No errors", copyDiagnostic: "Copy diagnostics", logs: "Logs",
      logArchive: "Log archive", persistLogs: "Keep logs in the browser (survives a reload)", persistLogsNote: "Written only when there is something new, at most once every 8 seconds plus once when the page hides. 500 lines is about 74 KB and one write costs about 9 ms; 1000 lines about 16 ms. Off = logs live only in this page and vanish on reload.", logLimitLabel: "Keep at most", logCopy: "Copy all", logDownload: "Download .log", logClear: "Clear", diagnosticMore: "Notifications / debug / diagnostics / links",
      author: "Author",
      selfCheck: "Self-check", selfCheckResult: "Self-check result", updateAvailable: "New version available — click to update", checkUpdate: "Check updates", exportSave: "Save", exportSaveNote: "Read-only export of the game save (JSON download). The assistant never writes it back.", selfCheckNote: "Read-only: it never touches the page and never changes a setting. Dumps the screen, progress, task, team, dailies, Underground and today's bookkeeping in one block, so a stuck run can be diagnosed from a paste.", selfCheckRun: "Run self-check", selfCheckCopy: "Copy result", selfCheckEmpty: "Not run yet.",
      updateBanner: "Version {v} is out (you have v{c})", updateNow: "Update", updateLater: "Not now",
      updateAutoOpen: "Open the install page when a new version appears",
      updateAutoOpenNote: "Checked once on every page load; the install page is opened in a tab and Tampermonkey takes it from there. Skipping it is fine — the old version keeps working.",
      autoCheckingUpdate: "Checking for updates on load…",
      updateAutoCheck: "Check for updates automatically",
      updateAutoCheckNote: "Checked once when the page loads, then every 30 minutes while the tab is visible. A new version writes a log line and sends one desktop notification per version. Turn it off and the Check updates button above still works.",
      updateNoneYet: "Updates have not been checked yet.",
      updateCheckedStatus: "Last check {time}: {result}",
      updateFailStatus: "Last check {time}: failed ({why})",
      updateLatestStatus: "up to date (v{v})",
      updateFoundStatus: "version {v} is available",
      updateProblemClosed: "nothing published at the update source yet (404)",
      updateProblemBusy: "update source busy or down (429 / 5xx)",
      updateProblemOffline: "cannot reach the update source (network or timeout)",
      updateProblemOther: "unknown error",
      updateHistoryNote: "Recent versions (from the remote version.json):",
      updateHistoryEmpty: "No history yet: when the remote version list is unreachable only the version number is shown.",
      updateNewerTag: "newer",
      statusTitle: "Current task", task: "Mode", target: "Target", place: "Location", attempts: "Attempts", buffs: "Buffs", fifthTeam: "Team 5", idle: "Idle", notGenerated: "Not generated",
      notAppeared: "Not active", caught: "Caught", appearing: "Active", minutes: "min", moveUp: "Move up", moveDown: "Move down",
      targetPrompt: "Enter a Pokédex number or name to preview the target.", unknownPokemon: "No matching Pokémon", available: "Available",
      specialLocation: "Special location", specialRegionLocked: "Region not unlocked", specialOutsideScope: "Outside selected regions", specialConditionLocked: "Special condition not met",
      managedRoamer: "Roaming legendary; managed by the priority list below", caughtSkip: "Already caught; will not be added", noWildPlace: "No available wild location in the current scope", legendaryWild: "Legendary/Mythical · available as a wild target",
      kanto: "Kanto", johto: "Johto", hoenn: "Hoenn", sinnoh: "Sinnoh", unova: "Unova", kalos: "Kalos",
      waitingRoamers: "Waiting for active roamers or open Legendary locations", paused: "Paused", working: "Working", cumulative: "Cumulative", suggestion: "Suggestion", game: "Game", data: "Data",
      groupAdventure: "Adventure", groupGrow: "Growth", groupPlay: "Play", groupSystem: "System",
      chapterCatchTitle: "What this chapter can catch", chapterCatchHeading: "{region} · {name} · cap Lv.{cap}",
      chapterCatchWild: "{w} wild spots", chapterCatchEmpty: "No wild routes in this chapter",
      chapterCatchNote: "Habitat weights turned into per-encounter odds for the current time, weather and season; orange means not caught yet.",
      sourceTitle: "Where to find", sourcePlaceholder: "Enter a number or name (e.g. 25 / Pikachu)", sourceClear: "Clear",
      sourceHint: "Search, then pick a match to see wild spots, fixed spots and special requirements.", sourceNoMatch: "No matching Pokémon", sourcePick: "Matches",
      sourceCaught: "Caught", sourceMissing: "Not caught",
      sourceWild: "Wild (current time / weather / season, easiest first)", sourceFixed: "Fixed spot", sourceSpecial: "Special zone",
      sourceRoaming: "Roaming legendary: wanders the region map; once unlocked, track it under Collect → Roaming legendaries",
      sourceElsewhere: "Not available right now: it does spawn at other times, weather or seasons.",
      sourceNone: "No wild or fixed source in the unlocked chapters (evolution, gift, egg or trade may be the way).",
      sourceMore: "{n} more", sourceRate: "about 1 in {n} battles · ~{r} runs ({w} wild spots per run)",
      sourceWeatherOnly: "only in this weather", sourceMet: "requirement met", sourceUnmet: "not met: {why}",
      sourceNote: "Read-only: estimated from unlocked chapters and the current game clock (odds = this species' weight ÷ every weight on that route right now). Nothing in the game gets clicked.",
      familyTitle: "Evolution families · Special forms", familyPlaceholder: "Name, number, type or form (e.g. 25 / Charizard / Fire)", familyClear: "Clear",
      familyHint: "Search and pick a match, or tap a missing family below, to see its evolution chain, forms and dex status.",
      familyNoMatch: "No matching Pokémon", familyPick: "Matches",
      familyStatBase: "Base {c}/{t}", familyStatForms: "Special forms {c}/{t}", familyStatShiny: "Shiny {n}",
      familyOverviewBase: "Base species: {c}/{t} caught", familyOverviewForms: "Special forms: {c}/{t} caught",
      familyMissing: "Families not caught yet (first {n})", familyAllCaught: "Every base species is caught.",
      familyOwned: "{n} owned", familyShiny: "Shiny", familyEvolvesTo: "Evolves to",
      familyKindMega: "Mega", familyKindSingle: "Single form", familyKindForm: "Special form",
      familyBaseNote: "Base form: special forms are tracked separately in the dex; catching the base form does not unlock them. Tap a form above for its note.",
      familyNote: "Read-only: counts come from your local dex. Special forms keep the base National Dex number; nothing is evolved or clicked.",
      taskQueueTitle: "Task queue", taskQueueAdd: "Add", taskQueueEmpty: "The queue is empty: pick a task and a budget in minutes (0 = no limit) and add it.",
      taskQueueNote: "Runs the listed tasks in order: when one finishes by itself or its budget is used up, the next starts. Pressing Stop only pauses the current task; Start queue resumes it from that task. Stop on a task card pauses the queue; Start queue continues.",
      taskQueueStart: "Start queue", taskQueuePause: "Pause queue", taskQueueResume: "Resume queue", taskQueueSkip: "Skip current", taskQueueClear: "Clear queue",
      taskQueueRunAt: "Running {i}/{n}", taskQueuePausedAt: "Paused at {i}/{n}", taskQueueIdle: "Not started", taskQueueDone: "All done", taskQueueBudgetUnit: "min",
      taskQueueItem: "{type} · {m} min budget", taskQueueItemFree: "{type} · no limit", taskQueueSkipOne: "Skip", taskQueueRemove: "Remove",
      huntTitle: "Hunt queue", huntAdd: "Add to hunt", huntRemove: "Remove from hunt", huntStart: "Start hunt", huntClear: "Clear",
      huntEmpty: "The hunt queue is empty: use Add to hunt under Where to find, or let Dex collection pick targets as usual.",
      huntNote: "Puts the listed Pokémon first, ahead of manual targets: collection keeps walking the route where it appears until it is caught, then moves to the next one, and stops once all are caught.",
      huntCaught: "Caught", huntWaiting: "Not available now", huntReady: "Huntable", huntQueued: "Queue {i}", huntEmptyStart: "Hunt queue is empty; add one first",
      huntStarted: "Hunt queue started ({n} left)", huntAdded: "Added to hunt queue: {name}", huntRemoved: "Removed from hunt queue: {name}", huntDoneAll: "Hunt queue cleared",
      itemFarmTitle: "Farm a specific item", itemFarmNone: "Not chosen (only missing prerequisites)", itemFarmNote: "Choose an item to prioritise: while Legendary hunt / Combined runs, the assistant walks the shortest route to its drop nodes and stops once you hold it. Rows are sorted by estimated runs per hour (about 15 s per battle).",
      itemFarmRate: "{step} steps · ~{sec} s per run · ~{hour} runs/h", itemFarmLocked: "Chapter locked", itemFarmBadge: "Badge needed: {badge}", itemFarmOwns: "Prerequisite legendary missing",
      itemFarmHeld: "Already held", itemFarmElite: "Elite battle · {zone}", itemFarmMet: "Requirement met", itemFarmUnmet: "Not met: {why}", itemFarmChosen: "Set as priority farm (active during Legendary hunt / Combined)",
      itemFarmAutoPicked: "Priority farm set: {name} (farmed during Legendary hunt / Combined, stops when obtained)",
      roamersTitle: "Roaming legendaries", roamersNote: "The 8 roamers follow the priority list above: current map position, time left and required weather. Start tracking uses Legendary hunt mode (it refuses while you hold a Master Ball, so it cannot throw it automatically; a manual chapter switch stops it at once).",
      roamAuto: "Start tracking (Legendary hunt)", roamMasterBall: "You still hold a Master Ball ({n}): use it or stash it before starting auto roaming tracking",
      roamStopChapter: "Manual chapter switch detected; roaming tracking stopped", roamWeatherNeed: "needs {weather}", roamAt: "{chapter}{zone} · {min} min left",
      roamStatusLocked: "Beat the {region} League first", roamStatusOut: "Outside the selected regions", roamStatusWaiting: "Waiting to appear",
      farmTitle: "Map yield ranking (XP / money)", farmHeadPlace: "Place", farmHeadLevel: "Level", farmHeadWild: "Wild spots", farmHeadScore: "Yield index/min", farmHeadGate: "Next gate",
      farmScoreLine: "Lv.{level} · {wild} spots · ~{sec} s per run", farmGateNext: "Next: {name}", farmGateLast: "Last map of this region",
      farmNow: "Current map: {name} (#{rank})", farmBest: "Best yield: {name} (#{rank} · index {score})", farmStay: "Already on the best map", farmSwitch: "Switch to {name}: yield index {from} → {to}",
      farmNote: "Index = level × wild spots ÷ estimated run minutes for the best wild route of each map (20 s per battle, 4 s per step). Read-only; unlocked chapters only. Next gate names the next map in this region.",
      shinyTitle: "Route shiny forecast (current map)", shinyPerBattle: "About 1 shiny per {n} battles", shinyRates: "Current per battle {now} · Starf Berry {berry}",
      shinyDexDone: "Regional shiny dex complete (×2)", shinyDexTodo: "Regional shiny dex incomplete (base 1/2048)", shinyBuff: "Starf Berry buff active (×2)",
      shinyPure: "Wild only: about {battles} battles · ~{minutes}", shinyMap: "Full chapter run (incl. {extra} non-wild nodes): ~{minutes}",
      shinyStarf: "Starf Berry: about {battles} battles · wild only ~{minutes} · full chapter ~{map}", shinyRound: "{w} wild spots per run",
      shinyNote: "Chance per battle = 1/2048 × regional shiny dex (×2 when complete) × Starf Berry (shiny buff ×2); battles and minutes are expected values, 20 s per battle. Read-only.",
      pensionColsTitle: "Egg columns", pensionColReady: "Eggs laid (countdown)", pensionColReadyNow: "Ready to hatch", pensionColNext: "Next natural egg", pensionColBerry: "Eggs that need the Liechi-style Berry",
      pensionColBerryCount: "Next {n} eggs get the berry bonus (shiny ×2)", pensionColBerryRate: "Boosted rate {rate}% each", pensionColBerryNone: "Berry bonus used up ({n} more charges available)",
      pensionNextGrid: "Next {n} eggs (orange = berry bonus)",
      ugPlanTitle: "Underground day plan", ugPlanLeft: "Dispatches left today", ugPlanRunning: "Running", ugPlanGeodes: "Geodes to crack",
      ugPlanNoDispatch: "No dispatch left today (or bays are full): wait for them to finish.", ugPlanTrip: "Trip {i} → bay {bay} · {theme} · {from} → {to} · ~{min}",
      ugPlanGeodeExpect: "Geodes expected from the next {n} trips:", ugPlanNote: "Read-only plan from the current best floor, dispatches left and bays. The time per trip is the full run; nothing is played for you.",
      worthTitle: "Best to train", worthTeam: "Team 5 power {team} · weakest {name} Lv.{lv} ({power})",
      worthEmpty: "Team 5 is empty, or there is nothing left to train.", worthJoin: "already on the team", worthReplace: "replaces {name}",
      worthRow: "{name} Lv.{lv} → {cap} · {who} · power {from} → {to} (+{gain})",
      worthSpeed: "team +{team}%, clears about {fast}% faster", worthLevels: "{n} levels to go",
      worthNote: "Read-only estimate: power = HP×0.5 + Atk + Def + SpA + SpD + Spe (shiny / rank multipliers included). Each candidate is trained to the current level cap and replaces the weakest team member; clear speed is extrapolated from the team power ratio. Nothing is trained or swapped for you.",
      growthTitle: "Where to grow", growthEmpty: "No team members to evaluate.",
      growthHead: "{name} Lv.{lv}/{cap} · now {now}",
      growthLevel: "Level only to cap: {power} (+{gain})",
      growthStep: "One-step evolve to {name} Lv.{lv}: {power} ({gain}) · {cond}",
      growthMax: "Evolve, then max out {name} Lv.{cap}: {power} (+{gain}, {more} over levelling alone)",
      growthCondOk: "ready", growthCondItem: "missing {item} (have {have})", growthCondLevel: "needs Lv.{lv} first",
      growthNoEvo: "no evolution", growthSame: "≈ levelling alone, not listed",
      growthNote: "Read-only estimate: each line is an independent what-if, gains do not add up. One-step evolve is scored at the current level (or the evolution level), evolved-and-maxed at the level cap; anything within 1% of levelling alone is marked ≈. Trade-style conditions still depend on the game.",
      segmentTitle: "Segment template (split at heal points)", segmentNone: "No battle sequence for this chapter.",
      segmentHead: "Chapter {ch} {name} · {n} segments · {battles} battles",
      segmentRow: "Segment {i} · {battles} battles (wild {wild} / trainer {trainers} / boss {bosses}){heal}",
      segmentHeal: " · heals after: {name}", segmentLast: " · tail (no heal point)",
      segmentSaved: "template: {battles} battles ✓", segmentSavedDiff: "template {battles} ≠ now", segmentUnsaved: "no template saved",
      segmentTeamOk: "template team matches the current one", segmentTeamDiff: "template team differs from the current one",
      segmentOk: "Template matches this chapter", segmentStale: "Chapter changed, template is stale (save again)", segmentNoSaved: "No template saved for this chapter yet",
      segmentSave: "Save & verify", segmentCheck: "Verify again", segmentClear: "Clear template",
      segmentNote: "Splits the current chapter at the heal points of the game's battle sequence (battles and kinds per segment). The template lives in the assistant settings and only records the segment layout and the team 5 of that moment — it never edits the save or swaps teams.",
      miniReset: "Reset mini bar position", miniResetNote: "Puts the top mini bar back in the header. Drag the mini bar to snap it to the left / right edge (6 px); the spot is remembered after release, and dragging never expands the panel.",
    },
  };

  const DEFAULT_SETTINGS = {
    collapsed: true,
    autoReloadUpdate: true,
    // 升星缺口面板：默认目标 ★5、默认只看闪光和神兽（满图鉴时一屏几百只没意义）。
    rankTarget: 5,
    rankShowAll: false,
    // 挂机守护：崩溃页 / 失联超过一小时就重载（不做心跳巡检）。默认开。
    watchdog: true,
    watchdogReloads: [],
    // 默认只提示不主动开新标签：正在打的时候突然弹一个安装页很烦。
    // 想全自动的人自己勾上，勾了才会在发现新版时打开安装页（装不装还是 Tampermonkey 那一关）。
    autoOpenUpdate: false,
    // 自动检查更新：刷新查一次 + 页面常开时半小时一次（可见时）。关掉只留「查更新」手动按钮。
    autoCheckUpdate: true,
    autoResume: true,
    // 日志落盘：默认开 —— 刷新一次页面就把现场全丢了，找 bug 全靠截图。
    // 上限按条数算，500 条约 100 KB；写入是「标脏 + 四秒后合并写一次」，不是逐条写。
    persistLogs: true,
    logLimit: 500,
    // 多页互斥默认关：只有一个标签页时这套判定只会误伤（见 tabGuard 的注释）。
    multiTabGuard: false,
    autoTapFx: true,
    gameBuild: "",
    language: "auto",
    activeTab: "push",
    // 每个页签组上次停在哪一子页（分组按钮点回去时用；没记着就落到组内第一页）。
    lastTabs: {},
    // 超级石掉落预测的筛选（地区 / 来源 / 远近 / 下一颗成色 / 名称搜索），只影响面板显示。
    megaFilter: { region: "all", kind: "all", dist: "all", variant: "all", q: "" },
    lockTeam5: false,
    autoBuddy: false,
    buddyScope: "all",
    prioritizeDailyRaid: true,
    // 团体战"今天做完没"原来只存在 runtime 里，刷新页面就忘了；糖果/方块都有日期键，
    // 这里补一个同款，清单才能跨刷新显示真实的完成状态。
    raidDoneDay: "",
    // 本章"整章模拟通过"的阵容：chapter -> { uids, score, hp, at }。
    // 只放内存会被刷新清空，重排时又把玩家验证过的队伍丢掉 —— 落盘。
    pushBest: {},
    candidatePool: { enabled: false, minPower: 500, uids: [] },
    desktopNotifications: false,
    soundNotifications: true,
    pensionForecast: 12,
    ugFrom: 1,
    ugTo: 300,
    autoUnderground: false,
    autoCandy: false,
    candyRunDay: "",
    // 「今天开过跑」和「今天真的打完了」是两件事 —— 糖果工厂一天一趟，
    // 中途停下会把按钮换成「继续挑战」，只看 candyRunDay 就再也不会去点它。
    candyPlayedDay: "",
    // 连续几次认不出页面状态时记在这里，当天不再碰这个页面。
    candySkipDay: "",
    // 糖果工厂还没解锁（要先打通丰缘联盟）：当天不再往团体战页跑。
    candyLockedDay: "",
    blocSkipDay: "",
    ugSkipDay: "",
    autoBloc: false,
    blocRunDay: "",
    blocLockedDay: "",
    // 对战塔按**周**记账（UTC 周一换周），不是按天 —— 见 towerWeekKey。
    autoTower: false,
    towerRunWeek: "",
    towerDoneWeek: "",
    towerSkipWeek: "",
    towerLockedWeek: "",
    // 传说超级团体战（每周二，卡洛斯联盟通关后开放）同样按周记账。
    autoMegaRaid: false,
    megaRaidDoneWeek: "",
    megaRaidLockedWeek: "",
    // 世界首领（阿尔宙斯）：按巴黎日记账（每天 3 次护盾期攻击 / 破盾后 24h 捕获期）。
    autoWorldBoss: false,
    worldBossDoneDay: "",
    worldBossLockedDay: "",
    // 261226.3 捕获战：当天连败次数（满 10 次写 worldBossSkipDay 跳过今天）+ 进行中的一次尝试标记。
    worldBossSkipDay: "",
    worldBossTryDay: "",
    worldBossTryCount: 0,
    worldBossTryOpen: false,
    ugAutoFloor: 0,
    ugAutoOpenGeodes: true,
    ugAutoBuySlot: true,
    ugSlotBoughtDay: "",
    ugSentDay: "",
    ugSentCount: 0,
    // 今天有没有校正过"我们记的次数 vs 游戏剩的次数"。一天只校正一次，见 ugAutoWork。
    ugSentFixDay: "",
    autoPension: false,
    penAutoHatch: true,
    penAutoShinyBerry: true,
    penAutoBerry: false,
    penBerryReserve: 10,
    regionScope: "current",
    customRegions: ["kanto", "johto"],
    autoPushForCollection: true,
    // 内置攻略阵容（数据在 GUIDE_TEAMS）。开启后：
    //   ①「重新生成阵容」按当前章节的攻略阵容上阵；
    //   ② 推图整章模拟不通过时，先试攻略阵容，攻略成员不齐就自动降级到图鉴收集。
    // 默认关 —— 它会绕过「模拟不通过就不换队」那条铁律，必须由用户显式打开。
    guideTeam: false,
    // "auto" = 按当前地区 + 队伍里那只御三家自动选路线；也可以写死成 "unova|火主"。
    guideRoute: "auto",
    duplicateKeepRegions: [...REGION_ORDER],
    manualTargets: [],
    // 追捕队列：按顺序排在最前面的目标（树上抓到一只就轮到下一只）。
    huntQueue: [],
    // 任务队列：{ id, type, minutes } 顺序执行；taskQueueRun = 第几项 / 当前项 id / 已用毫秒。
    taskQueue: [],
    taskQueueRun: { active: false, paused: false, index: 0, currentId: "", spentMs: 0, startedAt: 0 },
    // 指定道具刷取（roadItemSources 的 key；空 = 不指定）。
    itemFarmKey: "",
    // 迷你条拖动记忆：side 非空 = 已拖离顶栏并贴边（left / right，留 6px）；空 = 顶栏原位。
    miniPos: { side: "", x: 0, y: 0 },
    // 分段模板：{ [章节号]: { name, sig, total, segments:[...], team:[uid], savedAt } }。
    segmentTemplates: {},
    roamingPriority: [...ROAMING_LEGENDARIES],
    berries: Object.fromEntries(Object.keys(BERRIES).map((key) => [key, { enabled: false, reserve: 0 }])),
  };

  const runtime = {
    manualFixedTeam: null,
    fixedAutoEditor: null,
    independentRun: null,
    independentBlocks: new Map(),
    mode: "idle",
    paused: false,
    busy: false,
    autoNotes: {},
    autoNext: {},
    // 孵蛋被服务器拦下（离线 / 未登录）时的退避：到点前不去点，面板上写明原因。
    pensionBlockedUntil: 0,
    pensionBlockedKind: "",
    autoFails: {},
    autoSkip: "",
    // 每日优先：糖果 / 团体战 / 方块没做完之前先挡住推图 / 收集（见 dailyHoldTick）。
    dailyHold: false,
    dailyHoldFrom: 0,
    dailyHoldLeft: [],
    dailyHoldBattleAt: 0,
    dailyHoldRetries: 0,
    dailyHoldBypassAt: 0,
    dailyHoldBypassDay: "",
    target: null,
    targetPlan: null,
    expectedChapter: null,
    pushRegion: null,
    teamStatus: "未生成",
    teamPlan: null,
    userTeamOverride: false,
    lastTeamSignature: "",
    lastTeamCheckAt: 0,
    lastBerryCheckAt: 0,
    lastBuddyCheckAt: 0,
    buddyStatus: "",
    buddyBlockUntil: 0,
    buddySetUid: "",
    buddySetAt: 0,
    lastRoamTries: {},
    lastDeaths: {},
    failureTeams: new Map(),
    observedEnemies: new Map(),
    lastOpponent: new Map(),
    deathSeries: new Map(),
    attempts: 0,
    logs: [],
    logSeq: 0,
    logDirty: false,
    logFlushTimer: null,
    logRenderQueued: false,
    logPersistFailed: false,
    error: null,
    timer: null,
    chapterReset: null,
    specialEntryBlocks: new Map(),
    specialFight: null,
    lastAutomatedActionAt: 0,
    tickId: 0,
    resCache: null,
    launchTries: 0,
    resumeTried: false,
    resumeOffered: false,
    // 礼物选择界面：{ sig, at } —— 提示过就等，超时才替他选。
    giftChoice: null,
    // 树果格子缺失的记账，别每 5 秒报一次。
    berryMissing: {},
    // 丢档 / 花宝石的确认框：只喊一次，别刷屏。
    dangerModal: "",
    fxStep: "",
    fxAt: 0,
    fxHold: 0,
    fxWarned: "",
    // 过场里弹出「保留 / 放弃」这种要人选的按钮（`.lk-ask`）时只提示一次。
    fxAskLayer: null,
    // 过场日志去重：title -> { at, count, warned }
    fxLog: {},
    sideNote: "",
    // 已经按攻略上过阵的那一章 + 那套人。同一个组合不重复应用，免得每 tick 都去换队。
    guideApplied: "",
    deadEnd: "",
    teamSig: "",
    teamRetryAt: 0,
    // 地下通道：上次真正打开页面看的时间 / 买槽位失败后的退避截止。
    ugLastLookAt: 0,
    ugBuyBlockUntil: 0,
    // 领取远征奖励失败（结算层没弹）后的退避截止 —— 见 ugCollectBay。
    ugCollectBlockUntil: 0,
    dockResizeBound: false,
    duplicateKeep: null,
    collectionQueue: [],
    collectionQueueSignature: "",
    // 推图卡关 → 临时补员（261225.1）：{ chapter, region, routeKey, missing:[{id,name}], startedAt }。
    // 只在「推图卡关触发、还没补齐」的 collect 期间有值；guideSupplementPlan 是这一 tick 选出的目标。
    guideSupplement: null,
    guideSupplementPending: null,
    guideSupplementPlan: null,
    waitingPlan: null,
    // 游走传说：只读搜索词 / 选中编号（与「获取途径」同款，不落盘）。
    sourceQuery: "",
    sourceId: null,
    // 家族图鉴：搜索词 / 选中的物种或形态 / 正在看的特殊形态（只读，不落盘）。
    familyQuery: "",
    familyAnchor: null,
    familyForm: null,
    // 追捕队列 / 游走传说 自动追踪：上一次记过的收工原因，避免同一句反复写日志。
    huntLastDone: "",
    roamGuard: null,
    // 迷你条：刚拖完松手的一次 click 要吞掉（不然松手就当单击展开）；0 = 不在冷却。
    miniSuppressClickUntil: 0,
    dailyRaidDate: null,
    dailyRaidCompletedDate: null,
    dailyRaidActiveRegion: null,
    dailyRaidRetryAt: 0,
    // 团体战被糖果挑战挡住超过半小时就记一条日志（糖果卡住时用户得知道今天赶不上了）
    dailyRaidBlockedByCandyAt: 0,
    // 团体战占着冒险屏的起点时刻（0 = 现在没有正在进行中的团体战）
    dailyRaidScreenAt: 0,
    dailyRaidScreenGiven: false,
    // 异色团体战的推进看门狗：进度签名的最后一次变化时刻 / 当前签名 / 已经报过"没动静"的那份签名。
    // 用户原话「异色就是打的比较慢，只要左上角这个进度有变化就行」—— 所以判的是"有没有在动"，
    // 不是"打了几分钟"。签名见 raidProgressKey()。
    raidProgress: null,
    raidProgressKey: "",
    raidProgressAt: 0,
    raidStuckLogged: "",
    // 自检结果：按钮点完留一份，复制和复查都用它，不用再算一遍。
    selfCheck: "",
    // 远端最新版本号（拿不到就是 null）；比 VERSION 新才在头部挂提示。
    remoteVersion: null,
    // 远端版本清单里的更新说明（version.json 的 note）和最近几版记录
    remoteNote: "",
    remoteHistory: [],
    // 上次检查更新的时刻 / 失败原因（诊断页「查更新」里显示，参考 PokeCatch-Helper 的 Mises à jour）
    updateCheckedAt: 0,
    updateCheckError: "",
    updateCheckProblem: "",
    // 本次会话已发过提醒的版本（跨刷新靠 localStorage 的 UPDATE_NOTIFIED_KEY）
    updateNotifiedFor: "",
    // 用户点过「以后再说」的版本号（按版本记，下一版照样提示）
    updateDismissed: "",
    // 已经自动打开过安装页的版本号，同一个版本只自动开一次
    updateOpenedFor: "",
    // 存档体型/健康度缓存（每 tick 都要显示，靠指纹挡住重复 parse）
    saveFootprint: null,
    // 页面漂到非冒险页的起点时刻（0 = 现在就在冒险页）。
    // strandedAdventure 靠它计时，90 秒还没回来就强制切回去。
    awaySince: 0,
  };

  let settings = loadSettings();
  let candidatePoolDraft = null;

  function language() {
    if (settings.language === "zh" || settings.language === "en") return settings.language;
    return String(localStorage.getItem("pokecatch.lang") || document.documentElement.lang || "zh-Hans").startsWith("zh") ? "zh" : "en";
  }

  function t(key) {
    return TEXT[language()]?.[key] || TEXT.zh[key] || key;
  }

  function berryLabel(info) {
    return info?.[language()] || info?.zh || "";
  }

  function pensionBerryLabel(info) {
    return info?.[language()] || info?.zh || "";
  }

  function pensionBerryEffect(info) {
    return language() === "en" ? info?.effectEn : info?.effectZh;
  }

  function mergeDeep(base, value) {
    const output = { ...base };
    for (const [key, item] of Object.entries(value || {})) {
      output[key] = item && typeof item === "object" && !Array.isArray(item)
        ? mergeDeep(base[key] || {}, item)
        : item;
    }
    return output;
  }

  function loadSettings() {
    try {
      const loaded = mergeDeep(DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"));
      loaded.candidatePool = normalizeCandidatePool(loaded.candidatePool);
      if (!["all", "team", "box"].includes(loaded.buddyScope)) loaded.buddyScope = "all";
      return loaded;
    } catch {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  // ── 存档读取缓存 ─────────────────────────────────────────────────────
  // `readSave()` 全文件被调了一百多次，一轮 tick 里能到十几二十次（面板渲染、
  // 每日清单、每条 waitFor 的轮询条件各调各的），每次都把整份存档 JSON.parse 一遍。
  // 基准（.cache/bench-save.mjs，合成存档）：111 KB ≈ 0.65 ms/次、272 KB ≈ 1.65 ms、
  // 702 KB ≈ 3.56 ms —— 一轮 tick 调 10 次就是 6.5 ~ 35 ms，全花在重复解析同一份字符串上。
  //
  // 原始字符串没变就复用上一次解析出来的对象：语义不变（游戏一存盘 raw 就变，下一次读
  // 自然拿到新对象），省掉的是重复解析。localStorage.getItem 每次照旧调，新鲜度不受影响。
  //
  // ★ 缓存出来的对象是**只读**的：全文件不许往 save 上写（tests/perf-save.test.mjs 有守卫，
  //   抓到赋值就红）。谁要改存档，那是游戏的事。
  const perf = {
    ticks: 0,
    tickMsTotal: 0,
    tickMsMax: 0,
    tickMsLast: 0,
    // 一拍里有多少是在等游戏（sleep 累计）、多少是真在算。
    // 真机 261209.12 自检：tick 平均 158 ms、最长 1856 ms —— 那是墙钟时间，
    // 含 `waitFor` / `pacedClick` 的 sleep；不拆开就没法判断该不该优化。
    waitMs: 0,
    tickWaitMsTotal: 0,
    tickMsMaxWait: 0,
    tickCpuMsMax: 0,
    readSaveCalls: 0,
    saveParses: 0,
    saveBytes: 0,
    // 第二刀的数据先攒着：面板渲染次数、每日清单重算次数。
    renderCalls: 0,
    checklistRuns: 0,
    // 日志落盘值不值这个价：写了几次、平均/最长多少毫秒。
    // 面板每拍都要重画一次：把状态栏 / 每日清单 / 周卡三段各花了多少记下来，
    // 才知道「计算 12 ms」到底花在哪。
    statusMs: 0,
    statusRuns: 0,
    dailyMs: 0,
    weeklyMs: 0,
    weeklyRuns: 0,
    slowestWaitMs: 0,
    slowestWaitLabel: "",
    logFlushes: 0,
    logFlushMsTotal: 0,
    logFlushMsMax: 0,
    logBytes: 0,
  };
  let saveCacheRaw = null;
  let saveCacheValue = null;

  function readSave() {
    perf.readSaveCalls += 1;
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) throw new Error("找不到游戏存档");
    perf.saveBytes = raw.length;
    if (raw === saveCacheRaw && saveCacheValue) return saveCacheValue;
    const save = JSON.parse(raw);
    const validTeamSets = save?.teamSets == null || Array.isArray(save.teamSets.list);
    if (!save?.adv || !Array.isArray(save.mons) || !save.dex || !Array.isArray(save.team) || !validTeamSets) {
      throw new Error("游戏存档结构不兼容");
    }
    perf.saveParses += 1;
    saveCacheRaw = raw;
    saveCacheValue = save;
    return save;
  }

  function gameBuild() {
    const script = [...document.scripts].map((item) => item.src).find((src) => /\/app\.[^.]+\.js/.test(src));
    return script?.match(/\/app\.([^.]+)\.js/)?.[1] || "unknown";
  }

  function validateCompatibility() {
    const build = gameBuild();
    const selectors = ["#side-chapter", "#timeline", "#team-sets", "#team-slots", "#bag-panel"];
    const missing = selectors.filter((selector) => !document.querySelector(selector));
    const verified = COMPATIBLE_APP_BUILDS.has(build);
    return {
      ok: missing.length === 0,
      verified,
      build,
      expected: [...COMPATIBLE_APP_BUILDS].join(", "),
      missing,
    };
  }

  // 所有等待都走这里（waitFor 的轮询、jitter、pacedAction 的前后停顿），
  // 所以在这里攒耗时，自检里才能分清「tick 慢」是在等游戏（正常）还是在算东西（该优化）。
  const sleep = (ms) => new Promise((resolve) => {
    const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
    setTimeout(() => {
      if (typeof performance !== "undefined" && typeof perf !== "undefined") {
        perf.waitMs += performance.now() - startedAt;
      }
      resolve();
    }, ms);
  });
  const jitter = (min = 350, max = 750) => sleep(Math.round(min + Math.random() * (max - min)));

  async function pacedAction(action, {
    beforeMin = 700,
    beforeMax = 1_700,
    afterMin = 450,
    afterMax = 1_100,
  } = {}) {
    const targetGap = Math.round(beforeMin + Math.random() * (beforeMax - beforeMin));
    const elapsed = Date.now() - runtime.lastAutomatedActionAt;
    await sleep(runtime.lastAutomatedActionAt ? Math.max(0, targetGap - elapsed) : targetGap);
    await action();
    runtime.lastAutomatedActionAt = Date.now();
    await jitter(afterMin, afterMax);
  }

  async function pacedClick(element, label, pacing, allowed = () => true) {
    if (!element) throw new Error(`找不到${label}`);
    let clicked = false;
    await pacedAction(() => {
      if (!allowed()) return;
      element.click();
      clicked = true;
    }, pacing);
    return clicked;
  }

  // 最长的一次等待是谁 —— 真机 261209.13 自检里最长那拍 11.7 秒全是等待，
  // 不记标签就只能猜（8s / 12s 的远征结算重试？等页面渲染？）。
  function noteSlowWait(label, ms) {
    if (ms > (Number(perf.slowestWaitMs) || 0)) {
      perf.slowestWaitMs = ms;
      perf.slowestWaitLabel = String(label || "页面状态");
    }
  }

  async function waitFor(getter, { timeout = 6_000, interval = 80, label = "页面状态" } = {}) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const value = getter();
      if (value) {
        noteSlowWait(label, Date.now() - start);
        return value;
      }
      await sleep(interval);
    }
    noteSlowWait(label, Date.now() - start);
    throw new Error(`等待${label}超时`);
  }

  async function exclusive(label, action) {
    if (runtime.busy) return false;
    runtime.busy = true;
    renderStatus();
    try {
      await action();
      return true;
    } catch (error) {
      // 界面还没就绪（导航没挂）：不是故障，别记失败、别安全暂停、别喊人。
      if (error?.uiNotReady) {
        runtime.uiNotReadySeq = (Number(runtime.uiNotReadySeq) || 0) + 1;
        return false;
      }
      diagnostic(label, error);
      return false;
    } finally {
      runtime.busy = false;
      renderStatus();
    }
  }

  // ── 日志 ────────────────────────────────────────────────────────────────
  // 内存一份（面板画最近 LOG_RENDER_LINES 条），盘上一份（persistLogs 开时，刷新不丢）。
  //
  // 为什么不是逐条落盘：一条日志一次 JSON.stringify(整份) 会把一拍 tick 拖长；
  // 改成「标脏 + 八秒后合并写一次」，关页面 / 切后台再强制补写一次，刷新就不丢了。
  // 实测（.cache/bench-logs.mjs）：200/500/1000 条写一次约 2.8 / 8.9 / 15.8 ms，
  // 且**只在有新日志时**才写 —— 日常几分钟一条，一拍 900 ms，摊下来可以忽略。
  // 代价最大的其实不是写盘而是「读盘合并」（多标签不互相抹日志），所以上限默认 500。
  const LOG_RENDER_LINES = 200;
  const LOG_FLUSH_DELAY = 8_000;

  function logLimitFrom(value) {
    const numeric = Number(value);
    return [200, 500, 1000].includes(numeric) ? numeric : 500;
  }

  function logLimit() {
    return logLimitFrom(settings.logLimit);
  }

  function isLogItem(item) {
    return Boolean(item) && typeof item === "object"
      && Number.isFinite(Number(item.at)) && typeof item.message === "string";
  }

  function log(message, level = "info") {
    runtime.logSeq = (Number(runtime.logSeq) || 0) + 1;
    const item = {
      at: Date.now(),
      message,
      level,
      // 找 bug 时最有用的是「这条是哪一拍、什么模式下出来的」：
      // 两条日志之间隔了几拍、当时在推图还是打团体战，比光看时间戳更能定位。
      mode: runtime.mode || "idle",
      tick: Number(perf.ticks) || 0,
      seq: runtime.logSeq,
      v: VERSION,
    };
    runtime.logs.unshift(item);
    runtime.logs.length = Math.min(runtime.logs.length, logLimit());
    console[level === "error" ? "error" : "log"](`[PCA] ${message}`);
    scheduleLogRender();
    scheduleLogFlush();
  }

  // 多条日志挤在同一拍里时，别每条都重画一遍面板。
  function scheduleLogRender() {
    if (runtime.logRenderQueued) return;
    runtime.logRenderQueued = true;
    const run = () => {
      runtime.logRenderQueued = false;
      renderLog();
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 16);
  }

  function logsPersistable() {
    return settings.persistLogs !== false;
  }

  function scheduleLogFlush() {
    if (!logsPersistable()) return;
    runtime.logDirty = true;
    if (runtime.logFlushTimer) return;
    runtime.logFlushTimer = setTimeout(() => {
      runtime.logFlushTimer = null;
      flushLogs();
    }, LOG_FLUSH_DELAY);
  }

  // 写盘。多个标签页同时开着时别把别人的日志抹掉：先读盘、按 at 合并去重、再截断。
  function flushLogs() {
    if (!runtime.logDirty || !logsPersistable()) return false;
    runtime.logDirty = false;
    try {
      const limit = logLimit();
      let stored = [];
      try {
        const parsed = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
        if (Array.isArray(parsed)) stored = parsed.filter(isLogItem);
      } catch { stored = []; }
      const merged = new Map();
      for (const item of [...stored, ...runtime.logs]) {
        if (!isLogItem(item)) continue;
        merged.set(`${item.at}|${item.seq}|${item.message}`, item);
      }
      const all = [...merged.values()].sort((a, b) => Number(b.at) - Number(a.at)).slice(0, limit);
      runtime.logs = all;
      const startedAt = performance.now();
      const payload = JSON.stringify(all);
      localStorage.setItem(LOG_KEY, payload);
      const ms = performance.now() - startedAt;
      perf.logFlushes += 1;
      perf.logFlushMsTotal += ms;
      if (ms > perf.logFlushMsMax) perf.logFlushMsMax = ms;
      perf.logBytes = payload.length;
      runtime.logPersistFailed = false;
      return true;
    } catch {
      // 配额满了 / 隐私模式：降级成「只留内存」，日志本身不能把助手搞崩。
      runtime.logPersistFailed = true;
      return false;
    }
  }

  function loadPersistedLogs() {
    if (!logsPersistable()) return 0;
    try {
      const parsed = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
      if (!Array.isArray(parsed)) return 0;
      const items = parsed.filter(isLogItem).sort((a, b) => Number(b.at) - Number(a.at)).slice(0, logLimit());
      if (!items.length) return 0;
      runtime.logs = [...items, ...runtime.logs].slice(0, logLimit());
      return items.length;
    } catch { return 0; }
  }

  function logsAsText(items = runtime.logs) {
    return items.map((item) => {
      const time = new Date(item.at).toLocaleString("zh-CN", { hour12: false });
      const mark = item.level === "error" ? "×" : "·";
      const meta = [
        item.v ? `v${item.v}` : "",
        item.mode || "",
        Number.isFinite(Number(item.tick)) ? `tick ${item.tick}` : "",
      ].filter(Boolean).join(" ");
      return `${time} ${mark} ${meta ? `[${meta}] ` : ""}${item.message}`;
    }).join("\n");
  }

  function clearLogs() {
    runtime.logs = [];
    runtime.logDirty = false;
    try { localStorage.removeItem(LOG_KEY); } catch { /* 删不掉也不影响内存 */ }
    renderLog();
  }

  function downloadLogFile() {
    const blob = new Blob([logsAsText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T-]/g, "");
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: `pokecatch-log-${stamp}.log`,
    });
    // 走 dispatchEvent 而不是程序化 click()，全文件只留 pacedClick 里那一处
    link.dispatchEvent(new MouseEvent("click"));
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  // 出事那一刻留一份战场快照 —— 顶替掉被删掉的那套 227 行 IndexedDB 记录。
  // 区别在「按需」：只在 diagnostic 触发时抓一次，进 runtime.error 跟着「复制诊断」走，
  // 不写 IndexedDB、不挂常驻 observer、不留历史。够回答「这一仗到底怎么崩的」。
  //
  // ★ 宁可少一条也不许塞 NaN：真机 2026-12-08 的诊断里出现过 enemies[1].name = "NaN" ——
  //   那一行既没有 id / species，也没有能当名字用的文本，Number(undefined) 就成了 NaN，
  //   再被 String() 写成字符串 "NaN"。现在认不出的行直接跳过，原文留在 unparsed 里。
  function battleSnapshot(save) {
    const battle = save?.adv?.battle || {};
    const rawText = (entry) => {
      if (typeof entry === "string") return entry.trim();
      try { return JSON.stringify(entry) || String(entry); } catch { return String(entry); }
    };
    const brief = (entry) => {
      if (entry == null || entry === "") return null;
      const source = typeof entry === "object"
        ? (entry.id ?? entry.species ?? entry.key ?? entry.name)
        : entry;
      const id = Number(source);
      const usable = Number.isFinite(id) && id > 0;
      const label = (usable ? species(id)?.n || String(id) : "")
        || (typeof source === "string" ? source.trim() : "");
      if (!label) return null;
      return {
        name: label,
        id: usable ? id : null,
        lv: Number(entry.level ?? entry.lv ?? 0) || null,
        hp: Number(entry.hp ?? entry.curHp ?? 0) || null,
        max: Number(entry.maxHp ?? entry.max ?? 0) || null,
        status: (typeof entry === "object" && entry.status) || null,
      };
    };
    const collect = (list) => {
      const parsed = [];
      const skipped = [];
      for (const entry of Array.isArray(list) ? list : []) {
        const item = brief(entry);
        if (item) parsed.push(item);
        else if (entry != null) skipped.push(rawText(entry).slice(0, 160));
      }
      return { parsed, skipped };
    };
    const enemySide = collect([...(battle.enemies || []), ...(battle.foes || [])]);
    const allySide = collect(battle.allies || battle.team || []);
    const { parsed: enemies } = enemySide;
    const { parsed: allies } = allySide;
    const logText = document.querySelector("#battle-log")?.textContent?.trim() || "";
    if (!enemies.length && !allies.length && !logText) return null;
    return {
      chapter: Number(save?.adv?.chapter),
      node: Number(save?.adv?.node || 0),
      deaths: Number(save?.adv?.deaths || 0),
      enemies,
      allies,
      // 认不出来的原始行留几行原文，下次能直接看出游戏那边换成了什么结构
      ...(enemySide.skipped.length || allySide.skipped.length
        ? { unparsed: { enemies: enemySide.skipped.slice(0, 4), allies: allySide.skipped.slice(0, 4) } }
        : {}),
      // 只留最后 12 行 —— 崩的那一下几乎总在末尾
      log: logText.split("\n").slice(-12).join("\n"),
    };
  }

  function diagnostic(phase, error, extra = {}) {
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    runtime.error = {
      at: new Date().toISOString(),
      phase,
      target: runtime.target,
      currentChapter: save?.adv?.chapter,
      targetChapter: runtime.targetPlan?.chapter ?? runtime.expectedChapter,
      expected: extra.expected || "正常界面操作成功",
      observed: extra.observed || String(error?.message || error),
      retryCount: extra.retryCount || 0,
      gameVersion: gameBuild(),
      battle: battleSnapshot(save),
      safeStopped: true,
      suggestion: extra.suggestion || "暂停后重新打开相应页面；若游戏刚更新，请更新助手数据。",
    };
    runtime.paused = true;
    log(`${phase}：${runtime.error.observed}`, "error");
    notifyUser("PokeCatch 助手已安全暂停", `${phase}：${runtime.error.observed}`);
    renderStatus();
  }

  // ── 自检 ────────────────────────────────────────────────────────────────
  // 助手有时候跑在没有控制台的环境里（WorkBuddy 内置浏览器禁了 DevTools、
  // 也装不了扩展，2026-12-04 实测），远程排查就缺一条「在页面里执行一段代码」
  // 的通道。这里把该看的运行状态摊成一段纯文本：点一下按钮，读 DOM 就等于
  // 拿到了快照。全程只读 —— 不点页面、不改设置、不写存档，
  // 免得诊断动作本身变成一次故障源。
  const SELF_CHECK_LOG_LINES = 15;

  function selfCheckScreens() {
    const ids = [...document.querySelectorAll("[id^='screen-']")]
      .filter((node) => node.classList.contains("active"))
      .map((node) => node.id.replace(/^screen-/, ""));
    return ids.length ? ids.join(" + ") : "（无）";
  }

  function selfCheckOverlay() {
    const hit = [".oc-modal", "#evt-pick.open", "#modal-root.open", ".dexcard-modal", ".tip-host.open", ".ug-veil-in", ".rk-modal"]
      .filter((selector) => document.querySelector(selector));
    return hit.length ? hit.join(" ") : "无";
  }

  function selfCheckFx() {
    const layers = [...document.querySelectorAll(FX_LAYERS)];
    if (!layers.length) return "无";
    return layers.map((layer) => {
      const kind = [...layer.classList].filter((name) => name.endsWith("-fx")).join(".") || "layer";
      const title = layer.querySelector(".rc-title, .hx-title, .gd-title")?.textContent?.trim().slice(0, 12);
      const skip = [...layer.querySelectorAll(FX_SKIP)].some(fxVisible);
      const tap = [...layer.querySelectorAll(FX_TAP)].some(fxVisible);
      return `${kind}${title ? `「${title}」` : ""}${skip ? " 可跳过" : ""}${tap ? " 可继续" : ""}`;
    }).join(" / ");
  }

  function selfCheckDeaths(adv) {
    const table = adv?.deaths;
    if (table == null) return "0";
    if (typeof table === "number") return String(table);
    if (typeof table !== "object") return String(table);
    const here = Number(table[adv?.chapter] ?? 0) || 0;
    const total = Object.values(table).reduce((sum, value) => sum + (Number(value) || 0), 0);
    return `本章 ${here} · 累计 ${total}`;
  }

  function selfCheckReport() {
    const lines = [];
    const put = (label, value) => lines.push(`${label}：${value}`);
    const section = (name) => lines.push("", `【${name}】`);
    const ago = (at) => {
      if (!at) return "从未";
      const ms = Date.now() - Number(at);
      return ms < 60_000 ? `${Math.round(ms / 1000)} 秒前` : `${Math.round(ms / 60_000)} 分钟前`;
    };

    put("自检时间", new Date().toLocaleString());
    put("助手版本", VERSION);

    section("页面");
    put("构建号", `${gameBuild()}${validateCompatibility().verified ? "（已验证）" : "（未验证）"}`);
    put("当前页面", selfCheckScreens());
    put("弹窗 / 遮罩", selfCheckOverlay());
    put("全屏过场", selfCheckFx());
    put("离开战斗页", adventureAway() ? "是" : "否");

    section("推图进度");
    let save = null;
    try {
      save = readSave();
    } catch (error) {
      put("存档", `读不到 —— ${error.message}`);
    }
    if (save) {
      const adv = save.adv || {};
      put("章节 / 节点", `${adv.chapter} / ${adv.node ?? 0}${adv.league ? " · 联盟" : ""}${adv.tower ? " · 对战塔" : ""}`);
      put("地区", String(currentRegion(save)));
      put("进度停在", ago(runtime.advAt));
      put("判定卡住", adventureStalled(save) ? "是（超过 4 分钟没动）" : "否");
      put("上次切回战斗页", ago(runtime.lastScreenAt));
      put("战败次数", selfCheckDeaths(adv));
    }

    section("性能");
    // 一把尺子量优化前后：tick 耗时、readSave 调用次数 vs 真正解析次数。
    const avg = perf.ticks ? perf.tickMsTotal / perf.ticks : 0;
    const waitAvg = perf.ticks ? perf.tickWaitMsTotal / perf.ticks : 0;
    put("tick", `${perf.ticks} 次 · 平均 ${avg.toFixed(2)} ms（等游戏 ${waitAvg.toFixed(2)} · 计算 ${Math.max(0, avg - waitAvg).toFixed(2)}）· 最长 ${perf.tickMsMax.toFixed(1)} ms（其中等 ${perf.tickMsMaxWait.toFixed(1)}）· 计算峰值 ${perf.tickCpuMsMax.toFixed(1)} ms · 上一拍 ${perf.tickMsLast.toFixed(2)} ms`);
    put("存档读取", `${perf.readSaveCalls} 次调用 / ${perf.saveParses} 次解析（缓存命中 ${Math.max(0, perf.readSaveCalls - perf.saveParses)}）· 存档 ${(perf.saveBytes / 1024).toFixed(0)} KB`);
    put("面板渲染", `${perf.renderCalls} 次 · 每日清单重算 ${perf.checklistRuns} 次（平均每拍 ${(perf.ticks ? perf.renderCalls / perf.ticks : 0).toFixed(1)} 次渲染）`);
    put("面板耗时", `状态栏 ${perf.statusRuns} 次 · 平均 ${(perf.statusRuns ? perf.statusMs / perf.statusRuns : 0).toFixed(2)} ms · 每日清单 ${perf.checklistRuns} 次 · 平均 ${(perf.checklistRuns ? perf.dailyMs / perf.checklistRuns : 0).toFixed(2)} ms · 周卡 ${perf.weeklyRuns} 次 · 平均 ${(perf.weeklyRuns ? perf.weeklyMs / perf.weeklyRuns : 0).toFixed(2)} ms`);
    put("最长等待", perf.slowestWaitMs
      ? `${perf.slowestWaitLabel} · ${(perf.slowestWaitMs / 1000).toFixed(1)} 秒`
      : "—");
    put("日志落盘", settings.persistLogs === false
      ? "已关（只留内存）"
      : `${perf.logFlushes} 次 · 平均 ${(perf.logFlushes ? perf.logFlushMsTotal / perf.logFlushes : 0).toFixed(1)} ms · 最长 ${perf.logFlushMsMax.toFixed(1)} ms · ${runtime.logs.length}/${logLimit()} 条 · ${(perf.logBytes / 1024).toFixed(1)} KB`);

    section("任务");
    put("模式", `${runtime.mode}${runtime.paused ? " · 暂停" : ""}${runtime.busy ? " · 忙" : ""}`);
    put("尝试次数", String(runtime.attempts || 0));
    put("目标", runtime.target ? `#${runtime.target}` : "未定");
    put("阵容状态", runtime.teamStatus || "未生成");
    put("卡点提示", runtime.deadEnd || "无");
    put("当前提示", runtime.autoSkip || runtime.sideNote || "无");

    if (save) {
      section("第五队");
      const teamMons = (save.teamSets?.list?.[4] || [])
        .map((uid) => (save.mons || []).find((mon) => String(mon.uid) === String(uid)))
        .filter(Boolean);
      const cap = regionLevelCap(save);
      put("成员", teamMons.length
        ? teamMons.map((mon) => `Lv.${Number(mon.level)}${mon.shiny ? "★" : ""}`).join(" ")
        : "（空）");
      put("本地区上限", `Lv.${cap} · 还差 ${teamMons.filter((mon) => Number(mon.level) < cap).length} 只没到顶`);

      section("每日任务");
      for (const row of dailyChecklist(save, { dryRun: true })) {
        put(row.label, `${row.on ? (row.done ? "已完成" : "待办") : "未开启"} — ${row.text}`);
      }

      section("地下通道");
      try {
        const work = ugAutoWork(save, { dryRun: true });
        if (!work) {
          put("状态", "未解锁");
        } else {
          const state = ugState(save);
          const budget = ugPerDay(state);
          put("游戏记的次数", `${ugSentToday(state)} / ${budget}`);
          put("我们记的次数", `${ugSelfSent()} / ${budget}`);
          put("还能派", String(work.left));
          put("已结束待领", String(work.ready));
          put("在跑的槽位", `${work.running} / ${ugSlotCap(state)}`);
        }
      } catch (error) {
        put("状态", `算不出来 —— ${error.message}`);
      }
    }

    section("当日记账");
    put("糖果", `played=${settings.candyPlayedDay || "-"} run=${settings.candyRunDay || "-"} skip=${settings.candySkipDay || "-"}`);
    put("地下", `day=${settings.ugSentDay || "-"} count=${settings.ugSentCount || 0} fix=${settings.ugSentFixDay || "-"}`);
    put("团体战", `done=${settings.raidDoneDay || "-"}`);
    put("方块", `run=${settings.blocRunDay || "-"} locked=${settings.blocLockedDay || "-"}`);
    put("对战塔", `week=${towerWeekKey()} run=${settings.towerRunWeek || "-"} done=${settings.towerDoneWeek || "-"} skip=${settings.towerSkipWeek || "-"} locked=${settings.towerLockedWeek || "-"}`);
    put("巴黎日", ugParisDay());

    section("最近日志");
    const recent = runtime.logs.slice(0, SELF_CHECK_LOG_LINES);
    if (!recent.length) lines.push("（空）");
    for (const item of recent) {
      lines.push(`${new Date(item.at).toLocaleTimeString()} ${item.level === "error" ? "×" : "·"} ${item.message}`);
    }

    return lines.join("\n");
  }

  function renderSelfCheck() {
    const root = document.querySelector("#pca-selfcheck");
    let report = "";
    try {
      report = selfCheckReport();
    } catch (error) {
      report = `自检失败：${error.message}`;
    }
    runtime.selfCheck = report;
    if (root) root.textContent = report;
    return report;
  }

  // ── 版本自检 ────────────────────────────────────────────────────────────
  // Tampermonkey 会按 @updateURL 自己查，但周期是 24 小时、时间点也不由我们定。
  // 这里每次脚本启动都自己比一次：只取远端头部 1KB（Range 请求），解析 @version。
  // 比当前新就在面板顶部挂一个「↑ 新版本号」，点一下直接进安装页。
  // 缓存六小时，别每开一页就发请求；全程一个 GET，不带任何存档或账号信息。
  function versionParts(text) {
    return String(text).split(".").map((part) => Number(part) || 0);
  }

  function versionNewer(remote, local) {
    const left = versionParts(remote);
    const right = versionParts(local);
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      const a = left[index] || 0;
      const b = right[index] || 0;
      if (a !== b) return a > b;
    }
    return false;
  }

  function fetchRemoteHead() {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method: "GET",
          url: UPDATE_URL,
          headers: { Range: "bytes=0-1024" },
          timeout: 10_000,
          onload: (response) => resolve(response.responseText || ""),
          onerror: () => reject(new Error("拿不到更新源")),
          ontimeout: () => reject(new Error("更新源超时")),
        });
        return;
      }
      fetch(UPDATE_URL, { headers: { Range: "bytes=0-1024" }, cache: "no-store" })
        .then((response) => response.text())
        .then((text) => resolve(text || ""))
        .catch(reject);
    });
  }

  function fetchUpdateInfo() {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method: "GET",
          url: UPDATE_INFO_URL,
          timeout: 10_000,
          onload: (response) => {
            if (response.status >= 200 && response.status < 300) resolve(response.responseText || "");
            else reject(new Error(`HTTP ${response.status}`));
          },
          onerror: () => reject(new Error("拿不到更新源")),
          ontimeout: () => reject(new Error("更新源超时")),
        });
        return;
      }
      fetch(UPDATE_INFO_URL, { cache: "no-store" })
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.text();
        })
        .then((text) => resolve(text || ""))
        .catch(reject);
    });
  }

  function parseUpdateInfo(text) {
    let data = null;
    try { data = JSON.parse(text); } catch { return null; }
    const latest = typeof data?.version === "string" && /^\d{6}\.\d+$/.test(data.version) ? data.version : null;
    if (!latest) return null;
    // 外面的文字只当纯文本，尖括号去掉，长度封顶 —— 不执行、不当 HTML。
    const clean = (value) => String(value || "").replace(/[<>]/g, "").trim().slice(0, 200);
    const history = Array.isArray(data.history)
      ? data.history
        .filter((entry) => entry && /^\d{6}\.\d+$/.test(String(entry.version)))
        .slice(0, 8)
        .map((entry) => ({ version: String(entry.version), date: clean(entry.date).slice(0, 20), note: clean(entry.note) }))
      : [];
    return { latest, note: clean(data.note), history };
  }

  // 失败原因说人话，照 PokeCatch-Helper 的分法：源上还没有 / 限流或站点挂了 / 断网 / 其它
  function updateProblemOf(error) {
    const text = String(error?.message || error || "");
    const code = Number(/^HTTP (\d{3})/.exec(text)?.[1] || 0);
    if ([401, 403, 404].includes(code)) return "closed";
    if (code === 429 || code >= 500) return "busy";
    if (!code && /fetch|network|time ?out|timed out|abort|超时|拿不到/i.test(text)) return "offline";
    return "other";
  }

  function updateProblemText(problem) {
    return t(problem === "closed" ? "updateProblemClosed"
      : problem === "busy" ? "updateProblemBusy"
        : problem === "offline" ? "updateProblemOffline" : "updateProblemOther");
  }

  function applyUpdateCache(cache) {
    runtime.remoteVersion = cache?.latest || null;
    runtime.remoteNote = typeof cache?.note === "string" ? cache.note : "";
    runtime.remoteHistory = Array.isArray(cache?.history) ? cache.history : [];
    runtime.updateCheckedAt = Number(cache?.at) || 0;
    runtime.updateCheckError = typeof cache?.error === "string" ? cache.error : "";
    runtime.updateCheckProblem = typeof cache?.problem === "string" ? cache.problem : "";
  }

  function saveUpdateCache(cache) {
    try { localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(cache)); } catch { /* 配额满了就算了，下次还会再查 */ }
  }

  function announceUpdate(info, previousLatest) {
    const latest = info.latest;
    if (!latest || !versionNewer(latest, VERSION)) return;
    if (previousLatest !== latest) {
      log(`发现新版本 ${latest}（当前 ${VERSION}）${info.note ? `：${info.note}` : ""}；面板顶部「↑ ${latest}」或顶部横幅的「更新」都能装；不装也照常用旧版`);
    }
    // 桌面通知每个版本只弹一次（跨刷新由 localStorage 记住），和 PokeCatch-Helper 一样。
    if (runtime.updateNotifiedFor === latest) return;
    runtime.updateNotifiedFor = latest;
    let notified = "";
    try { notified = localStorage.getItem(UPDATE_NOTIFIED_KEY) || ""; } catch { notified = ""; }
    if (notified === latest) return;
    try { localStorage.setItem(UPDATE_NOTIFIED_KEY, latest); } catch { /* 记不住就只提醒这一次 */ }
    notifyUser(`发现新版本 ${latest}`, info.note || `当前 v${VERSION}：面板顶部「更新」可以打开安装页`);
  }

  // force：绕过节流（刷新页面 / 手动点「查更新」）；live：页面一直开着时的定时检查（半小时一次）。
  // 先取 dist/version.json（版本号 + 更新说明 + 最近几版），拿不到再退回读脚本头部 1KB 的 @version。
  // 全程只有一两个几百字节的 GET，不带任何存档或账号信息。
  async function checkRemoteVersion({ force = false, live = false } = {}) {
    const now = Date.now();
    let cache = null;
    try { cache = JSON.parse(localStorage.getItem(UPDATE_CACHE_KEY) || "null"); } catch { cache = null; }
    const cachedAt = Number(cache?.at);
    const gap = typeof cache?.error === "string" && cache.error ? UPDATE_RETRY_GAP : live ? UPDATE_LIVE_GAP : UPDATE_GAP;

    if (!force && cache && Number.isFinite(cachedAt) && now - cachedAt < gap) {
      applyUpdateCache(cache);
      return runtime.remoteVersion;
    }

    try {
      let info = null;
      try { info = parseUpdateInfo(await fetchUpdateInfo()); } catch { info = null; }
      if (!info) {
        const head = await fetchRemoteHead();
        const latest = head.match(/^\/\/ @version\s+(\S+)\s*$/m)?.[1] || null;
        info = latest ? { latest, note: "", history: [] } : null;
      }
      if (!info) throw new Error("更新源里没找到版本号");

      const next = { at: now, latest: info.latest, note: info.note || "", history: info.history || [], current: VERSION, error: null, problem: null };
      saveUpdateCache(next);
      applyUpdateCache(next);

      if (versionNewer(info.latest, VERSION)) {
        announceUpdate(info, cache?.latest || null);
        // 开关打开、这一版也没被「以后再说」忽略过 —— 直接把安装页开出来。
        // 同一个版本只自动开一次，别每次刷新都弹。
        if (settings.autoOpenUpdate && runtime.updateOpenedFor !== info.latest && runtime.updateDismissed !== info.latest) {
          runtime.updateOpenedFor = info.latest;
          openUpdatePage({ auto: true });
        }
      } else if (force) {
        log(`已是最新：${VERSION}`);
      }
      syncUpdateUi();
      renderStatus();
      return info.latest;
    } catch (error) {
      const problem = updateProblemOf(error);
      const next = {
        at: now,
        latest: cache?.latest || runtime.remoteVersion || null,
        note: cache?.note || "",
        history: cache?.history || [],
        current: VERSION,
        error: String(error?.message || error),
        problem,
      };
      saveUpdateCache(next);
      applyUpdateCache(next);
      if (force) log(`检查更新失败：${updateProblemText(problem)}（${next.error}）`, "error");
      syncUpdateUi();
      return null;
    }
  }

  // ── 存档备份 ────────────────────────────────────────────────────────────
  // 只读：把 localStorage 里那份 gachamon-save-v1 导出成 JSON 下载，顺手报一下体型和关键计数。
  // 助手从不写存档，所以这里也不会写；游戏哪天回档/吞档，至少手里有一份能对着看的快照。
  function saveFootprint() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { return null; }
    if (!raw) return null;
    // 每 tick 都要显示这行，但全文 JSON.parse 几 MB 会卡（900ms 一次）。
    // 用「长度 + 尾部 64 字符」当指纹，没变就直接复用上次结果。
    const fingerprint = `${raw.length}:${raw.slice(-64)}`;
    if (runtime.saveFootprint?.fingerprint === fingerprint) return runtime.saveFootprint.value;

    const bytes = new TextEncoder().encode(raw).length;
    let save = null;
    try { save = JSON.parse(raw); } catch { save = null; }
    const value = {
      bytes,
      healthy: Boolean(save?.adv && Array.isArray(save?.mons) && Array.isArray(save?.team) && save?.dex),
      mons: Array.isArray(save?.mons) ? save.mons.length : null,
      dex: save?.dex ? Object.keys(save.dex).length : null,
      team: Array.isArray(save?.team) ? save.team.length : null,
      chapter: save?.adv?.chapter ?? null,
    };
    runtime.saveFootprint = { fingerprint, value };
    return value;
  }

  function exportSaveFile() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { raw = null; }
    if (!raw) throw new Error("找不到游戏存档");

    const payload = {
      exportedAt: new Date().toISOString(),
      assistant: VERSION,
      gameBuild: gameBuild(),
      dataBuild: DATA.appBuild,
      note: "只读快照。助手不会写回游戏，需要恢复请自行在控制台写回 localStorage。",
      save: JSON.parse(raw),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T-]/g, "");
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: `pokecatch-save-${stamp}.json`,
    });
    // 走 dispatchEvent 而不是程序化 click()，全文件只留 pacedClick 里那一处
    link.dispatchEvent(new MouseEvent("click"));
    setTimeout(() => URL.revokeObjectURL(url), 1_000);

    const size = (new TextEncoder().encode(raw).length / 1024).toFixed(0);
    log(`存档已导出（${size} KB）`);
  }

  // ── 图鉴进度 ────────────────────────────────────────────────────────────
  // 图鉴 906 只，真正想知道的是「还差哪些、哪个地区差得最多」。
  // 游戏没给每只标地区，只能倒推，四条线索按优先级叠：
  //   ① 章节步骤里的地区 → 那块地（area）→ 该地遭遇表里的物种
  //   ② 栖息表（按天气分桶，键是「地点名|area+area」）用 area 反查地区
  //   ③ 神兽/幻兽区自带 region
  //   ④ 进化链继承：只在进化形态里出现的靠亲代带过去
  // 四轮之后仍有 190 只落不下（礼物、化石、活动赠送），归到「其他来源」——
  // 与其硬猜，不如让那格空着说实话。
  let dexRegionCache = null;
  let dexProgressCache = null;

  function dexRegionMap() {
    if (dexRegionCache) return dexRegionCache;
    const areaRegion = new Map();
    dexRegionCache = new Map();
    const assign = (id, region) => {
      if (id && region && DATA.species[id] && !dexRegionCache.has(id)) dexRegionCache.set(id, region);
    };
    for (const item of [...DATA.chapters].sort((a, b) => a.index - b.index)) {
      for (const step of item.steps || []) {
        for (const area of step.areas || []) {
          if (!areaRegion.has(area)) areaRegion.set(area, item.region);
          for (const row of DATA.encounters?.[area] || []) assign(Number(row?.[0]), item.region);
        }
        for (const raw of step.species || []) assign(Number(typeof raw === "object" ? raw.id : raw), item.region);
      }
    }
    for (const [key, table] of Object.entries(DATA.habitats || {})) {
      const region = (key.split("|")[1] || "").split("+").map((area) => areaRegion.get(area)).find(Boolean);
      if (!region) continue;
      for (const bucket of Object.values(table || {})) {
        for (const id of Object.keys(bucket || {})) assign(Number(id), region);
      }
    }
    for (const zone of DATA.specialZones || []) assign(Number(zone.id), zone.region);
    // 进化链最多四跳（含超进化/分支），跑两轮够用，写四轮是给以后加形态留的余量
    for (let pass = 0; pass < 4; pass += 1) {
      let added = 0;
      for (const [from, options] of Object.entries(DATA.evolutions || {})) {
        const region = dexRegionCache.get(Number(from));
        if (!region) continue;
        for (const option of options || []) {
          const to = Number(option?.to);
          if (to && DATA.species[to] && !dexRegionCache.has(to)) {
            dexRegionCache.set(to, region);
            added += 1;
          }
        }
      }
      if (!added) break;
    }
    return dexRegionCache;
  }

  function dexProgress(save) {
    if (!save?.dex) return null;
    // 每 tick 都调，用「dex 条目数 / 已捕获数」当指纹，没变就直接给上次的结果。
    const fingerprint = `${Object.keys(save.dex).length}/${Object.keys(save.dex).filter((id) => Number(save.dex[id]?.caught || 0) > 0).length}`;
    if (dexProgressCache?.fingerprint === fingerprint) return dexProgressCache.value;

    const regions = dexRegionMap();
    const buckets = new Map(REGION_ORDER.map((key) => [key, { caught: 0, total: 0 }]));
    const other = { caught: 0, total: 0 };
    const missing = [];
    for (const key of Object.keys(DATA.species)) {
      const id = Number(key);
      const bucket = buckets.get(regions.get(id)) || other;
      bucket.total += 1;
      if (isCaught(save, id)) bucket.caught += 1;
      else missing.push(id);
    }
    const total = Object.keys(DATA.species).length;
    const value = { total, caught: total - missing.length, buckets, other, missing: missing.sort((a, b) => a - b) };
    dexProgressCache = { fingerprint, value };
    return value;
  }

  function renderDexProgress(save) {
    const root = document.querySelector("#pca-dex-progress");
    if (!root) return;
    const info = dexProgress(save);
    if (!info) {
      root.innerHTML = `<div class="pca-note">—</div>`;
      return;
    }
    const percent = info.total ? Math.round((info.caught / info.total) * 100) : 0;
    const rows = REGION_ORDER
      .map((key) => [key, info.buckets.get(key)])
      .concat(info.other.total ? [[null, info.other]] : [])
      .filter(([, bucket]) => bucket && bucket.total)
      .map(([key, bucket]) => {
        const left = bucket.total - bucket.caught;
        const tail = left
          ? `<span class="pca-dex-gap">${language() === "en" ? `${left} left` : `缺 ${left}`}</span>`
          : `<span class="pca-dex-done">✓</span>`;
        return `<div class="pca-dex-row"><span>${escapeHtml(key ? t(key) : t("dexOtherRegion"))}</span><span>${bucket.caught} / ${bucket.total}</span>${tail}</div>`;
      }).join("");
    const head = info.missing.length
      ? `<button class="pca-btn pca-mini" data-act="dexcopy">${t("dexCopyMissing")}</button>`
      : `<span class="pca-dex-done">${t("dexComplete")}</span>`;
    root.innerHTML = `<div class="pca-dex-head"><span>${info.caught} / ${info.total} · ${percent}%</span>${head}</div>${rows}`;
  }

  function updateBadgeHtml() {
    const latest = runtime.remoteVersion;
    if (!latest || !versionNewer(latest, VERSION)) return "";
    const title = runtime.remoteNote ? `${t("updateAvailable")}：${runtime.remoteNote}` : t("updateAvailable");
    // 点它 = 打开公开仓的 raw，Tampermonkey 会直接弹安装页
    return `<a class="pca-update" href="${UPDATE_URL}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title)}">↑ ${escapeHtml(latest)}</a>`;
  }

  // 横幅这一行：版本号 + 这一版更新了什么（version.json 的 note）
  function updateBannerText() {
    const base = t("updateBanner").replace("{v}", runtime.remoteVersion || "—").replace("{c}", VERSION);
    return runtime.remoteNote ? `${base} · ${runtime.remoteNote}` : base;
  }

  // 诊断页「查更新」里的状态行与最近版本记录（参考 PokeCatch-Helper 的 Mises à jour）
  function updateStatusHtml() {
    if (!runtime.updateCheckedAt) return `<div class="pca-note">${escapeHtml(t("updateNoneYet"))}</div>`;
    const at = new Date(runtime.updateCheckedAt).toLocaleString();
    if (runtime.updateCheckError) {
      const why = updateProblemText(runtime.updateCheckProblem || "other");
      return `<div class="pca-update-status-line pca-bad">${escapeHtml(t("updateFailStatus").replace("{time}", at).replace("{why}", why))}（${escapeHtml(runtime.updateCheckError)}）</div>`;
    }
    const latest = runtime.remoteVersion;
    const newer = Boolean(latest && versionNewer(latest, VERSION));
    const result = newer ? t("updateFoundStatus").replace("{v}", latest) : t("updateLatestStatus").replace("{v}", VERSION);
    const tail = newer && runtime.remoteNote ? ` · ${runtime.remoteNote}` : "";
    return `<div class="pca-update-status-line">${escapeHtml(t("updateCheckedStatus").replace("{time}", at).replace("{result}", result))}${escapeHtml(tail)}</div>`;
  }

  function updateHistoryHtml() {
    const rows = runtime.remoteHistory || [];
    if (!rows.length) return `<div class="pca-note">${escapeHtml(t("updateHistoryEmpty"))}</div>`;
    const head = `<div class="pca-note">${escapeHtml(t("updateHistoryNote"))}</div>`;
    return `${head}${rows.map((row) => {
      const fresh = versionNewer(row.version, VERSION);
      return `<div class="pca-update-row"><b>${escapeHtml(row.version)}</b>${row.date ? `<small>${escapeHtml(row.date)}</small>` : ""}${fresh ? `<em>${escapeHtml(t("updateNewerTag"))}</em>` : ""}<span>${escapeHtml(row.note || "")}</span></div>`;
    }).join("")}`;
  }

  // 有新版本、而且用户没点过「以后再说」的才是「该提示」。
  // 头部那个小徽章不受忽略影响 —— 想更新时随时找得到；横幅才是会打扰人的那个。
  function updateBannerWanted() {
    const latest = runtime.remoteVersion;
    return Boolean(latest && versionNewer(latest, VERSION) && runtime.updateDismissed !== latest);
  }

  // 打开安装页。Tampermonkey 那边才有权决定装不装 —— 脚本能做的就是把它送到用户面前。
  // 旧版本在这之前一直照常跑，所以这不是「必须点」的东西。
  //
  // 两秒内只开一次：真机 2026-12-10 点一次「更新」弹出了两个安装页标签 ——
  // 横幅的按钮和「自动打开安装页」的定时检查可能撞在同一刻，各开各的。
  let lastUpdateOpenedAt = 0;

  function openUpdatePage({ auto = false } = {}) {
    const now = Date.now();
    if (now - lastUpdateOpenedAt < 2_000) return;
    lastUpdateOpenedAt = now;
    const latest = runtime.remoteVersion || "最新版";
    log(auto
      ? `已自动打开安装页（${latest}）；装完刷新页面即可，不装就继续用 v${VERSION}`
      : `打开安装页（${latest}）：装完刷新页面生效，不装就继续用 v${VERSION}`);
    try {
      if (typeof GM_openInTab === "function") {
        GM_openInTab(UPDATE_URL, { active: !auto, insert: true, setParent: true });
        return;
      }
    } catch { /* 没 grant 就退回 window.open */ }
    try { window.open(UPDATE_URL, "_blank", "noopener,noreferrer"); } catch { /* 被拦就只留日志 */ }
  }

  function dismissUpdate() {
    const latest = runtime.remoteVersion;
    if (!latest) return;
    runtime.updateDismissed = latest;
    try { localStorage.setItem(UPDATE_DISMISS_KEY, latest); } catch { /* 存不下就只在本次生效 */ }
    syncUpdateUi();
    log(`已忽略 ${latest} 的更新提示，继续用 v${VERSION}（下一版出来会再提醒）`);
  }

  // 头部徽章 + 顶部横幅。遥测拿到的版本号是异步的，renderPanel 早就把 HTML 砌完了，
  // 所以这块必须能事后补 —— 原来徽章只存在于 renderPanel 的那份模板里，
  // 于是日志写着「点面板顶部 ↑26xxxx.x」而顶部根本没有那个东西（用户 2026-12-08 报的就是这个）。
  function syncUpdateUi() {
    const panel = document.getElementById(PANEL_ID);
    if (!panel) return;
    const slot = panel.querySelector(".pca-update-slot");
    const badge = updateBadgeHtml();
    if (slot && slot.dataset.sig !== badge) {
      slot.dataset.sig = badge;
      slot.innerHTML = badge;
    }
    // 折叠起来时（默认就是折叠的）弹窗整个不显示，头部徽章也看不见 ——
    // 所以顶着那条窄栏也得挂个「↑新版」，不然提示等于没做。
    const native = panel.querySelector("[data-update-native]");
    if (native) {
      const showNative = updateBannerWanted();
      native.hidden = !showNative;
      const text = showNative ? `↑ ${runtime.remoteVersion}` : "";
      if (native.textContent !== text) native.textContent = text;
    }
    const bar = panel.querySelector("[data-update-bar]");
    if (bar) {
      const show = updateBannerWanted();
      bar.hidden = !show;
      if (show) {
        const text = updateBannerText();
        if (bar.dataset.text !== text) {
          bar.dataset.text = text;
          const label = bar.querySelector("[data-update-text]");
          if (label) {
            label.textContent = text;
            label.title = text;
          }
          const now = bar.querySelector('[data-act="update-now"]');
          if (now) now.textContent = t("updateNow");
          const later = bar.querySelector('[data-act="update-later"]');
          if (later) later.textContent = t("updateLater");
        }
      }
    }
    // 诊断页「查更新」里的状态行和最近版本记录：只在内容变了才碰 DOM。
    const status = panel.querySelector("[data-update-status]");
    if (status) {
      const html = updateStatusHtml();
      if (status.dataset.sig !== html) {
        status.dataset.sig = html;
        status.innerHTML = html;
      }
    }
    const history = panel.querySelector("[data-update-history]");
    if (history) {
      const html = updateHistoryHtml();
      if (history.dataset.sig !== html) {
        history.dataset.sig = html;
        history.innerHTML = html;
      }
    }
  }

  function notifyUser(title, body) {
    if (settings.soundNotifications) beep();
    if (settings.desktopNotifications && typeof GM_notification === "function") {
      GM_notification({ title, text: body, timeout: 8_000 });
    }
  }

  function beep() {
    try {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 740;
      gain.gain.value = 0.035;
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.16);
    } catch { /* browser may block audio */ }
  }

  function species(id) {
    return DATA.species[String(id)] || DATA.species[id] || null;
  }

  function speciesDisplayNumber(id) {
    return species(id)?.d || String(id).padStart(3, "0");
  }

  // 电脑搜索框（`#pc-search`）该填什么：游戏按「家族所有成员在 DEX 里的名字」做子串匹配
  // （`famNames` + `fold`）。我们对 mega / 原始回归形态的物种名是「喷火龙 (Méga Y)」这种拼法，
  // 游戏里的 DEX 名却是 `Méga-{name} {xy}` 翻出来的「超级喷火龙Y」—— 拿我们的名字搜，
  // 家族里一个成员都对不上，`#pc-grid` 直接是空的，等卡片只能等超时
  // （真机 2026-12-16 16:00:33：等「电脑中的喷火龙 (Méga Y)」超时，整队配置卡死）。
  // 所以统一搜**基础种名**：家族 BFS 从根开始，根的名字必然在家族名单里（「喷火龙」⊂「超级喷火龙Y」）。
  function pcSearchTerm(id) {
    let sp = species(id);
    if (sp?.d) {
      const baseId = Number(String(sp.d).split("-")[0]);
      const base = baseId > 0 ? species(baseId) : null;
      if (base?.n) sp = base;
    }
    // 未知图腾的基础条自己也带形态后缀（「未知图腾 A」）—— 去掉字母后缀才是家族根名。
    return String(sp?.n || "").replace(/\s*[（(].*$/, "").replace(/\s+[A-Za-z0-9]+$/, "");
  }

  function chapter(index) {
    return DATA.chapters[index] || null;
  }

  // 有些地区每一章都自带等级上限，不只是道馆章（游戏里 REGIONS[].everyCap，目前只有卡洛斯）。
  function regionEveryChapterCap(region) {
    return (DATA.regionEveryCaps || []).includes(region);
  }

  // 复刻游戏的 STORY.nextGymOf(region, adv)：从 unlocked 起第一个「算数」的章节。
  function nextCapChapter(save, region) {
    const unlocked = Number(save?.adv?.unlocked || 0);
    const badges = Array.isArray(save?.adv?.badges) ? save.adv.badges : [];
    const everyCap = regionEveryChapterCap(region);
    return DATA.chapters.find((item) => (
      item.region === region
      && item.index >= unlocked
      // ★ everyCap 地区的普通剧情章（密阿雷市 22、巴尔法姆香殿 27）也封顶，必须一起算；
      //   只认 gym 会跳过它们直接蹦到下一个道馆（真机 2026-12-08：实际 22，脚本算成 32）。
      && (everyCap || (item.steps || []).some((step) => step.kind === "gym"))
      // 冠军徽章已经拿到手的联盟章跳过，跟游戏里 nextGymOf 的判定一致。
      // 冠军步骤的 kind 是 "gym"（额外带 champion:true），不是 "champion" —— 261216 修。
      && !(item.steps || []).some((step) => step.kind === "gym" && step.champion && badges.includes(step.badge))
    )) || null;
  }

  // 本地区的等级上限。复刻游戏的 STORY.levelCap(adv)：从「还没拿到徽章的下一个道馆」
  // 取帽子，也就是面板上「击败下一位训练家之前，宝可梦不会超过这个等级」那个数。
  // 顶到帽子的宝可梦打赢也拿 0 经验（gainXp 里 capped 直接归零），所以练级要看它。
  function regionLevelCap(save) {
    const maxLevel = Number(DATA.battle?.maxLevel) || 100;
    const region = chapter(save?.adv?.chapter)?.region || currentRegion(save);
    const next = nextCapChapter(save, region);
    return Math.min(maxLevel, Number(next?.levelCap) || Number(DATA.battle?.leagueDoneCap) || maxLevel);
  }

  // 这个地区通关了没有。判据跟游戏 STORY.regionDone 一致：
  //   冠军步骤（kind:"gym" + champion:true）的 badge 进了 adv.badges；
  //   或 adv.unlocked 已经越过本地区最后一个联盟章（游戏也认这个）。
  // 传说超级团体战（每周二）就卡在卡洛斯这一关；卡洛斯通关后糖果工厂 / 宝可方块每天多一趟也看它。
  // 261216 修：以前写的是 step.kind === "champion"，可生成数据里根本没有这种 kind ——
  // 冠军步骤的 kind 是 "gym"，只多带一个 champion:true。于是这里恒为 false：
  // 卡洛斯通关后传说超级团体战还显示锁定，每日多一趟也永远判不出来。
  function regionChampionDone(save, region) {
    const badges = Array.isArray(save?.adv?.badges) ? save.adv.badges : [];
    const unlocked = Number(save?.adv?.unlocked || 0);
    const chapters = DATA.chapters.filter((item) => item.region === region);
    const league = chapters.filter((item) => item.league);
    const pool = league.length ? league : chapters;
    if (!pool.length) return false;
    const lastIndexes = pool.map((item) => Number(item.index)).filter(Number.isFinite);
    if (lastIndexes.length && unlocked > Math.max(...lastIndexes)) return true;
    return pool.some((item) => (item.steps || []).some((step) => (
      step.kind === "gym" && step.champion && badges.includes(step.badge)
    )));
  }

  function currentRegion(save) {
    return chapter(save.adv.chapter)?.region || chapter(save.adv.unlocked)?.region || "kanto";
  }

  function isCaught(save, id) {
    return Number(save.dex?.[id]?.caught || 0) > 0;
  }

  function activeBuffAt(save, family, now = Number(save?.lastTick) || Date.now()) {
    const buff = save?.buffs?.[family];
    return buff?.until > now ? buff : null;
  }

  function baseStatTotal(id) {
    return (species(id)?.s || []).reduce((sum, value) => sum + Number(value || 0), 0);
  }

  function undergroundRank(mon) {
    return Math.min(DATA.rankMax, Math.max(0, Math.floor(Number(mon?.rank) || 0)));
  }

  function combinedStatMultiplier(mon) {
    return (mon?.shiny ? 1 + DATA.shinyStatBonus : 1) * DATA.rankStatMultiplier ** undergroundRank(mon);
  }

  function combinedStatValue(mon) {
    return Number((baseStatTotal(mon.id) * combinedStatMultiplier(mon)).toFixed(8));
  }

  function combinedStatNote(mon) {
    const parts = [language() === "en" ? `base stats ${baseStatTotal(mon.id)}` : `六项种族值 ${baseStatTotal(mon.id)}`];
    if (mon.shiny) parts.push(language() === "en" ? `Shiny +${Math.round(DATA.shinyStatBonus * 100)}%` : `异色 +${Math.round(DATA.shinyStatBonus * 100)}%`);
    if (undergroundRank(mon)) parts.push(language() === "en" ? `Underground rank ${undergroundRank(mon)}` : `地下强化 ${undergroundRank(mon)} 档`);
    return parts.join(" · ");
  }

  // 上游这里把地区写死成 "kanto"（`save?.link ? home : "kanto"`），是个真 bug：
  // 章节是全局连续编号的（kanto 0-13 / johto 14-30 / hoenn 31-47 / sinnoh 48-65 /
  // unova 66-83），通关关都之后 adv.unlocked 早就 >13，关都再也找不到
  // index >= unlocked 的道馆 → nextGym 为 undefined → 恒返回 leagueDoneCap(100)。
  // 结果就是「未到该地区徽章等级上限才轮换」这条在神奥/合众完全失效，伙伴会
  // 一直挂在一只已经顶帽子（打赢也是 0 经验）的宝可梦身上。改成按当前地区算。
  function buddyLevelCap(save, mon) {
    if (save?.link && mon) {
      // link 模式按宝可梦的归属地区算，跟上游一致。
      const maxLevel = Number(DATA.battle?.maxLevel) || 100;
      const home = pokemonHomeRegion(mon);
      const next = nextCapChapter(save, home);
      return Math.min(maxLevel, Number(next?.levelCap) || Number(DATA.battle?.leagueDoneCap) || maxLevel);
    }
    return regionLevelCap(save);
  }

  function buddyTrainingCandidates(save, scope = settings.buddyScope) {
    const teamUids = new Set((save?.team || []).map(String));
    return availableTeamCandidates(save)
      .filter((mon) => scope === "all" || (scope === "team") === teamUids.has(String(mon.uid)))
      .map((mon) => ({ mon, cap: buddyLevelCap(save, mon), power: combinedStatValue(mon) }))
      .filter(({ mon, cap }) => mon.level < cap && mon.level < (DATA.battle?.maxLevel ?? 100))
      .sort((a, b) => (
        b.power - a.power
        || Number(String(b.mon.uid) === String(save?.buddy?.uid)) - Number(String(a.mon.uid) === String(save?.buddy?.uid))
        || b.mon.level - a.mon.level
        || String(a.mon.uid).localeCompare(String(b.mon.uid))
      ));
  }

  function bestBuddyCandidate(save, scope = settings.buddyScope) {
    return buddyTrainingCandidates(save, scope)[0] || null;
  }

  function buddyStatusText(save) {
    const current = (save?.mons || []).find((mon) => String(mon.uid) === String(save?.buddy?.uid));
    if (!current) return t("buddyNone");
    const cap = buddyLevelCap(save, current);
    return `${species(current.id)?.n || current.id} · Lv.${current.level}/${cap} · ${language() === "en" ? "combined" : "综合能力"} ${combinedStatValue(current)}`;
  }

  function normalizeCandidatePool(value) {
    if (!value || typeof value !== "object") value = {};
    const numeric = Number(value.minPower ?? value.minBst ?? 500);
    return {
      enabled: value.enabled === true,
      minPower: Number.isFinite(numeric) ? Math.max(0, Math.min(2_000, Math.trunc(numeric))) : 500,
      uids: [...new Set((Array.isArray(value.uids) ? value.uids : []).map(String).filter(Boolean))],
    };
  }

  function typeEffect(attackType, defenderTypes) {
    const row = DATA.typeChart[attackType] || {};
    return (defenderTypes || []).reduce((value, type) => value * (row[type] ?? 1), 1);
  }

  function learnedMoves(meta, level, damagingOnly = true) {
    return (meta?.l || [])
      .filter(([learnLevel, key]) => learnLevel <= level && DATA.moves[key] && (!damagingOnly || DATA.moves[key][1] > 0))
      .map(([, key]) => ({ key, type: DATA.moves[key][0], power: DATA.moves[key][1], accuracy: DATA.moves[key][2], category: DATA.moves[key][3] }));
  }

  function battleStats(mon, speciesId = mon.id, level = mon.level) {
    const meta = species(speciesId);
    if (!meta) return null;
    const normalizedLevel = Math.max(1, Number(level) || 1);
    const multiplier = combinedStatMultiplier(mon);
    const stat = (index) => Math.floor((Math.floor(2 * meta.s[index] * normalizedLevel / 100) + 5) * multiplier);
    const baseHp = Math.floor((Math.floor(2 * meta.s[0] * normalizedLevel / 100) + normalizedLevel + 10) * multiplier);
    const hpScale = Math.min(DATA.battle?.hpLevelMax ?? 2.5, 1 + (DATA.battle?.hpLevelScale ?? 1.5) * normalizedLevel / 100);
    return {
      hp: Math.floor(baseHp * hpScale * (DATA.battle?.hpBoost ?? 1.1)),
      atk: stat(1),
      def: stat(2),
      spa: stat(3),
      spd: stat(4),
      spe: stat(5),
    };
  }

  function effectiveAccuracy(accuracy) {
    const chance = Math.max(0, Math.min(1, Number(accuracy || 100) / 100));
    return chance >= 1 ? 1 : 1 / (2 - chance);
  }

  function deterministicDamage(attacker, defender, move, options) {
    const enemy = Boolean(options?.enemy);
    const attackMeta = species(attacker.id);
    const defenderMeta = species(defender.id);
    const attackStats = battleStats(attacker);
    const defenderStats = battleStats(defender);
    if (!attackMeta || !defenderMeta || !attackStats || !defenderStats || move.power <= 0) return 0;
    const physical = DATA.moves[move.key]?.[3] === "phys";
    const attackPenalty = physical && attacker.status === "burn" || !physical && attacker.status === "poison" ? 0.75 : 1;
    const defensePenalty = physical && defender.status === "sleep" || !physical && defender.status === "freeze" ? 0.75 : 1;
    const attack = (physical ? attackStats.atk : attackStats.spa) * attackPenalty;
    const defense = Math.max(1, (physical ? defenderStats.def : defenderStats.spd) * defensePenalty);
    const stab = attackMeta.t.includes(move.type) ? 1.5 : 1;
    const effectiveness = typeEffect(move.type, defenderMeta.t);
    if (effectiveness === 0) return 0;
    const base = (2 * attacker.level / 5 + 2) * move.power * attack / defense / 50 + 2;
    const levelGap = (DATA.battle?.levelGap ?? 1.06) ** (attacker.level - defender.level);
    const roll = DATA.battle?.damageRoll ?? 0.85;
    const enemyMultiplier = Number(options?.damageMultiplier)
      || (enemy ? (DATA.battle?.gymDamage ?? 1.3) : 1);
    return Math.max(1, Math.floor(base * stab * effectiveness * levelGap * roll * enemyMultiplier))
      * effectiveAccuracy(move.accuracy);
  }

  function bestDamageMove(attacker, defender, options) {
    return learnedMoves(species(attacker.id), attacker.level)
      .map((move) => ({ move, damage: deterministicDamage(attacker, defender, move, options) }))
      .sort((a, b) => b.damage - a.damage || b.move.accuracy - a.move.accuracy || b.move.power - a.move.power)[0]
      || { move: null, damage: 1 };
  }

  function evolutionAvailable(save, option, targetLevel) {
    if (option.level != null) return targetLevel >= option.level;
    if (option.item) return Number(save?.items?.[option.item] || 0) > 0;
    return false;
  }

  function projectedSpeciesId(save, mon, targetLevel) {
    let id = Number(mon.id);
    const visited = new Set([id]);
    for (let depth = 0; depth < 4; depth += 1) {
      const options = (DATA.evolutions?.[id] || [])
        .filter((option) => evolutionAvailable(save, option, targetLevel))
        .filter((option) => species(option.to) && !visited.has(Number(option.to)))
        .sort((a, b) => baseStatTotal(b.to) - baseStatTotal(a.to));
      if (!options.length) break;
      id = Number(options[0].to);
      visited.add(id);
    }
    return id;
  }

  function enemyProfiles(enemyTargets, fallbackLevel = 1) {
    return enemyTargets.map((target) => {
      const id = Number(typeof target === "object" ? target.id : target);
      const meta = species(id);
      if (!meta) return null;
      return {
        id,
        level: Math.max(1, Number(typeof target === "object" ? target.level : fallbackLevel) || fallbackLevel),
        meta,
      };
    }).filter(Boolean);
  }

  function duelEstimate(mon, enemy) {
    const foe = { id: enemy.id, level: enemy.level, shiny: false, rank: 0 };
    const allyStats = battleStats(mon);
    const enemyStats = battleStats(foe);
    // 资料缺失的物种（例如游戏新加、DATA 还没收录的特殊个体）返回一份「打不过」的保守估计，
    // 不能让这里的空指针把整轮配队打断（issue #2：圣诞皮卡丘 90125）。
    if (!allyStats || !enemyStats) {
      return { clears: false, tempo: -99, turnsToWin: Infinity, turnsToLose: 0, outgoing: 0, incoming: 0 };
    }
    const outgoing = bestDamageMove(mon, foe).damage;
    const incoming = bestDamageMove(foe, mon, { enemy: true }).damage;
    const turnsToWin = Math.ceil(enemyStats.hp / Math.max(1, outgoing));
    const turnsToLose = Math.ceil(allyStats.hp / Math.max(1, incoming));
    const movesFirst = allyStats.spe >= enemyStats.spe;
    const clears = turnsToWin < turnsToLose || (turnsToWin === turnsToLose && movesFirst);
    const tempo = turnsToLose - turnsToWin + (movesFirst ? 0.25 : 0);
    return { clears, tempo, turnsToWin, turnsToLose, outgoing, incoming };
  }

  function battleProfile(mon, enemies) {
    const duels = enemies.map((enemy) => duelEstimate(mon, enemy));
    if (!duels.length) return { score: 0, clears: 0, worstTempo: 0, duels: [] };
    const clears = duels.filter((duel) => duel.clears).length;
    const averageTempo = duels.reduce((sum, duel) => sum + duel.tempo, 0) / duels.length;
    const worstTempo = Math.min(...duels.map((duel) => duel.tempo));
    return { score: clears * 70 + averageTempo * 18 + worstTempo * 8, clears, worstTempo, duels };
  }

  function scaledBossTeam(chapterIndex) {
    const item = chapter(chapterIndex);
    const raw = item?.boss?.team || [];
    if (!raw.length) return [];
    const rawAce = Math.max(...raw.map(([, level]) => Number(level) || 1));
    const ace = Number(item.boss.ace ?? item.ace) + Number(item.boss.aceOffset || 0);
    return raw.map(([id, level]) => ({
      id: Number(id),
      level: ace > 0 ? Math.round(Number(level) * ace / rawAce) : Number(level),
    }));
  }

  function chapterGymTrainerCount(chapterIndex) {
    const item = chapter(chapterIndex);
    if (!item?.boss?.badge || item.boss.champion || item.league) return 0;
    const ordinal = DATA.chapters.filter((candidate) => (
      candidate.region === item.region && candidate.index <= chapterIndex && candidate.boss?.badge
    )).length;
    const counts = DATA.battle?.gymTrainers?.counts || [1, 2, 2, 3];
    return counts[Math.min(Math.max(ordinal, 1), counts.length) - 1] || 0;
  }

  function routeThreats(save, item, route) {
    const at = Number(save?.lastTick) || Date.now();
    const phase = currentDaytimePhase(save, item.index);
    const weather = currentWeatherForRoute(save, item, route, at, phase);
    const weights = routeWeights(route, phase, weather);
    const level = Math.max(1, Number(route.levelBand?.[1] || item.ace || 1));
    const explicit = (route.species || []).map((id) => Number(id)).filter((id) => species(id));
    const ids = explicit.length ? explicit.map((id) => projectEnemySpeciesId(id, level)) : Object.entries(weights)
      .filter(([id, weight]) => species(Number(id)) && Number(weight) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]) || Number(a[0]) - Number(b[0]))
      .slice(0, 6)
      .map(([id]) => Number(id));
    const pool = ids.map((id) => ({ id, level }));
    if (pool.length) return pool;
    return scaledBossTeam(item.index).slice(0, 3).map((foe) => ({ ...foe, level: Math.min(foe.level, level) }));
  }

  function projectEnemySpeciesId(speciesId, level) {
    let id = Number(speciesId);
    const visited = new Set([id]);
    for (let depth = 0; depth < 4; depth += 1) {
      const options = (DATA.evolutions?.[id] || []).filter((option) => (
        option.level != null ? level >= option.level : level >= (DATA.battle?.trainerItemEvolutionLevel ?? 40)
      )).filter((option) => species(option.to) && !visited.has(Number(option.to)));
      if (!options.length) break;
      id = Number(options.sort((a, b) => baseStatTotal(b.to) - baseStatTotal(a.to))[0].to);
      visited.add(id);
    }
    return id;
  }

  function scaledFixedTrainerTeam(item, step) {
    const raw = step.team || [];
    if (!raw.length) return [];
    if (!step.scale || !item.ace) return raw.map(([id, level]) => ({ id: Number(id), level: Number(level) }));
    const rawAce = Math.max(...raw.map(([, level]) => Number(level) || 1));
    const precedingRoute = [...(item.steps || [])].slice(0, step.stepIndex).reverse().find((candidate) => candidate.kind === "route");
    const routeLevel = Number(precedingRoute?.levelBand?.[1] || item.ace);
    const target = step.below == null ? routeLevel : Math.min(routeLevel, Number(item.ace) - Number(step.below));
    return raw.map(([id, level]) => ({ id: Number(id), level: Math.round(Number(level) * target / rawAce) }));
  }

  function savedChapterBattleSequence(save, chapterIndex) {
    if (Number(save?.adv?.chapter) !== Number(chapterIndex) || !Array.isArray(save?.adv?.nodes)) return [];
    const item = chapter(chapterIndex);
    const sequence = [];
    for (const [nodeIndex, node] of save.adv.nodes.entries()) {
      if (node?.type === "heal") {
        sequence.push({ kind: "heal", stepIndex: nodeIndex, name: node.name || "Heal" });
        continue;
      }
      if (node?.type === "wild" || node?.type === "static") {
        if (species(Number(node.id))) sequence.push({
          kind: node.type,
          stepIndex: nodeIndex,
          name: node.name,
          enemies: [{ id: Number(node.id), level: Math.max(1, Number(node.level) || Number(item?.ace) || 1) }],
          boss: node.type === "static" && !!(node.raid || node.zone),
          damageMultiplier: DATA.battle?.enemyDamage?.[node.type] ?? (node.type === "wild" ? 0.85 : 1),
        });
        continue;
      }
      if (node?.type === "trainer") {
        const explicit = (node.team || []).map((entry) => Array.isArray(entry) ? { id: Number(entry[0]), level: Number(entry[1]) } : null).filter((entry) => species(entry?.id));
        const pool = (node.pool || []).map((entry) => typeof entry === "object" ? entry : { id: entry, level: item?.ace }).filter((entry) => species(Number(entry?.id)));
        const size = Math.max(1, Number(node.size) || explicit.length || Math.min(3, pool.length) || 1);
        const enemies = explicit.length ? explicit : Array.from({ length: size }, (_, index) => {
          const source = pool[index % Math.max(1, pool.length)];
          const level = Math.max(1, Number(source?.level) || Number(item?.ace) || 1);
          return { id: projectEnemySpeciesId(Number(source?.id), level), level };
        }).filter((entry) => species(entry.id));
        if (enemies.length) sequence.push({
          kind: node.gymTrainer ? "gym-trainer" : "trainer",
          stepIndex: nodeIndex,
          name: node.name || node.trainer,
          enemies,
          slots: node.double || enemies.length === 2 ? 2 : 1,
          damageMultiplier: node.gymTrainer ? DATA.battle?.gymTrainers?.damage ?? 0.8 : DATA.battle?.enemyDamage?.trainer ?? 0.9,
        });
        continue;
      }
      if (node?.type === "gym") {
        const enemies = scaledBossTeam(chapterIndex);
        if (enemies.length) sequence.push({
          kind: "leader",
          stepIndex: nodeIndex,
          name: node.gym?.leader || item?.boss?.name || node.name,
          enemies,
          slots: node.gym?.double || item?.boss?.double ? 2 : 1,
          damageMultiplier: (DATA.battle?.gymDamage ?? 1.3) * Number(node.gym?.power || item?.boss?.power || 1),
          hpMultiplier: (DATA.battle?.gymHpMult ?? 1.3) * Number(node.gym?.power || item?.boss?.power || 1) * Math.max(1, 6 / enemies.length) ** (DATA.battle?.gymTeamExp ?? 0.7),
        });
      }
    }
    return sequence;
  }

  function chapterBattleSequence(save, chapterIndex) {
    const item = chapter(chapterIndex);
    if (!item) return [];
    const saved = savedChapterBattleSequence(save, chapterIndex);
    if (saved.length) return saved;
    const sequence = [];
    for (const step of item.steps || []) {
      if (step.kind === "heal") {
        sequence.push({ kind: "heal", stepIndex: step.stepIndex, name: step.name || "Heal" });
        continue;
      }
      if (step.kind === "route") {
        const threats = routeThreats(save, item, step);
        const wildCount = Number(step.wild || 0);
        const trainerCount = Number(step.trainers || 0);
        const total = wildCount + trainerCount;
        let wildIndex = 0;
        let trainerIndex = 0;
        for (let index = 0; index < total; index += 1) {
          const trainersDue = Math.floor((index + 1) * trainerCount / Math.max(1, total));
          const kind = trainerIndex < trainersDue ? "trainer" : "wild";
          const threatIndex = kind === "trainer" ? trainerIndex + 1 : wildIndex;
          if (threats.length) sequence.push({
            kind,
            stepIndex: step.stepIndex,
            name: step.name,
            enemies: Array.from({ length: kind === "trainer" ? 1 + trainerIndex % 3 : 1 }, (_, offset) => threats[(threatIndex + offset) % threats.length]),
            slots: kind === "trainer" && trainerIndex % 2 === 0 && 1 + trainerIndex % 3 >= 2 ? 2 : 1,
            damageMultiplier: DATA.battle?.enemyDamage?.[kind] ?? (kind === "trainer" ? 0.9 : 0.85),
          });
          if (kind === "trainer") trainerIndex += 1;
          else wildIndex += 1;
        }
        continue;
      }
      if (step.kind === "trainer") {
        const enemies = scaledFixedTrainerTeam(item, step);
        if (enemies.length) sequence.push({ kind: "trainer", stepIndex: step.stepIndex, name: step.name, enemies, slots: step.double ? 2 : 1, damageMultiplier: DATA.battle?.enemyDamage?.trainer ?? 0.9 });
        continue;
      }
      if (step.kind === "static" && step.id) {
        sequence.push({ kind: "static", stepIndex: step.stepIndex, name: step.name, enemies: [{ id: Number(step.id), level: Number(step.level || item.ace || 1) }], boss: true, damageMultiplier: DATA.battle?.enemyDamage?.static ?? 1, hpMultiplier: 1 + (DATA.battle?.enemyHpPerAlly ?? 0.7) * 5 });
        continue;
      }
      if (step.kind === "gym") {
        const leader = scaledBossTeam(chapterIndex);
        const below = DATA.battle?.gymTrainers?.below || [4, 2, 2];
        const count = chapterGymTrainerCount(chapterIndex);
        for (let index = 0; index < count; index += 1) {
          const source = leader[index % Math.max(1, leader.length)];
          if (source) sequence.push({ kind: "gym-trainer", stepIndex: step.stepIndex, name: step.name, enemies: [{ id: source.id, level: Math.max(1, Number(item.ace) - below[Math.min(index, below.length - 1)]) }], damageMultiplier: DATA.battle?.gymTrainers?.damage ?? 0.8 });
        }
        if (leader.length) {
          const power = Number(step.power || item.boss?.power || 1);
          sequence.push({
            kind: "leader",
            stepIndex: step.stepIndex,
            name: item.boss?.name || step.name,
            enemies: leader,
            slots: step.double || item.boss?.double ? 2 : 1,
            damageMultiplier: (DATA.battle?.gymDamage ?? 1.3) * power,
            hpMultiplier: (DATA.battle?.gymHpMult ?? 1.3) * power * Math.max(1, 6 / leader.length) ** (DATA.battle?.gymTeamExp ?? 0.7),
          });
        }
      }
    }
    return sequence;
  }

  function freshBattleUnit(mon, hpMultiplier = 1) {
    const stats = battleStats(mon);
    const maxHp = Math.max(1, Math.floor((stats?.hp || 1) * hpMultiplier));
    return { ...mon, maxHp, hp: maxHp, status: null, statusLeft: 0, confused: 0, proc: {}, active: false };
  }

  function battleMatchup(ally, enemy, damageMultiplier) {
    const outgoing = Math.max(1, bestDamageMove(ally, enemy).damage);
    const incoming = Math.max(1, bestDamageMove(enemy, ally, { damageMultiplier }).damage);
    const allyFirst = (battleStats(ally)?.spe || 0) >= (battleStats(enemy)?.spe || 0);
    return { outgoing, incoming, allyFirst };
  }

  function pickBattleAllies(allies, enemies, slots, damageMultiplier) {
    const livingEnemies = enemies.filter((enemy) => enemy.hp > 0);
    const ranked = allies.filter((ally) => ally.hp > 0).map((ally, index) => {
      const value = livingEnemies.reduce((sum, enemy) => {
        const matchup = battleMatchup(ally, enemy, damageMultiplier);
        return sum + matchup.outgoing / matchup.incoming + (matchup.allyFirst ? 0.01 : 0);
      }, 0) / Math.max(1, livingEnemies.length);
      return { ally, index, value };
    }).sort((a, b) => b.value - a.value || a.index - b.index);
    const selected = new Set(ranked.slice(0, slots).map((entry) => entry.ally));
    for (const ally of allies) {
      if (ally.active && !selected.has(ally)) ally.confused = 0;
      ally.active = selected.has(ally);
    }
    return ranked.slice(0, slots).map((entry) => entry.ally);
  }

  function statusEffectOf(move) {
    const row = DATA.statusMoves?.[move?.key];
    if (!row) return null;
    const guaranteed = new Set(["spore", "sacred-fire", "nuzzle", "zap-cannon", "inferno", "dynamic-punch"]);
    const cap = guaranteed.has(move.key) ? 100 : move.power > 0 ? 30 : 70;
    return { status: row[0] === "tri" ? "paralysis" : row[0], chance: Math.min(Number(row[1]) || 0, cap, Number(move.accuracy) || 100) / 100 };
  }

  function canInflictStatus(unit, status) {
    if (status === "confusion") return !unit.confused;
    if (unit.status) return false;
    const types = species(unit.id)?.t || [];
    return !(status === "burn" && types.includes("fire")
      || status === "poison" && (types.includes("poison") || types.includes("steel"))
      || status === "freeze" && types.includes("ice"));
  }

  function applyBattleStatus(unit, status) {
    if (!canInflictStatus(unit, status)) return false;
    if (status === "confusion") unit.confused = 5;
    else {
      unit.status = status;
      unit.statusLeft = status === "sleep" ? (unit.boss ? DATA.battle?.bossStatus?.lockMax || 2 : 3)
        : status === "freeze" ? (unit.boss ? DATA.battle?.bossStatus?.lockMax || 2 : Math.round(1 / (DATA.battle?.thawChance || 0.2)))
          : status === "paralysis" ? (DATA.battle?.statusFx?.paralysisTurns || 3)
            : (unit.boss ? DATA.battle?.bossStatus?.dotTurns || 4 : DATA.battle?.statusFx?.dotTurns || 5);
    }
    return true;
  }

  function procBattleStatus(attacker, defender, effect, key) {
    if (!effect || !canInflictStatus(defender, effect.status)) return false;
    const meterKey = `${key}:${effect.status}:${defender.uid || defender.id}`;
    attacker.proc[meterKey] = (attacker.proc[meterKey] || 0) + effect.chance;
    if (attacker.proc[meterKey] < 1) return false;
    attacker.proc[meterKey] -= 1;
    return applyBattleStatus(defender, effect.status);
  }

  function statusMoveAgainst(attacker, defender) {
    let selected = null;
    for (const move of learnedMoves(species(attacker.id), attacker.level, false)) {
      const effect = move.power <= 0 && statusEffectOf(move);
      if (effect && canInflictStatus(defender, effect.status) && typeEffect(move.type, species(defender.id)?.t) !== 0) selected = { move, effect };
    }
    return selected;
  }

  function battleSpeed(unit) {
    return (battleStats(unit)?.spe || 1) * (unit.status === "paralysis" ? 0.25 : 1);
  }

  function beforeBattleAction(unit) {
    if (unit.status === "sleep") {
      if (unit.statusLeft > 0) {
        unit.statusLeft -= 1;
        return { skip: true };
      }
      unit.status = null;
    } else if (unit.status === "freeze") {
      if (unit.statusLeft > 0) {
        unit.statusLeft -= 1;
        return { skip: true };
      }
      unit.status = null;
    } else if (unit.status === "paralysis") {
      unit.statusLeft -= 1;
      const paralysisChance = unit.boss ? DATA.battle?.bossStatus?.paralysisBlock || 0.2 : DATA.battle?.fullParalysisChance || 0.25;
      unit.paraCycle = ((unit.paraCycle || 0) + 1) % Math.max(1, Math.round(1 / paralysisChance));
      if (unit.paraCycle === 1) return { skip: true };
      if (unit.statusLeft <= 0) unit.status = null;
    }
    if (unit.confused > 0) {
      unit.confused -= 1;
      unit.confusionCycle = ((unit.confusionCycle || 0) + 1) % Math.max(1, Math.round(1 / (DATA.battle?.confusionSelfHitChance || 1 / 3)));
      if (unit.confusionCycle === 1) {
        const stats = battleStats(unit);
        if (!stats) return { skip: true };
        const damage = Math.max(1, Math.floor((2 * unit.level / 5 + 2) * 40 * stats.atk / Math.max(1, stats.def) / 50 + 2));
        unit.hp = Math.max(0, unit.hp - damage);
        return { skip: true, selfDamage: damage };
      }
    }
    return { skip: false };
  }

  function afterBattleAction(unit) {
    if (unit.status !== "burn" && unit.status !== "poison") return 0;
    const damage = Math.max(1, Math.floor(unit.maxHp / (unit.boss ? DATA.battle?.bossStatus?.hurt || 60 : 8)));
    unit.hp = Math.max(0, unit.hp - damage);
    unit.statusLeft -= 1;
    if (unit.statusLeft <= 0 && unit.hp > 0) unit.status = null;
    return damage;
  }

  function chooseBattleTarget(attacker, targets, allySide) {
    if (!allySide) return targets[0] || null;
    return targets.map((target, index) => {
      const move = bestDamageMove(attacker, target);
      return { target, index, value: move.damage / Math.max(1, target.hp) };
    }).sort((a, b) => b.value - a.value || a.index - b.index)[0]?.target || null;
  }

  function performBattleAction(attacker, defender, allySide, damageMultiplier) {
    const statusMove = statusMoveAgainst(attacker, defender);
    if (statusMove) {
      attacker.statusChoice = (attacker.statusChoice || 0) + (DATA.battle?.statusMoveChance || 0.3);
      if (attacker.statusChoice >= 1) {
        attacker.statusChoice -= 1;
        procBattleStatus(attacker, defender, statusMove.effect, `status:${statusMove.move.key}`);
        return 0;
      }
    }
    const selected = bestDamageMove(attacker, defender, allySide ? null : { damageMultiplier });
    const damage = Math.max(1, Math.floor(selected.damage));
    defender.hp = Math.max(0, defender.hp - damage);
    if (defender.hp > 0) {
      if (defender.status === "freeze" && selected.move?.type === "fire") defender.status = null;
      procBattleStatus(attacker, defender, statusEffectOf(selected.move), `damage:${selected.move?.key}`);
    }
    return damage;
  }

  function simulateDeterministicBattle(allies, encounter) {
    const detail = { kind: encounter.kind, name: encounter.name, enemies: [], allyKos: [] };
    for (const ally of allies) Object.assign(ally, { confused: 0, active: false });
    const enemies = (encounter.enemies || []).map((enemySpec, index) => ({
      ...freshBattleUnit({ uid: `enemy-${index}`, id: enemySpec.id, level: enemySpec.level, shiny: false, rank: 0 }, encounter.hpMultiplier || 1),
      boss: !!encounter.boss,
    }));
    const slots = Math.max(1, Math.min(Number(encounter.slots) || 1, enemies.length, allies.length));
    let rounds = 0;
    while (enemies.some((enemy) => enemy.hp > 0) && allies.some((ally) => ally.hp > 0) && rounds < (Number(encounter.roundLimit) || 200)) {
      rounds += 1;
      const activeEnemies = enemies.filter((enemy) => enemy.hp > 0).slice(0, slots);
      const activeAllies = pickBattleAllies(allies, activeEnemies, slots, encounter.damageMultiplier || 1);
      const queue = [
        ...activeAllies.map((unit) => ({ unit, allySide: true })),
        ...activeEnemies.map((unit) => ({ unit, allySide: false })),
      ].sort((a, b) => battleSpeed(b.unit) - battleSpeed(a.unit) || Number(!b.allySide) - Number(!a.allySide));
      for (const action of queue) {
        if (action.unit.hp <= 0) continue;
        const targets = (action.allySide ? activeEnemies : activeAllies).filter((unit) => unit.hp > 0);
        const target = chooseBattleTarget(action.unit, targets, action.allySide);
        if (!target) continue;
        const before = beforeBattleAction(action.unit);
        if (!before.skip) performBattleAction(action.unit, target, action.allySide, encounter.damageMultiplier || 1);
        afterBattleAction(action.unit);
        if (action.allySide && action.unit.hp <= 0 && !detail.allyKos.includes(action.unit.uid)) detail.allyKos.push(action.unit.uid);
        if (!action.allySide && target.hp <= 0 && !detail.allyKos.includes(target.uid)) detail.allyKos.push(target.uid);
      }
    }
    detail.enemies = enemies.map((enemy) => ({ id: enemy.id, level: enemy.level, maxHp: enemy.maxHp, turns: rounds, remainingHp: Math.max(0, enemy.hp), status: enemy.status }));
    return { win: !enemies.some((enemy) => enemy.hp > 0), detail };
  }

  function simulateChapterTeam(save, team, chapterIndex) {
    const allies = team.map((mon) => freshBattleUnit({ ...mon }));
    const sequence = chapterBattleSequence(save, chapterIndex);
    const details = [];
    let completed = 0;
    let reachedLeader = false;
    for (const encounter of sequence) {
      if (encounter.kind === "heal") {
        for (const ally of allies) Object.assign(ally, { hp: ally.maxHp, status: null, statusLeft: 0, confused: 0 });
        details.push({ kind: "heal", name: encounter.name });
        continue;
      }
      if (encounter.kind === "leader") reachedLeader = true;
      const result = simulateDeterministicBattle(allies, encounter);
      details.push(result.detail);
      if (!result.win) {
        const totalHp = allies.reduce((sum, ally) => sum + Math.max(0, ally.hp), 0);
        const totalMax = allies.reduce((sum, ally) => sum + ally.maxHp, 0) || 1;
        return { clear: false, reachedLeader, completed, total: sequence.filter((item) => item.kind !== "heal").length, remainingHp: totalHp / totalMax, failedAt: encounter.kind, details };
      }
      completed += 1;
    }
    const totalHp = allies.reduce((sum, ally) => sum + Math.max(0, ally.hp), 0);
    const totalMax = allies.reduce((sum, ally) => sum + ally.maxHp, 0) || 1;
    return { clear: true, reachedLeader, completed, total: completed, remainingHp: totalHp / totalMax, failedAt: null, details };
  }

  function chapterSimulationScore(result) {
    const progress = result.total ? result.completed / result.total : 0;
    return (result.clear ? 1_000_000_000 : 0) + (result.reachedLeader ? 10_000_000 : 0) + progress * 1_000_000 + result.remainingHp * 10_000;
  }

  // ── 本章「已通过」的阵容 ──────────────────────────────────────────────
  // 真机症状（2026-12-02 日志）：同一章 21:30 通过（剩 72%）、21:32 又报「没有能通过
  // 整章校验的阵容」、21:33 再通过、21:39 又失败。模拟里没有随机数，晃的是**候选**：
  // 升级 / 观察到新对手之后贪心起点变了，整章重排落到一个更差的局部解，于是把已经
  // 验证过的阵容丢掉、报「未应用」、等下一次重算 —— 等级涨了反而更难，完全反了。
  // 这里把「整章通过」的结果按章记账（落盘，刷新不丢），重排没赢过它就沿用它。
  const PUSH_BEST_LIMIT = 12;

  function sameUidSet(left, right) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.map(String).sort().join("|") === right.map(String).sort().join("|");
  }

  function pushBestRecord(chapterIndex) {
    const record = settings.pushBest?.[String(chapterIndex)];
    return record && Array.isArray(record.uids) && record.uids.length ? record : null;
  }

  function forgetPushBest(chapterIndex) {
    if (!settings.pushBest?.[String(chapterIndex)]) return;
    delete settings.pushBest[String(chapterIndex)];
    saveSettings();
  }

  function rememberPushBest(chapterIndex, plan) {
    if (chapterIndex == null || !plan?.simulation?.clear) return;
    const uids = (plan.mons || []).map((mon) => String(mon.uid));
    if (!uids.length) return;
    const key = String(chapterIndex);
    const score = chapterSimulationScore(plan.simulation);
    const prior = settings.pushBest?.[key];
    if (prior && sameUidSet(prior.uids, uids) && Number(prior.score) >= score) return;
    settings.pushBest = { ...(settings.pushBest || {}) };
    settings.pushBest[key] = { uids, score, hp: plan.simulation.remainingHp, at: Date.now() };
    // 只留最近若干章，别把 localStorage 撑大。
    const keys = Object.keys(settings.pushBest);
    if (keys.length > PUSH_BEST_LIMIT) {
      keys
        .sort((a, b) => Number(settings.pushBest[a]?.at || 0) - Number(settings.pushBest[b]?.at || 0))
        .slice(0, keys.length - PUSH_BEST_LIMIT)
        .forEach((stale) => delete settings.pushBest[stale]);
    }
    saveSettings();
  }

  // 上次通过的那套现在还能不能过？过得了就交出去沿用；队员被放生 / 交换掉就作废。
  // 关键：判据是**重新跑一遍模拟**，不是记忆里的旧结论 —— 升级只会让它更好。
  function replayPushBest(chapterIndex) {
    const record = pushBestRecord(chapterIndex);
    if (!record) return null;
    let save;
    try { save = readSave(); } catch { return null; }
    const mons = record.uids
      .map((uid) => save.mons.find((mon) => String(mon.uid) === String(uid)))
      .filter(Boolean);
    if (mons.length !== record.uids.length) {
      forgetPushBest(chapterIndex);
      return null;
    }
    const simulation = simulateChapterTeam(save, mons, chapterIndex);
    if (!simulation.clear) return null;
    return { mons, simulation };
  }

  function removeClearlyDominatedCandidates(save, candidates, enemies, targetLevel) {
    if (candidates.length <= 6 || !enemies.length) return candidates;
    const profiles = new Map(candidates.map((mon) => [mon.uid, battleProfile(mon, enemies)]));
    return candidates.filter((candidate) => !candidates.some((other) => {
      if (other.uid === candidate.uid || teamIdentity(other) === teamIdentity(candidate)) return false;
      const candidateMeta = species(candidate.id);
      const otherMeta = species(other.id);
      if (!candidateMeta || !otherMeta || !otherMeta.t.includes(candidateMeta.t[0])) return false;
      const candidatePower = combinedStatValue(candidate);
      const otherPower = combinedStatValue(other);
      if (otherPower < candidatePower * 1.25) return false;
      const candidateFuture = baseStatTotal(projectedSpeciesId(save, candidate, targetLevel));
      const otherFuture = baseStatTotal(projectedSpeciesId(save, other, targetLevel));
      if (otherFuture < candidateFuture) return false;
      const candidateDuels = profiles.get(candidate.uid).duels;
      const otherDuels = profiles.get(other.uid).duels;
      return otherDuels.every((duel, index) => (
        duel.outgoing >= candidateDuels[index].outgoing
        && duel.incoming <= candidateDuels[index].incoming * 1.1
        && Number(duel.clears) >= Number(candidateDuels[index].clears)
      ));
    }));
  }

  function roamingLevelPriorityScore(level, preferredLevel = null) {
    if (!preferredLevel) return 0;
    const normalized = Number(level) || 0;
    return normalized >= preferredLevel
      ? 1_000 + (normalized - preferredLevel) * 4
      : -(preferredLevel - normalized) * 20;
  }

  function scoreCandidate(mon, enemies, continuitySet, selected, levelWeight = DEFAULT_LEVEL_WEIGHT, preferredLevel = null, save = null, targetLevel = null) {
    const meta = species(mon.id);
    if (!meta) return { score: -Infinity, reason: "缺少资料" };
    const stats = meta.s;
    const power = combinedStatValue(mon);
    const statMultiplier = combinedStatMultiplier(mon);
    const enemyList = enemies.length ? enemies : enemyProfiles([{ id: 1, level: mon.level }]);
    const normalizedTargetLevel = Math.max(mon.level, Number(targetLevel) || mon.level);
    const projectedId = projectedSpeciesId(save, mon, normalizedTargetLevel);
    const projectedPower = baseStatTotal(projectedId) * statMultiplier;
    const battle = battleProfile(mon, enemyList);
    const moves = learnedMoves(meta, mon.level);

    const offense = enemyList.reduce((sum, enemy) => {
      const best = moves.reduce((max, move) => {
        const stab = meta.t.includes(move.type) ? 1.5 : 1;
        return Math.max(max, move.power * effectiveAccuracy(move.accuracy) * stab * typeEffect(move.type, enemy.meta.t));
      }, 20);
      return sum + best;
    }, 0) / enemyList.length;

    const defense = enemyList.reduce((sum, enemy) => {
      const danger = Math.max(...enemy.meta.t.map((type) => typeEffect(type, meta.t)), 1);
      return sum + 1 / danger;
    }, 0) / enemyList.length;

    const samePrimary = selected.filter((item) => species(item.id)?.t?.[0] === meta.t[0]).length;
    const continuity = continuitySet.has(mon.uid) ? 6 : 0;
    const levelContribution = Math.min(100, mon.level) * levelWeight;
    const preferredLevelScore = roamingLevelPriorityScore(mon.level, preferredLevel);
    const score = power * 0.28 + projectedPower * 0.12 + offense * 0.45 + defense * 18
      + stats[5] * statMultiplier * 0.05 + battle.score
      + levelContribution + preferredLevelScore + continuity - samePrimary * 10;
    return {
      score,
      reason: `${language() === "en" ? "Combined stats" : "综合能力"}${power}（${combinedStatNote(mon)}） · ${language() === "en" ? "projected" : "培养目标"}${species(projectedId)?.n || projectedId}/${projectedPower.toFixed(0)} · ${language() === "en" ? "deterministic clears" : "确定性对位"}${battle.clears}/${enemyList.length} · Lv.${mon.level}`,
    };
  }

  function optimizeChapterTeam(save, candidates, initial, chapterIndex, scoreOptions, excludedSignatures) {
    if (chapterIndex == null || initial.length < 2 || !chapter(chapterIndex)?.steps?.length) return { team: initial, simulation: null };
    const continuity = new Set(save.teamSets?.list?.[4] || save.team || []);
    const ranked = candidates.map((mon) => ({
      mon,
      score: scoreCandidate(mon, scoreOptions.enemies, continuity, [], scoreOptions.levelWeight, scoreOptions.preferredLevel, save, scoreOptions.targetLevel).score,
    })).sort((a, b) => b.score - a.score);
    const identitySeen = new Set();
    const pool = [...initial, ...ranked.map((entry) => entry.mon)].filter((mon) => {
      const key = `${teamIdentity(mon)}|${mon.uid}`;
      if (identitySeen.has(key)) return false;
      identitySeen.add(key);
      return true;
    }).slice(0, TEAM_POOL_LIMIT);
    const evaluations = new Map();
    const evaluate = (team) => {
      const signature = team.map((mon) => mon.uid).sort().join("|");
      if (excludedSignatures.has(signature)) return { score: -Infinity, result: null };
      if (evaluations.has(signature)) return evaluations.get(signature);
      const result = simulateChapterTeam(save, team, chapterIndex);
      const evaluated = { score: chapterSimulationScore(result), result };
      evaluations.set(signature, evaluated);
      return evaluated;
    };
    let bestTeam = initial.slice();
    let best = evaluate(bestTeam);
    for (let slot = 0; slot < bestTeam.length; slot += 1) {
      for (const candidate of pool) {
        if (bestTeam.some((mon, index) => index !== slot && teamMembersConflict(mon, candidate))) continue;
        const trial = bestTeam.slice();
        trial[slot] = candidate;
        const evaluated = evaluate(trial);
        if (evaluated.score > best.score + 1e-9) {
          bestTeam = trial;
          best = evaluated;
        }
      }
    }
    return { team: bestTeam, simulation: best.result };
  }

  async function optimizeChapterTeamCooperatively(save, candidates, initial, chapterIndex, scoreOptions, excludedSignatures) {
    if (chapterIndex == null || initial.length < 2 || !chapter(chapterIndex)?.steps?.length) return { team: initial, simulation: null };
    const continuity = new Set(save.teamSets?.list?.[4] || save.team || []);
    const ranked = candidates.map((mon) => ({
      mon,
      score: scoreCandidate(mon, scoreOptions.enemies, continuity, [], scoreOptions.levelWeight, scoreOptions.preferredLevel, save, scoreOptions.targetLevel).score,
    })).sort((a, b) => b.score - a.score);
    const seen = new Set();
    // 池子大小：原来只取 12 只，坐标下降一轮 6×12=72 次模拟。真机 2026-12-05 实测
    // 玩家有 419 只（71 只 Lv.100），砍到 12 只后好组合根本没进搜索空间，
    // 日志一直是「走完 4/5 个节点，打完剩 0% 血」。扩到 30 只，6×30=180 次，
    // 纯算术模拟仍然远低于 5 秒预算。
    const pool = [...initial, ...ranked.map((entry) => entry.mon)].filter((mon) => {
      const key = `${teamIdentity(mon)}|${mon.uid}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, TEAM_POOL_LIMIT);
    const cache = new Map();
    const evaluate = (team) => {
      const signature = team.map((mon) => mon.uid).sort().join("|");
      if (excludedSignatures.has(signature)) return { score: -Infinity, result: null };
      if (!cache.has(signature)) {
        const result = simulateChapterTeam(save, team, chapterIndex);
        cache.set(signature, { score: chapterSimulationScore(result), result });
      }
      return cache.get(signature);
    };
    let bestTeam = initial.slice();
    let best = evaluate(bestTeam);
    let evaluations = 1;
    for (let slot = 0; slot < bestTeam.length; slot += 1) {
      for (const candidate of pool) {
        if (bestTeam.some((mon, index) => index !== slot && teamMembersConflict(mon, candidate))) continue;
        const trial = bestTeam.slice();
        trial[slot] = candidate;
        const evaluated = evaluate(trial);
        if (evaluated.score > best.score + 1e-9) {
          bestTeam = trial;
          best = evaluated;
        }
        evaluations += 1;
        if (evaluations % 4 === 0) await sleep(0);
      }
    }
    return { team: bestTeam, simulation: best.result };
  }

  function chapterOptimizationWorker(event) {
    const { allies: allyRows, sequence, initialUids, excludedSignatures, teamApart = [] } = event.data;
    // 与主线程 `teamMembersConflict` 同规则；worker 里只能靠传进来的数据（TEAM_APART 成对互斥）。
    const workerConflict = (a, b) => a.identity === b.identity
      || teamApart.some(([id, ids]) => (a.id === id && ids.includes(b.id)) || (b.id === id && ids.includes(a.id)));
    const allyByUid = new Map(allyRows.map((ally) => [ally.uid, ally]));
    const excluded = new Set(excludedSignatures);
    const simulate = (uids) => {
      const allies = uids.map((uid) => ({ ...allyByUid.get(uid), hp: allyByUid.get(uid).maxHp }));
      let completed = 0;
      let reachedLeader = false;
      const details = [];
      const total = sequence.filter((entry) => entry.kind !== "heal").length;
      for (const encounter of sequence) {
        if (encounter.kind === "heal") {
          for (const ally of allies) ally.hp = ally.maxHp;
          details.push({ kind: "heal", name: encounter.name });
          continue;
        }
        if (encounter.kind === "leader") reachedLeader = true;
        const detail = { kind: encounter.kind, name: encounter.name, enemies: [], allyKos: [] };
        for (const enemy of encounter.enemies) {
          let enemyHp = enemy.maxHp;
          let turns = 0;
          while (enemyHp > 0 && allies.some((ally) => ally.hp > 0)) {
            const matchup = allies.filter((ally) => ally.hp > 0).map((ally) => {
              const values = ally.matchups[enemy.key];
              return { ally, ...values, value: values.outgoing / values.incoming + ally.hp / ally.maxHp * 0.25 + (values.allyFirst ? 0.2 : 0) };
            }).sort((a, b) => b.value - a.value || String(a.ally.uid).localeCompare(String(b.ally.uid)))[0];
            if (!matchup) break;
            const { ally, outgoing, incoming, allyFirst } = matchup;
            const turnsToWin = Math.ceil(enemyHp / outgoing);
            const enemyHitsBeforeWin = allyFirst ? Math.max(0, turnsToWin - 1) : turnsToWin;
            const hitsToAllyKo = Math.ceil(ally.hp / incoming);
            if (enemyHitsBeforeWin < hitsToAllyKo) {
              ally.hp -= enemyHitsBeforeWin * incoming;
              enemyHp = 0;
              turns += turnsToWin;
            } else {
              const allyAttacks = allyFirst ? hitsToAllyKo : Math.max(0, hitsToAllyKo - 1);
              enemyHp -= allyAttacks * outgoing;
              ally.hp = 0;
              turns += hitsToAllyKo;
              detail.allyKos.push(ally.uid);
            }
          }
          detail.enemies.push({ id: enemy.id, level: enemy.level, maxHp: enemy.maxHp, turns, remainingHp: Math.max(0, enemyHp) });
          if (enemyHp > 0) {
            details.push(detail);
            const remainingHp = allies.reduce((sum, ally) => sum + Math.max(0, ally.hp), 0) / (allies.reduce((sum, ally) => sum + ally.maxHp, 0) || 1);
            return { clear: false, reachedLeader, completed, total, remainingHp, failedAt: encounter.kind, details };
          }
        }
        details.push(detail);
        completed += 1;
      }
      const remainingHp = allies.reduce((sum, ally) => sum + Math.max(0, ally.hp), 0) / (allies.reduce((sum, ally) => sum + ally.maxHp, 0) || 1);
      return { clear: true, reachedLeader, completed, total: completed, remainingHp, failedAt: null, details };
    };
    const score = (result) => (result.clear ? 1_000_000_000 : 0) + (result.reachedLeader ? 10_000_000 : 0)
      + (result.total ? result.completed / result.total : 0) * 1_000_000 + result.remainingHp * 10_000;
    const cache = new Map();
    const evaluate = (uids) => {
      const signature = [...uids].sort().join("|");
      if (excluded.has(signature)) return { score: -Infinity, result: null };
      if (!cache.has(signature)) {
        const result = simulate(uids);
        cache.set(signature, { score: score(result), result });
      }
      return cache.get(signature);
    };
    let bestUids = [...initialUids];
    let best = evaluate(bestUids);
    for (let slot = 0; slot < bestUids.length; slot += 1) {
      for (const candidate of allyRows) {
        if (bestUids.some((uid, index) => index !== slot && workerConflict(allyByUid.get(uid), candidate))) continue;
        const trial = [...bestUids];
        trial[slot] = candidate.uid;
        const evaluated = evaluate(trial);
        if (evaluated.score > best.score + 1e-9) {
          bestUids = trial;
          best = evaluated;
        }
      }
    }
    self.postMessage({ uids: bestUids, simulation: best.result });
  }

  async function optimizeChapterTeamAsync(save, candidates, initial, chapterIndex, scoreOptions, excludedSignatures) {
    if (chapterIndex == null || initial.length < 2 || !chapter(chapterIndex)?.steps?.length) return { team: initial, simulation: null };
    const continuity = new Set(save.teamSets?.list?.[4] || save.team || []);
    const ranked = candidates.map((mon) => ({
      mon,
      score: scoreCandidate(mon, scoreOptions.enemies, continuity, [], scoreOptions.levelWeight, scoreOptions.preferredLevel, save, scoreOptions.targetLevel).score,
    })).sort((a, b) => b.score - a.score);
    const seen = new Set();
    // 池子大小：原来只取 12 只，坐标下降一轮 6×12=72 次模拟。真机 2026-12-05 实测
    // 玩家有 419 只（71 只 Lv.100），砍到 12 只后好组合根本没进搜索空间，
    // 日志一直是「走完 4/5 个节点，打完剩 0% 血」。扩到 30 只，6×30=180 次，
    // 纯算术模拟仍然远低于 5 秒预算。
    const pool = [...initial, ...ranked.map((entry) => entry.mon)].filter((mon) => {
      const key = `${teamIdentity(mon)}|${mon.uid}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, TEAM_POOL_LIMIT);
    const sequence = chapterBattleSequence(save, chapterIndex);
    const enemyRows = new Map();
    const compactSequence = sequence.map((encounter) => ({
      kind: encounter.kind,
      name: encounter.name,
      enemies: (encounter.enemies || []).map((enemySpec) => {
        const key = `${enemySpec.id}|${enemySpec.level}|${encounter.damageMultiplier || 1}|${encounter.hpMultiplier || 1}`;
        if (!enemyRows.has(key)) {
          const enemy = freshBattleUnit({ id: enemySpec.id, level: enemySpec.level, shiny: false, rank: 0 }, encounter.hpMultiplier || 1);
          enemyRows.set(key, { key, id: enemy.id, level: enemy.level, maxHp: enemy.maxHp, damageMultiplier: encounter.damageMultiplier || 1, unit: enemy });
        }
        const { unit, damageMultiplier, ...row } = enemyRows.get(key);
        return row;
      }),
    }));
    const allies = pool.map((mon) => {
      const unit = freshBattleUnit({ ...mon });
      const matchups = Object.fromEntries([...enemyRows.values()].map((enemy) => [enemy.key, battleMatchup(unit, enemy.unit, enemy.damageMultiplier)]));
      return { uid: String(mon.uid), id: Number(mon.id), identity: teamIdentity(mon), maxHp: unit.maxHp, matchups };
    });
    if (typeof Worker !== "function") return optimizeChapterTeam(save, candidates, initial, chapterIndex, scoreOptions, excludedSignatures);
    const blobUrl = URL.createObjectURL(new Blob([`self.onmessage = ${chapterOptimizationWorker.toString()};`], { type: "text/javascript" }));
    try {
      const result = await new Promise((resolve, reject) => {
        const worker = new Worker(blobUrl);
        const timeout = setTimeout(() => { worker.terminate(); reject(new Error("battle worker timeout")); }, 5_000);
        worker.onmessage = (message) => { clearTimeout(timeout); worker.terminate(); resolve(message.data); };
        worker.onerror = (error) => { clearTimeout(timeout); worker.terminate(); reject(error); };
        worker.postMessage({ allies, sequence: compactSequence, initialUids: initial.map((mon) => String(mon.uid)), excludedSignatures: [...excludedSignatures], teamApart: [...SPECIAL_TEAM_APART].map(([id, ids]) => [id, ids.slice()]) });
      });
      const byUid = new Map(pool.map((mon) => [String(mon.uid), mon]));
      const team = result.uids.map((uid) => byUid.get(uid)).filter(Boolean);
      const strictSimulation = simulateChapterTeam(save, team, chapterIndex);
      if (strictSimulation.clear) return { team, simulation: strictSimulation };
      return optimizeChapterTeamCooperatively(save, candidates, initial, chapterIndex, scoreOptions, excludedSignatures);
    } catch (error) {
      log(`后台战斗模拟不可用，改用限量计算：${error.message}`);
      return optimizeChapterTeamCooperatively(save, candidates, initial, chapterIndex, scoreOptions, excludedSignatures);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  function recommendTeam(save, enemyIds, options) {
    const {
      excludedSignatures = new Set(),
      levelWeight = DEFAULT_LEVEL_WEIGHT,
      preferredLevel = null,
      targetLevel = null,
      chapterIndex = null,
      candidateOverride = null,
    } = options || {};
    const fallbackLevel = Math.max(1, Number(targetLevel) || 1);
    const enemies = enemyProfiles(enemyIds, fallbackLevel);
    const currentFive = new Set(save.teamSets?.list?.[4] || save.team || []);
    const rawCandidates = candidateOverride ?? teamCandidatesForRecommendation(save);
    // 资料缺失的物种不进评分：battleProfile / scoreCandidate 都按 DATA.species 算，
    // 查不到就会在 duelEstimate 里炸（issue #2：圣诞皮卡丘 90125）。跳过它们并写明编号，
    // 其余的照常配队；游戏新加了没收录的个体时也不至于整轮配队停摆。
    const candidateSpeciesKnown = (mon) => Boolean(species(mon?.id));
    const skippedSpeciesIds = [...new Set(rawCandidates.filter((mon) => !candidateSpeciesKnown(mon))
      .map((mon) => Number(mon?.id) || String(mon?.id)))];
    if (skippedSpeciesIds.length && typeof log === "function") {
      log(`配队跳过资料缺失的候选：${skippedSpeciesIds.join("、")}（其余成员照常配队）`, "error");
    }
    const knownCandidates = rawCandidates.filter(candidateSpeciesKnown);
    const candidates = removeClearlyDominatedCandidates(save, knownCandidates, enemies, fallbackLevel);
    const preferredUids = new Set(preferredTeamCandidates(save).map((mon) => String(mon.uid)));
    const availableIdentities = new Set(candidates.map(teamIdentity));
    const selected = [];
    const details = [];
    // 同组（beingOf）或 TEAM_APART 成对的不能同队 —— 和游戏拖人进队的去重规则一致。
    const conflicts = (mon, list) => list.some((other) => teamMembersConflict(mon, other));
    while (selected.length < 6 && selected.length < availableIdentities.size) {
      const ranked = candidates
        .filter((mon) => !conflicts(mon, selected))
        .map((mon) => ({ mon, ...scoreCandidate(mon, enemies, currentFive, selected, levelWeight, preferredLevel, save, fallbackLevel) }))
        .sort((a, b) => Number(preferredUids.has(String(b.mon.uid))) - Number(preferredUids.has(String(a.mon.uid))) || b.score - a.score);
      const choice = ranked[0];
      if (!choice) break;
      selected.push(choice.mon);
      details.push({ uid: choice.mon.uid, id: choice.mon.id, name: species(choice.mon.id)?.n || choice.mon.id, score: choice.score, reason: choice.reason });
    }

    const signature = selected.map((mon) => mon.uid).sort().join("|");
    if (excludedSignatures.has(signature) && availableIdentities.size > 6) {
      const last = selected.pop();
      details.pop();
      const replacement = candidates
        .filter((mon) => !conflicts(mon, selected) && !teamMembersConflict(mon, last))
        .map((mon) => ({ mon, ...scoreCandidate(mon, enemies, currentFive, selected, levelWeight, preferredLevel, save, fallbackLevel) }))
        .sort((a, b) => Number(preferredUids.has(String(b.mon.uid))) - Number(preferredUids.has(String(a.mon.uid))) || b.score - a.score)[0];
      if (replacement) {
        selected.push(replacement.mon);
        details.push({
          uid: replacement.mon.uid,
          id: replacement.mon.id,
          name: species(replacement.mon.id)?.n || replacement.mon.id,
          score: replacement.score,
          reason: replacement.reason,
        });
      }
    }
    return {
      mons: selected,
      details,
      enemyIds,
      signature: selected.map((mon) => mon.uid).sort().join("|"),
      simulation: null,
      optimization: chapterIndex == null ? null : {
        chapterIndex,
        candidates,
        enemies,
        levelWeight,
        preferredLevel,
        targetLevel: fallbackLevel,
        excludedSignatures: [...excludedSignatures],
      },
    };
  }

  function recommendRoamingTeam(save, enemyId) {
    const plan = recommendTeam(save, [enemyId], {
      levelWeight: COLLECTION_LEVEL_WEIGHT,
      preferredLevel: ROAMING_PREFERRED_LEVEL,
      targetLevel: 100,
      candidateOverride: settings.candidatePool.enabled ? preferredTeamCandidates(save) : null,
    });
    return plan;
  }

  function targetEnemiesForChapter(chapterIndex) {
    const item = chapter(chapterIndex);
    const levels = new Map(scaledBossTeam(chapterIndex).map(({ id, level }) => [id, level]));
    const observed = runtime.observedEnemies.get(chapterIndex) || new Set();
    const observedLevel = runtime.lastOpponent.get(chapterIndex)?.maxLevel || item?.ace || 1;
    for (const id of observed) levels.set(id, Math.max(levels.get(id) || 0, observedLevel));
    return [...levels].map(([id, level]) => ({ id, level }));
  }

  async function openScreen(name) {
    const button = document.querySelector(`#tabs [data-screen="${name}"]`);
    if (!button) {
      const error = new Error(`找不到${name}页面按钮`);
      if (!document.querySelector("#tabs [data-screen]")) error.uiNotReady = true;
      throw error;
    }
    if (!button.classList.contains("active")) {
      // 新版侧栏把活动 / 培育屋 / 地下通道收进了可折叠的 `.nav-grp`，
      // 折叠时那一层是 `inert`，点了不算数（见 expandNavGroup 的注释）。
      // 点完顺手把分组收回，别把二级菜单晾在侧栏上。
      const landed = await clickNavEntry(button, `${name}页面按钮`, async () => {
        await waitFor(() => button.classList.contains("active"), { label: `${name}页面` });
      });
      if (!landed) throw new Error(`${name}入口被折叠的分组挡住`);
    }
  }

  function raidDateKey(timestamp = Date.now()) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Paris",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(timestamp);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  }

  // ── 异色团体战的"进度" ───────────────────────────────────────────────
  // 真机 2026-12-10：异色团体战卡在 `adv.event.raid` 里跑了半个多小时，助手只会
  // 干等 + 二十分钟报一次「还没收尾」。用户原话：
  //   「这个为啥超时了，异色就是打的比较慢，只要左上角这个进度有变化就行」。
  // 左上角那张卡（`#chapter-btn`）对 raid 显示的是**大师球保底表** `n / 150`
  // （游戏内 `RAID.PITY = 150`，每次上球 +1、抓到清零），存档里对应
  // `raids.pity[地区] = { n, date }`；同一场里还有 `event.raid.loops`（第几次尝试）
  // 与 `raids.tries / raids.clears`。这几样只要动一个，就说明游戏自己在推进 ——
  // 异色慢是常态，不该按分钟判死。
  // 左上角那张「选择冒险」卡（`#chapter-btn`）才是玩家眼里的进度：有 raids 时游戏把
  // 大师球保底表画在 `.ac-lvl > .ac-pity > b` 里，形如 `102 / 150`（满了写 `Prête !`）。
  // 真机 2026-12-10 12:35 面板写 `0/150`、卡片上明明是 `102/150` —— 存档那条路
  // （`raids.pity[地区].date === event.raid.date`）靠不住，字段名/日期口径对不上。
  // 所以**以卡片为准**，存档只当兜底：用户要的就是"左上角那个数有没有变"。
  function raidCardGauge() {
    const card = document.querySelector("#chapter-btn");
    if (!card) return null;
    const node = card.querySelector(".ac-pity b") || card.querySelector(".ac-lvl");
    const text = (node?.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) return null;
    if (/Prête|Ready/i.test(text)) return { n: 150, max: 150 };
    const match = text.match(/(\d+)\s*\/\s*(\d+)/);
    if (!match) return null;
    const n = Number(match[1]);
    const max = Number(match[2]);
    if (!Number.isFinite(n) || !Number.isFinite(max) || !max) return null;
    return { n, max };
  }

  function raidProgressOf(save, gauge = null) {
    const raid = save?.adv?.event?.raid;
    if (!raid) return null;
    const pity = save?.raids?.pity?.[raid.reg];
    // 保底表按地区按天记：日期对不上说明是昨天的，别当成今天的进度。
    const saved = pity && pity.date === raid.date ? Number(pity.n) || 0 : 0;
    return {
      region: raid.reg || null,
      id: Number(raid.id) || 0,
      date: raid.date || "",
      loops: Number(raid.loops) || 0,
      tries: Number(save?.raids?.tries) || 0,
      clears: Number(save?.raids?.clears) || 0,
      // 卡片读到了就用卡片的，读不到才退回存档。
      pity: gauge ? gauge.n : saved,
      pityMax: gauge ? gauge.max : 150,
    };
  }

  // 签名只放"会自己变"的字段：动了 = 活着。换地区 / 换 boss / 换天也算动。
  function raidProgressKey(progress) {
    if (!progress) return "";
    return [progress.id, progress.date, progress.loops, progress.tries, progress.clears, `${progress.pity}/${progress.pityMax}`].join("|");
  }

  // 面板和日志共用一句话：「102/150」。第几次只有**真的读到**才写 ——
  // `event.raid.loops` 不在存档里时，原来那句「第 1 次」是假的（真机 12:35 就是）。
  function raidProgressText(progress) {
    if (!progress) return "";
    const head = `${progress.pity}/${progress.pityMax}`;
    if (!(progress.loops > 0)) return head;
    return language() === "en" ? `${head} · try ${progress.loops + 1}` : `${head} · 第 ${progress.loops + 1} 次`;
  }

  // 打完那一条要带上具体计数（用户 2026-12-10 12:38：「打完之后要把具体的计数输出来」）：
  // 地区 · boss | 保底 n/max | 今日第 k 次 | 累计 tries 局、抓到 clears。
  function raidSummaryText(progress) {
    if (!progress) return "";
    const zh = language() !== "en";
    const where = [
      progress.region ? t(progress.region) : "",
      progress.id ? species(progress.id)?.n || progress.id : "",
    ].filter(Boolean).join(" · ");
    const parts = [];
    if (where) parts.push(where);
    parts.push(`${zh ? "保底" : "gauge"} ${progress.pity}/${progress.pityMax}`);
    if (progress.loops > 0) parts.push(zh ? `今日第 ${progress.loops + 1} 次` : `try ${progress.loops + 1}`);
    parts.push(zh
      ? `累计 ${progress.tries} 局 · 抓到 ${progress.clears}`
      : `all-time ${progress.tries} runs · ${progress.clears} caught`);
    return parts.join(" | ");
  }

  // 每个 tick 在团体战分支里喂一口。只在"十分钟一点没动"时说话，且同一个签名只说一次。
  function noteRaidProgress(save, now = Date.now(), gauge = null) {
    const progress = raidProgressOf(save, gauge);
    if (!progress) return;
    const key = raidProgressKey(progress);
    runtime.raidProgress = progress;
    if (runtime.raidProgressKey !== key) {
      runtime.raidProgressKey = key;
      runtime.raidProgressAt = now;
      // 动过就允许下次卡住再报一条（换了一场 / 又动了十分钟）。
      runtime.raidStuckLogged = "";
      return;
    }
    if (runtime.raidStuckLogged === key) return;
    if (now - Number(runtime.raidProgressAt) < 10 * 60 * 1000) return;
    runtime.raidStuckLogged = key;
    log(`异色团体战十分钟没有推进（还停在 ${raidProgressText(progress)}），先照常等它；糖果 / 方块不耽误`, "error");
  }

  function raidSetupStatus(save, region) {
    const knownUids = new Set((save.mons || []).map((mon) => mon.uid));
    const team = (save.eventTeams?.[`raid:${region}`] || []).filter((uid) => knownUids.has(uid));
    const allies = (save.raids?.pick?.[region] || []).filter(Boolean);
    return {
      team,
      allies,
      ready: team.length >= 2 && allies.length >= 2,
    };
  }

  async function optimizeDailyRaidTeam(root, region) {
    const edit = await waitFor(
      () => root.querySelector(`[data-raid-edit="${region}"]`),
      { label: language() === "en" ? "raid team editor" : "团体战队伍编辑器" },
    );
    await pacedClick(edit, language() === "en" ? "raid team editor" : "团体战队伍编辑器");
    const optimize = await waitFor(
      () => document.querySelector("#evt-pick.open #evt-opt"),
      { label: language() === "en" ? "raid team optimize button" : "团体战队伍优化按钮" },
    );
    await pacedClick(optimize, language() === "en" ? "optimize raid team" : "优化团体战队伍");
    await waitFor(
      () => raidSetupStatus(readSave(), region).team.length >= 2,
      { label: language() === "en" ? "optimized raid team" : "优化后的团体战队伍" },
    );
    const close = await waitFor(
      () => document.querySelector("#evt-pick.open [data-evt-close]"),
      { label: language() === "en" ? "raid team close button" : "团体战队伍关闭按钮" },
    );
    await pacedClick(close, language() === "en" ? "close raid team editor" : "关闭团体战队伍编辑器");
    await waitFor(
      () => !document.querySelector("#evt-pick.open"),
      { label: language() === "en" ? "raid team editor close" : "团体战队伍编辑器关闭" },
    );
  }

  // 关掉盟友选择弹窗。不关的话它一直盖着界面 —— 后面每一次点击都会落在遮罩上，
  // 于是「超时」变成了「一直超时」。
  async function closeAllyPicker() {
    const dialog = document.querySelector("#modal-root.open .raid-dlg");
    if (!dialog) return;
    const close = dialog.querySelector(".dc-x") || document.querySelector("#modal-root.open .modal-actions .btn");
    if (close) {
      try { await pacedClick(close, "关闭盟友选择"); } catch { /* 点不到就算了，下面还会等它消失 */ }
    }
    await waitFor(() => !document.querySelector("#modal-root.open .raid-dlg"), { timeout: 3_000, label: "关闭盟友选择" })
      .catch(() => {});
  }

  // 游戏自己弹出来的盟友选择框（点「开始」后它还认为有槽没选好就会自己把 `Ze` 弹出来）：
  // 能选就选第一个，一个能选的都没有就关掉它 —— 绝不能让这层框盖着屏。
  async function pickFromAllyDialog() {
    const dialog = document.querySelector("#modal-root.open .raid-dlg");
    if (!dialog) return false;
    const pick = dialog.querySelector("[data-pick]");
    if (!pick) {
      await closeAllyPicker();
      return false;
    }
    await pacedClick(pick, language() === "en" ? "first available raid ally" : "第一个可用团体战盟友");
    await waitFor(
      () => !document.querySelector("#modal-root.open .raid-dlg"),
      { timeout: 4_000, label: language() === "en" ? "raid ally dialog close" : "盟友选择框关闭" },
    ).catch(() => {});
    return true;
  }

  // 游戏的弹窗是串行的（`a.UI.modal` 排在同一条链上）：前一个没关，后一个永远不开。
  // 连续把还开着的盟友框处理掉（能选就选、不能选就关），免得它们一个接一个冒出来卡死。
  async function drainAllyDialogs() {
    for (let index = 0; index < 4 && document.querySelector("#modal-root.open .raid-dlg"); index += 1) {
      await pickFromAllyDialog();
    }
  }

  // 每日团体战的盟友槽按钮。游戏把「存档里的 key 在名单里找不到」（换了 boss / 机器人
  // 重新生成 / 好友没了）也画成空槽（`rc-grp free`）——只看存档 pick 会以为已经选好、
  // 于是跳过这个槽；点「开始」后游戏又说「Choisis 2 alliés」把框弹回来。
  // 所以「这个槽选好了没有」一律以界面为准：非 free 才算选好。
  function allySlotButton(root, region, slot) {
    return root.querySelector(`[data-raid-slot="${region}|${slot}"]`);
  }

  async function selectFirstDailyRaidAllies(root, region) {
    await drainAllyDialogs();
    // 2026-12-24 真机：游戏 9c5cbb99cb 起给每日异色团体战加了「借来的宝可梦」（RAID 配置
    // `LENT:4`）—— 卡片上画的是好友借出的（`[data-raid-lend]`，空位由训练家补齐），开打时
    // `buildRun` 直接取 `lentGroups`，**不再画盟友槽 `[data-raid-slot]`**（槽只剩 fete 活动用）。
    // 还在这儿等槽位只会一路超时：「每日团体战没开起来（等待团体战盟友槽1超时）」每 5 分钟
    // 一条、一整天轮空。没有槽位 = 盟友由游戏自己补，不用选，直接去点「开始」。
    if (!allySlotButton(root, region, 0)) return true;
    for (let slot = 0; slot < 2; slot += 1) {
      const slotLabel = language() === "en" ? `raid ally slot ${slot + 1}` : `团体战盟友槽${slot + 1}`;
      const slotButton = await waitFor(() => allySlotButton(root, region, slot), { label: slotLabel });
      // ★ 已经选好的槽位不要点开。「更换」对话框里只列**没被另一槽选走**的人，名单一短
      // 一个都不剩，点开只会干等到超时；但「选好」看界面：只看存档 pick 会漏掉游戏已经
      // 不认的旧 key（界面是空槽，存档里还留着），于是永远不补 → 点开始被游戏弹回来。
      if (!slotButton.classList.contains("free")) continue;
      let pick = null;
      // 名单是空的还可能只是「盟友数据还没拉下来」：关掉弹窗、等一下、再点开一次。
      for (let attempt = 0; attempt < 2 && !pick; attempt += 1) {
        await drainAllyDialogs();
        const button = await waitFor(() => allySlotButton(root, region, slot), { label: slotLabel });
        await pacedClick(button, slotLabel);
        pick = await waitFor(
          () => document.querySelector("#modal-root.open .raid-dlg [data-pick]"),
          { timeout: 5_000, label: language() === "en" ? "first available raid ally" : "第一个可用团体战盟友" },
        ).catch(() => null);
        if (!pick) {
          await closeAllyPicker();
          if (attempt === 0) await sleep(1_200);
        }
      }
      if (!pick) return false;
      await pacedClick(pick, language() === "en" ? "first available raid ally" : "第一个可用团体战盟友");
      await waitFor(
        () => {
          if (readSave().raids?.pick?.[region]?.[slot]) return true;
          const button = allySlotButton(root, region, slot);
          return Boolean(button) && !button.classList.contains("free");
        },
        { label: language() === "en" ? `raid ally ${slot + 1} selection` : `团体战盟友${slot + 1}选择` },
      );
    }
    return true;
  }

  function finishDailyRaidCheck(date, message) {
    runtime.dailyRaidCompletedDate = date;
    runtime.dailyRaidActiveRegion = null;
    // 落盘：清单要跨页面刷新显示"今天打完了"。糖果/方块早就是这么做的
    // （candyRunDay / blocRunDay），团体战只有内存一份，刷新即忘。
    if (settings.raidDoneDay !== date) {
      settings.raidDoneDay = date;
      saveSettings();
    }
    if (message) log(message);
  }

  function dailyRaidEntryState(root) {
    for (const [type, selector] of [
      ["login", "[data-p]"],
      // 每日团体战列表：老构建是 `.rc-card`，bd2af65dff 起换成 `.rc-det[data-rc="地区"]`
      // （每张卡里一个 `<button class="mp-go" data-raid-go="地区">`，按钮本身没变）。
      ["list", ".rc-card, .rc-det[data-rc]"],
      ["draw", "[data-raid-draw]"],
      ["page", '[data-raid-page="chroma"]'],
    ]) {
      const element = root.querySelector(selector);
      if (element) return { type, element };
    }
    const empty = root.querySelector(".pg-empty");
    if (empty) {
      // `.pg-empty` 有两种完全不同的意思，别混：
      //   · 活动没解锁：整页被换成这一句（永久）→ locked，今天可以收工；
      //   · 每日抽奖页/日数据还没到的占位（「Chargement…」「Le programme du jour
      //     arrive dans quelques minutes.」「Raids indisponibles pour le moment.」）
      //     在 `#chroma-root` 里 → waiting，只是还没准备好，5 分钟后再来看。
      // 以前一律当「今天没有可用团体战」写进 raidDoneDay —— 数据慢一拍就整天不打了。
      const insidePage = Boolean(empty.closest?.("#chroma-root"));
      return { type: insidePage ? "waiting" : "locked", element: empty };
    }
    return null;
  }

  function deferDailyRaidCheck(message) {
    runtime.dailyRaidRetryAt = Date.now() + 5 * 60_000;
    runtime.dailyRaidActiveRegion = null;
    log(message);
  }

  async function prioritizeDailyRaid(save) {
    if (!settings.prioritizeDailyRaid) return false;
    const date = raidDateKey(Number(save.lastTick) || Date.now());
    if (runtime.dailyRaidDate !== date) {
      runtime.dailyRaidDate = date;
      runtime.dailyRaidCompletedDate = null;
      runtime.dailyRaidActiveRegion = null;
    }

    const activeRaid = save.adv?.event?.raid ? save.adv.event : null;
    if (activeRaid) {
      runtime.dailyRaidActiveRegion = activeRaid.reg || null;
      return true;
    }
    runtime.dailyRaidActiveRegion = null;
    if (runtime.dailyRaidCompletedDate === date) return false;
    if (runtime.dailyRaidRetryAt > Date.now()) return false;
    // 糖果挑战正在跑（`adv.tower.kind === "candy"`，或存档里 `candy.run` 还在）：
    // 它占着同一块冒险屏。这时候点开团体战页、把队伍和「开始」点一遍，
    // 就等于把今天那趟糖果顶掉 —— 和「团体战跑着被糖果顶掉」是同一个毛病，反过来也一样。
    // 返回 true = 这一轮已有人在用屏幕，主循环直接跳过，等它跑完再来。
    if (save?.candy?.run || save?.adv?.tower?.kind === "candy") {
      runtime.dailyRaidBlockedByCandyAt ||= Date.now();
      if (Date.now() - runtime.dailyRaidBlockedByCandyAt > 30 * 60_000) {
        runtime.dailyRaidBlockedByCandyAt = Date.now();
        log(`糖果挑战已经跑了半小时还没收尾，团体战继续等（今天可能赶不上）`, "error");
      }
      return true;
    }
    runtime.dailyRaidBlockedByCandyAt = 0;

    return exclusive(language() === "en" ? "Check daily raid" : "检查每日团体战", async () => {
      // 切页面本身可能失败（正在走路 / 刚换完实例 / 动画还没收），
      // 这不该把整个任务按成「暂停」——真机 2026-12-06 14:56 换版后就是这么卡的：
      // 一条「等待raid页面超时」直接把推图停在那，人还得手动点一次启动。
      // 团体战是每天一次的软任务，打不开就推迟，别牵连主线。
      try {
        await openScreen("raid");
      } catch (error) {
        deferDailyRaidCheck(language() === "en"
          ? `Daily raid page did not open (${error.message}); retrying in five minutes`
          : `每日团体战页没打开（${error.message}），先接着推图，5 分钟后再试`);
        return;
      }
      let root = null;
      try {
        root = await waitFor(() => document.querySelector("#raid-root"), { label: t("dailyRaid") });
      } catch {
        deferDailyRaidCheck(language() === "en"
          ? "Daily raid page did not finish rendering; retrying in five minutes"
          : "每日团体战页还没渲染完，5 分钟后再试");
        return;
      }
      let entry;
      try {
        entry = await waitFor(
          () => dailyRaidEntryState(root),
          { timeout: 15_000, label: language() === "en" ? "daily raid entry" : "每日团体战入口" },
        );
      } catch {
        deferDailyRaidCheck(language() === "en"
          ? "Daily raid entry is still unavailable; retrying in five minutes"
          : "每日团体战入口暂时不可用，继续当前任务并在5分钟后重试");
        return;
      }

      if (entry.type === "login") {
        finishDailyRaidCheck(date, language() === "en" ? "Daily raid skipped: sign in to the game first" : "今日团体战已跳过：请先登录游戏账号");
        return;
      }
      if (entry.type === "waiting") {
        // 数据还没到 / 服务器暂时不可用（抽奖页占位写着「Chargement…」之类）：
        // 只是没准备好，5 分钟后再来看，不能把今天记成「没有团体战」。
        deferDailyRaidCheck(language() === "en"
          ? "Daily raid data is not ready yet (loading, or today's programme has not arrived); retrying in five minutes"
          : "每日团体战数据还没准备好（加载中，或当日节目还没到），5 分钟后再试");
        return;
      }
      if (entry.type === "locked" || entry.type === "empty") {
        finishDailyRaidCheck(date, language() === "en" ? "Daily raid is not available yet" : "今日没有可用团体战或尚未解锁");
        return;
      }
      if (entry.type === "draw") {
        // 真机 2026-12-11 07:12：点完抽取，20 秒内 #raid-root 里没出现团体战卡 → 等待超时
        // → exclusive → diagnostic → 推图被按成「暂停」，人还得手动点一次启动。
        // 同一段里别的分支都有兜底，只有这条漏了。团体战是每天一次的软任务：
        // 抽取可能要服务器确认（离线时点不动），横幅也可能开在侧边面板而不是冒险屏 ——
        // 两种都只推迟五分钟，绝不牵连主线。
        try {
          await pacedClick(entry.element, language() === "en" ? "daily raid draw" : "抽取每日团体战");
          await waitFor(
            () => document.querySelector("[data-raid-page=\"chroma\"], .rc-card, .rc-det[data-rc], [data-p]"),
            { timeout: 20_000, label: language() === "en" ? "daily raid draw" : "每日团体战抽取" },
          );
        } catch {
          deferDailyRaidCheck(language() === "en"
            ? "Daily raid draw did not show a raid card (offline, or it opens in the side panel); retrying in five minutes"
            : "抽取后没看到团体战卡（可能离线，或开在侧边面板），5 分钟后再试");
          return;
        }
      }

      const raidPage = entry.type === "page" ? entry.element : root.querySelector('[data-raid-page="chroma"]');
      if (raidPage) {
        await pacedClick(raidPage, language() === "en" ? "daily raid" : "每日团体战入口");
      }
      try {
        await waitFor(
          () => root.querySelector(".rc-card, .rc-det[data-rc], [data-p]"),
          { timeout: 15_000, label: language() === "en" ? "daily raid list" : "每日团体战列表" },
        );
      } catch {
        deferDailyRaidCheck(language() === "en"
          ? "Daily raid data is still unavailable; retrying in five minutes"
          : "团体战数据暂时不可用，5分钟后重试");
        return;
      }

      if (root.querySelector("[data-p]")) {
        finishDailyRaidCheck(date, language() === "en" ? "Daily raid skipped: sign in to the game first" : "今日团体战已跳过：请先登录游戏账号");
        return;
      }
      // 新包 c66a5bfb29 起每日异色团体战改成「当天抽中一个地区」（`Raids.drawn` / `Raids.block` →
      // `"Ce n'est pas ton raid du jour."`）：云端同步还没回来时，列表会先把所有已通关地区都画出来
      // （`regions()` 在 `he.at !== today` 时不过滤），这时点第一张卡的 Raid，游戏只弹一条 toast
      // 拦下来、不启动 —— 11:xx 真机「点了开始没反应」就是它（toast 2.6 秒就消失，12 秒后读不到）。
      // 所以先等地区列表稳定（同步完只剩抽中的那张），被拦下就换下一个候选地区再试。
      const regionButtons = () => [...root.querySelectorAll("[data-raid-go]")].filter((button) => !button.disabled);
      if (!regionButtons().length) {
        finishDailyRaidCheck(date, language() === "en" ? "Today's available raids are complete" : "今日可用团体战已完成");
        return;
      }
      let signature = regionButtons().map((button) => button.dataset.raidGo).join("|");
      for (let settle = 0; settle < 10; settle += 1) {
        await sleep(450);
        const next = regionButtons().map((button) => button.dataset.raidGo).join("|");
        if (!next || next === signature) break;
        signature = next;
      }

      const tried = new Set();
      let lastError = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const next = regionButtons().find((button) => !tried.has(button.dataset.raidGo));
        if (!next) break;
        const region = next.dataset.raidGo;
        tried.add(region);
        try {
          await launchDailyRaid(root, region);
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
          runtime.dailyRaidActiveRegion = null;
          // 只有「游戏拦下这次开始」（抽中的不是这个地区 / 队伍没配好）才换地区再试；
          // 其他错误（配队超时、界面没打开）照旧交给下面的五分钟退避。
          if (!error?.raidBlocked) break;
        }
      }
      if (!lastError) return;
      // 团体战是每天一次的软任务：配队 / 点开打，任何一步没走通都只推迟，不牵连主线。
      // 原来这里直接往外抛，主循环把它记成「安全暂停」，整条收集就停在那儿等人手动点
      // （真机 2026-12-08 19:05 的「等待第一个可用团体战盟友超时」）。
      deferDailyRaidCheck(language() === "en"
        ? `Daily raid did not start (${lastError.message}); keeping the current task and retrying in five minutes`
        : `每日团体战没开起来（${lastError.message}），先接着当前任务，5 分钟后再试`);
    });
  }

  // 点了「开始」之后游戏可能冒出来的东西，按优先级认：
  //   entered：存档里出现了 adv.event.raid（真的进战斗了）
  //   confirm：#modal-root 的主按钮（已有异色 / 当天还能重抽时的「Lancer」确认框）
  //   ally   ：游戏自己弹的盟友选择框（它还认为有槽没选好 / 存档里的 key 它不认）
  //   team   ：两人队伍编辑器（它认为队伍里一只可用的都没有）
  // 以前只认 entered / confirm，另两种直接抛「配置已失效」；框还留在屏上、下回接着卡。
  function raidStartOutcome() {
    let save = null;
    try { save = readSave(); } catch { save = null; }
    if (save?.adv?.event?.raid) return { kind: "entered" };
    const confirm = document.querySelector("#modal-root.open .modal-actions .btn.primary");
    if (confirm) return { kind: "confirm", element: confirm };
    if (document.querySelector("#modal-root.open .raid-dlg")) return { kind: "ally" };
    if (document.querySelector("#evt-pick.open")) return { kind: "team" };
    return null;
  }

  // 点了「开始」却只弹了一条提示（游戏拦下来时走 toast，不开弹窗）。把最近一条抄进错误里：
  // 下次再卡住，日志里一眼能分出是「今天不是这个地区的团体战」「还没解锁」还是别的。
  // c66a5bfb29 起 toast 2.6 秒后自己移除（`#toasts` 里 `out` 再 300ms 删）—— 点完 12 秒才读
  // 永远读不到，所以点击后的轮询里见到一条就存进 `runtime.lastRaidToast`。
  function readRaidToast() {
    try {
      const nodes = [...document.querySelectorAll("#toasts .toast")].filter((node) => !node.classList?.contains("out"));
      const node = nodes[nodes.length - 1];
      return (node?.textContent || "").replace(/\s+/g, " ").trim();
    } catch { return ""; }
  }

  function lastRaidToast() {
    const text = runtime.lastRaidToast || readRaidToast();
    if (!text) return "";
    return language() === "en" ? ` (game says: ${text.slice(0, 60)})` : `（游戏提示：${text.slice(0, 60)}）`;
  }

  // 队伍 → 盟友 → 开打。队伍、盟友按界面缺什么补什么；点「开始」之后游戏弹什么就处理什么
  // （确认框点 Lancer、盟友框选人、配队面板优化后关掉），直到存档里真的出现 adv.event.raid。
  // 一处没走通就往外抛，由调用方统一推迟 5 分钟。
  async function launchDailyRaid(root, region) {
    runtime.dailyRaidActiveRegion = region;
    // 队伍和盟友分开补。原来不管三七二十一先点一遍盟友槽，
    // 已经选好的槽位点开的是「更换」对话框，名单一短就是空的 → 只能超时。
    await optimizeDailyRaidTeam(root, region);
    let entered = false;
    for (let round = 0; round < 4 && !entered; round += 1) {
      const picked = await selectFirstDailyRaidAllies(root, region);
      if (!picked) throw new Error(language() === "en" ? "the ally list is empty" : "盟友名单是空的");
      const setup = raidSetupStatus(readSave(), region);
      if (setup.team.length < 2) {
        runtime.dailyRaidActiveRegion = null;
        diagnostic(t("dailyRaid"), new Error(`${t("raidTeamMissing")}（${t(region)}）`), {
          suggestion: language() === "en"
            ? "The Raids page is open. Configure its two-Pokemon team, then restart the automatic task."
            : "已停在团体战页面；配置该地区的2人团体战队伍后，重新启动自动任务。",
        });
        return;
      }
      const go = await waitFor(
        () => [...root.querySelectorAll(`[data-raid-go="${region}"]`)].find((button) => !button.disabled),
        { label: language() === "en" ? "daily raid start button" : "每日团体战开始按钮", timeout: 5_000 },
      );
      runtime.lastRaidToast = "";
      await pacedClick(go, language() === "en" ? "start daily raid" : "开始每日团体战");
      const clickedAt = Date.now();
      let replay = false;
      const deadline = clickedAt + 12_000;
      while (Date.now() < deadline) {
        const outcome = raidStartOutcome();
        const toast = readRaidToast();
        if (toast) runtime.lastRaidToast = toast;
        if (!outcome) {
          // 1.4 秒内只弹了 toast、既没进战斗也没弹框 = 游戏 `Raids.block` 把这次拦下了
          // （如「Ce n'est pas ton raid du jour.」/「Choisis tes Pokémon」）。立刻收手并标明，
          // 由上层换下一个候选地区或退避，不用干等满 12 秒。
          if (toast && Date.now() - clickedAt > 1_400) {
            const error = new Error(language() === "en"
              ? `start button refused${lastRaidToast()}`
              : `点了开始被游戏拦下${lastRaidToast()}`);
            error.raidBlocked = true;
            throw error;
          }
          await sleep(220);
          continue;
        }
        if (outcome.kind === "entered") {
          entered = true;
          break;
        }
        if (outcome.kind === "confirm") {
          await pacedClick(outcome.element, language() === "en" ? "confirm daily raid" : "确认开始团体战");
          await sleep(320);
          continue;
        }
        // 游戏自己弹框 = 它还认为配队不完整：把框处理掉，这一轮重查槽位 / 队伍再点一次开始。
        if (outcome.kind === "ally") {
          await pickFromAllyDialog();
          replay = true;
          break;
        }
        if (outcome.kind === "team") {
          await optimizeDailyRaidTeam(root, region);
          replay = true;
          break;
        }
      }
      if (!replay && !entered) {
        // 12 秒既没进战斗也没弹框：多半是点了「开始」只弹了一条提示（被游戏拦下）。
        throw new Error(language() === "en"
          ? `start button produced no response${lastRaidToast()}`
          : `点了开始没反应${lastRaidToast()}`);
      }
    }
    if (!entered) {
      throw new Error(language() === "en"
        ? `daily raid did not start after several tries${lastRaidToast()}`
        : `试了几轮还没开起来${lastRaidToast()}`);
    }
    const event = await waitFor(
      () => readSave().adv?.event?.raid && readSave().adv.event,
      { timeout: 5_000, label: language() === "en" ? "enter daily raid" : "进入每日团体战" },
    );
    runtime.dailyRaidActiveRegion = event.reg || region;
    log(language() === "en" ? `Daily raid started: ${t(region)}` : `已优先开始每日团体战：${t(region)}`);
  }

  function leagueChapters(chapterIndex) {
    const target = chapter(chapterIndex);
    return target?.league ? DATA.chapters.filter((item) => item.league && item.region === target.region) : [];
  }

  function actualStoryChapter(save, requestedChapter) {
    const group = leagueChapters(requestedChapter);
    if (!group.length) return requestedChapter;
    const current = group.find((item) => item.index === save.adv.chapter);
    // 联盟内部跟随真实进度；外部进入只能从第一位开始，不能跳冠军。
    return current && !save.adv.zone && !save.adv.event && !save.adv.league && !save.adv.tower
      ? current.index : group[0].index;
  }

  function normalTransitChapter(save, plan) {
    const region = chapter(plan.chapter)?.region || currentRegion(save);
    return DATA.chapters.filter((item) => item.region === region && !item.league
      && item.index <= save.adv.unlocked && item.index !== plan.chapter)
      .sort((a,b) => Math.abs(a.index-plan.chapter)-Math.abs(b.index-plan.chapter) || a.index-b.index)[0] || null;
  }

  async function switchChapter(chapterIndex, { settle = true, restart = false, allowRestart = null } = {}) {
    const targetChapter = chapter(chapterIndex);
    const targetRegion = targetChapter?.region;
    if (!targetRegion) throw new Error(`找不到章节${chapterIndex}的数据`);
    const group = leagueChapters(chapterIndex);
    const initial = readSave();
    // 只是「确认已经在目标章」时可以直接返回。带 `restart` 的调用是来**重置**这一章的，
    // 早退会让「重玩本章」永远点不到 —— 0.22.29 之前 resetChapter 只能靠中转，就是因为这里。
    if (!restart
      && group.some((item) => item.index === initial.adv.chapter)
      && !initial.adv.zone && !initial.adv.event && !initial.adv.league && !initial.adv.tower) {
      runtime.expectedChapter = null;
      return initial.adv.chapter;
    }
    const mapChapter = group.length ? "L" : chapterIndex;
    runtime.expectedChapter = group.length ? group[0].index : chapterIndex;
    try {
      await openChapterMap();
      const visibleRow = document.querySelector(`.mp-row[data-ch="${mapChapter}"]`);
      if (group.length || !visibleRow) {
        const regionButton = await waitFor(() => document.querySelector(`.rg.open[data-rg="${targetRegion}"]`),
          {label:`${t(targetRegion)}地区标签`});
        await pacedClick(regionButton,`${t(targetRegion)}地区标签`);
      }
      const row = await waitFor(() => document.querySelector(`.mp-row[data-ch="${mapChapter}"]`),
        {label:group.length?`${t(targetRegion)}宝可梦联盟列表项`:`章节${chapterIndex}列表项`});
      await pacedClick(row,"选择章节");
      // 选中联盟条目后才渲染普通／精英页签，地图会记住上次选择。
      const normalLeague = group.length && document.querySelector('[data-lg-view="league"]:not(.on)');
      if (normalLeague) await pacedClick(normalLeague, "普通宝可梦联盟");
      if (restart) {
        const button = document.querySelector(`#map-root .mp-restart[data-restart="${chapterIndex}"]`);
        if (!button || button.disabled || (allowRestart && !allowRestart(readSave()))) return null;
        await pacedClick(button, "重新开始章节");
      } else {
        // 进入按钮优先从刚点过的那一行里找：地图每次重绘都会重排整块 HTML，
        // 文档级的 `.mp-go[data-go="87"]` 可能命中上一帧的残影（点了没反应，也不报错）。
        const findGo = () => row?.querySelector?.(`.mp-go[data-go="${mapChapter}"]`)
          || document.querySelector(`.mp-go[data-go="${mapChapter}"]`);
        const go = await waitFor(findGo, {label:group.length?"宝可梦联盟进入按钮":`章节${chapterIndex}进入按钮`});
        if (go.disabled) throw new Error(group.length?"宝可梦联盟尚未解锁":"目标章节尚未解锁");
        await pacedClick(go,"进入章节");
      }
      // 点下去不等于进去了。真机 2026-12-09 21:00「规划缺失图鉴：等待进入章节87超时」：
      // 按钮点得下去、游戏没切章，十秒后才报错。半小时内这一章被撞了两次 ——
      // 地图重绘的瞬间按钮上的 onclick 可能还没挂上，所以给它两次重试：
      // 重新选一次条目（触发重绘、重新挂钩）再点一次进入。
      const landed = () => {
        const save = readSave();
        return !save.adv.zone && !save.adv.event && !save.adv.league && !save.adv.tower && (group.length
          ? group.some((item) => item.index === save.adv.chapter) : save.adv.chapter === chapterIndex);
      };
      const retries = restart ? 0 : 2;
      let ok = await waitFor(landed, { timeout: 4_000, interval: 150, label: "章节切换" })
        .then(() => true)
        .catch(() => false);
      for (let attempt = 0; !ok && attempt < retries; attempt += 1) {
        log(`${group.length ? "宝可梦联盟" : `章节${chapterIndex}`}点了「进入」但没切过去，重选一次再点`);
        const again = document.querySelector(`.mp-row[data-ch="${mapChapter}"]`);
        if (again) await pacedClick(again, "重选章节");
        await sleep(260);
        const retryGo = document.querySelector(`.mp-go[data-go="${mapChapter}"]`);
        if (!retryGo || retryGo.disabled) break;
        await pacedClick(retryGo, "再次进入章节");
        ok = await waitFor(landed, { timeout: 4_000, interval: 150, label: "章节切换" })
          .then(() => true)
          .catch(() => false);
      }
      // 仍然没进去就按原来的口径抛（错误文案保持不变，诊断页照旧认得出）。
      if (!ok) {
        await waitFor(landed, {
          timeout: restart ? 10_000 : 1_500,
          interval: 150,
          label: group.length ? "进入普通宝可梦联盟" : `进入章节${chapterIndex}`,
        });
      }
      if (settle) await jitter(500,900);
      const actual = readSave().adv.chapter;
      log(`已进入：${chapter(actual)?.name || `章节${actual}`}`);
      return actual;
    } finally {
      runtime.expectedChapter = null;
    }
  }

  async function openChapterMap() {
    if (!document.querySelector("#screen-map.active")) {
      await openScreen("adventure");
      await pacedClick(document.querySelector("#side-chapter"), "打开地图");
    }
    await waitFor(() => document.querySelector("#screen-map.active #map-root"), { label: "冒险地图" });
  }

  // 特殊地点的进入按钮在详情里，必须先用地图条目打开详情。
  async function enterSpecialZone(plan, prepareTeam) {
    const special = DATA.specialZones.find((item) => item.id === plan.speciesId);
    if (!special) throw new Error(`找不到 ${plan.speciesId} 的原生地点`);
    const alreadyInside = (save) => Number(save.adv.zone?.id) === special.id
      && !save.adv.zone.elite && !save.adv.zone.riddle;
    if (alreadyInside(readSave())) return { entered: true };

    await openChapterMap();
    const regionTab = await waitFor(
      () => document.querySelector(`#map-root .rg.open[data-rg="${special.region}"]`),
      { label: `${t(special.region)}地图标签` },
    );
    await pacedClick(regionTab, `${t(special.region)}地图标签`);

    const row = document.querySelector(`#map-root .mp-row[data-ch="Z${special.id}"]`);
    if (!row) return { entered: false, reason: language() === "en" ? "The game has not opened this location" : "游戏地图尚未开放此地点" };
    if (row.classList.contains("lz-seal")) {
      return { entered: false, reason: language() === "en" ? "Solve the inscription in the game" : "请先在游戏中解开碑文" };
    }
    await pacedClick(row, `${plan.zone}地图条目`);

    const zoneTab = document.querySelector('#map-root [data-lz-view="zone"]:not(.on)');
    if (zoneTab) await pacedClick(zoneTab, `${plan.zone}区域页`);
    const selector = `#map-root .mp-go[data-zone="${special.id}"]:not([data-tier])`;
    const button = document.querySelector(selector);
    if (!button || button.disabled) {
      return { entered: false, reason: button?.textContent?.trim()
        || (language() === "en" ? "Normal encounter unavailable" : "本轮普通捕获入口未开放") };
    }
    if (prepareTeam) await prepareTeam();
    if (prepareTeam && (runtime.mode === "idle" || runtime.paused)) return { entered: false, cancelled: true };
    const ready = document.querySelector(selector);
    if (!ready || ready.disabled) return { entered: false, reason: ready?.textContent?.trim() || "专属地点暂未开放" };
    const clicked = await pacedClick(ready, `${plan.zone}入口`, undefined, () =>
      !runtime.manualFixedTeam && runtime.mode !== "idle" && !runtime.paused && !nativeFixedEditor());
    if (!clicked) return { entered: false, cancelled: true };
    try {
      await waitFor(() => alreadyInside(readSave()), { timeout: 10_000, label: `进入${plan.zone}` });
    } catch (error) {
      if (error.message !== `等待进入${plan.zone}超时`) throw error;
      return { entered: false, reason: language() === "en" ? "The game declined entry" : "游戏未接受进入请求，请查看地图详情" };
    }
    log(`已进入特殊地点：${plan.zone}`);
    return { entered: true };
  }

  async function continueChapterReset() {
    const reset = runtime.chapterReset;
    if (!reset) return true;

    const current = readSave().adv.chapter;
    if (reset.phase === "transit") {
      if (current !== reset.transitChapter) {
        await switchChapter(reset.transitChapter);
      }
      reset.phase = "target";
      log(`中转已完成，立即返回：${chapter(reset.targetChapter)?.name || `章节${reset.targetChapter}`}`);
      return false;
    }

    if (readSave().adv.chapter !== reset.targetChapter) {
      await switchChapter(reset.targetChapter);
    }
    if (readSave().adv.chapter !== reset.targetChapter) return false;

    runtime.chapterReset = null;
    log(`章节重置完成：${chapter(reset.targetChapter)?.name || `章节${reset.targetChapter}`}`);
    return true;
  }

  async function resetChapter(plan) {
    const save = readSave();
    if (plan.roaming) {
      const transit = normalTransitChapter(save, plan);
      if (!transit) throw new Error("找不到神兽章节的中转章节");
      runtime.chapterReset = {
        phase: "transit",
        transitChapter: transit.index,
        targetChapter: plan.chapter,
      };
      await continueChapterReset();
      return;
    }
    const alternatives = plansForSpecies(save, plan.speciesId).filter((item) => item.chapter !== plan.chapter);
    if (alternatives.length) {
      const alternative = alternatives[0];
      const previousRegion = currentRegion(save);
      runtime.targetPlan = plan.prerequisiteFor ? { ...alternative, prerequisiteFor: plan.prerequisiteFor } : alternative;
      await switchChapter(alternative.chapter);
      const targetSave = readSave();
      if (currentRegion(targetSave) !== previousRegion) {
        const team = recommendTeam(targetSave, [alternative.speciesId], {
          levelWeight: COLLECTION_LEVEL_WEIGHT,
          targetLevel: chapter(alternative.chapter)?.ace,
          chapterIndex: alternative.chapter,
        });
        await applyRecommendedTeam(team, species(alternative.speciesId)?.n || String(alternative.speciesId));
      }
      return;
    }
    // ② 优先用游戏自己的「重玩本章」/「重新开始」。
    //    游戏侧实现（app.79501d32e8.js）：
    //      Ls(Je,le) → 在地图里、不在 zone/event/tower/league、且 `Qe.chapter >= Je` 时才渲染
    //                  `<button class="mp-restart" data-restart="Je">`
    //      restartChapter(t) → `setChapter(t)` 重建章节（buildChapter 重新抽节点）+ healTeam + save
    //    所以人已经在目标章时按钮一定在，一下点击就重置完，比「转去邻章再转回来」
    //    少一整轮地图交互、少一次切章动画（真机 2026-12-05 用户提的就是这条）。
    //    目标章还没打到（在前方）时按钮不渲染，这时才退回中转。
    //    判据用 `<=` 而不是 `===`：游戏是 `Qe.chapter >= Je` 就渲染，所以目标章在身后时
    //    也能一下点回去，不必先「进入目标章」再重置。
    if (plan.chapter <= save.adv.chapter && !save.adv.zone && !save.adv.event && !save.adv.league && !save.adv.tower) {
      const restarted = await switchChapter(plan.chapter, { restart: true, settle: false });
      if (restarted !== null) {
        log(`本轮节点已刷完，重玩本章：${chapter(plan.chapter)?.name || `章节${plan.chapter}`}`);
        return;
      }
    }
    const transit = normalTransitChapter(save, plan);
    if (!transit) throw new Error("找不到可用中转章节");
    runtime.chapterReset = {
      phase: "transit",
      transitChapter: transit.index,
      targetChapter: plan.chapter,
    };
    await continueChapterReset();
  }

  async function applyRecommendedTeam(plan, reason) {
    // 只有推图才记账：收集 / 神兽那些流程的目标不是"打通这一章"，别互相污染。
    const pushChapter = String(runtime.target || "").startsWith("push:") ? (runtime.targetPlan?.chapter ?? null) : null;
    if (plan.optimization) {
      const requested = plan.optimization;
      const snapshot = readSave();
      const snapshotChapter = Number(snapshot.adv.chapter);
      const candidateUids = new Set(snapshot.mons.map((mon) => String(mon.uid)));
      const optimized = await optimizeChapterTeamAsync(
        snapshot,
        requested.candidates,
        plan.mons,
        requested.chapterIndex,
        requested,
        new Set(requested.excludedSignatures),
      );
      const fresh = readSave();
      const stillValid = Number(fresh.adv.chapter) === snapshotChapter
        && optimized.team.every((mon) => candidateUids.has(String(mon.uid)) && fresh.mons.some((candidate) => String(candidate.uid) === String(mon.uid)));
      if (stillValid) {
        const continuity = new Set(fresh.teamSets?.list?.[4] || fresh.team || []);
        plan.mons = optimized.team;
        plan.simulation = optimized.simulation;
        plan.signature = optimized.team.map((mon) => mon.uid).sort().join("|");
        plan.details = optimized.team.map((mon, index) => {
          const scored = scoreCandidate(mon, requested.enemies, continuity, optimized.team.slice(0, index), requested.levelWeight, requested.preferredLevel, fresh, requested.targetLevel);
          return { uid: mon.uid, id: mon.id, name: species(mon.id)?.n || mon.id, score: scored.score, reason: scored.reason };
        });
      } else {
        log("后台配队期间章节或候选发生变化，已放弃过期模拟结果");
      }
      delete plan.optimization;
    }
    // 重排结果不如上次那套「已验证通过」的阵容时沿用它。这条是防抖的核心：
    // 升级 / 观察到新对手会改变候选排序，整章重排可能落到更差的局部解 —— 不能
    // 因此把玩家已经打通过的队伍判成「没有能通过的阵容」，否则等级越练越"打不过"。
    // 攻略阵容例外（plan.guide）：它不是本地重排出来的，拿旧结论顶掉等于这功能白做。
    if (pushChapter != null && !plan.guide) {
      const incumbent = replayPushBest(pushChapter);
      const candidateScore = plan.simulation?.clear ? chapterSimulationScore(plan.simulation) : -Infinity;
      const incumbentScore = incumbent ? chapterSimulationScore(incumbent.simulation) : -Infinity;
      if (incumbent && incumbentScore >= candidateScore) {
        plan.mons = incumbent.mons;
        plan.simulation = incumbent.simulation;
        plan.signature = incumbent.mons.map((mon) => String(mon.uid)).sort().join("|");
        plan.details = incumbent.mons.map((mon) => ({ uid: mon.uid, id: mon.id, name: species(mon.id)?.n || mon.id }));
        plan.reused = true;
      }
    }
    runtime.teamPlan = plan;
    runtime.teamStatus = `推荐完成：${reason}`;
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    // 没过不代表白打：队里还有没顶到上限的，撞一次就涨一次经验（联盟 ×2.0~2.4）。
    // 这种情况按普通信息记，别拿红字吓人；只有全员顶上限才是真卡住。
    const capInfo = save ? teamBelowCap(save, plan.mons) : null;
    const growing = Boolean(capInfo && capInfo.below > 0);
    if (plan.simulation) {
      const result = plan.simulation.clear
        ? `${
          plan.reused ? "沿用上次通过整章校验的阵容" : "整章确定性模拟通过"
        }，剩余生命 ${(plan.simulation.remainingHp * 100).toFixed(0)}%`
        : `整章确定性模拟在${plan.simulation.failedAt || "未知节点"}失败，完成 ${plan.simulation.completed}/${plan.simulation.total}${
          growing ? `（队里还有 ${capInfo.below} 只没到本地区上限 Lv.${capInfo.cap}）` : ""
        }`;
      log(result, plan.simulation.clear || growing ? "info" : "error");
    }
    renderStatus();
    if (settings.lockTeam5 || runtime.userTeamOverride) {
      log(`第五队已锁定，仅生成推荐：${plan.details.map((item) => item.name).join("、")}`);
      return;
    }
    // 上游铁律：整章模拟不通过就不换队。玩家自己练级，助手只报结论 ——
    // 0.22.9 曾短暂允许"没过也派上场"，现在恢复原样。
    if (plan.simulation && !plan.simulation.clear) {
      // 攻略阵容是例外：它已经上场了，本地模拟没过是因为这套人本来就不是本地算法挑的。
      // 再喊一句「未应用」会让人以为队伍没换（0.22.32 真机上就是这样：面板说未应用，
      // 第五队其实早按攻略换了）。所以只要场上还是那套攻略人，就说「在位」。
      const fieldSignature = (() => {
        try { return fifthTeamSignature(readSave()); } catch { return ""; }
      })();
      // 签名要规范化再比：plan.signature 是**排过序**的 uid 串，fifthTeamSignature 是
      // 队伍槽位原顺序。直接比字符串必然不等，那样这条豁免就永远不生效。
      const normalize = (value) => String(value || "").split("|").filter(Boolean).sort().join("|");
      const guide = runtime.guideField;
      const guideOnField = Boolean(
        guide
        && guide.chapter === pushChapter
        && normalize(guide.signature) === normalize(fieldSignature),
      );
      runtime.teamStatus = guideOnField
        ? `攻略阵容在位：${guide.names}（本地模拟 ${plan.simulation.completed}/${plan.simulation.total}，按攻略打）`
        : `未应用：没有通过整章校验的阵容（${plan.simulation.completed}/${plan.simulation.total}）`;
      log(runtime.teamStatus, growing ? "info" : "error");
      renderStatus();
      return;
    }
    const applied = await configurePreset(4, plan.mons.map((mon) => mon.uid));
    const appliedSave = readSave();
    const appliedUids = applied?.uids || [];
    const appliedMons = appliedUids
      .map((uid) => appliedSave.mons.find((mon) => String(mon.uid) === String(uid)))
      .filter(Boolean);
    // configurePreset 遇到游戏互斥（两只 mega / 同组 / TEAM_APART）会用替补顶位：把 plan 同步成真正上场的那套，
    // 否则「已应用」的名字、攻略在位判定、pushBest 记账全拿着没上场的旧名单。
    if (appliedUids.length && appliedMons.length === appliedUids.length) {
      const changed = appliedUids.length !== plan.mons.length
        || appliedUids.some((uid, index) => String(plan.mons[index]?.uid) !== String(uid));
      if (changed) {
        plan.mons = appliedMons;
        plan.signature = appliedMons.map((mon) => String(mon.uid)).sort().join("|");
        plan.details = appliedMons.map((mon, index) => ({
          uid: mon.uid,
          id: mon.id,
          name: species(mon.id)?.n || String(mon.id),
          score: plan.details?.[index]?.score,
          reason: plan.details?.[index]?.reason,
        }));
      }
    }
    runtime.lastTeamSignature = fifthTeamSignature(appliedSave);
    runtime.teamStatus = `已应用：${plan.details.map((item) => item.name).join("、")}`;
    // 记下"场上这套是攻略阵容"：下次本地重排再失败时，才分得清是「没换队」还是「攻略在位」。
    // chapter 兜底到当前章节：按「重新生成阵容」上阵时还没有推图目标，pushChapter 是 null，
    // 只记 null 的话后面 pushChapter=71 一比较就永远不等（0.22.32 真机就这么空转了一轮）。
    runtime.guideField = plan.guide
      ? {
        chapter: pushChapter ?? (() => {
          try { return Number(readSave().adv.chapter); } catch { return null; }
        })(),
        signature: plan.signature,
        names: plan.details.map((item) => item.name).join("、"),
      }
      : null;
    log(runtime.teamStatus);
    // 记账放在真的很换队之后：锁队 / 用户手动接管时不算"这套能过"。
    // 攻略阵容不记账 —— 它没跑本地模拟，记进去会污染「上次通过过的那套」。
    if (pushChapter != null && !plan.guide) rememberPushBest(pushChapter, plan);
  }

  let syntheticPointerId = 10_000;

  async function dragPokemon(source, destination, label, allowed = () => true) {
    if (!source || !destination) throw new Error(`找不到${label}的拖放位置`);
    const targetGap = Math.round(700 + Math.random() * 1_000);
    const elapsed = Date.now() - runtime.lastAutomatedActionAt;
    await sleep(runtime.lastAutomatedActionAt ? Math.max(0, targetGap - elapsed) : targetGap);
    if (!allowed()) return;
    const from = source.getBoundingClientRect();
    const to = destination.getBoundingClientRect();
    const pointerId = syntheticPointerId += 1;
    const event = (type, x, y, buttons) => new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId,
      pointerType: "mouse",
      button: 0,
      buttons,
      clientX: x,
      clientY: y,
    });
    const fromX = from.left + from.width / 2;
    const fromY = from.top + from.height / 2;
    const toX = to.left + to.width / 2;
    const toY = to.top + Math.min(to.height / 2, 24);
    source.dispatchEvent(event("pointerdown", fromX, fromY, 1));
    await jitter(35, 85);
    document.dispatchEvent(event("pointermove", fromX + Math.sign(toX - fromX || 1) * 8, fromY + Math.sign(toY - fromY || 1) * 8, 1));
    await jitter(35, 85);
    document.dispatchEvent(event("pointermove", toX, toY, 1));
    await jitter(35, 85);
    document.dispatchEvent(event("pointerup", toX, toY, 0));
    runtime.lastAutomatedActionAt = Date.now();
    await jitter(450, 1_100);
  }

  // 点一下 PC 卡片 = 把它加进当前的事件队伍（游戏 EventTeam 的 pointerup 判定：
  // 没移动就是「点选」→ 走 Ae(ra, uid, null)）；拖拽要 5 个计时器 + 落点几何，点选只要 1 个。
  // 真机 2026-12-23 23:46→00:18：后台标签页把计时器节流到分钟级，拖拽补员三只被拉成 32 分钟。
  async function ugTapPokemon(cell) {
    const rect = cell.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const pointerId = syntheticPointerId += 1;
    const event = (type, buttons) => new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId,
      pointerType: "mouse",
      button: 0,
      buttons,
      clientX: x,
      clientY: y,
    });
    cell.dispatchEvent(event("pointerdown", 1));
    await jitter(35, 85);
    document.dispatchEvent(event("pointerup", 0));
    runtime.lastAutomatedActionAt = Date.now();
    await jitter(450, 1_100);
  }

  // 把推荐阵容按游戏自己的互斥规则过一遍（beingOf 同组 / TEAM_APART 成对）：
  // 游戏拖第二只 mega 进队会把第一只顶回电脑，照单全拖必定少一只 —— 旧代码到这里就
  // 「第五队未能完整应用」，整个收集流程卡死。冲突的后一只不拖，改用同地区可出战的替补顶上
  // （综合能力从高到低），并把换了谁写进日志。
  function legalizePresetTeam(save, desiredUids) {
    const wantedInput = [...new Set(desiredUids.map(String))];
    const byUid = new Map((save.mons || []).map((mon) => [String(mon.uid), mon]));
    const nameOf = (mon, uid) => species(mon?.id)?.n || String(mon?.id ?? uid);
    const wanted = [];
    const dropped = [];
    const substitutes = [];
    for (const uid of wantedInput) {
      const mon = byUid.get(uid);
      if (!mon) {
        dropped.push(`${uid}（电脑里没有这只）`);
        continue;
      }
      if (wanted.some((other) => teamMembersConflict(mon, byUid.get(other)))) {
        dropped.push(`${nameOf(mon, uid)}（${species(mon.id)?.mega ? "一队只能一只超级进化" : "同组/互斥不能同队"}）`);
        continue;
      }
      wanted.push(uid);
    }
    if (dropped.length) {
      const pool = availableTeamCandidates(save)
        .filter((mon) => !wantedInput.includes(String(mon.uid)) && !wanted.includes(String(mon.uid)))
        .filter((mon) => !wanted.some((other) => teamMembersConflict(mon, byUid.get(other))))
        .sort((a, b) => combinedStatValue(b) - combinedStatValue(a));
      while (wanted.length < wantedInput.length && pool.length) {
        const pick = pool.shift();
        wanted.push(String(pick.uid));
        substitutes.push(nameOf(pick, pick.uid));
      }
    }
    return { wanted, dropped, substitutes };
  }

  async function configurePreset(presetIndex, desiredUids) {
    if (desiredUids.length < 1) throw new Error("推荐阵容为空");
    const label = presetIndex === 4 ? "第五队" : `队伍${presetIndex + 1}`;
    const normalized = legalizePresetTeam(readSave(), desiredUids);
    if (normalized.dropped.length || normalized.substitutes.length) {
      const parts = [];
      if (normalized.dropped.length) parts.push(`剔除 ${normalized.dropped.join("、")}`);
      if (normalized.substitutes.length) parts.push(`换成 ${normalized.substitutes.join("、")}`);
      log(`${label}按游戏互斥规则调整：${parts.join("；")}`);
    }
    desiredUids = normalized.wanted;
    await openScreen("team");
    const preset = await waitFor(() => document.querySelector(`#team-sets [data-set="${presetIndex}"]`), { label: `队伍${presetIndex + 1}` });
    await pacedClick(preset, `队伍${presetIndex + 1}预设`);
    await waitFor(() => readSave().teamSets?.on === presetIndex, { label: `切换到队伍${presetIndex + 1}` });

    const quickPacing = { beforeMin: 140, beforeMax: 360, afterMin: 100, afterMax: 260 };
    const evoFilter = document.querySelector("#pc-evo.on");
    if (evoFilter) await pacedClick(evoFilter, "进化筛选", quickPacing);
    const shinyFilter = document.querySelector("#pc-shiny.on");
    if (shinyFilter) await pacedClick(shinyFilter, "异色筛选", quickPacing);
    for (const filter of [...document.querySelectorAll("#pc-active button")]) {
      await pacedClick(filter, "电脑筛选按钮", quickPacing);
    }
    const search = document.querySelector("#pc-search");
    if (search) {
      search.value = "";
      await jitter(140, 360);
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await jitter(180, 420);
    }

    // 移除不在目标名单里的成员：每次重新读存档再找，别拿一开始的快照（真机 2026-12-20 15:40：
    // 换队时队伍里多留了一只，加到最后一只「烈焰猴」时 6 个槽全满 → 找不到空槽直接抛错并安全暂停 6 小时）。
    for (let guard = 0; guard < 12; guard += 1) {
      const extra = [...readSave().team].find((item) => !desiredUids.includes(item));
      if (extra == null) break;
      const slot = document.querySelector(`#team-slots [data-team-uid="${CSS.escape(extra)}"]`);
      const pcGrid = document.querySelector("#pc-grid");
      // 槽位没画出来（页面重绘途中）：不在这里抛，交给下面加人时的「换下多余成员」兜底。
      if (!slot || !pcGrid) break;
      await dragPokemon(slot, pcGrid, "移除队伍成员");
      await waitFor(() => !readSave().team.includes(extra), { label: "移除队伍成员" });
    }

    const nameOfUid = (uid) => {
      const found = readSave().mons.find((item) => String(item.uid) === String(uid));
      return found ? species(found.id)?.n || String(found.id) : String(uid);
    };
    // 卡片该拖到哪儿：优先空槽；队伍 6 个槽全满但目标还没进队时，说明队里还留着一个不在目标名单里的，
    // 直接拖到它的槽位上 —— 游戏 x() 里「电脑 → 已有槽位」就是替换：新成员进这个槽，旧成员回电脑。
    // 空槽查询前给一次短暂的轮询，容忍上一步落盘后页面还没重绘完的那一下。
    const dropTargetFor = async () => {
      const emptySlot = await waitFor(() => document.querySelector("#team-slots .slot.empty"), { timeout: 1_500, label: "空队伍槽位" })
        .catch(() => null);
      if (emptySlot) return { target: emptySlot, replaced: null };
      const extra = [...document.querySelectorAll("#team-slots .slot.filled[data-team-uid]")]
        .find((slot) => !desiredUids.includes(String(slot.dataset.teamUid || "")));
      return extra ? { target: extra, replaced: extra.dataset.teamUid } : null;
    };

    for (const uid of desiredUids) {
      if (readSave().team.includes(uid)) continue;
      const mon = readSave().mons.find((item) => item.uid === uid);
      if (!mon) continue;
      if (search) {
        search.value = pcSearchTerm(mon.id);
        await jitter(140, 360);
        search.dispatchEvent(new Event("input", { bubbles: true }));
        await jitter(180, 420);
      }
      const card = await waitFor(
        () => document.querySelector(`#pc-grid .pc-cell[data-uid="${CSS.escape(uid)}"]`),
        { label: `电脑中的${species(mon.id)?.n || mon.id}` },
      );
      const name = species(mon.id)?.n || mon.id;
      const spot = await dropTargetFor();
      if (!spot) {
        const present = readSave().team.map(nameOfUid).join("、");
        throw new Error(`找不到将${name}加入队伍的拖放位置（队伍已满：${present}）`);
      }
      await dragPokemon(card, spot.target, `将${name}加入队伍`);
      if (spot.replaced) log(`第五队槽位已满，将${name}直接换下${nameOfUid(spot.replaced)}`);
      // 游戏落盘有延迟，6 秒不够用（真机日志里反复出现「等待加入队伍超时」）。
      // 超时先补拖一次，再给一轮更长的等待，别直接判整队失败。
      try {
        await waitFor(() => readSave().team.includes(uid), { label: "加入队伍", timeout: 10_000 });
      } catch {
        const retrySpot = await dropTargetFor();
        if (retrySpot) await dragPokemon(card, retrySpot.target, `补一次：${name}入队`);
        await waitFor(() => readSave().team.includes(uid), { label: "加入队伍", timeout: 10_000 });
      }
    }

    const current = [...readSave().team];
    for (const uid of current.filter((item) => !desiredUids.includes(item))) {
      if (readSave().team.length <= desiredUids.length) break;
      const slot = document.querySelector(`#team-slots [data-team-uid="${CSS.escape(uid)}"]`);
      const pcGrid = document.querySelector("#pc-grid");
      if (!slot || !pcGrid) break;
      await dragPokemon(slot, pcGrid, "清理多余成员");
      await waitFor(() => !readSave().team.includes(uid), { label: "清理多余成员" });
    }

    if (search) {
      search.value = "";
      await jitter(140, 360);
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await jitter(180, 420);
    }
    const finalSave = readSave();
    const final = [...finalSave.team];
    const missing = desiredUids.filter((uid) => !final.includes(uid));
    if (missing.length) {
      // 缺谁、被谁顶掉都写清楚，不再只丢一句「第五队未能完整应用」让人猜。
      const detail = missing.map((uid) => {
        const mon = finalSave.mons.find((item) => String(item.uid) === String(uid));
        const blocker = final
          .map((other) => finalSave.mons.find((item) => String(item.uid) === String(other)))
          .find((other) => mon && teamMembersConflict(mon, other));
        const name = mon ? species(mon.id)?.n || mon.id : uid;
        return blocker ? `${name}（被${species(blocker.id)?.n || blocker.id}顶掉）` : name;
      }).join("、");
      throw new Error(`${label}未能完整应用：${detail}`);
    }
    return {
      uids: final,
      names: final.map((uid) => {
        const mon = finalSave.mons.find((item) => String(item.uid) === String(uid));
        return species(mon?.id)?.n || String(uid);
      }),
    };
  }

  function pokemonHomeRegion(mon) {
    if (mon?.reg === "kanto2") return "johto";
    return REGION_ORDER.includes(mon?.reg) ? mon.reg : "kanto";
  }

  function isMonAvailableInCurrentRegion(save, mon) {
    if (!save?.link) return true;
    const side = pokemonHomeRegion(mon) === save.link.to ? "to" : "from";
    return side === save.link.side;
  }

  function availableTeamCandidates(save) {
    return (save?.mons || []).filter((mon) => mon?.uid && mon.level > 0 && isMonAvailableInCurrentRegion(save, mon));
  }

  // 原生队伍编辑器的互斥对（游戏里的 `TEAM_APART`）：焰白/暗黑酋雷姆不能和对应的黑白龙同队。
  const SPECIAL_TEAM_APART = new Map([[643, [64602]], [644, [64601]]]);

  // 和游戏 `beingOf(mon)`（压缩包里的 `mo`）同一套分组：
  //   · 所有超级进化形态归一组 `"mega"` —— 一队只能有一只 mega，拖第二只进去会把第一只顶回电脑；
  //   · 独占形态（代欧奇希斯 / 洛托姆 / 未知图腾…）按基础种族归一组（`u`）；
  //   · 其余按「闪光 / 普通 + 种族」分组 —— 同种同色不能同队，闪光与普通可以。
  // 以前这里只比 `u` 和种族号：看不出两只 mega 互斥，推荐阵容把两只 mega 放一起，
  // 拖第二只时游戏把第一只顶回电脑，最后一定缺一只 →「第五队未能完整应用」。
  function teamIdentity(mon) {
    if (!mon) return "";
    const meta = species(mon.id);
    if (meta?.mega) return "mega";
    const singleFormBase = meta?.u;
    if (singleFormBase != null) return "single:" + singleFormBase;
    return (mon.shiny ? "shiny:" : "mon:") + mon.id;
  }

  // 两只不能同队：beingOf 同组，或 TEAM_APART 成对（游戏 `keepOne / keepAll` 里的 `No` / `Bo`）。
  function teamMembersConflict(a, b) {
    if (!a || !b) return false;
    const left = Number(a.id);
    const right = Number(b.id);
    return teamIdentity(a) === teamIdentity(b)
      || Boolean(SPECIAL_TEAM_APART.get(left)?.includes(right))
      || Boolean(SPECIAL_TEAM_APART.get(right)?.includes(left));
  }

  function preferredTeamCandidates(save, config = settings.candidatePool) {
    const pool = normalizeCandidatePool(config);
    if (!pool.enabled) return [];
    const selected = new Set(pool.uids);
    return availableTeamCandidates(save).filter((mon) => selected.has(String(mon.uid)) && combinedStatValue(mon) + 1e-9 >= pool.minPower);
  }

  function teamCandidatesForRecommendation(save) {
    return availableTeamCandidates(save);
  }

  function requiredTeamSize(save) {
    return Math.min(6, new Set(teamCandidatesForRecommendation(save).map(teamIdentity)).size);
  }

  function duplicateKeepCandidates(save, regions = settings.duplicateKeepRegions) {
    const representatives = new Map();
    for (const mon of save.mons || []) {
      const meta = species(mon.id);
      if (!meta || meta.g || meta.m) continue;
      if (!regions.includes(pokemonHomeRegion(mon))) continue;
      if (representatives.has(mon.id)) continue;
      representatives.set(mon.id, mon);
    }
    return [...representatives.entries()].map(([id, mon]) => ({ id, mon }));
  }

  function renderDuplicateKeepProgress() {
    const root = document.querySelector("#pca-duplicate-keep-status");
    if (!root) return;
    const progress = runtime.duplicateKeep;
    if (!progress) {
      root.textContent = t("duplicateKeepIdle");
      return;
    }
    root.textContent = language() === "en"
      ? `${progress.done}/${progress.total} · changed ${progress.changed} · skipped ${progress.skipped}${progress.cancelled ? " · cancelled" : ""}`
      : `${progress.done}/${progress.total} · 已更改${progress.changed} · 跳过${progress.skipped}${progress.cancelled ? " · 已取消" : ""}`;
  }

  async function revealPokemonCard(mon) {
    // 图鉴卡 / 结算卡挡在队伍页上时，点卡片只会点在遮罩上 —— 先把它们清掉，
    // 否则后面等「宝可梦详情」必然超时（真机 2026-12-10 03:41 就是这么暂停的）。
    if (document.querySelector(".oc-modal, .dexcard-modal, #modal-root.open")) await dismissGameModal();
    await openScreen("team");
    const quickPacing = { beforeMin: 180, beforeMax: 420, afterMin: 120, afterMax: 300 };
    const evoFilter = document.querySelector("#pc-evo.on");
    if (evoFilter) await pacedClick(evoFilter, language() === "en" ? "Evolution filter" : "进化筛选", quickPacing);
    const shinyFilter = document.querySelector("#pc-shiny.on");
    if (shinyFilter) await pacedClick(shinyFilter, language() === "en" ? "Shiny filter" : "异色筛选", quickPacing);
    for (const filter of [...document.querySelectorAll("#pc-active button")]) {
      await pacedClick(filter, language() === "en" ? "PC filter" : "电脑筛选按钮", quickPacing);
    }
    const search = document.querySelector("#pc-search");
    let card = document.querySelector(`#team-slots [data-team-uid="${CSS.escape(String(mon.uid))}"]`);
    if (!card && search) {
      search.value = pcSearchTerm(mon.id);
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await jitter(180, 420);
      card = await waitFor(
        () => document.querySelector(`#pc-grid .pc-cell[data-uid="${CSS.escape(String(mon.uid))}"]`),
        { label: language() === "en" ? "Buddy candidate in the PC" : "电脑中的伙伴候选" },
      );
    }
    if (!card) throw new Error(`找不到伙伴候选：${species(mon.id)?.n || mon.id}`);
    return { card, search, quickPacing };
  }

  async function setBuddyThroughGame(mon) {
    const { card, search, quickPacing } = await revealPokemonCard(mon);
    await pacedClick(card, `${species(mon.id)?.n || mon.id}${language() === "en" ? " details" : "详情"}`, quickPacing);
    // 页面上可能同时挂着好几张 .dexcard.v2（图鉴/收藏/队伍页都会渲染），
    // 只等 .dexcard.v2 会抓到别人的卡，然后在里面找不到伙伴按钮。
    const detail = await waitFor(() => {
      const cards = [...document.querySelectorAll(".dexcard.v2")];
      return cards.find((node) => node.querySelector(".dc-buddy")) || null;
    }, { label: language() === "en" ? "Pokemon details" : "宝可梦详情" });
    try {
      const toggle = detail.querySelector(".dc-buddy");
      if (!toggle) throw new Error("宝可梦详情中缺少伙伴按钮");
      const settled = () => String(readSave().buddy?.uid) === String(mon.uid);
      const label = language() === "en" ? "Buddy update" : "伙伴更新";
      if (toggle.getAttribute("aria-pressed") !== "true") {
        await pacedClick(toggle, language() === "en" ? "Set Buddy" : "设置伙伴", quickPacing);
        await waitFor(settled, { label });
        return true;
      }
      // 按钮已经写着「已设置」—— 再点一下会把伙伴取消掉，所以不能点。
      // 但也不能就此当成成功：真机 2026-12-10 日志里同一只被连着记了两次「自动伙伴」，
      // 就是因为这条分支不点也不复核。按钮说的不算，存档说了才算。
      return await waitFor(settled, { label, timeout: 3_000 }).then(() => true).catch(() => false);
    } finally {
      const close = detail.querySelector(".dc-x");
      if (close) await pacedClick(close, language() === "en" ? "close details" : "关闭详情", quickPacing);
      if (search?.value) {
        search.value = "";
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }

  async function manageBuddy(save) {
    if (!settings.autoBuddy || save?.adv?.battle || save?.adv?.event) return false;
    if (Date.now() - runtime.lastBuddyCheckAt < 5_000) return false;
    runtime.lastBuddyCheckAt = Date.now();
    // 上一次游戏没认这次设置：十分钟内不再碰它，别每 5 秒重试一遍。
    if (Date.now() < Number(runtime.buddyBlockUntil || 0)) return false;
    const candidate = bestBuddyCandidate(save);
    if (!candidate) {
      runtime.buddyStatus = t("buddyComplete");
      return false;
    }
    runtime.buddyStatus = buddyStatusText(save);
    if (String(save.buddy?.uid) === String(candidate.mon.uid)) return false;
    // 刚把它设上去、转眼游戏又换回来了（换队 / 回血会重置伙伴）：
    // 真机 2026-12-10 17:32 / 17:34 同一只暴鲤龙被设了两次（间隔 106 秒），
    // 所以冷却拉到五分钟 —— 伙伴本身不影响收益，频繁重设只会刷日志、抢屏幕。
    const uid = String(candidate.mon.uid);
    if (runtime.buddySetUid === uid && Date.now() - Number(runtime.buddySetAt || 0) < 5 * 60_000) return false;
    const name = species(candidate.mon.id)?.n || candidate.mon.id;
    const changed = await exclusive(t("autoBuddyTitle"), () => setBuddyThroughGame(candidate.mon));
    const current = readSave();
    runtime.buddyStatus = buddyStatusText(current);
    if (!changed) return false;
    // exclusive 只保证「没抛错」，不保证游戏真的照办了 —— 以存档为准再确认一遍。
    if (String(current.buddy?.uid) !== uid) {
      runtime.buddyBlockUntil = Date.now() + 10 * 60_000;
      log(language() === "en"
        ? `Automatic Buddy: the game did not keep ${name} as Buddy; retrying in ten minutes`
        : `自动伙伴：游戏没认这次设置（${name}），十分钟后再试`, "error");
      return false;
    }
    runtime.buddySetUid = uid;
    runtime.buddySetAt = Date.now();
    log(language() === "en"
      ? `Automatic Buddy: ${name} · Lv.${candidate.mon.level}/${candidate.cap} · combined ${candidate.power}`
      : `自动伙伴：${name} · Lv.${candidate.mon.level}/${candidate.cap} · 综合能力${candidate.power}`);
    return true;
  }

  async function setDuplicateKeepForMon(mon, enabled) {
    await openScreen("team");
    const quickPacing = { beforeMin: 250, beforeMax: 600, afterMin: 150, afterMax: 350 };
    const search = document.querySelector("#pc-search");
    let card = document.querySelector(`#team-slots [data-team-uid="${CSS.escape(mon.uid)}"]`);
    if (!card && search) {
      search.value = pcSearchTerm(mon.id);
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await jitter(180, 420);
      card = document.querySelector(`#pc-grid .pc-cell[data-uid="${CSS.escape(mon.uid)}"]`);
    }
    if (!card) return false;
    await pacedClick(card, `${species(mon.id)?.n || mon.id}详情`, quickPacing);
    const detail = await waitFor(() => document.querySelector(".dexcard.v2"), { label: "宝可梦详情" });
    try {
      const toggle = detail.querySelector(".keep-row");
      if (!toggle) return false;
      const current = toggle.getAttribute("aria-checked") === "true";
      if (current === enabled) return "unchanged";
      await pacedClick(toggle, t("duplicateKeepTitle"), quickPacing);
      await waitFor(
        () => detail.querySelector(".keep-row")?.getAttribute("aria-checked") === String(enabled),
        { label: t("duplicateKeepTitle") },
      );
      return "changed";
    } finally {
      const close = detail.querySelector(".dc-x");
      if (close) await pacedClick(close, language() === "en" ? "close details" : "关闭详情", quickPacing);
    }
  }

  async function bulkSetDuplicateKeeps(enabled) {
    if (runtime.duplicateKeep?.active) return;
    if (!confirm(enabled ? t("duplicateKeepConfirmOn") : t("duplicateKeepConfirmOff"))) return;
    await exclusive(t("duplicateKeepTitle"), async () => {
      const candidates = duplicateKeepCandidates(readSave(), settings.duplicateKeepRegions);
      runtime.duplicateKeep = { active: true, enabled, total: candidates.length, done: 0, changed: 0, skipped: 0, cancelled: false };
      renderDuplicateKeepProgress();
      try {
        for (const { mon } of candidates) {
          if (runtime.duplicateKeep.cancelled) break;
          try {
            const result = await setDuplicateKeepForMon(mon, enabled);
            if (result === "changed") runtime.duplicateKeep.changed += 1;
            else runtime.duplicateKeep.skipped += 1;
          } catch (error) {
            runtime.duplicateKeep.skipped += 1;
            log(`${species(mon.id)?.n || mon.id}：${error.message}`);
          }
          runtime.duplicateKeep.done += 1;
          renderDuplicateKeepProgress();
        }
      } finally {
        const search = document.querySelector("#pc-search");
        if (search?.value) {
          search.value = "";
          search.dispatchEvent(new Event("input", { bubbles: true }));
        }
        runtime.duplicateKeep.active = false;
        renderDuplicateKeepProgress();
      }
      log(language() === "en"
        ? `Keep duplicates bulk action: ${runtime.duplicateKeep.changed} changed, ${runtime.duplicateKeep.skipped} skipped`
        : `批量保留重复：已更改${runtime.duplicateKeep.changed}，跳过${runtime.duplicateKeep.skipped}`);
    });
  }

  function habitatForRoute(route) {
    if (route.habitat && DATA.habitats[route.habitat]) return DATA.habitats[route.habitat];
    const exact = `${route.sourceName}|${route.areas.join("+")}`;
    if (DATA.habitats[exact]) return DATA.habitats[exact];
    const match = Object.entries(DATA.habitats).find(([key]) => key.startsWith(`${route.sourceName}|`));
    return match?.[1] || null;
  }

  function daytimePhaseAt(timestamp, forceDay = false) {
    if (forceDay) return "day";
    const hour = new Date(timestamp).getHours();
    if (hour >= 20 || hour < 8) return "night";
    if (hour >= 10) return "day";
    return "morning";
  }

  function currentDaytimePhase(save, chapterIndex = save.adv.chapter) {
    const forcedDay = Boolean(chapter(chapterIndex)?.day && !(save.adv.unlocked > chapterIndex));
    return daytimePhaseAt(Number(save.lastTick) || Date.now(), forcedDay);
  }

  function weatherHash(value) {
    let hash = 2_166_136_261;
    for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16_777_619);
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 2_246_822_507);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 3_266_489_909);
    hash ^= hash >>> 16;
    return (hash >>> 0) / 4_294_967_296;
  }

  function routeClimate(route, region) {
    const config = DATA.weather;
    const source = (typeof route.climate === "string" ? config.climates[route.climate] : route.climate)
      || config.climates[route.bg];
    if (!source) return null;
    const climate = { ...source };
    for (const key of config.regionOff?.[region] || []) delete climate[key];
    for (const weights of [config.regionWeights?.[region]?.all, config.regionWeights?.[region]?.[route.bg]]) {
      for (const [key, multiplier] of Object.entries(weights || {})) {
        if (climate[key]) climate[key] *= multiplier;
      }
    }
    return Object.keys(climate).length ? climate : null;
  }

  function chapterClimate(item) {
    const climate = {};
    for (const route of item.routes) {
      if (route.indoor) continue;
      for (const [key, weight] of Object.entries(routeClimate(route, item.region) || {})) {
        climate[key] = (climate[key] || 0) + weight;
      }
    }
    return Object.keys(climate).length ? climate : null;
  }

  function generatedWeatherForRoute(item, route, timestamp, phase) {
    const ownClimate = routeClimate(route, item.region);
    if (!ownClimate || route.indoor) return null;
    const slot = Math.floor(timestamp / DATA.weather.slotMs);
    const chapterKey = `ch${item.index}`;
    let run = 0;
    while (run < 64 && weatherHash(`${chapterKey}|${slot - run}`) < DATA.weather.chance) run += 1;
    if (run % 2 === 0) return null;

    const choices = Object.entries(chapterClimate(item) || ownClimate)
      .filter(([key]) => !(phase === "night" && DATA.weather.types[key]?.daylight));
    if (!choices.length) return null;
    const total = choices.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = weatherHash(`${slot}|${chapterKey}`) * total;
    let selected = choices[0][0];
    for (const [key, weight] of choices) {
      roll -= weight;
      if (roll <= 0) {
        selected = key;
        break;
      }
    }
    const supported = (key) => ownClimate[key] && !(phase === "night" && DATA.weather.types[key]?.daylight);
    if (supported(selected)) return selected;
    return (DATA.weather.translate[selected] || []).find(supported) || null;
  }

  function currentWeatherForRoute(save, item, route, timestamp, phase) {
    if (Object.hasOwn(route, "weather")) return route.weather;
    if (!routeClimate(route, item.region) || route.indoor) return null;
    const slot = Math.floor(timestamp / DATA.weather.slotMs);
    if (item.weather) return Array.isArray(item.weather) ? item.weather[slot % item.weather.length] : item.weather;
    const roamer = Object.entries(save.roam?.at || {}).find(([, value]) => (
      Number(value?.ch) === item.index && Number(value?.until) > timestamp
    ));
    if (roamer && DATA.roamingWeather[roamer[0]]) return DATA.roamingWeather[roamer[0]];
    return generatedWeatherForRoute(item, route, timestamp, phase);
  }

  // 季节：游戏把当前季节直接写在 `#arena[data-season]` 上（spring / summer / autumn / winter），
  // 每 3 天换一季，和昼夜、天气一样是**独立的一层**。
  // 助手以前完全没读这一层 —— 真机 2026-12-05 22:5x 的「一直在抓虫宝包」就是它：
  // 矢车森林的 `spring` 桶里有 虫宝包(540) / 宝包茧(541) / 百足蜈蚣(543) / 车轮球(544) 四只，
  // 而游戏对「出现过在某个季节桶里」的种是**硬排除**的（bundle `Xe()` 里
  // `Ps[id]=[季节…] → Ja[id]=那个列表 → 当前季节不在列表 → Rt.add(id) → Be[id]=0`）。
  // 现在秋天，这四只一只都不出，但 `base` 里它们还有 10.3% —— 只看 base 就会当成能抓，
  // 于是收集目标锁死在虫宝包上，整晚「重玩本章」空转。
  const SEASON_KEYS = ["spring", "summer", "autumn", "winter"];

  // 2026-12-20 真机：`#arena[data-season]` 并不总是有。游戏只在「合众 + 室外节点」才写它
  // （bundle 里的 `Sa()`：其它地区、洞穴/室内 `DAYTIME.indoorNode` 走 `delete t.dataset.season`）。
  // 读不到 ≠ 没有季节：在巨人洞窟（室内）读到 null → 季节排除整段失效 → 只在春天出没的虫宝包
  // 又成了可抓目标 → 切回甲虫徽章（室外，data-season=winter）又立刻「条件已变化」→
  // 甲虫徽章 ⇄ 巨人洞窟 每 2.5 分钟来回换队，15:25–21:47 空转六个多小时。
  // 所以：DOM 上有值就信 DOM（能覆盖活动强制季节）；没有就按游戏 `DAYTIME.season()` 同一套公式算：
  // `SEASONS[Math.floor(天序号 / 3) % 4]`，天序号 = 本地日历日按 UTC 零点换算成天。
  function currentSeason(timestamp = Date.now()) {
    if (typeof document !== "undefined") {
      try {
        const value = document.querySelector("#arena")?.dataset?.season;
        if (SEASON_KEYS.includes(value)) return value;
      } catch { /* 拿不到 DOM 就按日期算 */ }
    }
    const date = new Date(timestamp);
    const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
    return SEASON_KEYS[((Math.floor(day / 3) % 4) + 4) % 4];
  }

  function habitatWeights(habitat, phase, weather, season = currentSeason()) {
    const weights = {};
    for (const table of [habitat?.base, habitat?.[phase], habitat?.[weather], season ? habitat?.[season] : null]) {
      if (!table || typeof table !== "object") continue;
      for (const [id, weight] of Object.entries(table)) {
        if (Number(weight) > 0) weights[id] = Number(weight);
        else delete weights[id];
      }
    }
    // 季节限定：只要某种出现在任何一个季节桶里，当前季节不在那份列表里就清零。
    // 认不出季节时不动 —— 宁可多抓，也不要凭空的把目标砍掉。
    if (!habitat || !season) return weights;
    const locked = new Map();
    for (const key of SEASON_KEYS) {
      for (const [id, weight] of Object.entries(habitat[key] || {})) {
        if (!(Number(weight) > 0)) continue;
        const list = locked.get(id) || [];
        if (!list.includes(key)) list.push(key);
        locked.set(id, list);
      }
    }
    for (const [id, list] of locked) {
      if (!list.includes(season)) delete weights[id];
    }
    return weights;
  }

  function routeWeights(route, phase, weather, season = currentSeason()) {
    const habitat = habitatForRoute(route);
    const weights = habitatWeights(habitat, phase, weather, season);
    if (!habitat) {
      for (const id of route.species || []) weights[id] = Math.max(weights[id] || 0, 1);
      for (const area of route.areas || []) {
        for (const entry of DATA.encounters[area] || []) {
          const [id, , , weight, method] = entry;
          if (method === "gift") continue;
          weights[id] = Math.max(weights[id] || 0, Number(weight) || 1);
        }
      }
    }
    return weights;
  }

  // 这一章刚刚「点进不去」：十分钟内别再拿它当计划目标。
  // 真机 2026-12-09 21:00：图鉴收集把目标指到章节 87，`switchChapter` 点了进入、游戏没切章，
  // 十秒后报「等待进入章节87超时」。如果下一轮还算出同一个目标，就是每十秒撞一次同一堵墙 ——
  // 所以失败一次就记一笔，规划时先把这一章排除，让别的目标（别的章节 / 神兽 / 条件等待）顶上来。
  function chapterSwitchBlocked(index, now = Date.now()) {
    // 这几个规划函数会被单测当纯函数单独抽出来跑，沙盒里没有 runtime —— 当作没被拦住。
    const blocked = typeof runtime === "undefined" ? null : runtime.chapterSwitchBlocked;
    if (!blocked) return false;
    if (Number(blocked.chapter) !== Number(index)) return false;
    return now - Number(blocked.at || 0) < 10 * 60 * 1000;
  }

  function noteChapterSwitchBlocked(index) {
    if (!Number.isFinite(Number(index))) return;
    if (Number(runtime.chapterSwitchBlocked?.chapter) === Number(index)) return;
    runtime.chapterSwitchBlocked = { chapter: Number(index), at: Date.now() };
    log(`十分钟内不再把目标指到「${chapter(Number(index))?.name || `章节${index}`}」—— 刚才点了进入，游戏没切过去`, "error");
  }

  function availableChapters(save) {
    const regions = new Set(collectionScopeRegions(save));
    return DATA.chapters.filter((item) => item.index <= save.adv.unlocked
      && regions.has(item.region)
      && !chapterSwitchBlocked(item.index));
  }

  function unlockedRegions(save) {
    return [...new Set(DATA.chapters
      .filter((item) => item.index <= save.adv.unlocked)
      .map((item) => item.region))];
  }

  function collectionScopeRegions(save) {
    const unlocked = unlockedRegions(save);
    if (settings.regionScope === "current") return [currentRegion(save)];
    if (settings.regionScope === "custom") return unlocked.filter((region) => settings.customRegions.includes(region));
    return unlocked;
  }

  function routeCanContainSpecies(route, speciesId) {
    const habitat = habitatForRoute(route);
    if (!habitat) return (route.species || []).includes(Number(speciesId));
    return Object.values(habitat).some((table) => Number(table?.[speciesId] || 0) > 0);
  }

  function chaptersInCollectionScope(save, options) {
    const includeStoryLocked = Boolean(options?.includeStoryLocked);
    const regions = new Set(collectionScopeRegions(save));
    return DATA.chapters.filter((item) => (
      regions.has(item.region) && (includeStoryLocked || item.index <= save.adv.unlocked)
    ));
  }

  // options.chapters：情报卡（获取途径）要查「全部已解锁章节」，不受收集范围筛选影响；
  // 不传就仍是 availableChapters(save)，自动规划的老行为不变。
  function plansForSpecies(save, speciesId, timestamp = Number(save.lastTick) || Date.now(), options = {}) {
    const plans = [];
    const pool = Array.isArray(options?.chapters) ? options.chapters : availableChapters(save);
    for (const item of pool) {
      for (const route of item.routes) {
        const phase = daytimePhaseAt(timestamp, Boolean(item.day && !(save.adv.unlocked > item.index)));
        const weather = currentWeatherForRoute(save, item, route, timestamp, phase);
        const weight = routeWeights(route, phase, weather)[speciesId] || 0;
        if (weight <= 0) continue;
        const dryWeight = routeWeights(route, phase, null)[speciesId] || 0;
        const weatherLimited = Boolean(weather && dryWeight <= 0);
        const prefixCost = route.stepIndex + 1;
        const score = weight * Math.max(1, route.wild) / prefixCost;
        plans.push({
          speciesId: Number(speciesId),
          chapter: item.index,
          chapterName: item.name,
          zone: route.name,
          sourceZone: route.sourceName,
          wild: route.wild,
          prefixCost,
          weight,
          score,
          phase,
          weather,
          weatherLimited,
        });
      }
      for (const encounter of item.staticEncounters || []) {
        if (Number(encounter.id) !== Number(speciesId)) continue;
        if (encounter.once && save.adv?.gifts?.[encounter.once]) continue;
        if ((encounter.caught || []).some((id) => !isCaught(save, id))) continue;
        const generated = save.adv.chapter === item.index && !save.adv.zone && !save.adv.event
          && (save.adv.nodes || []).some((node, index) => node.type === "static"
            && Number(node.id) === Number(speciesId) && index >= (save.adv.node ?? 0));
        if (!generated && encounter.needs && Number(save.items?.[encounter.needs] || 0) < Number(encounter.needN || 1)) continue;
        if (!generated && encounter.after && !save.adv.gifts?.[encounter.after]) continue;
        const phase = daytimePhaseAt(timestamp, Boolean(item.day && !(save.adv.unlocked > item.index)));
        if (!generated && encounter.night && phase !== "night") continue;
        if (!generated && encounter.day && phase === "night") continue;
        const weather = currentWeatherForRoute(save, item, encounter, timestamp, phase);
        if (!generated && encounter.skies?.length && !encounter.skies.includes(weather)) continue;
        const prefixCost = encounter.stepIndex + 1;
        const chance = Number(encounter.chance || 1);
        plans.push({
          speciesId: Number(speciesId),
          chapter: item.index,
          chapterName: item.name,
          zone: encounter.name,
          sourceZone: encounter.sourceName,
          static: true,
          staticOnce: encounter.once,
          prefixCost,
          weight: chance,
          score: chance / prefixCost,
          phase,
          weather,
          weatherLimited: Boolean(encounter.night || encounter.day || encounter.skies?.length),
          level: encounter.level || item.ace,
        });
      }
    }
    return plans.sort((a, b) => b.score - a.score || a.prefixCost - b.prefixCost);
  }

  function regionInCollectionScope(save, region) {
    if (settings.regionScope === "current") return currentRegion(save) === region;
    if (settings.regionScope === "custom") return settings.customRegions.includes(region);
    return true;
  }

  function ownsSpecialPrerequisite(save, id) {
    // 与游戏的 owns 一致：盒子、寄放屋以及地下通道远征中的实际个体。
    return (save.mons || []).some((mon) => Number(mon.id) === id)
      || (save.pension?.mons || []).some(({ mon }) => Number(mon?.id) === id)
      || (save.under?.slots || []).some((slot) => (slot.mons || []).some((mon) => Number(mon?.id) === id));
  }

  function isSpecialComplete(save, id) {
    const special = DATA.specialZones.find((item) => item.id === id);
    return special?.forms ? special.forms.every((form) => isCaught(save, form)) : isCaught(save, id);
  }

  function specialConditionStatus(save, condition, special) {
    if (!condition) return { met: true, reason: "" };
    if (condition.kind === "owns") {
      const missing = (condition.ids || []).filter((id) => !ownsSpecialPrerequisite(save, id));
      return missing.length
        ? { met: false, reason: `${language() === "en" ? "Needs" : "需要拥有"} ${missing.map((id) => species(id)?.n || id).join("、")}` }
        : { met: true, reason: "" };
    }
    if (condition.kind === "all") {
      const unmet = (condition.list || []).map((item) => specialConditionStatus(save, item, special))
        .filter((result) => !result.met);
      return { met: unmet.length === 0, reason: unmet.map(({ reason }) => reason).filter(Boolean).join("；") };
    }
    if (condition.kind === "item") {
      const met = specialItemHeld(save, condition.item);
      if (met) return { met: true, reason: "" };
      if (condition.item === "auroraticket") {
        const floor = Math.max(Number(save.tower?.top || 0), Number(save.tower?.best?.floor || 0));
        const bp = Number(save.tower?.bp || 0);
        return { met: false, reason: language() === "en"
          ? `AuroraTicket: Battle Tower shop · floor ${floor}/40 · ${bp}/1000 BP`
          : `诞生之岛船票：对战塔商店兑换 · 楼层 ${floor}/40 · 对战点 ${bp}/1000` };
      }
      if (ROAD_ITEM_NAMES[condition.item] && save.adv.gifts?.[condition.item]) {
        const title = roadItemName(condition.item);
        return { met: false, reason: language() === "en"
          ? `${title} was already found and is now missing from inventory`
          : `${title}已拾取过，但当前库存中没有` };
      }
      return { met: false, reason: condition.text || `${language() === "en" ? "Needs item" : "需要道具"} ${condition.item}` };
    }
    if (condition.kind === "door") {
      const met = Boolean(save.zoneDoors?.[condition.key]);
      const blocked = runtime.independentBlocks.get(`door:${condition.key}`);
      const reason = [inscriptionStatus(save, condition.key), blocked?.until > Date.now() ? blocked.reason : ""].filter(Boolean).join("；");
      return { met, reason: met ? "" : reason };
    }
    if (condition.kind === "league") {
      const badge = DATA.chapters.find((item) => item.region === condition.region && item.boss?.champion)?.boss?.badge;
      const met = Boolean(badge && save.adv.badges?.includes(badge));
      return { met, reason: met ? "" : (condition.text || t("specialConditionLocked")) };
    }
    if (["dex", "type", "types", "count"].includes(condition.kind)) {
      const ids = roadDexConditionIds(condition, special);
      if (!ids.length) return { met: false, reason: t("specialConditionLocked") };
      const have = ids.filter((id) => isCaught(save, id)).length;
      const required = condition.kind === "count" ? condition.need : ids.length;
      const typeNames = { electric: "电", ice: "冰", fire: "火", ground: "地面", water: "水", steel: "钢", rock: "岩石", grass: "草", bug: "虫" };
      const types = condition.types || (condition.type ? [condition.type] : []);
      const label = types.length ? (language() === "en" ? `Pokédex: ${types.join(" / ")}`
        : `图鉴：${types.map((type) => typeNames[type] || type).join("／")}属性`)
        : (language() === "en" ? "Regional Pokédex" : "地区图鉴");
      return { met: have >= required, reason: have < required ? `${label} ${have}/${required}` : "" };
    }
    if (condition.kind === "tally") {
      const value = Number(save.stats?.byReg?.[special.region]?.[condition.field] || 0);
      return { met: value >= condition.need, reason: `${(condition.text || "").replace("{n}", condition.need)} · ${value}/${condition.need}` };
    }
    if (condition.kind === "elite") {
      const tier = Number(save.elite?.[condition.zone]?.t || 0);
      const blocked = runtime.independentBlocks.get(`elite:${condition.zone}:${tier + 1}`);
      const reason = [elitePrerequisiteStatus(save, condition), blocked?.until > Date.now() ? blocked.reason : ""].filter(Boolean).join("；");
      return { met: tier >= condition.tier, reason: tier >= condition.tier ? "" : reason };
    }
    return { met: false, reason: condition.text || t("specialConditionLocked") };
  }

  function specialTargetStatus(save, speciesId) {
    const special = (DATA.specialZones || []).find((item) => item.id === Number(speciesId));
    if (!special) return null;
    const regionChapters = DATA.chapters.filter((item) => item.region === special.region && item.index <= save.adv.unlocked);
    const blockers = [];
    if (!regionChapters.length) blockers.push(t("specialRegionLocked"));
    if (!regionInCollectionScope(save, special.region)) blockers.push(t("specialOutsideScope"));
    if (special.badge && !save.adv.badges?.includes(special.badge)) {
      blockers.push(language() === "en" ? `Needs badge: ${special.badgeName || special.badge}`
        : `需要徽章：${special.badgeName || special.badge}`);
    }
    if (!insideNormalSpecial(save, special.id)) {
      const condition = specialConditionStatus(save, special.condition, special);
      if (!condition.met) blockers.push(condition.reason || t("specialConditionLocked"));
      blockers.push(specialTimingStatus(save, special), specialEntryIssue(special.id));
    }
    const unmet = [...new Set(blockers.filter(Boolean))];
    if (unmet.length) return { special, open: false, reason: unmet.join("；"), chapter: null };

    const normalChapters = regionChapters.filter((item) => !item.league);
    const chapterPlan = normalChapters.find((item) => item.index === special.anchor)
      || normalChapters.find((item) => item.routes.some((route) => route.areas.some((area) => special.areas.includes(area))))
      || normalChapters.at(-1);
    return { special, open: true, reason: "", chapter: chapterPlan?.index ?? null };
  }

  function specialPlansForSpecies(save, speciesId) {
    const status = specialTargetStatus(save, speciesId);
    if (!status?.open || status.chapter == null || isSpecialComplete(save, Number(speciesId))) return [];
    return [{
      speciesId: Number(speciesId),
      chapter: status.chapter,
      chapterName: chapter(status.chapter)?.name,
      zone: status.special.zone,
      sourceZone: status.special.sourceZone,
      region: status.special.region,
      special: true,
      score: 0.5,
      prefixCost: 1,
      level: status.special.level,
    }];
  }

  const moonCalendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  });

  function specialMoonAt(timestamp) {
    // 游戏以巴黎时间 08:00 为月相分界，循环为 8 天。
    const parts = Object.fromEntries(moonCalendar.formatToParts(timestamp - 28_800_000)
      .map(({ type, value }) => [type, Number(value)]));
    const day = Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000;
    const phase = (day % 8 + 8) % 8;
    if (phase < 2) return "full";
    if (phase === 4 || phase === 5) return "new";
    return phase < 4 ? "wane" : "wax";
  }

  function specialTimingStatus(save, special) {
    const now = Number(save.lastTick) || Date.now();
    const night = currentDaytimePhase(save) === "night";
    if (special.moon && (!night || specialMoonAt(now) !== special.moon)) {
      const full = special.moon === "full";
      return language() === "en" ? (full ? "Wait for a full-moon night" : "Wait for a new-moon night")
        : (full ? "等待满月夜" : "等待新月夜");
    }
    if (special.when && (special.when === "night") !== night) {
      return language() === "en" ? `Wait for ${special.when}` : (special.when === "night" ? "等待夜间" : "等待白天（含早晨）");
    }
    return "";
  }

  function specialEntryIssue(id) {
    const blocked = runtime.specialEntryBlocks.get(id);
    if (!blocked) return "";
    if (blocked.until > Date.now()) return blocked.reason;
    runtime.specialEntryBlocks.delete(id);
    return "";
  }

  function insideNormalSpecial(save, id) {
    return Number(save.adv.zone?.id) === id && !save.adv.zone.elite && !save.adv.zone.riddle;
  }

  function specialChoiceIds() {
    return [...new Set([...settings.manualTargets, ...DATA.specialZones.map((item) => item.id)])];
  }

  function clearCollectionTarget() {
    runtime.target = null;
    runtime.targetPlan = null;
    runtime.teamPlan = null;
    runtime.specialFight = null;
    runtime.attempts = 0;
  }

  const SPECIAL_ROTATE_AFTER = 3;
  const SPECIAL_MAX_LINEUPS = 4;

  function fixedTeamUids(save, zoneId) {
    const zone = DATA.specialZones.find((item) => item.id === zoneId);
    const valid = new Set((save.mons || []).filter((mon) => !save.link
      || (pokemonHomeRegion(mon) === save.link.to) === (zone?.region === save.link.to)).map(({ uid }) => String(uid)));
    return (save.eventTeams?.[`zone:${zoneId}`] || []).map(String).filter((uid) => valid.has(uid));
  }

  function fixedTeamCandidates(save, region) {
    const pool = normalizeCandidatePool(settings.candidatePool);
    const picked = new Set(pool.uids);
    const regionSide = region === save.link?.to;
    return (save.mons || []).filter((mon) => mon?.uid && mon.level > 0 && species(mon.id)
      && (!save.link || (pokemonHomeRegion(mon) === save.link.to) === regionSide)
      && (!pool.enabled || (picked.has(String(mon.uid)) && combinedStatValue(mon) + 1e-9 >= pool.minPower)));
  }

  function recommendFixedTeam(save, plan, foe, excluded, popular = []) {
    const enemies = enemyProfiles([{ id: foe, level: plan.level || 100 }]);
    const ranked = fixedTeamCandidates(save, plan.region).map((mon) => ({
      mon, ...scoreCandidate(mon, enemies, new Set(), [], COLLECTION_LEVEL_WEIGHT, ROAMING_PREFERRED_LEVEL, save, plan.level || 100),
    })).sort((a, b) => b.score - a.score);
    const rank = new Map(popular.map((id, index) => [id, index]));
    const preferred = [...ranked].sort((a, b) => (rank.get(a.mon.id) ?? Infinity) - (rank.get(b.mon.id) ?? Infinity) || b.score - a.score);
    const draft = (list, skip = null) => {
      const lineup = [];
      for (const entry of list) {
        if (lineup.length === 6) break;
        if (entry !== skip && lineup.every(({ mon }) => fixedTeamCompatible(mon, entry.mon, plan.eliteTier))) lineup.push(entry);
      }
      return lineup;
    };
    const best = draft(preferred);
    if (!best.length) return null;
    const matchup = draft(ranked);
    const signature = (lineup) => JSON.stringify(lineup.map(({ mon }) => String(mon.uid)));
    const alternatives = best.map((entry) => draft(preferred, entry)).filter((lineup) => lineup.length === best.length);
    const reordered = best.slice(1).map((lead, index) => [lead, ...best.slice(0, index + 1), ...best.slice(index + 2)]);
    const next = [best, matchup, ...alternatives, ...reordered].find((lineup) => !excluded.has(signature(lineup)));
    if (!next) return null;
    return {
      mons: next.map(({ mon }) => mon),
      details: next.map(({ mon, score, reason }) => ({ uid: mon.uid, id: mon.id, name: species(mon.id).n, score, reason })),
      signature: signature(next),
      usesPopularity: next !== matchup && next.some(({ mon }) => rank.has(mon.id)),
    };
  }

  // ── 固定神兽：模拟判定「打不过就换下一个」──────────────────────────────
  // 借鉴 PokeCatch-Helper 的传说宝可梦流程：先在游戏公式里把最强阵容重放一遍，
  // 模拟最强也赢不了（不是「打掉 80% 以下」才算）就不再反复换队硬撞 —— 记成「打不过」
  // 跳过，换下一个收集目标；等 PC 变强（候选前 24 只的等级/个体变了）或 6 小时后自动再试。
  // 2026-12-17 真机：最强也只有 96% / 98% 血时旧阈值不跳过，连败 3 次换一套仍是 96%→98% 的
  // 近似阵容，再连败 3 次…… 四套烧完才放弃，用户看到的就是「一直连败都不换人」。
  const SPECIAL_SKIP_MS = 6 * 60 * 60 * 1000;
  const SPECIAL_SKIP_KEY = "pokecatch-assistant:special-skips-v1";
  const specialForecastCache = new Map();

  function specialSkipStore() {
    try {
      if (typeof localStorage === "undefined") return {};
      const raw = JSON.parse(localStorage.getItem(SPECIAL_SKIP_KEY) || "{}");
      return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function saveSpecialSkipStore(all) {
    try {
      if (typeof localStorage === "undefined" || typeof localStorage.setItem !== "function") return;
      localStorage.setItem(SPECIAL_SKIP_KEY, JSON.stringify(all));
    } catch { /* 存不下就只在本次页面生效 */ }
  }

  function specialRosterSig(save, region) {
    return fixedTeamCandidates(save, region)
      .map((mon) => ({
        key: `${mon.id}:${mon.level}:${mon.rank || 0}:${mon.shiny ? 1 : 0}`,
        level: Number(mon.level) || 0,
        id: Number(mon.id) || 0,
      }))
      .sort((a, b) => b.level - a.level || b.id - a.id)
      .slice(0, 24)
      .map((entry) => entry.key)
      .sort()
      .join("|");
  }

  function specialSkipBlocked(save, plan, now = Date.now()) {
    if (!plan?.special) return false;
    const all = specialSkipStore();
    const key = String(plan.speciesId);
    const row = all[key];
    if (!row) return false;
    if (Number(row.until) <= now || (row.sig && row.sig !== specialRosterSig(save, plan.region))) {
      delete all[key];
      saveSpecialSkipStore(all);
      return false;
    }
    return true;
  }

  function markSpecialSkipped(save, plan, reason, now = Date.now()) {
    const all = specialSkipStore();
    all[String(plan.speciesId)] = {
      until: now + SPECIAL_SKIP_MS,
      at: now,
      reason: String(reason || ""),
      sig: specialRosterSig(save, plan.region),
    };
    saveSpecialSkipStore(all);
  }

  function specialSkipSignature(save) {
    const all = specialSkipStore();
    return Object.keys(all)
      .filter((id) => {
        const special = DATA.specialZones.find((item) => item.id === Number(id));
        return special && specialSkipBlocked(save, { special: true, speciesId: Number(id), region: special.region });
      })
      .map((id) => `${id}:${all[id].until}`)
      .sort()
      .join(",");
  }

  function skippedSpecialNames(save) {
    return Object.keys(specialSkipStore()).flatMap((id) => {
      const special = DATA.specialZones.find((item) => item.id === Number(id));
      if (!special || isSpecialComplete(save, Number(id))
        || !specialSkipBlocked(save, { special: true, speciesId: Number(id), region: special.region })) return [];
      return [species(Number(id))?.n || `#${id}`];
    });
  }

  // 固定神兽一场战斗的遭遇参数 —— 照游戏 LegendZones / LEGEND_ZONE 配置：
  //   · 基础倍率 = 1 + ENEMY_HP_PER_ALLY × (6-1)，再乘 LEGEND_ZONE.HP(3) × 队伍光环；
  //   · 敌方伤害 = ENEMY_DAMAGE.static × LEGEND_ZONE.POWER(0.5) × 光环²；
  //   · 光环取自队伍（Lt(teamMons)）：闪光记 1，其余按 min(等级,100)/100 × 1.15^升星 取平均。
  // 不乘这些的话，传说地点 Boss 血量会被低估约 3 倍、伤害低估一半 —— 会误以为随便能赢。
  const SPECIAL_ZONE_HP = 3;
  const SPECIAL_ZONE_POWER = 0.5;
  const SPECIAL_RANK_STAT = 1.15;

  function specialTeamAura(mons) {
    if (!mons.length) return 1;
    const value = (mon) => (mon.shiny ? 1
      : Math.max(1, Math.min(Number(mon.level) || 1, 100) / 100 * SPECIAL_RANK_STAT ** Number(mon.rank || 0)));
    return mons.reduce((sum, mon) => sum + value(mon), 0) / mons.length;
  }

  function specialBattleEncounter(plan, foe, allies = []) {
    const aura = specialTeamAura(allies);
    return {
      kind: "static",
      name: species(foe)?.n || "",
      enemies: [{ id: Number(foe), level: Math.max(1, Number(plan?.level) || 100) }],
      boss: true,
      slots: 1,
      roundLimit: 60,
      damageMultiplier: (DATA.battle?.enemyDamage?.static ?? 1) * SPECIAL_ZONE_POWER * aura ** 2,
      hpMultiplier: (1 + (DATA.battle?.enemyHpPerAlly ?? 0.7) * 5) * SPECIAL_ZONE_HP * aura,
    };
  }

  function simulateSpecialLineup(save, plan, foe, mons) {
    if (!mons.length) return { win: false, damage: 0 };
    const allies = mons.map((mon) => freshBattleUnit({ ...mon }));
    const result = simulateDeterministicBattle(allies, specialBattleEncounter(plan, foe, mons));
    const enemy = result.detail.enemies[0];
    const remaining = enemy ? Math.max(0, enemy.remainingHp) / Math.max(1, enemy.maxHp) : 0;
    return { win: result.win, damage: result.win ? 1 : Math.max(0, Math.min(1, 1 - remaining)) };
  }

  // 在启发式推荐给出的前几套阵容里，用真实战斗公式各跑一遍，挑最能打的那套：
  // 赢了就停；赢不了就挑打掉血最多的。只跑 4 套模拟（每套约 10–15ms），不拖慢 tick。
  function bestSpecialLineup(save, plan, foe, excluded = new Set(), popular = []) {
    if (!fixedTeamCandidates(save, plan.region).length) return null;
    const tried = new Set(excluded);
    const candidates = [];
    for (let index = 0; index < 4; index += 1) {
      const team = recommendFixedTeam(save, plan, foe, tried, popular);
      if (!team || tried.has(team.signature) || candidates.some((row) => row.signature === team.signature)) break;
      tried.add(team.signature);
      candidates.push(team);
    }
    if (!candidates.length) return null;
    let best = null;
    for (const team of candidates) {
      const sim = simulateSpecialLineup(save, plan, foe, team.mons);
      const row = { ...team, win: sim.win, damage: sim.damage };
      if (!best || (Number(row.win) > Number(best.win))
        || (Number(row.win) === Number(best.win) && row.damage > best.damage + 1e-9)) best = row;
      if (best.win) break;
    }
    return best;
  }

  function specialForecast(save, plan, foe = plan.speciesId) {
    const key = `${plan.speciesId}|${foe}|${plan.level || 100}|${specialRosterSig(save, plan.region)}`;
    if (!specialForecastCache.has(key)) {
      if (specialForecastCache.size > 64) specialForecastCache.clear();
      const best = bestSpecialLineup(save, plan, foe, new Set(), []) || { win: false, damage: 0, mons: [] };
      // 玩家自己配的专属队伍（或当前的第五队）也模拟一遍：它能赢就不能把地点判成打不过。
      const legal = new Map((save.mons || []).map((mon) => [String(mon.uid), mon]));
      const native = fixedSelectedUids(save, plan).map((uid) => legal.get(uid)).filter(Boolean);
      const nativeSim = native.length ? { mons: native, ...simulateSpecialLineup(save, plan, foe, native) } : null;
      specialForecastCache.set(key, nativeSim?.win && !best.win ? nativeSim : best);
    }
    return specialForecastCache.get(key);
  }

  async function findFixedTeamCard(mon, search, grid) {
    const selector = `#evt-pick.open #evt-pc [data-uid="${CSS.escape(String(mon.uid))}"]`;
    const get = () => document.querySelector(selector);
    async function query(value) {
      search.value = value;
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await sleep(100);
    }
    await query(pcSearchTerm(mon.id));
    let card = get();
    if (!card) {
      // 搜索文本受游戏语言影响，备用路径始终按个体 UID 识别原生虚拟电脑列表。
      await query("");
      const stride = Math.max(100, Math.floor(grid.clientHeight * 0.8));
      for (let top = 0; ; top += stride) {
        grid.scrollTop = top;
        await sleep(90);
        card = get();
        if (card || grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 2 || grid.scrollTop < top) break;
      }
    }
    if (card) {
      card.scrollIntoView({ block: "nearest", behavior: "instant" });
      await sleep(90);
    }
    return get();
  }

  async function configureFixedTeam(plan, team, { allowed, mayEdit }) {
    const id = plan.speciesId;
    const desired = team.mons.map(({ uid }) => String(uid));
    const savedUids = () => fixedTeamUids(readSave(), id);
    if (!allowed() || nativeFixedEditor()) return false;
    if (JSON.stringify(savedUids()) === team.signature) return true;
    const editor = fixedEditorButton(plan);
    if (!editor) return false;
    const editing = { taken: false };
    runtime.fixedAutoEditor = editing;
    const opened = await pacedClick(editor, `${plan.zone}专属队伍`, undefined,
      () => allowed() && !nativeFixedEditor() && fixedEditorButton(plan) === editor);
    const dialog = opened && nativeFixedEditor();
    if (!dialog) {
      runtime.fixedAutoEditor = null;
      return false;
    }
    const grid = dialog.querySelector("#evt-pc");
    const search = dialog.querySelector("#evt-search");
    const slotOf = (uid) => dialog.querySelector(`#evt-team [data-uid="${CSS.escape(uid)}"]`);
    const cancelled = () => editing.taken || !mayEdit() || !dialog.classList.contains("open");
    try {
      if (!grid || !search || !dialog.querySelector("[data-evt-close]")) throw new Error("专属队伍界面结构缺失");
      for (const uid of savedUids().filter((member) => !desired.includes(member))) {
        if (cancelled()) return;
        await dragPokemon(slotOf(uid), grid, "移除旧专属队员", () => !cancelled());
        if (cancelled()) return false;
        await waitFor(() => !savedUids().includes(uid), { label: "旧专属队员移除" });
      }
      for (const mon of team.mons) {
        if (cancelled()) return;
        const uid = String(mon.uid);
        if (savedUids().includes(uid)) continue;
        const card = await findFixedTeamCard(mon, search, grid);
        if (cancelled()) return false;
        if (!card) throw new Error(`游戏专属队伍中找不到 ${species(mon.id)?.n || mon.id}`);
        await dragPokemon(card, dialog.querySelector("#evt-team .slot.empty"), "添加专属队员", () => !cancelled());
        if (cancelled()) return false;
        await waitFor(() => savedUids().includes(uid), { label: "专属队员加入" });
      }
      for (const [index, uid] of desired.entries()) {
        if (cancelled()) return;
        if (savedUids()[index] === uid) continue;
        await dragPokemon(slotOf(uid), dialog.querySelector(`#evt-team .slot[data-slot="${index}"]`), "调整专属队员出场顺序", () => !cancelled());
        if (cancelled()) return false;
        await waitFor(() => savedUids()[index] === uid, { label: "专属队伍顺序" });
      }
      if (cancelled()) return false;
      if (JSON.stringify(savedUids()) !== team.signature) throw new Error("游戏保存的专属队伍与推荐阵容不一致");
      return true;
    } finally {
      // 原生编辑器每次拖动会重绘标题和关闭按钮，必须在此时重新取元素。
      runtime.fixedAutoEditor = null;
      if (!editing.taken && dialog.classList.contains("open")) {
        const close = dialog.querySelector("[data-evt-close]");
        if (close) {
          await pacedClick(close, "关闭专属队伍编辑器");
          await waitFor(() => !document.querySelector("#evt-pick.open"), { label: "专属队伍编辑器关闭" });
        }
      }
    }
  }

  function fixedTeamCompatible(a, b, elite) {
    const legendary = (mon) => species(mon.id)?.g || species(mon.id)?.m;
    return !teamMembersConflict(a, b)
      // 精英 / 联盟的规则更严：同种（闪光或普通）也只能带一只；传说只带一只。
      && !(elite && Number(a?.id) === Number(b?.id))
      && !(elite && legendary(a) && legendary(b));
  }

  function fixedSelectedUids(save, plan) {
    const legal = new Map((save.mons || []).filter((mon) => !save.link
      || (pokemonHomeRegion(mon) === save.link.to) === (plan.region === save.link.to)).map((mon) => [String(mon.uid), mon]));
    const dedicated = fixedTeamUids(save, plan.speciesId);
    const uids = dedicated.length ? dedicated : (save.team || []).map(String).filter((uid) => legal.has(uid));
    if (!plan.eliteTier) return uids;
    const result = [];
    for (const uid of uids) {
      const mon = legal.get(uid);
      if (mon && result.every((other) => fixedTeamCompatible(mon, legal.get(other), true))) result.push(uid);
    }
    return result;
  }

  function fixedTeamSignature(save, plan) {
    return JSON.stringify(fixedSelectedUids(save, plan));
  }

  function fixedTeamFighting(save, signature) {
    const uids = (save.road || []).map(String);
    return !uids.length || JSON.stringify(uids) === signature;
  }

  function fixedEditorButton(plan) {
    const tier = plan.eliteTier ? `[data-lz-tier="${plan.eliteTier}"]` : ":not([data-lz-tier])";
    return document.querySelector(`#map-root [data-lz-team="${plan.speciesId}"]${tier}`);
  }

  async function openFixedTeamLocation(plan, allowed) {
    if (!allowed()) return null;
    await openChapterMap();
    const region = document.querySelector(`#map-root .rg.open[data-rg="${plan.region}"]`);
    if (!region || !allowed()) return null;
    await pacedClick(region, `${t(plan.region)}地图标签`, undefined, allowed);
    const row = document.querySelector(`#map-root .mp-row[data-ch="Z${plan.speciesId}"]`);
    if (!row || !allowed()) return null;
    await pacedClick(row, `${plan.zone}地图条目`, undefined, allowed);
    const tab = document.querySelector('#map-root [data-lz-view="zone"]:not(.on)');
    if (tab && allowed()) await pacedClick(tab, `${plan.zone}区域页`, undefined, allowed);
    return allowed() ? fixedEditorButton(plan) : null;
  }

  function fixedManualPlan(save) {
    const active = save?.adv?.zone;
    const zone = !active?.riddle && DATA.specialZones.find((item) => item.id === Number(active?.id));
    if (zone) return { speciesId: zone.id, region: zone.region, zone: zone.zone, eliteTier: active.elite || null };
    const planned = runtime.targetPlan;
    return planned?.special || planned?.eliteTier ? planned : null;
  }

  function nativeFixedEditor() {
    return document.querySelector("#evt-pick.open");
  }

  async function requestManualFixedTeam() {
    if (runtime.manualFixedTeam || nativeFixedEditor()) return;
    const save = readSave();
    const plan = fixedManualPlan(save);
    if (!plan) return;
    const request = { plan, opened: false, returnToBattle: Number(save.adv.zone?.id) === plan.speciesId };
    runtime.manualFixedTeam = request;
    const allowed = () => runtime.manualFixedTeam === request;
    renderStatus();
    try {
      await waitFor(() => !runtime.busy || !allowed(), { timeout: 15_000, label: "脚本释放配队操作" });
      if (!allowed()) return;
      const editor = await openFixedTeamLocation(plan, allowed);
      if (!editor || !allowed()) throw new Error("游戏地图当前未显示该地点的专属队伍");
      const panel = document.getElementById(PANEL_ID);
      const toggle = panel?.querySelector(".pca-native-bar");
      if (toggle && !settings.collapsed) await pacedClick(toggle, "折叠助手", undefined, allowed);
      await pacedClick(editor, "打开手动专属队伍", undefined, () => allowed() && !nativeFixedEditor());
      if (allowed()) request.opened = true;
    } catch (error) {
      if (allowed()) {
        runtime.manualFixedTeam = null;
        runtime.teamStatus = `打开手动阵容失败：${error.message}`;
        log(runtime.teamStatus, "error");
        renderStatus();
      }
    }
  }

  async function finishManualFixedTeam() {
    const request = runtime.manualFixedTeam;
    if (!request?.opened || request.finishing || nativeFixedEditor()) return;
    request.finishing = true;
    const save = readSave();
    const { plan } = request;
    try {
      if (request.returnToBattle && Number(save.adv.zone?.id) === plan.speciesId
        && document.querySelector("#screen-map.active")) await openScreen("adventure");
    } finally {
      if (runtime.manualFixedTeam === request) runtime.manualFixedTeam = null;
    }
  }

  function readFixedPopularity() {
    const ids = Array.from(document.querySelectorAll("#map-root .lzb-pop .lzb-pk .sprbox img[data-id]"),
      (image) => Number(image.dataset.id));
    return [...new Set(ids.filter((id) => species(id)))];
  }

  async function automaticFixedTeam(plan, foe, excluded, previousSignature, isActive) {
    const mode = runtime.mode;
    const mayEdit = () => !runtime.manualFixedTeam && !runtime.paused && mode !== "idle"
      && runtime.mode === mode && isActive(readSave());
    const allowed = () => mayEdit() && fixedTeamSignature(readSave(), plan) === previousSignature;
    if (excluded.size >= SPECIAL_MAX_LINEUPS || !fixedTeamCandidates(readSave(), plan.region).length) return { exhausted: true };
    const editor = await openFixedTeamLocation(plan, () => allowed() && !nativeFixedEditor());
    if (!editor || !allowed() || nativeFixedEditor()) return { interrupted: true };
    // 榜单由地图异步绘制。短暂等候，空榜时使用常规对位评分。
    let popular = readFixedPopularity();
    for (let attempt = 0; !popular.length && allowed() && attempt < 8; attempt++) {
      await sleep(250);
      popular = readFixedPopularity();
    }
    if (!allowed() || nativeFixedEditor()) return { interrupted: true };
    const current = readSave();
    // 换队也按真实战斗公式挑最能打的一套（启发式只用来圈定候选池），换完后把模拟伤害写进日志。
    let team = bestSpecialLineup(current, plan, foe, excluded, popular)
      || recommendFixedTeam(current, plan, foe, excluded, popular);
    if (!team) return { exhausted: true };
    // 固定神兽：模拟都赢不了的阵容别换上去 —— 3 场必败只是白烧十分钟，直接算「换遍也打不过」，
    // 让上层写日志跳过、换下一个收集目标。精英赛的模拟公式和神兽地点不同，不拿这条卡精英。
    if (plan.special) {
      const sim = team.win !== undefined ? team : { ...team, ...simulateSpecialLineup(current, plan, foe, team.mons) };
      if (!sim.win) return { exhausted: true, best: sim };
      team = sim;
    }
    return await configureFixedTeam(plan, team, { allowed, mayEdit }) ? { team } : { interrupted: true };
  }

  function showFixedTeam(save, plan, source, team = null) {
    if (team) runtime.teamPlan = team;
    const names = fixedSelectedUids(save, plan).map((uid) => {
      const mon = save.mons.find((item) => String(item.uid) === uid);
      return species(mon?.id)?.n || uid;
    });
    runtime.teamStatus = `${source} · ${names.join("、") || "请手动选择出阵成员"}`;
  }

  function fixedFightState(plan, foe, save, tried = new Set()) {
    const signature = fixedTeamSignature(save, plan);
    if (signature !== "[]") tried.add(signature);
    return {
      id: plan.speciesId, foe, signature, tried, exhausted: false, losses: 0,
      tries: Number(save.legTries?.[foe] || 0), bossBattle: null,
      node: save.adv.node, counted: false,
    };
  }

  function fixedBattleStamp(save, state) {
    const battle = save.adv.battle;
    if (battle?.kind !== "static" || Number(battle.zone) !== state.id) return null;
    const foe = battle.enemies?.find((mon) => Number(mon.id) === state.foe);
    return foe ? String(foe.uid ?? save.stats?.battles ?? "boss") : null;
  }

  function observeFixedFight(save, plan = runtime.targetPlan) {
    if (!plan?.special || !insideNormalSpecial(save, plan.speciesId) || nativeFixedEditor() || runtime.manualFixedTeam) return null;
    const id = plan.speciesId;
    const foe = Number(save.adv.zone.foe ?? id);
    const signature = fixedTeamSignature(save, plan);
    let state = runtime.specialFight;
    if (state?.id !== id || state.foe !== foe || state.signature !== signature) {
      const origin = state?.id === id && state.signature !== signature ? "手动阵容" : "当前出阵阵容";
      state = runtime.specialFight = fixedFightState(plan, foe, save);
      runtime.teamPlan = null;
      showFixedTeam(save, plan, origin);
    }
    const tries = Number(save.legTries?.[foe] || 0);
    const stamp = fixedBattleStamp(save, state);
    const bossIndex = (save.adv.nodes || []).findIndex((node) => node.type === "static" && Number(node.id) === foe);
    if (!fixedTeamFighting(save, signature)) {
      // 手动配置已保存但游戏仍在打上一阵容的这一轮。其结果不计入新阵容。
      Object.assign(state, { tries, bossBattle: null, node: save.adv.node, counted: true });
      return state;
    }
    const passedBoss = bossIndex >= 0 && save.adv.node > bossIndex && state.node <= bossIndex;
    const resolved = state.bossBattle && stamp !== state.bossBattle
      && (stamp || (bossIndex >= 0 && save.adv.node !== bossIndex));
    if (tries > state.tries) {
      runtime.attempts += tries - state.tries;
      state.losses = 0;
      state.counted = true;
    } else if (passedBoss || resolved) {
      noteFixedLoss(state);
    }
    if ((stamp && stamp !== state.bossBattle) || (bossIndex >= 0 && save.adv.node <= bossIndex && state.node > bossIndex)) {
      state.counted = false;
    }
    Object.assign(state, { tries, bossBattle: stamp, node: save.adv.node });
    return state;
  }

  function noteFixedLoss(state) {
    if (!state.counted) {
      state.losses += 1;
      state.counted = true;
      const zone = DATA.specialZones.find((item) => item.id === state.id);
      const name = species(state.foe)?.n || zone?.zone || `#${state.foe}`;
      // 用户要求：战斗失败也要写进日志，别让面板只挂一个「连败 1/3」看不出发生过什么。
      log(`${name}${zone?.zone && zone.zone !== name ? `（${zone.zone}）` : ""}：战斗失败（本阵容连败 ${state.losses}/${SPECIAL_ROTATE_AFTER}）`);
    }
  }

  function observeFixedFightLog() {
    const battleLog = document.querySelector("#battle-log");
    if (!battleLog) return;
    const observer = new MutationObserver(() => {
      const plan = runtime.targetPlan;
      if (!plan?.special || runtime.busy || runtime.mode === "idle" || runtime.paused
        || !document.querySelector("#screen-adventure.active")) return;
      const save = readSave();
      const state = observeFixedFight(save, plan);
      if (!state || !fixedTeamFighting(save, state.signature)) return;
      const bossIndex = (save.adv.nodes || []).findIndex((node) => node.type === "static" && Number(node.id) === state.foe);
      if (bossIndex < 0 || save.adv.node <= bossIndex) return;
      const timeline = document.querySelector("#timeline");
      const final = [...(timeline?.querySelectorAll(".tl-node") || [])].at(-1);
      const fled = /^(?:野生的.+逃走了[！!]|Wild .+ fled!|.+ sauvage s['’]enfuit\s*!)[\s]*$/iu;
      if (String(timeline?.dataset.key).split("|")[1] === `Z${state.id}`
        && final?.classList.contains("current") && fled.test(battleLog.textContent.trim())) noteFixedLoss(state);
    });
    observer.observe(battleLog, { childList: true, subtree: true, characterData: true });
  }

  async function specialCollectionTick(save, plan) {
    if (runtime.manualFixedTeam || nativeFixedEditor()) return;
    const id = plan.speciesId;
    const name = species(id)?.n || String(id);
    // 被判定「打不过」跳过：如果人还在地点里，先出去，再让出目标换下一个。
    if (plan.special && specialSkipBlocked(save, plan)) {
      clearCollectionTarget();
      runtime.collectionQueueSignature = "";
      if (insideNormalSpecial(save, id)) {
        await exclusive("离开打不过的神兽地点", async () => {
          try {
            await switchChapter(readSave().adv.chapter);
          } catch (error) {
            log(`离开${plan.zone}失败：${error.message}`, "error");
          }
        });
      }
      return;
    }
    if (runtime.target !== `special:${id}`) {
      runtime.target = `special:${id}`;
      runtime.targetPlan = plan;
      runtime.waitingPlan = null;
      runtime.userTeamOverride = false;
      runtime.attempts = 0;
      if (runtime.specialFight?.id !== id) runtime.specialFight = null;
    }
    const state = observeFixedFight(save, plan);
    if (save.adv.battle || save.adv.pending || (state && (state.exhausted || state.losses < SPECIAL_ROTATE_AFTER))) return;
    await exclusive(state ? "固定神兽三连败换队" : "进入神兽地点", async () => {
      const fresh = readSave();
      if (runtime.manualFixedTeam || runtime.paused || runtime.mode === "idle" || nativeFixedEditor()
        || fresh.adv.battle || fresh.adv.pending) return;
      if (state) {
        if (observeFixedFight(fresh, plan) !== state || state.losses < SPECIAL_ROTATE_AFTER) return;
        const isActive = (current) => runtime.specialFight === state && insideNormalSpecial(current, id)
          && Number(current.adv.zone.foe ?? id) === state.foe;
        const result = await automaticFixedTeam(plan, state.foe, state.tried, state.signature, isActive);
        if (result.team) {
          const latest = readSave();
          const next = runtime.specialFight = fixedFightState(plan, state.foe, latest, state.tried);
          next.counted = !fixedTeamFighting(latest, next.signature);
          showFixedTeam(latest, plan, result.team.usesPopularity ? "已按最常选用换队" : "已按模拟最优换队", result.team);
          const pct = result.team.damage != null ? `，模拟最多约 ${Math.round(result.team.damage * 100)}% 血` : "";
          log(`连败 ${SPECIAL_ROTATE_AFTER} 次，自动换阵容：${runtime.teamStatus}${pct}`);
        } else if (result.exhausted) {
          state.exhausted = true;
          const totalTries = Number(fresh.legTries?.[state.foe] || 0);
          const bestPct = result.best?.damage != null ? `，模拟最高约 ${Math.round(result.best.damage * 100)}% 血` : "";
          const reason = `自动阵容打不过（没有能赢的阵容${bestPct}，累计失败 ${totalTries} 次）`;
          markSpecialSkipped(fresh, plan, reason);
          log(`${name}（${plan.zone}）：${reason}，先跳过，换下一个收集目标`);
          clearCollectionTarget();
          runtime.collectionQueueSignature = "";
          runtime.teamStatus = `${name}：自动阵容打不过，已跳过`;
          if (insideNormalSpecial(readSave(), id)) {
            try {
              await switchChapter(readSave().adv.chapter);
            } catch (error) {
              log(`离开${plan.zone}失败：${error.message}`, "error");
            }
          }
        }
        if (!runtime.manualFixedTeam && !nativeFixedEditor() && !runtime.paused && runtime.mode !== "idle"
          && document.querySelector("#screen-map.active")) await openScreen("adventure");
        return;
      }

      // 进去之前先算一遍：模拟最强的几套阵容没有一套能赢 → 判定打不过，
      // 不进去白送 3 场，直接跳过换下一个收集目标（6 小时后或 PC 变强再试）。
      if (plan.special) {
        const forecast = specialForecast(fresh, plan, Number(fresh.adv.zone?.foe ?? id));
        if (forecast.mons?.length && !forecast.win) {
          const pct = Math.round(forecast.damage * 100);
          const reason = `自动阵容打不过（模拟最强阵容只打掉约 ${pct}% 血）`;
          markSpecialSkipped(fresh, plan, reason);
          log(`${name}（${plan.zone}）：${reason}，先跳过，换下一个收集目标`);
          clearCollectionTarget();
          runtime.collectionQueueSignature = "";
          runtime.teamStatus = `${name}：自动阵容打不过，已跳过`;
          return;
        }
      }

      // 初次进入沿用游戏中你已经设置的专属队伍，留空时由原生游戏使用冒险队伍。
      const result = await enterSpecialZone(plan);
      if (result.cancelled) return;
      if (result.entered) {
        observeFixedFight(readSave(), plan);
        return;
      }
      runtime.specialEntryBlocks.set(id, { reason: result.reason, until: Date.now() + 60_000 });
      clearCollectionTarget();
      runtime.collectionQueueSignature = "";
      runtime.teamStatus = `${plan.zone} · ${result.reason}`;
      log(runtime.teamStatus);
      if (!runtime.manualFixedTeam && !nativeFixedEditor()) await openScreen("adventure");
    });
  }

  const ROAD_ITEM_NAMES = {
    "adamant-orb": ["金刚宝珠", "Adamant Orb"], "lustrous-orb": ["白玉宝珠", "Lustrous Orb"],
    "griseous-orb": ["白金宝珠", "Griseous Orb"], gracidea: ["葛拉西蒂亚花", "Gracidea"],
    "light-stone": ["光明石", "Light Stone"], "dark-stone": ["黑暗石", "Dark Stone"],
    "burn-drive": ["火焰卡带", "Burn Drive"], "chill-drive": ["冰冻卡带", "Chill Drive"],
    "shock-drive": ["闪电卡带", "Shock Drive"], "douse-drive": ["水流卡带", "Douse Drive"],
    "reveal-glass": ["现形镜", "Reveal Glass"],
  };
  const ROAD_ITEM_SOURCES = DATA.roadItemSources;
  const ELITE_ITEM_SOURCES = DATA.eliteItemSources;

  function roadItemName(key) {
    return ROAD_ITEM_NAMES[key]?.[language() === "en" ? 1 : 0] || key;
  }

  function conditionLeaves(condition) {
    if (!condition) return [];
    return condition.kind === "all" ? (condition.list || []).flatMap(conditionLeaves) : [condition];
  }

  function specialItemHeld(save, key) {
    return Number(save.items?.[key] || 0) + Number(save.link?.stash?.items?.[key] || 0) > 0;
  }

  function orbFarmNeeds(save) {
    const needed = new Set();
    for (const zone of DATA.specialZones) {
      if (!regionInCollectionScope(save, zone.region) || isSpecialComplete(save, zone.id)) continue;
      for (const condition of conditionLeaves(zone.condition)) {
        const key = condition.item;
        if (condition.kind === "item" && ROAD_ITEM_NAMES[key] && !specialItemHeld(save, key)
          && !save.adv.gifts?.[key]) needed.add(key);
      }
    }
    // 261224.3：用户指定的道具也算「要刷的前置」—— 走同一条 orbFarm 流程（最短章节、拿到即停）。
    const chosen = itemFarmKey(save);
    if (chosen) needed.add(chosen);
    return [...needed].map((key) => ({ key }));
  }

  // 指定道具刷取：只认 ROAD_ITEM_NAMES 里的道路掉落（精英战道具 orbFarm 刷不了，只在面板里标出）。
  function itemFarmKey(save) {
    const key = String(settings.itemFarmKey || "");
    if (!key || !ROAD_ITEM_NAMES[key] || !ROAD_ITEM_SOURCES.some((source) => source.key === key)) return "";
    if (specialItemHeld(save, key) || save?.adv?.gifts?.[key]) return "";
    return key;
  }

  function inOrbChapter(save, index) {
    const adv = save.adv;
    return adv.chapter === index && !adv.zone && !adv.event && !adv.league && !adv.tower;
  }

  function orbItemNodes(save, plan) {
    if (!inOrbChapter(save, plan.chapter)) return [];
    // 游戏在道具节点结算时才读取 loot；有 find 的糖果或固定奖励不会走该判定。
    const progress = Number(save.adv.node) || 0;
    return (save.adv.nodes || []).flatMap((node, index) => (
      index >= progress && (node.ch == null || node.ch === plan.chapter)
      && (plan.trainerGoal ? node.type === "trainer" : node.type === "item" && !node.find
        && plan.orbs.some(({ key }) => node.loot?.[key])) ? [index] : []
    ));
  }

  function orbFarmPlan(save) {
    const missing = new Set(orbFarmNeeds(save).map(({ key }) => key));
    if (!missing.size) return null;
    const grouped = new Map();
    for (const source of ROAD_ITEM_SOURCES) {
      if (!missing.has(source.key) || source.chapter > save.adv.unlocked) continue;
      const current = chapter(source.chapter);
      if (!current || !regionInCollectionScope(save, current.region)
        || (source.badge && !save.adv.badges?.includes(source.badge))
        || !source.owns.every((id) => ownsSpecialPrerequisite(save, id))) continue;
      const plan = grouped.get(source.chapter) || { orbFarm: true, chapter: source.chapter,
        chapterName: current.name, region: current.region, orbs: [], routeCost: 0 };
      if (plan.orbs.some(({ key }) => key === source.key)) continue;
      plan.orbs.push({ key: source.key });
      plan.routeCost = Math.max(plan.routeCost, source.step);
      grouped.set(source.chapter, plan);
    }
    const plans = [...grouped.values()];
    // 利用本轮节点，然后选覆盖道具多、所需路段短的章节。
    plans.sort((a, b) => Number(orbItemNodes(save, b).length > 0) - Number(orbItemNodes(save, a).length > 0)
      || b.orbs.length - a.orbs.length || a.routeCost - b.routeCost);
    return plans[0] || null;
  }

  function orbFarmLabel(plan) {
    if (plan.trainerGoal) return language() === "en" ? "Trainer victories" : "刷地区训练家胜场";
    const onlyOrbs = plan.orbs.every(({ key }) => key.endsWith("-orb"));
    const action = language() === "en" ? (onlyOrbs ? "Farming orbs" : "Farming prerequisite items")
      : (onlyOrbs ? "刷取宝珠" : "刷取神兽前置道具");
    return `${action} · ${plan.orbs.map(({ key }) => roadItemName(key)).join("、")}`;
  }

  function canContinueOrbFarm(save, plan) {
    return !runtime.paused && ["roaming", "combined"].includes(runtime.mode)
      && !save.adv.battle && !save.adv.pending
      && regionInCollectionScope(save, plan.region)
      && (plan.trainerGoal ? Number(save.stats?.byReg?.[plan.region]?.trainers || 0) < plan.trainerGoal
        : orbFarmPlan(save)?.orbs.some(({ key }) => plan.orbs.some((orb) => orb.key === key)));
  }

  async function orbFarmTick(save, plan) {
    if (!canContinueOrbFarm(save, plan)) return;
    const key = plan.trainerGoal ? `trainers:${plan.chapter}` : `orb:${plan.chapter}`;
    const changingRoute = runtime.target !== key;
    runtime.targetPlan = plan;
    runtime.waitingPlan = null;
    if (changingRoute) {
      runtime.target = key;
      runtime.teamPlan = null;
      runtime.userTeamOverride = false;
      runtime.attempts = 0;
      log(`${orbFarmLabel(plan)} · ${plan.chapterName}`);
    }

    if (!inOrbChapter(save, plan.chapter)) {
      await exclusive("前往神兽前置路线", () => switchChapter(plan.chapter));
      return;
    }
    if (!runtime.teamPlan && !settings.lockTeam5) {
      await exclusive("配置神兽前置路线队伍", async () => {
        const current = readSave();
        if (!canContinueOrbFarm(current, plan) || !inOrbChapter(current, plan.chapter)) return;
        const pool = settings.candidatePool.enabled ? preferredTeamCandidates(current) : null;
        const team = recommendTeam(current, targetEnemiesForChapter(plan.chapter), {
          candidateOverride: pool,
          targetLevel: chapter(plan.chapter)?.ace,
          levelWeight: COLLECTION_LEVEL_WEIGHT,
          preferredLevel: ROAMING_PREFERRED_LEVEL,
        });
        if (!team.mons.length) {
          diagnostic("神兽前置路线", new Error("当前没有符合候选条件的出战队员"), {
            suggestion: "请检查该地区候选池和最低有效 BST，或锁定第五队并手动安排出战后重启。",
          });
          return;
        }
        await applyRecommendedTeam(team, plan.chapterName);
        if (canContinueOrbFarm(readSave(), plan)) await openScreen("adventure");
      });
      return;
    }

    if (orbItemNodes(save, plan).length) return;
    await exclusive("重开神兽前置路线", async () => {
      const latest = readSave();
      if (!canContinueOrbFarm(latest, plan) || !inOrbChapter(latest, plan.chapter) || orbItemNodes(latest, plan).length) return;
      const mayRestart = (fresh) => canContinueOrbFarm(fresh, plan) && inOrbChapter(fresh, plan.chapter) && !orbItemNodes(fresh, plan).length;
      const restarted = await switchChapter(plan.chapter, { restart: true, settle: false, allowRestart: mayRestart });
      if (restarted !== null) {
        runtime.attempts += 1;
        return;
      }
      const waiting = readSave();
      if (!mayRestart(waiting)) return;
      // 进度为0时游戏不会出现「重新开始」。用最近的普通章节中转，触发原生生成。
      const transit = normalTransitChapter(waiting, plan);
      if (!transit) throw new Error("没有可用的普通中转章节");
      await switchChapter(transit.index, { settle: false });
      const fresh = readSave();
      if (!canContinueOrbFarm(fresh, plan)) return;
      await switchChapter(plan.chapter, { settle: false });
      runtime.attempts += 1;
    });
  }

  function roadDexConditionIds(condition, special) {
    const { kind } = condition;
    if (!["dex", "type", "types", "count"].includes(kind)) return [];
    const range = kind === "types" ? condition.dex : special.dex;
    if (!range) return [];
    return Object.keys(DATA.species).map(Number).filter((id) => {
      const meta = species(id);
      if (id < range[0] || id > range[1] || meta?.m) return false;
      if (kind === "count") return !meta.g;
      if (kind === "type") return !meta.g && meta.t?.includes(condition.type);
      if (kind === "types") return id !== special.id && !(meta.g && id >= special.dex[0])
        && meta.t?.some((type) => condition.types.includes(type));
      return true;
    });
  }

  function roadPrerequisiteZones(save) {
    return specialChoiceIds().flatMap((id) => {
      const zone = DATA.specialZones.find((item) => item.id === id);
      return zone && !isSpecialComplete(save, id) && regionInCollectionScope(save, zone.region)
        && DATA.chapters.some((item) => item.region === zone.region && item.index <= save.adv.unlocked)
        && (!zone.badge || save.adv.badges?.includes(zone.badge)) ? [zone] : [];
    });
  }

  function roadDexPrerequisitePlan(save, zones) {
    if (save.adv.capture?.on === false) return null;
    const wanted = new Map();
    for (const zone of zones) {
      for (const condition of conditionLeaves(zone.condition)) {
        if (!["owns", "dex", "type", "types", "count"].includes(condition.kind)
          || specialConditionStatus(save, condition, zone).met) continue;
        const ids = condition.kind === "owns" ? condition.ids.filter((id) => !ownsSpecialPrerequisite(save, id))
          : roadDexConditionIds(condition, zone);
        for (const id of ids) if (!wanted.has(id) && !isCaught(save, id)) wanted.set(id, zone.id);
      }
    }
    if (!wanted.size) return null;
    const current = runtime.targetPlan;
    if (current?.prerequisiteFor && wanted.has(current.speciesId)) {
      const stillAvailable = plansForSpecies(save, current.speciesId).find((item) => item.chapter === current.chapter && item.zone === current.zone);
      if (stillAvailable) return { ...stillAvailable, prerequisiteFor: wanted.get(current.speciesId) };
    }
    const next = refreshCollectionQueue(save).find((plan) => !plan.special && wanted.has(plan.speciesId));
    return next ? { ...next, prerequisiteFor: wanted.get(next.speciesId) } : null;
  }

  function trainerPrerequisitePlan(save, zones) {
    for (const zone of zones) {
      const condition = conditionLeaves(zone.condition).find((item) => item.kind === "tally" && item.field === "trainers"
        && !specialConditionStatus(save, item, zone).met);
      if (!condition) continue;
      const left = condition.need - Number(save.stats?.byReg?.[zone.region]?.trainers || 0);
      const routes = DATA.chapters.filter((item) => item.region === zone.region && !item.league && item.index <= save.adv.unlocked)
        .map((item) => {
          let cost = 0, trainers = 0;
          for (const step of item.steps || []) {
            if (step.kind === "gym" || trainers >= left) break;
            if (step.kind === "route") {
              trainers += step.trainers || 0;
              cost += (step.trainers || 0) * 3 + (step.wild || 0);
            } else if (step.kind === "trainer") { trainers += 1; cost += 3; }
            else cost += 0.25;
          }
          return { orbFarm: true, chapter: item.index, chapterName: item.name, region: zone.region,
            trainerGoal: condition.need, score: trainers / Math.max(1, cost), targetId: zone.id };
        }).filter((item) => item.score > 0);
      routes.sort((a, b) => Number(orbItemNodes(save, b).length > 0) - Number(orbItemNodes(save, a).length > 0)
        || b.score - a.score || a.chapter - b.chapter);
      if (routes[0]) return routes[0];
    }
    return null;
  }

  function legendaryStoryPrerequisitePlan(save) {
    if (!settings.autoPushForCollection) return null;
    for (const id of specialChoiceIds()) {
      const zone = DATA.specialZones.find((item) => item.id === id);
      if (!zone || isSpecialComplete(save, id) || !regionInCollectionScope(save, zone.region)) continue;
      if (!specialNeedsStoryUnlock(save, zone)) continue;
      if (!settings.lockTeam5 && settings.candidatePool.enabled && currentRegion(save) === zone.region
        && !preferredTeamCandidates(save).length) continue;
      const frontier = DATA.chapters.findLast((chapter) => chapter.region === zone.region && chapter.index <= save.adv.unlocked);
      if (!frontier) continue;
      return { unlockForCollection: true, legendaryStory: true, region: zone.region, chapter: frontier.index,
        chapterName: frontier.name, targetId: id, unlockedAtStart: save.adv.unlocked };
    }
    return null;
  }

  // 碑文答案和队伍限制来自游戏原生的 LegendZones 表。
  const INSCRIPTION_RULES = {
    regirock: { type: "fighting" },
    regice: { wait: true },
    registeel: { type: "flying" },
    regigigas: { team: [377, 378, 379] },
    keldeo: { team: [638, 639, 640] },
    landorus: { team: [641, 642] },
  };
  const ELITE_UNLOCK_BADGE = "Forêt";

  function legendaryName(id) {
    return species(id)?.n || String(id);
  }

  function inscriptionCandidates(save, rule) {
    const ready = availableTeamCandidates(save);
    const current = ready.filter((mon) => save.team?.includes(mon.uid));
    const pick = (list) => rule.team ? rule.team.map((id) => list.find((mon) => mon.id === id)).filter(Boolean)
      : list.filter((mon) => species(mon.id)?.t.includes(rule.type)).slice(0, 1);
    const needed = rule.team?.length || 1;
    const selected = pick(current);
    if (selected.length === needed) return { answer: selected[0] };
    if (settings.lockTeam5 || runtime.userTeamOverride) return { reason: language() === "en"
      ? "Add the required Pokémon to the active team" : "将碑文要求的宝可梦加入当前出战队伍" };
    const choices = settings.candidatePool.enabled ? preferredTeamCandidates(save) : ready;
    const required = pick(choices);
    if (required.length < needed) return { reason: language() === "en"
      ? "Required Pokémon unavailable in the eligible candidate pool" : "当前可出战候选池缺少碑文要求的成员" };
    const lineup = [...required];
    for (const mon of [...current, ...choices]) {
      if (lineup.length === 6) break;
      if (choices.includes(mon) && !lineup.some((member) => teamIdentity(member) === teamIdentity(mon))) lineup.push(mon);
    }
    return { answer: required[0], lineup };
  }

  function inscriptionStatus(save, key) {
    const rule = INSCRIPTION_RULES[key];
    if (!rule) return t("specialConditionLocked");
    const en = language() === "en";
    if (rule.wait) return en ? "Inscription: wait at the wall" : "碑文：原地等待两分钟";
    const missing = (rule.team || []).filter((id) => !ownsSpecialPrerequisite(save, id));
    const task = rule.team ? (en ? "Inscription team: " : "碑文出战队伍：") + rule.team.map(legendaryName).join("、")
      : rule.type === "fighting" ? (en ? "Inscription: show a Fighting Pokémon" : "碑文：展示格斗属性宝可梦")
        : (en ? "Inscription: show a Flying Pokémon" : "碑文：展示飞行属性宝可梦");
    if (missing.length) return task + (en ? " (missing " : "（缺少") + missing.map(legendaryName).join("、") + (en ? ")" : "）");
    const option = currentRegion(save) === DATA.specialZones.find((zone) => zone.condition?.key === key)?.region
      ? inscriptionCandidates(save, rule) : {};
    return option.reason ? task + "；" + option.reason : task;
  }

  function elitePrerequisiteStatus(save, rule) {
    const mon = legendaryName(rule.zone);
    const en = language() === "en";
    const remaining = [en ? `Defeat ${mon} at Elite ${rule.tier}` : `击败${mon}精英第 ${rule.tier} 阶`];
    if (!ownsSpecialPrerequisite(save, rule.zone)) remaining.push(en ? `Own ${mon}` : `需要拥有${mon}`);
    if (!save.adv.badges?.includes(ELITE_UNLOCK_BADGE)) remaining.push(en
      ? "Unlock the Underground with the Forest Badge" : "取得森林徽章以开放地下通道");
    const base = DATA.specialZones.find((zone) => zone.id === rule.zone);
    if (base) remaining.push(specialTimingStatus(save, base));
    return remaining.filter(Boolean).join("；");
  }

  function independentConditionPlan(save, zones) {
    const en = language() === "en";
    for (const zone of zones) {
      for (const condition of conditionLeaves(zone.condition)) {
        const rule = INSCRIPTION_RULES[condition.key];
        const eliteReward = condition.kind === "item" && !specialItemHeld(save, condition.item)
          ? ELITE_ITEM_SOURCES.find((source) => source.key === condition.item) : null;
        const eliteRule = condition.kind === "elite" ? condition : eliteReward;
        const sealed = condition.kind === "door" && rule && !save.zoneDoors?.[condition.key]
          && (rule.team || []).every((id) => ownsSpecialPrerequisite(save, id));
        const elite = eliteRule && save.adv.badges?.includes(ELITE_UNLOCK_BADGE)
          && ownsSpecialPrerequisite(save, eliteRule.zone)
          && Number(save.elite?.[eliteRule.zone]?.t || 0) < eliteRule.tier;
        if (!sealed && !elite) continue;
        // Several forms also need their base species. It has its own place in the capture queue.
        if (elite && conditionLeaves(zone.condition).some((leaf) => leaf.kind === "owns"
          && !leaf.ids.every((id) => ownsSpecialPrerequisite(save, id)))) continue;
        const base = elite ? DATA.specialZones.find((item) => item.id === eliteRule.zone) : zone;
        if (!base || specialTimingStatus(save, base) || !regionInCollectionScope(save, base.region)) continue;
        const key = elite ? `elite:${base.id}:${Number(save.elite?.[base.id]?.t || 0) + 1}` : `door:${condition.key}`;
        const chapter = DATA.chapters.find((item) => item.region === base.region && !item.league
          && item.index === base.anchor && item.index <= save.adv.unlocked)
          || DATA.chapters.findLast((item) => item.region === base.region && !item.league && item.index <= save.adv.unlocked);
        if (!chapter || runtime.independentBlocks.get(key)?.until > Date.now()) continue;
        if (sealed && !rule.wait && currentRegion(save) === base.region && inscriptionCandidates(save, rule).reason) continue;
        const tier = elite ? Number(save.elite?.[base.id]?.t || 0) + 1 : null;
        return { independent: key, condition: eliteReward ? { ...condition, ...eliteReward } : condition,
          rule, region: base.region, speciesId: base.id, forId: zone.id,
          zone: base.zone, chapter: chapter.index, level: 100, eliteTier: tier,
          label: elite ? `${en ? "Elite" : "精英"} ${tier} · ${legendaryName(base.id)}`
            : `${en ? "Inscription" : "解碑文"} · ${legendaryName(base.id)}` };
      }
    }
    return null;
  }

  function independentRunning() {
    return !runtime.paused && !runtime.error && ["roaming", "combined"].includes(runtime.mode);
  }

  function independentInside(save, plan) {
    return Number(save.adv.zone?.id) === plan.speciesId && (plan.eliteTier
      ? Number(save.adv.zone.elite) === plan.eliteTier : save.adv.zone.riddle === plan.condition.key);
  }

  function independentComplete(save, plan) {
    return plan.eliteTier ? Number(save.elite?.[plan.speciesId]?.t || 0) >= plan.eliteTier
      : Boolean(save.zoneDoors?.[plan.condition.key]);
  }

  function independentDefer(plan, reason) {
    runtime.independentBlocks.set(plan.independent, { until: Date.now() + 180_000, reason });
    log(`${plan.label} · ${reason}`);
    runtime.independentRun = null;
    if (runtime.targetPlan?.independent === plan.independent) clearCollectionTarget();
  }

  async function enterIndependentZone(plan, prepare, activate) {
    await openChapterMap();
    const regionTab = document.querySelector(`#map-root .rg.open[data-rg="${plan.region}"]`);
    if (!regionTab || !independentRunning() || runtime.manualFixedTeam || nativeFixedEditor()) return false;
    await pacedClick(regionTab, plan.label);
    const row = document.querySelector(`#map-root .mp-row[data-ch="Z${plan.speciesId}"]`);
    if (!row || (!plan.eliteTier && !row.classList.contains("lz-seal"))) return false;
    await pacedClick(row, plan.label);
    const zoneTab = document.querySelector('#map-root [data-lz-view="zone"]:not(.on)');
    if (zoneTab) await pacedClick(zoneTab, plan.label);
    const selector = `#map-root .mp-go[data-zone="${plan.speciesId}"]`
      + (plan.eliteTier ? `[data-tier="${plan.eliteTier}"]` : ":not([data-tier])");
    const ready = () => {
      const button = document.querySelector(selector);
      return button && !button.disabled ? button : null;
    };
    if (!ready() || !independentRunning()) return false;
    if (prepare) await prepare();
    const fresh = readSave();
    const button = ready();
    if (!button || !independentRunning() || runtime.manualFixedTeam || nativeFixedEditor() || fresh.adv.battle || fresh.adv.pending || independentComplete(fresh, plan)) return false;
    activate();
    await pacedClick(button, plan.label);
    try {
      await waitFor(() => independentInside(readSave(), plan) || independentComplete(readSave(), plan),
        { timeout: 6000, label: plan.label });
      return true;
    } catch (error) {
      if (error.message !== `等待${plan.label}超时`) throw error;
      return false;
    }
  }

  async function executeIndependentCondition(save, plan) {
    runtime.target = plan.independent;
    runtime.targetPlan = plan;
    runtime.attempts = 0;
    if (currentRegion(save) !== plan.region) {
      await exclusive("前往独立条件地区", () => switchChapter(plan.chapter));
      return;
    }
    const answer = plan.eliteTier || plan.rule.wait ? null : inscriptionCandidates(save, plan.rule);
    if (answer?.reason) {
      independentDefer(plan, answer.reason);
      return;
    }
    await exclusive(plan.label, async () => {
      if (answer?.lineup) {
        await applyRecommendedTeam({ mons: answer.lineup, details: answer.lineup.map((mon) => ({ name: legendaryName(mon.id) })) }, plan.label);
        const current = inscriptionCandidates(readSave(), plan.rule);
        if (!independentRunning()) return;
        if (!current.answer || current.lineup) {
          independentDefer(plan, "原生队伍里缺少碑文所需的成员");
          return;
        }
      }
      const activate = () => {
        runtime.independentRun = { plan, handled: false };
      };
      const entered = await enterIndependentZone(plan, null, activate);
      if (!entered) {
        if (runtime.manualFixedTeam || nativeFixedEditor()) return;
        independentDefer(plan, plan.eliteTier ? "游戏精英入口暂未开放，请查看地下通道解锁状态和时间条件" : "游戏碑文入口暂未开放");
        if (independentRunning() && !readSave().adv.battle && !readSave().adv.pending) await openScreen("adventure");
        return;
      }
      if (plan.eliteTier) adoptEliteSelection(readSave(), runtime.independentRun);
    });
  }

  function resumeIndependentCondition(save) {
    const active = save.adv.zone;
    if (!active?.riddle && !active?.elite) return null;
    const zones = roadPrerequisiteZones(save).filter((zone) => conditionLeaves(zone.condition).some((rule) =>
      (rule.kind === "door" && rule.key === active.riddle && zone.id === Number(active.id))
      || (rule.kind === "elite" && rule.zone === Number(active.id) && rule.tier >= Number(active.elite))));
    const plan = independentConditionPlan(save, zones);
    if (!plan || !independentInside(save, plan)) return null;
    if (plan.rule && !plan.rule.wait) {
      const answer = inscriptionCandidates(save, plan.rule);
      if (!answer.answer || answer.lineup) return null;
    }
    runtime.target = plan.independent;
    runtime.targetPlan = plan;
    runtime.independentRun = { plan, handled: false };
    if (plan.eliteTier) adoptEliteSelection(save, runtime.independentRun);
    return runtime.independentRun;
  }

  function adoptEliteSelection(save, run, tried = new Set()) {
    const signature = fixedTeamSignature(save, run.plan);
    if (signature !== "[]") tried.add(signature);
    Object.assign(run, { signature, tried, exhausted: false, tries: Number(save.adv.zone?.tries || 1), notedLosses: 0 });
    runtime.attempts = 0;
    runtime.teamPlan = null;
    showFixedTeam(save, run.plan, "当前精英出阵阵容");
  }

  async function continueIndependentCondition(save) {
    if (!independentRunning()) return false;
    if (runtime.manualFixedTeam || nativeFixedEditor()) return true;
    const run = runtime.independentRun || resumeIndependentCondition(save);
    if (!run) return false;
    const { plan } = run;
    if (independentComplete(save, plan)) {
      log(`${plan.label} · 已满足`);
      runtime.independentRun = null;
      clearCollectionTarget();
      return false;
    }
    if (!independentInside(save, plan)) {
      independentDefer(plan, "已离开原生地点，稍后重新检查条件");
      return false;
    }
    if (save.adv.battle && !plan.eliteTier) return true;
    if (!plan.eliteTier) {
      const pending = save.adv.pending;
      if (pending?.type !== "riddle" || pending.waitAt) return true;
      const control = document.querySelector(`#arena .rd-acts [data-rd="${run.handled ? "pass" : plan.rule.wait ? "wait" : "show"}"]`);
      if (!control || control.disabled) return true;
      await exclusive(plan.label, async () => {
        if (!independentRunning()) return;
        if (run.handled) {
          await pacedClick(control, "退出本次碑文尝试");
          return;
        }
        const current = readSave();
        const nativeTeam = availableTeamCandidates(current).filter((mon) => current.team?.includes(mon.uid));
        const answer = nativeTeam.find((mon) => plan.rule.team ? plan.rule.team.includes(mon.id) : species(mon.id)?.t.includes(plan.rule.type));
        if (!plan.rule.wait && (!answer || plan.rule.team?.some((id) => !nativeTeam.some((mon) => mon.id === id)))) return;
        await pacedClick(control, plan.label);
        if (plan.rule.wait) return;
        const card = await waitFor(() => document.querySelector(`.rd-dlg .rd-mon[data-uid="${CSS.escape(String(answer.uid))}"]`),
          { label: "碑文队员选择" });
        if (!independentRunning()) return;
        await pacedClick(card, legendaryName(answer.id));
        run.handled = true;
      });
      return true;
    }
    if (run.signature !== fixedTeamSignature(save, plan)) adoptEliteSelection(save, run);
    const tries = Number(save.adv.zone.tries || 1);
    if (!fixedTeamFighting(save, run.signature)) run.tries = tries;
    const losses = Math.max(0, tries - run.tries);
    runtime.attempts = losses;
    if (losses > Number(run.notedLosses || 0)) {
      run.notedLosses = losses;
      log(`精英 ${plan.label}：战斗失败（本阵容连败 ${losses}/${SPECIAL_ROTATE_AFTER}）`);
    }
    if (save.adv.battle || save.adv.pending || run.exhausted || losses < SPECIAL_ROTATE_AFTER) return true;
    await exclusive("精英三连败换队", async () => {
      const isActive = (current) => runtime.independentRun === run && independentInside(current, plan) && !independentComplete(current, plan);
      const fresh = readSave();
      if (fresh.adv.battle || fresh.adv.pending || !isActive(fresh)) return;
      const result = await automaticFixedTeam(plan, Number(fresh.adv.zone.foe ?? plan.speciesId), run.tried, run.signature, isActive);
      if (result.team) {
        const latest = readSave();
        adoptEliteSelection(latest, run, run.tried);
        showFixedTeam(latest, plan, result.team.usesPopularity ? "精英已按最常选用换队" : "精英已按对位换队", result.team);
      } else if (result.exhausted) {
        run.exhausted = true;
        showFixedTeam(readSave(), plan, "无新的合格精英阵容，可手动换队");
      }
      if (!runtime.manualFixedTeam && !nativeFixedEditor() && independentRunning()
        && document.querySelector("#screen-map.active")) await openScreen("adventure");
    });
    return true;
  }

  async function legendaryCollectionTick(save, collectMissing) {
    const old = runtime.targetPlan;
    if (old?.special && isSpecialComplete(save, old.speciesId)) {
      notifyUser("神兽捕获成功", `${species(old.speciesId)?.n || old.speciesId}已登记图鉴`);
      clearCollectionTarget();
    }

    // 让已进入的普通捕获挑战自然跑完，除非前面的徘徊调度接管。
    const activeId = Number(save.adv.zone?.id);
    if (insideNormalSpecial(save, activeId)) {
      const activePlan = specialPlansForSpecies(save, activeId)[0];
      if (activePlan) {
        await specialCollectionTick(save, activePlan);
        return true;
      }
      if (old?.special && old.speciesId === activeId) return true;
    }

    // 协同模式尊重手填普通目标，例如 479-A；徘徊目标仍按原有实时优先级处理。
    for (const id of settings.manualTargets) {
      if (isCaught(save, id) || ROAMING_LEGENDARIES.includes(id)) continue;
      const plan = specialPlansForSpecies(save, id)[0];
      if (plan && !specialSkipBlocked(save, plan)) {
        await specialCollectionTick(save, plan);
        return true;
      }
      if (collectMissing && plansForSpecies(save, id).length) {
        if (runtime.targetPlan?.orbFarm || runtime.targetPlan?.prerequisiteFor) clearCollectionTarget();
        return false;
      }
    }

    // 宝珠任务和由它解锁的捕获优先于普通自动神兽目标。
    const unlockedOrbTarget = [483, 484, 487, 48701].map((id) => specialPlansForSpecies(save, id)[0])
      .find((plan) => plan && !specialSkipBlocked(save, plan));
    if (unlockedOrbTarget) {
      await specialCollectionTick(save, unlockedOrbTarget);
      return true;
    }
    const farm = orbFarmPlan(save);
    if (farm) {
      await orbFarmTick(save, farm);
      return true;
    }
    const plan = specialChoiceIds().map((id) => specialPlansForSpecies(save, id)[0])
      .find((candidate) => candidate && !specialSkipBlocked(save, candidate));
    if (plan) {
      await specialCollectionTick(save, plan);
      return true;
    }
    const zones = roadPrerequisiteZones(save);
    const independent = independentConditionPlan(save, zones);
    if (independent) {
      await executeIndependentCondition(save, independent);
      return true;
    }
    const dex = roadDexPrerequisitePlan(save, zones);
    if (dex) {
      await collectTick(save, { trackRoamers: false, collectMissing: true, prerequisitePlan: dex });
      return true;
    }
    const trainers = trainerPrerequisitePlan(save, zones);
    if (trainers) {
      await orbFarmTick(save, trainers);
      return true;
    }
    if (!collectMissing) {
      const story = legendaryStoryPrerequisitePlan(save);
      if (story) {
        await collectionUnlockTick(save, story);
        return true;
      }
    }
    if (runtime.targetPlan?.special || runtime.targetPlan?.orbFarm || runtime.targetPlan?.prerequisiteFor) clearCollectionTarget();
    return false;
  }

  function legendaryManualStatus(save, id) {
    if (id === 489) return language() === "en" ? "Day Care: hatch a Phione egg" : "寄放屋：玛纳霏或霏欧纳配合百变怪产蛋后孵化";
    if (id === 490) return language() === "en" ? "After the Sinnoh League: sea-route egg drop, then hatch" : "神奥冠军后：220／223／226号水路掉蛋后孵化";
    if (id === 493) return language() === "en" ? "World Boss: Hall of Origin, when the game opens it" : "世界首领：初始之间，开放后从游戏活动页挑战";
    if (species(id)?.u === 493) return language() === "en" ? "Arceus with the matching Underground plate" : "阿尔宙斯使用对应的地下通道石板变换形态";
    return t("waitingCondition");
  }

  function fixedLegendaryListHtml(save) {
    if (!save) return "";
    const visible = DATA.specialZones.filter((item) => regionInCollectionScope(save, item.region));
    const ids = visible.map(({ id }) => id);
    if (regionInCollectionScope(save, "sinnoh")) {
      ids.push(489, 490, 493, ...Object.keys(DATA.species).map(Number).filter((id) => species(id)?.u === 493));
    }
    return ids.map((id) => {
      const status = specialTargetStatus(save, id);
      const reason = isSpecialComplete(save, id) ? t("caught")
        : status ? `${status.special.zone} · ${status.open ? t("available") : status.reason}`
          : legendaryManualStatus(save, id);
      const label = `#${speciesDisplayNumber(id)} ${species(id)?.n || id}`;
      return `<div class="pca-target"><b>${escapeHtml(label)}</b><small>${escapeHtml(reason)}</small></div>`;
    }).join("");
  }

  function collectionPlansForSpecies(save, speciesId, timestamp = Number(save.lastTick) || Date.now()) {
    const specials = specialPlansForSpecies(save, speciesId).filter((plan) => !specialSkipBlocked(save, plan));
    return [...plansForSpecies(save, speciesId, timestamp), ...specials]
      .sort((a, b) => compareCollectionPlans(save, a, b));
  }

  function potentialWildTarget(save, speciesId, options) {
    const includeStoryLocked = Boolean(options?.includeStoryLocked);
    for (const item of chaptersInCollectionScope(save, { includeStoryLocked })) {
      for (const route of item.routes) {
        if (routeCanContainSpecies(route, speciesId)) return true;
      }
      if ((item.staticEncounters || []).some((encounter) => Number(encounter.id) === Number(speciesId))) return true;
    }
    return false;
  }

  function storyLockedChapterForSpecies(save, speciesId) {
    return chaptersInCollectionScope(save, { includeStoryLocked: true })
      .filter((item) => item.index > save.adv.unlocked)
      .find((item) => item.routes.some((route) => routeCanContainSpecies(route, speciesId))
        || (item.staticEncounters || []).some((encounter) => Number(encounter.id) === Number(speciesId))) || null;
  }

  function specialNeedsStoryUnlock(save, special) {
    if (special.badge && !save.adv.badges?.includes(special.badge)) return true;
    if (conditionLeaves(special.condition).some((condition) => condition.kind === "league" && !specialConditionStatus(save, condition, special).met)) return true;
    return DATA.chapters.some((item) => (
      item.region === special.region && item.index > save.adv.unlocked
      && item.routes.some((route) => route.areas.some((area) => special.areas.includes(area)))
    ));
  }

  function collectionStoryUnlockPlan(save) {
    if (!settings.autoPushForCollection) return null;
    const scope = new Set(collectionScopeRegions(save));
    const manual = settings.manualTargets.filter((id) => !isCaught(save, id));
    const automatic = Object.keys(DATA.species).map(Number).filter((id) => !isCaught(save, id));
    const targetIds = [...manual, ...automatic.filter((id) => !manual.includes(id))];

    for (const region of scope) {
      const all = DATA.chapters.filter((item) => item.region === region);
      const unlocked = all.filter((item) => item.index <= save.adv.unlocked);
      const frontier = unlocked.at(-1);
      const final = all.at(-1);
      if (!frontier || !final) continue;
      const finalBadge = final.boss?.badge;
      if (frontier.index === final.index && finalBadge && save.adv.badges?.includes(finalBadge)) continue;

      const locked = all.filter((item) => item.index > save.adv.unlocked);
      const targetId = targetIds.find((id) => locked.some((item) => (
        item.routes.some((route) => routeCanContainSpecies(route, id))
        || (item.staticEncounters || []).some((encounter) => Number(encounter.id) === Number(id))
      )));
      const lockedSpecial = (DATA.specialZones || []).find((item) => (
        item.region === region && !isCaught(save, item.id)
        && !specialTargetStatus(save, item.id)?.open && specialNeedsStoryUnlock(save, item)
      ));
      if (!targetId && !lockedSpecial) continue;
      return {
        unlockForCollection: true,
        region,
        chapter: frontier.index,
        chapterName: frontier.name,
        targetId: targetId || lockedSpecial?.id || null,
        unlockedAtStart: save.adv.unlocked,
      };
    }
    return null;
  }

  function weatherFlexibility(save, plan) {
    const item = chapter(plan.chapter);
    const route = item?.routes.find((candidate) => candidate.name === plan.zone && candidate.sourceName === plan.sourceZone)
      || item?.routes.find((candidate) => candidate.name === plan.zone || candidate.sourceName === plan.sourceZone);
    const habitat = route && habitatForRoute(route);
    if (!habitat) return Number.POSITIVE_INFINITY;
    return Object.keys(DATA.weather.types).filter((weather) => Number(habitat[weather]?.[plan.speciesId] || 0) > 0).length || Number.POSITIVE_INFINITY;
  }

  function collectionRegionRank(save, plan) {
    const region = chapter(plan.chapter)?.region;
    const rank = collectionScopeRegions(save).indexOf(region);
    return rank >= 0 ? rank : REGION_ORDER.length;
  }

  function collectionTeamLevelForRegion(save, region) {
    const levels = (save?.mons || [])
      .filter((mon) => mon?.uid && Number(mon.level) > 0 && pokemonHomeRegion(mon) === region)
      .map((mon) => Number(mon.level))
      .sort((a, b) => b - a)
      .slice(0, 6);
    return levels.length ? levels.reduce((sum, level) => sum + level, 0) / levels.length : 0;
  }

  function collectionLevelFactor(save, plan) {
    const region = chapter(plan.chapter)?.region;
    const teamLevel = collectionTeamLevelForRegion(save, region);
    const mapLevel = Math.max(1, Number(plan.level || chapter(plan.chapter)?.ace || 1));
    if (teamLevel >= mapLevel) return 1;
    return Math.max(0.15, teamLevel / mapLevel);
  }

  function collectionPlanEfficiency(save, plan) {
    return Number(plan.score || 0) * collectionLevelFactor(save, plan);
  }

  function compareCollectionPlans(save, left, right) {
    return collectionRegionRank(save, left) - collectionRegionRank(save, right)
      || collectionPlanEfficiency(save, right) - collectionPlanEfficiency(save, left)
      || Number(left.prefixCost || 0) - Number(right.prefixCost || 0);
  }

  function planPriority(save, plan) {
    const huntIndex = (settings.huntQueue || []).indexOf(plan.speciesId);
    const manualIndex = settings.manualTargets.indexOf(plan.speciesId);
    const regionRank = collectionRegionRank(save, plan);
    const efficiency = collectionPlanEfficiency(save, plan);
    if (huntIndex >= 0) return [-1, huntIndex, regionRank, -efficiency];
    if (manualIndex >= 0) return [0, manualIndex, regionRank, -efficiency];
    if (plan.weatherLimited) return [1, regionRank, weatherFlexibility(save, plan), plan.weight || 0, -efficiency];
    return [2, regionRank, 0, -efficiency];
  }

  function comparePriority(left, right) {
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      const difference = (left[index] || 0) - (right[index] || 0);
      if (difference) return difference;
    }
    return 0;
  }

  function buildCollectionQueue(save) {
    const bestBySpecies = new Map();
    for (const [id] of Object.entries(DATA.species)) {
      if (isSpecialComplete(save, Number(id))) continue;
      const option = collectionPlansForSpecies(save, Number(id))[0];
      if (option) bestBySpecies.set(Number(id), option);
    }
    return [...bestBySpecies.values()].sort((a, b) => comparePriority(planPriority(save, a), planPriority(save, b)));
  }

  function collectionQueueSignature(save) {
    const now = Number(save.lastTick) || Date.now();
    const caught = Object.values(save.dex || {}).reduce((total, item) => total + (Number(item?.caught || 0) > 0 ? 1 : 0), 0);
    const roamWeather = Object.entries(save.roam?.at || {})
      .map(([id, item]) => `${id}:${item?.ch}:${item?.until}:${Number(item?.until) > now ? 1 : 0}`)
      .sort().join("|");
    const unlocks = [
      save.adv.chapter,
      save.adv.unlocked,
      [...(save.adv.badges || [])].sort().join(","),
      Object.keys(save.zoneDoors || {}).filter((key) => save.zoneDoors[key]).sort().join(","),
      Object.entries(save.items || {}).filter(([, count]) => Number(count) > 0).map(([key]) => key).sort().join(","),
      JSON.stringify(save.stats?.byReg || {}),
      JSON.stringify(save.elite || {}),
    ].join("|");
    const activeSpecialBlocks = [...runtime.specialEntryBlocks.keys()].filter((id) => specialEntryIssue(id)).join(",");
    const liveStatics = save.adv.nodes?.filter((node, index) => node.type === "static" && index >= (save.adv.node ?? 0));
    const ownedLegendaries = Object.keys(DATA.species).filter((id) => {
      const mon = species(id);
      return (mon.g || mon.m) && ownsSpecialPrerequisite(save, Number(id));
    });
    const nativeCounters = [save.adv.zone?.id, save.adv.zone?.foe, specialMoonAt(now),
      liveStatics?.map((node) => node.id).join(","), activeSpecialBlocks, ownedLegendaries.join(","),
      JSON.stringify(save.link?.stash?.items || {})];
    const teamLevels = REGION_ORDER
      .map((region) => `${region}:${collectionTeamLevelForRegion(save, region).toFixed(2)}`)
      .join(",");
    return [Math.floor(now / DATA.weather.slotMs), daytimePhaseAt(now), currentSeason(), caught, settings.regionScope,
      settings.customRegions.join(","), settings.manualTargets.join(","), (settings.huntQueue || []).join(","), roamWeather, unlocks, teamLevels,
      specialSkipSignature(save), nativeCounters.join(":")].join(";");
  }

  function refreshCollectionQueue(save, force = false) {
    const signature = collectionQueueSignature(save);
    if (force || signature !== runtime.collectionQueueSignature) {
      runtime.collectionQueue = buildCollectionQueue(save);
      runtime.collectionQueueSignature = signature;
    }
    return runtime.collectionQueue;
  }

  function chooseMissingPlan(save) {
    return refreshCollectionQueue(save)[0] || null;
  }

  function nextConditionalPlan(save, hours = 168, targetIds = null) {
    const now = Number(save.lastTick) || Date.now();
    const start = Math.floor(now / DATA.weather.slotMs) * DATA.weather.slotMs;
    const automaticIds = Object.keys(DATA.species).map(Number);
    const ids = (targetIds || [...settings.manualTargets, ...automaticIds.filter((id) => !settings.manualTargets.includes(id))])
      .filter((id) => !isCaught(save, id));
    for (let offset = 1; offset <= hours; offset += 1) {
      const at = start + offset * DATA.weather.slotMs;
      const options = ids.flatMap((id) => plansForSpecies(save, id, at));
      if (options.length) {
        const plan = options.sort((a, b) => b.score - a.score || a.prefixCost - b.prefixCost)[0];
        return { ...plan, availableAt: at };
      }
    }
    return null;
  }

  function moneyFarmPlan(save) {
    const candidates = availableChapters(save)
      .map((item) => ({ item, route: [...item.routes].reverse().find((route) => route.wild > 0) }))
      .filter(({ route }) => route)
      .sort((a, b) => (b.item.ace || 0) - (a.item.ace || 0) || b.item.index - a.item.index);
    const selected = candidates[0];
    if (!selected) return null;
    return {
      moneyFarm: true,
      chapter: selected.item.index,
      chapterName: selected.item.name,
      zone: selected.route.name,
      sourceZone: selected.route.sourceName,
      score: selected.item.ace || 0,
    };
  }

  function activeRoamersFromState(roamAt, priorityIds, now = Date.now()) {
    const priority = new Map(priorityIds.map((id, index) => [id, index]));
    return Object.entries(roamAt || {})
      .map(([id, state]) => ({
        id: Number(id),
        chapter: state?.ch ?? state?.chapter,
        until: state?.until ?? state?.at ?? 0,
      }))
      .filter((item) => priority.has(item.id))
      .filter((item) => Number.isInteger(item.chapter) && Number(item.until) > now)
      .sort((a, b) => priority.get(a.id) - priority.get(b.id));
  }

  function activeRoamers(save) {
    return activeRoamersFromState(save.roam?.at, roamingPriorityIds());
  }

  function roamingCaughtStatus(save, id) {
    const roamCaught = Array.isArray(save.roam?.caught) && save.roam.caught.includes(id);
    const dexCaught = isCaught(save, id);
    return { caught: roamCaught || dexCaught, roamCaught, dexCaught };
  }

  function roamingTargetTransition(realtime, tries, previousTries, confirmCaught) {
    if (!realtime) return { type: "disappeared", caught: Boolean(confirmCaught()) };
    if (confirmCaught()) return { type: "conflict" };
    if (tries > previousTries) return { type: "failed", attempts: tries - previousTries };
    return { type: "tracking" };
  }

  function savedTimelinePlanStatus(save, plan) {
    const nodes = Array.isArray(save?.adv?.nodes) ? save.adv.nodes : [];
    const matchesZone = (node) => node?.name === plan.sourceZone || node?.name === plan.zone;
    const relevant = nodes.map((node, index) => ({ node, index })).filter(({ node }) => matchesZone(node));
    const wild = relevant.filter(({ node }) => node?.type === "wild");
    return {
      nodes,
      relevant,
      wild,
      lastWild: wild.at(-1)?.index ?? -1,
      current: Number.isInteger(save?.adv?.node) ? save.adv.node : -1,
    };
  }

  function savedStaticPlanStatus(save, plan) {
    const nodes = Array.isArray(save?.adv?.nodes) ? save.adv.nodes : [];
    const target = nodes.findIndex((node) => node?.type === "static" && Number(node?.id) === Number(plan.speciesId));
    return {
      nodes,
      target,
      current: Number.isInteger(save?.adv?.node) ? save.adv.node : -1,
    };
  }

  function timelinePlanStatus(save, plan) {
    const saved = savedTimelinePlanStatus(save, plan);
    if (saved.lastWild >= 0) return saved;

    const nodes = [...document.querySelectorAll("#timeline .tl-node")];
    const matchesZone = (node) => {
      const title = node.title || "";
      return title.startsWith(`${plan.zone} ·`) || title.startsWith(`${plan.sourceZone} ·`);
    };
    const relevant = nodes.map((node, index) => ({ node, index })).filter(({ node }) => matchesZone(node));
    const wild = relevant.filter(({ node }) => node.classList.contains("wild"));
    return {
      nodes,
      relevant,
      wild,
      lastWild: wild.at(-1)?.index ?? -1,
      current: nodes.findIndex((node) => node.classList.contains("current")),
    };
  }

  function observeBattle(save) {
    const battle = save.adv?.battle;
    if (!battle) return;
    const enemies = [
      ...(battle.enemies || []),
      ...(battle.foes || []),
    ];
    const ids = enemies.map((item) => Number(item?.id ?? item)).filter((id) => species(id));
    if (!ids.length) return;
    const set = runtime.observedEnemies.get(save.adv.chapter) || new Set();
    ids.forEach((id) => set.add(id));
    runtime.observedEnemies.set(save.adv.chapter, set);
    runtime.lastOpponent.set(save.adv.chapter, {
      signature: [...ids].sort((a, b) => a - b).join("-"),
      ids,
      maxLevel: Math.max(...enemies.map((item) => Number(item?.level || 0)), 0),
    });
  }

  // 队伍总等级：用来判断"这一章到底有没有在变强"。
  // 游戏里每击倒一只敌人就给全队经验（Hn：XP_WINS_PER_LEVEL=15，训练家/道馆 ×1.5，
  // 联盟 ×2.0~2.4，出手的 ×1.1，伙伴 ×1.3，顶到地区上限的 0），所以"打不过还硬打"
  // 本身就是在练级 —— 这一点决定了我们该说"在练级"而不是"卡住了"。
  function teamLevelTotal(save) {
    const uids = save?.teamSets?.list?.[4] || save?.team || [];
    return uids.reduce((sum, uid) => {
      const mon = (save.mons || []).find((item) => String(item.uid) === String(uid));
      return sum + (Number(mon?.level) || 0);
    }, 0);
  }

  function teamLevelNote(previous, current) {
    const before = Number(previous) || 0;
    const now = Number(current) || 0;
    if (!before || !now || now <= before) return "";
    const delta = now - before;
    // 一队六只、一次 tick 最多各涨一级 —— 涨得比这多只能是换队或者重算，
    // 不是"练级"。真机 23:00:40 报过「+54 级」，就是队伍从平均 17 换成平均 26 的差值。
    if (delta > 6) return "";
    return `队伍练了 +${delta} 级（全队合计 Lv.${now}），这一章还没过 —— 接着打还会继续涨经验`;
  }

  // 「打不过 ≠ 白打」的判据：队里还有没顶到地区上限的，就还有经验可吃。
  // 全员顶上限才是真卡住（那时候再打是 0 经验，红字报警才成立）。
  function teamBelowCap(save, mons) {
    const cap = regionLevelCap(save);
    const list = (mons || []).filter(Boolean);
    return { cap, size: list.length, below: list.filter((mon) => Number(mon.level) < cap).length };
  }

  async function pushTick(save) {
    const region = runtime.pushRegion || currentRegion(save);
    const regionChapters = DATA.chapters.filter((item) => item.region === region && item.index <= save.adv.unlocked);
    const frontierData = regionChapters.at(-1);
    if (!frontierData) throw new Error(`当前地区${region}没有可挑战章节`);
    const frontier = actualStoryChapter(save, frontierData.index);
    const finalRegionChapter = DATA.chapters.filter((item) => item.region === region).at(-1);
    const finalBadge = finalRegionChapter?.boss?.badge;
    if (frontier === finalRegionChapter?.index && finalBadge && save.adv.badges?.includes(finalBadge)) {
      // 本地区通关 → 推图自动收工，回到空闲。用户 2026-12-07 明确要的就是这个：
      // 「不用改，过关后自动关闭推关功能，进入空闲就行」。接下来打哪儿由他自己点。
      // 但要把「为什么停」写清楚：原来这条路也叫「点了「停止」」，
      // 让人以为是自己（或谁）点了按钮 —— 这跟「每十分钟停止一次不是我点的」是同一类误解。
      log(`当前地区已完成：${finalRegionChapter.name}，推图收工`);
      notifyUser("当前地区推图完成", `${finalRegionChapter.name}已经通关，推图已自动结束。`);
      stopMode("本地区已通关");
      return;
    }
    if (save.adv.chapter !== frontier && !runtime.busy) {
      await exclusive("切换剧情前沿", () => switchChapter(frontier));
      return;
    }

    const targetKey = `push:${frontier}`;
    if (runtime.target !== targetKey) {
      runtime.target = targetKey;
      runtime.targetPlan = { chapter: frontier, chapterName: chapter(frontier)?.name };
      runtime.userTeamOverride = false;
      // 攻略优先：`guideTeam` 开着、这一章有攻略行、人也凑得齐 —— 就直接按攻略上阵。
      // 攻略是机器整章模拟过的，比助手自己的启发式更可信。
      // 真机 2026-12-06 用户：「明明之前都是按照攻略阵容的」—— 旧逻辑只在自家模拟
      // **通不过**时才拿攻略兜底，顺风推进时永远走自家那套，看着就像攻略失效了。
      if (await guidePreferredTeam(save, frontier)) return;
      const failures = runtime.failureTeams.get(frontier) || new Set();
      const plan = recommendTeam(save, targetEnemiesForChapter(frontier), {
        excludedSignatures: failures,
        targetLevel: chapter(frontier)?.ace,
        chapterIndex: frontier,
      });
      await exclusive("生成推图阵容", () => applyRecommendedTeam(plan, chapter(frontier)?.name || `章节${frontier}`));
      return;
    }

    // 队伍等级/成员一变就重算阵容。否则这里有个死胡同：一旦判定"打不过"，
    // runtime.target 就锁死，之后再也不生成 —— 玩家升级了半天，助手还在按
    // 老结论摆烂。只在上一轮没通过对时才解锁（「未应用」= 没过、没上场；
    // 「练级中」= 没过但已上场），避免陷入"应用成功→重算"的循环。
    // 整章重算是后台 worker 跑的，一场战斗的经验分摊到全队，几分钟就能涨一级；
    // 所以再压一个一分钟的节流，别让升级把 CPU 和日志一起拖垮。
    const fifth = save.teamSets?.list?.[4] || [];
    const teamSig = fifth.map((uid) => {
      const mon = save.mons.find((item) => item.uid === uid);
      return mon ? `${mon.uid}:${mon.level}` : String(uid);
    }).join("|");
    // 队伍总等级：判断"这一章到底有没有在变强"。
    // 游戏里每击倒一只敌人都给全队经验（见 Hn：XP_WINS_PER_LEVEL=15，
    // 训练家/道馆 ×1.5，联盟 ×2.0~2.4），所以"打不过还硬打"本身就是在练级。
    const teamLevel = teamLevelTotal(save);
    // 成员换了就不是"练级"：队伍从平均 17 换成平均 26，差值会被算成「练了 +54 级」，
    // 纯误导（真机 2026-12-04 23:00:40）。只有同一套人、纯粹涨级才报。
    const teamMembers = fifth.map(String).join(",");
    if (runtime.teamSig !== teamSig) {
      const wasFailing = String(runtime.teamStatus || "").startsWith("未应用");
      const sameTeam = runtime.teamMembers === teamMembers;
      // 升级了就报一句，让"卡住"看起来像"在练级"，而不是死机。
      const note = wasFailing && sameTeam ? teamLevelNote(runtime.teamLevel, teamLevel) : "";
      if (note) log(note);
      runtime.teamSig = teamSig;
      runtime.teamMembers = teamMembers;
      runtime.teamLevel = teamLevel;
      // 上一轮没过时才重算：过了就不该再动（"模拟通过才换队"）。
      // 一分钟节流：整章模拟跑在后台 worker，升一级就跑一遍会把 CPU 和日志拖垮。
      if (wasFailing && Date.now() - Number(runtime.teamRetryAt || 0) > 60_000) {
        runtime.teamRetryAt = Date.now();
        runtime.target = null;
      }
    } else if (!runtime.teamLevel) {
      runtime.teamLevel = teamLevel;
    }

    // 整章校验不过 → 按上游策略：队伍一个都不动，只把"差在哪"说清楚。
    // 玩家自己去练级（地下通道 / 伙伴），等级或成员一变上面就会重新模拟，
    // 通过了才换队。0.22.9 曾在这里把"走得最远的那套"直接派上场，等于绕过
    // 模拟替玩家换队 —— 已按用户要求撤回。
    if (String(runtime.teamStatus || "").startsWith("未应用")) {
      if (runtime.deadEnd !== `dead:${frontier}`) {
        runtime.deadEnd = `dead:${frontier}`;
        const name = chapter(frontier)?.name || `章节${frontier}`;
        const planMons = runtime.teamPlan?.mons || [];
        const sim = runtime.teamPlan?.simulation;
        if (!planMons.length) {
          log(`${name}：候选池里没有能出战的宝可梦，先检查候选条件或锁定第五队`, "error");
        } else {
          const gap = sim
            ? `走完 ${sim.completed}/${sim.total} 个节点，打完剩 ${Math.round(sim.remainingHp * 100)}% 血`
            : "整章校验没过";
          // 「还有没有成长空间」看的是**真正上场的第五队**，不是模拟用的那套候选。
          // 真机 2026-12-04 23:17：第五队六只全是 Lv.27（本地区上限也是 27），
          // 日志却说「队里还有 1 只没到 Lv.27」—— 因为 planMons 是模拟阵容，
          // 里面混着没上场、或者等级不一样的个体。这个数直接决定"是在练级还是真卡住"，
          // 报错了就会一直安慰玩家"接着打还会涨"，而实际是 0 经验。
          const teamMons = (save.teamSets?.list?.[4] || [])
            .map((uid) => (save.mons || []).find((mon) => String(mon.uid) === String(uid)))
            .filter(Boolean);
          const { cap, below } = teamBelowCap(save, teamMons.length ? teamMons : planMons);
          // 关键事实：打不过不等于白打。游戏每击倒一只敌人都给全队经验，联盟 ×2.0~2.4。
          // 所以这里的建议不能是"别打了"，而要说清"在练级、还会涨"。
          const league = Boolean(chapter(frontier)?.league);
          const expNote = league
            ? "联盟训练家的经验是普通路的 2~2.4 倍，接着撞本身就是练级"
            : "接着撞也会继续涨经验";
          const advice = below
            ? `队里还有 ${below} 只没到本地区上限 Lv.${cap}，${expNote}`
            : `全队都顶到本地区上限 Lv.${cap} 了，再打是 0 经验，只能换属性/换阵容`;
          // 走到这里说明连"上次通过过的那套"重新模拟也不过关了 —— 说清楚，
          // 别让人以为助手又把验证过的队伍丢了。
          const retired = pushBestRecord(frontier) ? "；上次通过过的那套现在也过不了" : "";
          // 全队顶到上限才算真卡住（红字）；还有人在长个儿，那就是在练级，别报警。
          log(`${name}：没有能通过整章校验的阵容（${gap}${retired}）。队伍不动 —— ${advice}；等级或成员一变会自动重新模拟，通过了才换队`, below ? "info" : "error");
          // 顶到上限还打不过 = 等下去也不会有变化（再打是 0 经验），必须喊人。
          // deadEnd 保证同一条死胡同只喊一次，不会刷通知。
          if (!below) {
            notifyUser("全队顶到上限了", `${name} 的阵容打不过，全队都到了 Lv.${cap}，再打是 0 经验。得换属性/换阵容，或者先去推别的章节。`);
          }
        }
      }
      // 卡关降级链：攻略阵容 → 图鉴收集（见 guideStuckFallback）。
      // 放在"只报一次"的 deadEnd 判断**外面**：deadEnd 管的是日志不刷屏，
      // 而降级是要真的动手，两者节奏不一样。
      if (await guideStuckFallback(save, frontier)) return;
    } else {
      runtime.deadEnd = "";
    }

    const deaths = Number(save.adv.deaths?.[frontier] || 0);
    const previous = Number(runtime.lastDeaths[frontier] ?? deaths);
    if (deaths > previous) {
      const delta = deaths - previous;
      runtime.attempts += delta;
      const bossLevels = chapter(frontier)?.boss?.team?.map(([, level]) => level) || [];
      const opponent = runtime.lastOpponent.get(frontier);
      const enemyMax = opponent?.maxLevel || Math.max(...bossLevels, 1);
      const teamMons = (save.teamSets?.list?.[4] || []).map((uid) => save.mons.find((mon) => mon.uid === uid)).filter(Boolean);
      const ourMin = teamMons.length ? Math.min(...teamMons.map((mon) => mon.level)) : 0;
      const signature = opponent?.signature || "unknown";
      const priorSeries = runtime.deathSeries.get(frontier);
      const series = priorSeries?.signature === signature
        ? { signature, count: priorSeries.count + delta }
        : { signature, count: delta };
      runtime.deathSeries.set(frontier, series);
      const fullTeamSize = requiredTeamSize(save);
      // 上游原样：只有"我方最低等级不低于对手最高等级"还连输 3 次，才认为不是
      // 等级问题而是阵容问题，重新配一次。练级期间等级本来就低于对手，这条不该
      // 触发 —— 0.22.9 曾把它放宽到 6 次，等于在玩家练级时反复换队，已撤回。
      if (fullTeamSize > 0 && teamMons.length === fullTeamSize && ourMin >= enemyMax && series.count >= 3) {
        runtime.deathSeries.set(frontier, { signature, count: 0 });
        const failed = runtime.failureTeams.get(frontier) || new Set();
        if (runtime.teamPlan?.signature) failed.add(runtime.teamPlan.signature);
        runtime.failureTeams.set(frontier, failed);
        const plan = recommendTeam(save, targetEnemiesForChapter(frontier), {
          excludedSignatures: failed,
          targetLevel: chapter(frontier)?.ace,
          chapterIndex: frontier,
        });
        notifyUser("阵容需要调整", `同一章节连续失败，重新配置${chapter(frontier)?.name || "当前章节"}阵容。`);
        await exclusive("失败后重新配队", () => applyRecommendedTeam(plan, "连续失败后调整"));
      }
    }
    runtime.lastDeaths[frontier] = deaths;
  }

  async function collectionUnlockTick(save, plan) {
    const actual = actualStoryChapter(save, plan.frontier ?? plan.chapter);
    // 保留原剧情前沿用于判定何时重新扫描，配队则按当前联盟成员。
    const frontier = plan.frontier ?? plan.chapter;
    plan = { ...plan, frontier, chapter: actual, chapterName: chapter(actual)?.name || plan.chapterName };
    if (save.adv.chapter !== plan.chapter) {
      await exclusive("切换全收集解锁前沿", () => switchChapter(plan.chapter));
      return;
    }
    const targetKey = `unlock:${plan.region}:${plan.chapter}`;
    if (runtime.target !== targetKey || !runtime.teamPlan) {
      runtime.target = targetKey;
      runtime.targetPlan = plan;
      runtime.userTeamOverride = false;
      const fresh = readSave();
      const team = recommendTeam(fresh, targetEnemiesForChapter(plan.chapter), {
        candidateOverride: plan.legendaryStory && settings.candidatePool.enabled ? preferredTeamCandidates(fresh) : null,
        targetLevel: chapter(plan.chapter)?.ace,
        chapterIndex: plan.chapter,
      });
      if (plan.legendaryStory && !team.mons.length && settings.lockTeam5) return;
      await exclusive("配置全收集推图阵容", () => applyRecommendedTeam(team, `${plan.chapterName} · 解锁更多图鉴`));
      log(`为全收集推进${plan.chapterName}；下一次章节解锁后立即重新扫描`);
    }
  }

  // 收集模式的换队失败不再按 6 小时「安全暂停」：真机 2026-12-20 15:40:41 一次
  // 「规划缺失图鉴：找不到将烈焰猴加入队伍的拖放位置」→ diagnostic → paused，直到 21:43:50 才被人重启，
  // 中间六个多小时什么都没干。换队是可重试的动作：记一条红字、清掉当前目标、90 秒后重新规划。
  const COLLECTION_TEAM_RETRY_MS = 90_000;

  function deferCollectionTeamRetry(label, error) {
    runtime.collectionTeamRetryAt = Date.now() + COLLECTION_TEAM_RETRY_MS;
    runtime.target = null;
    runtime.targetPlan = null;
    runtime.teamPlan = null;
    runtime.teamStatus = "配队未完成，稍后自动重试";
    log(`${label}：${String(error?.message || error)}，${Math.round(COLLECTION_TEAM_RETRY_MS / 1000)} 秒后重新规划`, "error");
    renderStatus();
  }

  async function applyCollectionTeam(plan, reason, label) {
    try {
      await applyRecommendedTeam(plan, reason);
      return true;
    } catch (error) {
      if (error?.uiNotReady) throw error;
      deferCollectionTeamRetry(label, error);
      return false;
    }
  }

  async function collectTick(save, { trackRoamers, collectMissing, prerequisitePlan = null }) {
    if (prerequisitePlan) {
      const old = runtime.targetPlan;
      if (!old?.prerequisiteFor || old.speciesId !== prerequisitePlan.speciesId || old.chapter !== prerequisitePlan.chapter
        || old.zone !== prerequisitePlan.zone) clearCollectionTarget();
    }
    if (runtime.collectionTeamRetryAt) {
      if (Date.now() < runtime.collectionTeamRetryAt) return;
      runtime.collectionTeamRetryAt = 0;
    }
    const roamers = trackRoamers ? activeRoamers(save).filter((item) => regionInCollectionScope(save, chapter(item.chapter)?.region)) : [];
    if (runtime.chapterReset) {
      const resettingRoamerId = runtime.targetPlan?.roaming ? runtime.targetPlan.speciesId : null;
      const resettingRoamer = resettingRoamerId ? roamers.find((item) => item.id === resettingRoamerId) : null;
      if (resettingRoamerId && !resettingRoamer) {
        runtime.chapterReset = null;
        log(`${species(resettingRoamerId)?.n || resettingRoamerId}已离开实时列表，取消未完成的章节重置`);
      } else {
        if (resettingRoamerId && roamingCaughtStatus(save, resettingRoamerId).caught) {
          diagnostic("神兽状态冲突", new Error(`${species(resettingRoamerId)?.n || resettingRoamerId}仍在实时列表，但 roam.caught 或图鉴已显示捕获`), {
            expected: "实时神兽条目与捕获状态一致",
            suggestion: "请刷新游戏确认神兽列表和图鉴；状态一致后再手动继续。",
          });
          return;
        }
        await exclusive("继续章节重置", continueChapterReset);
        return;
      }
    }

    const currentRoamerId = runtime.targetPlan?.roaming ? runtime.targetPlan.speciesId : null;
    const currentRoamer = currentRoamerId ? roamers.find((item) => item.id === currentRoamerId) : null;

    if (currentRoamerId) {
      const tries = Number(save.legTries?.[currentRoamerId] || 0);
      const previous = Number(runtime.lastRoamTries[currentRoamerId] ?? tries);
      const transition = roamingTargetTransition(
        currentRoamer,
        tries,
        previous,
        () => roamingCaughtStatus(save, currentRoamerId).caught,
      );

      if (transition.type === "conflict") {
        diagnostic("神兽状态冲突", new Error(`${species(currentRoamerId)?.n || currentRoamerId}仍在实时列表，但 roam.caught 或图鉴已显示捕获`), {
          expected: "实时神兽条目与捕获状态一致",
          suggestion: "请刷新游戏确认神兽列表和图鉴；状态一致后再手动继续。",
        });
        return;
      }

      if (transition.type === "failed") {
        runtime.attempts += transition.attempts;
        runtime.lastRoamTries[currentRoamerId] = tries;
        log(`${species(currentRoamerId)?.n || currentRoamerId}：战斗失败（累计失败 ${tries} 次，本次连败 ${transition.attempts} 次），重开路线再试`);
        await exclusive("神兽捕获失败后重置", () => resetChapter(runtime.targetPlan));
        return;
      }

      if (transition.type === "tracking") {
        if (currentRoamer.chapter !== runtime.targetPlan.chapter || save.adv.chapter !== currentRoamer.chapter || save.adv.zone) {
          runtime.targetPlan = { ...runtime.targetPlan, chapter: currentRoamer.chapter, chapterName: chapter(currentRoamer.chapter)?.name, until: currentRoamer.until };
          await exclusive("跟随徘徊神兽", () => switchChapter(currentRoamer.chapter));
        }
        runtime.lastRoamTries[currentRoamerId] = tries;
        return;
      }

      const name = species(currentRoamerId)?.n || String(currentRoamerId);
      if (transition.caught) {
        notifyUser("神兽捕获成功", `${name}已从实时列表移除，并已确认捕获。`);
        log(`${name}已捕获，结束当前神兽目标并重新规划`);
      } else {
        notifyUser("神兽已离开", `${name}已从实时列表移除，未发现捕获记录。`);
        log(`${name}停留到期或已离开，结束当前神兽目标并重新规划`);
      }
      delete runtime.lastRoamTries[currentRoamerId];
      runtime.target = null;
      runtime.targetPlan = null;
      runtime.teamPlan = null;
      runtime.attempts = 0;
    }

    if (trackRoamers && roamers.length) {
      const roamer = roamers[0];
      const targetKey = `roam:${roamer.id}`;
      const tries = Number(save.legTries?.[roamer.id] || 0);
      const transition = roamingTargetTransition(
        roamer,
        tries,
        tries,
        () => roamingCaughtStatus(save, roamer.id).caught,
      );
      if (transition.type === "conflict") {
        diagnostic("神兽状态冲突", new Error(`${species(roamer.id)?.n || roamer.id}仍在实时列表，但 roam.caught 或图鉴已显示捕获`), {
          expected: "实时神兽条目与捕获状态一致",
          suggestion: "请刷新游戏确认神兽列表和图鉴；状态一致后再手动继续。",
        });
        return;
      }
      runtime.target = targetKey;
      runtime.targetPlan = {
        speciesId: roamer.id,
        chapter: roamer.chapter,
        chapterName: chapter(roamer.chapter)?.name,
        roaming: true,
        until: roamer.until,
      };
      runtime.userTeamOverride = false;
      runtime.attempts = 0;
      runtime.lastRoamTries[roamer.id] = tries;
      await exclusive("配置神兽阵容", async () => {
        const current = readSave().adv;
        if (current.chapter !== roamer.chapter || current.zone || current.event) await switchChapter(roamer.chapter);
        const plan = recommendRoamingTeam(readSave(), roamer.id);
        await applyRecommendedTeam(plan, species(roamer.id)?.n || String(roamer.id));
      });
      return;
    }

    if (trackRoamers && await legendaryCollectionTick(save, collectMissing)) return;

    if (!collectMissing) {
      if (runtime.target !== "roam:waiting") {
        runtime.target = "roam:waiting";
        runtime.targetPlan = null;
        runtime.teamPlan = null;
        runtime.teamStatus = t("waitingRoamers");
        runtime.attempts = 0;
        log(t("waitingRoamers"));
      }
      return;
    }

    if (runtime.targetPlan?.unlockForCollection) {
      const immediate = refreshCollectionQueue(save)[0] || null;
      const unlockedMore = save.adv.unlocked > runtime.targetPlan.unlockedAtStart;
      const finalBadge = chapter(runtime.targetPlan.frontier ?? runtime.targetPlan.chapter)?.boss?.badge;
      const finishedFinale = finalBadge && save.adv.badges?.includes(finalBadge);
      if (immediate || unlockedMore || finishedFinale) {
        log(immediate
          ? "出现可立即捕获的目标，暂停全收集推图并重新规划"
          : "全收集推图已产生新解锁，立即重新扫描缺失图鉴");
        runtime.target = null;
        runtime.targetPlan = null;
        runtime.teamPlan = null;
        runtime.collectionQueueSignature = "";
      } else {
        await collectionUnlockTick(save, runtime.targetPlan);
        return;
      }
    }

    // 推图卡关的临时补员（261225.1，issue #3）：只刷攻略缺的、当前地区能上场的成员；补齐自动回推图。
    if (runtime.guideSupplement) {
      const supplementHandled = await guideSupplementTick(save);
      if (supplementHandled) return;
    }

    const preferred = prerequisitePlan || runtime.guideSupplementPlan || refreshCollectionQueue(save)[0] || null;
    if (runtime.targetPlan && !runtime.targetPlan.roaming && preferred && preferred.speciesId !== runtime.targetPlan.speciesId) {
      const shouldPreempt = Boolean(runtime.guideSupplementPlan) || runtime.targetPlan.moneyFarm
        || comparePriority(planPriority(save, preferred), planPriority(save, runtime.targetPlan)) < 0;
      if (shouldPreempt) {
        const oldName = runtime.targetPlan.moneyFarm ? t("moneyFarm") : species(runtime.targetPlan.speciesId)?.n;
        log(`${species(preferred.speciesId)?.n || preferred.speciesId}优先级已生效，暂停${oldName || "当前目标"}并重新规划`);
        runtime.target = null;
        runtime.targetPlan = null;
        runtime.teamPlan = null;
        runtime.chapterReset = null;
      }
    }

    if (runtime.targetPlan?.speciesId && !runtime.targetPlan.roaming && !isSpecialComplete(save, runtime.targetPlan.speciesId)) {
      // 补员目标是按「当前地区」单独算的（不受普通收集的地区范围设置影响），同一个目标就视为仍可用。
      const stillAvailable = Boolean(runtime.guideSupplementPlan && runtime.guideSupplementPlan.speciesId === runtime.targetPlan.speciesId)
        || collectionPlansForSpecies(save, runtime.targetPlan.speciesId).some((plan) => (
          plan.chapter === runtime.targetPlan.chapter && plan.zone === runtime.targetPlan.zone
        ));
      if (!stillAvailable) {
        log(`${species(runtime.targetPlan.speciesId)?.n || runtime.targetPlan.speciesId}当前昼夜或天气条件已变化，重新规划目标`);
        runtime.target = null;
        runtime.targetPlan = null;
        runtime.teamPlan = null;
        runtime.chapterReset = null;
      }
    }

    if (!runtime.targetPlan || (runtime.targetPlan.speciesId && isSpecialComplete(save, runtime.targetPlan.speciesId))) {
      const next = prerequisitePlan || runtime.guideSupplementPlan || chooseMissingPlan(save);
      if (!next) {
        const unlock = collectionStoryUnlockPlan(save);
        if (unlock) {
          runtime.waitingPlan = null;
          runtime.target = null;
          runtime.targetPlan = unlock;
          runtime.teamPlan = null;
          runtime.attempts = 0;
          await collectionUnlockTick(save, unlock);
          return;
        }
        const waiting = nextConditionalPlan(save);
        if (waiting) {
          runtime.waitingPlan = waiting;
          const farm = moneyFarmPlan(save);
          const waitingKey = farm ? `farm:${farm.chapter}` : `dex:waiting:${waiting.speciesId}:${waiting.availableAt}`;
          if (runtime.target !== waitingKey) {
            const condition = [waiting.phase, waiting.weather].filter(Boolean).join(" / ");
            log(`等待${species(waiting.speciesId)?.n || waiting.speciesId}条件：${waiting.chapterName} · ${new Date(waiting.availableAt).toLocaleString()}${condition ? ` · ${condition}` : ""}`);
            if (farm) log(`等待期间前往${farm.chapterName}刷钱；天气目标出现时立即让位`);
          }
          runtime.target = waitingKey;
          runtime.targetPlan = farm;
          runtime.teamPlan = null;
          runtime.teamStatus = farm
            ? `${t("moneyFarm")}：${farm.chapterName}`
            : `${t("waitingCondition")}：${waiting.chapterName} · ${new Date(waiting.availableAt).toLocaleString()}`;
          return;
        }
        runtime.waitingPlan = null;
        const skippedSpecials = skippedSpecialNames(save);
        if (skippedSpecials.length) {
          const skippedKey = `special:skipped:${skippedSpecials.join(",")}`;
          if (runtime.target !== skippedKey) {
            runtime.target = skippedKey;
            runtime.teamStatus = `自动阵容打不过已跳过：${skippedSpecials.join("、")}`;
            log(`暂时没有可收集的目标：${skippedSpecials.join("、")} 自动阵容打不过已跳过，等 PC 变强或 6 小时后自动重试`);
          }
          return;
        }
        if (trackRoamers) {
          clearCollectionTarget();
          runtime.target = "roam:waiting";
          runtime.teamStatus = t("waitingRoamers");
          return;
        }
        runtime.paused = true;
        notifyUser("自动捕获目标已完成", "当前范围只剩进化、孵蛋、交换、特殊事件或条件尚未满足的目标。 ");
        // 用户要求：正常收工必须在日志里写明「完成」。
        // 原来这句写的是「已进入等待状态」，跟「被停止」「卡住了」在日志里长得一模一样，
        // 真机 2026-12-05 08:48 用户就是拿这个来问「是完成了还是有 bug」。
        log(`图鉴收集完成：${currentRegion(save)} 已没有可自动刷取的缺失目标，剩余只能靠进化 / 孵蛋 / 交换 / 特殊事件，已进入等待状态`);
        return;
      }
      runtime.waitingPlan = null;
      runtime.targetPlan = next;
      runtime.target = `dex:${next.speciesId}`;
      runtime.userTeamOverride = false;
      runtime.attempts = 0;
      if (next.special) { await specialCollectionTick(save, next); return; }
      await exclusive("规划缺失图鉴", async () => {
        const current = readSave().adv;
        if (current.chapter !== next.chapter || current.zone || current.event) {
          try {
            await switchChapter(next.chapter);
          } catch (error) {
            noteChapterSwitchBlocked(next.chapter);
            throw error;
          }
        }
        const targetSave = readSave();
        const plan = recommendTeam(targetSave, [next.speciesId], {
          candidateOverride: next.prerequisiteFor && settings.candidatePool.enabled ? preferredTeamCandidates(targetSave) : null,
          levelWeight: COLLECTION_LEVEL_WEIGHT,
          targetLevel: chapter(next.chapter)?.ace,
          chapterIndex: next.chapter,
        });
        await applyCollectionTeam(plan, species(next.speciesId)?.n || String(next.speciesId), "规划缺失图鉴");
      });
      return;
    }

    if (runtime.targetPlan.special) { await specialCollectionTick(save, runtime.targetPlan); return; }

    if (save.adv.chapter !== runtime.targetPlan.chapter || save.adv.zone) {
      const previousRegion = currentRegion(save);
      await exclusive("返回目标章节", async () => {
        try {
          await switchChapter(runtime.targetPlan.chapter);
        } catch (error) {
          noteChapterSwitchBlocked(runtime.targetPlan.chapter);
          throw error;
        }
        const targetSave = readSave();
        if (currentRegion(targetSave) !== previousRegion) {
          const plan = recommendTeam(targetSave, [runtime.targetPlan.speciesId], {
            levelWeight: COLLECTION_LEVEL_WEIGHT,
            targetLevel: chapter(runtime.targetPlan.chapter)?.ace,
            chapterIndex: runtime.targetPlan.chapter,
          });
          await applyCollectionTeam(plan, species(runtime.targetPlan.speciesId)?.n || String(runtime.targetPlan.speciesId), "返回目标章节");
        }
      });
      return;
    }

    if (runtime.targetPlan.static) {
      const event = savedStaticPlanStatus(save, runtime.targetPlan);
      if (event.target < 0) {
        await exclusive("静态事件本轮未生成", () => resetChapter(runtime.targetPlan));
        return;
      }
      if (event.current > event.target) {
        runtime.attempts += 1;
        await exclusive("静态事件捕获未成功", () => resetChapter(runtime.targetPlan));
      }
      return;
    }

    const timeline = timelinePlanStatus(save, runtime.targetPlan);
    if (timeline.lastWild < 0) {
      await exclusive("本轮没有有效野生节点", () => resetChapter(runtime.targetPlan));
      return;
    }
    if (timeline.current > timeline.lastWild || (timeline.current < 0 && save.adv.node > timeline.lastWild)) {
      runtime.attempts += timeline.wild.length;
      await exclusive("有效节点已刷完", () => resetChapter(runtime.targetPlan));
    }
  }

  // ── 收集超级石（自动模式）──────────────────────────────────────────────
  // 「去刷还没有的超级石，拿到一颗自动换下一颗」。只做能靠推图拿到的三类来源：
  //   · 野外掉落（drop）：到包含该地点的章节推进；天气/昼夜对上才掷点 —— 游戏 `Mega.drop`
  //     只在野生战斗结算时调一次，没对上条件连掷点都不发生（`mega.n[tag]` 也不走）。
  //   · 章节超级首领（chapter）：章节解锁 + 每小时轮换窗口 + 该地点此刻天气等于 `when`。
  //   · 定点判定（spot）：章节里有那个地点、队伍里有要求的宝可梦、冷却 15 场战斗、指定天气；
  //     判定命中后游戏会在节点表里插一个「领石头」节点，接着推进就能拿到。
  // 至尊晶洞那 3 颗要自己去地下开，不算能刷的目标；拿到之后这里会自动跳到下一颗。
  const MEGA_COLLECT_LABELS = {
    kalos: "卡洛斯联盟还没通关",
    weather: "天气/昼夜没对上",
    species: "路线此刻不刷它的家族",
    slot: "首领战窗口没开",
    cool: "定点冷却中（还要打几场）",
    locked: "章节还没打到",
    team: "盒子里没有要求的宝可梦",
    geode: "至尊晶洞要自己去地下开",
    other: "其他",
  };

  function megaMonBaseId(mon) {
    const sp = species(mon?.id);
    const base = Number(String(sp?.d || "").split("-")[0]);
    return Number.isInteger(base) && base > 0 ? base : Number(mon?.id);
  }

  function megaAtOf(at) {
    const text = String(at ?? "");
    const cut = text.indexOf(":");
    return cut > 0 ? { region: text.slice(0, cut), place: text.slice(cut + 1) } : { region: null, place: text };
  }

  // 这条路线此刻在野外能撞到目标家族的比例（0 = 一只都不出）。
  // 游戏 `Mega.drop(v.id, co.name, region, wa(co))` 只认「击败的个体在 fam 里」且地点与
  // weather 集合匹配；所以只确认「有这条路」不够 —— 路线不刷这个家族就永远刷不出来。
  function megaWildFamilyShare(route, phase, weather, family) {
    const fam = new Set((family || []).map(Number));
    if (!fam.size) return 0;
    const weights = routeWeights(route, phase, weather, currentSeason());
    let total = 0;
    let hit = 0;
    for (const [id, raw] of Object.entries(weights || {})) {
      const weight = Number(raw) || 0;
      if (!(weight > 0)) continue;
      total += weight;
      const rawId = Number(String(id).split("-")[0]);
      const base = Number.isFinite(rawId) ? megaMonBaseId({ id: rawId }) : NaN;
      if (fam.has(rawId) || fam.has(base)) hit += weight;
    }
    return total > 0 ? hit / total : 0;
  }

  // 走到这一步要经过多少节点（粗略：每场战斗/事件算 1 个节点）。用来比较「哪条路线最划算」
  // 和告诉用户一轮本章大概要多久 —— 不是精确值。
  function megaStepCost(chapterItem, stepIndex) {
    let cost = 0;
    for (const step of chapterItem.steps || []) {
      if (Number(step.stepIndex) > Number(stepIndex)) break;
      cost += Math.max(1, step.kind === "route" ? Number(step.wild || 0) + Number(step.trainers || 0) : 1);
    }
    return Math.max(1, cost);
  }

  // 这一章某一步此刻的「天气集合」——照游戏 `ma(node)`：昼夜（晨算白天）+ 当前天气 + 季节。
  function megaStepWeatherSet(save, item, step, now) {
    const set = new Set();
    if (!step || step.indoor) return set;
    const rawPhase = currentDaytimePhase(save, item.index);
    set.add(rawPhase === "night" ? "night" : "day");
    const route = (item.routes || []).find((r) => r.sourceName === step.sourceName);
    if (route) {
      const weather = currentWeatherForRoute(save, item, route, now, rawPhase);
      if (weather) set.add(weather);
    }
    const season = currentSeason();
    if (season) set.add(season);
    return set;
  }

  // 某地点可用的章节（只算已解锁的）。
  function megaCollectChapters(at, save, routeOnly) {
    const parsed = megaAtOf(at);
    const unlocked = Number(save?.adv?.unlocked ?? -1);
    return (DATA.chapters || []).filter((item) => item.index <= unlocked
      && (!parsed.region || item.region === parsed.region)
      && (item.steps || []).some((step) => step.sourceName === parsed.place
        && (!routeOnly || (step.kind === "route" && Number(step.wild || 0) > 0))));
  }

  function megaCollectStep(item, place, routeOnly) {
    return (item.steps || []).find((step) => step.sourceName === place
      && (!routeOnly || (step.kind === "route" && Number(step.wild || 0) > 0))) || null;
  }

  // 这颗石头现在能不能动手、去哪动手。
  function megaCollectAction(save, item, now = Date.now()) {
    const source = (item.gem?.sources || []).find((entry) => entry.kind === (MEGA_SOURCE_KIND[item.kind] || item.kind)) || null;
    if (!source) return { ok: false, reason: "other" };
    if (!regionChampionDone(save, "kalos")) return { ok: false, reason: "kalos" };
    if (item.kind === "geode") return { ok: false, reason: "geode" };
    const unlocked = Number(save?.adv?.unlocked ?? -1);

    if (item.kind === "wild") {
      const ats = source.at && source.at.length ? source.at : [null];
      let sawChapter = false;
      let sawWeather = false;
      let best = null;
      for (const at of ats) {
        const parsed = at ? megaAtOf(at) : { region: null, place: null };
        const chapters = (DATA.chapters || []).filter((c) => c.index <= unlocked
          && (!parsed.region || c.region === parsed.region)
          && (c.steps || []).some((s) => s.kind === "route" && Number(s.wild || 0) > 0
            && (!parsed.place || s.sourceName === parsed.place)));
        if (chapters.length) sawChapter = true;
        for (const c of chapters) {
          const rawPhase = currentDaytimePhase(save, c.index);
          const spawnPhase = rawPhase === "night" ? "night" : "day";
          const routes = (c.routes || []).filter((route) => route.kind === "route" && Number(route.wild || 0) > 0
            && (!parsed.place || route.sourceName === parsed.place));
          for (const route of routes) {
            const step = (c.steps || []).find((s) => s.sourceName === route.sourceName) || null;
            if (source.when && !megaStepWeatherSet(save, c, step, now).has(source.when)) continue;
            sawWeather = true;
            const weather = currentWeatherForRoute(save, c, route, now, rawPhase);
            const share = megaWildFamilyShare(route, spawnPhase, weather, source.family);
            if (!(share > 0)) continue;
            const wild = Math.max(1, Number(route.wild || 0));
            const stepCost = megaStepCost(c, step ? step.stepIndex : route.stepIndex);
            const speed = (share * wild) / stepCost;
            const preferCurrent = Number(c.index) === Number(save?.adv?.chapter);
            const better = !best || speed > best.speed + 1e-9
              || (Math.abs(speed - best.speed) <= 1e-9 && preferCurrent && !best.preferCurrent);
            if (better) {
              best = {
                speed, preferCurrent, share, wild, stepCost,
                chapter: c.index, chapterName: c.name,
                place: step?.name || route.name, sourcePlace: route.sourceName,
              };
            }
          }
        }
      }
      if (best) {
        return {
          ok: true, kind: "wild", source, chapter: best.chapter, chapterName: best.chapterName,
          place: best.place, sourcePlace: best.sourcePlace, wild: best.wild, share: best.share, stepCost: best.stepCost,
        };
      }
      return { ok: false, reason: sawWeather ? "species" : (sawChapter ? "weather" : "locked") };
    }

    if (item.kind === "chapter") {
      if (Number(source.chapterIndex) > unlocked) return { ok: false, reason: "locked" };
      const c = chapter(Number(source.chapterIndex));
      if (!c) return { ok: false, reason: "locked" };
      const slotMs = Number(DATA.mega?.weatherSlotMs ?? 3_600_000);
      const event = Number(DATA.mega?.chapter?.event ?? 0.075);
      if (!megaBossSlotOpen(item.key, Math.floor(now / slotMs), event)) return { ok: false, reason: "slot" };
      const names = [].concat(source.at || []);
      const step = (c.steps || []).find((s) => names.includes(s.sourceName)) || null;
      if (source.when) {
        const route = step ? (c.routes || []).find((r) => r.sourceName === step.sourceName) : null;
        const weather = route ? currentWeatherForRoute(save, c, route, now, daytimePhaseAt(now)) : null;
        if (weather !== source.when) return { ok: false, reason: "weather" };
      }
      return {
        ok: true, kind: "chapter", source, chapter: c.index, chapterName: c.name, place: step?.name || c.name, sourcePlace: step?.sourceName || "",
        stepCost: megaStepCost(c, step ? step.stepIndex : (c.steps || []).length - 1),
      };
    }

    if (item.kind === "spot") {
      const parsed = megaAtOf(source.at);
      const c = megaCollectChapters(source.at, save, false)[0] || null;
      if (!c) return { ok: false, reason: "locked" };
      const step = megaCollectStep(c, parsed.place, false);
      const base = {
        kind: "spot", source, chapter: c.index, chapterName: c.name, place: step?.name || parsed.place, sourcePlace: parsed.place,
        stepCost: megaStepCost(c, step ? step.stepIndex : (c.steps || []).length - 1),
      };
      // 已在游戏里掷出（等领取）：直接过去把节点走完。
      if (item.status === "pending") return { ok: true, ...base, pending: true };
      if (Number(item.cool) > 0) return { ok: false, reason: "cool", ...base };
      if (source.when && !megaStepWeatherSet(save, c, step, now).has(source.when)) return { ok: false, reason: "weather", ...base };
      const team = (save.team || []).map((uid) => (save.mons || []).find((mon) => String(mon.uid) === String(uid))).filter(Boolean);
      const missing = (source.team || []).filter((id) => !team.some((mon) => megaMonBaseId(mon) === Number(id)));
      const canFind = missing.every((id) => (save.mons || []).some((mon) => megaMonBaseId(mon) === Number(id)));
      if (missing.length && !canFind) return { ok: false, reason: "team", ...base };
      return { ok: true, ...base, missingTeam: missing };
    }
    return { ok: false, reason: "other" };
  }

  // 还要打多少个节点（估算）才能撞到下一个可动手的目标。
  // 只按 left 排序会拿苹果比橘子：定点一次判定要冷却 15 场战斗、野外一条路线要撞到
  // 指定家族才算一次，直接比剩余次数会挑到「看起来只剩 10 次、其实要刷两小时」的石头。
  function megaCollectEffort(entry) {
    const { item, action } = entry;
    if (!action?.ok) return Number.POSITIVE_INFINITY;
    const left = Math.max(1, Number(item.left) || 1);
    const cost = Math.max(1, Number(action.stepCost) || 10);
    if (action.kind === "wild") {
      const perRun = Math.max(1e-6, (Number(action.share) || 0) * Math.max(1, Number(action.wild) || 1));
      return (left / perRun) * cost;
    }
    if (action.kind === "spot") {
      const gap = Number(action.source?.gap ?? DATA.mega?.spotGap ?? 15);
      return left * Math.max(cost, gap);
    }
    if (action.kind === "chapter") return left * cost;
    return left;
  }

  function megaCollectPlan(save, now = Date.now()) {
    const entries = [];
    for (const item of megaDropPredictions(save)) {
      if (item.status === "done") continue;
      entries.push({ item, action: megaCollectAction(save, item, now) });
    }
    for (const entry of entries) entry.effort = megaCollectEffort(entry);
    const pendingRank = (entry) => (entry.item.status === "pending" ? 0 : 1);
    const actionable = entries.filter((entry) => entry.action.ok)
      .sort((a, b) => pendingRank(a) - pendingRank(b)
        || a.effort - b.effort
        || (a.item.left ?? 1e9) - (b.item.left ?? 1e9)
        || String(a.item.name).localeCompare(String(b.item.name), "zh"));
    return { entries, actionable, blocked: entries.filter((entry) => !entry.action.ok) };
  }

  function megaCollectBlockedNote(blocked) {
    const counts = new Map();
    for (const { action } of blocked) {
      const key = action?.reason || "other";
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts.entries()].map(([key, n]) => `${MEGA_COLLECT_LABELS[key] || key} ×${n}`).join(" · ");
  }

  // 章节节点里要打一场才算走完的只有这四类（wild / trainer / gym / static）——
  // item / heal / gift / unlock 游戏自己过，不用出手（见游戏 Ha() 的节点生成）。
  const MEGA_BATTLE_NODES = new Set(["wild", "trainer", "gym", "static"]);

  function megaChapterExhausted(save) {
    const adv = save?.adv || {};
    const nodes = Array.isArray(adv.nodes) ? adv.nodes : [];
    const current = Number.isInteger(adv.node) ? adv.node : -1;
    if (current < 0) return false;
    return !nodes.some((node, index) => index >= current && MEGA_BATTLE_NODES.has(node?.type));
  }

  async function megaCollectTick(save) {
    const now = Date.now();
    if (!regionChampionDone(save, "kalos")) {
      if (runtime.megaNote !== "kalos") {
        runtime.megaNote = "kalos";
        log("超级石收集：还没通关卡洛斯联盟 —— 野外掉落 / 章节首领 / 定点判定都不会触发，先去通关卡洛斯", "error");
      }
      return;
    }
    const plan = megaCollectPlan(save, now);
    const farmable = plan.entries.filter((entry) => entry.action.reason !== "geode");
    if (runtime.megaTargetKey && !farmable.some((entry) => entry.item.key === runtime.megaTargetKey)) {
      log(`超级石收集：${runtime.megaTargetName || runtime.megaTargetKey} 已到手，自动切换下一个目标`);
      runtime.megaTargetKey = "";
      runtime.megaTargetName = "";
    }
    if (!farmable.length) {
      log("超级石收集完成：除了至尊晶洞那几颗，能刷的超级石（普通+异色）都集齐了");
      notifyUser("超级石收集完成", "能刷的超级石都到手了，剩下的要靠至尊晶洞或剧情赠礼。");
      stopMode("超级石已集齐");
      return;
    }
    const adv = save.adv || {};
    const best = plan.actionable[0];
    if (!best) {
      runtime.megaNote = "wait";
      // 定点在冷却：要打满若干场才消。不干等 —— 去那一章接着打，节点走完就重开。
      const cooling = plan.blocked.find((entry) => entry.action.reason === "cool");
      if (cooling) {
        const c = cooling.action;
        runtime.megaWaitNote = `cool:${c.place}`;
        runtime.targetPlan = { mega: true, key: cooling.item.key, name: cooling.item.name, kind: "spot", chapter: c.chapter, chapterName: c.chapterName, place: c.place };
        // `adv.zone` 是本章里游戏自己正在打的关卡（道馆/首领/定点战斗）——人已经在本章，
        // 这时切章会把这一章的进度冲回开头（真机 2026-12-16：原石徽章每 ~2 分钟「已进入」一次、节点却一直在 4 之前）。
        // 只有真的不在本章（或停在了活动/联盟/对战塔）才切章；章节里开打就留给游戏自己走完。
        if (Number(adv.chapter) !== c.chapter || adv.event || adv.league || adv.tower) {
          await exclusive("前往定点冷却章节", () => switchChapter(c.chapter));
          return;
        }
        if (adv.zone) return;
        if (megaChapterExhausted(save)) {
          await exclusive("重玩超级石章节", () => switchChapter(c.chapter, { restart: true, settle: false }));
        }
        return;
      }
      const note = megaCollectBlockedNote(plan.blocked) || "暂时没有能动手的目标";
      if (runtime.megaWaitNote !== note) {
        runtime.megaWaitNote = note;
        log(`超级石收集：暂时动不了（${note}），条件到了自动继续`);
      }
      return;
    }
    runtime.megaWaitNote = "";
    runtime.megaNote = "";
    const { item, action } = best;
    const targetKey = `mega:${item.key}`;
    if (runtime.target !== targetKey) {
      runtime.target = targetKey;
      runtime.megaTargetKey = item.key;
      runtime.megaTargetName = item.name;
      runtime.attempts = 0;
      runtime.megaSpotSig = "";
      log(`超级石收集：下一个目标 ${item.name}（${action.chapterName} · ${action.place}${action.pending ? " · 等领取" : ""}）`);
    }
    runtime.targetPlan = {
      mega: true, key: item.key, name: item.name, kind: item.kind,
      chapter: action.chapter, chapterName: action.chapterName, place: action.place,
    };

    // 定点要求队伍里有特定宝可梦：缺谁就从盒子里挑最高级的补上（其余位置不动）。
    if (action.kind === "spot" && action.missingTeam?.length) {
      const team = (save.team || []).map((uid) => (save.mons || []).find((mon) => String(mon.uid) === String(uid))).filter(Boolean);
      const picks = [];
      for (const id of action.missingTeam) {
        const pool = (save.mons || []).filter((mon) => megaMonBaseId(mon) === Number(id));
        pool.sort((a, b) => Number(b.level || 0) - Number(a.level || 0));
        if (pool[0]) picks.push(pool[0]);
      }
      const uids = [...new Set([...picks.map((mon) => String(mon.uid)), ...team.map((mon) => String(mon.uid))])].slice(0, 6);
      log(`超级石收集：定点要队伍里有 ${action.missingTeam.map((id) => species(id)?.n || id).join(" + ")}，先换上`);
      await exclusive("配置定点超级石队伍", () => configurePreset(4, uids));
      return;
    }

    // 不在目标章节（或停在了活动/联盟/对战塔）→ 先进目标章节；进章会重建节点表，定点判定也跟着触发。
    // 注意**不能**把 `adv.zone` 当成"不在本章"：道馆/首领/定点战斗时它就是非空的，
    // 那时再点地图重进同一章会把节点进度冲回起点 —— 每 ~2 分钟「已进入：原石徽章」循环，
    // 永远走不到 102-103 号道路的野生节点（2026-12-16 真机）。
    if (Number(adv.chapter) !== action.chapter || adv.event || adv.league || adv.tower) {
      await exclusive("前往超级石章节", async () => {
        try {
          await switchChapter(action.chapter);
        } catch (error) {
          noteChapterSwitchBlocked(action.chapter);
          throw error;
        }
      });
      return;
    }
    // 本章里游戏自己正在打关卡（`adv.zone`）→ 让它打完，别抢着重开。
    if (adv.zone) return;

    // 定点：人在本章但这一轮还没掷过（比如刚换完队伍）—— 重开一次把判定打出去；
    // 同一个存档状态只打一次，冷却要等战斗数涨上来。
    if (action.kind === "spot" && !action.pending) {
      const sig = JSON.stringify([item.key, save.mega?.q?.[item.key], save.mega?.qb?.[item.key], save.stats?.battles, (save.team || []).slice()]);
      if (runtime.megaSpotSig === sig) return;
      runtime.megaSpotSig = sig;
      await exclusive("定点判定重开本章", () => switchChapter(action.chapter, { restart: true, settle: false }));
      return;
    }
    // 本章节点走完 → 重玩本章（重建节点、重新掷点）。
    if (megaChapterExhausted(save)) {
      await exclusive("重玩超级石章节", () => switchChapter(action.chapter, { restart: true, settle: false }));
    }
  }

  // 261225.2 · 游戏 v0.6.32 起，同种树果在 buff 没走完时也能再吃一颗补时长：
  // 剩余 ≤ 8h − 5min 就允许（`BUFF_TOPUP=5`），每颗 +60min、封顶 8h（`BUFF_STACK=8`，`BUFF_MIN=60`）。
  // 助手只在「剩余不到一颗的量（≤ 60min）」时才补：每颗都吃满 60 分钟不浪费，
  // 也不会一口气把库存烧到 8h。buff 还在时换另一种会顶掉旧 buff（剩余时长作废），所以补时长只认当前生效的 key。
  function berryUseCandidates(save, now = Number(save.lastTick) || Date.now()) {
    const topupMs = 60 * 60_000;
    const choices = [];
    const enabled = Object.entries(settings.berries).filter(([, config]) => config.enabled);
    const byFamily = new Map();
    for (const [key, config] of enabled) {
      const info = BERRIES[key];
      if (!info) continue;
      const list = byFamily.get(info.family) || [];
      list.push({ key, config, info });
      byFamily.set(info.family, list);
    }

    for (const [family, options] of byFamily) {
      const active = save.buffs?.[family];
      const activeOnCurrentSide = active?.until > now && !(active.side === "from" && save.link?.side === "to");
      let pool = options;
      if (activeOnCurrentSide) {
        if (active.until - now > topupMs) continue;
        pool = options.filter(({ key }) => key === active.key);
      }
      pool.sort((a, b) => Number(b.key === "golden-razz-berry") - Number(a.key === "golden-razz-berry"));
      const choice = pool.find(({ key, config }) => Number(save.items?.[key] || 0) > Number(config.reserve || 0));
      if (choice) choices.push({ ...choice, family });
    }
    return choices;
  }

  // 树果格子查不到时的记账：同一颗树果 10 分钟只记一次。
  // 真机 2026-12-03 的刷屏（12:14:21–12:15:43 每 5 秒一条「已启用兰萨果，但页面没有对应按钮」）
  // 根因是 #bag-panel 只在冒险页才渲染（游戏 `Ln()` 里 `ia() && …`），
  // 助手当时停在地下通道/团体战，格子当然找不到 —— 这不是异常，不该报警。
  //
  // 真机 2026-12-10 又见到一种「半渲染」：别的格子都在、就这一颗不在（背包面板是上一屏留下的
  // 旧 DOM，或者游戏刚在重画）。核对过游戏包：八个树果的 data-k 与助手用的 key 完全一致，
  // 也不是版本问题 —— 就是时机。所以这条按**普通日志**记（不是红字），下一轮自己会好。
  const BERRY_MISSING_WINDOW = 10 * 60_000;

  function noteBerryMissing(key) {
    runtime.berryMissing = runtime.berryMissing || {};
    const now = Date.now();
    const seen = runtime.berryMissing[key];
    if (seen && now - seen.at < BERRY_MISSING_WINDOW) return;
    runtime.berryMissing[key] = { at: now };
    // 面板里连别的格子都没有 = 根本没渲染（不在冒险页），安静跳过。
    if (!document.querySelector("#bag-panel .bag-cell")) return;
    log(`${berryLabel(BERRIES[key])}：背包里有货，但页面没渲染出这个格子，下一轮再试`);
  }

  // 什么时候才自动吃树果：buff 从吃下去那一刻按真实时间走（每种 60 分钟，同种可叠到 8 小时），
  // 刚进游戏停 idle 时吃一颗「捕获率 ×1.25」等于白烧 60 分钟 —— 真机 2026-12-16 08:12:11
  // 「自动使用：蔓莓果」就是刚启动、还没抓任何一只时吃的。
  //   · 自动目标在跑（推图 / 收集 / 神兽 / 协同）→ 正在连续战斗，吃；
  //   · idle：只有游戏里确实在打（战斗 / 待选择 / 联盟 / 塔 / 团体战）才吃；
  //   · 刚进游戏的前 8 秒由 gameUiSettled() 统一拦住，这里不用再计时。
  function berryMomentReady(save) {
    if (runtime.mode && runtime.mode !== "idle") return true;
    return Boolean(save?.adv?.battle || save?.adv?.pending || save?.adv?.league || save?.adv?.tower || save?.adv?.event?.raid);
  }

  async function manageBerries(save) {
    if (Date.now() - runtime.lastBerryCheckAt < 5_000) return;
    runtime.lastBerryCheckAt = Date.now();
    for (const choice of berryUseCandidates(save)) {
      // 背包面板可能是收起的，或者刚切完页还没渲染完 —— 给它一点时间再判死刑。
      const button = await waitFor(
        () => document.querySelector(`#bag-panel .bag-cell[data-k="${choice.key}"]`),
        { label: `${berryLabel(choice.info)}按钮`, timeout: 2_000 },
      ).catch(() => null);
      if (!button) {
        noteBerryMissing(choice.key);
        continue;
      }
      if (button.disabled || button.getAttribute("aria-disabled") === "true") continue;
      const countBefore = Number(save.items?.[choice.key] || 0);
      await pacedClick(button, berryLabel(choice.info));
      await waitFor(() => {
        const current = readSave();
        const buff = activeBuffAt(current, choice.family);
        return Number(current.items?.[choice.key] || 0) < countBefore && buff?.key === choice.key;
      }, { timeout: 5_000, label: language() === "en" ? `${berryLabel(choice.info)} activation` : `${berryLabel(choice.info)}生效` });
      log(language() === "en" ? `Auto-used: ${berryLabel(choice.info)}` : `自动使用：${berryLabel(choice.info)}`);
      break;
    }
  }

  function fifthTeamSignature(save) {
    const team = Number(save.teamSets?.on) === 4 ? save.team : save.teamSets?.list?.[4];
    return (team || []).join("|");
  }

  function detectManualTeamChange(save) {
    if (runtime.targetPlan?.special) return;
    // 已经接管过就别再检测了：`userTeamOverride` 的语义是「本目标不再覆盖阵容」，
    // 一旦为真就该一直成立。少了这一行，signature 在 `save.team` 与 `list[4]`
    // 之间来回切时（换队过程中必然发生）会反复命中，日志被同一条刷满
    // —— 真机 2026-12-05 08:27 一分钟内刷了 12 条。
    if (runtime.userTeamOverride) return;
    if (Date.now() - runtime.lastTeamCheckAt < 1_500 || !runtime.teamPlan || runtime.busy) return;
    runtime.lastTeamCheckAt = Date.now();
    const signature = fifthTeamSignature(save);
    if (runtime.lastTeamSignature && signature && signature !== runtime.lastTeamSignature) {
      runtime.userTeamOverride = true;
      runtime.teamStatus = "用户阵容（本目标不再覆盖）";
      runtime.lastTeamSignature = signature;
      // 换队过程中 signature 一定在变，而 `userTeamOverride` 会被 pushTick
      // 在换目标时清掉 —— 两边一凑就是"同一句话刷满一屏"（08:27 实测一分钟 12 条）。
      // 所以日志单独限流：行为照旧，只是五分钟最多说一次。
      const now = Date.now();
      if (now - Number(runtime.lastOverrideLogAt || 0) > 5 * 60_000) {
        runtime.lastOverrideLogAt = now;
        log("检测到用户修改第五队，本目标改用用户阵容");
      }
    }
  }

  // ── 多标签页互斥（默认关）─────────────────────────────────────────────
  // 两个游戏页共用同一个 origin 的 localStorage 和同一份云存档：两边的游戏主循环
  // 会互相覆盖 lastTick / 队伍 / 进度，助手也各点各的。所以原本做了「各自写心跳、
  // id 大的胜出、另一页让路」。
  //
  // 但真机 2026-12-07 证明这套在**只有一个标签页**时也会自己打起来（残留心跳 / 被浏览器
  // 节流的后台页都会让它误判），代价是任务被反复暂停、日志每 5 分钟刷一次「让路 / 接管」。
  // 用户的话：「我确认就一个标签」「不要这个第二个脚本的节流功能」。
  // 所以改成默认关：只写心跳不读心跳，任何情况下都不暂停、不让路。真要开两个页面时再手动打开。
  const TAB_KEY = "pca.active-tab";
  const TAB_ID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  function tabGuard() {
    const now = Date.now();
    if (!settings.multiTabGuard) {
      // 关着的时候连读都不读 —— 读出来的任何东西都只会被误判成「另一个页面」。
      runtime.tabYield = null;
      try {
        localStorage.setItem(TAB_KEY, JSON.stringify({ id: TAB_ID, at: now, version: VERSION, mode: runtime.mode }));
      } catch { /* 隐身模式可能写不进去，忽略 */ }
      return;
    }
    let other = null;
    try { other = JSON.parse(localStorage.getItem(TAB_KEY) || "null"); } catch { other = null; }
    const otherAge = other ? now - Number(other.at || 0) : Infinity;
    const alive = Boolean(other && other.id && other.id !== TAB_ID && otherAge < 9000);
    if (alive && String(other.id) > TAB_ID) {
      if (runtime.tabYield !== other.id) {
        runtime.tabYield = other.id;
        log(`另一个游戏页也在跑同一份存档（${String(other.id).slice(0, 6)} · v${other.version || "?"} · ${Math.round(otherAge / 1000)} 秒前还有心跳），本页自动让路`, "error");
        notifyUser("检测到另一个游戏页", "同一份存档被两个页面同时推进，本页已自动暂停。关掉其中一个页面即可恢复。");
        if (runtime.mode !== "idle") runtime.paused = true;
        renderStatus();
      }
      // 让路期间**不写心跳**：写了会把自己 id 盖在对方记录上，两边就会来回刷「让路 / 接管」。
      return;
    }
    if (runtime.tabYield) {
      runtime.tabYield = null;
      log("另一个游戏页已经不在了，本页重新接管");
      renderStatus();
    }
    try {
      localStorage.setItem(TAB_KEY, JSON.stringify({ id: TAB_ID, at: now, version: VERSION, mode: runtime.mode }));
    } catch { /* 隐身模式可能写不进去，忽略 */ }
  }

  async function tick() {
    runtime.tickId = (runtime.tickId || 0) + 1;
    // 挂机守护排在最前面：崩溃页上后面每一步都是白跑；失联过久时游戏状态早就错位了。
    if (watchdogTick()) return;
    // 多页互斥排在最前面：让路页一根手指头都不许动，否则两页就是在抢同一个存档。
    tabGuard();
    if (runtime.tabYield) {
      renderStatus();
      return;
    }
    if (runtime.busy) {
      // 游戏自己的「有新版本」窗口比什么都优先 —— 它在的时候下一步动作只会超时。
      if (await acceptGameUpdate()) {
        renderStatus();
        return;
      }
      // 「选一只」的礼物同样优先：忙着的那个动作隔着一层选择界面只会等到超时。
      if (await giftChoiceTick({ force: true })) {
        renderStatus();
        return;
      }
      // 全屏过场压在所有东西上面 —— 忙着也要先点掉。
      // 真机 2026-12-04：进化层弹出时正在换伙伴，那一步去等「宝可梦详情」，
      // 隔着遮罩必然 15 秒超时；超时后再来一次、再超时，日志一片空白，
      // 看起来就是"助手死了"。这里先处理过场，把路让开。
      if (await tapThroughFx({ force: true })) {
        renderStatus();
        return;
      }
      // 图鉴卡 / 结算卡同样压在忙着的动作上面：点掉它，那个 await 才等得到页面。
      if (await dismissIdleModal()) {
        renderStatus();
        return;
      }
      renderStatus();
      return;
    }
    try {
      // 丢档 / 花宝石这种确认框，一个手指头都不许碰 —— 排在所有自动动作最前面
      // （连标题页、欢迎回来都排在后面），占住这一 tick，等用户自己选。
      const danger = dangerModal();
      if (danger) {
        warnDangerModal(danger);
        renderStatus();
        return;
      }
      // 游戏自己的「有新版本」窗口：点一下等于游戏自己存盘 + 刷新，不点整页就卡在这儿。
      if (await acceptGameUpdate()) {
        renderStatus();
        return;
      }
      // 标题页 / 「欢迎回来」这两种状态都还没有可用的存档，readSave 会直接抛错，
      // 所以必须排在最前面处理掉。
      if (await recoverFromTitleScreen()) {
        renderStatus();
        return;
      }
      if (await dismissWelcomeBack()) {
        renderStatus();
        return;
      }
      // 全屏结算层压在所有东西上面，底下的自动任务点不到也看不见。
      // 排在 readSave 之前：这层还在的时候，后面那些按存档推演的动作全是白跑。
      // 礼物选择要单独走（选球 + 等 pointerdown），排在通用过场之前。
      if (await giftChoiceTick()) {
        renderStatus();
        return;
      }
      if (await tapThroughFx()) {
        renderStatus();
        return;
      }
      // 普通弹窗（图鉴卡 / 结算卡 / 通用 modal）没人管就会一直挡着，先关掉再往下走。
      if (await dismissIdleModal()) {
        renderStatus();
        return;
      }
      if (runtime.manualFixedTeam || nativeFixedEditor()) {
        await finishManualFixedTeam();
        renderStatus();
        return;
      }
      const save = readSave();

      // 刚刷新 / 刚进游戏：导航与主屏还没挂完（或刚挂上还在动）就先别抢着跑自动任务。
      // 真机 2026-12-16 18:49:17：助手刚加载就去点培育屋 / 地下通道 →「找不到入口」，
      // diagnostic 直接把助手安全暂停了。这里安静等界面就绪 + 静置 8 秒再放行。
      if (!gameUiSettled()) {
        runtime.autoSkip = t("autoWaitUi");
        renderStatus();
        return;
      }

      // 游戏自己的心跳停了（存档 lastTick 三分钟没动、冒险页还在前台）→ 整局冻结，
      // 只有刷新能救。走 watchdogReload 那本账（十分钟最多三次，超了停手 + 通知）。
      if (gameHeartbeatStalled(save)) return;

      // 游戏换了构建号 → 刷新页面拿新代码。战斗中先不打岔，等这一场结束。
      const changed = buildChanged();
      if (changed) {
        // 这次换包是「有新版本」窗口那一颗按钮造成的：页面已经是新包了，别再刷第二遍
        // （不认这一条的话，刷新后会被自己的 60 秒阈值判成「刚刷过」并记一条 error）。
        const selfReloaded = Number(sessionStorage.getItem(GAME_RELOAD_KEY) || 0);
        if (selfReloaded && Date.now() - selfReloaded < 180_000) {
          try { sessionStorage.removeItem(GAME_RELOAD_KEY); } catch { /* 忽略 */ }
          settings.gameBuild = changed.to;
          saveSettings();
          log(`已换到游戏新版本 ${changed.from} → ${changed.to}`);
        } else if (runtime.busy || save.adv?.battle || save.adv?.pending) {
          runtime.autoSkip = `游戏已更新到 ${changed.to}，这场打完就刷新`;
        } else {
          // 一分钟内已经刷过一次就不再刷，防止 CDN 缓存把旧包发回来时无限循环。
          const lastReload = Number(sessionStorage.getItem("pca.reloadAt") || 0);
          if (Date.now() - lastReload < 60_000) {
            settings.gameBuild = changed.to;
            saveSettings();
            log(`游戏更新到 ${changed.to}，但一分钟内刚刷过，先按旧页面继续`, "error");
          } else {
            settings.gameBuild = changed.to;
            saveSettings();
            sessionStorage.setItem("pca.reloadAt", String(Date.now()));
            log(`游戏更新：${changed.from} → ${changed.to}，刷新页面`, "info");
            setTimeout(() => location.reload(), 900);
            return;
          }
        }
      }

      if (await resumeLastSession()) {
        renderStatus();
        return;
      }
      // 每日地下 / 培育屋先跑：它只切视图，和"每日团体战进行中"不冲突，
      // 放在 raid 早退之前，否则活跃的团体战会让它整天轮不到。
      if (!runtime.paused && !runtime.error && await manageDailyAuto(save)) {
        renderStatus();
        return;
      }
      if (save.adv?.event?.raid) {
        runtime.dailyRaidActiveRegion = save.adv.event.reg || null;
        // 异色打得慢是常态：这里只喂进度看门狗，不判超时（判超时的是"十分钟没动"）。
        noteRaidProgress(save, Date.now(), raidCardGauge());
        renderStatus();
        return;
      }
      // 收尾：那一屏没了（抓到 / 放了 / 换天了）→ 把这一场的计数打出来，再清空。
      if (runtime.raidProgress) {
        log(`异色团体战结束：${raidSummaryText(runtime.raidProgress)}`);
      }
      runtime.raidProgress = null;
      runtime.raidProgressKey = "";
      runtime.raidProgressAt = 0;
      runtime.raidStuckLogged = "";
      if (!settings.prioritizeDailyRaid) runtime.dailyRaidActiveRegion = null;
      const fixedZone = save.adv.zone && DATA.specialZones.some((zone) => zone.id === Number(save.adv.zone.id));
      if (fixedZone && document.querySelector("#screen-map.active")) {
        renderStatus();
        return;
      }
      const independentZone = fixedZone || runtime.independentRun;
      if (!runtime.paused && !runtime.error && runtime.mode !== "idle" && !independentZone && await prioritizeDailyRaid(save)) {
        renderStatus();
        return;
      }
      if (!runtime.paused && !runtime.error && !independentZone && await manageBuddy(save)) {
        renderStatus();
        return;
      }
      if (!runtime.paused && !runtime.error && berryMomentReady(save)) await manageBerries(save);
      // 任务队列的单项预算到点：收掉当前任务，指针挪到下一项（下一拍 idle 分支会启动它）。
      if (!runtime.paused && !runtime.error && taskQueueBudgetTick()) {
        renderStatus();
        return;
      }
      if (runtime.mode === "idle" || runtime.paused) {
        if (runtime.mode === "idle" && !runtime.paused && !runtime.error && taskQueueTick()) {
          renderStatus();
          return;
        }
        renderStatus();
        return;
      }
      const current = readSave();
      const active = !current.adv.zone?.elite && !current.adv.zone?.riddle ? Number(current.adv.zone?.id) : 0;
      if (active && (["roaming", "combined"].includes(runtime.mode) || runtime.targetPlan?.special)) {
        observeFixedFight(current, specialPlansForSpecies(current, active)[0]);
      }
      observeBattle(current);
      detectManualTeamChange(current);
      if (await continueIndependentCondition(current)) {
        renderStatus();
        return;
      }
      // 联盟 / 对战塔是游戏自己的 Aventure 在推，助手只在外面等。
      // 这段可能一静十几分钟 —— 不说一声，面板上看着就像卡死了。
      // 顺便报真实章节名：联盟期间「目标/位置」恒显示联盟入口那一章，看不出打到第几个。
      //
      // 糖果挑战也走这同一套 `adv.tower`，只是 `kind: "candy"`（真机 2026-12-05
      // `adv.tower = {back: 68, kind: "candy"}`）。原来一律按「对战塔 + 当前章节」写，
      // 于是用户看到的是「在对战塔里…当前 甲虫徽章」—— 明明在跑糖果，日志却在说别的章节，
      // 这也是「为啥糖果没跑」里最容易被误读的一条。按 kind 分开说，并报真实层数。
      if (current.adv.league || current.adv.tower) {
        const candyTower = current.adv.tower?.kind === "candy";
        const inside = chapter(Number(current.adv.chapter))?.name || `章节${current.adv.chapter}`;
        const where = current.adv.league ? "联盟" : (candyTower ? "糖果挑战" : "对战塔");
        if (runtime.sideNote !== inside) {
          runtime.sideNote = inside;
          log(candyTower
            ? `在糖果挑战里由游戏自动推进（第 ${Math.max(1, Number(current.candy?.run?.floor) || 1)} 层），助手先不插手；跑完自动接着推图 / 收集`
            : `在${where}里由游戏自动推进（当前 ${inside}），助手先不插手；打完后自动接着推`);
        }
        renderStatus();
        return;
      }
      runtime.sideNote = "";
      // 每日优先期间目标让开：糖果挑战 / 团体战 / 方块页和推图用的是同一块屏幕，
      // 而且推图只要还在推进，`adv.battle` 就几乎恒为真，糖果连按钮都点不了。
      // 这里连"漂到别的页面就切回去"也一并跳过 —— 那个切回会把我们刚打开的每日页面拽走。
      if (runtime.dailyHold) {
        renderStatus();
        return;
      }
      // 存档说有战斗/进度等着继续，人却停在团体战、队伍、图鉴这些页面 —— 先切回去。
      // 排在下面那个早退之前：早退只看存档，会把它当成"正在打"，一卡就是一辈子。
      // 存档里没写 battle/pending 也可能漂丢（游戏反复回血时 zone.id 一直在变，
      // `adventureStalled` 永远攒不满四分钟），所以判据换成 strandedAdventure。
      if (strandedAdventure(current)) {
        const tab = document.querySelector(ADVENTURE_TAB);
        if (tab) {
          let back = false;
          try {
            back = await exclusive("回到战斗界面", async () => {
              await pacedClick(tab, "战斗界面");
              await waitFor(() => document.querySelector("#screen-adventure.active"), { label: "战斗界面", timeout: 4_000 });
            });
          } catch (error) {
            log(`切回战斗界面失败：${error.message}`, "error");
          }
          if (back) {
            runtime.awaySince = 0;
            log("页面漂到了别的界面，推图没法推进 —— 已切回战斗界面");
          }
          renderStatus();
          return;
        }
      }
      if (current.adv.battle || current.adv.pending || current.adv.zone?.riddle || current.adv.zone?.elite) {
        renderStatus();
        return;
      }
      // 推进之前先确认自己在战斗页 —— 停在队伍/图鉴页时游戏根本不走，
      // 助手又以为"没变化"，两边一起等。只在"进度四分钟没动"时才怀疑，平时不碰。
      if (await backToAdventure(current)) {
        renderStatus();
        return;
      }
      if (runtime.mode === "push") await pushTick(current);
      else if (runtime.mode === "collect") await collectTick(current, { trackRoamers: false, collectMissing: true });
      else if (runtime.mode === "roaming") await collectTick(current, { trackRoamers: true, collectMissing: false });
      else if (runtime.mode === "combined") await collectTick(current, { trackRoamers: true, collectMissing: true });
      else if (runtime.mode === "mega") await megaCollectTick(current);
      else if (runtime.mode === "hunt") {
        // 追捕队列：按队列顺序当优先目标（planPriority 把队列排最前），全抓到就自动收工。
        if (!huntPendingIds(current).length) {
          if (runtime.huntLastDone !== "cleared") { runtime.huntLastDone = "cleared"; stopMode(t("huntDoneAll")); }
        } else {
          await collectTick(current, { trackRoamers: false, collectMissing: true });
        }
      }
      renderStatus();
    } catch (error) {
      diagnostic("主循环", error);
    }
  }

  function startMode(mode) {
    // 让路状态下不许启动：另一个页面在跑同一份存档，两边一起点只会互相覆盖。
    if (runtime.tabYield) {
      log("另一个游戏页正在跑，本页已让路 —— 关掉其中一个页面再启动", "error");
      renderStatus();
      return;
    }
    const compatibility = validateCompatibility();
    if (!compatibility.ok) {
      diagnostic("兼容性检查", new Error(`缺少页面节点：${compatibility.missing.join(", ")}`));
      return;
    }
    if (!compatibility.verified) {
      log(`游戏版本${compatibility.build}尚未验证；关键页面结构正常，继续运行并保留结构安全检查`);
    }
    if (mode === "hunt") {
      let pending = null;
      try { pending = huntPendingIds(readSave()).length; } catch { pending = null; }
      if (pending === 0) {
        log(t("huntEmptyStart"), "error");
        renderStatus();
        return;
      }
    }
    runtime.mode = mode;
    runtime.specialFight = null;
    runtime.huntLastDone = "";
    runtime.roamGuard = null;
    if (mode === "roaming") {
      try { runtime.roamGuard = { chapter: Number(readSave().adv?.chapter) }; } catch { runtime.roamGuard = { chapter: null }; }
    }
    runtime.independentBlocks.clear();
    runtime.pushRegion = mode === "push" ? currentRegion(readSave()) : null;
    runtime.paused = false;
    runtime.target = null;
    runtime.targetPlan = null;
    runtime.collectionQueue = [];
    runtime.collectionQueueSignature = "";
    // 推图卡关的临时补员：只有 guideStuckFallback 带着 pending 标记进来的 collect 才保留；
    // 玩家自己点「普通图鉴收集」或任何别的模式进来，一律清掉，不替人做主。
    runtime.guideSupplement = mode === "collect" && runtime.guideSupplementPending ? runtime.guideSupplementPending : null;
    runtime.guideSupplementPending = null;
    runtime.guideSupplementPlan = null;
    runtime.waitingPlan = null;
    runtime.teamPlan = null;
    runtime.chapterReset = null;
    runtime.userTeamOverride = false;
    runtime.error = null;
    runtime.attempts = 0;
    runtime.megaTargetKey = "";
    runtime.megaTargetName = "";
    runtime.megaNote = "";
    runtime.megaWaitNote = "";
    runtime.megaSpotSig = "";
    localStorage.setItem(SESSION_KEY, JSON.stringify({ mode, running: true, at: Date.now() }));
    const labels = {
      push: "推图模式",
      collect: "普通图鉴收集",
      roaming: "神兽收集",
      combined: "普通图鉴与神兽协同收集",
      mega: "收集超级石",
      hunt: "追捕队列",
    };
    log(`${labels[mode] || mode}已启动`);
    tick();
  }

  function pauseMode() {
    if (runtime.mode === "idle") return;
    runtime.paused = !runtime.paused;
    log(runtime.paused ? "任务已暂停" : "任务已继续");
    renderStatus();
  }

  function stopMode(reason = "") {
    // 停掉的是哪条线，日志里得写清楚 —— 原来一律写「自动任务已停止」，
    // 跟「收集跑完了」在日志里分不出来（真机 2026-12-05 08:48 用户就是这么问的）。
    // reason：助手自己收工时写原因（「本地区已通关」），留空才是人点的「停止」。
    const stopped = {
      push: "推图", collect: "普通图鉴收集", roaming: "神兽收集", combined: "协同收集", mega: "超级石收集", hunt: "追捕队列",
    }[runtime.mode] || "";
    runtime.mode = "idle";
    runtime.roamGuard = null;
    runtime.specialFight = null;
    runtime.manualFixedTeam = null;
    runtime.paused = false;
    runtime.target = null;
    runtime.targetPlan = null;
    runtime.teamPlan = null;
    runtime.chapterReset = null;
    runtime.userTeamOverride = false;
    runtime.guideSupplement = null;
    runtime.guideSupplementPending = null;
    runtime.guideSupplementPlan = null;
    runtime.collectionQueue = [];
    runtime.collectionQueueSignature = "";
    runtime.waitingPlan = null;
    runtime.expectedChapter = null;
    runtime.pushRegion = null;
    runtime.megaTargetKey = "";
    runtime.megaTargetName = "";
    runtime.megaNote = "";
    runtime.megaWaitNote = "";
    runtime.megaSpotSig = "";
    localStorage.setItem(SESSION_KEY, JSON.stringify({ mode: "idle", running: false, at: Date.now() }));
    // 任务队列：人点的「停止」只暂停队列，自动收工才让指针往前走（见 taskQueueHandleStop）。
    taskQueueHandleStop(reason);
    // 「点了「停止」」只该用在人来点的时候。助手自己收工（比如本地区通关）要把原因写在括号里，
    // 否则日志看起来就像有人偷偷按了按钮 —— 用户 2026-12-07 就是被这句问住的。
    log(stopped ? `${stopped}已停止（${reason || "点了「停止」"}）` : "自动任务已停止");
    renderStatus();
  }

  async function copyTeam() {
    const source = Number(document.querySelector("#pca-copy-from")?.value);
    const destination = Number(document.querySelector("#pca-copy-to")?.value);
    if (source === destination) return alert("来源和目标不能相同");
    await openScreen("team");
    const save = readSave();
    const uids = save.teamSets?.list?.[source] || [];
    if (!uids.length) return alert(`队伍${source + 1}为空`);
    const target = save.teamSets?.list?.[destination] || [];
    const names = uids.map((uid) => {
      const mon = save.mons.find((item) => item.uid === uid);
      return species(mon?.id)?.n || "?";
    });
    if (target.length && !confirm(`队伍${destination + 1}非空，确定覆盖为：\n${names.join("、")}`)) return;
    await exclusive("复制队伍", () => configurePreset(destination, uids));
    log(`已将队伍${source + 1}复制到队伍${destination + 1}`);
  }

  function roamingPriorityIds() {
    return [
      ...settings.roamingPriority.filter((id) => ROAMING_LEGENDARIES.includes(id)),
      ...ROAMING_LEGENDARIES.filter((id) => !settings.roamingPriority.includes(id)),
    ];
  }

  function roamingPriorityHtml() {
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    const now = Date.now();
    return roamingPriorityIds().map((id, index, ids) => {
      const meta = species(id);
      const state = save?.roam?.at?.[id] || {};
      const roamingChapter = state.ch ?? state.chapter;
      const until = state.until ?? state.at ?? 0;
      const group = ROAMING_GROUPS.find(({ ids }) => ids.includes(id));
      let status = t("notAppeared");
      if (save && roamingCaughtStatus(save, id).caught) status = t("caught");
      else if (save && !group.regions.some((region) => regionInCollectionScope(save, region))) status = t("specialOutsideScope");
      else if (save && !save.adv.badges?.includes(group.unlock)) {
        status = language() === "en" ? `Defeat the ${t(group.regions[0])} League` : `先通过${t(group.regions[0])}联盟`;
      }
      else if (Number.isInteger(roamingChapter) && until > now) {
        status = `${t("appearing")} · ${chapter(roamingChapter)?.name || `#${roamingChapter}`} · ${Math.ceil((until - now) / 60_000)} ${t("minutes")}`;
      }
      return `<div class="pca-priority-item"><b>${index + 1}. #${String(id).padStart(3, "0")} ${escapeHtml(meta?.n || id)}</b><span>${escapeHtml(status)}</span><button class="pca-btn" type="button" data-act="roam-up" data-roamer="${id}" ${index === 0 ? "disabled" : ""} aria-label="${t("moveUp")} ${escapeHtml(meta?.n || id)}">↑</button><button class="pca-btn" type="button" data-act="roam-down" data-roamer="${id}" ${index === ids.length - 1 ? "disabled" : ""} aria-label="${t("moveDown")} ${escapeHtml(meta?.n || id)}">↓</button></div>`;
    }).join("");
  }

  function renderRoamingPriority() {
    const root = document.querySelector("#pca-roaming-priority");
    if (root) root.innerHTML = roamingPriorityHtml();
    const fixed = document.querySelector("#pca-fixed-legendaries");
    if (fixed) {
      try { fixed.innerHTML = fixedLegendaryListHtml(readSave()); } catch { /* 游戏未就绪 */ }
    }
  }

  function moveRoamingPriority(id, offset) {
    const ids = roamingPriorityIds();
    const from = ids.indexOf(id);
    const to = from + offset;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    settings.roamingPriority = ids;
    saveSettings();
    renderRoamingPriority();
    log(`徘徊神兽优先级：${ids.map((item) => species(item)?.n || item).join(" → ")}`);
  }

  function resolveManualTarget(token) {
    const raw = String(token || "").trim().replace(/^#/, "").replace(/^NO\.?/i, "");
    if (/^\d+$/.test(raw)) return Number(raw);
    const normalized = raw.toUpperCase().replace(/[\s_-]+/g, "");
    const entry = Object.entries(DATA.species).find(([, meta]) => (
      String(meta.d || "").toUpperCase().replace(/[\s_-]+/g, "") === normalized
      || String(meta.n || "").toUpperCase().replace(/[\s_-]+/g, "") === normalized
    ));
    return entry ? Number(entry[0]) : null;
  }

  function manualTargetsInputValue() {
    return settings.manualTargets.map(speciesDisplayNumber).join(",");
  }

  function manualTargetPreviewHtml(value) {
    const tokens = String(value || "").split(/[，,\s]+/).filter(Boolean);
    if (!tokens.length) return t("targetPrompt");
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    return tokens.map((token) => {
      const id = resolveManualTarget(token);
      const meta = species(id);
      if (!meta) return `<span class="pca-target invalid">${escapeHtml(token)}: ${t("unknownPokemon")}</span>`;
      const labels = [`#${speciesDisplayNumber(id)} ${meta.n}`];
      let state = t("available");
      let className = "valid";
      if (ROAMING_LEGENDARIES.includes(id)) {
        state = t("managedRoamer");
        className = "warn";
      } else if (save && isCaught(save, id)) {
        state = t("caughtSkip");
        className = "warn";
      } else if (save) {
        const special = specialTargetStatus(save, id);
        if (special) {
          state = `${t("specialLocation")}：${special.special.zone} · ${special.open ? t("available") : special.reason}`;
          className = special.open ? "valid" : "warn";
        } else if (!plansForSpecies(save, id).length) {
          if (potentialWildTarget(save, id)) {
            const waiting = nextConditionalPlan(save, 168, [id]);
            state = waiting
              ? `${t("waitingCondition")}：${waiting.chapterName} · ${new Date(waiting.availableAt).toLocaleString()}`
              : t("waitingCondition");
          } else if (potentialWildTarget(save, id, { includeStoryLocked: true })) {
            const locked = storyLockedChapterForSpecies(save, id);
            state = `${t("storyLocked")}：${locked?.name || "—"}`;
          } else {
            state = t("noWildPlace");
          }
          className = "warn";
        } else if (meta.g || meta.m) {
          state = t("legendaryWild");
        }
      } else if (meta.g || meta.m) {
        state = t("legendaryWild");
      }
      return `<span class="pca-target ${className}">${escapeHtml(labels[0])}<small>${escapeHtml(state)}</small></span>`;
    }).join("");
  }

  function renderManualTargetPreview(value = document.querySelector("#pca-manual-targets")?.value) {
    const root = document.querySelector("#pca-manual-target-preview");
    if (root) root.innerHTML = manualTargetPreviewHtml(value);
  }

  function getCandidatePoolDraft() {
    if (!candidatePoolDraft) {
      const saved = normalizeCandidatePool(settings.candidatePool);
      candidatePoolDraft = { ...saved, uids: [...saved.uids], query: "", onlyEligible: true };
    }
    return candidatePoolDraft;
  }

  function candidatePoolRows(save, draft = getCandidatePoolDraft()) {
    const query = String(draft.query || "").normalize("NFKC").toLocaleLowerCase();
    const selected = new Set(draft.uids.map(String));
    return (save.mons || [])
      .filter((mon) => mon?.uid && species(mon.id) && mon.level > 0)
      .map((mon) => ({
        mon,
        uid: String(mon.uid),
        name: species(mon.id).n,
        number: speciesDisplayNumber(mon.id),
        power: combinedStatValue(mon),
        note: combinedStatNote(mon),
        eligible: isMonAvailableInCurrentRegion(save, mon),
        checked: selected.has(String(mon.uid)),
      }))
      .filter((row) => row.power + 1e-9 >= draft.minPower
        && (!draft.onlyEligible || row.eligible)
        && (!query || `${row.name} ${row.number} ${row.mon.id}`.normalize("NFKC").toLocaleLowerCase().includes(query)))
      .sort((a, b) => b.power - a.power || b.mon.level - a.mon.level || a.mon.id - b.mon.id);
  }

  function renderCandidatePool() {
    const list = document.querySelector("#pca-training-list");
    const summary = document.querySelector("#pca-training-summary");
    const active = document.querySelector("#pca-training-active");
    if (!list || !summary || !active) return;
    let save;
    try {
      save = readSave();
    } catch {
      list.innerHTML = `<div class="pca-note">${escapeHtml(t("trainingNoSave"))}</div>`;
      summary.textContent = "";
      active.textContent = t("trainingDisabled");
      return;
    }
    const draft = getCandidatePoolDraft();
    const rows = candidatePoolRows(save, draft);
    list.innerHTML = rows.length ? rows.map((row) => `<label class="pca-training-mon${row.eligible ? "" : " unavailable"}"><input type="checkbox" data-candidate-uid="${escapeHtml(row.uid)}" ${row.checked ? "checked" : ""}><span><b>${row.mon.shiny ? "★ " : ""}${escapeHtml(row.name)}</b><small>#${escapeHtml(row.number)} · Lv.${row.mon.level} · ${language() === "en" ? "combined" : "综合能力"} ${row.power}<br>${escapeHtml(row.note)}${row.eligible ? "" : `<br>${language() === "en" ? "Unavailable in current region" : "当前地区不可出战"}`}</small></span></label>`).join("") : `<div class="pca-note">${language() === "en" ? "No members match these filters." : "没有符合当前筛选条件的宝可梦。"}</div>`;
    const selected = draft.uids.length;
    const preferred = preferredTeamCandidates(save, { ...draft, enabled: true });
    const eligible = preferred.length;
    const distinct = new Set(preferred.map(teamIdentity)).size;
    summary.textContent = language() === "en"
      ? `${rows.length} shown · ${selected} selected · ${eligible} currently eligible (${distinct} distinct)${draft.enabled && distinct < 6 ? " · remaining slots are filled from other usable Pokemon" : ""}`
      : `显示${rows.length}只 · 已选${selected}只 · 当前合格${eligible}只（${distinct}种）${draft.enabled && distinct < 6 ? " · 其余位置从其他可出战宝可梦补足" : ""}`;
    const saved = normalizeCandidatePool(settings.candidatePool);
    active.textContent = saved.enabled
      ? (language() === "en" ? `Active: prefer ${saved.uids.length} checked individuals with combined stat value ≥ ${saved.minPower}.` : `当前生效：优先使用已保存的${saved.uids.length}只个体，综合能力值 ≥ ${saved.minPower}。`)
      : t("trainingDisabled");
  }

  function candidatePoolSelectionAction(action) {
    const save = readSave();
    const draft = getCandidatePoolDraft();
    if (action === "training-reset") {
      const saved = normalizeCandidatePool(settings.candidatePool);
      candidatePoolDraft = { ...saved, uids: [...saved.uids], query: "", onlyEligible: true };
    } else if (action === "training-clear") draft.uids = [];
    else if (action === "training-visible") draft.uids = [...new Set([...draft.uids, ...candidatePoolRows(save, draft).map((row) => row.uid)])];
    else if (action === "training-team") draft.uids = [...new Set([...draft.uids, ...(save.team || []).map(String)])];
    renderCandidatePool();
  }

  function saveCandidatePool() {
    if (runtime.busy) {
      log(language() === "en" ? "Wait for the current team operation before saving the candidate pool." : "正在配队，请等待当前操作结束后再保存候选池");
      return false;
    }
    settings.candidatePool = normalizeCandidatePool(getCandidatePoolDraft());
    candidatePoolDraft = { ...settings.candidatePool, uids: [...settings.candidatePool.uids], query: "", onlyEligible: true };
    saveSettings();
    runtime.teamPlan = null;
    runtime.userTeamOverride = false;
    runtime.failureTeams.clear();
    runtime.deathSeries.clear();
    log(settings.candidatePool.enabled
      ? (language() === "en" ? `Saved ${settings.candidatePool.uids.length} training candidates.` : `已保存培养候选池：${settings.candidatePool.uids.length}只个体`)
      : (language() === "en" ? "Candidate pool disabled." : "已关闭培养候选池限制"));
    renderCandidatePool();
    return true;
  }

  // ───────────────────────── 培育屋蛋闪预测 ─────────────────────────
  // 逻辑对齐游戏原生实现（app bundle 内的 or() / ao() / wo() / qo()）：
  //   哈希：qo(`${trainer.since}:${trainer.id}|egg|${k}|${offset}`)
  //   亲本：candidates[floor(roll(k, 1) * candidates.length)]，只从"可产蛋成员"里取
  //   闪光：roll(k, 0) < max(亲本闪光 ? 1/16 : 0, 1/512) × (靛莓果 ? 2 : 1)
  // 只读存档，不写任何字段。

  const EGG_RULES = {
    shinyRate: 1 / 512,
    shinyParentRate: 1 / 16,
    shinyBerryMult: 2,
    dittoId: 132,
    // 换包核对（bd2af65dff，2026-12-08）：NO_EGG 多了 707 钥圈儿
    //   [137,442,479,47901,47902,47903,47904,47905,556,707] / LAYS {490:489,489:489} 未变
    noEgg: [137, 442, 479, 47901, 47902, 47903, 47904, 47905, 556, 707],
    // 游戏 LAYS:{490:489,489:489}：传说档但能产蛋的两个例外
    laysException: [489, 490],
    eggGoalMs: 240 * 60 * 1000,
    maxShinyCharges: 4,
  };

  let eggEvolutionIndex = null;

  function eggEvolution() {
    if (eggEvolutionIndex) return eggEvolutionIndex;
    const parentOf = new Map();
    for (const [from, list] of Object.entries(DATA.evolutions || {})) {
      for (const option of list || []) {
        const to = Number(option?.to);
        if (Number.isFinite(to) && !parentOf.has(to)) parentOf.set(to, Number(from));
      }
    }
    eggEvolutionIndex = { parentOf };
    return eggEvolutionIndex;
  }

  function eggStage(id) {
    const { parentOf } = eggEvolution();
    let current = Number(id);
    let stage = 1;
    for (let guard = 0; guard < 6 && parentOf.has(current); guard += 1) {
      current = parentOf.get(current);
      stage += 1;
    }
    return stage;
  }

  function eggHash(text) {
    let a = 1779033703 ^ ((24348 << 16) | 41597);
    let b = 3144134277 ^ ((15337 << 16) | 49222);
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)) / 9007199254740992;
  }

  function eggRoll(save, k, offset = 0) {
    return eggHash(`${save?.trainer?.since ?? ""}:${save?.trainer?.id ?? ""}|egg|${k}|${offset}`);
  }

  function pensionEggRate(shinyParent, berry) {
    const base = Math.max(shinyParent ? EGG_RULES.shinyParentRate : 0, EGG_RULES.shinyRate);
    return Math.min(1, base * (berry ? EGG_RULES.shinyBerryMult : 1));
  }

  // 这个函数每 tick 要被调好几次（清单、计划、预测），每次都要遍历全部 resident。
  // 720 多只 × 每 900ms × 3~5 次 = 肉眼可见的掉帧，所以按 tick 缓存一次结果。
  function pensionResidents(save) {
    const list = Array.isArray(save?.pension?.mons) ? save.pension.mons : [];
    // 测试是把这个函数单独拎出来跑的，那里没有 runtime，所以缓存要能整段跳过。
    const store = typeof runtime === "object" && runtime ? runtime : null;
    const cacheKey = store
      ? [store.tickId || 0, list.length,
        save?.pension?.eggs?.length || 0, save?.pension?.bx || 0, save?.adv?.chapter || 0].join("|")
      : "";
    if (cacheKey && store.resCache?.key === cacheKey) return store.resCache.value;
    const value = list.map((entry, index) => {
      const mon = entry?.mon || entry || {};
      const id = Number(mon.id);
      const stage = eggStage(id);
      const isDitto = id === EGG_RULES.dittoId;
      const baseId = id > 10000 ? Math.floor(id / 100) : id;
      const noEgg = Boolean(mon.noEgg)
        || EGG_RULES.noEgg.includes(id)
        || EGG_RULES.noEgg.includes(baseId);
      // 游戏的原判据是 wa(物种) < 3 —— wa 是"稀有度档"，不是进化阶数。
      // 也就是：传说/幻兽不能产蛋，三阶进化体照常能产（妙蛙花、烈咬陆鲨都行）。
      // 只有玛纳霏 / 霏欧纳是例外，靠 LAYS 表硬开门。
      const flags = species(id) || {};
      const lucky = EGG_RULES.laysException.includes(baseId);
      return {
        index,
        id,
        name: flags.n || String(id),
        shiny: Boolean(mon.shiny),
        isDitto,
        stage,
        noEgg,
        // 特别个体（SPECIALS，如圣诞皮卡丘）在游戏里 `unique:true` → 稀有度档 4，同样不产蛋。
        lays: !isDitto && !noEgg && (lucky || (!flags.g && !flags.m && !flags.unique)),
      };
    });
    if (cacheKey) store.resCache = { key: cacheKey, value };
    return value;
  }

  function pensionLaid(save) {
    if (Number.isFinite(+save?.pension?.laid)) return +save.pension.laid;
    const hatched = Number(save?.stats?.hatched) || 0;
    const incubating = Array.isArray(save?.pension?.eggs) ? save.pension.eggs.length : 0;
    return hatched + incubating;
  }

  function pensionForecast(save, count, overrides = null, chargeOverride = null) {
    const residents = pensionResidents(save);
    const candidates = residents.filter((resident) => resident.lays);
    const laid = pensionLaid(save);
    const charges = Math.max(0, Number(chargeOverride ?? save?.pension?.bx) || 0);
    const eggs = [];
    for (let i = 0; i < count; i += 1) {
      const k = laid + i;
      const parent = candidates.length
        ? candidates[Math.min(candidates.length - 1, Math.floor(eggRoll(save, k, 1) * candidates.length))]
        : null;
      const shinyParent = parent ? (overrides?.[parent.index]?.shiny ?? parent.shiny) : false;
      const berry = charges - i > 0;
      const rate = pensionEggRate(shinyParent, berry);
      eggs.push({
        k,
        slot: parent ? parent.index + 1 : 0,
        parent: parent?.name || "—",
        shinyParent,
        berry,
        rate,
        // 带 `k` 的新蛋由服务器掷骰子（结果落在 `egg.so`），本地哈希只是兜底 ——
        // 所以这里不再给「是 / 不是」，只给概率。
        shiny: null,
        serverDecided: true,
      });
    }
    return { eggs, residents, candidates, charges, laid };
  }

  function pensionEggIsShiny(save, egg) {
    if (!egg) return undefined;
    if (typeof egg.shiny === "boolean") return egg.shiny;
    // 服务器已经答过：`openEgg` 把 `s` 写进 `egg.so`，`hatchEgg` 里
    // `Number.isInteger(ca.so) ? ca.so === 1 : Jo(ca)` —— 有 `so` 就完全用服务器结果。
    if (Number.isInteger(egg.so)) return egg.so === 1;
    // 带 `k` 的新蛋还没开：结果由服务器掷，本地哈希只是服务器不在时的兜底，不作数。
    if (eggServerDecided(egg)) return undefined;
    if (!Number.isInteger(egg.k)) return undefined;
    return eggRoll(save, egg.k, 0) < pensionEggRate(Number(egg.sp) > 0, Boolean(egg.bx));
  }

  // 这颗蛋的异色是不是**还没定、且本地算不出来**。
  // 游戏 `openEgg` 的判据（`ol`）：
  //   !sandbox && Number.isInteger(egg.k) && !("shiny" in egg) && !Number.isInteger(egg.so)
  //   && !本地兜底集合.has(uid) && !!Cloud.eggServer
  // 命中就 `await Cloud.eggOpen({k, id, sp, bx, g})`，服务器返回 `{s, g, sig}` 写回蛋里。
  // 我们读不到 `Cloud.eggServer`，所以按最坏情况算：带 `k` 且没有 `so` 一律当「服务器决定」。
  // 物种 / 亲本仍然是本地掷的（`Di()` 用 `ca.roll(0)` 选亲本），只有异色被服务器接管。
  function eggServerDecided(egg) {
    if (!egg || !Number.isInteger(egg.k)) return false;
    return !("shiny" in egg);
  }

  // 换闪光亲本 / 多喂几颗靛莓果能提高多少**期望**异色率。
  // 结果本身由服务器掷（`egg.so`），本地算不出「会不会闪」；但概率是服务器也认的那一套
  // —— `eggOpen` 把 `sp`（亲本闪光）和 `bx`（喂过靛莓果）一起报上去 —— 所以按期望比大小仍然有意义。
  function pensionAdvice(save, count) {
    const base = pensionForecast(save, count);
    const expected = (list) => list.reduce((sum, egg) => sum + (Number(egg.rate) || 0), 0);
    const baseExpected = expected(base.eggs);
    const swaps = [];
    for (const candidate of base.candidates) {
      if (candidate.shiny) continue;
      const alt = pensionForecast(save, count, { [candidate.index]: { shiny: true } });
      const value = expected(alt.eggs);
      if (value > baseExpected + 1e-9) {
        swaps.push({ slot: candidate.index + 1, name: candidate.name, expected: value, delta: value - baseExpected });
      }
    }
    swaps.sort((left, right) => right.delta - left.delta);
    let berry = null;
    for (let extra = base.charges + 1; extra <= EGG_RULES.maxShinyCharges; extra += 1) {
      const alt = pensionForecast(save, count, null, extra);
      const value = expected(alt.eggs);
      if (value > (berry?.expected ?? baseExpected) + 1e-9) {
        berry = { charges: extra, needed: extra - base.charges, expected: value };
      }
    }
    return { baseExpected, swap: swaps[0] || null, berry };
  }

  function pensionMinutes(ms) {
    const minutes = Math.max(0, Math.round(ms / 60000));
    if (minutes < 60) return language() === "en" ? `${minutes} min` : `${minutes} 分钟`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return language() === "en" ? `${hours} h ${rest} min` : `${hours} 小时 ${rest} 分`;
  }

  function pensionPanelHtml(save) {
    if (!save?.pension) {
      return `<div class="pca-card"><h4>${t("pensionTitle")}</h4><div class="pca-note">${t("pensionEmpty")}</div></div>`;
    }
    const count = Math.max(1, Math.min(48, Number(settings.pensionForecast) || 12));
    const forecast = pensionForecast(save, count);
    const { residents, candidates, charges } = forecast;
    const incubator = Array.isArray(save.pension.eggs) ? save.pension.eggs : [];
    const capacity = Math.max(1, Math.min(4, Number(save.pension.open?.eggs) || incubator.length || 1));
    const hasDitto = residents.some((resident) => resident.isDitto);
    const eggGoal = candidates.length ? EGG_RULES.eggGoalMs : 0;
    const progress = Math.max(0, Number(save.pension.egg) || 0);
    const gold = (value) => `<b style="color:#ffe08a">${escapeHtml(String(value))}</b>`;

    if (!candidates.length) {
      return `<div class="pca-card"><h4>${t("pensionTitle")}</h4>
        <div class="pca-note">${t("pensionEmpty")}</div>
        ${hasDitto ? "" : `<div class="pca-note" style="color:#ffb4a9">${t("pensionNoDitto")}</div>`}
        <div class="pca-note">${t("pensionNote")}</div></div>`;
    }

    const summary = `<div class="pca-card"><h4>${t("pensionTitle")}</h4><div class="pca-kv">
      <span>${t("pensionIncubator")}</span><span>${gold(`${incubator.length} / ${capacity}`)}</span>
      <span>${t("pensionEggGoal")}</span><span>${gold(eggGoal ? `${Math.min(100, Math.round((progress / eggGoal) * 100))}%` : "—")}</span>
      <span>${t("pensionPerEgg")}</span><span>${gold(pensionMinutes(eggGoal))}</span>
      <span>${t("pensionShinyCharges")}</span><span>${gold(`${charges} / ${EGG_RULES.maxShinyCharges}`)}</span>
    </div>${hasDitto ? "" : `<div class="pca-note" style="color:#ffb4a9">${t("pensionNoDitto")}</div>`}
    <div class="pca-note">${t("pensionNote")}</div></div>`;

    const memberRows = residents.map((resident) => `<tr><td>${resident.index + 1}</td>
      <td>${resident.shiny ? "✨ " : ""}${escapeHtml(resident.name)}</td>
      <td>${resident.lays ? `<span class="pca-status run">${t("pensionLayable")}</span>`
        : `<span class="pca-note">${resident.isDitto ? "百变怪" : resident.noEgg ? t("pensionCannotLay") : t("pensionLegendLocked")}</span>`}</td></tr>`).join("");
    const members = `<div class="pca-card"><h4>${t("pensionMembers")}</h4><div class="pca-egg-host"><table class="pca-egg-table">
      <thead><tr><th>#</th><th>${t("pensionMon")}</th><th>${t("pensionState")}</th></tr></thead><tbody>${memberRows || `<tr><td colspan="3">—</td></tr>`}</tbody></table></div></div>`;

    const now = Date.now();
    const currentRows = incubator.map((egg, index) => {
      const shiny = pensionEggIsShiny(save, egg);
      const left = Number(egg.hatchAt) ? Number(egg.hatchAt) - now : 0;
      return `<tr class="${shiny ? "shiny" : ""}"><td>${index + 1}</td><td>${escapeHtml(species(egg.id)?.n || String(egg.id))}</td>
        <td>${shiny === undefined ? t("pensionShinyUnknown") : shiny ? `✨ ${t("pensionShinyYes")}` : t("pensionShinyNo")}</td>
        <td>${pensionMinutes(left)}</td></tr>`;
    }).join("");
    const current = `<div class="pca-card"><h4>${t("pensionCurrentEggs")}</h4><div class="pca-egg-host"><table class="pca-egg-table">
      <thead><tr><th>${t("pensionSlots")}</th><th>${t("pensionMon")}</th><th>${t("pensionResult")}</th><th>${t("pensionHatchIn")}</th></tr></thead>
      <tbody>${currentRows || `<tr><td colspan="4">${t("pensionNoCurrentEggs")}</td></tr>`}</tbody></table></div></div>`;

    let eta = eggGoal ? Math.max(0, eggGoal - progress) : 0;
    const futureRows = forecast.eggs.map((egg, index) => {
      const row = `<tr><td>${egg.k}</td>
        <td>${egg.shinyParent ? "✨ " : ""}${escapeHtml(egg.parent)}<small class="pca-note"> · #${egg.slot}</small></td>
        <td>${(egg.rate * 100).toFixed(2)}%${egg.berry ? " ×2" : ""}</td>
        <td>${t("pensionServerDecided")}</td>
        <td>${pensionMinutes(eta)}</td></tr>`;
      eta += eggGoal;
      return row;
    }).join("");
    const future = `<div class="pca-card"><h4>${t("pensionFuture")}</h4>
      <div class="pca-row"><label>${t("pensionFutureCount")}</label><select class="pca-select" data-select-setting="pensionForecast">${[6, 12, 24, 48].map((value) => `<option value="${value}" ${count === value ? "selected" : ""}>${value}</option>`).join("")}</select></div>
      <div class="pca-egg-host"><table class="pca-egg-table"><thead><tr><th>${t("pensionIndex")}</th><th>${t("pensionParent")}</th><th>${t("pensionRate")}</th><th>${t("pensionResult")}</th><th>${t("pensionEta")}</th></tr></thead>
      <tbody>${futureRows}</tbody></table></div></div>`;

    const advice = pensionAdvice(save, count);
    const pct = (value) => `${(Number(value) * 100).toFixed(2)}%`;
    let adviceText = "";
    if (advice.swap) {
      adviceText += `<div>${t("pensionSwapAdvice").replace("{slot}", String(advice.swap.slot)).replace("{name}", escapeHtml(advice.swap.name)).replace("{from}", pct(advice.baseExpected)).replace("{to}", pct(advice.swap.expected))}</div>`;
    } else {
      adviceText += `<div>${t("pensionSwapNone").replace("{from}", pct(advice.baseExpected))}</div>`;
    }
    if (advice.berry) {
      adviceText += `<div>${t("pensionBerryAdvice").replace("{n}", String(advice.berry.needed)).replace("{to}", pct(advice.berry.expected))}</div>`;
    }
    const compare = `<div class="pca-card"><h4>${t("pensionCompareTitle")}</h4>
      <div class="pca-note">${t("pensionCompareNote")}</div>
      <div style="margin-top:6px;color:#dbe5ff">${adviceText}</div></div>`;

    return summary + members + current + future + compare + pensionColumnsHtml(save, now);
  }

  function renderPensionPanel() {
    const holder = document.getElementById("pca-pension-body");
    if (!holder) return;
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    const html = pensionPanelHtml(save);
    if (holder.dataset.signature === html) return;
    holder.dataset.signature = html;
    holder.innerHTML = html;
  }

  // ───────────────────────── 地下通道情报 ─────────────────────────
  // 常量取自 app bundle 内的 CONFIG.UNDERGROUND；进度读 save.under。
  // 全部只读：不写存档、不代打远征，只做推算与排序。

  const UG = {
    openBadge: "Forêt",
    team: 3,
    perDay: 8,
    perBought: [1, 1, 2],
    slotBuy: [150, 500, 1000],
    slots: 1,
    lv0: 30,
    step: 0.7,
    over: 0.007,
    floors: 500,
    camp: 0.17,
    guardEvery: 10,
    guardMult: 2,
    guardPool: 10,
    stepMs: 2800,
    floorExtra: 0.83,
    deepFrom: 200,
    deepOver: 0.002,
    wallMs: 45_000,
    wallSlow: [1.8, 1.8, 1.2, 1],
    wallFrom: { 25: 40_000, 50: 35_000, 75: 30_000, 100: 25_000, 150: 10_000 },
    startFloors: [25, 50, 75, 100, 150],
    startBonus: { 50: 1.05, 75: 1.1, 100: 1.15, 150: 1.3 },
    bands: [1, 25, 50, 75, 100, 150],
    money: [150, 300, 450, 600, 800, 1000],
    fight: [100, 150, 200, 250, 300, 350],
    shards: [1, 1, 1, 1, 2, 2],
    guardShards: [1, 1, 1, 1, 2, 3],
    guardRollMult: 3,
    wallRolls: 2,
    guardRolls: 2,
    plateTheme: 4,
    themes: [
      { key: "flooded", zh: "水淹", en: "Flooded", types: ["water", "grass", "electric"] },
      { key: "volcanic", zh: "火山", en: "Volcanic", types: ["fire", "rock", "ground"] },
      { key: "crystal", zh: "水晶", en: "Crystal", types: ["ice", "psychic", "steel"] },
      { key: "dark", zh: "幽暗", en: "Dark", types: ["ghost", "dark", "poison"] },
      { key: "ancient", zh: "远古", en: "Ancient", types: ["dragon", "fighting"] },
      { key: "galleries", zh: "坑道", en: "Galleries", types: ["normal", "bug", "flying"] },
    ],
    geodes: [
      { zh: "普通晶洞", en: "Common geode", shortZh: "普通", shortEn: "C" },
      { zh: "少见晶洞", en: "Uncommon geode", shortZh: "少见", shortEn: "U" },
      { zh: "稀有晶洞", en: "Rare geode", shortZh: "稀有", shortEn: "R" },
      { zh: "传说晶洞", en: "Legendary geode", shortZh: "传说", shortEn: "L" },
    ],
    // 第 5 档：至尊晶洞（游戏里的 Mega 晶洞，本地区联盟之后才掉）。
    // 它不在上面的 geodes 里，是因为收益预估的权重表只有 4 档 —— 这里只用于显示存货。
    geodeMega: { zh: "至尊晶洞", en: "Mega geode", shortZh: "至尊", shortEn: "M" },
    milestones: [
      { floor: 100, geode: 3, zh: "第 100 层 · 传说晶洞 ×1", en: "Floor 100 · legendary geode x1" },
      { floor: 150, zh: "第 150 层 · 洞窟外观「矿脉」", en: "Floor 150 · vein cave look" },
      { floor: 200, geode: 3, zh: "第 200 层 · 传说晶洞 ×1", en: "Floor 200 · legendary geode x1" },
    ],
    items: [
      { id: "money", kind: "money", w: [800, 765, 730, 709.5, 653, 617] },
      { id: "shards", kind: "shards", w: [20, 20, 20, 20, 20, 20] },
      { id: "rare-candy", kind: "item", w: [2, 2, 6, 6, 12, 12] },
      { id: "exp-candy-s", kind: "item", w: [30, 15, 5, 0, 0, 0] },
      { id: "exp-candy-m", kind: "item", w: [0, 15, 15, 10, 5, 0] },
      { id: "exp-candy-xl", kind: "item", w: [0, 0, 10, 15, 15, 15] },
      { id: "exp-candy-big", kind: "item", w: [0, 0, 0, 0, 10, 15] },
      { id: "stone", kind: "item", w: [3, 3, 1.5, 1.5, 0.5, 0.5] },
      { id: "stone2", kind: "item", w: [0, 2, 2, 2, 0.7, 0.7] },
      { id: "evo-item", kind: "item", w: [0, 0, 0.25, 0.75, 1, 1] },
      { id: "evo-item-sinnoh", kind: "item", w: [0, 0.3, 1.4, 2.6, 3, 3] },
      { id: "berry", kind: "item", w: [8, 8, 8, 4, 4, 2] },
      { id: "berry2", kind: "item", w: [0, 5, 10, 10, 20, 20] },
      { id: "starf-berry", kind: "item", w: [0, 0, 0, 0.75, 3, 4.5] },
      { id: "geode0", kind: "geode", tier: 0, w: [3.2, 2.8, 2, 2, 1, 1] },
      { id: "geode1", kind: "geode", tier: 1, w: [0.6, 2, 2.8, 3.2, 2.8, 2.8] },
      { id: "geode2", kind: "geode", tier: 2, w: [0, 0, 1, 1.6, 2.8, 3.4] },
      { id: "geode3", kind: "geode", tier: 3, w: [0, 0, 0, 0, 0.9, 2.4] },
      { id: "fossil", kind: "fossil", w: [0, 0, 0, 2, 3, 4] },
      { id: "plate", kind: "plate", w: [0, 0.15, 0.6, 0.6, 1.2, 1.2] },
    ],
  };

  // 守护者专属：只有守卫层的掉落才会取到带 guard 标记的条目。
  const UG_GUARD_ONLY = new Set([
    "rare-candy", "exp-candy-s", "exp-candy-m", "exp-candy-xl", "exp-candy-big",
    "stone", "stone2", "evo-item", "evo-item-sinnoh", "berry", "berry2",
    "starf-berry", "geode0", "geode1", "geode2", "geode3", "fossil", "plate",
  ]);

  const UG_GROUPS = [
    { key: "candy", zh: "神奇糖果", en: "Rare Candy", ids: ["rare-candy"] },
    { key: "exp", zh: "经验糖果", en: "Exp. Candy", ids: ["exp-candy-s", "exp-candy-m", "exp-candy-xl", "exp-candy-big"] },
    { key: "stone", zh: "进化石", en: "Evolution stone", ids: ["stone", "stone2"] },
    { key: "evo", zh: "进化道具", en: "Evolution item", ids: ["evo-item", "evo-item-sinnoh"] },
    { key: "berry", zh: "树果", en: "Berry", ids: ["berry", "berry2", "starf-berry"] },
    { key: "geode", zh: "晶洞", en: "Geode", ids: ["geode0", "geode1", "geode2", "geode3"] },
    { key: "fossil", zh: "化石", en: "Fossil", ids: ["fossil"] },
    { key: "plate", zh: "石板", en: "Plate", ids: ["plate"] },
  ];

  const UG_TYPE_ZH = {
    normal: "一般", fire: "火", water: "水", grass: "草", electric: "电", ice: "冰",
    fighting: "格斗", poison: "毒", ground: "地面", flying: "飞行", psychic: "超能力",
    bug: "虫", rock: "岩石", ghost: "幽灵", dragon: "龙", dark: "恶", steel: "钢", fairy: "妖精",
  };

  function ugTypeLabels(types) {
    return (types || []).map((type) => (language() === "en" ? type : (UG_TYPE_ZH[type] || type))).join(" / ");
  }

  const ugOddsCache = {};
  const ugItemById = Object.fromEntries(UG.items.map((item) => [item.id, item]));
  const ugGroupByItem = (() => {
    const lookup = {};
    for (const group of UG_GROUPS) for (const id of group.ids) lookup[id] = group.key;
    return lookup;
  })();

  function ugTheme(key) {
    return UG.themes.find((theme) => theme.key === key) || null;
  }

  function ugThemeLabel(theme) {
    if (!theme) return "—";
    return language() === "en" ? (theme.en || theme.zh) : (theme.zh || theme.en);
  }

  function ugState(save) {
    const under = save?.under;
    if (!under || typeof under !== "object" || Array.isArray(under)) return null;
    return under;
  }

  // 晶洞一共 5 档：普通 / 少见 / 稀有 / 传说 / 至尊（Mega）。
  const UG_GEODE_TIERS = 5;

  // 还没敲的晶洞数。★ 游戏存档里 `under.geodes[tier]` 就是**待开**数量：
  // 晶洞页签那个黄色徽章 = 这个总和（包里 `(under.geodes||[]).reduce(...)` 直接写进徽章）。
  // `under.opened[tier]` 是**今天已经敲开**多少 —— 两个数以前在面板里被加在一起叫「存量」，
  // 于是「普通2｜少见3｜稀有3｜传说1」看着有 9 颗，实际只剩 1 颗普通晶洞没敲
  // （真机 2026-12-09 20:13：徽章写 1，面板写 9）。这也正是「地下这个没打开」的由来。
  function ugGeodesPending(state) {
    const list = Array.isArray(state?.geodes) ? state.geodes : [];
    let total = 0;
    for (let tier = 0; tier < UG_GEODE_TIERS; tier += 1) total += Math.max(0, Number(list[tier]) || 0);
    return total;
  }

  function ugGeodeText(list) {
    const picks = UG.geodes.map((geode, tier) => `${language() === "en" ? geode.shortEn : geode.shortZh}${Number(list?.[tier]) || 0}`);
    // 至尊只在有存货（或今天敲过）时才写出来，平常别占地方。
    if (Number(list?.[4]) > 0) picks.push(`${language() === "en" ? UG.geodeMega.shortEn : UG.geodeMega.shortZh}${list[4]}`);
    return picks.join(" ｜ ");
  }

  function ugExtra(state) {
    return Math.max(0, Math.min(UG.slotBuy.length, Number(state?.extra) || 0));
  }

  function ugPerDay(state) {
    const extra = ugExtra(state);
    return UG.perBought.reduce((sum, value, index) => sum + (index < extra ? value : 0), UG.perDay);
  }

  function ugSlotCap(state) {
    return Math.max(UG.slots + ugExtra(state), (Array.isArray(state?.slots) ? state.slots : []).length);
  }

  // 每日次数按 Europe/Paris 跨天重置，但游戏只在进入地下通道时才把 sent 归零；
  // 这里自己判一次日期，免得隔天没进过界面就显示成"次数用光"。
  function ugParisDay(now = Date.now()) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date(now));
  }

  function ugSentToday(state) {
    return state?.day === ugParisDay() ? (Number(state?.sent) || 0) : 0;
  }

  function ugBand(floor) {
    let index = 0;
    for (let i = 0; i < UG.bands.length; i += 1) if (floor >= UG.bands[i]) index = i;
    return index;
  }

  function ugCapFloor() {
    return Math.ceil((100 - UG.lv0) / UG.step) + 1;
  }

  function ugEnemyLevel(floor) {
    return Math.min(100, Math.round(UG.lv0 + (floor - 1) * UG.step));
  }

  function ugStatMult(floor) {
    const cap = ugCapFloor();
    const near = 1 + Math.max(0, Math.min(floor, UG.deepFrom) - cap) * UG.over;
    return near + Math.max(0, floor - UG.deepFrom) * UG.deepOver;
  }

  function ugWallMs(from) {
    return UG.wallFrom[from] ?? UG.wallMs;
  }

  function ugFloorSeconds(from, alive = UG.team) {
    const slow = UG.wallSlow[Math.max(0, Math.min(3, alive))] ?? 1;
    return (UG.floorExtra * UG.stepMs + ugWallMs(from) * slow) / 1000;
  }

  function ugStartFloors(best) {
    return [1, ...UG.startFloors.filter((floor) => (Number(best) || 0) >= floor)];
  }

  function ugItemOdds(band) {
    if (ugOddsCache[band]) return ugOddsCache[band];
    const live = UG.items.filter((item) => (item.w[band] || 0) > 0);
    const total = live.reduce((sum, item) => sum + item.w[band], 0) || 1;
    const guardLive = live.filter((item) => UG_GUARD_ONLY.has(item.id));
    const guardTotal = guardLive.reduce((sum, item) => sum + item.w[band], 0) || 1;
    const share = (list, base) => Object.fromEntries(list.map((item) => [item.id, item.w[band] / base]));
    ugOddsCache[band] = { normal: share(live, total), guard: share(guardLive, guardTotal) };
    return ugOddsCache[band];
  }

  function ugApply(result, itemId, chances, band, guarded) {
    if (!(chances > 0)) return;
    const item = ugItemById[itemId];
    if (!item) return;
    const mult = guarded ? UG.guardRollMult : 1;
    if (item.kind === "money") {
      result.money += chances * UG.money[band] * mult;
      return;
    }
    if (item.kind === "shards") {
      result.shards += chances * UG.shards[band] * mult;
      return;
    }
    if (item.kind === "geode") {
      result.geodes[item.tier] += chances;
      return;
    }
    const group = ugGroupByItem[itemId] || "other";
    result.groups[group] = (result.groups[group] || 0) + chances;
  }

  let ugForecastCache = { key: "", value: null };

  function ugForecast(from, to) {
    const cacheKey = `${from}|${to}`;
    if (ugForecastCache.key === cacheKey) return ugForecastCache.value;
    const value = ugForecastCompute(from, to);
    ugForecastCache = { key: cacheKey, value };
    return value;
  }

  function ugForecastCompute(from, to) {
    const start = Math.max(1, Math.min(UG.floors, Number(from) || 1));
    const end = Math.max(start, Math.min(UG.floors, Number(to) || UG.floors));
    const bonus = UG.startBonus[start] || 1;
    const result = {
      from: start,
      to: end,
      floors: end - start + 1,
      seconds: 0,
      money: 0,
      shards: 0,
      geodes: [0, 0, 0, 0],
      groups: {},
      guards: 0,
      camps: 0,
      bonus,
    };
    for (let floor = start; floor <= end; floor += 1) {
      const band = ugBand(floor);
      const odds = ugItemOdds(band);
      result.seconds += ugFloorSeconds(start, UG.team);
      result.money += UG.fight[band] * bonus;
      result.camps += UG.camp;
      for (const [id, chance] of Object.entries(odds.normal)) {
        ugApply(result, id, chance * UG.wallRolls, band, false);
      }
      if (UG.guardEvery && floor % UG.guardEvery === 0) {
        result.guards += 1;
        result.shards += UG.guardShards[band] * bonus;
        for (const [id, chance] of Object.entries(odds.guard)) {
          ugApply(result, id, chance * UG.guardRolls, band, true);
        }
      }
    }
    return result;
  }

  function ugSlotProgress(slot, now = Date.now()) {
    const at = Array.isArray(slot?.res?.at) ? slot.res.at : [];
    const total = Number(slot?.res?.floors) || Math.max(0, at.length - 1);
    const elapsed = Math.max(0, (now - Number(slot?.start || 0)) / UG.stepMs);
    let floor = 0;
    while (floor < at.length && at[floor] <= elapsed) floor += 1;
    const done = now >= Number(slot?.end || 0) || slot?.recalled != null;
    return {
      floor: done ? total : Math.max(0, Math.min(floor, total)),
      total,
      done,
      left: Math.max(0, Number(slot?.end || 0) - now),
    };
  }

  function ugMonTypes(mon) {
    const meta = species(mon?.id);
    return Array.isArray(meta?.t) ? meta.t : [];
  }

  function ugScoreMon(mon, theme) {
    const types = ugMonTypes(mon);
    if (!types.length) return null;
    const level = Math.max(1, Number(mon?.level) || 1);
    const defense = theme.types.reduce((sum, type) => sum + typeEffect(type, types), 0) / theme.types.length;
    let attack = 0;
    for (const move of learnedMoves(species(mon.id), level, true)) {
      const value = theme.types.reduce((sum, type) => sum + typeEffect(move.type, [type]), 0) / theme.types.length;
      if (value > attack) attack = value;
    }
    return {
      uid: mon.uid,
      id: mon.id,
      name: species(mon.id)?.n || String(mon.id),
      level,
      shiny: Boolean(mon.shiny),
      types,
      defense,
      attack,
      score: attack - defense * 0.9,
    };
  }

  // 面板每次刷新都会重建 HTML，配队要遍历整个箱子（×6 主题），按箱子指纹缓存一次。
  let ugAdviceCache = { key: "", value: null };

  function ugTeamAdvice(save, limit = 3) {
    const box = Array.isArray(save?.mons) ? save.mons : [];
    const key = `${language()}|${(Array.isArray(save?.team) ? save.team : []).join(",")}|${box.length}|${
      box.reduce((sum, mon) => sum + (Number(mon?.id) || 0) + (Number(mon?.level) || 0), 0)}`;
    if (ugAdviceCache.key === key && ugAdviceCache.limit === limit) return ugAdviceCache.value;
    const computed = ugTeamAdviceCompute(box, save, limit);
    ugAdviceCache = { key, limit, value: computed };
    return computed;
  }

  function ugTeamAdviceCompute(boxSource, save, limit) {
    const mons = boxSource.filter((mon) => (Number(mon?.level) || 0) >= 70);
    const current = new Set((Array.isArray(save?.team) ? save.team : []).map(String));
    return UG.themes.map((theme) => {
      const ranked = mons
        .map((mon) => ugScoreMon(mon, theme))
        .filter(Boolean)
        .sort((left, right) => right.score - left.score)
        .slice(0, limit);
      return { theme, list: ranked.map((entry) => ({ ...entry, inTeam: current.has(String(entry.uid)) })) };
    });
  }

  function ugMultiplierText(value) {
    if (!Number.isFinite(value)) return "—";
    return `×${value.toFixed(2)}`;
  }

  function ugPanelHtml(save) {
    const badges = Array.isArray(save?.adv?.badges) ? save.adv.badges : [];
    const unlocked = badges.includes(UG.openBadge);
    if (!unlocked) {
      return `<div class="pca-card"><h4>${t("ugTitle")}</h4><div class="pca-note">${t("ugLocked")}</div></div>`;
    }
    const state = ugState(save);
    const gold = (value) => `<b style="color:#ffe08a">${escapeHtml(String(value))}</b>`;
    const best = Number(state?.best) || 0;
    const sent = ugSentToday(state);
    const perDay = ugPerDay(state);
    const slots = Array.isArray(state?.slots) ? state.slots : [];
    // 待开（徽章那个数）和今日已敲分开算 —— 见 ugGeodesPending 的注释。
    const geodePending = [0, 1, 2, 3, 4].map((tier) => Number(state?.geodes?.[tier]) || 0);
    const geodeOpened = [0, 1, 2, 3, 4].map((tier) => Number(state?.opened?.[tier]) || 0);

    const summary = `<div class="pca-card"><h4>${t("ugTitle")}</h4><div class="pca-kv">
      <span>${t("ugToday")}</span><span>${gold(`${Math.max(0, perDay - sent)} / ${perDay}`)}</span>
      <span>${t("ugSlots")}</span><span>${gold(`${slots.length} / ${ugSlotCap(state)}`)}</span>
      <span>${t("ugBest")}</span><span>${gold(`${best} / ${UG.floors}`)}</span>
    </div><div class="pca-kv"><span>${t("ugGeodes")}</span><span>${gold(ugGeodeText(geodePending))}</span></div><div class="pca-kv"><span>${t("ugGeodeOpened")}</span><span>${gold(ugGeodeText(geodeOpened))}</span></div></div>`;

    let running;
    if (!slots.length) {
      running = `<div class="pca-card"><h4>${t("ugRunning")}</h4><div class="pca-note">${t("ugNoRunning")}</div></div>`;
    } else {
      const now = Date.now();
      const rows = slots.map((slot) => {
        const progress = ugSlotProgress(slot, now);
        const theme = ugTheme(slot?.theme);
        const from = Number(slot?.from) || 1;
        const percent = progress.total ? Math.min(100, Math.round((progress.floor / progress.total) * 100)) : 0;
        return `<div class="pca-ug-run">
          <div class="pca-ug-theme"><span>${escapeHtml(ugThemeLabel(theme))}</span>
          <span>${t("ugFloor")} ${gold(progress.floor)} / ${progress.total}</span></div>
          <div class="pca-ug-bar"><i style="width:${percent}%"></i></div>
          <div class="pca-note">${t("ugFrom")} ${from} · ${progress.done ? t("ugDone") : `${t("ugLeft")} ${pensionMinutes(progress.left)}`}</div>
        </div>`;
      }).join("");
      running = `<div class="pca-card"><h4>${t("ugRunning")}</h4>${rows}</div>`;
    }

    const fromOptions = ugStartFloors(best);
    const from = fromOptions.includes(Number(settings.ugFrom)) ? Number(settings.ugFrom) : fromOptions[fromOptions.length - 1];
    const targets = [50, 100, 200, 300, 500];
    const to = targets.includes(Number(settings.ugTo)) ? Number(settings.ugTo) : 300;
    const forecast = ugForecast(from, to);
    const groupRows = UG_GROUPS
      .map((group) => ({ group, count: forecast.groups[group.key] || 0 }))
      .filter((row) => row.count >= 0.05)
      .map((row) => `<tr><td>${language() === "en" ? row.group.en : row.group.zh}</td><td>${row.count.toFixed(2)}</td></tr>`)
      .join("");
    const geodeRow = forecast.geodes.some((count) => count >= 0.05)
      ? UG.geodes.map((geode, tier) => ({ name: language() === "en" ? geode.en : geode.zh, count: forecast.geodes[tier] }))
        .filter((entry) => entry.count >= 0.05)
        .map((entry) => `<tr><td>${escapeHtml(entry.name)}</td><td>${entry.count.toFixed(2)}</td></tr>`).join("")
      : "";
    const forecastCard = `<div class="pca-card"><h4>${t("ugForecast")}</h4>
      <div class="pca-row"><label>${t("ugFrom")}</label><select class="pca-select" data-select-setting="ugFrom">${fromOptions.map((value) => `<option value="${value}" ${from === value ? "selected" : ""}>${value}</option>`).join("")}</select></div>
      <div class="pca-row"><label>${t("ugTo")}</label><select class="pca-select" data-select-setting="ugTo">${targets.map((value) => `<option value="${value}" ${to === value ? "selected" : ""}>${value}</option>`).join("")}</select></div>
      <div class="pca-kv">
        <span>${t("ugMoney")}</span><span>${gold(Math.round(forecast.money).toLocaleString("en-US"))}</span>
        <span>${t("ugItemShards")}</span><span>${gold(Math.round(forecast.shards).toLocaleString("en-US"))}</span>
        <span>${t("ugTime")}</span><span>${gold(pensionMinutes(forecast.seconds * 1000))}</span>
        <span>${t("ugGuards")}</span><span>${gold(String(forecast.guards))}</span>
        <span>${t("ugLevel")}</span><span>${gold(`${ugEnemyLevel(forecast.to)} · ${ugMultiplierText(ugStatMult(forecast.to))}`)}</span>
      </div>
      <div class="pca-egg-host"><table class="pca-egg-table"><thead><tr><th>${t("ugLoot")}</th><th>${t("ugExpect")}</th></tr></thead>
      <tbody>${groupRows}${geodeRow}</tbody></table></div>
      <div class="pca-note">${t("ugForecastNote").replace("{n}", String(forecast.floors))}</div></div>`;

    const advice = ugTeamAdvice(save);
    const adviceRows = advice.map(({ theme, list }) => {
      const lead = list[0];
      const delta = lead ? ugMultiplierText(lead.attack) : "—";
      const names = list.length
        ? list.map((entry) => `<span class="${entry.inTeam ? "pca-ug-pick" : ""}">${entry.shiny ? "✨ " : ""}${escapeHtml(entry.name)}<small class="pca-note"> Lv${entry.level} · ${ugMultiplierText(entry.defense)}</small></span>`).join("<br>")
        : `<span class="pca-note">—</span>`;
      return `<tr><td>${escapeHtml(ugThemeLabel(theme))}<br><small class="pca-note">${escapeHtml(ugTypeLabels(theme.types))}</small></td><td>${names}</td><td>${delta}</td></tr>`;
    }).join("");
    const teamCard = `<div class="pca-card"><h4>${t("ugTeam")}</h4>
      <div class="pca-egg-host"><table class="pca-egg-table"><thead><tr><th>${t("ugTheme")}</th><th>${t("ugPicks")}</th><th>${t("ugAtk")}</th></tr></thead>
      <tbody>${adviceRows}</tbody></table></div>
      <div class="pca-note">${t("ugTeamNote")}</div></div>`;

    const miles = `<div class="pca-card"><h4>${t("ugMilestones")}</h4><div class="pca-note">${
      UG.milestones.map((mile) => {
        const done = best >= mile.floor;
        return `<div>${done ? "✅" : "⬜"} ${language() === "en" ? mile.en : mile.zh}</div>`;
      }).join("")
    }</div><div class="pca-note">${t("ugNote")}</div></div>`;

    return summary + running + forecastCard + teamCard + miles + ugDayPlanHtml(save);
  }

  function renderUndergroundPanel() {
    const holder = document.getElementById("pca-underground-body");
    if (!holder) return;
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    const html = ugPanelHtml(save);
    if (holder.dataset.signature === html) return;
    holder.dataset.signature = html;
    holder.innerHTML = html;
  }

  // ───────────────────────── 自动：地下通道 / 培育屋 ─────────────────────────
  // 只用游戏自己的按钮（原生 click），不写存档、不调游戏内部 API。
  // 每一步都先确认页面状态，认不出来就停下并记账，不做"猜着点"。

  const GAME_SCREENS = {
    underground: { id: "screen-underground", labels: ["地下通道", "souterrain", "underground"], title: "地下通道" },
    pension: { id: "screen-pension", labels: ["培育屋", "pension", "day care"], title: "培育屋" },
    // 新版（bd2af65dff）侧栏把这一项改叫「活动 / Event」了，不再叫团体战。
    raid: { id: "screen-raid", labels: ["团体战", "活动", "raids", "raid", "event", "évènement", "evenement"], title: "团体战" },
    // ★ 对战塔从「活动」里搬出来了，游戏给它单开了一屏（#screen-tower）。
    //   侧栏入口是 [data-screen="tower"]（没解锁时带 .locked）。活动屏里**没有**
    //   [data-raid-page="tower"] 那张卡片 —— 别再拿它当入口。
    tower: { id: "screen-tower", labels: ["对战塔", "tour de combat", "tower"], title: "对战塔" },
  };

  // 标题页：登录态还在的时候，那个大红按钮写的是「继续」而不是「新游戏」。
  // 所以「自动登录」其实就是点它 —— 不需要也不应该去碰 Discord / Google 那套 OAuth。
  const LAUNCH = {
    menu: ".title-fx",
    go: ".ti-go",
    login: ".ti-discord, .ti-google",
    continueText: /^(继续|继续游戏|Continuer|Continue)$/i,
  };

  function gameScreenActive(key) {
    const id = GAME_SCREENS[key]?.id;
    return Boolean(id && document.getElementById(id)?.classList.contains("active"));
  }

  // 有几个弹窗**绝对不能替用户点**：点错就是丢档 / 花掉宝石。
  // 它们和普通的确认框长得一样（`.dc-actions .btn` 一排按钮），
  // 所以只靠"关掉弹窗"的通用逻辑迟早会踩上去 —— 这里单独点名，一律不动，只喊人。
  //   1) 存档冲突（0.22.18 新构建 `6cf4932077` 重写的界面）：
  //      「Deux parties trouvées / 发现两份存档」，标题下还写着
  //      「L'autre partie sera remplacée. Tu perdras :」——选错就覆盖掉一份存档。
  //   2) 提升等级（`Monter en rang`）：要花宝石，选错就是花掉。
  const DANGER_MODALS = [
    { selector: ".cl-modal", why: "游戏发现两份存档，要你选保留哪一份（选错会覆盖另一份）" },
    { selector: ".rk-modal", why: "游戏在确认「提升等级」，会花掉宝石" },
  ];

  function dangerModal() {
    for (const item of DANGER_MODALS) {
      const node = document.querySelector(item.selector);
      if (node) return { ...item, node };
    }
    return null;
  }

  // 只喊一次，别每 900 毫秒喊一遍。
  function warnDangerModal(found) {
    const sig = `${found.selector}:${(found.node.textContent || "").trim().slice(0, 40)}`;
    if (runtime.dangerModal === sig) return true;
    runtime.dangerModal = sig;
    log(`停手：${found.why}。这一步我不替你点，请在游戏里自己选`, "error");
    notifyUser("需要你决定", `${found.why}。助手已停手，等你自己选。`);
    return true;
  }

  function gameOverlayOpen() {
    return Boolean(document.querySelector(
      // .cu-veil = 游戏的离线追赶遮罩（"Rattrapage de ton absence…"），盖着时点什么都白点
      ".oc-modal, #evt-pick.open, #modal-root.open, .dexcard-modal, .tip-host.open, .ug-veil-in, .rk-modal, .cu-veil",
    ));
  }

  // 游戏**只在冒险页推进战斗**。换伙伴、配队、看详情、翻图鉴都会把页面切走，
  // 走完之后如果没人切回来，就成了「游戏不动、助手也不动」的双向卡死 ——
  // 真机 2026-12-04：面板一切正常，画面停在队伍页，玩家得手动点一下「战斗」才动。
  // 所以每个空闲 tick 都确认一次自己在战斗页（地图页也算：那是推图路径上的正常页面）。
  const ADVENTURE_TAB = '#tabs [data-screen="adventure"]';

  function adventureAway() {
    if (document.querySelector("#screen-adventure.active, #screen-map.active")) return false;
    // 标题页 / 弹窗 / 过场层由别的分支负责，这里只管"停在了别的普通页面"。
    if (gameOverlayOpen() || dangerModal()) return false;
    const tab = document.querySelector(ADVENTURE_TAB);
    return Boolean(tab) && !tab.classList.contains("active");
  }

  // 存档说「还有一场战斗 / 一段进度等着继续」，人却不在冒险页 —— 这不是"可能停错了"，
  // 是确定停错了：游戏只在冒险页推进，而 tick 又因为"存档说在战斗"每轮早退，
  // 两边一起死等。真机 2026-12-05 00:00：每日团体战检查完没切回来，日志八分钟
  // 一个字没动、进度卡在 4/28，面板却一直写着"推图"。
  // 所以这条不走 `adventureStalled` 的四分钟 —— 没有 `#arena` 就说明根本没在打。
  function strandedBattle(save) {
    if (!save?.adv?.battle && !save?.adv?.pending) return false;
    if (document.querySelector("#screen-adventure.active, #screen-map.active")) return false;
    if (document.querySelector("#arena")) return false;
    return adventureAway();
  }

  // 存档里**没有** battle/pending，人却漂在别的页面 —— strandedBattle 管不到这种。
  // 真机 2026-12-05 07:10–08:11：推图模式，页面停在团体战首页，章节 70 卡在节点 0/29
  // 一小时没动，日志最后一条是「未应用：没有通过整章校验的阵容」。
  // 为什么不靠 `adventureStalled`：它的 key 含 `zone.id`，游戏反复进出宝可梦中心回血时
  // 这个值一直在变，`advAt` 被反复刷新，四分钟永远攒不满。
  // 所以改成独立的计时：漂在外面超过 90 秒就认定漂丢了，切回去。
  const STRANDED_AWAY_MS = 90_000;

  function strandedAdventure(save) {
    if (!runtime.mode || runtime.mode === "idle") return false;
    if (!adventureAway()) {
      runtime.awaySince = 0;
      return false;
    }
    if (runtime.busy) return false;
    if (document.querySelector("#arena")) return false;
    // 存档明说在打 —— 立刻切，不用等。
    if (save?.adv?.battle || save?.adv?.pending) return true;
    const now = Date.now();
    if (!runtime.awaySince) {
      runtime.awaySince = now;
      return false;
    }
    return now - runtime.awaySince >= STRANDED_AWAY_MS;
  }

  // 真机 2026-12-04 23:00：这套检查每十秒就跑一次、每次都记一条日志，把日志刷满了。
  // 用户的要求很明确：**平时别管，只有"很久没动"才怀疑停错了页面**。
  // 所以判据换成"推图进度停住了多久"，而不是"现在在不在冒险页"。
  const ADVENTURE_IDLE_MS = 4 * 60 * 1000;
  const ADVENTURE_CHECK_MS = 5 * 60 * 1000;

  // 推图进度（章节 + 节点 + 联盟/塔）多久没变了。
  // 只记变化，不变就攒时间 —— 所以"每 5 秒切一次页配队"不会把它算成卡住。
  function adventureStalled(save) {
    const key = [
      save?.adv?.chapter,
      save?.adv?.node,
      save?.adv?.league ? "L" : "",
      save?.adv?.tower ? "T" : "",
      save?.adv?.zone?.id || "",
    ].join("|");
    const now = Date.now();
    if (runtime.advKey !== key) {
      runtime.advKey = key;
      runtime.advAt = now;
      return false;
    }
    return now - Number(runtime.advAt || now) >= ADVENTURE_IDLE_MS;
  }

  async function backToAdventure(save) {
    if (!adventureAway()) return false;
    // 进度还在走就说明游戏没问题 —— 停在队伍页只是我们自己刚切过去，别抢。
    if (!adventureStalled(save)) return false;
    // 切页本身也别太勤：五分钟一次，且同一个"卡住"十分钟只喊一条。
    const now = Date.now();
    if (now - Number(runtime.lastScreenAt || 0) < ADVENTURE_CHECK_MS) return false;
    const tab = document.querySelector(ADVENTURE_TAB);
    if (!tab) return false;
    runtime.lastScreenAt = now;
    const done = await exclusive("回到战斗界面", async () => {
      await pacedClick(tab, "战斗界面");
      await waitFor(() => document.querySelector("#screen-adventure.active"), { label: "战斗界面", timeout: 5_000 });
    });
    if (done && now - Number(runtime.screenNoteAt || 0) > 10 * 60_000) {
      runtime.screenNoteAt = now;
      log("回到战斗界面：推图进度四分钟没动，多半是停在别的页面了");
    }
    return done;
  }

  function findScreenButton(key) {
    const screen = GAME_SCREENS[key];
    if (!screen) return null;
    const direct = document.querySelector(`#tabs [data-screen="${key}"], [data-screen="${key}"]`);
    if (direct) return direct;
    // 顶栏那一排（培育屋 / 地下通道 / …）没有 data-screen，只能按可见标签认。
    // offsetParent 这个判据在新侧栏上会误杀：折叠的分组是 `grid-template-rows:0fr` +
    // `overflow:hidden`，元素还在流里（offsetParent 有值）。真正挡住点击的是分组上的
    // `inert`（见下面 expandNavGroup），所以这里只按 inert 判。
    const wanted = new Set(screen.labels);
    for (const scope of ["#topbar", ".topbar", "#tabs", "body"]) {
      const root = document.querySelector(scope);
      if (!root) continue;
      const hit = [...root.querySelectorAll("button, a, li, [role=button]")].find((element) => (
        elementNotBlocked(element)
        && !element.closest(`#${PANEL_ID}, .oc-modal, #evt-pick, #modal-root, .dexcard-modal, .tip-host`)
        && wanted.has(element.textContent.trim().toLowerCase())
      ));
      if (hit) return hit;
    }
    return null;
  }

  function elementNotBlocked(element) {
    if (!element || element.hidden || element.disabled) return false;
    if (element.closest(".nav-grp-in[inert]")) return false;
    return Boolean(element.offsetParent) || Boolean(element.closest("#tabs"));
  }

  // ★ 新侧栏（bd2af65dff 起，#tabs 改成可折叠分组）：
  //   <div class="nav-grp" data-grp="activities"><button class="nav-grp-h">…</button>
  //     <div class="nav-grp-in" inert>…<button data-screen="raid">活动</button></div></div>
  // 折叠时游戏给 `.nav-grp-in` 设 **inert**，里面的一切（含程序化点击）都不生效；
  // 折叠状态还存在 localStorage `pc-nav-open`，默认全关。于是「点击活动入口」点了等于没点，
  // 官方 5 秒等待一到就报 `等待团体战页面超时` —— 真机 2026-12-08 糖果工厂 / 地下通道 /
  // 培育屋一起卡死就是这个原因（宝可方块早上跑过，是那会儿分组还开着）。
  // 必须先点分组标题把分组展开，等 inert 解除，再点目标项。
  function navGroupOf(element) {
    const group = element?.closest?.(".nav-grp");
    if (!group) return null;
    const inner = group.querySelector(".nav-grp-in");
    return { group, inner };
  }

  // 折叠状态的唯一权威来源是 `.nav-grp-in[inert]`：
  // 游戏那边一个函数统管全部（app bd2af65dff：be() → `inner.inert = !open`）。
  // class 上的 `open` / `sheet` 只是宽/窄屏两套样式的开关，窄屏根本不加 `open`，
  // 拿它当判据会在窄屏下误判成「永远折叠」，然后反复点标题把分组点开又点关。
  function navGroupCollapsed(nav) {
    if (!nav?.inner) return false;
    if (typeof nav.inner.inert === "boolean") return nav.inner.inert;
    return !nav.group.classList.contains("open");
  }

  async function expandNavGroup(element) {
    const nav = navGroupOf(element);
    if (!nav) return { ok: true, nav: null };
    const head = nav.group.querySelector(".nav-grp-h");
    if (!head) return { ok: true, nav };
    if (!navGroupCollapsed(nav)) return { ok: true, nav };
    await pacedClick(head, "展开侧栏分组");
    const opened = await waitFor(() => (navGroupCollapsed(nav) ? null : true), { label: "侧栏分组展开", timeout: 3_000 })
      .catch(() => false);
    if (!opened) return { ok: false, nav };
    // 展开有 .2s 过渡，等它落定再点，免得点到动画中间。
    await sleep(260);
    return { ok: true, nav };
  }

  // ★ 二级菜单（活动 / 培育屋 / 地下通道那一层）是我们**为了点入口才打开的**，点完要收回去。
  // 真机 2026-12-08 截图：助手跑完团体战，左侧「活动」分组一直敞着，四个子条目把侧栏顶满。
  // 而且分组开合状态由游戏存进 localStorage `pc-nav-open`，不收就一直开着 ——
  // 所以即使这次进来时分组已经是开的，点完也照样收（只收我们点过的那一次）。
  async function collapseNavGroup(nav) {
    if (!nav?.inner || navGroupCollapsed(nav)) return true;
    const head = nav.group.querySelector(".nav-grp-h");
    if (!head) return true;
    // 刚点完条目就收，可能把页面切换的后续动作一起吃掉 —— 等动画落定再动。
    await sleep(320);
    if (navGroupCollapsed(nav)) return true;
    await pacedClick(head, "收起侧栏分组");
    return waitFor(() => (navGroupCollapsed(nav) ? true : null), { label: "侧栏分组收起", timeout: 3_000 })
      .then(() => true)
      .catch(() => false);
  }

  // 一条龙：展开 → 点入口 → 等落地（verify）→ 收起。三个调用点共用，
  // 免得哪条路径漏收又把二级菜单晾在那儿。
  async function clickNavEntry(button, label, verify = null) {
    const { ok, nav } = await expandNavGroup(button);
    if (!ok) return false;
    try {
      await pacedClick(button, label);
      if (verify) await verify();
      return true;
    } finally {
      if (nav) await collapseNavGroup(nav).catch(() => {});
    }
  }

  // ── 游戏界面就绪闸门 ──────────────────────────────────────────────────
  // 真机 2026-12-16 18:49:17：刷新 / 进游戏后脚本立刻跑每日 —— 存档读得到，但游戏的
  // 导航（#tabs）和主屏还没挂上来，findScreenButton 找不到「培育屋 / 地下通道」，
  // 直接抛「找不到培育屋入口」「找不到地下通道入口」，diagnostic 还把助手安全暂停了。
  // 所以：导航 + 一个活动主屏挂好之后，再静置 8 秒（等游戏自己的首屏恢复 / 过场走完）
  // 才允许自动动作；期间安静等着，不记失败、不报错、不写失败日志。
  const GAME_UI_SETTLE_MS = 8_000;

  function gameUiMounted() {
    if (document.querySelector(LAUNCH.go)) return false; // 标题页「继续」还在
    // ★ 点完「继续」≠ 游戏就绪（真机 2026-12-22 19:03，游戏包 34dfb8a4eb 的启动顺序）：
    //   点继续 → 标题 DOM 立刻移除 → Cloud.ready / Clock.ready →
    //   **离线追赶** body.launching + .cu-veil（"Rattrapage de ton absence…"）→
    //   最后才 `#side [data-screen]` 绑点击、init 各屏。
    //   #tabs 和 screen-adventure.active 是 boot.js 静态壳里就写好的，只看它们会在
    //   追赶途中误判「就绪」：等 8 秒就去点培育屋 / 糖果工厂，点击没主 → 两条
    //   「等待培育屋页面 / 等待团体战页面超时」→ diagnostic 安全暂停。
    //   隔夜回来（01:17 → 19:03）追赶要跑十几秒，正好撞上。
    if (document.body?.classList?.contains("launching")) return false;
    if (document.querySelector(".cu-veil")) return false;
    if (!document.querySelector("#tabs [data-screen]")) return false;
    return Boolean(document.querySelector('[id^="screen-"].active'));
  }

  function gameUiSettled(now = Date.now()) {
    if (!gameUiMounted()) {
      runtime.uiReadyAt = 0;
      return false;
    }
    if (!runtime.uiReadyAt) runtime.uiReadyAt = now;
    return now - Number(runtime.uiReadyAt) >= GAME_UI_SETTLE_MS;
  }

  async function openGameScreen(key) {
    if (gameScreenActive(key)) return true;
    const button = findScreenButton(key);
    if (!button) {
      const error = new Error(`找不到${GAME_SCREENS[key].title}入口`);
      // 整个导航都没挂（游戏刚刷新 / 还在重画）：不是入口没了，是这一拍还不该动手。
      if (!document.querySelector("#tabs [data-screen]")) error.uiNotReady = true;
      throw error;
    }
    const title = GAME_SCREENS[key].title;
    const landed = await clickNavEntry(button, `${title}入口`, async () => {
      await waitFor(() => gameScreenActive(key), { label: `${title}页面`, timeout: 5_000 });
    });
    if (!landed) throw new Error(`${title}入口被折叠的分组挡住`);
    return true;
  }

  // 全屏过场 / 结算层：孵化、实验室链接、团体战抽签、礼物、徽章、晶洞都长一个样 ——
  // 一个铺满屏幕的层，底部写着「点击继续」，不点它整个自动任务就卡死在那儿。
  // 这份清单是照抄游戏自己的「有没有东西挡着屏幕」判定，别自己加戏：
  //   "#modal-root.open, .fx-skip, .rc-fx, .hatch-fx, .lab-fx, .title-fx, .tv-fx, …"
  // 标题页已经由 recoverFromTitleScreen 单独处理，所以这里不含 .title-fx。
  const FX_LAYERS = ".rc-fx, .hatch-fx, .lab-fx, .heal-fx, .gd-fx";
  // 「跳过」是游戏自带的按钮（Passer ⏭）：点一下直接把整段动画快进掉，
  // 比一步一步点「点击继续」省事得多，所以优先用它。
  const FX_SKIP = ".fx-skip, .gd-skip";
  // 能把过场往前推的按钮。注意**不含 `.lk-more`**：LinkFx（交换 / 进化 / 兑换…，`.rc-fx.lk-fx`）
  // 里的 ▼ 只是个「对话打完了」的提示符，游戏没给它绑任何点击，点它毫无反应。
  // 真机 2026-12-25 21:02：交换完成层「你的交换被接受了！」被当成「全屏结算点了 12 次还停在同一格」，
  // 20:53 还被判成「十分钟内跳过 3 次 —— 多半是在反复战败回血」，就是点 ▼ 空点空转出来的。
  const FX_TAP = ".rc-tap, .hx-tap, .gift-tap, .gd-ok";
  // 兜底认文案：游戏换语言或改了类名，只要还写着「点击继续」就还能点。
  const FX_TAP_TEXT = /^(?:点击继续|點擊繼續|Touche pour continuer|Tap to continue|Toca para continuar|Pulsa para continuar)$/i;

  // 用户自己动过手的那一层，这一屏交给他。
  // 真机 2026-12-10 00:13 用户：「进化的时候卡卡的」—— 他在手动进化，脚本同时在点
  // 「点击继续」，两边一起点就把每段动画掐成半截。脚本发出的点击全是 element 的 click
  // 方法与合成 PointerEvent，isTrusted 恒为 false，所以这里只认得出来真人那一下。
  const USER_TOUCH_KEY = "pcaUser";
  const USER_TOUCH_AT = "pcaUserAt";
  // 让路最多这么久（从你最后一次点算起）：人走开了就收回来自己点。
  const USER_FX_HANDOFF_MS = 8_000;

  function noteUserTouch(event) {
    if (!event.isTrusted) return;
    runtime.userInputAt = Date.now();
    const layer = event.target?.closest?.(FX_LAYERS);
    if (!layer || !layer.dataset) return;
    layer.dataset[USER_TOUCH_KEY] = "1";
    layer.dataset[USER_TOUCH_AT] = String(Date.now());
  }

  function fxVisible(node) {
    if (!node || node.hidden || node.disabled) return false;
    if (node.getAttribute("aria-hidden") === "true") return false;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
    // 「点击继续」和「跳过」都是淡入的（.rc-tap / .hx-tap 默认 opacity:0，
    // .fx-skip 也是 0.4 秒后才出现）。不透明度不够就说明动画还在播，这时候别点。
    if (Number(style.opacity) < 0.5) return false;
    const rect = node.getBoundingClientRect();
    return rect.width >= 4 && rect.height >= 4;
  }

  // 晶洞（GeodeFx，`.gd-fx`）画在一张 canvas 上，敲它靠的是 canvas 自己的
  // `pointerdown`；「跳过」按钮要等**第一次敲完**才显形（游戏 `Y()` 里
  // `.gd-hint.hidden=!0; .gd-skip.hidden=!1`）。也就是说第一下必须落在 canvas 上，
  // 不敲就永远停在「点击晶洞把它敲开」—— 真机 2026-12-04 23:40 就卡在这儿，
  // 面板一片正常、画面不动。
  // 敲打只认次数（`g.taps++`），不看坐标，所以派发的 pointerdown 落在 (0,0) 也有效。
  function fxRockTarget(layer) {
    if (!layer.matches(".gd-fx")) return null;
    const hint = layer.querySelector(".gd-hint");
    if (!hint || hint.hidden) return null;
    return fxVisible(layer.querySelector("canvas")) ? layer.querySelector("canvas") : null;
  }

  // 一个层里先点「跳过」，再敲晶洞，再点「点击继续」，最后按文案找。
  function fxTapTarget(layer) {
    const skips = [...layer.querySelectorAll(FX_SKIP)];
    const live = skips.find(fxVisible);
    if (live) return live;
    const rock = fxRockTarget(layer);
    if (rock) return rock;
    // 「跳过」比「点击继续」晚 0.4 秒淡入（.fx-skip 有 animation-delay）。
    // 这半秒里它还在但还看不见 —— 要等它，别抢在前面点「点击继续」把序列点乱。
    // 已经用掉的那个不算：游戏会把它 disabled，之后就该退回归「点击继续」。
    // `hidden` 的也不算：晶洞/升级动画一开始把「跳过」藏着，那不是在等淡入。
    if (skips.some((node) => !node.disabled && !node.hidden && node.dataset.gone !== "1")) return null;
    const tap = [...layer.querySelectorAll(FX_TAP)].find(fxVisible);
    if (tap) return tap;
    // 文案兜底只扫叶子节点，而且先比文字再算样式 —— 一圈 getComputedStyle 很贵。
    return [...layer.querySelectorAll("div, span, button, i, b")].find((node) => (
      !node.children.length
      && FX_TAP_TEXT.test((node.textContent || "").trim())
      && fxVisible(node)
    )) || null;
  }

  // 同一个过场反复出现时怎么记日志。真机反馈：宝可梦中心那条一直刷屏 ——
  // 查游戏包，`case"defeat"` 里每次战败都会 `await ut(t.center)` 播一遍 heal-fx，
  // 而联盟输一次就「Retour au début de la Ligue」（退回联盟开头），
  // 于是"战败 → 回血 → 从头 → 战败"的循环每轮都留一条日志。
  // 过场本身该跳过（省时间），但日志不该重复：同一标题十分钟内只记一次，
  // 第三次起换成一句有用的提示（说明队伍在反复战败）。
  const FX_LOG_WINDOW = 10 * 60 * 1000;
  const FX_REPEAT_WARN = 3;

  function fxLogVerdict(seen, now, windowMs = FX_LOG_WINDOW) {
    if (!seen || now - Number(seen.at || 0) > windowMs) return "log";
    if (!seen.warned && (Number(seen.count) || 0) + 1 >= FX_REPEAT_WARN) return "warn";
    return "quiet";
  }

  function noteFxSkipped(title, layer) {
    const key = title || "过场";
    runtime.fxLog = runtime.fxLog || {};
    const now = Date.now();
    const seen = runtime.fxLog[key];
    const verdict = fxLogVerdict(seen, now);
    // 只有战斗失败回血那一层（`.heal-fx`）才谈得上「反复战败」；交换 / 进化 / 孵化这些
    // 是正常动画，重复了也只是闭嘴，绝不能把玩家吓成「队伍先练上去」。
    const defeat = Boolean(layer?.classList?.contains?.("heal-fx"));
    runtime.fxLog[key] = {
      at: now,
      count: verdict === "log" ? 1 : (Number(seen?.count) || 0) + 1,
      warned: verdict === "warn" ? true : Boolean(seen?.warned),
    };
    if (verdict === "log") {
      log(`跳过全屏结算${title ? `：${title}` : ""}`);
      return;
    }
    if (verdict === "warn" && defeat) {
      log(`「${key}」十分钟内已经跳过 ${runtime.fxLog[key].count} 次 —— 多半是在反复战败回血，队伍先练上去`, "error");
    }
  }

  // 过场推进有两种方式，别混：
  //   「跳过」(Passer ⏭) 挂的是 onclick —— 点一下就把整段动画快进掉；
  //   其它一切（孵化 / 徽章 / 进化 / 实验室链接）收尾都走 `skip.tap(V.el)`，
  //   也就是**等容器上的 pointerdown**。
  // 真机 2026-12-04：进化界面卡死。进化序列最后一句 `R.skip.hide()` 把「跳过」藏了，
  // 只剩「点击继续」，而 element 的 click 方法只派发 click、不含 pointerdown ——
  // 点多少下都不动，整个推图停在那儿（面板一片正常，画面定格在「恭喜进化」）。
  // 所以点完「继续」再补一次 pointerdown（冒泡到层容器）。
  function nudgePointer(node) {
    if (!node || !node.isConnected) return false;
    node.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, cancelable: true, isPrimary: true, pointerId: 1,
    }));
    return true;
  }

  async function tapThroughFx({ force = false } = {}) {
    if (!settings.autoTapFx || runtime.paused) return false;
    // 忙的时候默认不插手；但过场层压在最上面时「忙」本身就是被它挡出来的 ——
    // tick 会用 force 再叫一次，见那里的注释。
    if (runtime.busy && !force) return false;
    for (const layer of document.querySelectorAll(FX_LAYERS)) {
      if (!fxVisible(layer)) continue;
      // 你在这层点过一下 → 这一屏归你，脚本连「跳过」都不碰（碰了动画就断）。
      // 层被游戏移除时 dataset 跟着没，下一屏照常接管。
      if (layer.dataset?.[USER_TOUCH_KEY] === "1") {
        const since = Number(layer.dataset[USER_TOUCH_AT] || 0);
        if (Date.now() - since < USER_FX_HANDOFF_MS) {
          runtime.fxCeded = runtime.fxCeded || new WeakSet();
          if (!runtime.fxCeded.has(layer)) {
            runtime.fxCeded.add(layer);
            log("这一屏你手动在点，助手先让开");
          }
          return true; // 占住这一轮：别让后面的任务隔着遮罩乱点
        }
        // 八秒没再动还停在这一屏：人大概走开了，收回来自己点。
        delete layer.dataset[USER_TOUCH_KEY];
        log("这一屏你八秒没动，助手接手");
      }
      // 礼物界面（`.hatch-fx.gift`）长得像过场，其实是**要选一只**：
      // 游戏在等 `.gift-ball` 的 onclick，点「继续」永远不会动。交给 giftChoiceTick。
      // 判定连开场那一帧都要算：`.gift-balls` 先建、球后渲染，这中间一个 `.gift-ball` 都没有，
      // 旧判据认不出来就去点那颗还隐着的「点击继续」—— 真机 2026-12-09 那 12 次空点就是这么来的。
      if (layer.classList.contains("gift") || layer.querySelector(".gift-balls")) continue;
      // LinkFx 动画（`.rc-fx.lk-fx`：交换 / 进化 / 兑换…）：它自己会一路播到末尾，
      // 这时才淡入「点击继续」等一次 pointerdown；中途只有 ▼ 提示符，没有任何能推它的东西。
      // 所以中途占住这一 tick 等它（不动手），播完再点；也不计入「全屏结算」日志（这是正常动画）。
      const linkFx = Boolean(layer.classList?.contains?.("lk-fx"));
      if (linkFx && layer.querySelector(".lk-ask")) {
        // 播到一半弹出「保留 / 放弃」这类要人选的按钮：不代选，也不空点。
        if (runtime.fxAskLayer !== layer) {
          runtime.fxAskLayer = layer;
          log("过场里有一道要你选的问题（例如「保留 / 放弃」），助手不代选，等你动手");
        }
        return true;
      }
      const tap = fxTapTarget(layer);
      if (!tap) {
        if (linkFx) return true;
        continue;
      }
      const title = (layer.querySelector(".rc-title, .hx-title, .hm-title")?.textContent || "").trim();
      const step = `${layer.className}|${tap.className}|${(tap.textContent || "").trim().slice(0, 16)}`;
      // 一步点完往往还是同一层（孵化要连点好几次）。同一格没进展就慢一点，
      // 免得把游戏自己的动画序列踩乱；点太多还卡着就认输 —— 但仍然占住这一 tick，
      // 不能放后面的任务隔着遮罩乱点。只报一次错，别把日志刷满。
      if (runtime.fxStep === step) {
        runtime.fxHold = (runtime.fxHold || 0) + 1;
        if (runtime.fxHold > 12) {
          if (runtime.fxWarned !== step) {
            runtime.fxWarned = step;
            log(`全屏结算点了 12 次还停在同一格${title ? `（${title}）` : ""}，先放过它`, "error");
          }
          return true;
        }
        if (Date.now() - (runtime.fxAt || 0) < 1_400) return true;
      } else {
        runtime.fxStep = step;
        runtime.fxHold = 0;
        runtime.fxWarned = "";
      }
      runtime.fxAt = Date.now();
      const act = async () => {
        await pacedClick(tap, "点击继续");
        // 「跳过」自己有 onclick，click 就够了；其余都靠 pointerdown。
        if (!tap.matches(FX_SKIP)) nudgePointer(tap);
        await sleep(360);
      };
      let done;
      if (runtime.busy) {
        // 已经在别的动作里：不抢锁，直接点。挡路的是这层过场，点掉它才算帮忙。
        try { await act(); done = true; } catch (error) { diagnostic("跳过结算动画", error); done = false; }
      } else {
        done = await exclusive("跳过结算动画", act);
      }
      if (done && !linkFx) noteFxSkipped(title, layer);
      return done;
    }
    return false;
  }

  // ── 礼物 / 选择界面 ─────────────────────────────────────────────────
  // 每个地区开头的「博士送来的礼物」是**真的要选一只**（游戏数据里
  // `kind:"gift", gift:{choices:[…]}`，关都 [1,4,7]、城都 [152,155,158]、
  // 丰缘 [252,255,258]、神奥 [387,390,393]、合众 [495,498,501]）。
  // 它长成 `.hatch-fx.gift`，和过场一模一样，所以以前被当成过场去点「继续」——
  // 而游戏在等的是 `.gift-ball` 的 onclick（`Lo.onclick=()=>Rn(Lo)`），
  // 点「继续」永远不会动，于是同一屏反复"跳过"、章节卡死。
  // 用户要求：有选择时先提示他，超时没选就替他选第一个。
  const GIFT_PICK_WAIT = 60_000;

  function giftScreen() {
    const layer = document.querySelector(".hatch-fx.gift");
    if (!layer || !fxVisible(layer)) return null;
    const balls = [...layer.querySelectorAll(".gift-ball")];
    if (!balls.length) return null;
    return { layer, balls, go: layer.querySelector(".gift-go") };
  }

  // 最后一下游戏等的是 **pointerdown**（`v.addEventListener("pointerdown", …)`），
  // element 的 click 方法只派发 click 事件、不含 pointerdown —— 这是这一屏"点了没反应"的第二个原因。
  function giftTapReady(layer) {
    const tap = layer.querySelector(".gift-tap");
    return Boolean(tap) && Number(getComputedStyle(tap).opacity) >= 0.5;
  }

  // ── 「选一只」的最优解 ────────────────────────────────────────────────
  // 真机 2026-12-09 19:50：卡洛斯 · 岩壁徽章第 5 步 Grotte Étincelante 的化石礼物，
  // 游戏数据是 `gift:{key:"fossil-kalos", choices:[696 宝宝暴龙, 698 冰雪龙]}` ——
  // 这两条线最终形态（怪颚龙 / 冰雪巨龙）都是 521 种族值，随便选一只就等于把另一只
  // 让出去（全数据里没有第二处产出），所以得按判据选。
  function giftSpeciesIds(ids) {
    const numbers = ids.map((id) => Number(id));
    return numbers.every((id) => Number.isFinite(id) && species(id)) ? numbers : null;
  }

  // 整条进化线（往下顺到最终形态，往上找谁进化成它）。化石 / 赠礼送的是**线**，不是单只。
  function evolutionFamily(id) {
    const family = new Set([Number(id)]);
    let frontier = [Number(id)];
    while (frontier.length) {
      const next = [];
      for (const current of frontier) {
        for (const step of DATA.evolutions[current] || []) {
          const to = Number(step.to);
          if (!family.has(to)) { family.add(to); next.push(to); }
        }
      }
      frontier = next;
    }
    let grew = true;
    while (grew) {
      grew = false;
      for (const [from, list] of Object.entries(DATA.evolutions)) {
        if (family.has(Number(from))) continue;
        if ((list || []).some((step) => family.has(Number(step.to)))) { family.add(Number(from)); grew = true; }
      }
    }
    return family;
  }

  // 判据顺序：① 图鉴里还没有的那只 ② 最终形态种族值更高的 ③ 双防更厚的 ④ 游戏给的顺序。
  // 真打平就返回 null，交回原来「等你 60 秒自己选」那条路 —— 没有依据时别替用户拍板。
  function giftChoiceAdvice(ids) {
    const numbers = giftSpeciesIds(ids);
    if (!numbers || numbers.length < 2) return null;
    // 读不到存档就只比数值 —— 别因为图鉴判断不了就把整条路堵死。
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const dexKnown = Boolean(save && save.dex);
    const families = numbers.map((id) => [...evolutionFamily(id)]);
    // 只认这条线里种族值最高的那只（化石从 362 一级进化到 521，比的必须是 521 那只）。
    const strength = (family) => family
      .map((entry) => ({ name: species(entry)?.n || String(entry), stats: species(entry)?.s || [] }))
      .map(({ name, stats }) => ({
        final: name,
        bst: stats.reduce((sum, value) => sum + Number(value || 0), 0),
        bulk: Number(stats[2] || 0) + Number(stats[4] || 0),
      }))
      .sort((a, b) => b.bst - a.bst || b.bulk - a.bulk)[0] || { final: "", bst: 0, bulk: 0 };
    const ranked = numbers.map((id, index) => ({
      id,
      index,
      name: species(id)?.n || id,
      owned: dexKnown ? families[index].some((entry) => isCaught(save, entry)) : null,
      ...strength(families[index]),
    }));
    const missing = dexKnown ? ranked.filter((entry) => !entry.owned) : [];
    if (missing.length === 1) {
      return { index: missing[0].index, why: `图鉴里还没有${missing[0].name}这一家` };
    }
    const pool = missing.length ? missing : ranked;
    const sorted = [...pool].sort((a, b) => b.bst - a.bst || b.bulk - a.bulk || a.index - b.index);
    const best = sorted[0];
    const runnerUp = sorted[1];
    if (!best || !runnerUp) return null;
    if (best.bst === runnerUp.bst && best.bulk === runnerUp.bulk) return null;
    const why = best.bst > runnerUp.bst
      ? `最终形态${best.final} ${best.bst} 种族值，比${runnerUp.final}多 ${best.bst - runnerUp.bst}`
      : `最终形态都是 ${best.bst} 种族值，${best.final}双防 ${best.bulk} 比${runnerUp.final}的 ${runnerUp.bulk} 厚`;
    return { index: best.index, why };
  }

  async function finishGift(gift, ball) {
    if (!giftTapReady(gift.layer)) {
      if (ball && !ball.classList.contains("on")) {
        await pacedClick(ball, "选择宝可梦");
        await waitFor(() => ball.classList.contains("on"), { label: "选中宝可梦", timeout: 3_000 });
      }
      const go = await waitFor(() => {
        const button = gift.layer.querySelector(".gift-go");
        return button && !button.disabled ? button : null;
      }, { label: "确认按钮", timeout: 3_000 });
      await pacedClick(go, "确认选择");
      await waitFor(() => giftTapReady(gift.layer), { label: "礼物结算", timeout: 5_000 });
    }
    if (gift.layer.isConnected) {
      gift.layer.dispatchEvent(new PointerEvent("pointerdown", {
        bubbles: true, cancelable: true, isPrimary: true, pointerId: 1,
      }));
      await sleep(420);
    }
  }

  async function giftChoiceTick({ force = false } = {}) {
    if (!settings.autoTapFx || runtime.paused) return false;
    // busy 里也要能救：这一屏压住的时候，正在跑的那一步只会等超时（真机 2026-12-09 19:50
    // 「全屏结算点了 12 次还停在同一格」）。force 时直接动手，不抢锁、不等 60 秒。
    if (runtime.busy && !force) return false;
    const gift = giftScreen();
    if (!gift) {
      runtime.giftChoice = null;
      return false;
    }
    const ids = gift.balls.map((ball) => String(ball.dataset.id));
    const sig = ids.join(",");
    const run = (action) => (runtime.busy ? action() : exclusive("选择礼物", action));
    const chosen = gift.balls.find((ball) => ball.classList.contains("on"));
    // 用户自己点过了（或者已经到「点击继续」那一步）：直接往下走，不再提示。
    if (chosen || giftTapReady(gift.layer)) {
      runtime.giftChoice = { sig, at: Date.now() };
      await run(() => finishGift(gift, chosen || null));
      return true;
    }
    // 「选一只」有明确最优解时直接拿 —— 这种节点卡一次就是一章（化石、博士赠礼）。
    const advice = ids.length > 1 ? giftChoiceAdvice(ids) : null;
    if (advice) {
      const ball = gift.balls[advice.index];
      if (!ball || !ball.classList.contains("ready")) return true;
      runtime.giftChoice = { sig, at: Date.now() };
      if (runtime.giftAdvice !== sig) {
        runtime.giftAdvice = sig;
        const names = ids.map((id) => species(Number(id))?.n || id);
        const picked = species(Number(ids[advice.index]))?.n || ids[advice.index];
        log(`游戏让你选：${names.join(" / ")}。替你选「${picked}」—— ${advice.why}`);
      }
      await run(() => finishGift(gift, ball));
      return true;
    }
    const state = runtime.giftChoice;
    const fresh = !state || state.sig !== sig;
    if (fresh) {
      runtime.giftChoice = { sig, at: Date.now() };
      // 只有一个选项不叫选择：直接拿走，别打扰用户。
      if (ids.length > 1 && !force) {
        const names = ids.map((id) => species(Number(id))?.n || id);
        const wait = Math.round(GIFT_PICK_WAIT / 1_000);
        log(`游戏让你选：${names.join(" / ")}（两种差不多，没有明确更优的）。${wait} 秒内你可以自己在游戏里点，不选我替你选「${names[0]}」`);
        notifyUser("需要你选一只", `${names.join(" / ")} —— ${wait} 秒内自己点，不选我替你选「${names[0]}」`);
        return true;
      }
    } else if (ids.length > 1 && !force && Date.now() - state.at < GIFT_PICK_WAIT) {
      return true;
    }
    // 球还在掉下来（没有 .ready）时点不动（Rn 里第一句就 return），下一轮再来。
    const pick = gift.balls.find((ball) => ball.classList.contains("ready"));
    if (!pick) return true;
    if (ids.length > 1) {
      const name = species(Number(pick.dataset.id))?.n || pick.dataset.id;
      log(`超时没等到你的选择，替你选了「${name}」`);
    }
    await run(() => finishGift(gift, pick));
    return true;
  }

  // 需要**做选择**的弹窗一律不碰。助手自己会开盟友选择框（`.raid-dlg`，里面是
  // `[data-pick]` 选项），通用关闭逻辑一点 `.dc-x` 就把它关了，正在等 `[data-pick]`
  // 的那段代码当场超时；更糟的是兜底那个裸 `button` 可能落在某个选项上 —— 等于替你乱选一个。
  // 真机 2026-12-12 日志里的「有个弹窗点了关不掉：选择一位同伴 好友 星者无疆」就是这条。
  function choiceModal(modal) {
    if (!modal) return false;
    if (modal.classList?.contains?.("raid-dlg")) return true;
    return Boolean(modal.querySelector(".raid-dlg, [data-pick], .raid-pick, .raid-allies"));
  }

  // 结算 / 图鉴卡这类弹窗：只点弹窗自己身上的关闭按钮。
  async function dismissGameModal(timeout = 4_000) {
    // 丢档 / 花宝石的确认框一律不碰（见 DANGER_MODALS）。
    if (dangerModal()) return false;
    const modal = document.querySelector(".oc-modal, .dexcard-modal, #modal-root.open");
    if (!modal) return false;
    if (choiceModal(modal)) return false;
    const closer = modal.querySelector(".dc-x, .btn.gold, .dc-actions .btn, button");
    if (!closer) return false;
    await pacedClick(closer, "关闭弹窗");
    await sleep(220);
    return !document.querySelector(".oc-modal, .dexcard-modal, #modal-root.open");
  }

  // 图鉴卡 / 结算卡这类"没人管的普通弹窗"会把整页挡住：`gameOverlayOpen()` 恒真，
  // 每个动作都在等一个永远不会出现的界面。
  // 真机 2026-12-10 03:41：捕获结算的「大舌贝 异色」卡挡在队伍页上，自动伙伴练级点卡片
  // 只点在遮罩上，等「宝可梦详情」六秒超时 → diagnostic → 安全暂停，一停五小时没人知道。
  // 所以在 tick 里给它们一条统一出口：能关就关掉，关不掉就退避二十分钟，别每 tick 都点。
  const MODAL_RETRY_MS = 20 * 60 * 1000;

  async function dismissIdleModal() {
    if (dangerModal()) return false;
    const modal = document.querySelector(".oc-modal, .dexcard-modal, #modal-root.open");
    if (!modal) return false;
    // 要做选择的弹窗（盟友 / 队伍）不替人点：占住这一 tick，等它自己关掉。
    if (choiceModal(modal)) {
      const reason = "在等一个需要选择的弹窗（盟友 / 队伍），助手不替你乱点";
      if (runtime.modalWarned !== "choice") {
        runtime.modalWarned = "choice";
        log(`${reason} —— 等它自己关掉，或者你选完`);
      }
      runtime.autoSkip = reason;
      return true;
    }
    // 用户刚动过手（自己点开了详情/图鉴卡）就先别抢，八秒内不碰。
    if (Date.now() - Number(runtime.userInputAt || 0) < USER_FX_HANDOFF_MS) return true;
    const sig = `${modal.className || ""}|${(modal.textContent || "").trim().slice(0, 40)}`;
    if (runtime.modalSig === sig && Date.now() - Number(runtime.modalAt || 0) < MODAL_RETRY_MS) return true;
    runtime.modalSig = sig;
    runtime.modalAt = Date.now();
    const closed = await dismissGameModal();
    if (closed) {
      runtime.modalWarned = "";
      return true;
    }
    if (runtime.modalWarned !== sig) {
      runtime.modalWarned = sig;
      runtime.autoSkip = "有个弹窗关不掉，等你处理";
      log(`有个弹窗点了关不掉：${sig.split("|")[1] || sig} —— 先去界面里看一眼`, "error");
    }
    return true;
  }

  // ── 版本更新 / 刷新回场 ──────────────────────────────────────────────
  // 三件事串成一条链：游戏换了构建号 → 刷新 → 标题页点「继续」→ 关掉「欢迎回来」→ 恢复上次的任务。

  // 记住上次见过的构建号。第一次见到只记账不刷新，否则装脚本那一下就会把页面刷掉。
  function buildChanged() {
    const build = gameBuild();
    if (!build || build === "unknown") return null;
    const seen = settings.gameBuild || "";
    if (!seen) {
      settings.gameBuild = build;
      saveSettings();
      return null;
    }
    return seen === build ? null : { from: seen, to: build };
  }

  // ★ 游戏自己的「有新版本！」窗口（app d013573e60 的 V()）：
  //   a.UI.modal({className:"dexcard-modal up-modal", dismissable:false,
  //     body:"… Mise à jour disponible ! … Recharge le jeu …",
  //     actions:[{label:"Recharger", cls:"primary"}]})
  // 铺满屏幕、没有关闭按钮；点那颗唯一的按钮 = 游戏自己 `save()` + `location.reload()`。
  // 不点的话 `gameOverlayOpen()` 恒真 —— 助手每个动作都在等一个永远不会出现的界面。
  // 真机 2026-12-09 19:27 就是这个状态：推图目标「—」、进度 0，页面停在窗口上。
  const GAME_UPDATE_MODAL = "#modal-root.open .modal.up-modal";
  const GAME_RELOAD_LABEL = /^(?:重新加载|重新載入|重新读出|再次加载|重新加载游戏|Recharger|Reload|Nachladen|Recargar|Ricarica|再読み込み)$/i;
  // 我们自己点的这次刷新，和「换包后自动刷新」那条路要能分开记 —— 见 buildChanged 调用处。
  const GAME_RELOAD_KEY = "pca.gameReloadAt";

  // ── 挂机守护：崩溃页 / 失联过久 / 游戏心跳停更就重载 ──────────────────
  // 只做三件事，**不新开定时器**（用户脚本没有 service worker，起不了后台定时器）：
  //   ① 页面已经变成浏览器的崩溃页（喔唷，崩溃啦 / Aw, snap）→ 重载；
  //   ② 这一拍距上一拍超过一小时 → 说明标签页被冻结 / 休眠 / 挂起过，游戏自己的
  //      计时器和存档早就错位了 → 重载；
  //   ③ 游戏自己的心跳（存档 lastTick）在冒险页前台三分钟没动 → 游戏冻结，见下面
  //      gameHeartbeatStalled（2026-12-25 22:03 真机：团体战 0/150 卡了 20 分钟）。
  // 后台标签页最多被节流到一分钟一拍，所以一小时一定是真被挂住了，不是节流。
  // 防死循环：十分钟内最多重载三次，再不行就停手 + 通知，等人来看。
  // 重载只刷新网页：存档在 localStorage，不会丢。
  const WATCHDOG_STALE_MS = 60 * 60_000;
  const WATCHDOG_WINDOW_MS = 10 * 60_000;
  const WATCHDOG_MAX_RELOADS = 3;

  const CRASH_PAGE_TEXT = /喔唷，崩溃啦|喔唷，崩溃了|Aw,\s*snap|This page has crashed|页面已崩溃|ERR_(?:CONNECTION|CONTENT|SOCKET|NETWORK|EMPTY_RESPONSE)/i;

  // 助手自己的面板挂在 .topbar 里（页面最上面），推图页的挂机守护说明就写着
  // 「页面变成「喔唷，崩溃啦」…」当例子。面板开着时它一定落在 body.innerText 前 400 字里 ——
  // 真机 2026-12-23 23:22：面板展开 → 助手一加载就判「页面已经崩了」→ 一分钟内自动重载 3 次
  // → 「十分钟内已经自动重载 3 次还是不行，先停手」；游戏其实一直正常。
  // 所以先把自己的面板文字从整页文本里剔掉。
  function crashBodyText() {
    const body = document.body?.innerText || "";
    const panel = document.getElementById(PANEL_ID);
    if (!panel) return body;
    const own = panel.innerText || "";
    return own ? body.replace(own, "") : body;
  }

  function crashPage() {
    if (location.protocol === "chrome-error:") return true;
    const title = document.title || "";
    // 标题直接写着崩溃页文案就认（哪怕整页文字很长）。
    if (CRASH_PAGE_TEXT.test(title)) return true;
    const body = crashBodyText();
    // 真正的崩溃页 / 浏览器错误页整页只有几行字；正常游戏页有几千字。
    // 只在短页面上认，免得游戏里某条正常文字碰巧带 ERR_ 字样就被当成崩溃。
    if (body.length > 800) return false;
    return CRASH_PAGE_TEXT.test(body.slice(0, 400));
  }

  function watchdogReload(reason) {
    const now = Date.now();
    const history = (Array.isArray(settings.watchdogReloads) ? settings.watchdogReloads : [])
      .map((at) => Number(at) || 0)
      .filter((at) => at > 0 && now - at < WATCHDOG_WINDOW_MS);
    if (history.length >= WATCHDOG_MAX_RELOADS) {
      settings.watchdogReloads = history;
      saveSettings();
      if (!runtime.watchdogGaveUp) {
        runtime.watchdogGaveUp = true;
        log(`挂机守护：十分钟内已经自动重载 ${history.length} 次还是不行，先停手`, "error");
        notifyUser("挂机守护已停手", `十分钟内自动重载 ${history.length} 次都没救回来，页面需要你手动看一眼。`);
      }
      return false;
    }
    settings.watchdogReloads = [...history, now];
    saveSettings();
    try { sessionStorage.setItem("pca.reloadAt", String(now)); } catch { /* 隐身模式忽略 */ }
    log(`挂机守护：${reason}，重载页面（十分钟内第 ${history.length + 1} 次）`, "error");
    location.reload();
    return true;
  }

  // 每个 tick 最前面问一次。返回 true = 这一拍到此为止（页面正在重载）。
  function watchdogTick() {
    const now = Date.now();
    const last = Number(runtime.lastTickAt) || now;
    runtime.lastTickAt = now;
    if (!settings.watchdog) return false;
    if (crashPage()) return watchdogReload("页面已经崩了");
    // 暂停 / 让路给别的标签页时不算失联 —— 那是用户或脚本自己停的。
    if (runtime.paused || runtime.tabYield) return false;
    if (now - last > WATCHDOG_STALE_MS) {
      return watchdogReload(`脚本已经失联 ${Math.round((now - last) / 60_000)} 分钟`);
    }
    return false;
  }

  // ── 游戏自己的心跳停了（存档 lastTick 冻住）→ 整局卡死，重载页面 ──────
  // 真机 2026-12-25 22:03:29：刚开异色团体战，存档里 lastTick 停在 22:03:29 ——
  // 22:12 再导出还是它（updatedAt 倒被 22:12:20 那一下点击写成了新值），
  // 团体战一直 0/150、在线存档也不再推（上次在线保存 20 分钟前）。
  // 游戏冒险主循环每拍先看 `now - lastTick > 3e4`，超了只睡 500ms 空转；
  // lastTick 只由 5 秒心跳在「页面可见 + 没在补算（tt=false）+ 没停在未打的道馆」时刷新。
  // 补算（Ta）里一旦抛错 / 卡住把 tt 留在 true，就再没有谁把它放回 false —— 整局冻结，
  // 游戏自己没有恢复路径，唯一的办法是重新加载页面（存档在 localStorage，不会丢）。
  // 判据只取最硬的：冒险页在前台（这时「道馆停驻」那条不成立，见游戏里 parked 的
  // getter）+ 页面可见 + 存档 lastTick 三分钟没变。正常 5 秒动一次；离线补算最多停
  // ~50 秒（Cloud 8s + Clock 20s + 补算 20s），3 分钟是它的一倍半以上。
  // 后台标签页 / 不在冒险页 / 暂停 / 让路 / 有弹层开着时不算，计时起点往后推。
  const GAME_HB_STALL_MS = 3 * 60_000;

  function gameHeartbeatStalled(save) {
    const now = Date.now();
    const lastTick = Number(save?.lastTick) || 0;
    if (!lastTick) return false;
    const reset = () => { runtime.gameHbAt = now; };
    if (runtime.gameHbLast !== lastTick) {
      runtime.gameHbLast = lastTick;
      reset();
      return false;
    }
    if (!settings.watchdog) return false;
    if (runtime.paused || runtime.tabYield) { reset(); return false; }
    // 后台标签页游戏心跳里直接 return；不在冒险页时可能正停在未打的道馆（parked）——
    // 那两种都是游戏故意停的，不算。
    if (document.hidden) { reset(); return false; }
    if (!document.querySelector("#screen-adventure.active")) { reset(); return false; }
    // 确认框 / 结算弹层还开着：先让人看完，别在他眼前把页面刷掉。
    if (document.querySelector("#modal-root.open")) { reset(); return false; }
    if (!runtime.gameHbAt) { reset(); return false; }
    if (now - runtime.gameHbAt < GAME_HB_STALL_MS) return false;
    const at = new Date(lastTick).toTimeString().slice(0, 8);
    return watchdogReload(`游戏心跳停更 ${Math.round((now - runtime.gameHbAt) / 60_000)} 分钟（存档 lastTick 停在 ${at}）`);
  }

  function gameUpdateModal() {
    const modal = document.querySelector(GAME_UPDATE_MODAL);
    if (!modal) return null;
    // 这里刻意不用 elementNotBlocked：它要求 offsetParent 非空，而全屏弹层是 fixed，
    // 万一浏览器把它算成 null 就会「看得见却说点不了」，正好卡死我们要修的那一步。
    const buttons = [...modal.querySelectorAll(".modal-actions button, .modal-actions .btn")]
      .filter((element) => !element.disabled && !element.hidden);
    // 文案认不出时（游戏换语言 / 改字）退回到第一颗按钮 —— 这个窗口只有它一颗操作。
    const button = buttons.find((element) => GAME_RELOAD_LABEL.test((element.textContent || "").trim()))
      || buttons[0]
      || null;
    return { modal, button };
  }

  // 返回 true = 这一 tick 被这个窗口占住了，后面的动作别再对着遮罩空转。
  async function acceptGameUpdate() {
    const found = gameUpdateModal();
    if (!found) return false;
    if (!settings.autoReloadUpdate) {
      if (runtime.gameUpdateHint !== found.modal.textContent) {
        runtime.gameUpdateHint = found.modal.textContent;
        log("游戏有新版本，但「换包时刷新页面」关着 —— 这一步留给你自己点「重新加载」", "error");
        notifyUser("游戏有新版本", "游戏停在「有新版本」窗口上。打开设置里的「换包时刷新页面」，或者自己点一下「重新加载」。");
      }
      return true;
    }
    if (!found.button) return true;
    // 点过一次没反应（遮罩动画没走完 / 事件被吃掉）就别连着点，20 秒后再来。
    const last = Number(runtime.gameUpdateAt || 0);
    if (Date.now() - last < 20_000) return true;
    runtime.gameUpdateAt = Date.now();
    try { sessionStorage.setItem(GAME_RELOAD_KEY, String(Date.now())); } catch { /* 隐身模式忽略 */ }
    log("游戏更新：停在「有新版本」窗口，点「重新加载」（游戏自己会先存档）");
    await pacedClick(found.button, "重新加载游戏");
    return true;
  }

  // 刷新可能停在标题页。只有按钮写着「继续」才点 —— 写「新游戏」说明没登录态，
  // 点下去会开一个新档，那绝对不能碰。
  async function recoverFromTitleScreen() {
    if (!settings.autoReloadUpdate) return false;
    const go = document.querySelector(LAUNCH.go);
    if (!go) return false;
    if (document.querySelector(LAUNCH.login)) return false;
    if (!LAUNCH.continueText.test((go.textContent || "").trim())) return false;
    if (runtime.launchTries >= 3) return false;
    runtime.launchTries = (runtime.launchTries || 0) + 1;
    await exclusive("继续游戏", async () => {
      await pacedClick(go, "继续游戏");
      await waitFor(() => !document.querySelector(LAUNCH.go), { label: "进入游戏", timeout: 15_000 });
    });
    log("停在标题页，已点「继续」回到游戏");
    return true;
  }

  // 「欢迎回来！」结算窗会盖住整个界面，自动任务全被挡住，进来先关掉它。
  async function dismissWelcomeBack() {
    if (!settings.autoReloadUpdate) return false;
    const modal = document.querySelector(".oc-modal, .dexcard-modal");
    if (!modal) return false;
    if (!/欢迎回来|Bon retour|Welcome back/i.test(modal.textContent || "")) return false;
    await exclusive("关闭欢迎回来", async () => {
      const ok = modal.querySelector(".btn.gold, .btn.primary, .dc-actions .btn, .dc-x");
      if (!ok) throw new Error("「欢迎回来」窗口里没有可点的按钮");
      await pacedClick(ok, "关闭欢迎回来");
      await waitFor(() => !document.querySelector(".oc-modal, .dexcard-modal"), { label: "关闭欢迎回来", timeout: 6_000 });
    });
    log("已关掉「欢迎回来」结算窗口");
    return true;
  }

  // 刷新会不会把正在跑的任务弄丢？会话记在 localStorage 里，回场后照原样接着跑。
  async function resumeLastSession() {
    if (!settings.autoReloadUpdate || !settings.autoResume) return false;
    const session = readSession();
    if (!session?.running || !SESSION_MODES.includes(session.mode)) return false;
    // 隔了太久的那份记录别信，用户可能早就不想跑了。
    if (Date.now() - Number(session.at || 0) > SESSION_STALE) return false;
    if (runtime.mode === session.mode) return false;
    if (runtime.resumeTried) return false;
    runtime.resumeTried = true;
    const labels = { push: "推图", collect: "普通图鉴收集", roaming: "神兽收集", combined: "协同收集", mega: "超级石收集" };
    log(`检测到上次未结束的${labels[session.mode]}任务，自动接着跑`);
    startMode(session.mode);
    return true;
  }


  // ── 地下通道：自动远征 ──────────────────────────────────────────────
  const UG_BAY = ".ug-bay[data-bay]";

  // ── 活动（糖果工厂 / 宝可方块）───────────────────────────────────────────
  // 两个页面都寄生在 #screen-raid 里，靠 [data-raid-page] 切子页；
  // 队伍面板都是游戏同一个 EventTeam（#evt-pick）。
  const CANDY = {
    root: "#candy-root",
    tab: '[data-raid-page="candy"]',
    team: "[data-cr-team]",
    go: "[data-cr-go]",
    from: "[data-cr-from]",
    slots: 6,
    // 同一趟最多点几次「继续挑战」。点多了还在原地 = 卡住了，当天放弃。
    resumeLimit: 12,
  };
  const BLOC = {
    root: "#bloc-root",
    tab: '[data-raid-page="bloc"]',
    team: "[data-bb-team]",
    go: "[data-bb-go]",
  };
  const EVT_PICK = "#evt-pick";
  const EVT_TEAM_SLOT = "#evt-team .slot.filled";
  const EVT_PC_CELL = "#evt-pc .pc-cell";

  function evtPickOpen() {
    return document.querySelector(`${EVT_PICK}.open`);
  }

  function evtPickClose() {
    return document.querySelector(`${EVT_PICK} [data-evt-close]`);
  }

  // 等界面回到 idle，再切去团体战页；切完等目标子页渲染出来。
  // optional：入口按钮不存在时返回 null 而不是抛错 —— 宝可方块要打通合众才出现在首页，
  // 没解锁时天天抛错会把诊断日志刷满，也会一直被当成「失败」反复重试。
  //
  // ★ 真机踩过的坑（2026-12-03）：团体战首页那几张大卡片（糖果工厂 / 宝可方块 /
  // 对战塔）**只在 We==="home" 时渲染**，进了子页就被 innerHTML 换掉。所以
  // 「先找卡片再点」在"已经停在子页"时必然等不到 —— 日志里那句「等待糖果工厂页超时」
  // 就是这么来的，而截图里页面明明开得好好的（游戏会记住上次停在哪一页）。
  // 顺序改成：先看目标子页在不在 → 卡片也不在就先退回首页 → 再点卡片。
  async function gotoRaidPage(tabSelector, rootSelector, label, { optional = false } = {}) {
    await openGameScreen("raid");
    // 已经在目标子页：什么都不用点，直接用它。
    const here = document.querySelector(rootSelector);
    if (here) return here;
    // 卡片已经在首页上（没进过子页 / 刚从别的页进来）：直接点，别多此一举。
    if (!document.querySelector(tabSelector)) {
      // 停在别的子页（方块 / 塔 / 彩晶）：卡片只长在首页，得先回首页。
      // ★ bd2af65dff 起首页的返回按钮 `[data-raid-page="home"]` 没了，子页的返回改成
      //   动态生成的 `.rh-back[data-raid-page]`，光靠选择器不一定认得到。更稳的办法是
      //   再点一次侧栏「活动」：游戏的 App.show 即使当前就在这一页也会重跑 `enter()`，
      //   而 `raid.enter()` 里写的是 `Je = Ge || "home"` —— 子页被重置回首页，卡片就渲染出来了。
      const navButton = findScreenButton("raid");
      if (navButton) {
        const landed = await clickNavEntry(navButton, "回到活动首页");
        if (!landed) {
          if (optional) return null;
          throw new Error("活动入口被折叠的分组挡住");
        }
      }
    }
    const tab = await waitFor(() => document.querySelector(tabSelector), { label, timeout: 8_000 })
      .catch((error) => {
        if (optional) return null;
        throw error;
      });
    if (!tab) return null;
    await pacedClick(tab, label);
    return waitFor(() => document.querySelector(rootSelector), { label, timeout: 10_000 })
      .catch((error) => {
        if (optional) return null;
        throw error;
      });
  }

  // 精灵等级从 PC 格的文本里读（格子写的是「Nv. 100」，超过等级上限时是 <s>100</s>120）。
  function evtCellLevel(cell) {
    const text = cell?.textContent || "";
    const hit = /(\d{1,3})\s*$/.exec(text.trim());
    return hit ? Number(hit[1]) : 0;
  }

  // 今日清单里那五个开关。放在一处，行内勾选后就能知道该重算清单。
  const DAILY_SETTING_KEYS = new Set(["autoPension", "autoCandy", "autoBloc", "autoUnderground", "prioritizeDailyRaid"]);
  // 重新勾上这些开关时，把「今天放弃」的记账一起清掉 —— 用户想再试一次就该能试。
  const DAILY_RETRY_KEYS = {
    autoCandy: { skip: "candySkipDay", key: "candy" },
    autoBloc: { skip: "blocSkipDay", key: "bloc" },
    autoUnderground: { skip: "ugSkipDay", key: "underground" },
  };

  // 今天还剩什么没做 —— 做完的从清单里划掉，不用自己去翻各个页面。
  // 每一行同时也挂着这一项的总开关：勾/取消就地生效，不用再跳到别的页签去找。
  // setting = 控制这一项的设置键；on 可以另给（地下通道要等解锁）——
  // 那时开关仍然可点，只是这一行显示成"未解锁 / 未开启"。
  // dryRun：自检只想知道"现在什么状态"，不许顺手改任何记账 ——
  // 不然一次自检就会把「今天的地下计数校正」用掉，诊断动作本身成了副作用。
  function dailyChecklist(save, { dryRun = false } = {}) {
    const day = ugParisDay();
    const rows = [];
    const add = (key, label, setting, done, doneText, todoText, onOverride = null) => {
      const on = onOverride == null ? Boolean(settings[setting]) : Boolean(onOverride);
      rows.push({ key, label, setting, on, done: Boolean(on && done), text: !on ? t("dailyOff") : (done ? doneText : todoText) });
    };

    const eggs = Array.isArray(save?.pension?.eggs) ? save.pension.eggs : [];
    const readyEggs = eggs.filter((egg) => Number(egg?.hatchAt) && Number(egg.hatchAt) <= Date.now()).length;
    add("pension", t("dailyPension"), "autoPension", readyEggs === 0,
      t("dailyPensionOk"), t("dailyPensionLeft").replace("{n}", readyEggs),
      settings.autoPension || settings.penAutoHatch);

    // 糖果：一天一趟（卡洛斯联盟通关后每天两趟），中途停下要接着点「继续挑战」。
    // 完成判据看存档（`candy.played` = 开跑那天、`run` 为空、`runs` 跑满当天趟数），
    // 不再依赖"我们有没有去看过页面"。页面确认过的记账（candyPlayedDay）只是补一笔。
    // 推图 / 收集在跑、又不是"每日优先"挡着的时候，糖果是让路的 ——
    // 真机 2026-12-05：用户问「为啥糖果没跑」，面板却只写「今天还没跑」，谁也不解释原因。
    // 261208.2 起脚本一启动就先做每日（见 dailyHoldTick），那种情况下这一行改说「每日优先」。
    const candyDone = candyFinishedToday(save) || settings.candySkipDay === day;
    const candyBusy = runtime.mode !== "idle" && !runtime.dailyHold;
    // 今日团体战没打完时糖果在排队等它 —— 这一行要说等什么，不然看着像没在干活。
    const candyWaitingRaid = Boolean(save?.adv?.event?.raid) && !candyDone;
    // 新包卡洛斯通关后每天两趟：第 1 趟跑完别写「今天还没跑」，如实说还剩一趟。
    const candyRuns = Number(save?.candy?.runs) >= 1 ? Number(save.candy.runs) : 1;
    const candyNeedMore = !candyDone
      && !save?.candy?.run
      && String(save?.candy?.played || "") === day
      && candyRuns >= 1
      && candyRuns < dailyRunsPerDay(save);
    add("candy", t("dailyCandy"), "autoCandy", candyDone,
      t("dailyCandyOk"),
      settings.candySkipDay === day
        ? t("dailyCandySkipped")
        : (settings.candyLockedDay === day
          ? t("candyLocked")
          : (save?.candy?.run
            ? t("dailyCandyRunning")
            : (candyNeedMore
              ? t("dailyCandyOneLeft")
              : (candyWaitingRaid
                ? t("dailyCandyWaitingRaid")
                : (candyBusy ? t("dailyCandyWaitingBusy") : (runtime.dailyHold ? t("dailyHoldQueued") : t("dailyCandyTodo"))))))));

    // 方块要打通合众才会出现在团体战首页；解锁前那条线整天不出现，清单里如实标「未解锁」。
    add("bloc", t("dailyBloc"), "autoBloc", blocFinishedToday(save),
      t("dailyBlocOk"),
      settings.blocLockedDay === day
        ? t("blocLocked")
        : (runtime.dailyHold && !blocFinishedToday(save) ? t("dailyHoldQueued") : t("dailyBlocTodo")));

    let ugDone = false;
    let ugUnlocked = false;
    let ugLeft = 0;
    try {
      const work = ugAutoWork(save, { dryRun });
      if (work) {
        ugUnlocked = true;
        ugLeft = work.left;
        // 次数用完，且没有跑完等着领的 —— 今天这条线就算收工。
        ugDone = work.left === 0 && work.ready === 0;
      }
    } catch { /* 存档还没读到就先当待办 */ }
    add("underground", t("dailyUg"), "autoUnderground", ugDone,
      t("dailyUgOk"), ugUnlocked ? t("dailyUgLeft").replace("{n}", ugLeft) : t("dailyUgLocked"),
      settings.autoUnderground && ugUnlocked);

    // 团体战：完成状态来自我们自己确认过的日期（游戏存档里没有"今天打完没"这种字段）。
    // 没确认过时只能报"还没打"——所以文案不写死，进行中/入口不可用都分开说。
    const raidTodo = runtime.dailyRaidRetryAt > Date.now()
      ? t("dailyRaidWait")
      : (save?.candy?.run || save?.adv?.tower?.kind === "candy"
        ? t("dailyRaidWaitingCandy")
        : (runtime.dailyRaidActiveRegion ? t("dailyRaidActive") : t("dailyRaidTodo")));
    add("raid", t("dailyRaid"), "prioritizeDailyRaid", settings.raidDoneDay === day,
      t("dailyRaidOk"), raidTodo);

    return rows;
  }

  // 糖果工厂唯一的「推荐」来源：游戏自己算好的属性克制标记。
  // EventTeam 里 je(edge) 会给克制今日属性的格子加 .eff-up，我们只认这个类。
  // 没有标记（等级还够不着 cap）时才退回按等级排序。
  // 注意：克制标记通常只有一两只有，不能「有就只用克制的」—— 队伍要凑满 6 只，
  // 所以克制的一律排前面，剩下的按等级补齐（真机上曾经只配了 1 只就是这个原因）。
  function candyCandidates() {
    const cells = [...document.querySelectorAll(EVT_PC_CELL)];
    return cells
      .map((cell) => ({ cell, level: evtCellLevel(cell), edge: cell.classList.contains("eff-up") }))
      .sort((a, b) => (b.edge - a.edge) || (b.level - a.level));
  }

  async function clearEvtTeam() {
    for (let guard = 0; guard < 12; guard += 1) {
      const filled = document.querySelector(EVT_TEAM_SLOT);
      if (!filled) return;
      await pacedClick(filled, "清空队伍");
      await sleep(140);
    }
  }

  async function fillCandyTeam() {
    const pick = await waitFor(evtPickOpen, { label: "队伍面板", timeout: 6_000 });
    await clearEvtTeam();
    const pool = candyCandidates().slice(0, CANDY.slots);
    if (!pool.length) {
      throw new Error("队伍面板里没有可选的宝可梦");
    }
    for (const row of pool) {
      await pacedClick(row.cell, "加入队伍");
      await sleep(140);
    }
    return pool.length;
  }

  // 糖果工厂的页面状态靠**按钮组合**认，不看文案（中/法/英三套都会变）：
  //   played   没有 [data-cr-go]，那块禁用的 .mp-go 按钮本身就是倒计时（里面有 [data-cr-timer]）
  //   watching [data-cr-follow]「观看挑战」—— run 正在冒险页里跑，本页没得点
  //   resume   [data-cr-go] + [data-cr-stop] —— 中途停下，可以「继续挑战」
  //   start    只有 [data-cr-go]（可点）—— 还没开跑
  //   team     [data-cr-go] 禁用 + 有队伍面板 / 今日属性：今天还没配队
  //   day      [data-cr-go] 禁用 + 没有今日属性：云端日计划还没到（或加载失败）
  //   locked   [data-cr-go] 禁用 + 没有队伍面板：丰缘联盟没通关
  // 0.22.12 及以前只认「开始挑战」，点完就把 candyRunDay 记成今天已完成，于是
  // 「继续挑战」再也没人点 —— 队伍停在第 58 层不动，用户看到的就是"卡住了"。
  // 261216 修：新包把「Nouveau run dans …」也挂到了标题栏（非 played 状态也有 [data-cr-timer]），
  // 只看整个 root 会把禁用按钮的 team / day / locked 全认成 played —— 于是「没打却显示今天跑完了」。
  function candyPageState(root = document.querySelector(CANDY.root)) {
    if (!root) return "missing";
    const go = root.querySelector(CANDY.go);
    if (go && !go.disabled) return root.querySelector("[data-cr-stop]") ? "resume" : "start";
    if (root.querySelector("[data-cr-follow]")) return "watching";
    if (root.querySelector(".mp-go [data-cr-timer]")) return "played";
    if (go) {
      if (!root.querySelector(".cr-team")) return "locked";
      return root.querySelector(".cr-type") ? "team" : "day";
    }
    return "unknown";
  }

  // 每天能跑几趟：新包（构建 784c82c0ab）起 CONFIG.CANDY_RUN.MORE = ["kalos"]、
  // CONFIG.BLOC_BOSS.MORE = ["kalos"]，卡洛斯联盟通关后每天各多一趟。
  function dailyRunsPerDay(save) {
    return 1 + (regionChampionDone(save, "kalos") ? 1 : 0);
  }

  // 「今天打完了没」存档里就有答案，不用去看页面。
  // 游戏 `E()` 把 `played` 记成**开跑那天**的日期键（`Intl` Europe/Paris，和 ugParisDay 同一套），
  // `run` 为空 = 这趟已经结束（`finish()` 里 `E().run = null`），`runs` = 今天已开了几趟
  // （`newRun()` 里 `runs = played === 今天 ? (runs ?? 1) + 1 : 1`）。
  // 所以 `played === 今天 && !run && runs >= 当天趟数` 才是"今天的挑战已完成"。
  // 旧包存档没有 runs 字段，按 1 趟算。
  // 为什么不能只靠看页面：推图期间糖果是让路的（0.22.8），我们根本不会去糖果页，
  // 于是 `candyPlayedDay` 永远记不上，清单就一直撒谎说"进行中，会接着点继续挑战"
  // （真机 2026-12-04 12:56：游戏上写着"今天的挑战已完成 20/25"，面板还说进行中）。
  function candyDoneToday(save) {
    const candy = save?.candy;
    if (!candy || candy.run) return false;
    if (String(candy.played || "") !== ugParisDay()) return false;
    const runs = Number(candy.runs) >= 1 ? Number(candy.runs) : 1;
    return runs >= dailyRunsPerDay(save);
  }

  // 今天算不算收工（清单 / 调度共用）：存档说跑满，或页面上确认过（candyPlayedDay = 今天）。
  // 旧版（≤261213.3）会把「第 1 趟跑完、卡洛斯后还能再跑」误记成已完成 ——
  // 存档明说今天只跑了 1 趟、还能再跑时，那笔旧账不认，回去跑第 2 趟。
  function candyFinishedToday(save) {
    if (candyDoneToday(save)) return true;
    if (settings.candyPlayedDay !== ugParisDay()) return false;
    const candy = save?.candy;
    const runs = Number(candy?.runs);
    if (candy && !candy.run && String(candy.played || "") === ugParisDay()
      && runs >= 1 && runs < dailyRunsPerDay(save)) return false;
    return true;
  }

  // 方块 boss 同样有 runs（每次攻击 +1）和 MORE:["kalos"]，判据与糖果一样。
  // 旧版只记 `blocRunDay`（点完攻击就写），卡洛斯后第 1 次攻击完就会被当成今天打完了。
  function blocDoneToday(save) {
    const bloc = save?.bloc;
    if (!bloc) return false;
    if (String(bloc.played || "") !== ugParisDay()) return false;
    const runs = Number(bloc.runs) >= 1 ? Number(bloc.runs) : 1;
    return runs >= dailyRunsPerDay(save);
  }

  function blocFinishedToday(save) {
    if (blocDoneToday(save)) return true;
    if (settings.blocRunDay !== ugParisDay()) return false;
    const bloc = save?.bloc;
    const runs = Number(bloc?.runs);
    if (bloc && String(bloc.played || "") === ugParisDay()
      && runs >= 1 && runs < dailyRunsPerDay(save)) return false;
    return true;
  }

  // 糖果工厂：一天一趟（卡洛斯后两趟），中途可以「继续挑战」。开跑、接着跑、跑完、认不出 —— 分开办。
  async function candyAutoTick() {
    if (!settings.autoCandy) return false;
    const save = readSave();
    if (save?.adv?.battle || save?.adv?.pending) return false;

    const day = ugParisDay();
    // 今天已经放弃：不碰这个页面。
    if (settings.candySkipDay === day) return autoSkip(t("autoSkipCandy"));
    // 今天已经确认过（页面看到过「今天打完了」倒计时）：不碰这个页面。
    // 只有旧版误记的 candyPlayedDay 会被 candyFinishedToday 否掉 —— 那种情况清掉旧账，接着去跑。
    if (settings.candyPlayedDay === day && candyFinishedToday(save)) {
      if (candyDoneToday(save) && settings.candyRunDay !== day) {
        settings.candyRunDay = day;
        saveSettings();
      }
      return autoSkip(t("autoSkipCandy"));
    }
    if (settings.candyPlayedDay === day) {
      settings.candyPlayedDay = "";
      saveSettings();
    }

    // 存档说今天跑满也要开一次页面确认：新包云端可能把当天的糖果重掷（day 带 reset），
    // 重掷后 played 还是今天、页面却已经允许再跑一趟。以前凭存档直接跳过，
    // 结果就是「没打却显示今天跑完了」。
    await gotoRaidPage(CANDY.tab, CANDY.root, "糖果工厂页");
    await sleep(400);

    // 等一个"能认出来"的状态；day = 云端日计划还没到（加载中），也先等；
    // 认不出就交给上层计失败（连续三次当天跳过）。
    let state = await waitFor(() => {
      const value = candyPageState();
      return value === "missing" || value === "unknown" || value === "day" ? null : value;
    }, { label: "糖果工厂按钮", timeout: 10_000 }).catch(() => "");
    if (!state) {
      const last = candyPageState();
      if (last === "day") {
        // 云端日计划还没到 / 暂时拿不到：不是失败，下一轮再看。
        autoNote("candy", "今日糖果日计划还没到，稍后再看");
        return false;
      }
      state = last;
    }

    if (state === "played") {
      settings.candyPlayedDay = day;
      settings.candyRunDay = day;
      saveSettings();
      autoNote("candy", "今日挑战已完成");
      return autoSkip(t("autoSkipCandy"));
    }
    if (state === "locked") {
      // 丰缘联盟还没通关：糖果工厂入口都不开，当天不再往团体战页跑。
      settings.candyLockedDay = day;
      saveSettings();
      return autoSkip(t("candyLocked"));
    }
    if (state === "watching") {
      // 正在冒险页里打：本页什么都不用点，等这一趟自己结束。
      autoNote("candy", "正在打，等这一趟结束");
      return false;
    }
    if (state === "unknown" || state === "busy" || state === "missing") {
      throw new Error(`糖果工厂页没认出可用状态（${state}）`);
    }

    if (state === "resume") {
      // 同一趟点了太多次还在原地 = 点了也不往前走，别死磕。
      runtime.candyResumes = (Number(runtime.candyResumes) || 0) + 1;
      if (runtime.candyResumes > CANDY.resumeLimit) {
        settings.candySkipDay = day;
        saveSettings();
        autoNote("candy", "继续挑战点了也不动，今天跳过");
        throw new Error(`已经点了 ${runtime.candyResumes} 次「继续挑战」还在原地`);
      }
      await pacedClick(document.querySelector(`${CANDY.root} ${CANDY.go}`), "继续挑战");
      settings.candyRunDay = day;
      saveSettings();
      autoNote("candy", `已点继续挑战（第 ${runtime.candyResumes} 次）`);
      log(`糖果工厂：接着打今天的挑战（第 ${runtime.candyResumes} 次）`, "info");
      return true;
    }

    // state === "start"（配过队、按钮可点）或 "team"（今天还没配队、按钮禁用）：
    // 都先走配队流程，配完了按钮就会变可点。
    // 起点层：号数越大越省时间，游戏只开放已经爬到的档位。
    const deepest = Number(readSave()?.candy?.best) || 0;
    const fromButtons = [...document.querySelectorAll(`${CANDY.root} ${CANDY.from}:not([disabled])`)];
    if (fromButtons.length) {
      const best = fromButtons
        .map((button) => ({ button, floor: Number(button.dataset.crFrom) || 1 }))
        .filter((row) => row.floor <= Math.max(1, deepest))
        .sort((a, b) => b.floor - a.floor)[0];
      if (best) {
        await pacedClick(best.button, "选起点层");
        await sleep(200);
      }
    }

    const team = document.querySelector(`${CANDY.root} ${CANDY.team}`);
    if (!team) throw new Error("找不到糖果工厂的选队入口");
    await pacedClick(team, "打开糖果工厂队伍");
    const picked = await fillCandyTeam();
    const close = evtPickClose();
    if (close) {
      await pacedClick(close, "关闭队伍面板");
      await waitFor(() => !evtPickOpen(), { label: "关闭队伍面板", timeout: 5_000 });
    }
    await sleep(300);

    const start = await waitFor(() => {
      const button = document.querySelector(CANDY.go);
      return button && !button.disabled ? button : null;
    }, { label: "开始挑战", timeout: 6_000 });
    await pacedClick(start, "开始挑战");
    await sleep(900);

    settings.candyRunDay = day;
    settings.candySkipDay = "";
    saveSettings();
    runtime.candyResumes = 0;
    autoNote("candy", `已配 ${picked} 只并开跑`);
    log(`糖果工厂：按游戏克制标记配了 ${picked} 只，已开始今日挑战`, "info");
    return true;
  }

  // 宝可方块：有首领时游戏自己的「优化」按钮就在面板里，直接用它。
  async function blocAutoTick() {
    if (!settings.autoBloc) return false;
    const save = readSave();
    if (save?.adv?.battle || save?.adv?.pending) return false;
    const day = ugParisDay();
    // 连续认不出状态之后当天不再来（由 autoRun 的 giveUpDay 记账）。
    if (settings.blocSkipDay === day) return autoSkip(t("autoSkipBloc"));
    // 今天已经打满（存档 runs 够数，或页面确认过「明天再来」）：不碰这个页面。
    // 卡洛斯联盟通关后每天两次攻击（MORE:["kalos"]）—— 第 1 次打完 runs=1 < 2，
    // blocFinishedToday 会否掉「已打完」，于是下一轮接着打第 2 次。
    if (settings.blocRunDay === day || blocDoneToday(save)) {
      if (blocFinishedToday(save)) {
        if (blocDoneToday(save) && settings.blocRunDay !== day) {
          settings.blocRunDay = day;
          saveSettings();
        }
        return autoSkip(t("autoSkipBloc"));
      }
      // 旧版只认 blocRunDay（点完一次攻击就记今天做完）：卡洛斯后第 1 次就被误记，清掉重来。
      settings.blocRunDay = "";
      saveSettings();
    }

    const blocRoot = await gotoRaidPage(BLOC.tab, BLOC.root, "宝可方块页", { optional: true });
    if (!blocRoot) {
      // 团体战首页没有方块入口，就是还没打通合众。当天不再尝试，也不要在清单里冒充「已完成」。
      settings.blocLockedDay = ugParisDay();
      saveSettings();
      return autoSkip(t("blocLocked"));
    }

    // 游戏按状态渲染按钮（242da9ca97）：
    //   今天已打 → 一个 .mp-go[disabled]，data-bb-go 和 data-bb-team 都没有
    //   还没队伍 → 只有 data-bb-team（「Choisir l'équipe」）
    //   已配好队 → .bb-acts 里同时有 data-bb-team（「Changer」）和 data-bb-go（「Attaquer」）
    // 所以「没有 data-bb-go」不等于今天做完了，必须先看有没有 data-bb-team。
    const found = await waitFor(() => {
      const root = document.querySelector(BLOC.root);
      if (!root) return null;
      const go = root.querySelector(BLOC.go);
      if (go) return { go };
      const team = root.querySelector(BLOC.team);
      if (team) return { team };
      if (root.querySelector(".mp-go")) return { done: true };
      // 巴黎零点换日那几分钟，今日节目还没由云端下发，游戏整页只画一块 `.pg-empty`：
      // 「Le programme du jour arrive dans quelques minutes.」/「Chargement…」/连不上「…pas pu être chargé…」。
      // 真机 2026-12-20 07:02（= 巴黎 00:02）就撞在这：旧代码干等 8 秒抛错，三次失败把今天整天跳过。
      const empty = root.querySelector(".pg-empty");
      return empty ? { waiting: (empty.textContent || "").replace(/\s+/g, " ").trim() || "加载中" } : null;
    }, { label: "宝可方块按钮", timeout: 8_000 }).catch(() => null);

    if (!found) throw new Error("宝可方块页没渲染出按钮");

    if (found.waiting) {
      // 这不是页面坏了：别抛错（抛错三次会记成「今天先跳过」）。记一条日志、2 分钟后再来看
      // （autoRun 的 ok 冷却），今天照常还能打。
      if (runtime.blocWaitingNote !== found.waiting) {
        runtime.blocWaitingNote = found.waiting;
        log(`宝可方块：今日节目还没出来（${found.waiting}），过一会儿再看`, "info");
      }
      autoNote("bloc", "今日节目还没加载出来，等一会儿再看");
      return autoSkip(found.waiting);
    }
    runtime.blocWaitingNote = "";

    if (found.done) {
      settings.blocRunDay = ugParisDay();
      saveSettings();
      return autoSkip(t("autoSkipBloc"));
    }

    if (found.go?.disabled) {
      // 按钮被写成「攻击中…」时游戏正在放攻击动画，今天其实已经开打了。
      settings.blocRunDay = ugParisDay();
      saveSettings();
      autoNote("bloc", "今日攻击进行中");
      return true;
    }

    // 攻击前先点游戏自己的「Optimiser」（#evt-opt）：**队伍已经配好、data-bb-go 在位时也要点**。
    // 宝可方块 Boss 每天换属性，昨天配好的队伍今天未必最强；已配队时游戏仍然渲染
    // 「Changer」(data-bb-team)，点开队伍面板就能看到 #evt-opt。没有首领时该按钮不存在。
    const opener = found.go
      ? document.querySelector(BLOC.root)?.querySelector(BLOC.team) || null
      : found.team;
    let optimize = null;
    if (opener) {
      await pacedClick(opener, "打开方块队伍");
      await waitFor(evtPickOpen, { label: "队伍面板", timeout: 6_000 });
      // 有首领时 noBoss 为 false，游戏才会渲染这个按钮；没有就说明今天没首领。
      const button = document.querySelector(`${EVT_PICK} #evt-opt`);
      if (button) {
        optimize = button;
        await pacedClick(button, "游戏优化配队");
        await sleep(400);
      }
      const close = evtPickClose();
      if (close) {
        await pacedClick(close, "关闭队伍面板");
        await waitFor(() => !evtPickOpen(), { label: "关闭队伍面板", timeout: 5_000 });
      }
      await sleep(300);
    } else if (!found.go) {
      throw new Error("宝可方块页没渲染出队伍按钮");
    }

    if (found.go && !optimize) {
      // 旧版页面没有「Changer」按钮、或今天没首领没得优化：队伍已就绪，直接攻击。
      // 开过面板又关掉时页面可能已重绘 —— 旧节点断开了就重新取一个「攻击」按钮。
      const direct = found.go.isConnected !== false && !found.go.disabled
        ? found.go
        : await waitFor(() => {
          const button = document.querySelector(`${BLOC.root} ${BLOC.go}`);
          return button && !button.disabled ? button : null;
        }, { label: "攻击按钮", timeout: 6_000 });
      await pacedClick(direct, "攻击");
      settings.blocRunDay = ugParisDay();
      saveSettings();
      autoNote("bloc", "已有队伍，直接攻击");
      log("宝可方块：队伍已就绪，直接开始今日攻击", "info");
      return true;
    }

    const attack = await waitFor(() => {
      const button = document.querySelector(`${BLOC.root} ${BLOC.go}`);
      return button && !button.disabled ? button : null;
    }, { label: "攻击按钮", timeout: 6_000 });
    await pacedClick(attack, "攻击");
    await sleep(700);

    settings.blocRunDay = ugParisDay();
    saveSettings();
    autoNote("bloc", optimize ? "用游戏优化配队并攻击" : "配队并攻击");
    log(optimize ? "宝可方块：已用游戏优化配队并开始今日攻击" : "宝可方块：已配置队伍并开始今日攻击", "info");
    return true;
  }

  // ── 对战塔（每周）──────────────────────────────────────────────────────
  // 塔和糖果工厂 / 宝可方块最大的不同：**没有选队按钮**。游戏自己从 PC 里按种族值总和
  // 从强到弱上（`newRun()`），每物种只上一次、中途不回复，差 MARGIN(10) 级以上的自动休息。
  // 所以助手只做一件事 —— 点游戏自己的「开始 / 继续」。`[data-tw-quit]`（放弃）永远不点：
  // 它的回调会 `leaveTower()` + 重开一趟，把这一趟的层数白扔掉。
  const TOWER = {
    root: "#tower-root",
    // ★ 塔不在「活动」页里：游戏给塔单开了一屏（#screen-tower），入口是侧栏的
    //   [data-screen="tower"]。而且 #tower-root 是 boot.js 写死的静态壳 ——
    //   不管人在哪一屏，document.querySelector("#tower-root") 都拿得到（空的/旧的）。
    //   所以进塔页只能走 openGameScreen("tower")，并且必须先确认 #screen-tower.active。
    go: "[data-tw-go]",
    follow: "[data-tw-follow]",
    quit: "[data-tw-quit]", // 只用来认状态，绝不点
    towerTab: '[data-tw-tab="tower"]',
    // 同一趟最多点几次「继续」。点多了还在原地 = 卡住了，本周放弃。
    resumeLimit: 8,
    // 连着认不出页面状态几次就本周不再碰（塔一周才换一次，别死磕一整周）。
    giveUpAt: 3,
    // 按钮一直禁用（云端锁定 / PC 里没有可出战的宝可梦）时，最多探几次就收手。
    busyLimit: 5,
  };

  // 塔页的状态同样靠**按钮组合**认，不看文案（中/法/英三套都会变）。
  // 游戏 `A(M)` 渲染时三态互斥：
  //   watching [data-tw-follow]「跟随」—— run 正在冒险页里跑，本页没得点
  //   resume   [data-tw-go] + [data-tw-quit] —— 中途停下，可以「继续」
  //   start    只有 [data-tw-go] —— 还没开跑
  //   busy     [data-tw-go] 但 disabled —— 云端锁定（`Cloud.hold`）或 PC 里没有可出战的
  //   shop     停在「商店」页签上：上面三种按钮都不渲染，得先切回「塔」页签
  function towerPageState(root = document.querySelector(TOWER.root)) {
    // #tower-root 是静态壳：人不在塔屏时它照样在文档里，里面是空的或上一次的旧内容。
    if (!root || !gameScreenActive("tower")) return "missing";
    if (root.querySelector(TOWER.follow)) return "watching";
    const go = root.querySelector(TOWER.go);
    if (go && !go.disabled) return root.querySelector(TOWER.quit) ? "resume" : "start";
    if (go) return "busy";
    if (root.querySelector(`${TOWER.towerTab}:not(.on)`)) return "shop";
    return "unknown";
  }

  // 塔的「放弃」记账：不用 autoRun 的 giveUpDay —— 那个写的是巴黎日期，塔要按周算。
  function towerGiveUp(week, message, fails) {
    runtime.towerFails = 0;
    settings.towerSkipWeek = week;
    saveSettings();
    autoNote("tower", t("towerGaveUpWeek"));
    log(`${message}，本周先跳过（下周一自动再来）`, "error");
    notifyUser("对战塔本周先跳过", `${message}，已停止重试。需要的话手动点一下，下周会自动接着做。`);
    return fails;
  }

  function towerFail(week, reason) {
    const fails = (runtime.towerFails = (Number(runtime.towerFails) || 0) + 1);
    if (fails >= TOWER.giveUpAt) towerGiveUp(week, `对战塔：连续 ${fails} 次没认出页面状态`, fails);
    throw new Error(reason);
  }

  // 一周一趟：开跑、接着跑、跑完、认不出 —— 四件事分开办。
  // 真正的"要不要动"判据在 towerTodoThisWeek（纯函数，面板和调度共用），这里只管动手。
  async function towerAutoTick() {
    if (!settings.autoTower) return false;
    const save = readSave();
    if (save?.adv?.battle || save?.adv?.pending) return false;
    const snap = towerSnapshot(save);
    const week = snap.week;
    if (settings.towerSkipWeek === week) return autoSkip(t("towerSkippedWeek"));
    // 塔正在冒险页里跑：本页只有「跟随」，什么都不用点，等它自己结束。
    if (snap.running) {
      autoNote("tower", t("towerRunning"));
      return true;
    }
    // 本周已经有成绩、也没有进行中的 run：再开一趟从第 1 层重爬，不发任何奖励。
    if (snap.best && !snap.run) {
      if (settings.towerDoneWeek !== week) {
        settings.towerDoneWeek = week;
        saveSettings();
        autoNote("tower", t("autoSkipTower"));
      }
      return autoSkip(t("autoSkipTower"));
    }
    // 今日团体战还在跑：开塔会 `Raids.clear()` 把团体战的战场顶掉。
    if (save?.adv?.event?.raid) {
      autoNote("tower", t("towerWaitingRaid"));
      return false;
    }

    // 塔单开一屏（#screen-tower），入口是侧栏的 [data-screen="tower"]。
    // 侧栏按钮的 .locked 是游戏自己挂的（没打通丰缘联盟 / 冒险进度不够），锁着的按钮
    // 点了不动（游戏的 onclick 直接忽略 locked）—— 先认它，别点了白等 5 秒超时。
    if (!gameScreenActive("tower")) {
      const entry = findScreenButton("tower");
      if (entry?.classList?.contains("locked")) {
        if (settings.towerLockedWeek !== week) {
          settings.towerLockedWeek = week;
          saveSettings();
        }
        autoNote("tower", t("towerLocked"));
        return autoSkip(t("towerLocked"));
      }
      try {
        await openGameScreen("tower");
      } catch (error) {
        if (error?.uiNotReady) throw error;
        towerFail(week, `对战塔页没打开（${error?.message || "入口点不动"}）`);
      }
    }
    const root = await waitFor(() => {
      const node = document.querySelector(TOWER.root);
      return gameScreenActive("tower") && node ? node : null;
    }, { label: "对战塔页", timeout: 8_000 }).catch(() => null);
    if (!root) towerFail(week, "对战塔页没认出可用状态（missing）");
    await sleep(400);

    const recognize = () => waitFor(() => {
      const value = towerPageState();
      return value === "missing" || value === "unknown" || value === "shop" ? null : value;
    }, { label: "对战塔按钮", timeout: 8_000 }).catch(() => "unknown");

    let state = await recognize();
    // 停在「商店」页签上：三种按钮都不渲染，先切回「塔」再认一次。
    if (state === "shop" || towerPageState(root) === "shop") {
      const tab = root.querySelector(TOWER.towerTab);
      if (tab) {
        autoNote("tower", t("towerShopTab"));
        await pacedClick(tab, "切回对战塔页签");
        await sleep(400);
        state = await recognize();
      }
    }

    if (state === "watching") {
      autoNote("tower", t("towerRunning"));
      return true;
    }
    if (state === "busy") {
      // 云端锁定 / PC 里没有可出战的宝可梦：这不是"认不出状态"，别拿去计数放弃。
      const probes = (runtime.towerBusyProbes = (Number(runtime.towerBusyProbes) || 0) + 1);
      autoNote("tower", t("towerBusy"));
      if (probes >= TOWER.busyLimit) {
        runtime.towerBusyProbes = 0;
        towerGiveUp(week, `对战塔：按钮连续 ${probes} 次都是禁用的`, probes);
      }
      return true;
    }
    if (state === "unknown" || state === "missing") towerFail(week, `对战塔页没认出可用状态（${state}）`);

    const go = document.querySelector(`${TOWER.root} ${TOWER.go}`);
    if (!go || go.disabled) towerFail(week, "对战塔的开始按钮不见了");

    if (state === "resume") {
      // 同一趟点了太多次还在原地 = 点了也不往前走，别死磕。
      const resumes = (runtime.towerResumes = (Number(runtime.towerResumes) || 0) + 1);
      if (resumes > TOWER.resumeLimit) {
        runtime.towerResumes = 0;
        towerGiveUp(week, `对战塔：点了 ${resumes} 次「继续」还在原地`, resumes);
        return false;
      }
      await pacedClick(go, "继续对战塔");
      settings.towerRunWeek = week;
      saveSettings();
      autoNote("tower", `已点继续（第 ${resumes} 次）`);
      log(`对战塔：接着跑这一趟（第 ${resumes} 次）`, "info");
      return true;
    }

    // state === "start"：塔不用选队，游戏自己从 PC 里挑，点一下就开跑。
    await pacedClick(go, "开始对战塔");
    await sleep(900);
    settings.towerRunWeek = week;
    settings.towerSkipWeek = "";
    saveSettings();
    runtime.towerFails = 0;
    runtime.towerResumes = 0;
    runtime.towerBusyProbes = 0;
    autoNote("tower", "已开跑，游戏自己配队");
    log("对战塔：已点开始 —— 游戏自己从 PC 里按强弱上，助手不配队", "info");
    return true;
  }

  function ugBayNodes() {
    return [...document.querySelectorAll(UG_BAY)];
  }

  function ugBayTake(root) {
    return root?.querySelector(".ug-veil-in [data-ug-take]") || null;
  }

  function ugBayPhase(root) {
    if (!root) return "unknown";
    if (ugBayTake(root)) return "ready";
    if (root.classList.contains("idle")) return "idle";
    if (root.classList.contains("run") || root.classList.contains("done") || root.classList.contains("ko")) return "running";
    return "unknown";
  }

  // 起点层：优先用用户固定值，否则取已解锁里最高的一层。
  // 注意判 `wanted > 0` 不是 `wanted > 1`：面板选项 0 = 最高解锁，1 是明确的「固定第 1 层」。
  // 2026-12-22 issue #1：「起点层设 1，每次还是从最高层出发，手动选 1 也不行」——
  // 旧写法把 1 当成了没设，回退成最高解锁；派之前又把游戏下拉改回最高，手动选的 1 立刻被盖掉。
  function ugAutoFloor(best) {
    const unlocked = ugStartFloors(best);
    const wanted = Number(settings.ugAutoFloor) || 0;
    if (wanted > 0 && unlocked.includes(wanted)) return wanted;
    return unlocked[unlocked.length - 1];
  }

  // 游戏有个"当天跑完就退还一次次数"的机制，光看 sent 会以为次数永远用不完，
  // 于是每 15 秒派一次、页面来回弹。这里自己记一笔：今天派了几趟，封顶就是当日额度。
  function ugSelfSent() {
    return settings.ugSentDay === ugParisDay() ? (Number(settings.ugSentCount) || 0) : 0;
  }

  function ugNoteDispatch() {
    // 先看「之前记的是不是今天」再改日期：旧写法先写 ugSentDay 再调 ugSelfSent()，
    // 跨零点后 ugSelfSent() 会读到刚写进去的今天 + 昨天剩下的计数（真机 2026-12-20 07:00：
    // 昨天记到 7，今天第一趟直接变 8 → 后面接着报「次数对不上」再校正）。
    const today = ugParisDay();
    const before = settings.ugSentDay === today ? (Number(settings.ugSentCount) || 0) : 0;
    settings.ugSentDay = today;
    settings.ugSentCount = before + 1;
    saveSettings();
  }

  function ugAutoWork(save, { dryRun = false } = {}) {
    const state = ugState(save);
    if (!state) return null;
    const badges = Array.isArray(save?.adv?.badges) ? save.adv.badges : [];
    if (!badges.includes(UG.openBadge)) return null;
    const slots = Array.isArray(state.slots) ? state.slots : [];
    const ready = slots.filter((slot) => ugSlotProgress(slot).done).length;
    const budget = ugPerDay(state);
    // 两个数取小：游戏那边还剩几次、我们自己还肯派几趟。
    // 但两边会打架：游戏在团灭时会**退还**次数（sent 减 1），我们的计数只增不减，
    // 于是虚高到满额就整天一趟都不派 —— 真机 2026-12-04：面板写着「今日剩余 7/8 ·
    // 槽位 0/1」，助手完全不动，因为 ugSentCount 早就记到 8。
    // 所以每天允许校正一次：游戏说还有、我们自己记满了，就以游戏为准。
    // 只校正一次是必须的 —— 否则游戏侧压根不记账时会变成"派满 8 次→校正→再派 8 次"，
    // 正是 0.22.11 修掉的"页面每 15 秒来回弹"。
    const byGame = Math.max(0, budget - ugSentToday(state));
    let bySelf = Math.max(0, budget - ugSelfSent());
    if (!dryRun && bySelf === 0 && byGame > 0 && settings.ugSentFixDay !== ugParisDay()) {
      settings.ugSentFixDay = ugParisDay();
      settings.ugSentCount = Math.max(0, budget - byGame);
      saveSettings();
      bySelf = byGame;
      log(`地下通道：我们记的次数和游戏对不上（游戏还剩 ${byGame} 趟），按游戏的重算一次`);
    }
    const left = Math.max(0, Math.min(byGame, bySelf));
    const freeBays = Math.max(0, ugSlotCap(state) - slots.length);
    const busy = slots.length > 0;
    // 次数还有、槽位却全占着 —— 买一个空位才派得出去。
    const buy = left > 0 && freeBays === 0 && busy && ugSlotBuyLeft();
    // 最早一趟什么时候结束：没到点之前不必打开页面，等它跑完再来收。
    const soonestEnd = slots
      .map((slot) => Number(slot?.end || 0))
      .filter((end) => end > Date.now())
      .sort((a, b) => a - b)[0] || 0;
    // 待敲的晶洞：和「还能派几趟」完全无关 —— 次数用光、槽位空着的时候照样有晶洞堆着。
    const geodes = ugGeodesPending(state);
    return { left, ready, freeBays, buy, dispatch: left > 0 && freeBays > 0, running: slots.length, soonestEnd, geodes };
  }

  // 什么时候值得打开地下通道页面。真机反馈：别一直去看，等跑完再去；
  // 除非一小时都没结束（页面卡住 / 存档没刷新）才主动瞄一眼。
  const UG_QUIET_MS = 60 * 60 * 1000;

  function ugWatchDecision(work, now = Date.now(), lastLookAt = 0) {
    if (!work) return { look: false, reason: "locked" };
    if (work.ready > 0) return { look: true, reason: "ready" };
    if (work.dispatch) return { look: true, reason: "dispatch" };
    // 全都在跑且没到点：安静等着。买槽位不再单独触发开页面 —— 原来 buy 为真就
    // 每轮切一次页，碎片不够买不成会一直切，正是用户看到"一直在看地下通道"。
    if (work.running > 0 && now - Number(lastLookAt || 0) >= UG_QUIET_MS) return { look: true, reason: "stale" };
    return { look: false, reason: "wait" };
  }

  // ★ 晶洞是唯一「不派远征也得去看一眼」的事：敲一颗只要一次点击，收益却是白给的。
  // 以前它被挂在同一个 ugWatchDecision 后面，而那一天次数用光、槽位空着时
  // `left=0 / ready=0 / running=0` → 判定 "wait" → **一整天一次都不打开地下通道**，
  // 于是 1 颗晶洞压在页签上没人敲（真机 2026-12-09 20:13 截图：徽章写 1）。
  // 但也不能没完没了：敲完存档里 `geodes` 会归零，签名不变就说明这一轮没敲动（服务器没回、
  // 或游戏改了界面），十分钟内不再去第二次。
  const UG_GEODE_RETRY_MS = 10 * 60 * 1000;

  function ugGeodeSig(state) {
    const list = Array.isArray(state?.geodes) ? state.geodes : [];
    if (!ugGeodesPending(state)) return "";
    return list.slice(0, UG_GEODE_TIERS).map((count) => Number(count) || 0).join(",");
  }

  function ugGeodeWatch(state, { autoOpen = true, now = Date.now(), tried = null } = {}) {
    if (!autoOpen) return false;
    const sig = ugGeodeSig(state);
    if (!sig) return false;
    if (tried && tried.sig === sig && now - Number(tried.at || 0) < UG_GEODE_RETRY_MS) return false;
    return true;
  }

  // ── 远征队伍别抽走正在出战的队员 ───────────────────────────────────────
  // 游戏 9c5cbb99cb（2026-12-23）给出发前加了一道确认：远征队里只要有人在战斗队伍
  // (`save.road`) 里，就弹 `UI.confirm`「…正在战斗中：它会离开你的队伍，探险结束后回到电脑。
  // 仍然要派出吗？」（按钮：取消 / 仍然派出）。拿游戏自己的「Optimiser」直接点出发时，
  // 它优先选最强的——往往正是 `road` 里那几只。旧代码点完出发就走人，弹窗没人管：
  // 真机 23:22 卡在这两个弹窗上（暴鲤龙 / 超级路卡利欧、请假王、请假王）。
  // 真去点「仍然派出」等于一次抽走正在推图 / 收集的 3 只，当前队伍当场掉档；
  // 所以先在队伍弹窗里把撞上 `road` 的换成 PC 里没锁的替补（游戏自己的 PC 列表 + 拖拽，
  // 跟专属队伍编辑器同一条路），换不出来就关掉弹窗、退避一小时，绝不点「仍然派出」。
  function ugRoadList() {
    return (readSave()?.road || []).map(String);
  }

  function ugRoadSig() {
    return ugRoadList().sort().join(",");
  }

  function ugRoadBlocked() {
    const block = runtime.ugRoadBlock;
    return Boolean(block && block.sig === ugRoadSig() && Date.now() < Number(block.until || 0));
  }

  function ugBlockRoadDispatch() {
    // 记下当时的出战队伍签名：队伍一换（推过章 / 换了阵容）就自动再试，不必等满一小时。
    runtime.ugRoadBlock = { sig: ugRoadSig(), until: Date.now() + UG_QUIET_MS };
  }

  function ugSavedTeam(bayIndex) {
    const teams = readSave()?.eventTeams;
    const list = teams && Array.isArray(teams[`under:${bayIndex}`]) ? teams[`under:${bayIndex}`] : [];
    return list.map(String);
  }

  function ugPickerTeam(dialog) {
    return [...dialog.querySelectorAll("#evt-team .slot.filled[data-uid]")].map((node) => String(node.dataset.uid));
  }

  // 补员试几次封顶：点进去可能被「同组只能一只」（mega 换 mega）顶掉而队伍长度不变，
  // 没有上限就会一直换人；试满还没凑齐就交给 ugDispatchBay 关弹窗、这次不派。
  const UG_TEAM_ADD_TRIES = 6;

  async function ugSafeExpeditionTeam(dialog, road) {
    const team = ugPickerTeam(dialog);
    const dirty = team.filter((uid) => road.has(uid));
    if (!dirty.length) return true;
    const size = team.length;
    const candidates = () => [...dialog.querySelectorAll("#evt-pc .pc-cell[data-uid]:not(.evt-lock)")]
      .map((node) => String(node.dataset.uid))
      .filter((uid) => !road.has(uid) && !ugPickerTeam(dialog).includes(uid));
    if (candidates().length < dirty.length) return false;
    const grid = dialog.querySelector("#evt-pc");
    if (!grid) return false;
    // 撤人仍走拖拽（队内槽位点一下能否删人取决于 uid 类型，不赌）；中途切后台就直接认输。
    for (const uid of dirty) {
      if (document.hidden) return false;
      const slot = dialog.querySelector(`#evt-team [data-uid="${CSS.escape(uid)}"]`);
      if (!slot) continue;
      await dragPokemon(slot, grid, "撤下出战队员", () => dialog.classList.contains("open"));
      await waitFor(() => !ugPickerTeam(dialog).includes(uid), { label: "撤下出战队员", timeout: 4_000 });
    }
    // 补员只点一下 PC 卡片（ugTapPokemon）：一次动作一个计时器，不吃落点坐标，
    // 被浏览器节流时也不会像拖拽那样一步一分钟。
    for (let tries = 0; tries < UG_TEAM_ADD_TRIES && ugPickerTeam(dialog).length < size; tries += 1) {
      if (document.hidden) return false;
      const uid = candidates()[0];
      const cell = uid && dialog.querySelector(`#evt-pc .pc-cell[data-uid="${CSS.escape(uid)}"]`);
      if (!uid || !cell) return false;
      await ugTapPokemon(cell);
      await waitFor(() => ugPickerTeam(dialog).includes(uid), { label: "补进远征队员", timeout: 4_000 });
    }
    const after = ugPickerTeam(dialog);
    return after.length === size && !after.some((uid) => road.has(uid));
  }

  // 点完「出发 / En route」后游戏可能弹「正在战斗中…仍然要派出吗？」确认框。
  // 认法不靠语言文案：弹窗里同时有 ghost（取消）和 primary（仍然派出）两个按钮的确认框就是它。
  async function ugBattleConfirm(timeout = 1_500) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const actions = document.querySelector("#modal-root.open .modal .modal-actions");
      if (actions) {
        const cancel = actions.querySelector(".btn.ghost");
        const confirm = actions.querySelector(".btn.primary:not([disabled])");
        if (cancel && confirm) return { cancel, confirm };
      }
      await sleep(120);
    }
    return null;
  }

  async function ugCancelBattleConfirm(found) {
    await pacedClick(found.cancel, "取消带走出战队员");
    await waitFor(() => !document.querySelector("#modal-root.open"), { label: "关闭出战确认", timeout: 4_000 }).catch(() => {});
    ugBlockRoadDispatch();
    log("地下通道：远征队里有正在出战的队员，游戏要确认才肯带走 —— 助手不抽当前出战队伍，这次不派（出战队伍换了或一小时后自动再试）", "error");
  }

  async function ugDispatchBay(bayIndex) {
    const bay = document.querySelector(`${UG_BAY}[data-bay="${bayIndex}"]`);
    if (!bay) throw new Error("找不到远征槽位");
    // 后台标签页里 setTimeout 会被浏览器节流（秒级，几分钟后分钟级）：选队弹窗要撤人 + 补人
    // 好几步，在后台开只会把弹窗和 runtime.busy 一起吊住（真机 2026-12-23 23:46→00:18 实测）。
    if (document.hidden) return false;
    const road = new Set(ugRoadList());

    const select = bay.querySelector(`select[data-ug-from="${bayIndex}"]`);
    if (select) {
      const floor = ugAutoFloor(Number(ugState(readSave())?.best) || 0);
      const known = [...select.options].some((option) => option.value === String(floor));
      if (known && String(select.value) !== String(floor)) {
        select.value = String(floor);
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await sleep(200);
      }
    }

    // 队伍上一次派完就被清空了，所以多数时候要走组队弹窗；
    // 但如果队已经排好（而且没撞上正在出战的队员），槽位自带「出发」按钮，一下就走。
    const direct = document.querySelector(`#ug-root [data-ug-go="${bayIndex}"]:not([disabled])`);
    if (direct && !ugSavedTeam(bayIndex).some((uid) => road.has(uid))) {
      await pacedClick(direct, "出发");
      const confirm = await ugBattleConfirm();
      if (confirm) {
        await ugCancelBattleConfirm(confirm);
        return false;
      }
      await sleep(700);
      return true;
    }

    const slot = bay.querySelector(`[data-ug-slot="${bayIndex}.0"]`);
    if (!slot) throw new Error("槽位不可选（可能已经出发）");
    await pacedClick(slot, "选择远征队伍");
    const dialog = await waitFor(() => document.querySelector("#evt-pick.open"), { label: "队伍选择弹窗", timeout: 5_000 });

    const optimize = dialog.querySelector("#evt-opt");
    if (optimize) {
      await pacedClick(optimize, "优化远征队伍");
      await sleep(320);
    }
    let safe = true;
    try {
      safe = await ugSafeExpeditionTeam(dialog, road);
    } catch (error) {
      // 后台节流下 waitFor 的超时是虚的：别记成「换人失败」，走下面「切后台」那条收尾。
      if (!document.hidden) log(`地下通道：把出战队员换出远征队失败（${error.message}）`, "error");
      safe = false;
    }
    if (!safe) {
      const close = dialog.querySelector("[data-evt-close]");
      if (document.hidden) {
        // 流程做到一半被切到后台：不是撞上出战队员，不退避；把弹窗关了，回到前台再派。
        if (close && dialog.classList.contains("open")) await pacedClick(close, "关闭队伍弹窗");
        await waitFor(() => !document.querySelector("#evt-pick.open"), { label: "关闭队伍弹窗", timeout: 6_000 }).catch(() => {});
        log("地下通道：切到后台被浏览器降速，选队弹窗先关上，回到前台再派");
        return false;
      }
      ugBlockRoadDispatch();
      if (close && dialog.classList.contains("open")) await pacedClick(close, "关闭队伍弹窗");
      await waitFor(() => !document.querySelector("#evt-pick.open"), { label: "关闭队伍弹窗", timeout: 6_000 }).catch(() => {});
      log("地下通道：远征队选来选去都撞上正在出战的队员，这次不派（不点「仍然派出」抽走当前队伍）", "error");
      return false;
    }
    const go = await waitFor(() => {
      const button = dialog.querySelector("#evt-go .mp-go");
      return button && !button.disabled ? button : null;
    }, { label: "出发按钮", timeout: 6_000 });
    await pacedClick(go, "出发");
    await waitFor(() => !document.querySelector("#evt-pick.open"), { label: "关闭队伍弹窗", timeout: 6_000 });
    const confirm = await ugBattleConfirm();
    if (confirm) {
      await ugCancelBattleConfirm(confirm);
      return false;
    }
    await sleep(500);
    return true;
  }

  // 买远征槽位：游戏自己会弹确认，确认键是 .modal-actions 里非 ghost 的那个。
  // 槽位是永久升级、价格逐级上涨，所以一天最多买一个。
  // 碎片不够时按钮是禁用的：这时压一小时退避，别每次收蛋路过都去试一遍。
  function ugSlotBuyLeft() {
    if (Date.now() < Number(runtime.ugBuyBlockUntil || 0)) return false;
    return Boolean(settings.ugAutoBuySlot) && settings.ugSlotBoughtDay !== ugParisDay();
  }

  async function ugBuySlot() {
    if (!ugSlotBuyLeft()) return false;
    // 后台标签页计时器被节流：买槽位要点按钮 + 等确认框，等回到前台再买。
    if (document.hidden) return false;
    const buy = document.querySelector("[data-ug-buyslot]:not([disabled])");
    if (!buy) {
      runtime.ugBuyBlockUntil = Date.now() + UG_QUIET_MS;
      return false;
    }
    await pacedClick(buy, "买远征槽位");
    let accept;
    try {
      accept = await waitFor(
        () => document.querySelector("#modal-root.open .modal-actions button:not(.ghost)"),
        { label: "买槽位确认", timeout: 3_000 },
      );
    } catch {
      await dismissGameModal(); // 没弹出确认就当没买成，别卡住
      return false;
    }
    log("地下通道：买下 1 个远征槽位（今日不再买）");
    await pacedClick(accept, "确认买槽位");
    await waitFor(() => !document.querySelector("#modal-root.open"), { label: "买槽位弹窗关闭", timeout: 5_000 });
    settings.ugSlotBoughtDay = ugParisDay();
    saveSettings();
    await sleep(500);
    return true;
  }

  // 领取一个槽位的远征奖励。
  // 真机 2026-12-10 09:52:45「自动远征：等待远征结算超时」→ diagnostic → 安全暂停，
  // 一停就是半个多小时（用户看到的是「这个为啥超时了」）。结算层是游戏自己在
  // `collect()` 成功后才弹的，弹不弹得出来取决于那一帧的重绘/动画 —— 六秒一刀切太紧。
  // 现在：点两次、第二次等更久；两次都没弹就**只记一条、跳过这个槽位**，绝不抛异常。
  // （抛异常会被 `exclusive` 接走 → 整条自动化暂停，代价和收益完全不成比例。）
  async function ugCollectBay(bayIndex) {
    const readBay = () => document.querySelector(`${UG_BAY}[data-bay="${bayIndex}"]`);
    const take = ugBayTake(readBay());
    if (!take) return false;
    const settle = () => document.querySelector(".oc-modal.ug-back");
    let shown = false;
    for (let attempt = 0; attempt < 2 && !shown; attempt += 1) {
      // 每轮重新取按钮：游戏收下奖励会把整个 `.ug-veil-in` 重绘掉。
      const button = ugBayTake(readBay()) || take;
      await pacedClick(button, "领取远征奖励");
      shown = await waitFor(settle, {
        label: "远征结算",
        timeout: attempt === 0 ? 8_000 : 12_000,
      }).then(() => true).catch(() => false);
      // 只在第一轮报一次，而且不当错误报 —— 第二次点到了就是正常路径（结算层动画慢）。
      // 真失败的那条在下面（「奖励没领到（结算层没弹）」），那才是 error。
      if (!shown && attempt === 0) log(`地下通道：第 ${Number(bayIndex) + 1} 号槽位点了领取，结算层还没出来，再点一次`);
    }
    if (!shown) {
      if (ugBayTake(readBay())) {
        // 领取按钮还在 = 确实没领到。退避十分钟再说，别每 90 秒戳一次。
        runtime.ugCollectBlockUntil = Date.now() + 10 * 60_000;
        log(`地下通道：第 ${Number(bayIndex) + 1} 号槽位的奖励没领到（结算层没弹），十分钟后再试`, "error");
        return false;
      }
      // 按钮没了 = 游戏其实收下了，只是没弹结算层。当成功处理，别漏记这一趟。
      log(`地下通道：第 ${Number(bayIndex) + 1} 号槽位已收下（结算层没弹，跳过）`);
      return true;
    }
    await sleep(500);
    await dismissGameModal();
    await waitFor(() => !settle(), { label: "结算关闭", timeout: 6_000 }).catch(() => {});
    return true;
  }

  // 敲晶洞。两种入口都在游戏那边：
  //   ① 待开总数 > 1 → 有「全部打开」(`[data-ug-all]`)，一下全敲；
  //   ② 只剩 1 颗 → 游戏**根本不渲染**这个按钮（包里就写着 `${it>1?...:""}`），
  //      只能一颗一颗点 `[data-ug-geode="tier"]`（数量为 0 的档位是 disabled，跳过）。
  // 敲开后的动画 `.gd-fx` 画在 canvas 上，靠 pointerdown 前进，所以交给 tapThroughFx 收尾。
  async function ugCrackGeodes() {
    const before = ugGeodesPending(ugState(readSave()));
    if (!before) return 0;
    // 游戏把上次看的页签存在 localStorage `pc-ug-tab`；不在晶洞页就先切过去，
    // 不然可能点在一张 display:none 的页面上（点了也不报错，看起来就是「没打开」）。
    const tab = document.querySelector('[data-ug-tab="geo"]');
    if (tab && !tab.classList.contains("on")) {
      await pacedClick(tab, "晶洞页签");
      await sleep(280);
    }
    const all = document.querySelector("[data-ug-all]:not([disabled])");
    if (all) {
      await pacedClick(all, "打开全部晶洞");
      await ugSettleGeodes();
      log(`地下通道：全部打开，敲了 ${before} 颗晶洞`);
      return before;
    }
    let cracked = 0;
    for (let tier = 0; tier < UG_GEODE_TIERS; tier += 1) {
      const button = document.querySelector(`[data-ug-geode="${tier}"]:not([disabled])`);
      if (!button) continue;
      await pacedClick(button, "敲开晶洞");
      await ugSettleGeodes();
      cracked += 1;
    }
    if (cracked) log(`地下通道：敲开 ${cracked} 颗晶洞`);
    return cracked;
  }

  // 等晶洞动画收尾：一个 .gd-fx 里要先敲 canvas（.gd-hint 还在就必须敲），
  // 再点「跳过 / 点击继续」。tapThroughFx 已经认这套，直接借来用。
  async function ugSettleGeodes({ max = 24 } = {}) {
    for (let guard = 0; guard < max; guard += 1) {
      if (!document.querySelector(".gd-fx")) {
        await dismissGameModal();
        await sleep(320);
        return true;
      }
      if (!(await tapThroughFx({ force: true }))) await sleep(220);
    }
    return !document.querySelector(".gd-fx");
  }

  async function undergroundAutoTick(save) {
    if (!settings.autoUnderground) return false;
    const work = ugAutoWork(save);
    if (!work) return false;
    // 上回选队撞上正在出战的队员（save.road）被退避了：这段时间不再为一趟派不出去的远征开页面。
    if (ugRoadBlocked()) work.dispatch = false;
    const state = ugState(save);
    // 晶洞单独一条触发线：次数用光、槽位空着的时候 ugWatchDecision 永远说 "wait"。
    const geodeLook = ugGeodeWatch(state, {
      autoOpen: settings.ugAutoOpenGeodes,
      tried: runtime.ugGeodeTried,
    });
    // 只在"有趟跑完了 / 有空槽还有次数 / 有晶洞没敲"时才去看；全都在跑就等，最多等一小时。
    const decision = geodeLook ? { look: true, reason: "geodes" } : ugWatchDecision(work, Date.now(), runtime.ugLastLookAt);
    if (!decision.look) return false;
    if (decision.reason === "stale") log("地下通道：一小时没有结果，去看一眼");
    // 切页面不会中断游戏自己的推进（区/联盟/塔/事件都照跑），推图时也一样 ——
    // 实测停在培育屋页 12 秒，章节节点照样往前走。所以这里只避让 `pending`；
    // `adv.battle` 在推图模式下恒为真，拿它让路等于永远不让路。
    if (save.adv?.pending) return false;
    if (gameOverlayOpen() && !gameScreenActive("underground")) return false;

    const wasActive = gameScreenActive("underground");
    runtime.ugLastLookAt = Date.now();
    if (!wasActive) await openGameScreen("underground");
    let collected = 0;
    let sent = 0;
    let cracked = 0;
    try {
      for (let guard = 0; guard < 6; guard += 1) {
        if (Date.now() < Number(runtime.ugCollectBlockUntil || 0)) break;
        const bay = ugBayNodes().find((node) => ugBayPhase(node) === "ready");
        if (!bay) break;
        log(`地下通道：领取第 ${Number(bay.dataset.bay) + 1} 号槽位`);
        const done = await ugCollectBay(bay.dataset.bay);
        if (!done) break;
        collected += 1;
        await jitter();
      }
      // 次数还有、槽位却全都在跑 —— 这时候才值得买一个空位（碎片不够游戏会禁用按钮）。
      // 只在"确实还想派下一趟"时试，别为了买槽位反复开页面。
      const hasIdle = ugBayNodes().some((node) => ugBayPhase(node) === "idle");
      if (!hasIdle && work.left > 0 && !ugRoadBlocked()) await ugBuySlot();
      for (let guard = 0; guard < 4; guard += 1) {
        if (ugRoadBlocked()) break;
        // 后台标签页先别派：选队弹窗要撤人 + 补人好几步，被浏览器节流后会把弹窗吊住
        // （真机 2026-12-23 23:46→00:18 实测 32 分钟），回到前台再派。
        if (document.hidden) break;
        const left = ugAutoWork(readSave())?.left ?? 0;
        if (left <= 0) break;
        const bay = ugBayNodes().find((node) => ugBayPhase(node) === "idle");
        if (!bay) break;
        log(`地下通道：派出第 ${Number(bay.dataset.bay) + 1} 号槽位（今日还肯派 ${left} 趟）`);
        const dispatched = await ugDispatchBay(bay.dataset.bay);
        if (!dispatched) break;
        ugNoteDispatch();
        sent += 1;
        await jitter(600, 1_200);
      }
      if (settings.ugAutoOpenGeodes) cracked = await ugCrackGeodes();
    } finally {
      await restoreAdventure(wasActive);
      // 敲完把「试过的签名」记下来：签名没变说明这次没敲动，十分钟内别再来。
      if (settings.ugAutoOpenGeodes) {
        runtime.ugGeodeTried = { sig: ugGeodeSig(ugState(readSave())), at: Date.now() };
      }
    }
    const parts = [];
    if (collected) parts.push(`收了 ${collected} 趟`);
    if (sent) parts.push(`派了 ${sent} 趟`);
    if (cracked) parts.push(`敲开 ${cracked} 颗晶洞`);
    autoNote("underground", parts.length ? `上一轮：${parts.join("，")}` : "上一轮：没有可做的事");
    return true;
  }

  // 干完活把界面还给冒险页；用户本来就在别处时也照此处理，不留在半路。
  async function restoreAdventure(wasActive) {
    if (wasActive) return;
    const back = document.querySelector('#tabs [data-screen="adventure"]');
    if (!back || back.classList.contains("active")) return;
    try { await pacedClick(back, "返回冒险页"); } catch { /* 页面刚好切走就算了 */ }
  }

  // ── 培育屋：自动孵化 / 自动喂果 ──────────────────────────────────────
  // 决策是纯函数，方便单测；执行只负责点。
  function pensionAutoPlan(save, now = Date.now()) {
    const incubator = Array.isArray(save?.pension?.eggs) ? save.pension.eggs : [];
    const ready = incubator.filter((egg) => Number(egg?.hatchAt) && Number(egg.hatchAt) <= now);
    const capacity = Math.max(1, Math.min(4, Number(save?.pension?.open?.eggs) || incubator.length || 1));
    // 百变怪直接在父母名单里找 id，不用为此把 720 只全建一遍。
    const hasDitto = (save?.pension?.mons || []).some((entry) => Number((entry?.mon || entry || {}).id) === EGG_RULES.dittoId);
    const berried = Math.max(0, Number(save?.pension?.bx) || 0);

    // 靛莓果：喂下去服务器那边也认（`eggOpen` 把 `bx` 一起报上去，概率 ×2），
    // 但「哪一颗会翻盘」本地再也算不出来 —— 原来那条「不吃果是普通、吃一颗就变闪」
    // 的判据是拿本地骰子算的，服务器一接管就等于瞎喂。
    // 现在不挑蛋：只要有果、有百变怪、孵化栏没满、层数还没到上限，就喂。
    // 喂果的门槛照游戏 `usePensionBerry`：要有蛋在产（`hs()` 百变怪 + `Xn()` 蛋目标 > 0）
    // 且孵化栏没满（`Ra.eggs.length < aa("eggs")`）。
    const shinyBerry = hasDitto
      && incubator.length < capacity
      && berried < EGG_RULES.maxShinyCharges
      && Number(save?.items?.["belue-berry"] || 0) > 0;

    return {
      ready,
      // 孵化跟总开关**解耦**：蛋到点是必然要发生的事，拖着的唯一后果就是孵化栏被占住、
      // 新的蛋产不下来。真机 2026-12-05：用户两颗蛋里有一颗过期 14 分钟没人孵，
      // 因为「培育屋自动」默认是关的 —— 没人会想到「孵一颗已经好了的蛋」还要先开个总开关。
      // 所以只有「喂果 / 催蛋」这些会花资源的动作才受 autoPension 约束。
      hatch: settings.penAutoHatch && ready.length > 0,
      shinyBerry: Boolean(settings.autoPension) && settings.penAutoShinyBerry && shinyBerry,
      // 孵化满栏 + 有空位时不必催蛋
      berry: Boolean(settings.autoPension) && settings.penAutoBerry && incubator.length < capacity,
      capacity,
    };
  }

  // 孵蛋这件事**游戏自己要服务器点头**（bundle：点蛋 → `Me(egg)` → `await Ie.openEgg(uid)`）。
  // 服务器连不上时它只弹一条 toast、存档一动不动 —— 真机 2026-12-05 13:5x 实测：
  // 真实鼠标点下去 300ms 内出现「无法连接服务器：蛋会等着你，请稍后再试。」，
  // 蛋的 class 仍然是 `pen-egg ready`，`pension.eggs` 一颗没少。
  // 助手原来把这种情况记成「孵化点了，但存档里这颗蛋还没消失」，看着像自己的 bug。
  // 现在单独识别 + 退避 10 分钟，别在服务器挂着的时候每分钟去戳一次。
  // `soon`（服务器让我们等几分钟）退避短一点，三分钟。
  const PENSION_HATCH_BLOCK_MS = 10 * 60_000;
  const PENSION_HATCH_SOON_MS = 3 * 60_000;

  function pensionHatchBlocked() {
    // 游戏的提示条只有 .toast 这一类；`#toast` / `[data-toast]` 是早期猜的，包里从来没有，
    // 留着只是让兼容性自检每次报一条假缺失，删掉。
    const text = [...document.querySelectorAll(".toast")]
      .map((node) => node.textContent || "")
      .join(" ");
    if (!text) return "";
    // 游戏自己报的失败原因（`Me(egg)` 里按 `wait` 分三种），中文原文见 lang-zh-Hans：
    //   off / auth → 「登录后即可让这颗蛋孵化。」
    //   soon       → 「请稍等：几分钟后再试。」
    //   其他（net）→ 「无法连接服务器：蛋会等着你，请稍后再试。」
    // ★ 原来那条 auth 正则是照法语直译瞎猜的四个字，中文原文里根本没有 ——
    //   于是「没登录」一直被记成「孵化点了，但存档里这颗蛋还没消失」，看着像自己的 bug。
    if (/登录后即可让这颗蛋孵化|Connecte-toi pour faire éclore/.test(text)) return "auth";
    if (/请稍等：几分钟后再试|Encore un instant/.test(text)) return "soon";
    if (/无法连接服务器|Serveur injoignable/.test(text)) return "offline";
    return "";
  }

  function pensionBlockNote() {
    const until = Number(runtime.pensionBlockedUntil || 0);
    if (until <= Date.now()) return "";
    const kind = runtime.pensionBlockedKind;
    return kind === "auth" ? t("penBlockedAuth") : kind === "soon" ? t("penBlockedSoon") : t("penBlockedOffline");
  }

  // 只用培育屋那几种果（PENSION_BERRIES），战斗果不参与；靛莓果单独处理，不走这里。
  function pensionBerryPick(save) {
    const reserve = Math.max(0, Number(settings.penBerryReserve) || 0);
    const stock = (key) => Number(save?.items?.[key] || 0);
    const key = Object.keys(PENSION_BERRIES)
      .filter((item) => item !== "belue-berry")
      .sort((left, right) => stock(right) - stock(left))
      .find((item) => stock(item) > reserve);
    return key || null;
  }

  // 一份"动作排队"的小工具：一次只做一件事，做完就把状态写到卡片上。
  function autoNote(key, text) {
    runtime.autoNotes = runtime.autoNotes || {};
    runtime.autoNotes[key] = text || "";
  }

  function autoNoteOf(key) {
    return (runtime.autoNotes || {})[key] || "";
  }

  // 面板上「还有几分钟到点」这句，空闲和推图两条路径都要写。
  // 原来只有空闲路径写，推图时面板就一直停在上一次的旧话，看着像没人管。
  function notePensionWait(save, now = Date.now()) {
    // 被服务器拦下的时候，「还有几分钟到点」是误导 —— 到点了也孵不出来。
    const blocked = pensionBlockNote();
    if (blocked) {
      autoNote("pension", blocked);
      return;
    }
    const eggs = Array.isArray(save?.pension?.eggs) ? save.pension.eggs : [];
    const soonest = eggs
      .map((egg) => Number(egg?.hatchAt) || 0)
      .filter((at) => at > now)
      .sort((a, b) => a - b)[0];
    autoNote("pension", soonest
      ? t("pensionWaiting").replace("{n}", Math.max(1, Math.ceil((soonest - now) / 60_000)))
      : t("autoSkipPension"));
  }

  async function pensionAutoTick(save) {
    // 只要「孵化到点的蛋」或总开关任一开着就进；具体做哪几件事由 pensionAutoPlan 决定。
    if (!settings.autoPension && !settings.penAutoHatch) return false;
    if (!save?.pension) return false;
    const plan = pensionAutoPlan(save);
    if (!plan.hatch && !plan.shinyBerry && !plan.berry) return false;
    // 只在真打起来时让路：切页面不会中断游戏自己的推进（区/联盟/塔/事件都照跑）。
    // 推图模式下 `adv.battle` 恒为真（实测 60 次采样全命中），所以只避让 `pending`。
    if (save.adv?.pending) return false;
    if (gameOverlayOpen() && !gameScreenActive("pension")) return false;

    const wasActive = gameScreenActive("pension");
    if (!wasActive) await openGameScreen("pension");
    try {
      if (plan.hatch) {
        const tab = document.querySelector('#pen-tabs [data-pen-tab="egg"]');
        if (tab && !tab.classList.contains("on")) {
          await pacedClick(tab, "孵化栏页");
          await sleep(260);
        }
        const egg = document.querySelector("#pen-eggs .pen-egg.ready[data-egg]");
        if (egg) {
          const uid = String(egg.dataset.egg);
          log(plan.ready.length > 1 ? `培育屋：孵化 ${plan.ready.length} 颗中的 1 颗` : "培育屋：孵化 1 颗蛋");
          await pacedClick(egg, "孵化");
          // 先看是不是被服务器拦下了（离线 / 未登录）。这两种「点了没反应」不是助手的错，
          // 单独报出来并退避，别拿一条「存档没更新」的错话把人绕进代码里找问题。
          const blocked = await waitFor(pensionHatchBlocked, { label: "孵蛋被服务器拦下", timeout: 1_500 }).catch(() => "");
          if (blocked) {
            // `soon`（服务器让我们等几分钟）退避短一点，别把一颗马上就能孵的蛋压十分钟。
            runtime.pensionBlockedUntil = Date.now() + (blocked === "soon" ? PENSION_HATCH_SOON_MS : PENSION_HATCH_BLOCK_MS);
            runtime.pensionBlockedKind = blocked;
            autoNote("pension", pensionBlockNote());
            log(blocked === "auth"
              ? "培育屋：孵蛋要先登录账号 —— 蛋会一直等着，登录后自己会孵"
              : blocked === "soon"
                ? "培育屋：服务器让我们等几分钟再孵这颗蛋（三分钟后再试）"
                : "培育屋：孵蛋要服务器确认，现在连不上 —— 蛋会一直等着，服务器回来自己会孵（10 分钟后再看）", "error");
            return false;
          }
          runtime.pensionBlockedUntil = 0;
          // 孵完会弹图鉴卡：先点卡上的确认键，再等这颗蛋真的从孵化栏消失。
          // 只 sleep 一下就当成功过，是"点了没反应"的老坑。
          const card = await waitFor(
            () => document.querySelector("#modal-root.open .dexcard-modal"),
            { label: "孵化结果卡", timeout: 4_000 },
          ).catch(() => null);
          if (card) {
            const confirm = card.querySelector(".btn.gold, .btn.primary, .dc-actions .btn");
            if (confirm) {
              await pacedClick(confirm, "确认孵化结果");
              await sleep(280);
            }
          }
          await dismissGameModal();
          const gone = await waitFor(
            () => !(readSave()?.pension?.eggs || []).some((item) => String(item.uid) === uid),
            { label: "蛋离开孵化栏", timeout: 6_000 },
          ).then(() => true).catch(() => false);
          autoNote("pension", gone
            ? `刚刚孵了 1 颗蛋${plan.ready.length > 1 ? `（还差 ${plan.ready.length - 1} 颗）` : ""}`
            : "孵化点了，但存档里这颗蛋还没消失");
          if (!gone) log("培育屋：孵化后存档没更新，下一轮再确认", "error");
        } else {
          autoNote("pension", "存档说蛋该好了，但页面上没找到就绪的蛋");
        }
      }
      if (plan.shinyBerry) {
        const berry = document.querySelector("#pen-berries [data-myrte]:not([disabled])");
        if (berry) {
          log("培育屋：这一颗吃靛莓果会变闪，喂 1 颗");
          await pacedClick(berry, "喂靛莓果");
          await sleep(500);
          autoNote("pension", "刚喂了 1 颗靛莓果（这颗会变闪）");
        }
      }
      if (plan.berry) {
        const key = pensionBerryPick(readSave());
        const button = key && document.querySelector(`#pen-berries button[data-berry="${key}"]:not([disabled])`);
        if (button) {
          await pacedClick(button, "喂培育屋果");
          await sleep(400);
          autoNote("pension", "刚喂了 1 颗普通果加速");
        }
      }
    } finally {
      await restoreAdventure(wasActive);
    }
    return true;
  }

  // 调度：跟 manageBuddy 一个路子 —— exclusive 包住、加节流、一轮只做一件事。
  // 两个功能各有一条冷却线，谁也堵不住谁：培育屋便宜（1~2 下点击）先走，
  // 地下要切整页、还要跑动画，所以给它更长的间隔。
  function autoSkip(reason) {
    runtime.autoSkip = reason || "";
    return false;
  }

  function autoReadyAt(key) {
    return Number((runtime.autoNext || {})[key]) || 0;
  }

  // 培育屋这一项的自有闸门：冷却到点 **而且** 没有被服务器拦下。
  // 被拦下时再去点一次只会再弹一条同样的 toast，存档一动不动。
  function pensionReadyNow() {
    return Date.now() >= autoReadyAt("pension") && Number(runtime.pensionBlockedUntil || 0) <= Date.now();
  }

  function autoSetReady(key, delay) {
    runtime.autoNext = runtime.autoNext || {};
    runtime.autoNext[key] = Date.now() + delay;
  }

  // 连着认不出页面状态几次就别死磕 —— 当天跳过这一项，明天再来。
  // 用户反馈：卡住的时候助手会一直重试，页面停在原地不动，看着像死了。
  const AUTO_GIVE_UP_AT = 3;

  async function autoRun(key, label, action, { ok = 25_000, fail = 120_000, giveUpDay = "" } = {}) {
    runtime.autoFails = runtime.autoFails || {};
    // 正在忙别的（推图配队 / 开局一次长动作）就别记账 —— 那不是"认不出状态"，
    // 否则连着三个 tick 撞上忙碌就会被误判成卡住、把当天直接跳过。
    if (runtime.busy) return false;
    // exclusive 内部会吞掉异常并返回 false，所以 worked === false 只可能是"抛过错"，
    // 正好就是"没认出来 / 卡住"这一类，可以放心拿来计数。
    // 但「界面还没就绪」（uiNotReady）不算：那是游戏还没渲染完，不是这一项卡住了。
    const uiSeq = Number(runtime.uiNotReadySeq) || 0;
    const worked = await exclusive(label, action);
    if (!worked && (Number(runtime.uiNotReadySeq) || 0) !== uiSeq) return false;
    if (worked) {
      runtime.autoFails[key] = 0;
      autoSetReady(key, ok);
      runtime.autoSkip = "";
      return true;
    }
    const fails = (runtime.autoFails[key] || 0) + 1;
    runtime.autoFails[key] = fails;
    if (giveUpDay && fails >= AUTO_GIVE_UP_AT) {
      runtime.autoFails[key] = 0;
      settings[giveUpDay] = ugParisDay();
      saveSettings();
      autoNote(key, `连续 ${fails} 次没认出状态，今天跳过`);
      log(`${label}：连续 ${fails} 次没认出页面状态，今天先跳过（明天再来）`, "error");
      notifyUser(`${label}今天先跳过`, `连续 ${fails} 次都没认出页面状态，已停止重试。需要的话手动点一下，明天会自动接着做。`);
      autoSetReady(key, fail);
      return false;
    }
    // 连着失败就别一直重试：退到 2 分钟后再来，并且只记一次日志。
    if (fails >= 2) autoSetReady(key, fail);
    else autoSetReady(key, 6_000);
    return false;
  }

  // ── 每日优先：糖果 / 团体战 / 方块 挡在推图·收集前面 ─────────────────────
  // 用户原话：「每日糖果工厂，每日团体站，每日宝可方块都要优先跑，脚本启动的，
  // 优先完成这些每日再执行目标比如推图，收集等等」。
  // 261208.2 之前这三件只排在 idle 分支里，`busyMode` 分支只放行培育屋和地下 ——
  // 一旦推图在跑，它们整天都轮不到，清单还替这句打圆场写「等推图 / 收集停下来就跑」。
  //
  // 为什么不能"插队"、只能"挡住目标"：推图期间 `adv.battle` 几乎恒为真（2026-12-05 实测，
  // 500ms 一次连采 60 次 100% 为真），而糖果工厂自己在 `adv.battle` 为真时一步都不肯动 ——
  // 插队也只是站在旁边干等。所以真正要做的是让目标先停手：推图停手 → 这一场自然打完 →
  // `adv.battle` 归零 → 每日照 idle 那套顺序跑完 → 再接着推图。
  //
  // 只在"开始跑目标"那一瞬间挡（startMode 之后第一个 tick 就挡上），不中途抢屏。
  // 三个安全阀：① 挡满一小时还没做完就放行；② 战斗五分钟都停不下来就放行；
  // ③ 每天最多重试 3 次，之后当天不再挡。每次放行都写明原因，面板上不留哑谜。
  const DAILY_HOLD_LIMIT = 60 * 60_000;
  const DAILY_BATTLE_LIMIT = 5 * 60_000;
  const DAILY_HOLD_RETRIES = 3;

  function modeLabelOf(mode) {
    return { push: "推图", collect: "普通图鉴收集", roaming: "神兽收集", combined: "协同收集", mega: "超级石收集" }[mode] || "目标";
  }

  // ── 对战塔：按周记账的纯函数（面板和调度共用，不碰 DOM）──────────────
  // 塔的一周以 **UTC 周一** 为起点 —— 游戏 `Tower.weekKey()` 就是这么算的：
  // `(getUTCDay()+6)%7` 往回退到周一，再取 UTC 日期。跨周时游戏会把没跑完的 run
  // 直接作废（`run()` 里 `week !== weekKey() && (save.tower.run = null)`），`best` 也只认
  // 本周的。所以我们的记账必须按周而不是按天 —— 用巴黎日期会差出一整天。
  function towerWeekKey(now = Date.now()) {
    const date = new Date(now);
    const back = (date.getUTCDay() + 6) % 7;
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - back)).toISOString().slice(0, 10);
  }

  // 存档里的塔状态。`save.tower` = { best:{week,floor,ms}, run:{week,floor,ms,mons,log,plated}, ... }，
  // 两个都带 `week`，只有本周的才算数（游戏 `best()` / `run()` 也是这么判的）。
  function towerSnapshot(save, now = Date.now()) {
    const tower = save?.tower || {};
    const week = towerWeekKey(now);
    const run = tower.run && tower.run.week === week ? tower.run : null;
    const best = tower.best && tower.best.week === week ? tower.best : null;
    return {
      week,
      run,
      best,
      floor: Math.max(1, Number(run?.floor) || 1),
      bestFloor: Number(best?.floor) || 0,
      // 塔正在冒险页里跑：`adv.tower` 存在且没有 `kind`（`kind:"candy"` 是糖果工厂）。
      running: Boolean(save?.adv?.tower) && save.adv.tower.kind !== "candy",
    };
  }

  // 本周还有没有值得做的。一周里只有「首次过层」发对战点数和阶段奖励
  // （`cleared()` 里 `floor > best.floor` 才发），所以本周已经有成绩、又没有进行中的
  // run 时再开一趟是从第 1 层重爬、一点奖励都没有 —— 直接收工。
  function towerTodoThisWeek(save, now = Date.now()) {
    const snap = towerSnapshot(save, now);
    if (snap.running) return false; // 正在跑，等它结束
    if (settings.towerSkipWeek === snap.week || settings.towerLockedWeek === snap.week) return false;
    if (settings.towerDoneWeek === snap.week) return false;
    if (snap.best && !snap.run) return false; // 本周已有成绩
    return true;
  }

  function dailyLabelOf(key) {
    return { candy: t("dailyCandy"), raid: t("dailyRaid"), bloc: t("dailyBloc"), tower: t("autoTower"), megaRaid: t("autoMegaRaid"), worldBoss: t("autoWorldBoss") }[key] || key;
  }

  // 超级团体战本周还值不值得去：和塔同一套按周记账，外加解锁条件。
  // 未解锁 / 本周已参战 / 本周判定入口不存在 → 都不挡路。
  function megaRaidTodoThisWeek(save, now = Date.now()) {
    const week = towerWeekKey(now);
    if (settings.megaRaidDoneWeek === week || settings.megaRaidLockedWeek === week) return false;
    if (!regionChampionDone(save, "kalos")) return false;
    // 本期正在打（只剩「跟随战斗」）也不挡：那趟是游戏自己在跑，助手插不进去。
    return !save?.adv?.event?.raid;
  }

  // 今天还没处理掉的每日项。已完成 / 已跳过 / 未解锁的都不算挡路。
  // 糖果"跑着"（存档里 run 还在）照样算没做完 —— 那趟挑战占的就是冒险屏，推图也跑不动。
  function dailyTodoToday(save) {
    const day = ugParisDay();
    const left = [];
    if (settings.autoCandy && !candyFinishedToday(save) && settings.candySkipDay !== day && settings.candyLockedDay !== day) left.push("candy");
    // 团体战入口不可用时会进五分钟退避（deferDailyRaidCheck）—— 退避期间别挡，先推图。
    if (settings.prioritizeDailyRaid && settings.raidDoneDay !== day && !(Number(runtime.dailyRaidRetryAt) > Date.now())) left.push("raid");
    if (settings.autoBloc && !blocFinishedToday(save) && settings.blocSkipDay !== day && settings.blocLockedDay !== day) left.push("bloc");
    // 对战塔是**每周**的，但挡路的机制和每日一样（它一开跑就占住冒险屏），
    // 所以挂在同一个闸门上。默认关着（autoTower=false），不影响原来的每日优先。
    if (settings.autoTower && towerTodoThisWeek(save)) left.push("tower");
    // 传说超级团体战同样是每周一趟，挡路机制一样（一开打就占住冒险屏）。
    if (settings.autoMegaRaid && megaRaidTodoThisWeek(save)) left.push("megaRaid");
    // 世界首领（阿尔宙斯）：每天 3 次护盾期攻击或破盾后 24h 的捕获战，一天只记一次。
    if (settings.autoWorldBoss && worldBossTodoToday(save)) left.push("worldBoss");
    return left;
  }

  // 世界首领今天还值不值得去：神奥联盟通关后才有入口；今天已处理 / 进不去 / 连败跳过都不挡路。
  function worldBossTodoToday(save, now = Date.now()) {
    const day = ugParisDay(now);
    if (!regionChampionDone(save, "sinnoh")) return false;
    if (settings.worldBossDoneDay === day || settings.worldBossLockedDay === day) return false;
    if (settings.worldBossSkipDay === day) return false;
    return !save?.adv?.event?.raid;
  }

  function releaseDailyHold({ reason = "", level = "info", bypassDay = false, retryAfter = 0 } = {}) {
    const day = ugParisDay();
    runtime.dailyHold = false;
    runtime.dailyHoldLeft = [];
    runtime.dailyHoldBattleAt = 0;
    if (bypassDay) runtime.dailyHoldBypassDay = day;
    if (retryAfter) {
      runtime.dailyHoldRetries = (Number(runtime.dailyHoldRetries) || 0) + 1;
      if (runtime.dailyHoldRetries >= DAILY_HOLD_RETRIES) runtime.dailyHoldBypassDay = day;
      else runtime.dailyHoldBypassAt = Date.now() + retryAfter;
    }
    if (reason) log(reason, level);
    renderStatus();
  }

  // 每个 tick 问一次：现在要不要先把每日做完？返回 true = 目标这一 tick 让开。
  function dailyHoldTick(save) {
    const day = ugParisDay();
    const left = dailyTodoToday(save);
    const now = Date.now();
    const label = () => left.map(dailyLabelOf).join(" / ");
    if (!runtime.dailyHold) {
      runtime.dailyHoldLeft = left;
      if (runtime.mode === "idle" || runtime.paused || runtime.error || runtime.tabYield) return false;
      if (runtime.dailyHoldBypassDay === day) return false;
      if (Number(runtime.dailyHoldBypassAt) > now) return false;
      if (!left.length) return false;
      runtime.dailyHold = true;
      runtime.dailyHoldFrom = now;
      runtime.dailyHoldBattleAt = 0;
      log(`今天的每日任务先做完（${label()}），跑完再接着${modeLabelOf(runtime.mode)}`, "info");
      runtime.autoSkip = t("dailyHoldWaiting");
      renderStatus();
      return true;
    }
    if (!left.length) {
      releaseDailyHold({ reason: `今天的每日任务都处理完了，接着${modeLabelOf(runtime.mode)}` });
      return false;
    }
    runtime.dailyHoldLeft = left;
    if (now - runtime.dailyHoldFrom > DAILY_HOLD_LIMIT) {
      releaseDailyHold({
        reason: `每日任务拖了一个小时还没做完（${label()}），先回去${modeLabelOf(runtime.mode)}，剩下的等目标停下来再补`,
        level: "error",
        bypassDay: true,
      });
      return false;
    }
    // 推图停手之后这一场就该自然结束。五分钟还在打，说明游戏自己在连场 ——
    // 再挡下去等于把推图冻死，让开，20 分钟后再试。
    if (save?.adv?.battle) {
      if (!runtime.dailyHoldBattleAt) runtime.dailyHoldBattleAt = now;
      else if (now - runtime.dailyHoldBattleAt > DAILY_BATTLE_LIMIT) {
        releaseDailyHold({
          reason: `战斗一直不停（${label()} 插不进去），先接着${modeLabelOf(runtime.mode)}，20 分钟后再试`,
          level: "error",
          retryAfter: 20 * 60_000,
        });
        return false;
      }
    } else {
      runtime.dailyHoldBattleAt = 0;
    }
    runtime.autoSkip = t("dailyHoldWaiting");
    return true;
  }

  async function manageDailyAuto(save) {
    const pensionOn = Boolean(settings.autoPension && save?.pension);
    // 孵化单独算一条：即使「培育屋自动」关着，到点的蛋也要孵（见 pensionAutoPlan 里的注释）。
    const hatchOn = Boolean(settings.penAutoHatch && save?.pension);
    const pensionAny = pensionOn || hatchOn;
    const ugWork = settings.autoUnderground ? ugAutoWork(save) : null;
    const candyOn = Boolean(settings.autoCandy);
    const blocOn = Boolean(settings.autoBloc);
    const towerOn = Boolean(settings.autoTower);
    const megaRaidOn = Boolean(settings.autoMegaRaid);
    const worldBossOn = Boolean(settings.autoWorldBoss);
    if (!pensionAny && !ugWork && !candyOn && !blocOn && !towerOn && !megaRaidOn && !worldBossOn) return autoSkip("");

    // 推图 / 收集 / 神兽在跑的时候，一般不抢屏幕。但有两类必须放行：
    //  - 培育屋：蛋到点就占着孵化栏，越晚孵越亏，而且它只是点两下再切回来；
    //  - 地下通道：它是练级的主要来源。队伍打不过时唯一的出路就是靠它喂经验，
    //    等级一变 pushTick 就会重算阵容 —— 挡掉它等于永远没有翻盘的机会。
    // 让路条件见下面那条注释：只有 `pending` 和弹窗，不包括 `adv.battle`。
    //
    // 每日优先（261208.2）：目标刚开跑、当天的糖果 / 团体战 / 方块还没做完时，
    // 这一路先不算"忙"——把屏幕让出来按 idle 那套顺序跑每日，跑完再回去接着推。
    const hold = dailyHoldTick(save);
    const busyMode = runtime.mode !== "idle" && !hold;
    if (busyMode) {
      // 推图时**不能**拿 `adv.battle` 当让路判据。实测 2026-12-05 08:41：每 500ms 读一次存档、
      // 连采 60 次，`adv.battle` 100% 为真 —— 战斗一场接一场，中间没有空档。于是这一句等于
      // 把培育屋和地下通道永久饿死：面板一直挂着「战斗进行中，等这一场打完」，而那句话永远
      // 等不到（用户报的「培育屋 / 地下依旧卡着」就是这个）。
      // 切页面本身不打断战斗：同一时段停在培育屋页 12 秒，章节节点照样 11 → 0 → 1。
      // 真正要避让的只有 `adv.pending`（碑文这类当场要做选择的）和盖在页面上的弹窗。
      if (save?.adv?.pending) return autoSkip(t("autoSkipBattle"));
      if (pensionAny) {
        if (pensionReadyNow()) {
          const plan = pensionAutoPlan(save);
          if (plan.hatch) {
            const done = await autoRun("pension", t("autoPension"), () => pensionAutoTick(readSave()), { ok: 60_000 });
            if (done) return true;
          } else if (pensionOn) {
            notePensionWait(save);
          }
        } else if (pensionOn) {
          notePensionWait(save);
        }
      }
      if (ugWork && settings.ugSkipDay !== ugParisDay() && Date.now() >= autoReadyAt("underground") && (ugWork.ready || ugWork.dispatch || ugWork.buy)) {
        const done = await autoRun("underground", t("autoUnderground"), () => undergroundAutoTick(readSave()), { ok: 90_000, giveUpDay: "ugSkipDay" });
        if (done) return true;
      }
      // 地下为什么没动，得写在面板上。原来这里一句都不说，提示还停在上一次的值 ——
      // 真机 2026-12-04：面板写着「今天次数用完了」，游戏上明明还剩 7 趟。
      if (ugWork) {
        if (settings.ugSkipDay === ugParisDay()) {
          autoNote("underground", t("ugGaveUpToday"));
        } else if (Date.now() < autoReadyAt("underground")) {
          autoNote("underground", t("ugWaitNext").replace("{n}", Math.ceil((autoReadyAt("underground") - Date.now()) / 1_000)));
        } else if (!(ugWork.ready || ugWork.dispatch || ugWork.buy)) {
          autoNote("underground", t("autoSkipUnderground"));
        }
      }
      return autoSkip(t("autoSkipBusy"));
    }
    // 只在真打起来的时候让路；每日团体战这类"事件在进行中"只是背景推进，不占视图。
    // 「战斗在跑」不等于「什么都做不了」：切页面**不会**打断游戏自己的推进
    // （2026-12-05 实测，停在培育屋页 12 秒，章节节点照样往前走）。
    // 所以这里只拦 `adv.pending`（碑文这类当场要做选择的）；`adv.battle` 记一笔
    // `battleLive`，只用来挡住「要占整块冒险屏」的那几件事（糖果 / 方块 / 团体战 / 塔 / 团战）。
    // 真机 2026-12-13 10:23 自检：本章连着战败 56 次、`adv.battle` 恒真，
    // 于是培育屋的蛋到点不孵、地下通道还有 1 趟待领也不领，面板只写「战斗进行中，
    // 等这一场打完」—— 那句话永远等不到。培育屋 / 地下必须放行。
    if (save?.adv?.pending) return autoSkip(t("autoSkipBattle"));
    const battleLive = Boolean(save?.adv?.battle);

    const now = Date.now();
    // 糖果挑战正在冒险页里跑（存档里 run 还在）：本页什么都不用点，等这一趟自己跑完。
    // 这里必须先拦一道 —— candyAutoTick 认出 "watching" 时返回 false，会被 autoRun
    // 记成"没认出页面状态"，三个 tick 就把当天跳过了。每日优先上线之后糖果会常态在跑，
    // 这条不拦住，用户看到的就是「糖果跑着跑着被标成今天跳过」。
    if (candyOn && save?.candy?.run) {
      autoNote("candy", t("dailyCandyRunning"));
      return true;
    }
    // ① 培育屋先走：蛋到点了是最有时效的一件事。
    // 主动切页面只为了「蛋到点」和「靛莓果能翻盘」这两种有硬收益的事；
    // 单纯喂普通果不主动切页（进去时顺手喂），否则会变成每分把钟就往培育屋跑一趟。
    if (pensionAny) {
      if (pensionReadyNow()) {
        const plan = pensionAutoPlan(save);
        if (plan.hatch || (pensionOn && plan.shinyBerry)) {
          const done = await autoRun("pension", t("autoPension"), () => pensionAutoTick(readSave()), { ok: 60_000 });
          if (done) return true;
        } else if (pensionOn) {
          runtime.autoSkip = "";
          // 卡片上直接写「还有几分钟到点」，这样不用点进培育屋确认。
          notePensionWait(save, now);
        }
      } else if (pensionOn) {
        runtime.autoSkip = "";
        notePensionWait(save, now);
      }
    }
    // ② 糖果 / 方块：一天各一次，早做早拿收益，排在会反复跑的地下前面。
    // giveUpDay：连着三次没认出页面状态就记在当天，不再反复去戳。
    //
    // ★ 今日团体战还在跑（`adv.event.raid` 有值）时，这两件都得等。
    // 它们和团体战抢的是同一块冒险屏：`gotoRaidPage` 会点侧栏「活动」再点糖果卡片，
    // 团体战的战场当场被顶掉；真机 2026-12-08 用户就是这么撞上的 ——
    // 「同时开每日团体和糖果，团体还没打完就打开糖果了」。
    // 只拦 raid，不拦别的 event：`adv.event` 一刀切曾经把整个自动化饿死一整天
    // （见 dailyTodoToday 上面那段注释），那个坑不能再踩一次。
    // 团体战自己的收尾在 tick 里（`if (save.adv?.event?.raid) return`），这里只管别去抢屏。
    // 一条时间阀：团体战**二十分钟一点没推进**才算卡住，别把今天的糖果 / 方块一起拖死。
    // 原来这阀是死时钟（`dailyRaidScreenAt` 起算二十分钟），异色本来就要打很久 ——
    // 用户 2026-12-10：「异色就是打的比较慢，只要左上角这个进度有变化就行」。
    // 现在改看进度签名：只要 `event.loops / raids.pity` 还在动就一直让路。
    if (save?.adv?.event?.raid) {
      runtime.dailyRaidScreenAt ||= now;
      noteRaidProgress(save, now, raidCardGauge());
      const stillMoving = now - Number(runtime.raidProgressAt || runtime.dailyRaidScreenAt) < 20 * 60_000;
      if (stillMoving) {
        const reason = t("dailyCandyWaitingRaid");
        autoNote("candy", reason);
        autoNote("bloc", reason);
        autoNote("tower", t("towerWaitingRaid"));
        return autoSkip(reason);
      }
      if (!runtime.dailyRaidScreenGiven) {
        runtime.dailyRaidScreenGiven = true;
        log("团体战二十分钟没有推进，糖果 / 方块照跑，团体战等它自己结束", "error");
      }
    } else {
      runtime.dailyRaidScreenAt = 0;
      runtime.dailyRaidScreenGiven = false;
    }
    // 这几件都要占整块冒险屏，只能等战斗空档；`battleLive` 时直接跳过它们。
    if (candyOn && !battleLive && settings.candyLockedDay !== ugParisDay() && now >= autoReadyAt("candy")) {
      const done = await autoRun("candy", t("autoCandy"), () => candyAutoTick(), { ok: 120_000, giveUpDay: "candySkipDay" });
      if (done) return true;
    }
    if (blocOn && !battleLive && settings.blocLockedDay !== ugParisDay() && now >= autoReadyAt("bloc")) {
      const done = await autoRun("bloc", t("autoBloc"), () => blocAutoTick(), { ok: 120_000, giveUpDay: "blocSkipDay" });
      if (done) return true;
    }
    // ③ 对战塔（每周）：只在"本周还没成绩、也没在跑、团体战也没占着屏"时才去。
    // 塔一开跑就占住冒险屏，而且游戏自己配队、不用我们选 —— 所以排在糖果 / 方块之后。
    // 放弃记账不走 autoRun 的 giveUpDay（那个写的是巴黎日期，塔要按周算），由 towerAutoTick 自己记。
    if (towerOn && !battleLive && now >= autoReadyAt("tower")) {
      if (save?.adv?.event?.raid) {
        autoNote("tower", t("towerWaitingRaid"));
      } else if (!towerTodoThisWeek(save)) {
        const snap = towerSnapshot(save);
        autoNote("tower", settings.towerSkipWeek === snap.week ? t("towerSkippedWeek")
          : settings.towerLockedWeek === snap.week ? t("towerLocked")
          : snap.running ? t("towerRunning")
          : t("autoSkipTower"));
      } else {
        const done = await autoRun("tower", t("autoTower"), () => towerAutoTick(), { ok: 180_000, fail: 300_000 });
        if (done) return true;
      }
    }
    // ③' 传说超级团体战（每周二）：和塔一样是「占住冒险屏」的整趟玩法，
    // 排在塔后面。它自带配队按钮（`[data-mr-team]`）+ 游戏优化，比自己拼队稳。
    if (megaRaidOn && !battleLive && now >= autoReadyAt("megaRaid")) {
      if (save?.adv?.event?.raid) {
        autoNote("megaRaid", t("towerWaitingRaid"));
      } else if (settings.megaRaidDoneWeek === towerWeekKey(now)) {
        autoNote("megaRaid", t("megaRaidDone"));
      } else if (settings.megaRaidLockedWeek === towerWeekKey(now)) {
        autoNote("megaRaid", t("megaRaidLocked"));
      } else {
        // 认不出页面状态就退避，别一分钟戳三次；giveUp 用自己的记账（按周）。
        const done = await autoRun("megaRaid", t("autoMegaRaid"), () => megaRaidAutoTick(), { ok: 180_000, fail: 300_000 });
        if (done) return true;
      }
    }
    // ③'' 世界首领 · 阿尔宙斯（每天 3 次护盾期攻击；破盾后 24h 内进捕获战 × 当天最多 10 次）。
    // 排在塔 / 超级团体战之后、地下之前；`[data-wb-atk]` 的编队由游戏 `autoTeam` 自动填，
    // 捕获战（`[data-wbz-go]`）前由助手自动配好攻略阵容（WORLDBOSS_GUIDE）。
    // ok 给 15 秒：进了捕获战下一拍会被 `battleLive` 挡住，等这仗打完、`battle` 一归零就
    // 很快回来结算/再进，不会像原来那样一等三分钟。
    if (worldBossOn && !battleLive && now >= autoReadyAt("worldBoss")) {
      if (save?.adv?.event?.raid) {
        autoNote("worldBoss", t("towerWaitingRaid"));
      } else if (settings.worldBossDoneDay === ugParisDay()) {
        autoNote("worldBoss", t("worldBossDone"));
      } else if (settings.worldBossLockedDay === ugParisDay()) {
        autoNote("worldBoss", t("worldBossLockedToday"));
      } else if (settings.worldBossSkipDay === ugParisDay()) {
        autoNote("worldBoss", t("worldBossSkipped"));
      } else {
        const done = await autoRun("worldBoss", t("autoWorldBoss"), () => worldBossAutoTick(), { ok: 15_000, fail: 300_000 });
        if (done) return true;
      }
    }
    // ④ 地下：只在"有得收 / 有得派 / 该买槽位"时才切页面。
    // 页面结构变了 / 一直点不动时同样别死磕 —— 当天跳过。
    if (ugWork && settings.ugSkipDay !== ugParisDay() && now >= autoReadyAt("underground")) {
      if (ugWork.ready || ugWork.dispatch || ugWork.buy) {
        const done = await autoRun("underground", t("autoUnderground"), () => undergroundAutoTick(readSave()), { ok: 90_000, giveUpDay: "ugSkipDay" });
        if (done) return true;
      } else {
        autoNote("underground", t("autoSkipUnderground"));
      }
    }
    // 剩下这几件都要等战斗空档；战斗一直在跑就把这句留在面板上，别让用户以为助手死了。
    if (battleLive) return autoSkip(t("autoSkipBattle"));
    return false;
  }

  function renderDailyList() {
    const host = document.getElementById("pca-daily-list");
    if (!host) return;
    perf.checklistRuns += 1;
    const startedAt = performance.now();
    let save = null;
    try { save = readSave(); } catch { /* 读不到就全按待办显示 */ }
    const rows = dailyChecklist(save);
    // 勾选框放最右：左边是"今天做完没"（✓/○ + 状态文字），右边是"这个自动任务
    // 开不开"（配置）。两种语义混在一起会被看成同一个意思，所以刻意分开。
    const html = rows.map((row) => `<div class="pca-daily-item ${row.done ? "done" : ""} ${row.on ? "" : "off"}" data-daily="${row.key}"><span class="pca-daily-tick">${row.done ? "✓" : "○"}</span><b>${escapeHtml(row.label)}</b><small>${escapeHtml(row.text)}</small><input type="checkbox" data-setting="${row.setting}" title="${escapeHtml(row.label)}" aria-label="${escapeHtml(row.label)}" ${row.on ? "checked" : ""}></div>`).join("");
    if (host.dataset.sig === html) {
      perf.dailyMs += performance.now() - startedAt;
      return;
    }
    host.dataset.sig = html;
    host.innerHTML = html;
    perf.dailyMs += performance.now() - startedAt;
  }

  // ── 每周玩法：世界首领（261226.1 起自动）+ 传说超级团体战（自动） ────────
  // 数值全部来自游戏包 `CONFIG.WORLDBOSS` / `CONFIG.RAID`：
  //   WORLDBOSS: SHIELD_DAYS 3 · CAPTURE_H 24 · PER_DAY 3 · TEAM 6 · BARS 4 · UNLOCK "sinnoh" · CATCH 1%
  //   RAID:      UNLOCK "Maître"（卡洛斯联盟通关）· LEVEL 100 · CATCH 1% · PITY 150
  //
  // 世界首领（c66a5bfb29 起）：活动首页横幅 `.rh-hb.wb[data-wb-go]` → 子页（`ye("wb")`）。
  //   护盾期：`.wb-view`（没有 `.wb-capv`）里 `[data-wb-atk]` 每次点都由游戏 `autoTeam` 自动填队
  //           （`ie()` 在渲染时把手动队伍替换成 `autoTeam(state)`，打完 `Aa()` 再换下一队），
  //           每天 3 次（`left()`），每次以存档 `wb.n` 加一为准；
  //   捕获期：`.wb-view.wb-capv` + `[data-wbz-go]`（「挑战 / Réessayer / Reprendre」）→
  //           `Screens.adventure.goZone(493)` 进区域 493 的捕获战，进去后游戏自己打（1% 每球）。
  //     `[data-wb-cap]` 只属于客户端结算动画（点它只是关面板），助手不点。
  const WORLD_BOSS = {
    id: 493,
    region: "sinnoh",
    // 宝可方块那一页用的是同一个 `.wb-view` 前缀（`.wb-view.bb-view`），必须排除掉。
    root: ".wb-view:not(.bb-view)",
    go: "[data-wbz-go]",
    atk: "[data-wb-atk]",
    capv: ".wb-view.wb-capv",
  };
  const MEGA_RAID = {
    drawer: '[data-raid-drawer="mega"]',
    root: ".mr-pn",
    go: "[data-mr-go]",
    team: "[data-mr-team]",
    follow: "[data-mr-follow]",
  };

  // ── 世界首领 · 捕获战（261226.3）：自动配攻略阵容 + 连败 10 次当天跳过 ──────────
  // 机制全部来自游戏包 c66a5bfb29（`WorldBossView` / `wr` / `Vn` / `CONFIG.LEGEND_ZONE`）：
  //   · 捕获战的队伍键是 `eventTeams["zone:493"]`；捕获期视图的「更换」`[data-wbz-team]` 打开的是
  //     普通 `EventTeam` 弹窗（`EventTeam.open(493,{key:"zone:493"})`），里面**没有**专属互斥，
  //     但游戏自己带了个 `#evt-opt`「一键优化」—— 用户实测它配的队打不过（30 分钟 0 进度）。
  //   · 阿尔宙斯（一般 · Lv100）每挨一次攻击怒气 +TEAM_SIZE/brought：满编 6 只怒气涨得最慢
  //     （8 次攻击才放一次「制裁光砾」），只带 3 只 4 次就满 —— 所以必须凑满 6 只。
  //   · 满怒的制裁光砾是全场一般属性 AOE：一般打不到幽灵 → 幽灵系直接闪避；
  //   · 一般系打阿尔宙斯没有弱点，只有格斗系 ×2 —— 输出全看格斗招（本系 ×1.5）。
  // 攻略评分 = 对阿尔宙斯的最强招式期望伤害 × 存活系数（幽灵 ×2.2，岩石/钢抗一般 ×1.25）。
  const WORLDBOSS_GUIDE = {
    size: 6,
    maxFails: 10,
    // `EventTeam.open(493,{key: zt})` 的 zt：世界首领捕获期固定是这个串。
    key: "zone:493",
  };

  // 单只对阿尔宙斯的评分：`bestDamageMove` 按游戏同一套伤害公式（本系 1.5、格斗打一般 ×2、
  // 等级差 1.06^Δ、命中折算）算最强招期望伤害；幽灵免疫一般系（制裁光砾）再加一档。
  function worldBossGuideScore(mon) {
    const meta = species(mon?.id);
    if (!meta || !(Number(mon.level) > 0)) return null;
    const { move, damage } = bestDamageMove(mon, { id: WORLD_BOSS.id, level: 100 });
    const offense = Math.max(1, Number(damage) || 1);
    let guard = 1;
    if (meta.t?.includes("ghost")) guard = 2.2;
    else if (typeEffect("normal", meta.t) <= 0.5) guard = 1.25;
    return { score: offense * guard, damage: offense, guard, moveType: move?.type || "", moveKey: move?.key || "" };
  }

  // 按评分从高到低挑满 6 只；同组（beingOf）/ 互斥对（TEAM_APART）跳过，和游戏弹窗同一套规则
  // （`ve()` 里的 `keepOne(..., beingOf)`）。同分比综合能力、等级，再按 uid 定序保证可复现。
  function worldBossGuideTeam(save) {
    const scored = availableTeamCandidates(save)
      .map((mon) => ({ mon, ...worldBossGuideScore(mon) }))
      .filter((item) => item.score != null)
      .sort((a, b) => (b.score - a.score)
        || combinedStatValue(b.mon) - combinedStatValue(a.mon)
        || b.mon.level - a.mon.level
        || String(a.mon.uid).localeCompare(String(b.mon.uid)));
    const picked = [];
    for (const item of scored) {
      if (picked.length >= WORLDBOSS_GUIDE.size) break;
      if (picked.some((other) => teamMembersConflict(item.mon, other.mon))) continue;
      picked.push(item);
    }
    return picked;
  }

  function worldBossGuideUids(save) {
    return worldBossGuideTeam(save).map((item) => String(item.mon.uid));
  }

  // 游戏存档里 `eventTeams["zone:493"]` 的当前名单（弹窗里每次改动都立刻 `F.save()`）。
  function worldBossTeamUids(save) {
    const list = save?.eventTeams?.[WORLDBOSS_GUIDE.key];
    return Array.isArray(list) ? list.map(String) : [];
  }

  // 当天捕获战「没通过」的次数（跨天清零；记在 settings 里，刷新页面不丢）。
  function worldBossFailCount(day = ugParisDay()) {
    return settings.worldBossTryDay === day ? Math.max(0, Math.trunc(Number(settings.worldBossTryCount) || 0)) : 0;
  }

  // 捕获期视图上的「更换」按钮（`button[data-wbz-team]`，`onclick = W` → `EventTeam.open`）。
  function worldBossTeamDialogButton() {
    return document.querySelector(`${WORLD_BOSS.capv} button[data-wbz-team]`)
      || document.querySelector("button[data-wbz-team]");
  }

  // 打开 `#evt-pick.open` 把 `eventTeams["zone:493"]` 改写成攻略名单（`team` 是 worldBossGuideTeam 的结果）。
  //   撤人 / 加人都走 `ugTapPokemon`（pointerdown → pointerup 原地不动）：弹窗的选人只认 pointer 事件
  //   （`#evt-pc` 的 pointerdown → `ls` → `Ga` 的「点选」分支），DOM 的 click 事件完全没用。
  //   排队顺序：先把不在名单里的撤掉（腾出槽位），再按名单顺序逐个 tap 加入。
  async function worldBossConfigureTeam(team) {
    const desired = team.map((item) => String(item.mon.uid));
    const savedUids = () => worldBossTeamUids(readSave());
    const opener = worldBossTeamDialogButton();
    if (!opener) throw new Error("世界首领捕获页找不到「更换」队伍按钮");
    await pacedClick(opener, "打开攻略阵容面板");
    const dialog = await waitFor(evtPickOpen, { label: "攻略阵容面板", timeout: 6_000 });
    const grid = dialog.querySelector("#evt-pc");
    const search = dialog.querySelector("#evt-search");
    if (!grid || !search) throw new Error("攻略阵容面板结构缺失");
    try {
      for (let guard = 0; guard < 12; guard += 1) {
        const extra = savedUids().find((uid) => !desired.includes(uid));
        if (extra == null) break;
        const slot = dialog.querySelector(`#evt-team .slot.filled[data-uid="${CSS.escape(extra)}"]`);
        if (!slot) break;
        await ugTapPokemon(slot);
        await waitFor(() => !savedUids().includes(extra), { label: "移除攻略阵容旁员", timeout: 6_000 }).catch(() => {});
      }
      for (const item of team) {
        const uid = String(item.mon.uid);
        if (savedUids().includes(uid)) continue;
        const name = species(item.mon.id)?.n || item.mon.id;
        let card = await findFixedTeamCard(item.mon, search, grid);
        if (!card) throw new Error(`攻略阵容面板里找不到 ${name}`);
        await ugTapPokemon(card);
        try {
          await waitFor(() => savedUids().includes(uid), { label: "攻略成员入队", timeout: 10_000 });
        } catch {
          // 弹窗重绘后旧句柄作废：重新搜一次再点，别直接判失败。
          card = await findFixedTeamCard(item.mon, search, grid);
          if (card) await ugTapPokemon(card);
          await waitFor(() => savedUids().includes(uid), { label: "攻略成员入队", timeout: 10_000 });
        }
      }
      if (search) {
        search.value = "";
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const finalUids = savedUids();
      const missing = desired.filter((uid) => !finalUids.includes(uid));
      if (missing.length) throw new Error(`攻略阵容没配齐（缺 ${missing.length} 只）`);
      return finalUids;
    } finally {
      const close = evtPickClose();
      if (close && evtPickOpen()) {
        await pacedClick(close, "关闭攻略阵容面板").catch(() => {});
        await waitFor(() => !evtPickOpen(), { label: "关闭攻略阵容面板", timeout: 5_000 }).catch(() => {});
      }
    }
  }

  // 世界首领那一页认三种锚：护盾期视图（只有 `[data-wb-atk]`）、
  // 开放期视图（`.wb-capv` + `[data-wbz-go]`）、以及两者共有的 `.wb-view`。
  function wbPageOpen() {
    return Boolean(document.querySelector(WORLD_BOSS.root)
      || document.querySelector(WORLD_BOSS.go)
      || document.querySelector(WORLD_BOSS.atk));
  }

  // 活动首页 → 世界首领子页。横幅 `[data-wb-go]` 只在游戏自己渲染出来时才有
  // （`WorldBossView.enter(() => ye("wb"))` 才切子页）；护盾期/捕获期都会画这张 `go` 横幅。
  async function worldBossOpenView() {
    await openScreen("raid");
    const root = await waitFor(() => document.querySelector("#raid-root"), { label: "活动页", timeout: 8_000 });
    if (document.querySelector(WORLD_BOSS.root) || document.querySelector(WORLD_BOSS.atk) || document.querySelector(WORLD_BOSS.go)) return true;
    let banner = root.querySelector(".rh-hb.wb[data-wb-go]");
    if (!banner) {
      // 停在上次的活动子页（抽屉）时首页可能被换掉：重点一次侧栏「活动」回首页。
      const navButton = findScreenButton("raid");
      if (navButton) {
        await clickNavEntry(navButton, "回到活动首页");
        await sleep(600);
        banner = document.querySelector("#raid-root .rh-hb.wb[data-wb-go]");
      }
    }
    if (!banner) return false;
    await pacedClick(banner, "世界首领横幅");
    await waitFor(wbPageOpen, { label: "世界首领页", timeout: 8_000 });
    await sleep(350);
    return true;
  }

  // 世界首领：护盾期用游戏自己的自动编队点攻击（每天 ≤ 3 次，以存档 `wb.n` 加一为准）；
  // 捕获期先自动配好攻略阵容（`eventTeams["zone:493"]`，见 WORLDBOSS_GUIDE）再点 `[data-wbz-go]`
  // 进区域 493 的捕获战。没通过（战败，或打赢了 1% 的球没中）记一次；连败 10 次写
  // `worldBossSkipDay` 当天跳过 —— 用户原话：「直接自动配置攻略阵容，十次不通过就跳过」。
  async function worldBossAutoTick() {
    if (!settings.autoWorldBoss) return false;
    const save = readSave();
    if (save?.adv?.battle || save?.adv?.pending) return false;
    const day = ugParisDay();
    if (settings.worldBossDoneDay === day) return autoSkip(t("worldBossDone"));
    if (settings.worldBossLockedDay === day) return autoSkip(t("worldBossLockedToday"));
    if (settings.worldBossSkipDay === day) return autoSkip(t("worldBossSkipped"));
    if (!regionChampionDone(save, "sinnoh")) {
      settings.worldBossLockedDay = day;
      saveSettings();
      autoNote("worldBoss", t("weeklyBossLocked"));
      return autoSkip(t("weeklyBossLocked"));
    }
    if (save?.adv?.event?.raid) {
      autoNote("worldBoss", t("towerWaitingRaid"));
      return false;
    }

    // ① 上一次进过捕获战、现在已不在战斗里 → 结算：捕获成功就收工；没捕获记一次「不通过」。
    if (settings.worldBossTryOpen) {
      settings.worldBossTryOpen = false;
      if (isCaught(readSave(), WORLD_BOSS.id)) {
        settings.worldBossDoneDay = day;
        saveSettings();
        autoNote("worldBoss", t("worldBossCaught"));
        log("世界首领：捕获成功（阿尔宙斯到手）");
        return true;
      }
      const fails = worldBossFailCount(day) + 1;
      settings.worldBossTryDay = day;
      settings.worldBossTryCount = fails;
      if (fails >= WORLDBOSS_GUIDE.maxFails) {
        settings.worldBossSkipDay = day;
        saveSettings();
        autoNote("worldBoss", t("worldBossSkipped"));
        log(`世界首领：连续 ${fails} 次没通过，今天跳过（明天接着来）`, "error");
        return autoSkip(t("worldBossSkipped"));
      }
      saveSettings();
      autoNote("worldBoss", t("worldBossTryFail").replace("{n}", String(fails)));
      log(`世界首领：第 ${fails}/${WORLDBOSS_GUIDE.maxFails} 次没通过，重新配队再打`);
      // 「阿尔宙斯 revient… Retour au chapitre」那屏还要播一小会儿，等它收完再回去点。
      await sleep(1_800);
    }

    const opened = await worldBossOpenView();
    if (!opened) {
      settings.worldBossLockedDay = day;
      saveSettings();
      autoNote("worldBoss", t("worldBossNoEntry"));
      return autoSkip(t("worldBossNoEntry"));
    }
    await sleep(400);

    // ② 破盾后的捕获期：`[data-wbz-go]` 可点 → 先配攻略阵容（不是攻略队就经弹窗改写）→ 进捕获战。
    let capGo = document.querySelector(WORLD_BOSS.go);
    if (capGo && !capGo.disabled) {
      const team = worldBossGuideTeam(readSave());
      if (team.length) {
        const desired = team.map((item) => String(item.mon.uid));
        if (JSON.stringify(worldBossTeamUids(readSave())) !== JSON.stringify(desired)) {
          const uids = await worldBossConfigureTeam(team);
          autoNote("worldBoss", t("worldBossTeamSet"));
          log(`世界首领：已自动配好攻略阵容（${uids.length} 只：${team
            .map((item) => `${species(item.mon.id)?.n || item.mon.id} Lv.${item.mon.level}`)
            .join("、")}）`);
          await sleep(300);
          // 关弹窗会触发 `App.refresh()`：旧句柄可能已经换掉，重新认一次；子页被刷回首页就再进一次。
          capGo = document.querySelector(WORLD_BOSS.go);
          if (!capGo || capGo.disabled) {
            await worldBossOpenView();
            await sleep(400);
            capGo = document.querySelector(WORLD_BOSS.go);
          }
        }
      }
      if (capGo && !capGo.disabled) {
        await pacedClick(capGo, "进入世界首领捕获战");
        const entered = await waitFor(
          () => Boolean(readSave()?.adv?.battle) && Number(readSave()?.adv?.zone?.id) === WORLD_BOSS.id,
          { timeout: 10_000, label: "进入世界首领捕获战" },
        ).then(() => true).catch(() => false);
        if (!entered) {
          autoNote("worldBoss", t("megaRaidNoEnter"));
          log("世界首领：点了挑战但存档没进捕获战，下一轮再试", "error");
          return false;
        }
        settings.worldBossTryOpen = true;
        saveSettings();
        autoNote("worldBoss", t("worldBossJoined"));
        log(`世界首领：已进捕获战（攻略阵容 ${worldBossTeamUids(readSave()).length}/6，第 ${worldBossFailCount(day) + 1} 次尝试）`);
        return true;
      }
    }

    // ② 护盾期：点 `[data-wb-atk]`，等存档 `wb.n` 加一（或页面换成捕获期视图）再点下一次。
    let attacked = 0;
    for (let round = 0; round < 3; round += 1) {
      if (document.hidden) break;
      const atk = document.querySelector(WORLD_BOSS.atk);
      if (!atk || atk.disabled) break;
      const before = Number(readSave()?.wb?.n) || 0;
      if (before >= 3) break;
      await pacedClick(atk, round === 0 ? "世界首领攻击" : `世界首领第 ${round + 1} 次攻击`);
      const settled = await waitFor(
        () => (Number(readSave()?.wb?.n) || 0) > before
          || Boolean(readSave()?.adv?.battle)
          || Boolean(document.querySelector(WORLD_BOSS.capv))
          || Boolean(document.querySelector(`${WORLD_BOSS.root} ${WORLD_BOSS.go}`)),
        { timeout: 25_000, label: "世界首领攻击结算" },
      ).then(() => true).catch(() => false);
      if (!settled) break;
      attacked += 1;
      await sleep(500);
      if (document.querySelector(`${WORLD_BOSS.root} ${WORLD_BOSS.go}`)) break; // 刚把盾打掉 → 下轮走捕获
    }
    const after = readSave();
    const used = Number(after?.wb?.n) || 0;
    const atkLeft = document.querySelector(WORLD_BOSS.atk);
    if (used >= 3 || (attacked > 0 && (!atkLeft || atkLeft.disabled))) {
      settings.worldBossDoneDay = day;
      saveSettings();
      autoNote("worldBoss", t("worldBossDone"));
      log(`世界首领：今日处理完（已攻击 ${used}/3）`);
      return true;
    }
    if (attacked > 0) {
      autoNote("worldBoss", t("worldBossAttack"));
      log(`世界首领：今日已攻击 ${used}/3 次，稍后接着打`);
      return true;
    }
    autoNote("worldBoss", t("weeklyBossReady"));
    return false;
  }

  // 传说超级团体战：活动页 → 超级团体战抽屉 → 游戏优化配队 → 出发。
  // 三种互斥状态，顺序不能反：
  //   打完了  `[data-mr-go]` 带 disabled（写着条件或「下期再来」）
  //   在打中  只剩 `[data-mr-follow]`（跟随战斗），本页没得点
  //   能打    `[data-mr-go]` 可点，`[data-mr-team]` 也在
  async function megaRaidAutoTick() {
    if (!settings.autoMegaRaid) return false;
    const save = readSave();
    if (save?.adv?.battle || save?.adv?.pending) return false;
    const week = towerWeekKey();
    if (settings.megaRaidDoneWeek === week) return autoSkip(t("megaRaidDone"));
    if (settings.megaRaidLockedWeek === week) return autoSkip(t("megaRaidLocked"));
    if (!regionChampionDone(save, "kalos")) {
      settings.megaRaidLockedWeek = week;
      saveSettings();
      autoNote("megaRaid", t("megaRaidLocked"));
      return autoSkip(t("megaRaidLocked"));
    }
    // 今日团体战还在跑：开这个会把团体战的战场顶掉，和塔的处理一样。
    if (save?.adv?.event?.raid) {
      autoNote("megaRaid", t("towerWaitingRaid"));
      return false;
    }

    const root = await gotoRaidPage(MEGA_RAID.drawer, MEGA_RAID.root, "超级团体战页", { optional: true });
    if (!root) {
      // c66a5bfb29 起：没拥有本周 Mega 的 base 宝可梦时，活动页横幅不是抽屉，
      // 只画一行 `<span class="warn">🔒 Possède {name}</span>`（`needs(boss)=[{text:"Possède {name}", ok: owns(base)}]`）。
      // 照抄它，面板上就能说清「缺哪只」，不再糊成一句「没入口」。
      const warn = document.querySelector("#raid-root .rh-hb.mr .warn, #raid-root .mp-chips .warn");
      const missing = (warn?.textContent || "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").replace(/^\s*(?:Possède|拥有)\s*/i, "").trim();
      settings.megaRaidLockedWeek = week;
      saveSettings();
      if (missing) {
        const text = t("megaRaidNeedBase").replace("{name}", missing);
        autoNote("megaRaid", text);
        log(`传说超级团体战：本周进不去 —— 缺宝可梦 ${missing}`, "error");
        return autoSkip(text);
      }
      autoNote("megaRaid", t("megaRaidNoEntry"));
      return autoSkip(t("megaRaidNoEntry"));
    }
    await sleep(350);

    if (document.querySelector(`${MEGA_RAID.root} ${MEGA_RAID.follow}`)) {
      autoNote("megaRaid", t("megaRaidRunning"));
      return true;
    }

    const team = document.querySelector(`${MEGA_RAID.root} ${MEGA_RAID.team}`);
    if (team) {
      await pacedClick(team, "打开超级团体战队伍");
      await waitFor(evtPickOpen, { label: "队伍面板", timeout: 6_000 });
      const optimize = document.querySelector(`${EVT_PICK} #evt-opt`);
      if (optimize) {
        await pacedClick(optimize, "游戏优化配队");
        await sleep(400);
      }
      const close = evtPickClose();
      if (close) {
        await pacedClick(close, "关闭队伍面板");
        await waitFor(() => !evtPickOpen(), { label: "关闭队伍面板", timeout: 5_000 });
      }
      await sleep(300);
    }

    const go = document.querySelector(`${MEGA_RAID.root} ${MEGA_RAID.go}`);
    if (!go) throw new Error("超级团体战页没渲染出参战按钮");
    if (go.disabled) {
      // 条件没满足（等级 / 传说数量）或本期已结束：按钮上就写着原因，照抄给人看。
      const why = (go.textContent || "").trim() || t("megaRaidWait");
      autoNote("megaRaid", why);
      return autoSkip(why);
    }
    await pacedClick(go, "加入传说超级团体战");
    const inside = await waitFor(() => Boolean(readSave()?.adv?.zone), { label: "进入超级团体战", timeout: 8_000 })
      .then(() => true).catch(() => false);
    if (!inside) {
      autoNote("megaRaid", t("megaRaidNoEnter"));
      return false;
    }
    settings.megaRaidDoneWeek = week;
    saveSettings();
    autoNote("megaRaid", t("megaRaidJoined"));
    log(`传说超级团体战：已用游戏优化配队并出发（${team ? "配队完成" : "沿用已有队伍"}）`);
    return true;
  }

  // ── 每周玩法 ────────────────────────────────────────────────────────
  // 真机 2026-12-09 用户给的三张活动卡：
  //   ① 每周 · 对战塔（每周一换周）—— **已接入自动化**（towerAutoTick）
  //   ② 世界首领 · 阿尔宙斯（周五 18:00 巴黎开期，护盾期 3 天，破盾后开放 24 小时）
  //      —— 只做「带你过去」：每天 3 次攻击是硬额度，伤害提交云端，见上面那段注释
  //   ③ 每周二 · 传说超级团体战（卡洛斯联盟通关后开放）—— **已接入自动化**（megaRaidAutoTick）
  // 塔的状态全部从存档 + 记账推出来（towerSnapshot），这里**不点任何东西**：
  // 点不点由 manageDailyAuto 里的 towerAutoTick / megaRaidAutoTick 决定。
  // ───────────────────────── 261224.3：任务队列 / 追捕队列 / 指定道具刷取 / 游走传说 ─────────────────────────
  const TASK_QUEUE_TYPES = ["push", "collect", "roaming", "combined", "mega", "hunt"];
  const ELITE_ITEM_NAMES = { "prison-bottle": ["惩戒之瓶", "Prison Bottle"] };
  // 路程耗时估算：每场按 15 秒算（只用于「每小时轮次」的横向比较，不是实测）。
  const ITEM_FARM_BATTLE_SEC = 15;

  function taskQueueLabel(type) {
    const labels = {
      push: ["推图", "Story"], collect: ["普通图鉴收集", "Dex collection"], roaming: ["神兽收集", "Legendary hunt"],
      combined: ["协同收集", "Combined"], mega: ["收集超级石", "Mega stones"], hunt: ["追捕队列", "Hunt queue"],
    };
    return labels[type]?.[language() === "en" ? 1 : 0] || type;
  }

  function taskQueueRun() {
    const raw = settings.taskQueueRun && typeof settings.taskQueueRun === "object" ? settings.taskQueueRun : {};
    settings.taskQueueRun = {
      active: Boolean(raw.active), paused: Boolean(raw.paused),
      index: Math.max(0, Math.trunc(Number(raw.index) || 0)), currentId: String(raw.currentId || ""),
      spentMs: Math.max(0, Number(raw.spentMs) || 0), startedAt: Math.max(0, Number(raw.startedAt) || 0),
    };
    return settings.taskQueueRun;
  }

  function taskQueueUsedMs(run, now = Date.now()) {
    return Math.max(0, Number(run.spentMs) || 0) + (run.startedAt ? Math.max(0, now - Number(run.startedAt)) : 0);
  }

  function taskQueueAdd(type, minutes) {
    if (!TASK_QUEUE_TYPES.includes(type)) return null;
    const queue = Array.isArray(settings.taskQueue) ? settings.taskQueue : (settings.taskQueue = []);
    const task = {
      id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      type,
      minutes: Math.max(0, Math.min(1440, Math.trunc(Number(minutes) || 0))),
    };
    queue.push(task);
    saveSettings();
    return task;
  }

  function taskQueueRemove(index) {
    const queue = Array.isArray(settings.taskQueue) ? settings.taskQueue : [];
    if (index < 0 || index >= queue.length) return;
    const run = taskQueueRun();
    const removedCurrent = run.active && index === run.index;
    queue.splice(index, 1);
    if (index < run.index) run.index -= 1;
    else if (removedCurrent) { run.currentId = ""; run.spentMs = 0; run.startedAt = 0; }
    saveSettings();
  }

  // 停止时的队列记账：reason 为空 = 人点的「停止」→ 暂停在当前项、已用时间留着；
  // reason 非空 = 自动收工 / 预算到 / 跳过 → 指针挪到下一项，预算从 0 重算。
  function taskQueueHandleStop(reason) {
    const run = taskQueueRun();
    if (!run.active) return;
    if (!reason) {
      run.paused = true;
      run.spentMs = taskQueueUsedMs(run);
      run.startedAt = 0;
      saveSettings();
      return;
    }
    const queue = Array.isArray(settings.taskQueue) ? settings.taskQueue : [];
    run.index = Math.min(queue.length, run.index + 1);
    run.currentId = "";
    run.spentMs = 0;
    run.startedAt = 0;
    saveSettings();
  }

  function taskQueueBudgetTick(now = Date.now()) {
    const run = taskQueueRun();
    if (!run.active || run.paused || runtime.mode === "idle") return false;
    const queue = Array.isArray(settings.taskQueue) ? settings.taskQueue : [];
    const task = queue[run.index];
    if (!task || !(Number(task.minutes) > 0)) return false;
    if (!run.startedAt) { run.startedAt = now; saveSettings(); return false; }
    if (taskQueueUsedMs(run, now) < Number(task.minutes) * 60000) return false;
    log(`任务队列：第 ${run.index + 1} 项预算 ${task.minutes} 分钟到，换下一项`);
    stopMode(`预算 ${task.minutes} 分钟到`);
    return true;
  }

  function taskQueueTick(now = Date.now()) {
    const run = taskQueueRun();
    if (!run.active || run.paused) return false;
    const queue = Array.isArray(settings.taskQueue) ? settings.taskQueue : [];
    if (!queue.length || run.index >= queue.length) {
      run.active = false; run.paused = false; run.index = 0; run.currentId = ""; run.spentMs = 0; run.startedAt = 0;
      saveSettings();
      log(t("taskQueueDone"));
      return false;
    }
    const task = queue[run.index];
    if (task.type === "hunt") {
      let left = 0;
      try { left = huntPendingIds(readSave()).length; } catch { left = 0; }
      if (!left) {
        run.index += 1; run.currentId = ""; run.spentMs = 0; run.startedAt = 0;
        saveSettings();
        log("任务队列：追捕队列是空的，跳过这一项");
        return taskQueueTick(now);
      }
    }
    if (run.currentId !== task.id) { run.currentId = task.id; run.spentMs = 0; }
    if (!run.startedAt) run.startedAt = now;
    saveSettings();
    log(`任务队列：第 ${run.index + 1}/${queue.length} 项 · ${taskQueueLabel(task.type)}${Number(task.minutes) > 0 ? ` · 预算 ${task.minutes} 分钟` : ""}`);
    startMode(task.type);
    return true;
  }

  function taskQueueStart() {
    const run = taskQueueRun();
    const queue = Array.isArray(settings.taskQueue) ? settings.taskQueue : [];
    if (!queue.length) { log("任务队列是空的，先添加一项"); return false; }
    if (!run.active) { run.active = true; run.paused = false; run.index = 0; run.currentId = ""; run.spentMs = 0; run.startedAt = 0; }
    else run.paused = false;
    saveSettings();
    if (runtime.paused && runtime.mode !== "idle") { runtime.paused = false; log("任务已继续"); }
    log(`任务队列已启动（${queue.length} 项）`);
    if (runtime.mode === "idle") taskQueueTick();
    renderTaskQueue();
    return true;
  }

  function taskQueuePause() {
    const run = taskQueueRun();
    if (!run.active) return false;
    run.paused = true;
    if (runtime.mode !== "idle" && !runtime.paused) runtime.paused = true;
    run.spentMs = taskQueueUsedMs(run);
    run.startedAt = 0;
    saveSettings();
    log("任务队列已暂停");
    renderTaskQueue();
    return true;
  }

  function taskQueueSkip() {
    const run = taskQueueRun();
    if (!run.active) { log("任务队列没在跑"); return false; }
    if (runtime.mode !== "idle") { stopMode("跳过当前项"); return true; }
    const queue = Array.isArray(settings.taskQueue) ? settings.taskQueue : [];
    run.index = Math.min(queue.length, run.index + 1);
    run.currentId = ""; run.spentMs = 0; run.startedAt = 0;
    saveSettings();
    log("任务队列：跳过当前项");
    taskQueueTick();
    renderTaskQueue();
    return true;
  }

  function taskQueueClear() {
    settings.taskQueue = [];
    settings.taskQueueRun = { active: false, paused: false, index: 0, currentId: "", spentMs: 0, startedAt: 0 };
    saveSettings();
    log("任务队列已清空");
    renderTaskQueue();
  }

  function taskQueueHtml() {
    const run = taskQueueRun();
    const queue = Array.isArray(settings.taskQueue) ? settings.taskQueue : [];
    if (!queue.length) return `<div class="pca-note">${escapeHtml(t("taskQueueEmpty"))}</div>`;
    const head = `<div class="pca-note">${escapeHtml(run.active ? (run.paused ? t("taskQueuePausedAt") : t("taskQueueRunAt")).replace("{i}", String(Math.min(queue.length, run.index + 1))).replace("{n}", String(queue.length)) : t("taskQueueIdle"))}</div>`;
    const rows = queue.map((task, index) => {
      const cur = run.active && !run.paused && run.index === index;
      const done = run.active && index < run.index;
      const label = Number(task.minutes) > 0
        ? t("taskQueueItem").replace("{type}", taskQueueLabel(task.type)).replace("{m}", String(task.minutes))
        : t("taskQueueItemFree").replace("{type}", taskQueueLabel(task.type));
      return `<div class="pca-target${cur ? " valid" : ""}"><span>${done ? "✓ " : cur ? "▶ " : `${index + 1}. `}${escapeHtml(label)}</span><small><button class="pca-btn pca-mini" type="button" data-act="task-queue-remove" data-task-index="${index}">${escapeHtml(t("taskQueueRemove"))}</button></small></div>`;
    }).join("");
    return head + rows;
  }

  function renderTaskQueue() {
    const root = document.querySelector("#pca-task-queue");
    if (!root) return;
    const html = taskQueueHtml();
    if (root.dataset.sig === html) return;
    root.dataset.sig = html;
    root.innerHTML = html;
  }

  // ── 追捕队列：把目标排到最前，落地在收集图上反复打直到抓到 ──
  function huntPendingIds(save) {
    const list = Array.isArray(settings.huntQueue) ? settings.huntQueue : [];
    return list.filter((id) => species(id) && !isCaught(save, id));
  }

  function toggleHuntTarget(id) {
    const speciesId = Number(id);
    if (!species(speciesId)) return;
    const queue = Array.isArray(settings.huntQueue) ? settings.huntQueue : (settings.huntQueue = []);
    const at = queue.indexOf(speciesId);
    const added = at < 0;
    if (added) queue.push(speciesId);
    else queue.splice(at, 1);
    saveSettings();
    runtime.collectionQueueSignature = "";
    log(t(added ? "huntAdded" : "huntRemoved").replace("{name}", `#${speciesDisplayNumber(speciesId)} ${species(speciesId).n}`));
    renderSourcePanel();
    renderHuntQueue();
  }

  function huntQueueHtml(save) {
    const queue = Array.isArray(settings.huntQueue) ? settings.huntQueue : [];
    if (!queue.length) return `<div class="pca-note">${escapeHtml(t("huntEmpty"))}</div>`;
    return queue.map((id, index) => {
      const meta = species(id);
      const caught = save ? isCaught(save, id) : false;
      let state = t("huntCaught");
      if (!caught && save) state = plansForSpecies(save, id).length ? t("huntReady") : t("huntWaiting");
      return `<div class="pca-target${caught ? "" : " valid"}"><span>${index + 1}. #${escapeHtml(String(speciesDisplayNumber(id)))} ${escapeHtml(meta?.n || String(id))}</span><small>${escapeHtml(state)} · <button class="pca-btn pca-mini" type="button" data-act="hunt-remove" data-hunt-id="${id}">${escapeHtml(t("huntRemove"))}</button></small></div>`;
    }).join("");
  }

  function renderHuntQueue() {
    const root = document.querySelector("#pca-hunt-queue");
    if (!root) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const html = huntQueueHtml(save);
    if (root.dataset.sig === html) return;
    root.dataset.sig = html;
    root.innerHTML = html;
  }

  function startHuntQueue() {
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const pending = save ? huntPendingIds(save).length : (settings.huntQueue || []).length;
    if (!pending) { log(t("huntEmptyStart"), "error"); renderStatus(); return false; }
    runtime.collectionQueueSignature = "";
    startMode("hunt");
    return true;
  }

  // ── 指定道具刷取：道路掉落按步数估每小时轮次；精英战只列条件 ──
  function itemKeyLabel(key) {
    if (ROAD_ITEM_NAMES[key]) return roadItemName(key);
    const elite = ELITE_ITEM_NAMES[key];
    return elite ? elite[language() === "en" ? 1 : 0] : key;
  }

  function itemFarmKeys() {
    const keys = [];
    for (const source of ROAD_ITEM_SOURCES) if (!keys.includes(source.key)) keys.push(source.key);
    for (const source of ELITE_ITEM_SOURCES) if (!keys.includes(source.key)) keys.push(source.key);
    return keys;
  }

  function itemFarmReport(save, key, now = Date.now()) {
    const chosen = String(key || "");
    const road = [];
    for (const source of ROAD_ITEM_SOURCES) {
      if (source.key !== chosen) continue;
      const item = chapter(source.chapter);
      if (!item) continue;
      const step = Math.max(0, Number(source.step) || 0);
      const nodes = Math.max(1, step + 1);
      const seconds = nodes * ITEM_FARM_BATTLE_SEC;
      const routes = (item.routes || []).filter((route) => Number(route.stepIndex) >= step);
      const route = routes[0] || (item.routes || []).at(-1) || null;
      road.push({
        kind: "road", chapter: item.index, chapterName: item.name, region: item.region,
        zone: route?.name || "", sourceZone: route?.sourceName || "",
        step, nodes, seconds, perHour: seconds > 0 ? 3600 / seconds : 0,
        unlocked: item.index <= Number(save?.adv?.unlocked ?? -1),
        badge: source.badge || "",
        badgeOk: !source.badge || Boolean(save?.adv?.badges?.includes(source.badge)),
        ownsOk: (source.owns || []).every((id) => ownsSpecialPrerequisite(save, id)),
        held: specialItemHeld(save, chosen),
      });
    }
    const ready = (entry) => Number(entry.unlocked && entry.badgeOk && entry.ownsOk);
    road.sort((a, b) => ready(b) - ready(a) || a.step - b.step || a.chapter - b.chapter);
    const elite = [];
    for (const source of ELITE_ITEM_SOURCES) {
      if (source.key !== chosen) continue;
      const zone = DATA.specialZones.find((item) => Number(item.id) === Number(source.zone)) || null;
      const condition = zone ? specialConditionStatus(save, zone.condition, zone) : null;
      elite.push({
        kind: "elite", zoneId: Number(source.zone), tier: Number(source.tier) || 0,
        zone: zone?.zone || `#${source.zone}`, region: zone?.region || "",
        met: Boolean(condition?.met), reason: condition?.reason || "",
      });
    }
    return { key: chosen, label: itemKeyLabel(chosen), held: specialItemHeld(save, chosen), road, elite };
  }

  function itemFarmHtml(save, now = Date.now()) {
    const keys = itemFarmKeys();
    const selected = keys.includes(String(settings.itemFarmKey || "")) ? String(settings.itemFarmKey) : "";
    const options = [`<option value="" ${selected ? "" : "selected"}>${escapeHtml(t("itemFarmNone"))}</option>`]
      .concat(keys.map((key) => `<option value="${escapeHtml(key)}" ${selected === key ? "selected" : ""}>${escapeHtml(itemKeyLabel(key))}</option>`)).join("");
    let body = `<div class="pca-note">${escapeHtml(t("itemFarmNote"))}</div>`;
    if (!selected) return `<div class="pca-row"><select class="pca-select pca-grow" id="pca-item-farm">${options}</select></div>${body}`;
    const report = itemFarmReport(save, selected, now);
    const rows = [];
    if (report.held) rows.push(`<div class="pca-note">${escapeHtml(`${report.label} · ${t("itemFarmHeld")}`)}</div>`);
    else rows.push(`<div class="pca-note">${escapeHtml(t("itemFarmChosen").replace("{name}", report.label))}</div>`);
    for (const entry of report.road) {
      const flags = [];
      if (!entry.unlocked) flags.push(t("itemFarmLocked"));
      if (!entry.badgeOk) flags.push(t("itemFarmBadge").replace("{badge}", entry.badge));
      if (!entry.ownsOk) flags.push(t("itemFarmOwns"));
      const meta = `${t("itemFarmRate").replace("{step}", String(entry.step)).replace("{sec}", String(Math.round(entry.seconds))).replace("{hour}", entry.perHour.toFixed(1))}${flags.length ? ` · ${flags.join(" · ")}` : ""}`;
      rows.push(`<div class="pca-src-row"><span class="pca-src-where">${escapeHtml(sourceWhereText(entry.region, entry.chapterName, entry.zone))}</span><span class="pca-src-meta">${escapeHtml(meta)}</span></div>`);
    }
    for (const entry of report.elite) {
      const state = entry.met ? t("itemFarmMet") : t("itemFarmUnmet").replace("{why}", entry.reason || t("specialConditionLocked"));
      rows.push(`<div class="pca-src-row"><span class="pca-src-where">${escapeHtml(sourceWhereText(entry.region, t("itemFarmElite").replace("{zone}", entry.zone), ""))}</span><span class="pca-src-meta">${escapeHtml(state)}</span></div>`);
    }
    return `<div class="pca-row"><select class="pca-select pca-grow" id="pca-item-farm">${options}</select></div>${body}<div class="pca-src">${rows.join("")}</div>`;
  }

  function renderItemFarm() {
    const root = document.querySelector("#pca-item-farm-out");
    if (!root) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const html = itemFarmHtml(save);
    if (root.dataset.sig === html) return;
    root.dataset.sig = html;
    root.innerHTML = html;
  }

  // ── 游走传说：8 只游走目标的位置 / 天气 / 解锁，护栏（大师球 / 手动切章） ──
  function roamersReport(save, now = Date.now()) {
    return roamingPriorityIds().map((id, index) => {
      const meta = species(id);
      const group = (DATA.roamingGroups || []).find((item) => item.ids.includes(id)) || { unlock: "", regions: [] };
      const state = save?.roam?.at?.[id] || {};
      const roamingChapter = state.ch ?? state.chapter;
      const until = Number(state.until ?? state.at ?? 0) || 0;
      const weather = DATA.roamingWeather?.[id] || "";
      let status = "waiting";
      let chapterName = "";
      let zone = "";
      let leftMin = 0;
      if (save && roamingCaughtStatus(save, id).caught) status = "caught";
      else if (save && group.regions.length && !group.regions.some((region) => regionInCollectionScope(save, region))) status = "out";
      else if (save && group.unlock && !(save.adv?.badges || []).includes(group.unlock)) status = "locked";
      else if (Number.isInteger(roamingChapter) && until > now) {
        status = "active";
        chapterName = chapter(roamingChapter)?.name || `#${roamingChapter}`;
        zone = String(state.zone || state.zn || state.place || "");
        leftMin = Math.max(1, Math.ceil((until - now) / 60000));
      }
      return { id, rank: index + 1, name: meta?.n || String(id), caught: status === "caught", status,
        chapter: roamingChapter, chapterName, zone, leftMin, weather,
        weatherLabel: weather ? sourceWeatherLabel(weather) : "", unlock: group.unlock || "" };
    });
  }

  function roamersHtml(save, now = Date.now()) {
    const rows = roamersReport(save, now);
    const masterBalls = Number(save?.items?.["master-ball"] || 0);
    const head = `<div class="pca-row"><button class="pca-btn" type="button" data-act="roam-auto">${escapeHtml(t("roamAuto"))}</button><span class="pca-note">${escapeHtml(masterBalls > 0 ? t("roamMasterBall").replace("{n}", String(masterBalls)) : t("roamersNote"))}</span></div>`;
    const body = rows.map((row) => {
      let state = t("roamStatusWaiting");
      if (row.status === "caught") state = t("huntCaught");
      else if (row.status === "out") state = t("roamStatusOut");
      else if (row.status === "locked") state = t("roamStatusLocked").replace("{region}", t(row.unlock.replace("Maître ", "").toLowerCase()));
      else if (row.status === "active") state = t("roamAt").replace("{chapter}", row.chapterName).replace("{zone}", row.zone ? ` · ${row.zone}` : "").replace("{min}", String(row.leftMin));
      const need = row.weatherLabel ? ` · ${t("roamWeatherNeed").replace("{weather}", row.weatherLabel)}` : "";
      return `<div class="pca-target${row.status === "active" ? " valid" : ""}"><span>${row.rank}. #${escapeHtml(String(speciesDisplayNumber(row.id)))} ${escapeHtml(row.name)}</span><small>${escapeHtml(state + need)}</small></div>`;
    }).join("");
    return head + body;
  }

  function renderRoamers() {
    const root = document.querySelector("#pca-roamers");
    if (!root) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const html = roamersHtml(save);
    root.dataset.sig = html;
    root.innerHTML = html;
  }

  function startRoamAuto() {
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const masterBalls = Number(save?.items?.["master-ball"] || 0);
    if (masterBalls > 0) {
      const message = t("roamMasterBall").replace("{n}", String(masterBalls));
      log(message, "error");
      notifyUser(t("roamersTitle"), message);
      renderStatus();
      return false;
    }
    runtime.roamGuard = { chapter: Number(save?.adv?.chapter) };
    startMode("roaming");
    return true;
  }

  // ───────────────────────── 261224.4：养成效率（收益排行 / 路闪预测 / 孵蛋三列 / 地下全天计划） ─────────────────────────
  const FARM_BATTLE_SEC = 20;
  const FARM_STEP_SEC = 4;
  const SHINY_BASE_RATE = 1 / 2048;
  const SHINY_BUFF_MULT = 2;

  function farmRankReport(save, now = Date.now()) {
    const rows = [];
    for (const item of availableChapters(save)) {
      const routes = (item.routes || []).filter((route) => Number(route.wild) > 0);
      if (!routes.length) continue;
      const route = [...routes].sort((a, b) => Number(b.wild) - Number(a.wild) || Number(b.levelBand?.[1] || 0) - Number(a.levelBand?.[1] || 0))[0];
      const level = Math.max(1, Number(route.levelBand?.[1] || item.ace || 1));
      const wild = Math.max(1, Number(route.wild) || 1);
      const steps = Math.max(0, Number(route.stepIndex) || 0);
      const seconds = wild * FARM_BATTLE_SEC + steps * FARM_STEP_SEC;
      const next = chapter(item.index + 1);
      const nextSame = next && next.region === item.region ? next : null;
      rows.push({
        chapter: item.index, name: item.name, region: item.region, zone: route.name, sourceZone: route.sourceName,
        level, wild, steps, seconds, score: (level * wild) / (seconds / 60),
        current: Number(save?.adv?.chapter) === item.index,
        gate: nextSame ? nextSame.name : "", gateLocked: Boolean(nextSame && nextSame.index > Number(save?.adv?.unlocked ?? -1)),
      });
    }
    rows.sort((a, b) => b.score - a.score || b.level - a.level || a.chapter - b.chapter);
    const top = rows[0] || null;
    const current = rows.find((row) => row.current) || null;
    return { rows, top, current, topRank: top ? 1 : 0, currentRank: current ? rows.indexOf(current) + 1 : 0 };
  }

  function farmRankHtml(save, now = Date.now()) {
    const report = farmRankReport(save, now);
    if (!report.rows.length) return `<div class="pca-note">${escapeHtml(t("farmNote"))}</div>`;
    const summary = report.current && report.top
      ? (report.current.chapter === report.top.chapter
        ? t("farmStay")
        : t("farmSwitch").replace("{name}", report.top.name).replace("{from}", report.current.score.toFixed(1)).replace("{to}", report.top.score.toFixed(1)))
      : "";
    const rows = report.rows.slice(0, 8).map((row) => `<tr><td>#${row.chapter} ${escapeHtml(row.name)}${row.current ? " ●" : ""}<br><small class="pca-note">${escapeHtml(row.zone)} · ${escapeHtml(t("farmScoreLine").replace("{level}", String(row.level)).replace("{wild}", String(row.wild)).replace("{sec}", String(Math.round(row.seconds))))}</small></td><td>Lv.${row.level}</td><td>${row.wild}</td><td>${row.score.toFixed(1)}</td><td>${escapeHtml(row.gate ? `${t("farmGateNext").replace("{name}", row.gate)}${row.gateLocked ? " 🔒" : ""}` : t("farmGateLast"))}</td></tr>`).join("");
    return `<div class="pca-note">${escapeHtml(summary)}</div>
      <div class="pca-egg-host"><table class="pca-egg-table"><thead><tr><th>${t("farmHeadPlace")}</th><th>${t("farmHeadLevel")}</th><th>${t("farmHeadWild")}</th><th>${t("farmHeadScore")}</th><th>${t("farmHeadGate")}</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="pca-note">${escapeHtml(t("farmNote"))}</div>`;
  }

  function renderFarmRank() {
    const root = document.querySelector("#pca-farm-rank");
    if (!root) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const html = save ? farmRankHtml(save) : `<div class="pca-note">—</div>`;
    if (root.dataset.sig === html) return;
    root.dataset.sig = html;
    root.innerHTML = html;
  }

  // 地区异色图鉴：dexRegionMap 给出每只种的归属地区；存档里 dex[id].shiny > 0 记作异色已收。
  function shinyDexComplete(save, region) {
    const map = dexRegionMap();
    const ids = Object.keys(DATA.species).map(Number).filter((id) => map.get(id) === region);
    if (!ids.length) return false;
    return ids.every((id) => Number(save?.dex?.[id]?.shiny || 0) > 0);
  }

  function wildShinyRate(save, region, now = Date.now()) {
    const dexDone = shinyDexComplete(save, region);
    const buff = Boolean(activeBuffAt(save, "shiny", now));
    const base = SHINY_BASE_RATE * (dexDone ? 2 : 1);
    return { base, dexDone, buff, berry: base * SHINY_BUFF_MULT, rate: Math.min(1, base * (buff ? SHINY_BUFF_MULT : 1)) };
  }

  function routeShinyReport(save, chapterIndex = Number(save?.adv?.chapter), now = Date.now()) {
    const item = chapter(Number(chapterIndex));
    if (!item) return null;
    const routes = (item.routes || []).filter((route) => Number(route.wild) > 0);
    const route = routes.length ? [...routes].sort((a, b) => Number(b.wild) - Number(a.wild))[0] : null;
    const wildPoints = Math.max(1, Number(route?.wild || 1));
    const extraNodes = Math.max(0, (item.steps || []).length - (item.routes || []).length);
    const rates = wildShinyRate(save, item.region, now);
    const wait = encounterWait(rates.rate, wildPoints);
    const berryWait = encounterWait(rates.berry, wildPoints);
    const minutesOf = (rounds, nodes) => (rounds * nodes * FARM_BATTLE_SEC) / 60;
    return {
      chapter: item.index, name: item.name, region: item.region, zone: route?.name || "",
      wildPoints, extraNodes, ...rates,
      battles: wait.battles, rounds: wait.rounds,
      minutes: minutesOf(wait.rounds, wildPoints), mapMinutes: minutesOf(wait.rounds, wildPoints + extraNodes),
      berryBattles: berryWait.battles, berryRounds: berryWait.rounds,
      berryMinutes: minutesOf(berryWait.rounds, wildPoints), berryMapMinutes: minutesOf(berryWait.rounds, wildPoints + extraNodes),
    };
  }

  function shinyForecastHtml(save, now = Date.now()) {
    const report = routeShinyReport(save, undefined, now);
    if (!report) return `<div class="pca-note">—</div>`;
    const pct = (value) => `${(value * 100).toFixed(3)}%`;
    return `<div class="pca-kv">
        <span>${escapeHtml(t("shinyRates").replace("{now}", pct(report.rate)).replace("{berry}", pct(report.berry)))}</span><span>${escapeHtml(t("shinyRound").replace("{w}", String(report.wildPoints)))}</span>
        <span>${escapeHtml(report.dexDone ? t("shinyDexDone") : t("shinyDexTodo"))}</span><span>${escapeHtml(report.buff ? t("shinyBuff") : "")}</span>
      </div>
      <div class="pca-note">${escapeHtml(`#${report.chapter} ${report.name} · ${report.zone}`)}</div>
      <div class="pca-note">${escapeHtml(t("shinyPerBattle").replace("{n}", formatWait(report.battles)))}</div>
      <div class="pca-note">${escapeHtml(t("shinyPure").replace("{battles}", formatWait(report.battles)).replace("{minutes}", pensionMinutes(report.minutes * 60000)))}</div>
      <div class="pca-note">${escapeHtml(t("shinyMap").replace("{extra}", String(report.extraNodes)).replace("{minutes}", pensionMinutes(report.mapMinutes * 60000)))}</div>
      <div class="pca-note">${escapeHtml(t("shinyStarf").replace("{battles}", formatWait(report.berryBattles)).replace("{minutes}", pensionMinutes(report.berryMinutes * 60000)).replace("{map}", pensionMinutes(report.berryMapMinutes * 60000)))}</div>
      <div class="pca-note">${escapeHtml(t("shinyNote"))}</div>`;
  }

  function renderShinyForecast() {
    const root = document.querySelector("#pca-shiny-forecast");
    if (!root) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const html = save ? shinyForecastHtml(save) : `<div class="pca-note">—</div>`;
    if (root.dataset.sig === html) return;
    root.dataset.sig = html;
    root.innerHTML = html;
  }

  // 孵蛋三列：已生成蛋（倒计时）/ 下一枚自然蛋 / 吃靛莓果加成的蛋；下面接「接下来 16 颗蛋」。
  function pensionColumnsHtml(save, now = Date.now()) {
    if (!save?.pension) return "";
    const forecast = pensionForecast(save, 16);
    if (!forecast.eggs.length) return "";
    const incubator = Array.isArray(save.pension.eggs) ? save.pension.eggs : [];
    const eta0 = Math.max(0, EGG_RULES.eggGoalMs - (Number(save.pension.egg) || 0));
    const readyRows = incubator.map((egg, index) => {
      const left = Number(egg.hatchAt) ? Number(egg.hatchAt) - now : 0;
      const shiny = pensionEggIsShiny(save, egg);
      return `<div>#${index + 1} ${escapeHtml(species(egg.id)?.n || String(egg.id))} · ${left > 0 ? pensionMinutes(left) : t("pensionColReadyNow")}${shiny === true ? " ✨" : ""}</div>`;
    }).join("") || `<div class="pca-note">${escapeHtml(t("pensionNoCurrentEggs"))}</div>`;
    const next = forecast.eggs[0];
    const nextHtml = `<div>#${next.k} ${next.shinyParent ? "✨ " : ""}${escapeHtml(next.parent)} · ${(next.rate * 100).toFixed(2)}%</div><div class="pca-note">${escapeHtml(pensionMinutes(eta0))}</div>`;
    const need = Math.max(0, EGG_RULES.maxShinyCharges - forecast.charges);
    const berryEggs = forecast.eggs.filter((egg) => egg.berry);
    const berryHtml = berryEggs.length
      ? `<div>${escapeHtml(t("pensionColBerryCount").replace("{n}", String(berryEggs.length)))}</div><div class="pca-note">${berryEggs.slice(0, 4).map((egg) => `#${egg.k}`).join(" ")}${berryEggs.length > 4 ? " …" : ""}</div><div class="pca-note">${escapeHtml(t("pensionColBerryRate").replace("{rate}", (berryEggs[0].rate * 100).toFixed(2)))}</div>`
      : `<div class="pca-note">${escapeHtml(t("pensionColBerryNone").replace("{n}", String(need)))}</div>`;
    const grid = forecast.eggs.map((egg) => `<span class="pca-egg-cell${egg.berry ? " on" : ""}" title="${escapeHtml(egg.parent)}">#${egg.k} <i>${(egg.rate * 100).toFixed(2)}%</i></span>`).join("");
    return `<div class="pca-card"><h4>${t("pensionColsTitle")}</h4>
      <div class="pca-egg-cols">
        <div class="pca-egg-col"><b>${t("pensionColReady")}</b>${readyRows}</div>
        <div class="pca-egg-col"><b>${t("pensionColNext")}</b>${nextHtml}</div>
        <div class="pca-egg-col"><b>${t("pensionColBerry")}</b>${berryHtml}</div>
      </div>
      <div class="pca-note">${escapeHtml(t("pensionNextGrid").replace("{n}", String(forecast.eggs.length)))}</div>
      <div class="pca-egg-grid">${grid}</div>
    </div>`;
  }

  // 地下全天计划：今日剩余几次、正在跑的栏位、每次派哪一栏/主题/层数、预计开出多少晶洞。
  function ugDayPlan(save, now = Date.now()) {
    const state = ugState(save);
    if (!state) return null;
    const work = ugAutoWork(save, { dryRun: true });
    if (!work) return null;
    const slots = Array.isArray(state.slots) ? state.slots : [];
    const running = slots.map((slot, index) => {
      const progress = ugSlotProgress(slot, now);
      return { bay: index + 1, theme: ugThemeLabel(ugTheme(slot?.theme)), floor: progress.floor, total: progress.total, leftMs: progress.left, done: progress.done };
    });
    const cap = ugSlotCap(state);
    const best = Number(state.best) || 0;
    const starts = ugStartFloors(best);
    const from = starts[starts.length - 1] || 1;
    const to = [50, 100, 200, 300, 500].includes(Number(settings.ugTo)) ? Number(settings.ugTo) : 300;
    const forecast = ugForecastCompute(from, to);
    const count = Math.min(work.left, 8);
    const trips = [];
    for (let i = 0; i < count; i += 1) {
      const bay = cap > 0 ? ((slots.length + i) % cap) + 1 : 1;
      const theme = UG.themes[(slots.length + i) % UG.themes.length];
      trips.push({ index: i + 1, bay, theme: ugThemeLabel(theme), from, to, seconds: forecast.seconds, minutes: forecast.seconds / 60 });
    }
    return { work, running, trips, forecast, totalGeodes: forecast.geodes.map((value) => value * count), perDay: ugPerDay(state), from, to };
  }

  function ugDayPlanHtml(save, now = Date.now()) {
    const plan = ugDayPlan(save, now);
    if (!plan) return "";
    const state = ugState(save);
    const gold = (value) => `<b style="color:#ffe08a">${escapeHtml(String(value))}</b>`;
    const runningRows = plan.running.length
      ? plan.running.map((row) => `<div class="pca-note">${escapeHtml(`槽位 ${row.bay} · ${row.theme} · ${t("ugFloor")} ${row.floor}/${row.total}${row.done ? ` · ${t("ugDone")}` : ` · ${t("ugLeft")} ${pensionMinutes(row.leftMs)}`}`)}</div>`).join("")
      : `<div class="pca-note">${escapeHtml(t("ugNoRunning"))}</div>`;
    const tripRows = plan.trips.length
      ? plan.trips.map((row) => `<div class="pca-note">${escapeHtml(t("ugPlanTrip").replace("{i}", String(row.index)).replace("{bay}", String(row.bay)).replace("{theme}", row.theme).replace("{from}", String(row.from)).replace("{to}", String(row.to)).replace("{min}", pensionMinutes(row.minutes * 60000)))}</div>`).join("")
      : `<div class="pca-note">${escapeHtml(t("ugPlanNoDispatch"))}</div>`;
    const geodes = UG.geodes.map((geode, tier) => `${language() === "en" ? geode.en : geode.zh} ${plan.totalGeodes[tier].toFixed(2)}`).join(" ｜ ");
    return `<div class="pca-card"><h4>${t("ugPlanTitle")}</h4>
      <div class="pca-kv"><span>${t("ugPlanLeft")}</span><span>${gold(`${plan.work.left} / ${plan.perDay}`)}</span>
        <span>${t("ugPlanRunning")}</span><span>${gold(String(plan.running.length))}</span>
        <span>${t("ugPlanGeodes")}</span><span>${gold(ugGeodeText(state?.geodes))}</span></div>
      ${runningRows}${tripRows}
      <div class="pca-note">${escapeHtml(t("ugPlanGeodeExpect").replace("{n}", String(plan.trips.length)))} ${escapeHtml(geodes)}</div>
      <div class="pca-note">${escapeHtml(t("ugPlanNote"))}</div>
    </div>`;
  }

  // ───────────────────────── 261224.5：模拟测算（最值得练 / 培养方向 / 分段模板 / 迷你条拖动记忆） ─────────────────────────
  // 全部只读：战力、进化、分段结构都从 DATA + 存档快照现算，不写存档、不点游戏控件；
  // 唯一落盘的是助手自己的 settings（分段模板、迷你条位置）。
  const GROWTH_LEVEL_CAP = Number(DATA?.battle?.maxLevel) || 100;
  const MINI_EDGE = 6;
  const MINI_DRAG_THRESHOLD = 6;

  // 战力 = 血量×0.5 + 五项；与 battleStats 同一套（含异色 / 升星倍率、等级缩放）。
  function monBattlePower(stats) {
    if (!stats) return 0;
    return Math.round(stats.hp * 0.5 + stats.atk + stats.def + stats.spa + stats.spd + stats.spe);
  }

  function monPowerAt(mon, speciesId = mon.id, level = mon.level) {
    return monBattlePower(battleStats(mon, speciesId, Math.max(1, Number(level) || 1)));
  }

  // 这只当前能练到的等级上限：buddyLevelCap（link 模式按归属地区 / 普通按 regionLevelCap）再夹到 maxLevel。
  function growthLevelCap(save, mon) {
    const raw = Number(buddyLevelCap(save, mon)) || GROWTH_LEVEL_CAP;
    return Math.max(Number(mon?.level) || 1, Math.min(GROWTH_LEVEL_CAP, raw));
  }

  // 第五队（槽位 4）的成员；游戏把第五队同时写在 teamSets.list[4] 与 team。
  function currentTeamMons(save) {
    const uids = (Number(save?.teamSets?.on) === 4 ? save.team : save?.teamSets?.list?.[4]) || save?.team || [];
    const byUid = new Map((save?.mons || []).map((mon) => [String(mon.uid), mon]));
    return [...new Set(uids.map(String))].map((uid) => byUid.get(uid)).filter(Boolean);
  }

  function trainingWorthReport(save) {
    const team = currentTeamMons(save);
    const teamRows = team.map((mon) => ({
      uid: String(mon.uid), id: mon.id, name: species(mon.id)?.n || String(mon.id),
      level: Number(mon.level) || 1, cap: growthLevelCap(save, mon), power: monPowerAt(mon), shiny: Boolean(mon.shiny),
    }));
    if (!teamRows.length) return { team: [], rows: [], top: null, weakest: null, teamPower: 0 };
    const weakest = [...teamRows].sort((a, b) => a.power - b.power || a.level - b.level || a.uid.localeCompare(b.uid))[0];
    const teamPower = teamRows.reduce((sum, row) => sum + row.power, 0);
    const inTeam = new Set(teamRows.map((row) => row.uid));
    const rows = [];
    for (const mon of availableTeamCandidates(save)) {
      const uid = String(mon.uid);
      const row = teamRows.find((item) => item.uid === uid) || null;
      const cap = growthLevelCap(save, mon);
      if (cap <= Number(mon.level || 0)) continue;
      const power = monPowerAt(mon);
      const projected = monPowerAt(mon, mon.id, cap);
      if (projected <= power) continue;
      const replaces = row ? null : weakest;
      const gain = projected - (replaces ? replaces.power : power);
      if (gain <= 0) continue;
      const after = teamPower - (replaces ? replaces.power : power) + projected;
      rows.push({
        uid, id: mon.id, name: species(mon.id)?.n || String(mon.id), shiny: Boolean(mon.shiny),
        level: Number(mon.level) || 1, cap, levels: cap - Number(mon.level || 0),
        power, projected, gain, replaces, after, teamPower,
        teamGain: after / Math.max(1, teamPower) - 1,
        speed: 1 - teamPower / Math.max(1, after),
      });
    }
    rows.sort((a, b) => b.projected - a.projected || a.levels - b.levels || a.id - b.id || a.uid.localeCompare(b.uid));
    return { team: teamRows, rows, top: rows[0] || null, weakest, teamPower };
  }

  function trainingWorthHtml(save) {
    const report = trainingWorthReport(save);
    if (!report.team.length) return `<div class="pca-note">${escapeHtml(t("worthEmpty"))}</div>`;
    const head = t("worthTeam").replace("{team}", String(report.teamPower))
      .replace("{name}", report.weakest.name).replace("{lv}", String(report.weakest.level)).replace("{power}", String(report.weakest.power));
    const rows = report.rows.slice(0, 5).map((row) => {
      const who = row.replaces
        ? t("worthReplace").replace("{name}", row.replaces.name)
        : t("worthJoin");
      const line = t("worthRow").replace("{name}", `${row.shiny ? "★ " : ""}${row.name}`).replace("{lv}", String(row.level))
        .replace("{cap}", String(row.cap)).replace("{who}", who).replace("{from}", String(row.power)).replace("{to}", String(row.projected))
        .replace("{gain}", String(row.gain));
      const speed = `${t("worthSpeed").replace("{team}", String(Math.round(row.teamGain * 100))).replace("{fast}", String(Math.round(row.speed * 100)))} · ${t("worthLevels").replace("{n}", String(row.levels))}`;
      return `<div class="pca-note">${escapeHtml(line)}<br><small>${escapeHtml(speed)}</small></div>`;
    }).join("") || `<div class="pca-note">${escapeHtml(t("worthEmpty"))}</div>`;
    return `<div class="pca-note">${escapeHtml(head)}</div>${rows}<div class="pca-note">${escapeHtml(t("worthNote"))}</div>`;
  }

  // 培养方向：对一只队伍成员，比较 只升级 / 一步进化 / 进化后练满 的结果。
  // 一步进化 = 进化形态按当前等级（不足进化等级取进化等级）算；进化后练满 = 该形态到等级上限。
  // 条目条件：level（要先练到）、item（背包 items 里要有，缺就报数量）。
  function growthOptionsFor(save, mon) {
    const cap = growthLevelCap(save, mon);
    const now = monPowerAt(mon);
    const levelOnly = monPowerAt(mon, mon.id, cap);
    const options = [];
    for (const evo of (DATA.evolutions?.[String(mon.id)] || [])) {
      const to = Number(evo.to);
      if (!species(to)) continue;
      const evoLevel = Math.max(Number(mon.level) || 1, Number(evo.level) || 1);
      const item = evo.item || "";
      const have = item ? Number(save?.items?.[item] || 0) : 0;
      const needLevel = evo.level && Number(mon.level) < Number(evo.level) ? Number(evo.level) : 0;
      const atEvo = monPowerAt(mon, to, evoLevel);
      const maxed = monPowerAt(mon, to, cap);
      const marginal = maxed - levelOnly;
      const cond = item && have <= 0 ? { kind: "item", item, have }
        : (needLevel ? { kind: "level", level: needLevel } : null);
      options.push({
        to, name: species(to)?.n || String(to), evoLevel, item, have, needLevel, cond,
        ready: !cond, atEvo, maxed, gainEvo: atEvo - now, gainMax: maxed - now,
        marginal, worth: marginal > Math.max(1, Math.round(levelOnly * 0.01)),
      });
    }
    options.sort((a, b) => b.maxed - a.maxed || b.atEvo - a.atEvo || a.to - b.to);
    return { cap, now, levelOnly, levelGain: levelOnly - now, levels: cap - (Number(mon.level) || 1), options };
  }

  function growthDirectionReport(save) {
    const team = currentTeamMons(save);
    const rows = team.map((mon) => {
      const info = growthOptionsFor(save, mon);
      const best = info.options.find((option) => option.worth) || null;
      const same = info.options.filter((option) => !option.worth);
      return {
        id: mon.id, name: species(mon.id)?.n || String(mon.id), shiny: Boolean(mon.shiny),
        level: Number(mon.level) || 1, ...info, best, same,
      };
    });
    rows.sort((a, b) => (b.best?.maxed || b.levelOnly) - (a.best?.maxed || a.levelOnly) || a.id - b.id);
    return { rows, top: rows[0] || null };
  }

  function growthDirectionHtml(save) {
    const report = growthDirectionReport(save);
    if (!report.rows.length) return `<div class="pca-note">${escapeHtml(t("growthEmpty"))}</div>`;
    const rows = report.rows.map((row) => {
      const head = t("growthHead").replace("{name}", `${row.shiny ? "★ " : ""}${row.name}`).replace("{lv}", String(row.level))
        .replace("{cap}", String(row.cap)).replace("{now}", String(row.now));
      const levelLine = t("growthLevel").replace("{power}", String(row.levelOnly)).replace("{gain}", `+${row.levelGain}`);
      const lines = [head, levelLine];
      if (row.best) {
        const option = row.best;
        const cond = option.cond
          ? (option.cond.kind === "item"
            ? t("growthCondItem").replace("{item}", evoItemName(option.item)).replace("{have}", String(option.have))
            : t("growthCondLevel").replace("{lv}", String(option.cond.level)))
          : t("growthCondOk");
        lines.push(t("growthStep").replace("{name}", option.name).replace("{lv}", String(option.evoLevel))
          .replace("{power}", String(option.atEvo)).replace("{gain}", `${option.gainEvo >= 0 ? "+" : ""}${option.gainEvo}`).replace("{cond}", cond));
        lines.push(t("growthMax").replace("{name}", option.name).replace("{cap}", String(row.cap))
          .replace("{power}", String(option.maxed)).replace("{gain}", `+${option.gainMax}`).replace("{more}", `+${option.marginal}`));
      } else if (row.same.length) {
        lines.push(`${row.same[0].name}：${t("growthSame")}`);
      } else {
        lines.push(t("growthNoEvo"));
      }
      return `<div class="pca-note">${escapeHtml(lines[0])}<br><small>${escapeHtml(lines.slice(1).join(" ｜ "))}</small></div>`;
    }).join("");
    return `${rows}<div class="pca-note">${escapeHtml(t("growthNote"))}</div>`;
  }

  function renderTrainingInsights() {
    const worth = document.querySelector("#pca-train-worth");
    const growth = document.querySelector("#pca-growth-dir");
    if (!worth && !growth) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    if (worth) {
      const html = save ? trainingWorthHtml(save) : `<div class="pca-note">—</div>`;
      if (worth.dataset.sig !== html) { worth.dataset.sig = html; worth.innerHTML = html; }
    }
    if (growth) {
      const html = save ? growthDirectionHtml(save) : `<div class="pca-note">—</div>`;
      if (growth.dataset.sig !== html) { growth.dataset.sig = html; growth.innerHTML = html; }
    }
  }

  // 分段模板：按 chapterBattleSequence 里的 heal 节点把本章切成若干段。
  // 段只记「场次 / 类型计数 / 结尾回复点」，模板再带上保存时的第五队 uid。
  function chapterSegments(save, chapterIndex = Number(save?.adv?.chapter)) {
    const item = chapter(Number(chapterIndex));
    const sequence = chapterBattleSequence(save, Number(chapterIndex));
    if (!item || !sequence.length) return null;
    const segments = [];
    let cur = { index: 1, battles: 0, wild: 0, trainers: 0, bosses: 0, heal: "" };
    const push = () => { segments.push(cur); cur = { index: segments.length + 1, battles: 0, wild: 0, trainers: 0, bosses: 0, heal: "" }; };
    for (const encounter of sequence) {
      if (encounter.kind === "heal") {
        cur.heal = encounter.name || "";
        push();
        continue;
      }
      cur.battles += 1;
      if (encounter.kind === "wild") cur.wild += 1;
      else if (encounter.kind === "trainer") cur.trainers += 1;
      else cur.bosses += 1;
    }
    if (cur.battles > 0) push();
    return {
      chapter: item.index, name: item.name, region: item.region, segments,
      total: segments.reduce((sum, segment) => sum + segment.battles, 0),
      tailOpen: !segments.length || !segments[segments.length - 1].heal,
    };
  }

  function segmentSignature(model) {
    return model ? model.segments.map((segment) => `${segment.battles}.${segment.bosses}.${segment.heal}`).join("|") : "";
  }

  function segmentTemplateRecord(save, chapterIndex = Number(save?.adv?.chapter)) {
    return settings.segmentTemplates?.[String(chapterIndex)] || null;
  }

  function segmentTemplateReport(save, chapterIndex = Number(save?.adv?.chapter)) {
    const idx = Number(chapterIndex);
    const current = chapterSegments(save, idx);
    const saved = segmentTemplateRecord(save, idx);
    const teamNow = currentTeamMons(save).map((mon) => String(mon.uid));
    if (!current) return { chapter: idx, current: null, saved, rows: [], ok: false, stale: Boolean(saved), teamMatch: false, teamNow };
    if (!saved) {
      return {
        chapter: idx, current, saved: null, ok: false, stale: false, teamMatch: false, teamNow,
        rows: current.segments.map((segment) => ({ ...segment, savedBattles: null, savedHeal: "", match: null })),
      };
    }
    const oldSegments = Array.isArray(saved.segments) ? saved.segments : [];
    const rows = current.segments.map((segment, i) => {
      const old = oldSegments[i];
      return {
        ...segment, savedBattles: old ? old.battles : null, savedHeal: old?.heal || "",
        match: Boolean(old && old.battles === segment.battles && old.bosses === segment.bosses && (old.heal || "") === (segment.heal || "")),
      };
    });
    const ok = saved.sig === segmentSignature(current) && rows.every((row) => row.match);
    const teamMatch = sameUidSet(saved.team || [], teamNow);
    return { chapter: idx, current, saved, rows, ok, stale: !ok, teamMatch, teamNow };
  }

  function segmentTemplateHtml(save) {
    const report = segmentTemplateReport(save);
    if (!report.current) return `<div class="pca-note">${escapeHtml(t("segmentNone"))}</div>`;
    const model = report.current;
    const head = t("segmentHead").replace("{ch}", String(model.chapter)).replace("{name}", model.name)
      .replace("{n}", String(model.segments.length)).replace("{battles}", String(model.total));
    const rows = report.rows.map((row) => {
      const heal = row.index >= model.segments.length && !row.heal ? t("segmentLast") : (row.heal ? t("segmentHeal").replace("{name}", row.heal) : "");
      const line = t("segmentRow").replace("{i}", String(row.index)).replace("{battles}", String(row.battles))
        .replace("{wild}", String(row.wild)).replace("{trainers}", String(row.trainers)).replace("{bosses}", String(row.bosses)).replace("{heal}", heal);
      const state = row.savedBattles == null
        ? t("segmentUnsaved")
        : (row.match ? t("segmentSaved").replace("{battles}", String(row.savedBattles)) : t("segmentSavedDiff").replace("{battles}", String(row.savedBattles)));
      return `<div class="pca-note">${escapeHtml(line)} · ${escapeHtml(state)}</div>`;
    }).join("");
    const status = report.saved
      ? `${report.ok ? t("segmentOk") : t("segmentStale")} · ${report.teamMatch ? t("segmentTeamOk") : t("segmentTeamDiff")}`
      : t("segmentNoSaved");
    return `<div class="pca-note">${escapeHtml(head)}</div>${rows}<div class="pca-note">${escapeHtml(status)}</div><div class="pca-note">${escapeHtml(t("segmentNote"))}</div>`;
  }

  function renderSegmentTemplate() {
    const root = document.querySelector("#pca-segment-out");
    if (!root) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const html = save ? segmentTemplateHtml(save) : `<div class="pca-note">—</div>`;
    if (root.dataset.sig === html) return;
    root.dataset.sig = html;
    root.innerHTML = html;
  }

  function saveSegmentTemplate(chapterIndex) {
    let save = null;
    try { save = readSave(); } catch { return null; }
    const idx = chapterIndex == null ? Number(save?.adv?.chapter) : Number(chapterIndex);
    const model = chapterSegments(save, idx);
    if (!model || !model.segments.length) return null;
    const record = {
      chapter: model.chapter, name: model.name, sig: segmentSignature(model), total: model.total,
      segments: model.segments.map((segment) => ({ battles: segment.battles, wild: segment.wild, trainers: segment.trainers, bosses: segment.bosses, heal: segment.heal })),
      team: currentTeamMons(save).map((mon) => String(mon.uid)),
      savedAt: Date.now(),
    };
    settings.segmentTemplates = { ...(settings.segmentTemplates || {}), [String(model.chapter)]: record };
    saveSettings();
    const report = segmentTemplateReport(save, model.chapter);
    log(`分段模板已保存并核对：第 ${model.chapter} 章 · ${model.segments.length} 段 · ${report.ok ? "一致" : "有变化"}`);
    return report;
  }

  function clearSegmentTemplate(chapterIndex) {
    let idx = Number(chapterIndex);
    if (!Number.isFinite(idx)) {
      try { idx = Number(readSave()?.adv?.chapter); } catch { idx = NaN; }
    }
    if (!Number.isFinite(idx) || !settings.segmentTemplates?.[String(idx)]) return false;
    const next = { ...settings.segmentTemplates };
    delete next[String(idx)];
    settings.segmentTemplates = next;
    saveSettings();
    log(`已清除第 ${idx} 章的分段模板`);
    return true;
  }

  // ── 迷你条拖动记忆：拖动超过 6px 才算拖（不会误展开），松手贴左 / 右边缘留 6px，位置存 settings.miniPos ──
  function miniPositionOf() {
    const pos = settings.miniPos || {};
    const side = pos.side === "left" || pos.side === "right" ? pos.side : "";
    return { side, x: Number(pos.x) || 0, y: Number.isFinite(Number(pos.y)) ? Number(pos.y) : 0 };
  }

  function applyMiniPosition(panel) {
    const node = panel || document.getElementById(PANEL_ID);
    if (!node) return;
    const pos = miniPositionOf();
    if (!pos.side) {
      node.classList.remove("pca-mini-free");
      node.style.removeProperty("--pca-mini-x");
      node.style.removeProperty("--pca-mini-y");
      return;
    }
    const bar = node.querySelector(".pca-native-bar");
    const width = bar ? bar.getBoundingClientRect().width || 420 : 420;
    const height = bar ? bar.getBoundingClientRect().height || 44 : 44;
    const viewWidth = Number(window.innerWidth) || 1280;
    const viewHeight = Number(window.innerHeight) || 800;
    const maxX = Math.max(MINI_EDGE, viewWidth - width - MINI_EDGE);
    const maxY = Math.max(MINI_EDGE, viewHeight - height - MINI_EDGE);
    const x = pos.side === "left" ? MINI_EDGE : maxX;
    const y = Math.max(MINI_EDGE, Math.min(maxY, pos.y));
    node.classList.add("pca-mini-free");
    node.style.setProperty("--pca-mini-x", `${Math.round(x)}px`);
    node.style.setProperty("--pca-mini-y", `${Math.round(y)}px`);
  }

  function resetMiniPosition() {
    settings.miniPos = { side: "", x: 0, y: 0 };
    saveSettings();
    applyMiniPosition(document.getElementById(PANEL_ID));
    log("迷你条位置已重置（回到顶栏原位）");
  }

  // 迷你条拖拽：只挂 pointer 事件，不碰 click（展开仍由面板上的 collapse 分支处理）。
  function bindMiniDrag(panel) {
    if (!panel || panel.dataset.miniDragBound === "1") return;
    const bar = panel.querySelector(".pca-native-bar");
    if (!bar) return;
    panel.dataset.miniDragBound = "1";
    let drag = null;
    bar.addEventListener("pointerdown", (event) => {
      if (event.button != null && event.button !== 0) return;
      const rect = bar.getBoundingClientRect();
      drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, width: rect.width, height: rect.height, moved: false, x: rect.left, y: rect.top };
      try { bar.setPointerCapture(event.pointerId); } catch { /* 拿不到捕获也不影响 */ }
    });
    bar.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < MINI_DRAG_THRESHOLD) return;
      drag.moved = true;
      bar.classList.add("pca-mini-dragging");
      panel.classList.add("pca-mini-free");
      const viewWidth = Number(window.innerWidth) || 1280;
      const viewHeight = Number(window.innerHeight) || 800;
      drag.x = Math.max(MINI_EDGE, Math.min(viewWidth - drag.width - MINI_EDGE, drag.left + dx));
      drag.y = Math.max(MINI_EDGE, Math.min(viewHeight - drag.height - MINI_EDGE, drag.top + dy));
      panel.style.setProperty("--pca-mini-x", `${Math.round(drag.x)}px`);
      panel.style.setProperty("--pca-mini-y", `${Math.round(drag.y)}px`);
    });
    const finish = (event) => {
      if (!drag || (event.pointerId != null && event.pointerId !== drag.id)) return;
      const current = drag;
      drag = null;
      bar.classList.remove("pca-mini-dragging");
      if (!current.moved) return;
      const viewWidth = Number(window.innerWidth) || 1280;
      const side = (Number(event.clientX) || current.x) < viewWidth / 2 ? "left" : "right";
      settings.miniPos = { side, x: side === "left" ? MINI_EDGE : Math.max(MINI_EDGE, viewWidth - current.width - MINI_EDGE), y: Math.round(current.y) };
      saveSettings();
      applyMiniPosition(panel);
      runtime.miniSuppressClickUntil = Date.now() + 400;
      log(side === "left" ? "迷你条已贴左边缘 6px，记住这个位置" : "迷你条已贴右边缘 6px，记住这个位置");
    };
    bar.addEventListener("pointerup", finish);
    bar.addEventListener("pointercancel", finish);
  }

  function weeklyRows(save, now = Date.now()) {
    const kalosOpen = regionChampionDone(save, "kalos");
    const sinnohOpen = regionChampionDone(save, "sinnoh");
    const day = ugParisDay(now);
    const week = towerWeekKey(now);
    const snap = towerSnapshot(save, now);
    let towerStatus = t("weeklyTowerReady");
    let towerLocked = false;
    if (settings.towerLockedWeek === snap.week) {
      towerStatus = t("weeklyTowerLocked");
      towerLocked = true;
    } else if (settings.towerSkipWeek === snap.week) {
      towerStatus = t("weeklyTowerSkipped");
    } else if (snap.running) {
      towerStatus = t("weeklyTowerRunning").replace("{n}", snap.floor);
    } else if (snap.run) {
      towerStatus = t("weeklyTowerReady");
    } else if (snap.best) {
      towerStatus = t("weeklyTowerBest").replace("{n}", snap.bestFloor);
    }
    // 世界首领按天记账（巴黎日）：没通关神奥 → 锁着；今天已处理 / 进不去 → 写明；
    // 其余照塔的样子写「今日可打」，开关在行内勾选框上（跟每日清单同一个范式）。
    let bossStatus = t("weeklyBossReady");
    let bossLocked = false;
    if (!sinnohOpen) {
      bossStatus = t("weeklyBossLocked");
      bossLocked = true;
    } else if (settings.worldBossDoneDay === day) {
      bossStatus = t("worldBossDone");
    } else if (settings.worldBossLockedDay === day) {
      bossStatus = t("worldBossLockedToday");
    } else if (settings.worldBossSkipDay === day) {
      bossStatus = t("worldBossSkipped");
    }
    return [
      { key: "tower", label: t("weeklyTower"), cycle: t("weeklyTowerCycle"), status: towerStatus, note: t("weeklyTowerNote"), locked: towerLocked, setting: "autoTower", on: Boolean(settings.autoTower) },
      {
        key: "worldboss",
        label: t("weeklyBoss"),
        cycle: t("weeklyBossCycle"),
        status: bossStatus,
        note: t("weeklyBossNote"),
        locked: bossLocked,
        setting: "autoWorldBoss",
        on: Boolean(settings.autoWorldBoss),
      },
      {
        key: "legendraid",
        label: t("weeklyLegend"),
        cycle: t("weeklyLegendCycle"),
        status: !kalosOpen ? t("weeklyLegendLocked")
          : !settings.autoMegaRaid ? t("weeklyLegendOpen")
          : settings.megaRaidLockedWeek === week ? t("megaRaidNoEntry")
          : settings.megaRaidDoneWeek === week ? t("megaRaidDone")
          : t("weeklyLegendReady"),
        note: kalosOpen ? t("weeklyLegendOpen") : t("weeklyLegendLocked"),
        locked: !kalosOpen,
        setting: "autoMegaRaid",
        on: Boolean(settings.autoMegaRaid),
      },
    ];
  }

  // 像每日清单一样：每行右侧带勾选框（`data-setting`），勾/取消就地生效，不跳到别的页签。
  function renderWeekly() {
    const host = document.getElementById("pca-weekly");
    if (!host) return;
    const startedAt = performance.now();
    let save = null;
    try { save = readSave(); } catch { /* 读不到就当没通关，标成锁着 */ }
    const html = weeklyRows(save).map((row) => `<div class="pca-weekly-item ${row.locked ? "locked" : ""} ${row.on ? "" : "off"}" data-weekly="${row.key}"><b>${escapeHtml(row.label)}</b><small>${escapeHtml(row.cycle)}</small><span class="pca-weekly-state">${escapeHtml(row.status)}</span><input type="checkbox" data-setting="${row.setting}" title="${escapeHtml(row.label)}" aria-label="${escapeHtml(row.label)}" ${row.on ? "checked" : ""}></div>`).join("");
    if (host.dataset.sig !== html) {
      host.dataset.sig = html;
      host.innerHTML = html;
    }
    perf.weeklyMs += performance.now() - startedAt;
    perf.weeklyRuns += 1;
  }

  // ── 获取途径 / 本章能抓什么（只读情报）────────────────────────────────
  // 数据全部来自 DATA.habitats / DATA.encounters / DATA.chapters 与既有 plansForSpecies：
  // 不改存档、不点游戏控件。
  //
  // 权重是相对值，不是百分比：同一时刻这条路线所有可遇种的权重加起来才是分母
  // （habitatWeights 把 base / 时段 / 天气 / 季节桶按覆盖合并，见上）。
  // 所以「几场一遇」= 1 ÷ (该种权重 ÷ 当次全部权重之和)；一轮有 wild 个野生点，
  // 按独立重复折算成「几轮一遇」。
  const SOURCE_WEATHER_LABELS = {
    rain: ["雨天", "rain"], storm: ["雷雨", "storm"], sun: ["晴天", "sun"], sand: ["沙暴", "sandstorm"],
    snow: ["下雪", "snow"], ash: ["火山灰", "ash"], fog: ["雾", "fog"], blizzard: ["暴风雪", "blizzard"],
    breeze: ["微风", "breeze"], gale: ["强风", "gale"],
  };
  const SOURCE_PHASE_LABELS = { day: ["白天", "day"], morning: ["早晨", "morning"], night: ["夜间", "night"] };

  function sourcePairLabel(pair, fallback = "") {
    return pair ? pair[language() === "en" ? 1 : 0] : fallback;
  }

  function sourceWeatherLabel(key) {
    return key ? sourcePairLabel(SOURCE_WEATHER_LABELS[key], String(key)) : "";
  }

  function sourcePhaseLabel(phase) {
    return sourcePairLabel(SOURCE_PHASE_LABELS[phase], phase ? String(phase) : "");
  }

  function weightTotal(weights) {
    let total = 0;
    for (const value of Object.values(weights || {})) total += Math.max(0, Number(value) || 0);
    return total;
  }

  // 单场野生遇敌碰到目标的大约概率（0~1）；权重非正或分母为 0 时算 0。
  function encounterChance(weight, total) {
    const w = Number(weight) || 0;
    const t = Number(total) || 0;
    if (w <= 0 || t <= 0) return 0;
    return Math.min(1, w / t);
  }

  // 平均还要几场遇敌 / 几轮（一轮 = 这条路线 wild 个野生点，每点独立抽一次）。
  function encounterWait(chance, wild = 1) {
    const p = Number(chance) || 0;
    if (!(p > 0)) return { battles: 0, rounds: 0 };
    const points = Math.max(1, Math.floor(Number(wild) || 1));
    const perRound = p >= 1 ? 1 : 1 - (1 - p) ** points;
    return { battles: 1 / p, rounds: perRound > 0 ? 1 / perRound : 0 };
  }

  // < 10 留一位小数，>= 10 取整（50 场一遇写成 50 就够了）。
  function formatWait(value) {
    const n = Number(value) || 0;
    if (!(n > 0)) return "—";
    return n < 10 ? (Math.round(n * 10) / 10).toFixed(1) : String(Math.round(n));
  }

  function formatChancePercent(chance) {
    const pct = (Number(chance) || 0) * 100;
    if (!(pct > 0)) return "0";
    if (pct >= 10) return String(Math.round(pct));
    return String(Math.round(pct * 10) / 10);
  }

  // 编号 / #编号 / 中文名（含子串）匹配；精确编号与全名排前面。
  function matchSpeciesQuery(query, limit = 8) {
    const raw = String(query ?? "").trim();
    if (!raw) return [];
    const digits = raw.replace(/^#/, "");
    const hits = [];
    for (const key of Object.keys(DATA.species || {})) {
      const id = Number(key);
      const info = DATA.species[key] || {};
      const name = String(info.n || "");
      let rank = -1;
      if (/^\d+$/.test(digits) && Number(digits) === id) rank = 0;
      else if (name && name === raw) rank = 1;
      else if (name && name.includes(raw)) rank = 2;
      if (rank >= 0) hits.push({ id, name: name || `#${id}`, rank });
    }
    return hits.sort((a, b) => a.rank - b.rank || a.id - b.id).slice(0, limit);
  }

  // 一条路线 × 一只宝可梦在当前时刻的遇敌参数（供情报卡与单测直接用）。
  function routeWaitForSpecies(save, item, route, speciesId, timestamp) {
    const phase = daytimePhaseAt(timestamp, Boolean(item.day && !(save.adv.unlocked > item.index)));
    const weather = currentWeatherForRoute(save, item, route, timestamp, phase);
    const weights = routeWeights(route, phase, weather);
    const total = weightTotal(weights);
    const weight = Number(weights[speciesId]) || 0;
    const chance = encounterChance(weight, total);
    const wildPoints = Math.max(1, Number(route.wild) || 1);
    const wait = encounterWait(chance, wildPoints);
    const dry = Number(routeWeights(route, phase, null)[speciesId]) || 0;
    return {
      phase, weather, weight, total, chance, wildPoints,
      battles: wait.battles, rounds: wait.rounds,
      weatherLimited: Boolean(weather) && weight > 0 && dry <= 0,
    };
  }

  // 某只宝可梦「能去哪儿抓」：已解锁章节的全部地区（不受收集范围筛选影响），
  // 分野外（带概率与等几场）、固定地点（staticEncounters）、特殊地点、游走神兽。
  function speciesSourceReport(save, speciesId, timestamp = Number(save?.lastTick) || Date.now()) {
    const id = Number(speciesId);
    const info = species(id);
    if (!info || !save?.adv) return null;
    const chapters = DATA.chapters.filter((item) => item.index <= Number(save.adv.unlocked || 0));
    const plans = plansForSpecies(save, id, timestamp, { chapters });
    const wild = [];
    const fixed = [];
    for (const plan of plans) {
      if (plan.static) {
        fixed.push(plan);
        continue;
      }
      const item = chapter(plan.chapter);
      const route = (item?.routes || []).find((row) => row.name === plan.zone && row.sourceName === plan.sourceZone)
        || (item?.routes || []).find((row) => row.name === plan.zone);
      const wait = route ? routeWaitForSpecies(save, item, route, id, timestamp) : null;
      wild.push({
        ...plan,
        chance: wait?.chance || 0,
        wildPoints: wait?.wildPoints || Math.max(1, Number(route?.wild) || 1),
        battles: wait?.battles || 0,
        rounds: wait?.rounds || 0,
        weatherLimited: Boolean(wait?.weatherLimited),
      });
    }
    const specials = (DATA.specialZones || [])
      .filter((zone) => Number(zone.id) === id || (zone.forms || []).map(Number).includes(id))
      .map((zone) => {
        const status = specialConditionStatus(save, zone.condition, zone);
        return { zone: zone.zone, region: zone.region, met: Boolean(status?.met), reason: String(status?.reason || "") };
      });
    const roaming = ROAMING_LEGENDARIES.map(Number).includes(id);
    const hiddenElsewhere = !wild.length && !fixed.length && !specials.length && !roaming
      && chapters.some((item) => (item.routes || []).some((route) => routeCanContainSpecies(route, id)));
    return { id, name: info.n || `#${id}`, caught: isCaught(save, id), wild, fixed, specials, roaming, hiddenElsewhere };
  }

  // 当前章节每条野生路线此刻能抓什么（按权重归一化成遇敌概率，降序）。
  function chapterCatchReport(save, chapterIndex = save?.adv?.chapter, timestamp = Number(save?.lastTick) || Date.now()) {
    const item = chapter(chapterIndex);
    if (!item || !save?.adv) return null;
    const rows = [];
    for (const route of item.routes || []) {
      const phase = daytimePhaseAt(timestamp, Boolean(item.day && !(save.adv.unlocked > item.index)));
      const weather = currentWeatherForRoute(save, item, route, timestamp, phase);
      const weights = routeWeights(route, phase, weather);
      const total = weightTotal(weights);
      const list = Object.entries(weights)
        .map(([id, weight]) => {
          const mon = Number(id);
          return {
            id: mon,
            name: species(mon)?.n || `#${mon}`,
            weight: Number(weight) || 0,
            chance: encounterChance(weight, total),
            caught: isCaught(save, mon),
          };
        })
        .filter((row) => row.weight > 0)
        .sort((a, b) => b.weight - a.weight || a.id - b.id);
      if (list.length) rows.push({ zone: route.name, wildPoints: Math.max(1, Number(route.wild) || 0), phase, weather, list });
    }
    return { chapter: item.index, name: item.name, region: item.region, levelCap: item.levelCap, rows };
  }

  function sourceConditionText(entry) {
    const parts = [];
    if (entry.phase === "night") parts.push(sourcePhaseLabel("night"));
    else if (entry.phase === "morning") parts.push(sourcePhaseLabel("morning"));
    if (entry.weather) {
      const label = sourceWeatherLabel(entry.weather);
      parts.push(entry.weatherLimited ? `${label} ${t("sourceWeatherOnly")}` : label);
    }
    return parts.join(" · ");
  }

  function sourceWhereText(region, chapterName, zone) {
    return [region ? t(region) : "", chapterName, zone].filter(Boolean).join(" · ");
  }

  function speciesSourceHtml(report) {
    const rows = [];
    const hunted = Array.isArray(settings.huntQueue) && settings.huntQueue.includes(Number(report.id));
    rows.push(`<div class="pca-src-head"><b>#${escapeHtml(String(speciesDisplayNumber(report.id)))} ${escapeHtml(report.name)}</b><span class="pca-src-state ${report.caught ? "caught" : ""}">${t(report.caught ? "sourceCaught" : "sourceMissing")}</span><button class="pca-btn pca-mini" type="button" data-act="${hunted ? "hunt-remove" : "hunt-add"}" data-hunt-id="${report.id}">${escapeHtml(t(hunted ? "huntRemove" : "huntAdd"))}</button></div>`);
    if (report.wild.length) {
      rows.push(`<div class="pca-src-sub">${escapeHtml(t("sourceWild"))}</div>`);
      for (const entry of report.wild.slice(0, 6)) {
        const region = entry.region || chapter(entry.chapter)?.region || "";
        const meta = [
          entry.chance > 0
            ? t("sourceRate").replace("{n}", formatWait(entry.battles)).replace("{w}", String(entry.wildPoints)).replace("{r}", formatWait(entry.rounds))
            : "",
          sourceConditionText(entry),
        ].filter(Boolean).join(" · ");
        rows.push(`<div class="pca-src-row"><span class="pca-src-where">${escapeHtml(sourceWhereText(region, entry.chapterName, entry.zone))}</span><span class="pca-src-meta">${escapeHtml(meta)}</span></div>`);
      }
      if (report.wild.length > 6) rows.push(`<div class="pca-note">${escapeHtml(t("sourceMore").replace("{n}", String(report.wild.length - 6)))}</div>`);
    }
    if (report.fixed.length) {
      rows.push(`<div class="pca-src-sub">${escapeHtml(t("sourceFixed"))}</div>`);
      for (const entry of report.fixed.slice(0, 6)) {
        const region = entry.region || chapter(entry.chapter)?.region || "";
        const meta = [t("sourceFixed"), entry.level ? `Lv.${entry.level}` : ""].filter(Boolean).join(" · ");
        rows.push(`<div class="pca-src-row"><span class="pca-src-where">${escapeHtml(sourceWhereText(region, entry.chapterName, entry.zone))}</span><span class="pca-src-meta">${escapeHtml(meta)}</span></div>`);
      }
      if (report.fixed.length > 6) rows.push(`<div class="pca-note">${escapeHtml(t("sourceMore").replace("{n}", String(report.fixed.length - 6)))}</div>`);
    }
    if (report.specials.length) {
      rows.push(`<div class="pca-src-sub">${escapeHtml(t("sourceSpecial"))}</div>`);
      for (const zone of report.specials) {
        const state = zone.met ? t("sourceMet") : t("sourceUnmet").replace("{why}", zone.reason || t("specialConditionLocked"));
        rows.push(`<div class="pca-src-row"><span class="pca-src-where">${escapeHtml([zone.region ? t(zone.region) : "", zone.zone].filter(Boolean).join(" · "))}</span><span class="pca-src-meta">${escapeHtml(state)}</span></div>`);
      }
    }
    if (report.roaming) rows.push(`<div class="pca-src-row"><span class="pca-src-meta">${escapeHtml(t("sourceRoaming"))}</span></div>`);
    if (report.hiddenElsewhere) rows.push(`<div class="pca-note">${escapeHtml(t("sourceElsewhere"))}</div>`);
    if (!report.wild.length && !report.fixed.length && !report.specials.length && !report.roaming && !report.hiddenElsewhere) {
      rows.push(`<div class="pca-note">${escapeHtml(t("sourceNone"))}</div>`);
    }
    return rows.join("");
  }

  // ── 家族图鉴 · 特殊形态说明 ─────────────────────────────────────────────
  // 游戏把「同全国编号的特殊形态」（超级进化、独占形态、地区/天气/季节/花纹变体）
  // 在图鉴里按独立条目记录：抓普通形态不会自动点亮它们，编号仍沿用基础物种的 No.。
  // DATA.species[*].d 形如 "6-A"（喷火龙 (Méga X)）；基础物种没有 d（201 未知图腾 A 除外）。
  function speciesBaseDexNumber(id) {
    const info = species(id);
    const raw = String(info?.d || "").trim();
    if (raw) {
      const num = Number(raw.split("-")[0]);
      if (Number.isFinite(num) && num > 0) return num;
    }
    const direct = Number(id);
    if (direct >= 10000) return Number(info?.u) || direct;
    return direct;
  }

  // 形态条目的「基础物种 id」：编号本身就是物种 id（201 的字母形态归 201）。
  function baseSpeciesIdOf(id) {
    const num = speciesBaseDexNumber(id);
    return species(num) ? num : (Number(species(id)?.u) || Number(id));
  }

  function specialFormIdsOf(baseId) {
    const num = Number(baseId);
    const result = [];
    for (const key of Object.keys(DATA.species || {})) {
      const id = Number(key);
      if (id !== num && speciesBaseDexNumber(id) === num) result.push(id);
    }
    return result.sort((a, b) => a - b);
  }

  function familyDexSummary(save) {
    const baseIds = [];
    const formIds = [];
    for (const key of Object.keys(DATA.species || {})) {
      const id = Number(key);
      if (speciesBaseDexNumber(id) === id) baseIds.push(id);
      else formIds.push(id);
    }
    baseIds.sort((a, b) => a - b);
    formIds.sort((a, b) => a - b);
    return {
      base: { total: baseIds.length, caught: baseIds.filter((id) => isCaught(save, id)).length, missing: baseIds.filter((id) => !isCaught(save, id)) },
      forms: { total: formIds.length, caught: formIds.filter((id) => isCaught(save, id)).length },
    };
  }

  function familyMatchQuery(query, limit = 10) {
    const raw = String(query ?? "").trim();
    if (!raw) return [];
    const digits = raw.replace(/^#/, "");
    const isNumber = /^\d+$/.test(digits);
    const wantedNumber = isNumber ? Number(digits) : null;
    const typeHit = Object.entries(UG_TYPE_ZH || {})
      .find(([key, label]) => key === raw.toLowerCase() || label === raw)?.[0] || null;
    const hits = [];
    for (const key of Object.keys(DATA.species || {})) {
      const id = Number(key);
      const info = DATA.species[key] || {};
      const name = String(info.n || "");
      let rank = -1;
      if (isNumber && wantedNumber === id) rank = 0;
      else if (isNumber && id === wantedNumber && speciesBaseDexNumber(id) === wantedNumber) rank = 1;
      else if (name && name === raw) rank = 2;
      else if (name && name.startsWith(raw)) rank = 3;
      else if (name && name.includes(raw)) rank = 4;
      else if (typeHit && speciesBaseDexNumber(id) === id && (info.t || []).includes(typeHit)) rank = 5;
      if (rank >= 0) hits.push({ id, name: name || `#${id}`, rank });
    }
    return hits.sort((a, b) => a.rank - b.rank || a.id - b.id).slice(0, limit);
  }

  function evolutionStepText(step) {
    const parts = [];
    if (step.level != null) parts.push(`Lv.${step.level}`);
    if (step.item) parts.push(evoItemName(step.item));
    return parts.join(" + ");
  }

  // 每只特殊形态的「怎么来的、怎么记录」；已知家族补一句游戏内规则。
  function familyFormNote(formId) {
    const id = Number(formId);
    const info = species(id);
    if (!info) return "";
    const zh = language() !== "en";
    const baseNum = speciesBaseDexNumber(id);
    const baseName = species(baseNum)?.n || `#${baseNum}`;
    const parts = [];
    if (info.mega) {
      const gem = (DATA.mega?.gems || []).find((item) => Number(item.mega) === id);
      if (gem) parts.push(zh ? `超级进化：用「${gem.name}」从${baseName}超级进化而来` : `Mega Evolution: ${baseName} with ${gem.name}`);
      else parts.push(zh ? `超级进化：${baseName}的超级进化形态` : `Mega Evolution of ${baseName}`);
      parts.push(zh ? "独立图鉴记录；一队最多一只超级进化" : "Separate dex entry; at most one Mega per team");
    } else if (info.u != null) {
      parts.push(zh ? `独占形态：${baseName}的特殊形态，和同组基础形态占同一个队伍位` : `Single form of ${baseName}; shares one team slot with its base group`);
      parts.push(zh ? "图鉴单独记录（抓到普通形态不会点亮它）" : "Tracked separately in the dex (catching the base form does not unlock it)");
    } else {
      parts.push(zh ? `${baseName}的特殊形态，图鉴单独记录（抓到普通形态不会点亮它）` : `Special form of ${baseName}; tracked separately in the dex (catching the base form does not unlock it)`);
    }
    const hints = {
      201: { zh: "未知图腾的 28 种字母形态各自独立记录。", en: "Each of Unown's 28 letter forms is its own dex entry." },
      351: { zh: "飘浮泡泡的样子随当前天气改变（太阳 / 雨水 / 雪云）。", en: "Castform's form follows the current weather." },
      386: { zh: "代欧奇希斯在诞生之岛轮换形态，四种形态各自记录。", en: "Deoxys cycles forms on Birth Island; all four are recorded separately." },
      412: { zh: "结草儿 / 结草贵妇的蓑衣形态由捕捉地点决定。", en: "Burmy / Wormadam cloak forms depend on where they were caught." },
      421: { zh: "樱花儿的晴天 / 阴天形态由当前天气决定。", en: "Cherrim's form follows the current weather." },
      422: { zh: "无壳海兔 / 海兔兽的东海 / 西海形态由地点决定。", en: "Shellos / Gastrodon sea forms depend on the area." },
      479: { zh: "洛托姆的电器形态来自神奥的固定事件，各形态单独记录。", en: "Rotom's appliance forms come from fixed Sinnoh events and are recorded separately." },
      493: { zh: "阿尔宙斯携带对应石板切换属性形态，每种属性单独记录。", en: "Arceus changes type form with its plates; each type is recorded separately." },
      550: { zh: "野蛮鲈鱼的红条纹 / 蓝条纹各自记录。", en: "Basculin's red and blue stripes are recorded separately." },
      555: { zh: "达摩狒狒的达摩模式在战斗中变换，单独记录。", en: "Darmanitan's Zen mode is a separate dex entry." },
      585: { zh: "四季鹿 / 萌芽鹿的四季样子随当前季节改变。", en: "Deerling / Sawsbuck seasonal forms follow the current season." },
      649: { zh: "盖诺赛克特的四种卡带形态来自实验室的独立形态入口。", en: "Genesect's four drive forms come from the lab's form entrance." },
      666: { zh: "彩粉蝶的花纹由设备时区 / 野外来源决定，各花纹单独记录。", en: "Vivillon's pattern is set by the device timezone / wild sources; each pattern is recorded separately." },
      669: { zh: "花蓓蓓 / 花叶蒂 / 花洁夫人的花色各自记录。", en: "Flabébé / Floette / Florges flower colors are recorded separately." },
    };
    const hint = hints[baseNum];
    if (hint) parts.push(zh ? hint.zh : hint.en);
    return parts.join(zh ? "；" : "; ") + (zh ? "。" : ".");
  }

  function familyDexReport(save, anchorId) {
    const anchor = Number(anchorId);
    if (!species(anchor)) return null;
    const baseId = baseSpeciesIdOf(anchor);
    const baseInfo = species(baseId);
    if (!baseInfo) return null;
    const members = evolutionFamily(baseId);
    const roots = [...members]
      .filter((id) => ![...members].some((other) => (DATA.evolutions?.[other] || []).some((step) => Number(step.to) === id)))
      .sort((a, b) => a - b);
    const order = [];
    const seen = new Set();
    const queue = roots.length ? roots : [baseId];
    while (queue.length) {
      const id = queue.shift();
      if (seen.has(id)) continue;
      seen.add(id);
      order.push(id);
      for (const step of DATA.evolutions?.[id] || []) {
        const to = Number(step.to);
        if (members.has(to) && !seen.has(to)) queue.push(to);
      }
    }
    for (const id of [...members].sort((a, b) => a - b)) if (!seen.has(id)) order.push(id);
    const ownedById = new Map();
    for (const mon of save?.mons || []) {
      const id = Number(mon?.id);
      ownedById.set(id, (ownedById.get(id) || 0) + 1);
    }
    const allForms = [];
    const nodes = order.map((id) => {
      const info = species(id);
      const forms = specialFormIdsOf(id).map((formId) => {
        const formInfo = species(formId);
        const form = {
          id: formId,
          name: formInfo?.n || `#${formId}`,
          number: String(speciesDisplayNumber(formId)),
          kind: formInfo?.mega ? "mega" : (formInfo?.u != null ? "single" : "form"),
          caught: isCaught(save, formId),
          shiny: Number(save?.dex?.[formId]?.shiny || 0) > 0,
          owned: Number(ownedById.get(formId) || 0),
          note: familyFormNote(formId),
        };
        allForms.push(form);
        return form;
      });
      return {
        id,
        number: String(id).padStart(3, "0"),
        name: info?.n || `#${id}`,
        types: Array.isArray(info?.t) ? info.t : [],
        caught: isCaught(save, id),
        shiny: Number(save?.dex?.[id]?.shiny || 0) > 0,
        owned: Number(ownedById.get(id) || 0),
        evolutions: (DATA.evolutions?.[id] || [])
          .filter((step) => members.has(Number(step.to)))
          .map((step) => ({
            to: Number(step.to),
            name: species(step.to)?.n || `#${step.to}`,
            number: String(step.to).padStart(3, "0"),
            condition: evolutionStepText(step),
          })),
        forms,
      };
    });
    return {
      anchor,
      baseId,
      baseName: baseInfo.n || `#${baseId}`,
      anchorForm: anchor !== baseId ? allForms.find((form) => form.id === anchor) || null : null,
      nodes,
      base: { total: nodes.length, caught: nodes.filter((node) => node.caught).length },
      forms: { total: allForms.length, caught: allForms.filter((form) => form.caught).length },
      shinyCaught: nodes.filter((node) => node.shiny).length + allForms.filter((form) => form.shiny).length,
    };
  }

  function familyKindLabel(kind) {
    return t(kind === "mega" ? "familyKindMega" : kind === "single" ? "familyKindSingle" : "familyKindForm");
  }

  function familyOverviewHtml(summary, limit = 12) {
    const missing = (summary.base.missing || []).slice(0, limit);
    const list = missing.map((id) => `<button class="pca-chip" type="button" data-family-pick="${id}">#${escapeHtml(String(id).padStart(3, "0"))} ${escapeHtml(species(id)?.n || String(id))}</button>`).join("");
    return `<div class="pca-note">${escapeHtml(t("familyOverviewBase").replace("{c}", String(summary.base.caught)).replace("{t}", String(summary.base.total)))} · ${escapeHtml(t("familyOverviewForms").replace("{c}", String(summary.forms.caught)).replace("{t}", String(summary.forms.total)))}</div>`
      + (missing.length
        ? `<div class="pca-note">${escapeHtml(t("familyMissing").replace("{n}", String(missing.length)))}</div><div class="pca-chip-row">${list}</div>`
        : `<div class="pca-note">${escapeHtml(t("familyAllCaught"))}</div>`);
  }

  function familyDexHtml(report, selectedFormId = null) {
    const selected = Number(selectedFormId) > 0
      ? report.nodes.flatMap((node) => node.forms).find((form) => form.id === Number(selectedFormId)) || null
      : null;
    const activeForm = selected || report.anchorForm || null;
    const head = `<div class="pca-fd-head"><b>${escapeHtml(report.baseName)}</b>`
      + `<span class="pca-fd-stat">${escapeHtml(t("familyStatBase").replace("{c}", String(report.base.caught)).replace("{t}", String(report.base.total)))} · ${escapeHtml(t("familyStatForms").replace("{c}", String(report.forms.caught)).replace("{t}", String(report.forms.total)))}${report.shinyCaught ? ` · ${escapeHtml(t("familyStatShiny").replace("{n}", String(report.shinyCaught)))}` : ""}</span></div>`;
    const rows = report.nodes.map((node) => {
      const state = `<span class="pca-fd-state${node.caught ? " caught" : ""}">${escapeHtml(t(node.caught ? "sourceCaught" : "sourceMissing"))}${node.shiny ? ` · ${escapeHtml(t("familyShiny"))}` : ""}</span>`;
      const types = node.types.length ? `<span class="pca-fd-types">${escapeHtml(ugTypeLabels(node.types))}</span>` : "";
      const owned = node.owned ? `<span class="pca-fd-own">${escapeHtml(t("familyOwned").replace("{n}", String(node.owned)))}</span>` : "";
      const line = `<div class="pca-fd-line"><span class="pca-fd-no">#${escapeHtml(node.number)}</span><span class="pca-fd-name">${escapeHtml(node.name)}</span>${state}${types}${owned}</div>`;
      const evo = node.evolutions.length
        ? `<div class="pca-fd-evos">${escapeHtml(t("familyEvolvesTo"))}：${node.evolutions.map((step) => `#${escapeHtml(step.number)} ${escapeHtml(step.name)}${step.condition ? `（${escapeHtml(step.condition)}）` : ""}`).join("、")}</div>`
        : "";
      const chips = node.forms.length
        ? `<div class="pca-fd-forms">${node.forms.map((form) => `<button type="button" class="pca-fd-form${form.caught ? " caught" : ""}${activeForm?.id === form.id ? " on" : ""}" data-family-form="${form.id}" title="${escapeHtml(form.note)}">${escapeHtml(form.name)} <i>${escapeHtml(familyKindLabel(form.kind))}</i></button>`).join("")}</div>`
        : "";
      return `<div class="pca-fd-node">${line}${evo}${chips}</div>`;
    }).join("");
    const note = activeForm
      ? `<div class="pca-fd-note"><b>${escapeHtml(activeForm.name)}</b> · ${escapeHtml(familyKindLabel(activeForm.kind))}：${escapeHtml(activeForm.note)}</div>`
      : `<div class="pca-fd-note">${escapeHtml(t("familyBaseNote"))}</div>`;
    return head + rows + note;
  }

  function renderFamilyPanel() {
    const out = document.querySelector("#pca-family-out");
    if (!out) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const query = String(runtime.familyQuery ?? "").trim();
    const chips = query ? familyMatchQuery(query) : [];
    let html = "";
    if (query && !chips.length) html += `<div class="pca-note">${escapeHtml(t("familyNoMatch"))}</div>`;
    if (chips.length) {
      html += `<div class="pca-chip-row"><span class="pca-chip-lab">${escapeHtml(t("familyPick"))}</span>${chips.map((hit) => `<button class="pca-chip${hit.id === runtime.familyAnchor ? " on" : ""}" type="button" data-family-pick="${hit.id}">#${escapeHtml(String(speciesDisplayNumber(hit.id)))} ${escapeHtml(hit.name)}</button>`).join("")}</div>`;
    }
    const report = runtime.familyAnchor != null && save ? familyDexReport(save, runtime.familyAnchor) : null;
    if (report) html += familyDexHtml(report, runtime.familyForm);
    else if (save && !query) html += familyOverviewHtml(familyDexSummary(save));
    else if (!query) html += `<div class="pca-note">${escapeHtml(t("familyHint"))}</div>`;
    if (out.innerHTML !== html) out.innerHTML = html;
  }

  function renderSourcePanel() {
    const out = document.querySelector("#pca-source-out");
    if (out) {
      out.dataset.srcReady = "1";
      let save = null;
      try { save = readSave(); } catch { save = null; }
      const query = String(runtime.sourceQuery ?? "").trim();
      const chips = query ? matchSpeciesQuery(query) : [];
      let html = "";
      if (query && !chips.length) html += `<div class="pca-note">${escapeHtml(t("sourceNoMatch"))}</div>`;
      if (chips.length) {
        html += `<div class="pca-chip-row"><span class="pca-chip-lab">${escapeHtml(t("sourcePick"))}</span>${chips.map((hit) => `<button class="pca-chip${hit.id === runtime.sourceId ? " on" : ""}" type="button" data-source-pick="${hit.id}">#${escapeHtml(String(speciesDisplayNumber(hit.id)))} ${escapeHtml(hit.name)}</button>`).join("")}</div>`;
      }
      const report = runtime.sourceId != null && save ? speciesSourceReport(save, runtime.sourceId) : null;
      if (report) html += speciesSourceHtml(report);
      if (!report && !query) html += `<div class="pca-note">${escapeHtml(t("sourceHint"))}</div>`;
      if (out.innerHTML !== html) out.innerHTML = html;
    }
    renderChapterCatch();
    renderFamilyPanel();
  }

  function renderChapterCatch() {
    const host = document.querySelector("#pca-chapter-catch");
    if (!host) return;
    let save = null;
    try { save = readSave(); } catch { save = null; }
    const report = save ? chapterCatchReport(save) : null;
    if (!report) {
      host.innerHTML = `<div class="pca-note">—</div>`;
      return;
    }
    const heading = `<div class="pca-cc-head"><b>${escapeHtml(t("chapterCatchHeading").replace("{region}", t(report.region || "")).replace("{name}", report.name).replace("{cap}", String(report.levelCap ?? "—")))}</b></div>`;
    const blocks = report.rows.map((row) => {
      const conds = [row.weather ? sourceWeatherLabel(row.weather) : "", row.phase === "night" ? sourcePhaseLabel("night") : ""].filter(Boolean).join(" · ");
      const chips = row.list.slice(0, 8).map((mon) => `<span class="pca-cc-mon${mon.caught ? " caught" : ""}" title="${escapeHtml(formatChancePercent(mon.chance) + "%")}">${escapeHtml(mon.name)}<i>${escapeHtml(formatChancePercent(mon.chance))}%</i></span>`).join("");
      const more = row.list.length > 8 ? `<span class="pca-cc-more">+${row.list.length - 8}</span>` : "";
      return `<div class="pca-cc-row"><div class="pca-cc-zone"><b>${escapeHtml(row.zone)}</b><small>${escapeHtml(t("chapterCatchWild").replace("{w}", String(row.wildPoints)))}${conds ? ` · ${escapeHtml(conds)}` : ""}</small></div><div class="pca-cc-list">${chips}${more}</div></div>`;
    }).join("");
    const html = heading + (blocks || `<div class="pca-note">${escapeHtml(t("chapterCatchEmpty"))}</div>`);
    if (host.innerHTML !== html) host.innerHTML = html;
  }

  function renderPanel() {
    document.getElementById(PANEL_ID)?.remove();
    document.getElementById(`${PANEL_ID}-style`)?.remove();
    const style = document.createElement("style");
    style.id = `${PANEL_ID}-style`;
    style.textContent = `
      .topbar .tb-sep.pca-host{display:flex;align-items:center;justify-content:center;min-width:0}
      #${PANEL_ID}{width:min(100%,620px);min-width:0;color:#1f2430;font:13px/1.45 system-ui,-apple-system,"PingFang SC",sans-serif}
      #${PANEL_ID} *{box-sizing:border-box}#${PANEL_ID} button,#${PANEL_ID} select,#${PANEL_ID} input{font:inherit}
      .pca-native-bar{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr) auto auto;align-items:center;gap:8px;width:100%;height:44px;padding:0 10px;border:2px solid #e3e8f0;border-radius:12px;background:#ffffff;color:#1f2430;cursor:pointer;transition:border-color .15s,background .15s}.pca-native-bar:hover{border-color:#cfd6e4;background:#eef3ff}.pca-native-brand{font-weight:700;white-space:nowrap}.pca-native-item{min-width:0;color:#6b7488;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pca-native-item b{color:#1f2430;margin-left:4px}.pca-native-open{color:#6b7488;font-size:12px;white-space:nowrap}
      .pca-modal{display:none;position:fixed;inset:0;z-index:2147483646;align-items:flex-start;justify-content:center;padding:var(--pca-dock-top,12px) 24px 12px}.pca-modal-shade{position:absolute;inset:0;border:0;background:#1f24301f;cursor:default}.pca-dialog{position:relative;width:min(620px,calc(100vw - 32px));height:min(calc(100vh - var(--pca-dock-top,12px) - 12px),640px);max-height:min(calc(100vh - var(--pca-dock-top,12px) - 12px),760px);display:flex;flex-direction:column;background:#ffffff;border:1px solid #cfd6e4;border-radius:14px;box-shadow:0 20px 60px #00000014;overflow:hidden}#${PANEL_ID}:not(.collapsed) .pca-modal{display:flex}

      .pca-head{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#ffffff;border-bottom:1px solid #e3e8f0;user-select:none}.pca-head b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pca-head button{cursor:pointer}.pca-head .pca-select{flex:0 0 auto;max-width:34vw}.pca-ver{color:#8a93a6;font-size:11px}.pca-project-icon{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:1px solid #cfd6e4;border-radius:8px;color:#2b3242;background:#ffffff;text-decoration:none}.pca-project-icon:hover{background:#eef3ff}.pca-project-icon svg{width:17px;height:17px;fill:currentColor}.pca-link-btn{display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
      .pca-body{flex:1;display:flex;flex-direction:column;overflow:hidden;min-height:0}.pca-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 12px;padding:8px 12px;background:#f5f7fb;border-bottom:1px solid #e3e8f0}.pca-summary span{color:#6b7488;min-width:0}.pca-summary b{color:#1f2430;margin-left:5px}.pca-summary-main{display:contents}.pca-summary-extra{display:contents}
      .pca-tabs{display:flex;overflow-x:auto;background:#f5f7fb;border-bottom:1px solid #e3e8f0;padding:0 6px}.pca-tab{flex:0 0 auto;border:0;border-bottom:2px solid transparent;background:transparent;color:#7a8399;padding:9px 8px;cursor:pointer}.pca-tab:hover{color:#2b3242}.pca-tab.active{color:#1f2430;border-bottom-color:#3b6fe0;background:#eef3ff}
      /* 页签分组：导航 4 个大标签 + 组内子页签（组内仍是原来的 10 个 data-tabpanel）。 */
      .pca-groups{gap:2px;padding:4px 6px 0;border-bottom:1px solid #e8ecf3}
      .pca-group{flex:1;border:0;border-bottom:2px solid transparent;border-radius:8px 8px 0 0;background:transparent;color:#7a8399;padding:7px 4px;font-size:13px;font-weight:600;cursor:pointer}
      .pca-group:hover{color:#2b3242}
      .pca-group.active{color:#1f2430;border-bottom-color:#3b6fe0;background:#ffffff}
      .pca-subtabs{background:#f5f7fb;border-bottom:1px solid #e3e8f0}
      .pca-subtab-row{display:none;overflow-x:auto;padding:0 6px}
      .pca-subtab-row.active{display:flex}
      .pca-subtab-row[data-single="1"]{display:none}
      /* 只读情报卡：本章能抓什么 / 获取途径 */
      .pca-cc{display:grid;gap:6px}
      .pca-cc-head{display:flex;align-items:baseline;gap:6px;font-size:12px;color:#2b3242}
      .pca-cc-head small{margin-left:auto;color:#8a93a6}
      .pca-cc-row{display:grid;gap:3px;padding:5px 6px;border:1px solid #eef1f6;border-radius:8px;background:#fbfcfe}
      .pca-cc-zone{display:flex;align-items:baseline;gap:6px;font-size:12px;color:#2b3242}
      .pca-cc-zone small{color:#8a93a6;font-size:11px}
      .pca-cc-list{display:flex;flex-wrap:wrap;gap:4px}
      .pca-cc-mon{display:inline-flex;align-items:baseline;gap:3px;font-size:11px;padding:1px 5px;border:1px solid #e3e8f0;border-radius:5px;background:#ffffff;color:#59617a}
      .pca-cc-mon i{font-style:normal;color:#98a0b3;font-size:10px}
      .pca-cc-mon:not(.caught){border-color:#f0c08a;background:#fff8ee;color:#8a5310}
      .pca-cc-mon:not(.caught) i{color:#b4630a}
      .pca-cc-more{font-size:11px;color:#8a93a6;align-self:center}
      .pca-src{display:grid;gap:4px;margin-top:4px}
      .pca-src-head{display:flex;align-items:baseline;gap:6px;font-size:13px}
      .pca-src-state{font-size:11px;padding:0 5px;border-radius:5px;background:#fff8ee;border:1px solid #f0c08a;color:#b4630a}
      .pca-src-state.caught{background:#eef6f0;border-color:#cfe6d8;color:#2f8f57}
      .pca-src-sub{font-size:11px;color:#7a8399;margin-top:4px}
      .pca-src-row{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline;padding:3px 6px;border:1px solid #eef1f6;border-radius:6px;background:#fbfcfe}
      .pca-src-where{font-size:12px;color:#2b3242}
      .pca-src-meta{margin-left:auto;font-size:11px;color:#6b7488}
      /* 家族图鉴 · 特殊形态：进化链节点 + 形态小标签 + 形态说明 */
      .pca-fd{display:grid;gap:5px;margin-top:4px}
      .pca-fd-head{display:flex;align-items:baseline;gap:8px;font-size:12px;color:#2b3242}
      .pca-fd-stat{margin-left:auto;font-size:11px;color:#6b7488}
      .pca-fd-node{display:grid;gap:3px;padding:5px 7px;border:1px solid #eef1f6;border-radius:8px;background:#fbfcfe}
      .pca-fd-line{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;font-size:12px}
      .pca-fd-no{color:#8a93a6;font-size:11px}
      .pca-fd-name{font-weight:600;color:#2b3242}
      .pca-fd-state{font-size:11px;padding:0 5px;border-radius:5px;border:1px solid #f0c08a;background:#fff8ee;color:#b4630a}
      .pca-fd-state.caught{border-color:#cfe6d8;background:#eef6f0;color:#2f8f57}
      .pca-fd-types{font-size:11px;color:#7a8399}
      .pca-fd-own{margin-left:auto;font-size:11px;color:#6b7488}
      .pca-fd-evos{font-size:11px;color:#6b7488}
      .pca-fd-forms{display:flex;flex-wrap:wrap;gap:4px}
      .pca-fd-form{font-size:11px;padding:1px 6px;border:1px solid #e3e8f0;border-radius:5px;background:#ffffff;color:#59617a;cursor:pointer}
      .pca-fd-form i{font-style:normal;color:#98a0b3;font-size:10px;margin-left:2px}
      .pca-fd-form.caught{border-color:#cfe6d8;background:#eef6f0;color:#2f8f57}
      .pca-fd-form.on{border-color:#3b6fe0;background:#eef3ff;color:#1f2430}
      .pca-fd-note{padding:5px 7px;border:1px dashed #d7deea;border-radius:8px;background:#fbfcfe;font-size:11px;color:#59617a;line-height:1.5}
      .pca-tabpanel{display:none;padding:10px 12px;min-height:0}
      #pca-panel{color-scheme:light}
      #pca-panel input[type=checkbox],#pca-panel input[type=radio]{accent-color:#3b6fe0;width:14px;height:14px;margin:0;vertical-align:-2px}
      #pca-panel input[type=text],#pca-panel input[type=search],#pca-panel input[type=number],#pca-panel select,#pca-panel textarea{color-scheme:light;background:#fff;color:#1f2430}
      #pca-panel ::placeholder{color:#9aa3b5}
      #pca-panel ::-webkit-scrollbar{width:10px;height:10px}
      #pca-panel ::-webkit-scrollbar-thumb{background:#c7cfdd;border-radius:6px;border:2px solid #fff}
      #pca-panel ::-webkit-scrollbar-thumb:hover{background:#aeb9cb}
      #pca-panel ::-webkit-scrollbar-track{background:transparent}
      .pca-daily{display:grid;gap:4px}
      .pca-daily-item{display:flex;align-items:center;gap:8px;padding:5px 7px;border:1px solid #e3e8f0;border-radius:8px;background:#fbfcfe}
      .pca-daily-item input[type=checkbox]{flex:0 0 auto;margin:0 0 0 2px;cursor:pointer;accent-color:#2f6fd0}
      .pca-daily-more{margin-top:8px;border-top:1px solid #eef1f6;padding-top:6px}
      .pca-daily-more>summary{cursor:pointer;color:#7a8399;font-size:11px;list-style:none}
      .pca-daily-more>summary::-webkit-details-marker{display:none}
      .pca-daily-more>summary:before{content:"▸ "}
      .pca-daily-more[open]>summary:before{content:"▾ "}
      .pca-daily-more .pca-note{margin:5px 0 0}
      /* 每周玩法：一行一项，右边挂状态；锁着的那项整行压暗。 */
      .pca-weekly{display:grid;gap:4px}
      .pca-weekly-item{display:flex;align-items:center;gap:8px;padding:5px 7px;border:1px solid #e3e8f0;border-radius:8px;background:#fbfcfe}
      .pca-weekly-item b{flex:0 0 auto}
      .pca-weekly-item small{color:#8a93a6;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pca-weekly-state{flex:0 0 auto;color:#6b7488;font-size:11px}
      .pca-weekly-item.locked{opacity:.62}
      .pca-weekly-item.locked .pca-weekly-state{color:#b4630a}
      /* 诊断页：日志是主体，给足高度；其余设置折起来。 */
      .pca-log-card{margin:8px 0 0}
      .pca-log-card .pca-log{max-height:min(56vh,440px);min-height:220px;background:#fbfcfe;border:1px solid #eef1f6;border-radius:7px;padding:6px 7px}
      .pca-diag-more{margin-top:10px}
/* 诊断页：日志是主体，工具按钮挤在卡片标题行右侧，别单占一片。 */
.pca-log-card h4{display:flex;align-items:center;gap:6px}
.pca-tools{margin-left:auto;display:flex;gap:5px}
.pca-mini{padding:2px 7px;font-size:11px;border-radius:6px;line-height:1.5}
.pca-diag-line{margin:0 0 6px;word-break:break-word}
.pca-diag-line.error{color:#d9483b}
.pca-diag-foot{margin:8px 0 0;color:#98a0b3;font-size:11px;text-align:right}
.pca-diag-foot a{color:#5b7cc9;text-decoration:none}
.pca-diag-foot a:hover{text-decoration:underline}
/* 有新版本时头部那个小橙标：点一下直接进 Tampermonkey 安装页 */
.pca-update{margin-left:2px;padding:1px 6px;border-radius:5px;background:#fff3e0;border:1px solid #f0c08a;color:#b4630a;font-size:11px;text-decoration:none;white-space:nowrap}
.pca-update:hover{background:#ffe8cd;color:#8f4d05}
/* 更新横幅：头部下面一条通栏，出现时才有高度，平常不占地方 */
.pca-update-bar{display:flex;align-items:center;gap:8px;padding:7px 12px;background:#fff8ee;border-bottom:1px solid #f3d7ae;color:#8a5310;font-size:12px}
.pca-update-bar[hidden]{display:none}
.pca-update-bar span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pca-update-bar .pca-btn{flex:0 0 auto}
.pca-update-slot{display:inline-flex;align-items:center;flex:0 0 auto}
.pca-update-status-line{font-size:12px;color:#5b6474;margin:4px 0}
.pca-update-status-line.pca-bad{color:#b54708}
.pca-update-history{margin-top:6px}
.pca-update-row{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;font-size:12px;padding:4px 0;border-top:1px dashed #e3e6ee;color:#3f4654}
.pca-update-row b{font-weight:700}
.pca-update-row small{color:#8a91a0}
.pca-update-row em{font-style:normal;color:#b4630a;background:#fff3e0;border:1px solid #f0c08a;border-radius:4px;padding:0 4px;font-size:11px}
.pca-update-row span{flex:1 1 100%;color:#5b6474;overflow-wrap:anywhere}
/* 折叠栏上的更新标记：折叠时弹窗不显示，只有这一条窄栏能挂提示 */
.pca-native-update{color:#b4630a;font-weight:700}
.pca-native-update[hidden]{display:none}
/* 图鉴进度：一行一个地区，数字右对齐；缺得多的挂橙色，满了挂灰色对勾 */
.pca-dex-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 4px;font-size:12px;font-weight:600}
.pca-dex-row{display:grid;grid-template-columns:1fr auto auto;gap:8px;align-items:baseline;padding:2px 0;font-size:12px;border-top:1px solid rgba(140,150,170,.14)}
.pca-dex-row:first-of-type{border-top:0}
.pca-dex-row span:nth-child(2){color:#4a5164;font-variant-numeric:tabular-nums}
.pca-dex-gap{color:#b4630a;font-size:11px;font-variant-numeric:tabular-nums}
.pca-dex-done{color:#5a9b72;font-size:11px}
/* 超级进化：一行一颗石头，状态徽章挂在标题行右侧；来源另起小字。 */
.pca-mega-list{display:grid;gap:5px;margin-top:6px}
.pca-mega-item{border:1px solid #e3e8f0;border-radius:8px;background:#fbfcfe;padding:6px 8px}
.pca-mega-item.ready{border-color:#cfe6d8;background:#f4f9f6}
.pca-mega-item.used{opacity:.72}
.pca-mega-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pca-mega-head b{font-weight:600;color:#1f2430}
.pca-mega-gem{color:#6b7488;font-size:11px;margin-top:1px}
.pca-mega-detail{color:#4a5164;font-size:11px;margin-top:3px}
.pca-mega-shiny{padding:0 5px;border-radius:5px;background:#fff3e0;border:1px solid #f0c08a;color:#b4630a;font-size:11px}
.pca-mega-state{margin-left:auto;padding:0 6px;border-radius:5px;font-size:11px;white-space:nowrap}
.pca-mega-state.ready{background:#e7f5ec;border:1px solid #b9dfc8;color:#2f8f57}
.pca-mega-state.warn{background:#fff6e0;border:1px solid #ecd08a;color:#9a6b00}
.pca-mega-state.gap{background:#f1f3f8;border:1px solid #d9dee9;color:#6b7488}
.pca-mega-state.done{background:#eef1f6;border:1px solid #d9dee9;color:#8a93a6}
.pca-mega-source{color:#59617a;font-size:11px;margin-top:3px;padding-left:8px;border-left:2px solid #e3e8f0}
.pca-mega-source.pca-mega-locked{color:#9aa3b5;border-left-color:#ecd08a}
.pca-mega-filters{margin:6px 0 4px}
.pca-chip-row{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:4px 0}
.pca-chip-lab{color:#7a8399;font-size:11px;min-width:30px}
.pca-chip{border:1px solid #dfe4ee;background:#fff;color:#4a5468;border-radius:999px;padding:2px 8px;font-size:11px;cursor:pointer;line-height:1.5}
.pca-chip:hover{background:#f2f6ff}
.pca-chip.on{background:#3b6fe0;border-color:#2f5fd0;color:#fff}
.pca-mega-search{font-size:12px;padding:5px 8px}
.pca-mega-where{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:3px}
.pca-mega-loc{font-size:11px;color:#4a5468;background:#f6f8fc;border:1px solid #e6eaf2;border-radius:5px;padding:0 5px}
.pca-mega-loc.locked{color:#9a6b00;border-color:#ecd08a;background:#fff8e8}
.pca-mega-cond{font-size:11px;color:#9a6b00}
.pca-fp-item{display:flex;gap:6px;align-items:flex-start;font-size:12px;margin:5px 0;color:#2b3242}
.pca-fp-ic{width:14px;text-align:center;font-weight:700}
.pca-fp-item.pass .pca-fp-ic{color:#2f8f57}.pca-fp-item.warn .pca-fp-ic{color:#b07d00}.pca-fp-item.fail .pca-fp-ic{color:#d9483b}
.pca-mega-fp summary{cursor:pointer;font-weight:600;font-size:13px;color:#4a5468}
.pca-mega-fp[open] summary{margin-bottom:4px}
      .pca-daily-item b{font-weight:600;color:#1f2430}
      .pca-daily-item small{margin-left:auto;color:#7a8399;font-size:11px}
      .pca-daily-item .pca-daily-tick{width:16px;text-align:center;color:#c3cbd9}
      .pca-daily-item.done{background:#f4f7f5;border-color:#dbe8df}
      .pca-daily-item.done b{color:#7a8399;text-decoration:line-through}
      .pca-daily-item.done small{color:#2f8f57}
      .pca-daily-item.done .pca-daily-tick{color:#2f8f57}
      /* 关闭状态只淡化文字，别把勾选框一起变淡 —— 那看起来像不可点。 */
      .pca-daily-item.off b,.pca-daily-item.off small,.pca-daily-item.off .pca-daily-tick{opacity:.5}
      .pca-tabpanel.active{display:block;flex:1;overflow:auto;overscroll-behavior:contain}
      .pca-row{display:flex;gap:7px;align-items:center;margin:7px 0}.pca-row>*{min-width:0}.pca-grow{flex:1}
      .pca-btn{border:1px solid #cfd6e4;background:#ffffff;color:#1f2430;border-radius:8px;padding:6px 9px;cursor:pointer}.pca-btn:hover{background:#eef3ff}.pca-btn.primary{background:#3b6fe0;border-color:#2f5fd0;color:#fff}.pca-btn.danger{background:#e0574a;border-color:#c94a3c;color:#fff}.pca-btn:disabled{opacity:.5;cursor:not-allowed}
      .pca-card{background:#ffffff;border:1px solid #e3e8f0;border-radius:10px;padding:8px 9px;margin:8px 0}.pca-card h4{margin:0 0 6px;font-size:13px;color:#4a5468}.pca-kv{display:grid;grid-template-columns:72px 1fr;gap:4px 8px}.pca-kv span:nth-child(odd){color:#6b7488}.pca-status.run{color:#1a9d54}.pca-status.pause{color:#b07d00}.pca-status.err{color:#d9483b}
      .pca-berries{display:grid;grid-template-columns:1fr 54px;gap:4px 6px}.pca-berry{display:flex;gap:6px;align-items:center}.pca-berries input[type=number]{width:54px;background:#ffffff;color:#1f2430;border:1px solid #cfd6e4;border-radius:6px;padding:3px}
      .pca-select{background:#ffffff;color:#1f2430;border:1px solid #cfd6e4;border-radius:7px;padding:5px}.pca-log{max-height:300px;min-height:200px;overflow:auto;white-space:pre-wrap;color:#59617a;font-size:11px;line-height:1.55}.pca-log .error{color:#d9483b}.pca-note{color:#7a8399;font-size:11px}.pca-selfcheck{max-height:min(46vh,360px);overflow:auto;margin:6px 0 0;padding:7px 8px;background:#fbfcfe;border:1px solid #eef1f6;border-radius:7px;color:#4b5468;font-size:11px;line-height:1.5;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}.pca-team{white-space:normal;color:#2b3242}
      .pca-lang{max-width:92px;font-size:11px;padding:3px}
      .pca-priority-item{display:grid;grid-template-columns:1fr auto 30px 30px;gap:5px;align-items:center;margin:5px 0}.pca-priority-item span{color:#7a8399;font-size:11px;text-align:right}.pca-priority-item .pca-btn{padding:3px 0}
      .pca-targets{display:grid;gap:4px;margin-top:6px}.pca-target{display:flex;justify-content:space-between;gap:8px;border:1px solid #dfe4ee;border-radius:6px;padding:4px 6px;background:#f7f9fc}.pca-target small{color:#6b7488;text-align:right}.pca-target.valid{border-color:#2f8f57}.pca-target.warn{border-color:#b07d00}.pca-target.invalid{border-color:#d9483b;color:#c0392b}
      .pca-queue-title{margin-top:10px!important}
      .pca-task-grid{display:grid;grid-template-columns:1fr;gap:7px}.pca-task-btn{width:100%;min-height:36px}.pca-controls .pca-btn{flex:1}
      .pca-egg-host{width:100%;overflow:auto;max-height:46vh}
      .pca-egg-table{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}
      .pca-egg-table th,.pca-egg-table td{padding:4px 6px;border-bottom:1px solid #e8ecf3;text-align:left;white-space:nowrap}
      .pca-egg-table th{color:#6b7488;font-weight:500;position:sticky;top:0;background:#ffffff}
      .pca-egg-table tr.shiny td{background:#fff6da;color:#9a6b00}
      .pca-egg-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:6px}
      .pca-egg-col{border:1px solid #e8ecf3;border-radius:6px;padding:5px 7px;background:#f7f9fc;font-size:12px;line-height:1.5;min-width:0}
      .pca-egg-col b{display:block;margin-bottom:2px;color:#2b3242}
      .pca-egg-grid{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
      .pca-egg-cell{display:inline-flex;align-items:baseline;gap:3px;font-size:11px;padding:1px 5px;border:1px solid #e3e8f0;border-radius:5px;background:#ffffff;color:#59617a}
      .pca-egg-cell i{font-style:normal;color:#98a0b3;font-size:10px}
      .pca-egg-cell.on{border-color:#f0c08a;background:#fff8ee;color:#8a5310}
      .pca-egg-cell.on i{color:#b4630a}
      #${PANEL_ID}.pca-mini-free .pca-native-bar{position:fixed;left:var(--pca-mini-x,6px);top:var(--pca-mini-y,6px);right:auto;z-index:2147483645;width:auto;min-width:240px;max-width:min(560px,calc(100vw - 12px));box-shadow:0 8px 24px #0000001f;touch-action:none;user-select:none}#${PANEL_ID}.pca-mini-free .pca-native-bar.pca-mini-dragging{opacity:.9;cursor:grabbing}
      .pca-ug-run{border:1px solid #e8ecf3;border-radius:6px;padding:5px 7px;margin-top:6px;background:#f7f9fc}
      .pca-ug-theme{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:#2b3242}
      .pca-ug-bar{position:relative;height:5px;border-radius:3px;background:#e4e8f0;overflow:hidden;margin:4px 0}
      .pca-ug-bar i{display:block;height:100%;background:linear-gradient(90deg,#3b6fe0,#7cc4ff)}
      .pca-ug-pick{color:#9a6b00}
      .pca-input{width:72px;padding:3px 6px;border-radius:5px;border:1px solid #dfe4ee;background:#f7f9fc;color:#2b3242;font-size:12px;font-family:inherit}
      .pca-region-list{flex-wrap:wrap}
      .pca-training-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:5px;max-height:38vh;overflow:auto;margin:8px 0}.pca-training-mon{display:flex;align-items:flex-start;gap:6px;padding:7px;background:#f7f9fc;border:1px solid #dfe4ee;border-radius:8px;cursor:pointer}.pca-training-mon:has(input:checked){border-color:#3b6fe0;background:#dfe8ff}.pca-training-mon.unavailable{opacity:.65}.pca-training-mon small{display:block;color:#59617a;font-size:11px;margin-top:3px}.pca-training-min{width:82px}
      @media(max-width:900px){.pca-native-brand{display:none}.pca-native-bar{grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto auto}}
      @media(max-width:640px){.topbar .tb-sep.pca-host{flex:0 1 auto}.pca-native-bar{grid-template-columns:minmax(0,1fr) auto;max-width:210px}.pca-native-target,.pca-native-progress{display:none}.pca-native-open{font-size:0}.pca-native-open:after{content:"⚙";font-size:16px}.pca-modal{padding:var(--pca-dock-top,10px) 10px 10px}.pca-dialog{width:calc(100vw - 20px);max-height:calc(100vh - var(--pca-dock-top,10px) - 10px)}}
    `;
    document.head.append(style);

    const panel = document.createElement("section");
    panel.id = PANEL_ID;
    panel.className = `${settings.collapsed ? "collapsed" : ""}`;
    // 10 个子页签的文案表（组内按 TAB_GROUPS 的 key 取；单页组只靠分组按钮）。
    const tabLabels = Object.fromEntries([["push",t("pushTab")],["collect",t("collectTab")],["training",t("trainingTab")],["berries",t("berriesTab")],["pension",t("pensionTab")],["underground",t("ugTab")],["mega",t("megaTab")],["casino",t("casinoTab")],["raid",t("raidTab")],["diagnostics",t("diagnosticsTab")]]);
    panel.innerHTML = `
      <button type="button" class="pca-native-bar" data-act="collapse" aria-expanded="${!settings.collapsed}" aria-label="${t("expand")}"><span class="pca-native-brand">PokéCatch</span><span class="pca-native-item">${t("task")}<b data-status="mode">${t("idle")}</b></span><span class="pca-native-item pca-native-target">${t("target")}<b data-status="target">—</b></span><span class="pca-native-item pca-native-progress">${t("progress")}<b data-status="attempts">0</b></span><span class="pca-native-item pca-native-update" data-update-native hidden></span><span class="pca-native-open">${t("expand")}</span></button>
      <div class="pca-modal"><button type="button" class="pca-modal-shade" data-act="collapse" aria-label="${t("collapse")}"></button><section class="pca-dialog" role="dialog" aria-modal="true" aria-label="${t("assistant")}">
      <div class="pca-head"><b>${t("assistant")}</b><select class="pca-select pca-lang" data-select-setting="language" aria-label="Language"><option value="auto" ${settings.language === "auto" ? "selected" : ""}>${t("auto")}</option><option value="zh" ${settings.language === "zh" ? "selected" : ""}>中文</option><option value="en" ${settings.language === "en" ? "selected" : ""}>English</option></select><span class="pca-ver" title="${t("data")} ${DATA.appBuild}">v${VERSION}</span><span class="pca-update-slot">${updateBadgeHtml()}</span><a class="pca-project-icon" href="${PROJECT_URL}" target="_blank" rel="noopener noreferrer" title="yu-echo/pokecatch-assistant" aria-label="yu-echo/pokecatch-assistant"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2.24c-3.22.7-3.9-1.37-3.9-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.16.08 1.78 1.2 1.78 1.2 1.04 1.77 2.72 1.26 3.38.96.1-.75.4-1.26.74-1.55-2.57-.29-5.27-1.29-5.27-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.16 1.18a10.97 10.97 0 0 1 5.75 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.71 5.39-5.29 5.68.42.36.79 1.06.79 2.14v3.18c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .7Z"/></svg></a><button class="pca-btn" data-act="collapse">${t("collapse")}</button></div>
      <div class="pca-update-bar" data-update-bar hidden><span data-update-text>${t("updateBanner").replace("{v}", "—").replace("{c}", VERSION)}</span><button class="pca-btn pca-mini" data-act="update-now">${t("updateNow")}</button><button class="pca-btn pca-mini" data-act="update-later">${t("updateLater")}</button></div>
      ${statusSummaryHtml()}<div class="pca-body">
        <div class="pca-tabs pca-groups" role="tablist" aria-label="${t("assistant")}">
          ${TAB_GROUPS.map((group) => `<button class="pca-group ${tabGroupKey(settings.activeTab) === group.key ? "active" : ""}" type="button" role="tab" aria-selected="${tabGroupKey(settings.activeTab) === group.key}" data-group="${group.key}">${t(TAB_GROUP_LABEL_KEYS[group.key])}</button>`).join("")}
        </div>
        <div class="pca-subtabs">
          ${TAB_GROUPS.map((group) => `<div class="pca-subtab-row ${tabGroupKey(settings.activeTab) === group.key ? "active" : ""}" role="tablist" data-subgroup="${group.key}"${group.tabs.length === 1 ? ' data-single="1"' : ""}>${group.tabs.map((key) => `<button class="pca-tab ${settings.activeTab === key ? "active" : ""}" type="button" role="tab" aria-selected="${settings.activeTab === key}" data-tab="${key}">${tabLabels[key] || key}</button>`).join("")}</div>`).join("")}
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "push" ? "active" : ""}" role="tabpanel" data-tabpanel="push">
          <div class="pca-row"><button class="pca-btn primary pca-grow" data-act="push">${t("startPush")}</button><button class="pca-btn pca-grow" data-act="pause">${t("pauseResume")}</button><button class="pca-btn danger" data-act="stop">${t("stop")}</button></div>
          <div class="pca-note">${t("pushNote")}</div>
          <div class="pca-card"><h4>${t("autoReloadTitle")}</h4>
            <label class="pca-row"><input type="checkbox" data-setting="autoReloadUpdate" ${settings.autoReloadUpdate ? "checked" : ""}>${t("autoReloadUpdate")}</label>
            <label class="pca-row"><input type="checkbox" data-setting="autoResume" ${settings.autoResume ? "checked" : ""}>${t("autoResume")}</label>
            <label class="pca-row"><input type="checkbox" data-setting="multiTabGuard" ${settings.multiTabGuard ? "checked" : ""}>${t("multiTabGuard")}</label>
            <label class="pca-row"><input type="checkbox" data-setting="watchdog" ${settings.watchdog ? "checked" : ""}>${t("watchdog")}</label>
            <div class="pca-note">${t("watchdogNote")}</div>
            <div class="pca-note">${t("autoReloadNote")}</div>
            <label class="pca-row"><input type="checkbox" data-setting="autoTapFx" ${settings.autoTapFx ? "checked" : ""}>${t("autoTapFx")}</label>
            <div class="pca-note">${t("autoTapFxNote")}</div>
            <div class="pca-row"><button class="pca-btn pca-mini" type="button" data-act="mini-reset">${t("miniReset")}</button></div>
            <div class="pca-note">${t("miniResetNote")}</div></div>
          <div class="pca-card"><h4>${t("notifications")}</h4>
            <label class="pca-row"><input type="checkbox" data-setting="soundNotifications" ${settings.soundNotifications ? "checked" : ""}>${t("sound")}</label>
            <label class="pca-row"><input type="checkbox" data-setting="desktopNotifications" ${settings.desktopNotifications ? "checked" : ""}>${t("desktop")}</label>
          </div>
        <div class="pca-card"><h4>${t("guideTeam")}</h4>
        <label class="pca-row"><input type="checkbox" data-setting="guideTeam" ${settings.guideTeam ? "checked" : ""}>${t("guideTeam")}</label>
        <div class="pca-row"><label>${t("guideRoute")}</label><select class="pca-select pca-grow" data-select-setting="guideRoute">${guideRouteOptions()}</select></div>
        <div class="pca-note" data-guide-hint="team"></div>
        <div class="pca-note">${t("guideHint")}</div>
        </div>
        <div class="pca-card"><h4>${t("teamCopy")}</h4>
        <label class="pca-row"><input type="checkbox" data-setting="lockTeam5" ${settings.lockTeam5 ? "checked" : ""}>${t("lockTeam")}</label>
        <div class="pca-row"><select class="pca-select pca-grow" id="pca-copy-from">${[0,1,2,3,4].map((i)=>`<option value="${i}">${t("team")} ${i+1}</option>`).join("")}</select><span>→</span><select class="pca-select pca-grow" id="pca-copy-to">${[0,1,2,3,4].map((i)=>`<option value="${i}" ${i===4?"selected":""}>${t("team")} ${i+1}</option>`).join("")}</select><button class="pca-btn" data-act="copy">${t("copy")}</button></div>
        <button class="pca-btn" data-act="reteam">${t("regenerate")}</button>
        </div>
        <div class="pca-card"><h4>${t("duplicateKeepTitle")}</h4>
        <div class="pca-note">${t("duplicateKeepRegions")}</div>
        <div class="pca-row pca-note pca-region-list">${REGION_ORDER.map((key)=>[key,t(key)]).map(([key,label])=>`<label><input type="checkbox" data-duplicate-region="${key}" ${settings.duplicateKeepRegions.includes(key)?"checked":""}>${label}</label>`).join(" ")}</div>
        <div class="pca-row pca-controls"><button class="pca-btn" data-act="dup-on">${t("enableDuplicateKeeps")}</button><button class="pca-btn" data-act="dup-off">${t("disableDuplicateKeeps")}</button><button class="pca-btn danger" data-act="dup-cancel">${t("cancelDuplicateKeeps")}</button></div>
        <div id="pca-duplicate-keep-status" class="pca-note">${t("duplicateKeepIdle")}</div><div class="pca-note">${t("duplicateKeepNote")}</div>
        </div>
        <div class="pca-card"><h4>${t("taskQueueTitle")}</h4>
          <div class="pca-row"><select id="pca-tq-type" class="pca-select pca-grow">${TASK_QUEUE_TYPES.map((key) => `<option value="${key}">${escapeHtml(taskQueueLabel(key))}</option>`).join("")}</select><input id="pca-tq-minutes" class="pca-input" type="number" min="0" max="1440" step="1" value="0" title="${t("taskQueueBudgetUnit")}" style="width:72px"><span class="pca-note">${t("taskQueueBudgetUnit")}</span><button class="pca-btn" type="button" data-act="task-queue-add">${t("taskQueueAdd")}</button></div>
          <div id="pca-task-queue" class="pca-targets"><div class="pca-note">${t("taskQueueEmpty")}</div></div>
          <div class="pca-row pca-controls"><button class="pca-btn primary" type="button" data-act="task-queue-start">${t("taskQueueStart")}</button><button class="pca-btn" type="button" data-act="task-queue-pause">${t("taskQueuePause")}</button><button class="pca-btn" type="button" data-act="task-queue-skip">${t("taskQueueSkip")}</button><button class="pca-btn danger" type="button" data-act="task-queue-clear">${t("taskQueueClear")}</button></div>
          <div class="pca-note">${t("taskQueueNote")}</div>
        </div>
        <div class="pca-card"><h4>${t("segmentTitle")}</h4>
          <div id="pca-segment-out" class="pca-src"><div class="pca-note">—</div></div>
          <div class="pca-row pca-controls"><button class="pca-btn primary" type="button" data-act="segment-save">${t("segmentSave")}</button><button class="pca-btn" type="button" data-act="segment-check">${t("segmentCheck")}</button><button class="pca-btn danger" type="button" data-act="segment-clear">${t("segmentClear")}</button></div>
        </div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "collect" ? "active" : ""}" role="tabpanel" data-tabpanel="collect">
          <div class="pca-card"><h4>${t("dexProgress")}</h4>
            <div id="pca-dex-progress" class="pca-dex-list"><div class="pca-note">—</div></div>
          </div>
          <div class="pca-card"><h4>${t("selectCollection")}</h4>
            <div class="pca-task-grid"><button class="pca-btn primary pca-task-btn" data-act="collect">${t("dexCollection")}</button><button class="pca-btn primary pca-task-btn" data-act="roaming">${t("roamOnly")}</button><button class="pca-btn primary pca-task-btn" data-act="combined">${t("combined")}</button></div>
            <div class="pca-row pca-controls"><button class="pca-btn" data-act="pause">${t("pauseResume")}</button><button class="pca-btn danger" data-act="stop">${t("stop")}</button></div>
            <div class="pca-note">${t("collectionNote")}</div>
          </div>
          <div class="pca-card"><h4>${t("chapterCatchTitle")}</h4>
            <div id="pca-chapter-catch" class="pca-cc"><div class="pca-note">—</div></div>
            <div class="pca-note">${t("chapterCatchNote")}</div>
          </div>
          <div class="pca-card"><h4>${t("sourceTitle")}</h4>
            <div class="pca-row"><input id="pca-source-search" class="pca-select pca-grow" type="search" autocomplete="off" placeholder="${t("sourcePlaceholder")}" value="${escapeHtml(runtime.sourceQuery || "")}"><button class="pca-btn" data-act="source-clear">${t("sourceClear")}</button></div>
            <div id="pca-source-out" class="pca-src"><div class="pca-note">${t("sourceHint")}</div></div>
            <div class="pca-note">${t("sourceNote")}</div>
          </div>
          <div class="pca-card"><h4>${t("familyTitle")}</h4>
            <div class="pca-row"><input id="pca-family-search" class="pca-select pca-grow" type="search" autocomplete="off" placeholder="${t("familyPlaceholder")}" value="${escapeHtml(runtime.familyQuery || "")}"><button class="pca-btn" data-act="family-clear">${t("familyClear")}</button></div>
            <div id="pca-family-out" class="pca-fd"><div class="pca-note">${t("familyHint")}</div></div>
            <div class="pca-note">${t("familyNote")}</div>
          </div>
          <div class="pca-card"><h4>${t("huntTitle")}</h4>
            <div id="pca-hunt-queue" class="pca-targets"><div class="pca-note">${t("huntEmpty")}</div></div>
            <div class="pca-row pca-controls"><button class="pca-btn primary" type="button" data-act="hunt-start">${t("huntStart")}</button><button class="pca-btn" type="button" data-act="hunt-clear">${t("huntClear")}</button></div>
            <div class="pca-note">${t("huntNote")}</div>
          </div>
          <div class="pca-card"><h4>${t("itemFarmTitle")}</h4>
            <div id="pca-item-farm-out" class="pca-src"></div>
          </div>
          <div class="pca-card"><h4>${t("farmTitle")}</h4>
            <div id="pca-farm-rank" class="pca-src"></div>
          </div>
          <div class="pca-card"><h4>${t("shinyTitle")}</h4>
            <div id="pca-shiny-forecast" class="pca-src"></div>
          </div>
          <div class="pca-card"><h4>${t("ordinaryTargets")}</h4>
            <div class="pca-row"><span>${t("region")}</span><select class="pca-select pca-grow" data-select-setting="regionScope"><option value="current" ${settings.regionScope === "current" ? "selected" : ""}>${t("currentRegion")}</option><option value="all" ${settings.regionScope === "all" ? "selected" : ""}>${t("allRegions")}</option><option value="custom" ${settings.regionScope === "custom" ? "selected" : ""}>${t("customRegions")}</option></select></div>
            <div class="pca-row pca-note">${REGION_ORDER.map((key)=>[key,t(key)]).map(([key,label])=>`<label><input type="checkbox" data-region="${key}" ${settings.customRegions.includes(key)?"checked":""}>${label}</label>`).join(" ")}</div>
            <div id="pca-scope-summary" class="pca-note"></div>
            <label class="pca-row"><input type="checkbox" data-setting="autoPushForCollection" ${settings.autoPushForCollection ? "checked" : ""}>${t("autoPushCollection")}</label>
            <div class="pca-note">${t("autoPushCollectionNote")}</div>
            <div class="pca-row"><input class="pca-select pca-grow" id="pca-manual-targets" value="${manualTargetsInputValue()}" placeholder="${t("manualPlaceholder")}"><button class="pca-btn" data-act="targets">${t("apply")}</button></div>
            <div id="pca-manual-target-preview" class="pca-targets pca-note">${manualTargetPreviewHtml(manualTargetsInputValue())}</div>
            <div class="pca-note">${t("targetNote")}</div>
            <h4 class="pca-queue-title">${t("collectionQueue")}</h4>
            <div id="pca-collection-queue" class="pca-targets"><div class="pca-note">${t("queueEmpty")}</div></div>
          </div>
          <div class="pca-card"><h4>${t("roamersTitle")}</h4>
            <div id="pca-roamers" class="pca-targets"></div>
            <div class="pca-note">${t("roamersNote")}</div>
          </div>
          <div class="pca-card"><h4>${t("roamers")}</h4>
            <div class="pca-note">${t("roamerNote")}</div>
            <div id="pca-roaming-priority">${roamingPriorityHtml()}</div>
            <details class="pca-box" open><summary>${t("fixedLegendaryHeading")}</summary><div id="pca-fixed-legendaries"></div></details>
          </div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "training" ? "active" : ""}" role="tabpanel" data-tabpanel="training">
          <div class="pca-card"><h4>${t("autoBuddyTitle")}</h4>
            <label class="pca-row"><input type="checkbox" data-setting="autoBuddy" ${settings.autoBuddy ? "checked" : ""}>${t("autoBuddy")}</label>
            <div class="pca-row"><label for="pca-buddy-scope">${t("autoBuddyScope")}</label><select id="pca-buddy-scope" class="pca-select pca-grow" data-select-setting="buddyScope"><option value="all" ${settings.buddyScope === "all" ? "selected" : ""}>${t("autoBuddyScopeAll")}</option><option value="team" ${settings.buddyScope === "team" ? "selected" : ""}>${t("autoBuddyScopeTeam")}</option><option value="box" ${settings.buddyScope === "box" ? "selected" : ""}>${t("autoBuddyScopeBox")}</option></select></div>
            <div id="pca-buddy-status" class="pca-note">${t("buddyNone")}</div>
            <div class="pca-note">${t("autoBuddyNote")}</div>
          </div>
          <div class="pca-card"><h4>${t("trainingTitle")}</h4>
            <label class="pca-row"><input id="pca-training-enable" type="checkbox" ${getCandidatePoolDraft().enabled ? "checked" : ""}>${t("trainingEnable")}</label>
            <div class="pca-row"><label for="pca-training-min">${t("trainingPower")}</label><input id="pca-training-min" class="pca-select pca-training-min" type="number" min="0" max="2000" step="1" value="${getCandidatePoolDraft().minPower}"></div>
            <div class="pca-note">${t("trainingPowerHelp")}</div>
            <input id="pca-training-search" class="pca-select" style="width:100%;margin-top:7px" placeholder="${t("trainingSearch")}" value="${escapeHtml(getCandidatePoolDraft().query)}">
            <label class="pca-row"><input id="pca-training-eligible" type="checkbox" ${getCandidatePoolDraft().onlyEligible ? "checked" : ""}>${t("trainingEligible")}</label>
            <div class="pca-row pca-region-list"><button class="pca-btn" data-act="training-visible">${t("trainingSelectVisible")}</button><button class="pca-btn" data-act="training-team">${t("trainingSelectTeam")}</button><button class="pca-btn" data-act="training-clear">${t("trainingClear")}</button><button class="pca-btn" data-act="training-refresh">${t("trainingRefresh")}</button></div>
            <div id="pca-training-list" class="pca-training-list"></div><div id="pca-training-summary" class="pca-note"></div>
            <div class="pca-row"><button class="pca-btn primary pca-grow" data-act="training-save">${t("trainingSave")}</button><button class="pca-btn" data-act="training-reset">${t("trainingReset")}</button></div>
          </div><div id="pca-training-active" class="pca-note"></div>
          <div class="pca-card"><h4>${t("worthTitle")}</h4><div id="pca-train-worth" class="pca-src"><div class="pca-note">—</div></div></div>
          <div class="pca-card"><h4>${t("growthTitle")}</h4><div id="pca-growth-dir" class="pca-src"><div class="pca-note">—</div></div></div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "berries" ? "active" : ""}" role="tabpanel" data-tabpanel="berries">
          <div class="pca-card"><h4>${t("berryTitle")}</h4><div class="pca-berries">
          ${Object.entries(BERRIES).map(([key, info]) => `<label class="pca-berry"><input type="checkbox" data-berry="${key}" ${settings.berries[key]?.enabled ? "checked" : ""}><span>${berryLabel(info)}<small class="pca-note" style="display:block">${t("stock")} <b data-berry-stock="${key}">—</b></small></span></label><input type="number" min="0" title="${t("reserve")}" data-reserve="${key}" value="${settings.berries[key]?.reserve || 0}">`).join("")}
          </div><div class="pca-note">${t("berryNote")}</div></div>
          <div class="pca-card"><h4>${t("pensionBerryTitle")}</h4>${Object.entries(PENSION_BERRIES).map(([key, info]) => `<div class="pca-row"><span class="pca-grow">${escapeHtml(pensionBerryLabel(info))}<small class="pca-note" style="display:block">${escapeHtml(pensionBerryEffect(info))}</small></span><span>${t("stock")} <b data-berry-stock="${key}">—</b></span></div>`).join("")}<button class="pca-btn" data-act="pension-berries">${t("pensionBerryButton")}</button><div class="pca-note">${t("pensionBerryNote")}</div></div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "pension" ? "active" : ""}" role="tabpanel" data-tabpanel="pension">
          <div class="pca-card"><h4>${t("autoPension")}</h4>
            <label class="pca-row"><input type="checkbox" data-setting="autoPension" ${settings.autoPension ? "checked" : ""}>${t("autoPensionOn")}</label>
            <label class="pca-row"><input type="checkbox" data-setting="penAutoHatch" ${settings.penAutoHatch ? "checked" : ""}>${t("penAutoHatch")}</label>
            <label class="pca-row"><input type="checkbox" data-setting="penAutoShinyBerry" ${settings.penAutoShinyBerry ? "checked" : ""}>${t("penAutoShiny")}</label>
            <label class="pca-row"><input type="checkbox" data-setting="penAutoBerry" ${settings.penAutoBerry ? "checked" : ""}>${t("penAutoBerry")}</label>
            <div class="pca-row"><label>${t("penBerryReserve")}</label><input class="pca-input" type="number" min="0" max="999" value="${Number(settings.penBerryReserve) || 0}" data-number-setting="penBerryReserve"></div>
            <div class="pca-note" data-auto-hint="pension"></div>
            <div class="pca-note">${t("penHatchNote")}</div>
            <div class="pca-note">${t("autoPensionNote")}</div>
          </div>
          <div id="pca-pension-body"></div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "underground" ? "active" : ""}" role="tabpanel" data-tabpanel="underground">
          <div class="pca-card"><h4>${t("autoUnderground")}</h4>
            <label class="pca-row"><input type="checkbox" data-setting="autoUnderground" ${settings.autoUnderground ? "checked" : ""}>${t("autoUndergroundOn")}</label>
            <div class="pca-row"><label>${t("ugAutoFloor")}</label><select class="pca-select" data-select-setting="ugAutoFloor">${[[0, t("ugAutoFloorMax")], [1, "1"], [25, "25"], [50, "50"], [75, "75"], [100, "100"], [150, "150"]].map(([value, label]) => `<option value="${value}" ${Number(settings.ugAutoFloor) === value ? "selected" : ""}>${label}</option>`).join("")}</select></div>
            <label class="pca-row"><input type="checkbox" data-setting="ugAutoBuySlot" ${settings.ugAutoBuySlot ? "checked" : ""}>${t("ugAutoBuySlot")}</label>
            <label class="pca-row"><input type="checkbox" data-setting="ugAutoOpenGeodes" ${settings.ugAutoOpenGeodes ? "checked" : ""}>${t("ugAutoGeodes")}</label>
            <div class="pca-note" data-auto-hint="underground"></div>
            <div class="pca-note">${t("autoUndergroundNote")}</div>
          </div>
          <div id="pca-underground-body"></div>
          <div id="pca-rank-body"></div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "mega" ? "active" : ""}" role="tabpanel" data-tabpanel="mega">
          <div id="pca-mega-body"></div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "casino" ? "active" : ""}" role="tabpanel" data-tabpanel="casino">
          <div id="pca-casino-body"></div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "raid" ? "active" : ""}" role="tabpanel" data-tabpanel="raid">
          <div class="pca-card"><h4>${t("dailyTitle")}</h4>
            <div class="pca-daily" id="pca-daily-list"></div>
            <details class="pca-daily-more"><summary>${t("dailyHowto")}</summary>
              <div class="pca-note"><b>${t("dailyPension")}</b> — ${t("autoPensionNote")}</div>
              <div class="pca-note" data-auto-hint="pension"></div>
              <div class="pca-note"><b>${t("dailyCandy")}</b> — ${t("autoCandyNote")}</div>
              <div class="pca-note" data-auto-hint="candy"></div>
              <div class="pca-note"><b>${t("dailyBloc")}</b> — ${t("autoBlocNote")}</div>
              <div class="pca-note" data-auto-hint="bloc"></div>
              <div class="pca-note"><b>${t("dailyUg")}</b> — ${t("autoUndergroundNote")}</div>
              <div class="pca-note" data-auto-hint="underground"></div>
              <div class="pca-note"><b>${t("dailyRaid")}</b> — ${t("prioritizeDailyRaidNote")}</div>
            </details>
          </div>
          <div class="pca-card"><h4>${t("weeklyTitle")}</h4>
            <div class="pca-weekly" id="pca-weekly"></div>
            <details class="pca-daily-more"><summary>${t("dailyHowto")}</summary>
              <div class="pca-note"><b>${t("autoTower")}</b> — ${t("autoTowerNote")}</div>
              <div class="pca-note" data-auto-hint="tower"></div>
              <div class="pca-note"><b>${t("autoWorldBoss")}</b> — ${t("autoWorldBossNote")}</div>
              <div class="pca-note" data-auto-hint="worldBoss"></div>
              <div class="pca-note"><b>${t("autoMegaRaid")}</b> — ${t("autoMegaRaidNote")}</div>
              <div class="pca-note" data-auto-hint="megaRaid"></div>
            </details>
            <div class="pca-note">${t("weeklyNote")}</div>
          </div>
        </div>
        <div class="pca-tabpanel ${settings.activeTab === "diagnostics" ? "active" : ""}" role="tabpanel" data-tabpanel="diagnostics">
          <div class="pca-card pca-log-card">
            <h4>${t("logs")}<span class="pca-tools"><button class="pca-btn pca-mini" data-act="copydiag">${t("copyDiagnostic")}</button><button class="pca-btn pca-mini" data-act="selfcheck">${t("selfCheck")}</button><button class="pca-btn pca-mini" data-act="selfcheck-copy">${t("selfCheckCopy")}</button><button class="pca-btn pca-mini" data-act="checkupdate">${t("checkUpdate")}</button><button class="pca-btn pca-mini" data-act="exportsave" title="${t("exportSaveNote")}">${t("exportSave")}</button></span></h4>
            <div id="pca-error" class="pca-note pca-diag-line">${t("noError")}</div>
            <div id="pca-log" class="pca-log"></div>
          </div>
          <details class="pca-diag-more"><summary>${t("logArchive")}</summary>
            <label class="pca-row"><input type="checkbox" data-setting="persistLogs" ${settings.persistLogs ? "checked" : ""}>${t("persistLogs")}</label>
            <div class="pca-note">${t("persistLogsNote")}</div>
            <div class="pca-row"><label>${t("logLimitLabel")}</label><select class="pca-select" data-select-setting="logLimit">${[200, 500, 1000].map((value) => `<option value="${value}" ${Number(settings.logLimit) === value ? "selected" : ""}>${value}</option>`).join("")}</select></div>
            <div class="pca-row"><button class="pca-btn pca-mini" data-act="log-copy">${t("logCopy")}</button><button class="pca-btn pca-mini" data-act="log-download">${t("logDownload")}</button><button class="pca-btn pca-mini" data-act="log-clear">${t("logClear")}</button></div>
          </details>
          <details class="pca-diag-more" id="pca-selfcheck-box"><summary>${t("selfCheckResult")}</summary>
            <div class="pca-note">${t("selfCheckNote")}</div>
            <pre id="pca-selfcheck" class="pca-selfcheck">${t("selfCheckEmpty")}</pre>
          </details>
          <details class="pca-diag-more"><summary>${t("checkUpdate")}</summary>
            <label class="pca-row"><input type="checkbox" data-setting="autoCheckUpdate" ${settings.autoCheckUpdate !== false ? "checked" : ""}>${t("updateAutoCheck")}</label>
            <div class="pca-note">${t("updateAutoCheckNote")}</div>
            <label class="pca-row"><input type="checkbox" data-setting="autoOpenUpdate" ${settings.autoOpenUpdate ? "checked" : ""}>${t("updateAutoOpen")}</label>
            <div class="pca-note">${t("updateAutoOpenNote")}</div>
            <div class="pca-update-status" data-update-status>${updateStatusHtml()}</div>
            <div class="pca-update-history" data-update-history>${updateHistoryHtml()}</div>
          </details>
          <div class="pca-diag-foot">${t("author")}: <a href="${PROJECT_URL}" target="_blank" rel="noopener noreferrer">yu-echo/pokecatch-assistant</a></div>
        </div>
      </div></section></div>`;
    const host = document.querySelector(".topbar .tb-sep");
    if (!host) {
      setTimeout(renderPanel, 250);
      return;
    }
    host.classList.add("pca-host");
    host.append(panel);
    applyDockPosition(panel);
    applyMiniPosition(panel);
    bindMiniDrag(panel);

    panel.addEventListener("click", (event) => {
      // 分组按钮：回到这组上次停的子页，没记着就组内第一页（单页组直接就是它）。
      const groupKey = event.target.closest("[data-group]")?.dataset.group;
      if (groupKey) {
        const def = TAB_GROUPS.find((group) => group.key === groupKey);
        if (def) {
          const remembered = settings.lastTabs?.[def.key];
          const next = def.tabs.includes(remembered) ? remembered : def.tabs[0];
          selectPanelTab(panel, next);
          runTabPanelRender(next);
        }
        return;
      }
      const pick = event.target.closest("[data-source-pick]");
      if (pick) {
        runtime.sourceId = Number(pick.dataset.sourcePick) || null;
        renderSourcePanel();
        return;
      }
      const familyPick = event.target.closest("[data-family-pick]");
      if (familyPick) {
        const picked = Number(familyPick.dataset.familyPick) || null;
        runtime.familyAnchor = picked;
        runtime.familyForm = picked != null && speciesBaseDexNumber(picked) !== picked ? picked : null;
        renderFamilyPanel();
        return;
      }
      const familyForm = event.target.closest("[data-family-form]");
      if (familyForm) {
        runtime.familyForm = Number(familyForm.dataset.familyForm) || null;
        renderFamilyPanel();
        return;
      }
      const tab = event.target.closest("[data-tab]")?.dataset.tab;
      if (tab) {
        selectPanelTab(panel, tab);
        runTabPanelRender(tab);
        return;
      }
      // 超级石筛选按钮：只改筛选设置然后重绘，不碰游戏。
      const chip = event.target.closest("[data-mega-filter]");
      if (chip) {
        settings.megaFilter = { ...megaFilterOf(), [chip.dataset.megaFilter]: chip.dataset.value };
        saveSettings();
        renderMegaPanel();
        return;
      }
      const action = event.target.closest("[data-act]")?.dataset.act;
      if (!action) return;
      if (action === "collapse") {
        // 刚把迷你条拖完松手的那一次 click 丢掉，别顺手展开 / 收起。
        if (Date.now() < Number(runtime.miniSuppressClickUntil || 0)) {
          runtime.miniSuppressClickUntil = 0;
          return;
        }
        settings.collapsed = !settings.collapsed;
        saveSettings();
        panel.classList.toggle("collapsed", settings.collapsed);
        panel.querySelector(".pca-native-bar")?.setAttribute("aria-expanded", String(!settings.collapsed));
        if (!settings.collapsed) requestAnimationFrame(() => applyDockPosition(panel));
        applyMiniPosition(panel);
      } else if (action === "mini-reset") resetMiniPosition();
      else if (action === "segment-save") {
        if (!saveSegmentTemplate()) log("分段模板：当前章节没有可保存的战斗序列", "error");
        renderSegmentTemplate();
      } else if (action === "segment-check") renderSegmentTemplate();
      else if (action === "segment-clear") {
        clearSegmentTemplate();
        renderSegmentTemplate();
      } else if (action === "push") startMode("push");
      else if (action === "collect") startMode("collect");
      else if (action === "roaming") startMode("roaming");
      else if (action === "combined") startMode("combined");
      else if (action === "start-mega") startMode("mega");
      else if (action === "pause") pauseMode();
      else if (action === "stop") stopMode();
      else if (action === "copy") copyTeam();
      else if (action === "reteam") regenerateTeam();
      else if (action === "fixed-manual") requestManualFixedTeam();
      else if (action === "pension-berries") exclusive(language() === "en" ? "Open Day Care" : "打开培育屋", () => openScreen("pension"));
      else if (action === "training-save") saveCandidatePool();
      else if (["training-reset", "training-clear", "training-visible", "training-team"].includes(action)) candidatePoolSelectionAction(action);
      else if (action === "training-refresh") renderCandidatePool();
      else if (action === "dup-on") bulkSetDuplicateKeeps(true);
      else if (action === "dup-off") bulkSetDuplicateKeeps(false);
      else if (action === "dup-cancel" && runtime.duplicateKeep?.active) runtime.duplicateKeep.cancelled = true;
      else if (action === "targets") applyManualTargets();
      else if (action === "roam-up") moveRoamingPriority(Number(event.target.closest("[data-roamer]")?.dataset.roamer), -1);
      else if (action === "roam-down") moveRoamingPriority(Number(event.target.closest("[data-roamer]")?.dataset.roamer), 1);
      else if (action === "source-clear") {
        runtime.sourceQuery = "";
        runtime.sourceId = null;
        renderSourcePanel();
        const box = panel.querySelector("#pca-source-search");
        if (box) box.focus();
      }
      else if (action === "family-clear") {
        runtime.familyQuery = "";
        runtime.familyAnchor = null;
        runtime.familyForm = null;
        renderFamilyPanel();
        const box = panel.querySelector("#pca-family-search");
        if (box) box.focus();
      }
      else if (action === "task-queue-add") {
        const type = panel.querySelector("#pca-tq-type")?.value || TASK_QUEUE_TYPES[0];
        const minutes = Number(panel.querySelector("#pca-tq-minutes")?.value) || 0;
        const task = taskQueueAdd(type, minutes);
        if (task) log(`任务队列：已添加 ${taskQueueLabel(task.type)}${task.minutes ? ` · 预算 ${task.minutes} 分钟` : ""}`);
        renderTaskQueue();
      } else if (action === "task-queue-remove") {
        taskQueueRemove(Number(event.target.closest("[data-task-index]")?.dataset.taskIndex));
        renderTaskQueue();
      } else if (action === "task-queue-start") taskQueueStart();
      else if (action === "task-queue-pause") taskQueuePause();
      else if (action === "task-queue-skip") taskQueueSkip();
      else if (action === "task-queue-clear") taskQueueClear();
      else if (action === "hunt-add" || action === "hunt-remove") {
        const huntId = Number(event.target.closest("[data-hunt-id]")?.dataset.huntId);
        if (species(huntId)) toggleHuntTarget(huntId);
      } else if (action === "hunt-start") startHuntQueue();
      else if (action === "hunt-clear") {
        settings.huntQueue = [];
        saveSettings();
        runtime.collectionQueueSignature = "";
        log("追捕队列已清空");
        renderHuntQueue();
        renderSourcePanel();
      } else if (action === "roam-auto") startRoamAuto();
      else if (action === "copydiag") navigator.clipboard.writeText(JSON.stringify(runtime.error || { status: t("noError"), build: gameBuild() }, null, 2));
      else if (action === "selfcheck") {
        renderSelfCheck();
        // 结果收在折叠块里，点完自己摊开，不然点了像没反应
        const box = panel.querySelector("#pca-selfcheck-box");
        if (box) box.open = true;
        log("自检完成，结果已展开");
      } else if (action === "log-copy") {
        const text = logsAsText();
        navigator.clipboard.writeText(text)
          .then(() => log(`日志已复制（${runtime.logs.length} 条）`))
          .catch((error) => log(`复制日志失败：${error.message}`, "error"));
      } else if (action === "log-download") {
        try {
          downloadLogFile();
          log(`日志已下载（${runtime.logs.length} 条）`);
        } catch (error) {
          log(`下载日志失败：${error.message}`, "error");
        }
      } else if (action === "log-clear") {
        clearLogs();
        log("日志已清空");
      } else if (action === "selfcheck-copy") {
        const text = runtime.selfCheck || renderSelfCheck();
        navigator.clipboard.writeText(text)
          .then(() => log("自检结果已复制"))
          .catch((error) => log(`复制自检结果失败：${error.message}`, "error"));
      } else if (action === "checkupdate") {
        checkRemoteVersion({ force: true }).catch((error) => log(`检查更新失败：${error.message}`, "error"));
      } else if (action === "update-now") {
        openUpdatePage();
      } else if (action === "update-later") {
        dismissUpdate();
      } else if (action === "exportsave") {
        try { exportSaveFile(); } catch (error) { log(`导出存档失败：${error.message}`, "error"); }
      } else if (action === "dexcopy") {
        let info = null;
        try { info = dexProgress(readSave()); } catch { info = null; }
        const ids = info?.missing || [];
        if (!ids.length) log(t("dexNothingLeft"));
        else navigator.clipboard.writeText(ids.map((id) => `#${id}`).join(","))
          .then(() => log(`${t("dexCopied")}（${ids.length}）`))
          .catch((error) => log(`复制缺失编号失败：${error.message}`, "error"));
      }
    });

    panel.addEventListener("input", (event) => {
      if (event.target.id === "pca-source-search") {
        runtime.sourceQuery = event.target.value;
        runtime.sourceId = null; // 重新输入就收起旧结果，只留候选
        renderSourcePanel();
        return;
      }
      if (event.target.id === "pca-family-search") {
        runtime.familyQuery = event.target.value;
        runtime.familyAnchor = null;
        runtime.familyForm = null;
        renderFamilyPanel();
        return;
      }
      if (event.target.id === "pca-item-farm") {
        settings.itemFarmKey = String(event.target.value || "");
        saveSettings();
        log(settings.itemFarmKey ? t("itemFarmAutoPicked").replace("{name}", itemKeyLabel(settings.itemFarmKey)) : "已取消指定道具刷取");
        renderItemFarm();
        return;
      }
      if (event.target.id === "pca-mega-search") {
        settings.megaFilter = { ...megaFilterOf(), q: event.target.value };
        saveSettings();
        renderMegaPanel();
        return;
      }
      if (event.target.id === "pca-manual-targets") renderManualTargetPreview(event.target.value);
      if (event.target.id === "pca-training-search") {
        getCandidatePoolDraft().query = event.target.value;
        renderCandidatePool();
      }
      if (event.target.id === "pca-training-min") {
        getCandidatePoolDraft().minPower = Math.max(0, Math.min(2_000, Math.trunc(Number(event.target.value) || 0)));
        renderCandidatePool();
      }
    });

    panel.addEventListener("change", (event) => {
      const numberSetting = event.target.dataset.numberSetting;
      if (numberSetting) {
        settings[numberSetting] = Math.max(0, Math.min(999, Math.trunc(Number(event.target.value) || 0)));
        event.target.value = String(settings[numberSetting]);
        saveSettings();
      }
      if (event.target.id === "pca-training-enable") {
        getCandidatePoolDraft().enabled = event.target.checked;
        renderCandidatePool();
      }
      if (event.target.id === "pca-training-eligible") {
        getCandidatePoolDraft().onlyEligible = event.target.checked;
        renderCandidatePool();
      }
      const candidateUid = event.target.dataset.candidateUid;
      if (candidateUid) {
        const draft = getCandidatePoolDraft();
        draft.uids = event.target.checked
          ? [...new Set([...draft.uids, candidateUid])]
          : draft.uids.filter((uid) => uid !== candidateUid);
        renderCandidatePool();
      }
      const setting = event.target.dataset.setting;
      if (setting) {
        settings[setting] = event.target.checked;
        // 重新勾上 = 「今天再试一次」：把当天放弃的记账清掉。
        // 不然一连三次没认出页面就整天不做了，用户只能等明天（真机 2026-12-03）。
        const retry = DAILY_RETRY_KEYS[setting];
        if (retry && event.target.checked && settings[retry.skip] === ugParisDay()) {
          settings[retry.skip] = "";
          runtime.autoFails = runtime.autoFails || {};
          runtime.autoFails[retry.key] = 0;
          autoSetReady(retry.key, 0);
          log("已清掉今天的「跳过」，稍后重新尝试");
        }
        if (setting === "persistLogs") {
          // 关掉不等于删：盘上的留着，下次打开还在。
          if (settings.persistLogs) { runtime.logDirty = true; scheduleLogFlush(); }
        }
        if (setting === "autoBuddy") {
          runtime.lastBuddyCheckAt = 0;
          runtime.buddyStatus = "";
          if (settings.autoBuddy) queueMicrotask(() => tick());
        }
        if (setting === "autoPushForCollection") {
          runtime.collectionQueueSignature = "";
          if (!settings.autoPushForCollection && runtime.targetPlan?.unlockForCollection) {
            runtime.target = null;
            runtime.targetPlan = null;
            runtime.teamPlan = null;
          }
        }
        // 攻略开关一勾/一撤，重新生成阵容走的就是另一条路；把降级链的十分钟记账
        // 一起清掉，不然刚打开开关还得等上一轮计时到点才会生效。
        if (setting === "guideTeam") {
          runtime.guideRetryAt = 0;
          runtime.guideMissing = null;
          runtime.guideSupplement = null;
          runtime.guideSupplementPlan = null;
          renderStatus();
        }
        // 清单行内的开关勾完要就地重算「未开启 / 待办」，否则文字还停在旧状态。
        if (DAILY_SETTING_KEYS.has(setting)) renderDailyList();
        // 对战塔按**周**记账（不是巴黎日期），所以自己清：重新勾上 = 「本周再试一次」。
        if (setting === "autoTower") {
          if (event.target.checked) {
            settings.towerSkipWeek = "";
            settings.towerLockedWeek = "";
            runtime.towerFails = 0;
            runtime.towerResumes = 0;
            runtime.towerBusyProbes = 0;
            autoSetReady("tower", 0);
            log("已清掉本周的「跳过」，稍后重新尝试");
          }
          renderWeekly();
        }
        // 超级团体战同理：重新勾上 = 「本周再试一次」。
        if (setting === "autoMegaRaid") {
          if (event.target.checked) {
            settings.megaRaidLockedWeek = "";
            settings.megaRaidDoneWeek = "";
            runtime.autoFails = runtime.autoFails || {};
            runtime.autoFails.megaRaid = 0;
            autoSetReady("megaRaid", 0);
            log("已清掉本周的「跳过」，稍后重新尝试");
          }
          renderWeekly();
        }
        // 世界首领按天记账：重新勾上 = 「今天再试一次」—— 连败计数和跳过也一并清掉。
        if (setting === "autoWorldBoss") {
          if (event.target.checked) {
            settings.worldBossDoneDay = "";
            settings.worldBossLockedDay = "";
            settings.worldBossSkipDay = "";
            settings.worldBossTryDay = "";
            settings.worldBossTryCount = 0;
            settings.worldBossTryOpen = false;
            runtime.autoFails = runtime.autoFails || {};
            runtime.autoFails.worldBoss = 0;
            autoSetReady("worldBoss", 0);
            log("已清掉今天的世界首领记录，稍后重新尝试");
          }
          renderWeekly();
        }
        saveSettings();
      }
      const berry = event.target.dataset.berry;
      if (berry) {
        settings.berries[berry].enabled = event.target.checked;
        saveSettings();
      }
      const reserve = event.target.dataset.reserve;
      if (reserve) {
        settings.berries[reserve].reserve = Math.max(0, Number(event.target.value) || 0);
        saveSettings();
      }
      const selectSetting = event.target.dataset.selectSetting;
      if (selectSetting === "language") {
        settings.language = event.target.value;
        saveSettings();
        renderPanel();
        return;
      }
      if (selectSetting === "regionScope") {
        settings.regionScope = event.target.value;
        runtime.collectionQueueSignature = "";
        saveSettings();
      }
      if (selectSetting === "guideRoute") {
        // 只认「auto」和 GUIDE_TEAMS 里真有的 region|kind，别把脏值写进设置。
        const value = String(event.target.value || "auto");
        const [routeRegion, routeKind] = value.split("|");
        settings.guideRoute = value === "auto" || GUIDE_TEAMS[routeRegion]?.[routeKind] ? value : "auto";
        // 换路线等于换一套人，卡关记账要重来；面板上那行小结也得立刻跟着变。
        runtime.guideRetryAt = 0;
        runtime.guideMissing = null;
        runtime.guideSupplement = null;
        runtime.guideSupplementPlan = null;
        saveSettings();
        renderStatus();
      }
      if (selectSetting === "logLimit") {
        settings.logLimit = logLimitFrom(event.target.value);
        runtime.logs.length = Math.min(runtime.logs.length, logLimit());
        runtime.logDirty = true;
        saveSettings();
        scheduleLogFlush();
        renderLog();
      }
      if (selectSetting === "buddyScope") {
        settings.buddyScope = ["all", "team", "box"].includes(event.target.value) ? event.target.value : "all";
        runtime.lastBuddyCheckAt = 0;
        runtime.buddyStatus = "";
        saveSettings();
        if (settings.autoBuddy) queueMicrotask(() => tick());
      }
      if (selectSetting === "pensionForecast") {
        settings.pensionForecast = [6, 12, 24, 48].includes(Number(event.target.value)) ? Number(event.target.value) : 12;
        saveSettings();
        const holder = document.getElementById("pca-pension-body");
        if (holder) holder.dataset.signature = "";
        renderPensionPanel();
      }
      if (selectSetting === "ugAutoFloor") {
        settings.ugAutoFloor = Math.max(0, Math.min(500, Number(event.target.value) || 0));
        saveSettings();
        const holder = document.getElementById("pca-underground-body");
        if (holder) holder.dataset.signature = "";
        renderUndergroundPanel();
      }
      if (selectSetting === "ugFrom" || selectSetting === "ugTo") {
        const value = Math.max(1, Math.min(500, Number(event.target.value) || 1));
        settings[selectSetting === "ugFrom" ? "ugFrom" : "ugTo"] = value;
        if (settings.ugTo < settings.ugFrom) settings.ugTo = settings.ugFrom;
        saveSettings();
        const holder = document.getElementById("pca-underground-body");
        if (holder) holder.dataset.signature = "";
        renderUndergroundPanel();
      }
      const region = event.target.dataset.region;
      if (region) {
        settings.customRegions = event.target.checked
          ? [...new Set([...settings.customRegions, region])]
          : settings.customRegions.filter((item) => item !== region);
        runtime.collectionQueueSignature = "";
        saveSettings();
      }
      const duplicateRegion = event.target.dataset.duplicateRegion;
      if (duplicateRegion) {
        settings.duplicateKeepRegions = event.target.checked
          ? [...new Set([...settings.duplicateKeepRegions, duplicateRegion])]
          : settings.duplicateKeepRegions.filter((item) => item !== duplicateRegion);
        saveSettings();
      }
    });
    renderStatus();
    renderLog();
    if (settings.activeTab === "training") { renderCandidatePool(); renderTrainingInsights(); }
    if (settings.activeTab === "push") renderSegmentTemplate();
    if (settings.activeTab === "pension") renderPensionPanel();
    if (settings.activeTab === "underground") { renderUndergroundPanel(); renderRankPanel(); }
    if (settings.activeTab === "mega") renderMegaPanel();
    if (settings.activeTab === "casino") renderCasinoPanel();
    if (!runtime.dockResizeBound) {
      window.addEventListener("resize", () => {
        const current = document.getElementById(PANEL_ID);
        if (current) { applyDockPosition(current); applyMiniPosition(current); }
      });
      runtime.dockResizeBound = true;
    }
  }

  function statusSummaryHtml() {
    return `<div class="pca-summary" aria-label="${t("statusTitle")}"><div class="pca-summary-main"><span>${t("task")}<b data-status="mode">${t("idle")}</b></span><span>${t("target")}<b data-status="target">—</b></span><span>${t("progress")}<b data-status="attempts">0</b></span></div><div class="pca-summary-extra"><span>${t("place")}<b data-status="place">—</b></span><span>${t("buffs")}<b data-status="buffs">—</b></span><span><span data-status="team-label">${t("fifthTeam")}</span><b data-status="team" class="pca-team">${t("notGenerated")}</b></span><button type="button" class="pca-btn" data-act="fixed-manual" hidden>${language() === "en" ? "Edit zone team" : "手动换队"}</button></div></div>`;
  }

  function selectPanelTab(panel, tab) {
    const allowed = new Set(["push", "collect", "training", "berries", "pension", "underground", "mega", "casino", "raid", "diagnostics"]);
    if (!allowed.has(tab)) return;
    settings.activeTab = tab;
    const groupKey = tabGroupKey(tab);
    settings.lastTabs = { ...(settings.lastTabs || {}), [groupKey]: tab };
    saveSettings();
    panel.querySelectorAll("[data-tab]").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    panel.querySelectorAll("[data-tabpanel]").forEach((tabpanel) => tabpanel.classList.toggle("active", tabpanel.dataset.tabpanel === tab));
    panel.querySelectorAll("[data-group]").forEach((button) => {
      const active = button.dataset.group === groupKey;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    panel.querySelectorAll("[data-subgroup]").forEach((row) => row.classList.toggle("active", row.dataset.subgroup === groupKey));
  }

  // 切到某个页签后要跑的面板重绘（点分组按钮和点子页签共用一份）。
  function runTabPanelRender(tab) {
    if (tab === "training") renderCandidatePool();
    if (tab === "training") renderTrainingInsights();
    if (tab === "pension") renderPensionPanel();
    if (tab === "underground") { renderUndergroundPanel(); renderRankPanel(); }
    if (tab === "mega") renderMegaPanel();
    if (tab === "casino") renderCasinoPanel();
    if (tab === "collect") renderSourcePanel();
    if (tab === "collect") { renderItemFarm(); renderFarmRank(); renderShinyForecast(); renderHuntQueue(); renderRoamers(); }
    if (tab === "push") { renderTaskQueue(); renderSegmentTemplate(); }
  }

  function applyDockPosition(panel) {
    const topbar = document.querySelector(".topbar");
    const nativeBar = panel.querySelector(".pca-native-bar");
    const anchorBottom = Math.max(
      topbar?.getBoundingClientRect().bottom || 0,
      nativeBar?.getBoundingClientRect().bottom || 0,
    );
    const top = Math.max(8, Math.min(Math.round(anchorBottom + 8), window.innerHeight - 120));
    panel.style.setProperty("--pca-dock-top", `${top}px`);
  }

  // ── 超级进化（只读）──────────────────────────────────────────────────
  // 数据由 build.mjs 从游戏的 Mega / MegaChapters / CoinPusher / CONFIG.MEGA_STONES 抽出来。
  // 存档形状（游戏里 `Mega.state(key, shiny)` 读的就是它）：
  //   根节点的 mega 字段 = { g:{key:[ready,used]}, s:{key:[ready,used]}, n, q, qb, au:[n,n], lab, r0, spot, wait:{key:shiny} }
  //   g = 普通石、s = 异色石；`[0]` 是还没用的、`[1]` 是已经 mega 掉的。
  // 全部只读：不 evolve、不 unmega、不点任何按钮 —— 面板只告诉你「现在能 mega 谁 / 缺哪颗 / 去哪拿」。
  //
  // 两条容易记错的规则（都照游戏源码核过）：
  //   ① **升过星就 mega 不了**。判定函数里有一条显式的 `if (mon.rank > 0) return "Un Pokémon ranké
  //      ne peut pas méga-évoluer."`。后面调 `evoBlocked({...mon, rank:0}, mega)` 把 rank 抹成 0，
  //      只是为了不让 evoBlocked 重复报同一个原因 —— 真正的拦截在它前面。地下强化和 mega 互斥。
  //   ② 挡 mega 的一共五条：个体在培育屋 / 在地下探险队 / 在交换中 / **升过星** / 跨地区限制。
  //      每队只能有一只 mega（`keepOne`），mega 后种族值换成形态表里的那套。
  const MEGA_BLOCK_LABELS = {
    pension: ["在培育屋里", "In the daycare"],
    expedition: ["在地下探险队", "On an underground expedition"],
    trade: ["在交换中", "In a trade"],
    // 游戏里的原话是 « Un Pokémon ranké ne peut pas méga-évoluer. »
    ranked: ["升过星（地下强化过），要先退星才能 mega", "Ranked up — undo the rank first"],
    region: ["跨地区限制：这颗石头只给本地区的宝可梦", "Region lock: this gem only works on local Pokémon"],
  };

  function megaStoneState(save, key, shiny) {
    const bucket = save?.mega?.[shiny ? "s" : "g"]?.[key];
    const ready = Math.max(0, Math.floor(Number(Array.isArray(bucket) ? bucket[0] : 0) || 0));
    const used = Math.max(0, Math.floor(Number(Array.isArray(bucket) ? bucket[1] : 0) || 0));
    return { ready, used, found: ready + used > 0 };
  }

  // 这只个体为什么现在不能 mega。返回空串 = 没拦。
  // 顺序照抄游戏里的判定函数：培育屋 → 探险队 → 交换中 → **升过星** → 跨地区。
  // （`evoBlocked` 那条也传 `rank:0`，但那只是为了不重复报同一个原因 —— 真正的拦截在这里。）
  function megaBlockedReason(save, mon) {
    if (!mon) return "missing";
    const uid = String(mon.uid);
    if ((save?.pension?.mons || []).some((slot) => String(slot?.mon?.uid) === uid)) return "pension";
    if ((save?.under?.slots || []).some((slot) => (slot?.mons || []).some((item) => String(item?.uid) === uid))) return "expedition";
    const trading = [save?.tradeOut?.mon, save?.tradeIn?.mon, ...(save?.mktOut || []).map((item) => item?.mon)];
    if (trading.some((item) => item && String(item.uid) === uid)) return "trade";
    // 升过星（rank > 0）直接挡 —— 地下强化和 mega 互斥，想 mega 得先把星退掉。
    if (undergroundRank(mon) > 0) return "ranked";
    // 跨地区：link 模式下石头的 region 固定是 kalos，个体得跟 link.to 同侧。
    if (save?.link && pokemonHomeRegion(mon) !== save.link.to) return "region";
    return "";
  }

  // 石头对应的 base 物种（mega 形态的 `d` 形如 "3-A"，取横杠前那段）。
  function megaBaseId(gem) {
    if (gem.base != null) return Number(gem.base);
    const display = species(gem.mega)?.d;
    const base = Number(String(display || "").split("-")[0]);
    return Number.isInteger(base) && base > 0 ? base : null;
  }

  // 存档里所有「可能被 mega」的个体：盒子 + 培育屋 + 探险队 + 交换中（跟游戏 ownedMons 一致）。
  function megaOwnedMons(save) {
    const seen = new Map();
    const push = (mon) => {
      if (!mon?.uid) return;
      const uid = String(mon.uid);
      if (!seen.has(uid)) seen.set(uid, mon);
    };
    for (const mon of save?.mons || []) push(mon);
    for (const slot of save?.pension?.mons || []) push(slot?.mon);
    for (const slot of save?.under?.slots || []) for (const mon of slot?.mons || []) push(mon);
    push(save?.tradeOut?.mon);
    push(save?.tradeIn?.mon);
    for (const item of save?.mktOut || []) push(item?.mon);
    return [...seen.values()];
  }

  // 石头来源的进度 / 门槛，全部按游戏里的判据算，只读不写。
  function megaSourceStatus(save, gem, source) {
    const now = Number(save?.lastTick) || Date.now();
    const unlocked = Number(save?.adv?.unlocked ?? -1);
    switch (source.kind) {
      case "drop":
        return {
          ready: true,
          text: language() === "en"
            ? `Wild catch of this family · ${(source.rate * 100).toFixed(1)}%${source.when ? ` · ${source.when} only` : ""}`
            : `抓这一家时掉落 · ${(source.rate * 100).toFixed(1)}%${source.when ? ` · 限${megaWhenLabel(source.when)}` : ""}`,
        };
      case "spot": {
        const waiting = save?.mega?.wait && Object.prototype.hasOwnProperty.call(save.mega.wait, gem.key);
        const rolled = Number(save?.mega?.q?.[gem.key]) || 0;
        return {
          ready: true,
          text: waiting
            ? (language() === "en" ? "A gem is waiting at that spot — go pick it up" : "那个地点正有一颗石头等着，去捡")
            : (language() === "en"
              ? `Fixed spot · ${(source.rate * 100).toFixed(1)}% per attempt · rolled ${rolled}× · needs ${source.team.map((id) => species(id)?.n || id).join(" + ")} in the team`
              : `固定地点 · 每次 ${(source.rate * 100).toFixed(1)}% · 已掷 ${rolled} 次 · 队伍里要有 ${source.team.map((id) => species(id)?.n || id).join(" + ")}`),
        };
      }
      case "chapter": {
        const reached = source.chapterIndex != null && source.chapterIndex >= 0 && unlocked >= source.chapterIndex;
        return {
          ready: reached,
          text: reached
            ? (language() === "en"
              ? `${source.chapter} · ${source.at.join(" / ")}${source.when ? ` · ${source.when} only` : ""} · ${(source.rate * 100).toFixed(0)}%`
              : `${source.chapter} · ${source.at.map(megaPlaceLabel).join(" / ")}${source.when ? ` · 限${megaWhenLabel(source.when)}` : ""} · ${(source.rate * 100).toFixed(0)}%`)
            : (language() === "en" ? `Needs ${source.chapter} (not reached yet)` : `要先打到「${source.chapter}」（还没到）`),
        };
      }
      case "rank": {
        const best = Math.max(0, ...megaOwnedMons(save)
          .filter((mon) => Number(mon.id) === Number(source.base))
          .map((mon) => undergroundRank(mon)));
        return {
          ready: best >= source.need,
          text: language() === "en"
            ? `Underground rank ${best}/${source.need} on ${species(source.base)?.n || source.base}`
            : `${species(source.base)?.n || source.base} 地下强化 ${best}/${source.need} 档`,
        };
      }
      case "tower": {
        const top = Math.max(Number(save?.tower?.top) || 0, Number(save?.tower?.best?.floor) || 0);
        return {
          ready: top >= source.need,
          text: language() === "en"
            ? `Battle Tower best floor ${top} · normal ${source.need} / shiny ${source.shinyNeed}`
            : `对战塔最高 ${top} 层 · 普通 ${source.need} / 异色 ${source.shinyNeed}`,
        };
      }
      case "geode": {
        const have = Number(save?.under?.geodes?.[4]) || 0;
        return {
          ready: have > 0,
          text: language() === "en"
            ? `Mega geode · ${(source.rate * 100).toFixed(0)}% each · you hold ${have}`
            : `至尊晶洞 · 每颗 ${(source.rate * 100).toFixed(0)}% · 手里 ${have} 颗`,
        };
      }
      case "nurse": {
        const counts = Array.isArray(save?.mega?.au) ? save.mega.au : [0, 0];
        const have = Number(counts[0]) || 0;
        return {
          ready: have >= source.need,
          text: language() === "en"
            ? `Hatch ${source.need} eggs with ${species(source.base)?.n || source.base} in the daycare · ${have}/${source.need}`
            : `培育屋里放着${species(source.base)?.n || source.base}孵 ${source.need} 颗蛋 · ${have}/${source.need}`,
        };
      }
      case "pension-egg":
        return {
          ready: true,
          text: language() === "en"
            ? `A ${species(source.base)?.n || source.base} hatched from an egg in the daycare`
            : `培育屋里孵出来的${species(source.base)?.n || source.base}自带`,
        };
      case "lab": {
        // 布拉塔诺博士的赠礼：`adv.gifts["gem-kanto-kalos"]` 记「领过石头」，
        // `adv.gifts["starter-kanto-kalos"]` 记的是**初始宝可梦的图鉴号**（1 妙蛙种子 / 4 小火龙 / 7 杰尼龟）。
        const gifts = save?.adv?.gifts || {};
        const starter = Number(gifts[source.starterGift]) || 0;
        const claimed = Boolean(gifts[source.gift]);
        const matches = source.starter ? starter === Number(source.starter) : starter !== 4 && starter !== 7;
        const ok = !claimed && matches;
        const cap = source.cap ? (language() === "en"
          ? ` · only 1 of X/Y is kept`
          : ` · X/Y 合计只留 1 颗`) : "";
        return {
          ready: ok,
          text: claimed
            ? (language() === "en" ? "Already claimed" : "已经领过了")
            : ok
              ? (language() === "en" ? `Ready — claim it in-game${cap}` : `条件够了，去游戏里领${cap}`)
              : (language() === "en"
                ? (source.starter
                  ? `Only if your Kanto→Kalos starter was #${source.starter}`
                  : "Only if your Kanto→Kalos starter was not Charmander / Squirtle")
                : (source.starter
                  ? `要卡洛斯那局初始宝可梦是 #${source.starter}`
                  : `要卡洛斯那局初始宝可梦不是小火龙 / 杰尼龟`)),
        };
      }
      case "story": {
        // 卡洛斯篇剧情直接给的石头：`adv.gifts[source.gift]` 记领没领过（`gem-lucario` / `gem-mawile` / `gem-tyranitar`）。
        const gifts = save?.adv?.gifts || {};
        const claimed = Boolean(gifts[source.gift]);
        const unlocked = Number(save?.adv?.unlocked ?? -1);
        const reached = Number(source.chapterIndex) <= unlocked;
        const where = language() === "en"
          ? `${source.chapter} · ${source.place}`
          : `${source.chapter} · ${megaPlaceLabel(source.sourcePlace || source.place)}`;
        return {
          ready: reached && !claimed,
          text: claimed
            ? (language() === "en" ? `Story gift · ${where} · already claimed` : `剧情赠礼 · ${where} · 已经领过了`)
            : reached
              ? (language() === "en" ? `Story gift ready · ${where}` : `剧情赠礼可领 · ${where}`)
              : (language() === "en" ? `Story gift at ${where} (not reached yet)` : `剧情赠礼在 ${where}（还没打到）`),
        };
      }
      case "pusher":
        return {
          ready: true,
          text: language() === "en"
            ? "Coin pusher sky drop (the mega slot)"
            : "推币机天空掉落（mega 槽位）",
        };
      default:
        return { ready: true, text: source.kind };
    }
  }

  const MEGA_WEATHER_LABELS = {
    day: ["白天", "daytime"], night: ["夜晚", "night"], rain: ["下雨", "rain"], storm: ["雷雨", "storm"],
    sun: ["晴天", "sun"], snow: ["下雪", "snow"], blizzard: ["暴风雪", "blizzard"], gale: ["大风", "gale"],
    fog: ["雾", "fog"],
  };

  function megaWhenLabel(when) {
    return MEGA_WEATHER_LABELS[when]?.[language() === "en" ? 1 : 0] || when;
  }

  // 掉落表里的地点是法文原名（`kanto:Forêt de Jade`），这里按语言包翻，缺了就退回原名。
  const MEGA_PLACE_NAMES = {
    "Forêt de Jade": "常青森林", "Route 3": "3号道路", "Route 9": "9号道路", "Route 1": "1号道路",
    "Pont Pépite": "金球大桥", "Parc Naturel": "自然公园", "Parc Safari": "狩猎地带",
    "Route 33": "33号道路", "Route 42": "42号道路", "Route 101": "101号道路", "Route 119": "119号道路",
    "Routes 102-103": "102-103号道路", "Route 104": "104号道路", "Grotte Granite": "石之洞窟",
    "Square Paisible": "互动广场", "Pré de Floraville": "花苑花田", "Tour Pokémon": "宝可梦塔",
    "Phare d'Oliville": "浅葱灯塔", "Sommet du Mont Mémoria": "送神山山顶", "Route 112": "112号道路",
    "Route 209": "209号道路", "Route 12-13": "12-13号道路", "Lac Colère": "愤怒之湖",
    "Route 110": "110号道路", "Route 114": "114号道路", "Route 120": "120号道路",
    "Route 124": "124号道路", "Route 216": "216号道路", "Route 217": "217号道路",
    "Tour Maîtrise": "精练之塔", "Cave Connecterre": "串连地洞", "Route Victoire": "冠军之路",
    "Palais Chaydeuvre": "巴尔法姆香殿",
  };

  function megaPlaceLabel(place) {
    if (language() === "en") return place;
    return MEGA_PLACE_NAMES[place] || place;
  }

  // 一颗石头的完整状态：库存 + 能用它的个体 + 来源。
  function megaGemReport(save, gem, mons) {
    const baseId = megaBaseId(gem);
    const baseName = baseId != null ? (species(baseId)?.n || String(baseId)) : gem.key;
    const rows = [false, true].map((shiny) => {
      const stone = megaStoneState(save, gem.key, shiny);
      // mega 形态本身（`mon.id === gem.mega`）说明这只已经 mega 过了，不算候选。
      const candidates = baseId == null ? [] : mons
        .filter((mon) => Number(mon.id) === baseId && Boolean(mon.shiny) === shiny)
        .map((mon) => ({ mon, blocked: megaBlockedReason(save, mon) }))
        .sort((a, b) => (a.blocked ? 1 : 0) - (b.blocked ? 1 : 0) || Number(b.mon.level || 0) - Number(a.mon.level || 0));
      const usable = candidates.filter((item) => !item.blocked);
      const megas = mons.filter((mon) => Number(mon.id) === Number(gem.mega) && Boolean(mon.shiny) === shiny);
      // 「有可用个体」和「有石头」是两件事，状态按这两件组合：
      //   可用 + 有石头 → 现在可 mega；可用 + 没石头 → 缺石头；
      //   有个体但全被拦 → 被拦（不管有没有石头，石头到手也 mega 不了）；
      //   没个体 + 有石头 → 有石头没个体；没个体 + 石头已用完 → 已 mega。
      let state = "none";
      if (usable.length) state = stone.ready > 0 ? "ready" : "need-gem";
      else if (candidates.length) state = "blocked";
      else if (stone.ready > 0) state = "no-mon";
      else if (stone.used > 0 || megas.length) state = "used";
      return { shiny, stone, candidates, usable, megas, state };
    });
    return {
      gem,
      baseId,
      baseName,
      rows,
      sources: (gem.sources || []).map((source) => ({ source, status: megaSourceStatus(save, gem, source) })),
    };
  }

  // ── 超级石掉落预测（只读推算）──────────────────────────────────────────
  // 规则照着当前游戏包（app.784c82c0ab）的 Mega / MegaChapters / 晶洞逐条核对：
  //   · 随机序列 = 游戏自己的 fixedRoll(tag, n, ch)：hash(`${since}:${id}|${tag}|${n}|${ch}`)。
  //     存档里的计数就是下一次判定的下标，所以能直接往后推。
  //   · 野外（mega.n[tag]，roll `gem:<tag>`）：ch0 命中 rate → ch1 在未集齐的同池石头里挑一颗
  //     → ch2 掷异色（< shinyFirst）。普通已有 → 下一颗必为异色；异色已有 → 下一颗必为普通。
  //   · 章节 mega 首领战（mega.r[key]，roll `mraid:<key>`）：ch0 骰首领是否异色（< chapter.shiny；
  //     `shiny` 写死的首领恒异色；普通石已持有也会恒异色），ch1 按掉率骰掉落；dry 保底
  //     `min(1, 基础 + max(0, dry+1-起点)*步长)`，掉成功清零、成色已持有则不记 dry。
  //   · 定点（mega.q[key]，roll `spot:<key>`）：ch0 命中 `min(1, 基础 + max(0, qd+1-起点)*步长)`，
  //     未命中 qd+1，命中后 qd 归零；命中后 ch1 掷异色；两次判定之间要隔 gap 场战斗（mega.qb）。
  //   · 至尊晶洞（under.opened[4]，roll `geode4`）：ch20 命中 rate → ch21 同池挑选 → ch22 异色。
  // 只为还有计数来源、且还没集齐的石头算；纯推算，不写存档、不发请求、不碰游戏函数。
  const MEGA_DROP_CAP = 6000;
  const MEGA_DROP_UNITS = ["场有效击败", "场首领战胜利", "次地点判定", "个至尊晶洞"];
  const MEGA_DROP_UNIT_EN = ["wild defeats", "boss wins", "spot checks", "tier-5 geodes"];

  function megaHash(text) {
    let a = 1779033703 ^ ((24348 << 16) | 41597);
    let b = 3144134277 ^ ((15337 << 16) | 49222);
    for (let i = 0; i < text.length; i += 1) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)) / 9007199254740992;
  }

  function megaRoll(save, tag, n, channel) {
    const since = save?.trainer?.since ?? "";
    const id = save?.trainer?.id ?? "";
    return megaHash(`${since}:${id}|${tag}|${n}|${channel}`);
  }

  function megaPredFound(save, key, shiny) {
    return megaStoneState(save, key, shiny).found;
  }

  // 把 DATA.mega.gems 的 sources 拆成四类计数来源；按需算一次、缓存。
  let megaDropModelCache = null;
  function megaDropModel() {
    if (megaDropModelCache) return megaDropModelCache;
    const wild = new Map();
    const spots = [];
    const chapters = [];
    const geodes = [];
    for (const gem of DATA.mega?.gems || []) {
      for (const source of gem.sources || []) {
        if (source.kind === "drop") {
          const tag = source.tag || gem.key;
          if (!wild.has(tag)) wild.set(tag, { tag, rate: Number(source.rate) || 0.01, gems: [] });
          wild.get(tag).gems.push(gem);
        } else if (source.kind === "spot") {
          spots.push({ key: gem.key, gem, source });
        } else if (source.kind === "chapter") {
          chapters.push({ key: gem.key, gem, source });
        } else if (source.kind === "geode") {
          geodes.push({ key: gem.key, gem, source });
        }
      }
    }
    megaDropModelCache = { wild: [...wild.values()], spots, chapters, geodes };
    return megaDropModelCache;
  }

  // 同池石头共用一串掷点（喷火龙 X/Y、三颗晶洞石）：按顺序扫，给每颗未集齐的石头记
  // 第一颗什么时候出、成色是什么；首颗是普通而缺异色的，继续扫到它的第二颗（必为异色）。
  // channel = 第一个掷点的通道号：野外 0/1/2；至尊晶洞 20/21/22（游戏 `geode4` 那组）
  function megaScanPool(save, { tag, rate, start, pool, shinyFirst, channel = 0 }) {
    const out = new Map();
    const stock = new Map();
    const open = new Set();
    const pendingShiny = new Set();
    for (const gem of pool) {
      const n = megaPredFound(save, gem.key, false);
      const s = megaPredFound(save, gem.key, true);
      stock.set(gem.key, { n, s });
      if (!(n && s)) open.add(gem.key);
    }
    if (!open.size) return out;
    const keys = pool.map((gem) => gem.key);
    for (let offset = 0; offset < MEGA_DROP_CAP && (open.size || pendingShiny.size); offset += 1) {
      const k = start + offset;
      if (megaRoll(save, tag, k, channel) >= rate) continue;
      // 游戏只从「还没集齐」的石头里挑（普通 + 异色都有 → 出池）
      const eligible = keys.filter((key) => !(stock.get(key).n && stock.get(key).s));
      if (!eligible.length) break;
      const pick = eligible[Math.min(eligible.length - 1, Math.floor(megaRoll(save, tag, k, channel + 1) * eligible.length))];
      const bal = stock.get(pick);
      const rolled = megaRoll(save, tag, k, channel + 2) < shinyFirst;
      const shiny = bal.n ? true : bal.s ? false : rolled;
      const res = out.get(pick);
      if (!res) {
        out.set(pick, { key: pick, left: offset + 1, shiny, shinyLeft: null });
        open.delete(pick);
        if (shiny) bal.s = true;
        else {
          bal.n = true;
          if (!bal.s) pendingShiny.add(pick);
        }
      } else {
        if (shiny) bal.s = true; else bal.n = true;
        if (res.shiny === false && res.shinyLeft == null && shiny) {
          res.shinyLeft = offset + 1;
          pendingShiny.delete(pick);
        }
      }
    }
    return out;
  }

  function megaPredictSpot(save, entry, shinyFirst, fresh) {
    const key = entry.key;
    let hasN = megaPredFound(save, key, false);
    let hasS = megaPredFound(save, key, true);
    if (hasN && hasS) return { status: "done" };
    const mega = save?.mega || {};
    const wait = mega.wait;
    if (wait && typeof wait === "object" && Object.prototype.hasOwnProperty.call(wait, key)) {
      return { status: "pending", pending: "wait", left: 0, shiny: Boolean(wait[key]) };
    }
    if (mega.spot && mega.spot.key === key) {
      return { status: "pending", pending: "spot", left: 0, shiny: Boolean(mega.spot.shiny) };
    }
    const base = Number(entry.source.rate ?? DATA.mega?.spotRate ?? 0.01);
    const gap = Number(entry.source.gap ?? DATA.mega?.spotGap ?? 15);
    // 冷却：mega.qb[key] 记的是上一次判定的战斗数；隔 gap 场战斗才允许下一次
    let cool = 0;
    const battles = Math.max(0, Math.floor(Number(save?.stats?.battles) || 0));
    const lastTry = Number(mega.qb?.[key]);
    if (Number.isFinite(lastTry) && battles >= lastTry && battles - lastTry < gap) cool = gap - (battles - lastTry);
    let q = Math.max(0, Math.floor(Number(mega.q?.[key]) || 0));
    const qdTable = mega.qd;
    // 游戏 we(key)：qd 缺省时，已持有任一成色 → 0，没持有 → q[key]（保底从 0 起算）
    let qd = qdTable && Object.prototype.hasOwnProperty.call(qdTable, key)
      ? Math.max(0, Math.floor(Number(qdTable[key]) || 0))
      : (hasN || hasS ? 0 : q);
    let first = null;
    for (let offset = 0; offset < MEGA_DROP_CAP; offset += 1) {
      const rate = Math.min(1, base + Math.max(0, qd + 1 - fresh.from) * fresh.step);
      const k = q;
      q += 1;
      if (megaRoll(save, "spot:" + key, k, 0) >= rate) { qd += 1; continue; }
      const shiny = hasN ? true : hasS ? false : megaRoll(save, "spot:" + key, k, 1) < shinyFirst;
      qd = 0;
      if (!first) {
        first = { left: offset + 1, shiny, shinyLeft: null };
        if (shiny) { hasS = true; return { status: "ready", ...first, cool }; }
        hasN = true;
        if (hasS) return { status: "ready", ...first, cool };
        continue; // 首颗是普通、异色还没到手：下一颗必为异色
      }
      if (shiny) { first.shinyLeft = offset + 1; return { status: "ready", ...first, cool }; }
    }
    return first ? { status: "ready", ...first, cool } : { status: "far", left: null, shiny: null, shinyLeft: null, cool };
  }

  function megaPredictChapter(save, entry, chapterCfg) {
    const key = entry.key;
    const src = entry.source || {};
    let hasN = megaPredFound(save, key, false);
    let hasS = megaPredFound(save, key, true);
    const fixedShiny = Boolean(src.shiny);
    // 固定异色的首领：异色石到手后它就不再出现（普通版拿不到），按已集齐算
    if ((hasN && hasS) || (fixedShiny && hasS)) return { status: "done" };
    const gemRate = Number(src.rate ?? chapterCfg.gem ?? 0.03);
    const bossShinyRate = Number(chapterCfg.shiny ?? 0.1);
    const pity = chapterCfg.pity || null;
    const usePity = Boolean(pity) && !src.fixedRate;
    let r = Math.max(0, Math.floor(Number(save?.mega?.r?.[key]) || 0));
    const dryTable = save?.mega?.dry;
    let dryN;
    let dryS;
    if (dryTable && dryTable[key] && typeof dryTable[key] === "object") {
      dryN = Math.max(0, Math.floor(Number(dryTable[key].n) || 0));
      dryS = Math.max(0, Math.floor(Number(dryTable[key].s) || 0));
    } else {
      dryN = r;
      dryS = Math.floor(r * bossShinyRate);
    }
    let first = null;
    for (let offset = 0; offset < MEGA_DROP_CAP; offset += 1) {
      const k = r;
      r += 1;
      const bossShiny = fixedShiny || hasN || megaRoll(save, "mraid:" + key, k, 0) < bossShinyRate;
      const flavorHeld = bossShiny ? hasS : hasN;
      let chance = gemRate;
      if (usePity) {
        const dry = bossShiny ? dryS : dryN;
        const from = bossShiny ? Number(pity.shinyFrom ?? 0) : Number(pity.from ?? 0);
        const step = bossShiny ? Number(pity.shinyStep ?? 0) : Number(pity.step ?? 0);
        chance = Math.min(1, gemRate + Math.max(0, dry + 1 - from) * step);
      }
      const drop = megaRoll(save, "mraid:" + key, k, 1) < chance;
      if (!drop) {
        // dry 只在「这种成色还没到手」时累计（已持有 → 游戏不给也不记）
        if (!flavorHeld) { if (bossShiny) dryS += 1; else dryN += 1; }
        continue;
      }
      if (flavorHeld) continue; // 掉了但给的是已持有的成色 → 游戏直接吞掉
      if (bossShiny) { dryS = 0; hasS = true; } else { dryN = 0; hasN = true; }
      if (!first) {
        first = { left: offset + 1, shiny: bossShiny, shinyLeft: null };
        if (bossShiny || hasS) return { status: "ready", ...first };
        continue; // 首颗普通、异色还没到手：普通已持有 → 之后的首领必为异色
      }
      if (bossShiny) { first.shinyLeft = offset + 1; return { status: "ready", ...first }; }
    }
    return first ? { status: "ready", ...first } : { status: "far", left: null, shiny: null, shinyLeft: null };
  }

  // 章节 mega 首领战的小时轮换（MEGA_CHAPTER.EVENT + WEATHER）：
  // `S(key, slot)` = 从 slot 往回数连续 `WEATHER.chance("mraid:"+key, slot) < EVENT` 的段长，奇数 = 开放。
  function megaWeatherChance(text) {
    let n = 2166136261;
    for (let i = 0; i < text.length; i += 1) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
    n ^= n >>> 16;
    n = Math.imul(n, 2246822507);
    n ^= n >>> 13;
    n = Math.imul(n, 3266489909);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }

  function megaBossSlotOpen(key, slot, event) {
    let run = 0;
    while (run < 16 && megaWeatherChance(`mraid:${key}|${slot - run}`) < event) run += 1;
    return run % 2 === 1;
  }

  function megaClockText(slot, slotMs) {
    const date = new Date(slot * slotMs);
    const pad = (value) => String(value).padStart(2, "0");
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function megaDurationText(ms) {
    const mins = Math.max(0, Math.round(ms / 60000));
    if (language() === "en") {
      if (mins < 60) return `${mins} min`;
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return m ? `${h} h ${m} min` : `${h} h`;
    }
    if (mins < 60) return `${mins} 分钟`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h} 小时 ${m} 分` : `${h} 小时`;
  }

  function megaRaidRotation(save, now = Date.now()) {
    const cfg = DATA.mega?.chapter || {};
    const event = Number(cfg.event ?? 0.075);
    const slotMs = Number(DATA.mega?.weatherSlotMs ?? 3_600_000);
    const curSlot = Math.floor(now / slotMs);
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    const startSlot = Math.floor(day.getTime() / slotMs);
    const slotsPerDay = Math.max(1, Math.round(86_400_000 / slotMs));
    const current = [];
    const upcoming = [];
    const items = [];
    let hidden = 0;
    for (const entry of megaDropModel().chapters) {
      const key = entry.key;
      if (megaPredFound(save, key, true)) { hidden += 1; continue; }
      const openSlots = [];
      for (let i = 0; i < slotsPerDay; i += 1) {
        if (megaBossSlotOpen(key, startSlot + i, event)) openSlots.push(i);
      }
      const groups = [];
      for (const i of openSlots) {
        const last = groups[groups.length - 1];
        if (last && i === last.end + 1) last.end = i;
        else groups.push({ start: i, end: i });
      }
      const slotLabel = (slot) => (slot >= startSlot + slotsPerDay ? "24:00" : megaClockText(slot, slotMs));
      const windows = groups.map((g) => `${megaClockText(startSlot + g.start, slotMs)}–${slotLabel(startSlot + g.end + 1)}`);
      const src = entry.source;
      const base = {
        key, name: entry.gem.name, chapter: src.chapter || "", when: src.when || "", windows, nowOpen: false,
      };
      if (megaBossSlotOpen(key, curSlot, event)) {
        let start = curSlot;
        while (start > curSlot - 24 && megaBossSlotOpen(key, start - 1, event)) start -= 1;
        let end = curSlot;
        while (end < curSlot + 24 && megaBossSlotOpen(key, end + 1, event)) end += 1;
        const endSlot = end + 1;
        current.push({
          ...base, nowOpen: true, endAt: endSlot * slotMs,
          endLabel: megaClockText(endSlot, slotMs), remaining: megaDurationText(endSlot * slotMs - now),
        });
      } else if (megaBossSlotOpen(key, curSlot + 1, event)) {
        let end = curSlot + 1;
        while (end < curSlot + 24 && megaBossSlotOpen(key, end + 1, event)) end += 1;
        const startAt = (curSlot + 1) * slotMs;
        upcoming.push({
          ...base, startAt, startLabel: megaClockText(curSlot + 1, slotMs),
          startsIn: megaDurationText(startAt - now), endLabel: megaClockText(end + 1, slotMs),
        });
      }
      items.push(base);
    }
    current.sort((a, b) => a.endAt - b.endAt);
    upcoming.sort((a, b) => a.startAt - b.startAt);
    return { current, upcoming, items, hidden };
  }

  let megaDropPredictCache = { sign: "", list: null };
  function megaDropPredictions(save) {
    const mega = save?.mega || {};
    const sign = JSON.stringify([
      save?.trainer?.since, save?.trainer?.id,
      mega.n, mega.q, mega.qb, mega.qd, mega.r, mega.dry, mega.wait, mega.spot,
      mega.g, mega.s, save?.under?.opened?.[4], save?.stats?.battles,
    ]);
    if (megaDropPredictCache.sign === sign) return megaDropPredictCache.list;
    const model = megaDropModel();
    const shinyFirst = Number(DATA.mega?.shinyFirst ?? 0.1);
    const chapterCfg = DATA.mega?.chapter || {};
    const spotFresh = DATA.mega?.spotFresh || { from: 30, step: 0.005 };
    const list = [];
    const push = (gem, fields) => list.push({
      key: gem.key, name: gem.name, base: megaBaseId(gem), gem, ...fields,
    });
    const pushPool = (kind, unit, gems, hits) => {
      for (const gem of gems) {
        const own = hits.get(gem.key);
        const done = megaPredFound(save, gem.key, false) && megaPredFound(save, gem.key, true);
        if (done) { push(gem, { kind, unit, status: "done" }); continue; }
        let firstOther = null;
        for (const [key, hit] of hits) {
          if (key === gem.key) continue;
          if (own && hit.left >= own.left) continue;
          if (firstOther && firstOther.left <= hit.left) continue;
          const other = gems.find((item) => item.key === key);
          firstOther = { name: other?.name || key, left: hit.left };
        }
        push(gem, {
          kind, unit,
          status: own ? "ready" : "far",
          left: own ? own.left : null,
          shiny: own ? own.shiny : null,
          shinyLeft: own ? own.shinyLeft : null,
          firstOther,
        });
      }
    };
    // 野外：按 tag 分池（喷火龙 X/Y 同池）
    for (const group of model.wild) {
      const hits = megaScanPool(save, {
        tag: "gem:" + group.tag, rate: group.rate,
        start: Math.max(0, Math.floor(Number(mega.n?.[group.tag]) || 0)),
        pool: group.gems, shinyFirst,
      });
      pushPool("wild", 0, group.gems, hits);
    }
    // 章节 mega 首领战
    for (const entry of model.chapters) {
      push(entry.gem, { kind: "chapter", unit: 1, ...megaPredictChapter(save, entry, chapterCfg) });
    }
    // 定点判定
    for (const entry of model.spots) {
      push(entry.gem, { kind: "spot", unit: 2, ...megaPredictSpot(save, entry, shinyFirst, spotFresh) });
    }
    // 至尊晶洞
    if (model.geodes.length) {
      const gems = model.geodes.map((entry) => entry.gem);
      const hits = megaScanPool(save, {
        tag: "geode4", rate: Number(model.geodes[0].source.rate ?? 0.1),
        start: Math.max(0, Math.floor(Number(save?.under?.opened?.[4]) || 0)),
        pool: gems, shinyFirst, channel: 20,
      });
      pushPool("geode", 3, gems, hits);
    }
    megaDropPredictCache = { sign, list };
    return list;
  }

  // ── 超级石面板的标注 / 筛选 / 剧情赠礼 / 自检（全只读）──────────────────
  // 黑猫那三件在这里补齐：每颗石头标注「去哪打、什么条件、还差什么」，可筛选，
  // 以及自检指纹（游戏包 + 存档关键字段 + 引擎健全性）。全部纯计算，事件挂在面板委托上。
  // 预测项的 kind（wild/chapter/spot/geode）跟 DATA 来源里的 kind（drop/chapter/spot/geode）
  // 不是一套字：野外掉落来源写作 `drop`，这里对一下名字。
  const MEGA_SOURCE_KIND = { wild: "drop", chapter: "chapter", spot: "spot", geode: "geode" };
  const MEGA_REGION_NAMES = {
    kanto: ["关都", "Kanto"], johto: ["城都", "Johto"], hoenn: ["丰缘", "Hoenn"],
    sinnoh: ["神奥", "Sinnoh"], unova: ["合众", "Unova"], kalos: ["卡洛斯", "Kalos"],
    under: ["地下晶洞", "Underground geode"],
  };

  function megaBi(zh, en) {
    return language() === "en" ? en : zh;
  }

  function megaRegionName(key) {
    return MEGA_REGION_NAMES[key]?.[language() === "en" ? 1 : 0] || key;
  }

  // `at` 的写法照游戏 `h()`：`"地区:地点"` 限地区，`"地点"` / `"地区:*"` 不限。
  function megaAtParts(at) {
    const text = String(at ?? "");
    const cut = text.indexOf(":");
    if (cut <= 0) return { region: null, place: text };
    return { region: text.slice(0, cut), place: text.slice(cut + 1) };
  }

  // 某个地点名出现在哪些章节里（`DATA.chapters[].steps[].sourceName` 是游戏里的法文原名）。
  function megaPlaceChapters(at, routeOnly = false) {
    const parsed = megaAtParts(at);
    return (DATA.chapters || []).filter((item) => (!parsed.region || item.region === parsed.region)
      && (item.steps || []).some((step) => step.sourceName === parsed.place
        && (!routeOnly || (step.kind === "route" && Number(step.wild || 0) > 0))));
  }

  // 一行标注说清「在哪打、什么时候打、还差什么条件」。纯计算，不碰 DOM。
  function megaDropFacts(save, item) {
    const unlocked = Number(save?.adv?.unlocked ?? -1);
    const kalosDone = typeof regionChampionDone === "function" ? Boolean(regionChampionDone(save, "kalos")) : false;
    const sources = item.gem?.sources || [];
    const source = sources.find((entry) => entry.kind === (MEGA_SOURCE_KIND[item.kind] || item.kind)) || null;
    const facts = { kalosDone, regions: [], places: [], when: source?.when || "", anyMap: false, locked: false, team: [], pending: item.status === "pending" };
    if (item.kind === "geode") {
      facts.regions = ["under"];
      facts.places.push({ text: megaBi("至尊晶洞开出（地下通道）", "From tier-5 geodes (underground)"), locked: false });
      return facts;
    }
    if (!source) return facts;
    if (item.kind === "wild" || item.kind === "spot") {
      const ats = item.kind === "spot" ? [source.at] : (source.at && source.at.length ? source.at : []);
      if (!ats.length) {
        facts.anyMap = true;
        facts.places.push({ text: megaBi("未限定专属地图（任意野外战斗都可能掉）", "Any map — not tied to one location"), locked: false });
      }
      for (const at of ats) {
        const parsed = megaAtParts(at);
        const chapters = megaPlaceChapters(at, item.kind === "wild");
        const places = chapters.length ? chapters : [{ index: null, name: "", region: parsed.region }];
        for (const chapterItem of places) {
          const region = chapterItem.region || parsed.region;
          if (region) facts.regions.push(region);
          const locked = chapterItem.index != null && chapterItem.index > unlocked;
          if (locked) facts.locked = true;
          const head = [region ? megaRegionName(region) : "", chapterItem.name || "", megaPlaceLabel(parsed.place)].filter(Boolean).join(" · ");
          facts.places.push({ text: head, locked, chapterIndex: chapterItem.index });
        }
      }
      if (item.kind === "spot") {
        facts.team = (source.team || []).map((id) => species(id)?.n || String(id));
      }
    } else if (item.kind === "chapter") {
      if (source.region) facts.regions.push(source.region);
      const locked = Number(source.chapterIndex) > unlocked;
      facts.locked = locked;
      const places = (source.at || []).map(megaPlaceLabel).join(" / ");
      facts.places.push({
        text: [megaRegionName(source.region), source.chapter, places].filter(Boolean).join(" · "),
        locked,
        chapterIndex: source.chapterIndex,
      });
    }
    return facts;
  }

  const MEGA_FILTER_VALUES = {
    region: ["all", "kanto", "johto", "hoenn", "sinnoh", "unova", "kalos", "under"],
    kind: ["all", "wild", "chapter", "spot", "geode"],
    dist: ["all", "near", "mid", "far"],
    variant: ["all", "normal", "shiny"],
  };

  function megaFilterOf() {
    const raw = (typeof settings === "object" && settings && settings.megaFilter) || {};
    const out = { q: "" };
    for (const [key, allowed] of Object.entries(MEGA_FILTER_VALUES)) {
      out[key] = allowed.includes(raw[key]) ? raw[key] : "all";
    }
    out.q = String(raw.q || "").slice(0, 40);
    return out;
  }

  function megaDistBucket(left) {
    if (left == null) return "far";
    if (left <= 20) return "near";
    if (left <= 80) return "mid";
    return "far";
  }

  function megaFilterMatch(item, filter, facts = null) {
    if (!filter) return true;
    if (filter.kind !== "all" && item.kind !== filter.kind) return false;
    if (filter.region !== "all") {
      if (filter.region === "under") {
        if (item.kind !== "geode") return false;
      } else {
        const regions = facts?.regions || [];
        // 没限定地图的野外掉落（不限 `at`）任何地区都能掉，不按地区过滤掉。
        if (regions.length && !regions.includes(filter.region)) return false;
      }
    }
    if (filter.dist !== "all" && megaDistBucket(item.left) !== filter.dist) return false;
    if (filter.variant !== "all") {
      if (filter.variant === "normal" && item.shiny !== false) return false;
      if (filter.variant === "shiny" && item.shiny !== true) return false;
    }
    const query = String(filter.q || "").trim().toLowerCase();
    if (query && !`${item.name || ""} ${item.key || ""}`.toLowerCase().includes(query)) return false;
    return true;
  }

  function megaDropCardHtml(save, filter = megaFilterOf()) {
    const all = megaDropPredictions(save).filter((item) => item.status !== "done");
    const order = { pending: 0, ready: 1, far: 2 };
    all.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3)
      || (a.left ?? 1e9) - (b.left ?? 1e9)
      || a.name.localeCompare(b.name, "zh"));
    const enriched = all.map((item) => ({ item, facts: megaDropFacts(save, item) }));
    const visible = enriched.filter(({ item, facts }) => megaFilterMatch(item, filter, facts));
    const near = visible.filter(({ item }) => item.left != null && item.left <= 20).length;
    const units = language() === "en" ? MEGA_DROP_UNIT_EN : MEGA_DROP_UNITS;
    const kindKeys = { wild: "megaDropKindWild", chapter: "megaDropKindChapter", spot: "megaDropKindSpot", geode: "megaDropKindGeode" };
    const fill = (key, values) => Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));
    const chip = (group, value, label) => `<button type="button" class="pca-chip${filter[group] === value ? " on" : ""}" data-mega-filter="${group}" data-value="${value}">${escapeHtml(label)}</button>`;
    const filtersHtml = `<div class="pca-mega-filters">
        <div class="pca-chip-row"><span class="pca-chip-lab">${megaBi("地区", "Region")}</span>${MEGA_FILTER_VALUES.region.map((key) => chip("region", key, key === "all" ? megaBi("全部地区", "All regions") : megaRegionName(key))).join("")}</div>
        <div class="pca-chip-row"><span class="pca-chip-lab">${megaBi("来源", "Source")}</span>${chip("kind", "all", megaBi("全部来源", "All sources"))}${chip("kind", "wild", megaBi("野外", "Wild"))}${chip("kind", "chapter", megaBi("章节首领", "Chapter boss"))}${chip("kind", "spot", megaBi("定点", "Fixed spot"))}${chip("kind", "geode", megaBi("晶洞", "Geode"))}</div>
        <div class="pca-chip-row"><span class="pca-chip-lab">${megaBi("远近", "Distance")}</span>${chip("dist", "all", megaBi("全部远近", "Any distance"))}${chip("dist", "near", megaBi("很近 ≤20", "Close ≤20"))}${chip("dist", "mid", megaBi("中等 21–80", "Mid 21–80"))}${chip("dist", "far", megaBi("较远 >80", "Far >80"))}</div>
        <div class="pca-chip-row"><span class="pca-chip-lab">${megaBi("成色", "Variant")}</span>${chip("variant", "all", megaBi("普通+异色", "Normal + shiny"))}${chip("variant", "normal", megaBi("下一颗普通", "Next normal"))}${chip("variant", "shiny", megaBi("下一颗异色", "Next shiny"))}</div>
        <div class="pca-row"><input type="search" id="pca-mega-search" class="pca-input pca-grow pca-mega-search" placeholder="${escapeHtml(megaBi("搜索石头名，如 喷火龙 / 耿鬼", "Search a stone name…"))}" value="${escapeHtml(filter.q)}"></div>
        <div class="pca-note" data-mega-count="1">${escapeHtml(megaBi(`共 ${visible.length} 项 · 很近 ${near} 项（未集齐 ${all.length} 项）`, `${visible.length} shown · ${near} close (${all.length} uncollected)`))}</div>
      </div>`;
    const kalosNote = megaBi(
      `解锁条件：通关卡洛斯联盟后，野外掉落 / 章节首领 / 定点判定才会触发（当前：${megaDropFacts(save, { kind: "geode", gem: {} }).kalosDone ? "已通关" : "还没通关"}）。`,
      `Unlock: wild drops / chapter bosses / fixed spots only trigger after the Kalos League is cleared (now: ${megaDropFacts(save, { kind: "geode", gem: {} }).kalosDone ? "cleared" : "not yet"}).`,
    );
    const rows = visible.map(({ item, facts }) => {
      let badge = "";
      let line = "";
      if (item.status === "pending") {
        badge = t(item.pending === "wait" ? "megaDropPendingWait" : "megaDropPendingSpot");
        line = t(item.shiny ? "megaDropNextShiny" : "megaDropNextNormal");
      } else if (item.status === "far") {
        badge = t("megaDropFar");
      } else {
        badge = t(item.shiny ? "megaDropNextShiny" : "megaDropNextNormal");
        const parts = [fill("megaDropLeft", { n: String(item.left), unit: units[item.unit] })];
        if (item.shinyLeft != null) parts.push(fill("megaDropShinyLeft", { n: String(item.shinyLeft), unit: units[item.unit] }));
        if (item.firstOther) parts.push(fill("megaDropOther", { name: item.firstOther.name, n: String(item.firstOther.left), unit: units[item.unit] }));
        line = parts.join(" · ");
      }
      if (item.cool > 0) line = line ? `${line} · ${fill("megaDropCool", { n: String(item.cool) })}` : fill("megaDropCool", { n: String(item.cool) });
      const where = item.kind === "chapter" && item.chapter ? ` · ${item.chapter}` : "";
      const tags = facts.places.slice(0, 3).map((place) => `<span class="pca-mega-loc${place.locked ? " locked" : ""}">${escapeHtml(place.text)}${place.locked ? escapeHtml(megaBi("（还没打到）", " (not reached)")) : ""}</span>`);
      if (facts.places.length > 3) tags.push(`<span class="pca-mega-loc">+${facts.places.length - 3}</span>`);
      const conds = [];
      if (facts.when) conds.push(megaBi(`限${megaWhenLabel(facts.when)}`, `${megaWhenLabel(facts.when)} only`));
      if (facts.team.length) conds.push(megaBi(`队伍要有 ${facts.team.join(" + ")}`, `Team needs ${facts.team.join(" + ")}`));
      if (item.kind !== "geode" && !facts.kalosDone) conds.push(megaBi("要先通关卡洛斯联盟", "Clear the Kalos League first"));
      if (facts.pending) conds.push(megaBi("已在游戏里触发，去那里领取", "Already triggered in-game — pick it up there"));
      const factsHtml = `<div class="pca-mega-where">${tags.join("")}${conds.length ? `<span class="pca-mega-cond">${escapeHtml(conds.join(" · "))}</span>` : ""}</div>`;
      return `<div class="pca-mega-item"><div class="pca-mega-head"><b>${escapeHtml(item.name)}</b><span class="pca-mega-gem">${escapeHtml(t(kindKeys[item.kind]))}${escapeHtml(where)}</span><span class="pca-mega-state gap">${escapeHtml(badge)}</span></div>${line ? `<div class="pca-mega-detail">${escapeHtml(line)}</div>` : ""}${factsHtml}</div>`;
    }).join("");
    return `<div class="pca-card"><h4>${t("megaDropTitle")}</h4>
      <div class="pca-note">${t("megaDropNote")}</div>
      <div class="pca-note">${escapeHtml(kalosNote)}</div>
      ${filtersHtml}
      <div class="pca-mega-list">${rows || `<div class="pca-note">${escapeHtml(all.length ? megaBi("没有符合条件的石头", "No stones match these filters") : t("megaDropEmpty"))}</div>`}</div>
    </div>`;
  }

  // 剧情赠礼：卡洛斯篇剧情里直接给的超级石（不用刷）。`lab` 是布拉塔诺博士按初始宝可梦给的，
  // `story` 是三颗剧情固定赠礼（`gem-lucario` / `gem-mawile` / `gem-tyranitar`）。
  function megaGiftCardHtml(save) {
    const unlocked = Number(save?.adv?.unlocked ?? -1);
    const gifts = save?.adv?.gifts || {};
    const rows = [];
    for (const gem of DATA.mega?.gems || []) {
      for (const source of gem.sources || []) {
        if (source.kind !== "story" && source.kind !== "lab") continue;
        const claimed = Boolean(gifts[source.gift]);
        const locked = !claimed && source.kind === "story" && Number(source.chapterIndex) > unlocked;
        const status = megaSourceStatus(save, gem, source);
        const tag = claimed ? { cls: "done", text: megaBi("已领", "Claimed") }
          : status.ready ? { cls: "ready", text: megaBi("可领", "Ready") }
            : { cls: "warn", text: locked ? megaBi("还没打到", "Not reached") : megaBi("条件未满足", "Not yet") };
        const where = source.kind === "story"
          ? `${source.chapter} · ${megaPlaceLabel(source.sourcePlace || source.place)}`
          : megaBi("密阿雷市 · 布拉塔诺博士的实验室", "Lumiose City · Prof. Sycamore's lab");
        rows.push(`<div class="pca-mega-source${locked ? " pca-mega-locked" : ""}"><b>${escapeHtml(gem.name)}</b> <span class="pca-mega-state ${tag.cls}">${escapeHtml(tag.text)}</span> · ${escapeHtml(where)} · ${escapeHtml(status.text)}</div>`);
      }
    }
    return `<div class="pca-card"><h4>${escapeHtml(megaBi("剧情赠礼提示", "Story gift hints"))}</h4>
      <div class="pca-note">${escapeHtml(megaBi("卡洛斯篇剧情里直接给的超级石（不用刷）。领没领过看存档 adv.gifts；初始宝可梦决定实验室那几颗给什么。", "Mega stones handed out by the Kalos story itself. Claim state comes from adv.gifts; the starter decides what the lab gives."))}</div>
      ${rows.join("") || `<div class="pca-note">—</div>`}
    </div>`;
  }

  // 自检指纹：游戏脚本名 vs 数据包 + 存档关键字段 + 预测引擎能不能算出有效数字。
  // 只能发现「包变了 / 字段没了 / 算不出来」，不能证明随机规则没改。
  function megaFingerprintReport(save, build = "unknown") {
    const items = [];
    const expected = String(DATA.appBuild || "");
    const got = String(build || "unknown");
    const compatible = typeof COMPATIBLE_APP_BUILDS !== "undefined" && COMPATIBLE_APP_BUILDS.has
      ? COMPATIBLE_APP_BUILDS.has(got)
      : got === expected;
    if (got === "unknown") {
      items.push({ level: "warn", title: megaBi("没识别到游戏脚本文件名", "Game script name not detected"), detail: megaBi("可能不在游戏页，或游戏改了加载方式；没法做版本指纹比对。", "Not on the game page, or the loader changed; no fingerprint to compare.") });
    } else if (got === expected) {
      items.push({ level: "pass", title: megaBi("资源版本与数据一致", "Resource build matches the bundled data"), detail: `app.${got}.js · DATA.appBuild ${expected}` });
    } else if (compatible) {
      items.push({ level: "warn", title: megaBi("资源版本与数据不同（已知兼容包）", "Known compatible build, differs from bundled data"), detail: `app.${got}.js（数据基于 app.${expected}.js）` });
    } else {
      items.push({ level: "warn", title: megaBi("检测到没核对过的游戏版本", "Unverified game build"), detail: `app.${got}.js（数据基于 app.${expected}.js）；随机规则可能已变，预测要重新核对` });
    }
    if (!save) {
      items.push({ level: "fail", title: megaBi("没读到存档", "No save read"), detail: megaBi("进游戏后再看，或刷新页面。", "Enter the game and refresh.") });
    } else {
      const trainer = save.trainer || {};
      items.push(trainer.since == null || trainer.id == null
        ? { level: "warn", title: megaBi("训练师标识缺失", "Trainer identity missing"), detail: "trainer.since / trainer.id" }
        : { level: "pass", title: megaBi("训练师标识存在", "Trainer identity present"), detail: `since=${String(trainer.since).slice(0, 16)} id=${String(trainer.id).slice(0, 24)}` });
      const m = save.mega || {};
      const checks = [
        ["mega.n", m.n], ["mega.r", m.r], ["mega.q", m.q], ["mega.g", m.g], ["mega.s", m.s],
        ["stats.battles", save.stats?.battles], ["under.opened[4]", save.under?.opened?.[4]],
      ];
      const missing = checks.filter(([, value]) => value == null).map(([name]) => name);
      items.push(missing.length
        ? { level: "warn", title: megaBi("部分计数器还没写入", "Some counters not initialised yet"), detail: `${missing.join("、")}${megaBi("（游戏首次触发后才写，按 0 起算）", " (0 until first triggered)")}` }
        : { level: "pass", title: megaBi("关键计数器字段齐全", "All key counters present"), detail: "mega.n / r / q / g / s · stats.battles · under.opened[4]" });
    }
    try {
      const rows = megaDropPredictions(save);
      const bad = rows.filter((row) => row.left != null && (typeof row.left !== "number" || Number.isNaN(row.left)));
      if (!rows.length) {
        items.push({ level: "fail", title: megaBi("没有生成预测项", "No predictions produced"), detail: "DATA.mega / 预测引擎异常" });
      } else if (bad.length) {
        items.push({ level: "fail", title: megaBi("部分结果不是有效数字", "Non-numeric prediction results"), detail: bad.slice(0, 4).map((row) => row.name || row.key).join("、") });
      } else {
        const pending = rows.filter((row) => row.status === "pending").length;
        items.push({ level: "pass", title: megaBi("预测引擎可正常计算", "Prediction engine runs"), detail: megaBi(`共 ${rows.length} 项${pending ? `，其中 ${pending} 项等待结算` : ""}`, `${rows.length} entries${pending ? `, ${pending} pending` : ""}`) });
      }
    } catch (error) {
      items.push({ level: "fail", title: megaBi("预测引擎报错", "Prediction engine threw"), detail: String(error?.message || error) });
    }
    return { ok: items.every((item) => item.level === "pass"), items };
  }

  function megaFingerprintHtml(save, build = "unknown") {
    let report = null;
    try {
      report = megaFingerprintReport(save, build);
    } catch (error) {
      report = { ok: false, items: [{ level: "fail", title: megaBi("自检没跑起来", "Self-check failed to run"), detail: String(error?.message || error) }] };
    }
    const icon = { pass: "✓", warn: "!", fail: "×" };
    const rows = report.items.map((item) => `<div class="pca-fp-item ${item.level}"><span class="pca-fp-ic">${icon[item.level] || "·"}</span><span><b>${escapeHtml(item.title)}</b>${item.detail ? ` <span class="pca-note">${escapeHtml(item.detail)}</span>` : ""}</span></div>`).join("");
    return `<details class="pca-card pca-mega-fp"><summary>${escapeHtml(megaBi("版本与数据自检", "Version & data self-check"))}</summary>
      <div class="pca-note">${escapeHtml(megaBi("只读本地存档与游戏脚本名，不联网。只能发现游戏包换了、字段缺失或算不出来；不能证明游戏内部随机规则没被改。", "Reads the local save and script name only. It can spot a changed build, missing fields or broken maths — not a changed RNG rule."))}</div>
      ${rows}
    </details>`;
  }

  function megaRaidCardHtml(save) {
    const rotation = megaRaidRotation(save);
    const fill = (key, values) => Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));
    const won = (item) => (item.when ? ` · ${fill("megaRaidWeather", { when: megaWhenLabel(item.when) })}` : "");
    const parts = [];
    if (rotation.current.length) {
      parts.push(`<div class="pca-mega-gem">${escapeHtml(t("megaRaidNow"))}</div>`);
      for (const item of rotation.current) {
        parts.push(`<div class="pca-mega-source"><b>${escapeHtml(item.name)}</b> · ${escapeHtml(item.chapter)}${escapeHtml(won(item))} · ${escapeHtml(fill("megaRaidUntil", { time: item.endLabel, left: item.remaining }))}</div>`);
      }
    }
    if (rotation.upcoming.length) {
      parts.push(`<div class="pca-mega-gem">${escapeHtml(t("megaRaidUpcoming"))}</div>`);
      for (const item of rotation.upcoming) {
        parts.push(`<div class="pca-mega-source"><b>${escapeHtml(item.name)}</b> · ${escapeHtml(item.chapter)}${escapeHtml(won(item))} · ${escapeHtml(fill("megaRaidStarts", { time: item.startLabel, left: item.startsIn }))}</div>`);
      }
    }
    if (!rotation.current.length && !rotation.upcoming.length) {
      parts.push(`<div class="pca-note">${t("megaRaidEmpty")}</div>`);
    }
    if (rotation.items.length) {
      const lines = rotation.items.map((item) => `<div class="pca-mega-source"><b>${escapeHtml(item.name)}</b> · ${escapeHtml(item.windows.join("、") || "—")}</div>`).join("");
      parts.push(`<details><summary class="pca-mega-gem">${escapeHtml(fill("megaRaidToday", { n: String(rotation.items.length) }))}</summary>${lines}</details>`);
    }
    if (rotation.hidden) parts.push(`<div class="pca-note">${escapeHtml(fill("megaRaidHidden", { n: String(rotation.hidden) }))}</div>`);
    return `<div class="pca-card"><h4>${t("megaRaidTitle")}</h4>
      <div class="pca-note">${t("megaRaidNote")}</div>
      ${parts.join("")}
    </div>`;
  }

  function megaPanelHtml(save, filter = megaFilterOf(), build = null) {
    const scriptBuild = build != null ? build : (typeof gameBuild === "function" ? gameBuild() : "unknown");
    const control = `<div class="pca-card pca-mega-run"><h4>${escapeHtml(megaBi("收集超级石（自动）", "Collect Mega Stones (auto)"))}</h4>
      <div class="pca-row"><button type="button" class="pca-btn primary pca-grow" data-act="start-mega">${escapeHtml(megaBi("开始收集超级石", "Start collecting"))}</button><button type="button" class="pca-btn pca-grow" data-act="pause">${escapeHtml(t("pauseResume"))}</button><button type="button" class="pca-btn danger" data-act="stop">${escapeHtml(t("stop"))}</button></div>
      <div class="pca-note">${escapeHtml(megaBi("自动去刷还没拿到的超级石（野外掉落 / 章节首领战 / 定点判定），拿到一颗就自动换下一颗；天气、昼夜、首领窗口没对上时原地等，不白打。每天的活动任务仍然先做。至尊晶洞那 3 颗要自己去地下开。", "Farms the Mega Stones you still lack (wild drops / chapter bosses / fixed spots) and moves on to the next one as soon as it drops. Waits out weather, daytime and boss windows instead of wasting battles. Daily tasks still come first. The three geode stones must be opened underground yourself."))}</div>
    </div>`;
    if (!save) return `${control}<div class="pca-note">${t("megaNoSave")}</div>`;
    const mons = megaOwnedMons(save);
    const reports = (DATA.mega?.gems || []).map((gem) => megaGemReport(save, gem, mons));
    const opal = Object.entries(save?.under?.gems || {})
      .filter(([key, count]) => String(key).split(":")[1] === String(DATA.mega?.opalTier ?? 4) && Number(count) > 0)
      .map(([key, count]) => ({ type: String(key).split(":")[0], count: Number(count) }))
      .sort((a, b) => b.count - a.count);
    const opalTotal = opal.reduce((sum, item) => sum + item.count, 0);
    const kalosDone = regionChampionDone(save, "kalos");

    const order = { ready: 0, blocked: 1, "need-gem": 2, "no-mon": 3, used: 4, none: 5 };
    const rows = [];
    for (const report of reports) {
      for (const row of report.rows) {
        if (row.state === "none") continue;
        rows.push({ report, row });
      }
    }
    rows.sort((a, b) => order[a.row.state] - order[b.row.state]
      || a.report.baseName.localeCompare(b.report.baseName));

    const badge = (state) => ({
      ready: `<span class="pca-mega-state ready">${t("megaStateReady")}</span>`,
      blocked: `<span class="pca-mega-state warn">${t("megaStateBlocked")}</span>`,
      "need-gem": `<span class="pca-mega-state gap">${t("megaStateNeedGem")}</span>`,
      "no-mon": `<span class="pca-mega-state gap">${t("megaStateNoMon")}</span>`,
      used: `<span class="pca-mega-state done">${t("megaStateUsed")}</span>`,
    }[state] || "");

    const detail = (row) => {
      const parts = [];
      if (row.stone.ready || row.stone.used) {
        parts.push(t("megaStock").replace("{ready}", String(row.stone.ready)).replace("{used}", String(row.stone.used)));
      }
      if (row.usable.length) {
        const top = row.usable[0].mon;
        const label = row.stone.ready > 0 ? "megaCanUse" : "megaHasMon";
        parts.push(t(label)
          .replace("{name}", species(top.id)?.n || String(top.id))
          .replace("{lv}", String(top.level || 0))
          .replace("{n}", String(row.usable.length)));
      }
      const blocked = row.candidates.filter((item) => item.blocked);
      for (const item of blocked) {
        const label = MEGA_BLOCK_LABELS[item.blocked]?.[language() === "en" ? 1 : 0] || item.blocked;
        parts.push(`${species(item.mon.id)?.n || item.mon.id}${language() === "en" ? " — " : "："}${label}`);
      }
      if (row.megas.length) {
        parts.push(t("megaAlready").replace("{n}", String(row.megas.length)));
      }
      return parts.join(" · ");
    };

    const sourceLines = (report, row) => report.sources.map(({ source, status }) => {
      const cls = status.ready ? "" : " pca-mega-locked";
      return `<div class="pca-mega-source${cls}">${escapeHtml(status.text)}</div>`;
    }).join("");

    const list = rows.length
      ? rows.map(({ report, row }) => `<div class="pca-mega-item ${row.state}">
          <div class="pca-mega-head"><b>${escapeHtml(report.baseName)}</b>${row.shiny ? `<span class="pca-mega-shiny">${t("megaShiny")}</span>` : ""}${badge(row.state)}</div>
          <div class="pca-mega-gem">${escapeHtml(report.gem.name)}</div>
          <div class="pca-mega-detail">${escapeHtml(detail(row))}</div>
          ${row.state === "need-gem" || row.state === "no-mon" ? sourceLines(report, row) : ""}
        </div>`).join("")
      : `<div class="pca-note">${t("megaEmpty")}</div>`;

    const legend = (DATA.mega?.legendForms || []).map((form) => {
      // 用 species 里的全名（「超梦 (Méga X)」），比单拿形态名靠谱 —— 语言包里没有 "Méga X" 的翻译。
      const full = species(form.id)?.n || `${species(form.base)?.n || form.base} (${form.name})`;
      return `<div class="pca-mega-source pca-mega-locked">${escapeHtml(full)} — ${t("megaNoStone")}</div>`;
    }).join("");

    const opalHtml = opalTotal
      ? opal.map((item) => `<div class="pca-mega-source">${escapeHtml(item.type)} ×${item.count}</div>`).join("")
      : `<div class="pca-note">${t("megaNoOpal")}</div>`;

    return `${control}
    <div class="pca-card"><h4>${t("megaTitle")}</h4>
      <div class="pca-note">${t("megaNote")}</div>
      <div class="pca-note">${kalosDone ? t("megaKalosDone") : t("megaKalosLocked")}</div>
      <div class="pca-mega-list">${list}</div>
    </div>
    ${megaDropCardHtml(save, filter)}
    ${megaRaidCardHtml(save)}
    ${megaGiftCardHtml(save)}
    ${megaFingerprintHtml(save, scriptBuild)}
    <div class="pca-card"><h4>${t("megaOpalTitle")}</h4>
      <div class="pca-note">${t("megaOpalNote").replace("{n}", String(opalTotal))}</div>
      ${opalHtml}
    </div>
    <div class="pca-card"><h4>${t("megaLegendTitle")}</h4>
      <div class="pca-note">${t("megaLegendNote")}</div>
      ${legend}
    </div>`;
  }

  function renderMegaPanel() {
    const holder = document.getElementById("pca-mega-body");
    if (!holder) return;
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    // 搜索框每敲一个字都会重绘；记住焦点和光标位置，重绘后接回去，不然打不了第二个字。
    const active = document.activeElement;
    const typing = active?.id === "pca-mega-search";
    const caret = typing ? active.selectionStart : null;
    const html = megaPanelHtml(save, megaFilterOf());
    if (holder.dataset.signature === html) return;
    holder.dataset.signature = html;
    holder.innerHTML = html;
    if (typing) {
      const input = document.getElementById("pca-mega-search");
      if (input) {
        input.focus();
        if (caret != null) {
          try { input.setSelectionRange(caret, caret); } catch { /* search inputs may not support selection in old browsers */ }
        }
      }
    }
  }

  // ── 升星宝石缺口（只读）────────────────────────────────────────────────
  // 数据来自 DATA.rank（构建期按游戏的 tierIndex 算法算好每只宝可梦的宝石档位）。
  // 规则（照游戏地下模块的 rankOf / rankSplit / rankUp / fuseTo 逐条核过）：
  //   · 升到第 N 星要 N 颗，升满 ★5 共 1+2+3+4+5 = 15 颗
  //   · 能用哪些 key 由物种决定：`{属性}:{档位}`，双属性两条路；档位 5（supreme）压成 4（蛋白石）
  //   · 合成：同属性 3 换 1 往上一档，`档位+1 <= GEM_FUSE_TOP(2)` —— **传说宝石合不出来**，最高合到稀有
  //   · 升星要求：个体直接在盒子里（寄养 / 探险队 / 交换中都不行）+ 等级 100
  //   · 升星后等级回 5 级（`Object.assign(mon, { rank, level: 5, xp: 0 })`）
  //   · 有 mega 形态但不是 supreme 的个体升过星会被 r0 迁移清零并退蛋白石 —— 面板直接标出来
  const RANK_TIER_LABELS = ["普通", "少见", "稀有", "传说", "蛋白石"];

  function rankGemTier(key) { return Math.max(0, Number(String(key).split(":")[1]) || 0); }
  function rankGemType(key) { return String(key).split(":")[0]; }

  function rankKeysOf(id) { return DATA.rank?.keys?.[String(id)] || []; }

  // 从当前星级升到目标星级一共要几颗
  function rankNeed(rank, target) {
    const from = Math.max(0, Math.floor(Number(rank) || 0));
    const to = Math.min(DATA.rank?.max ?? 5, Math.floor(Number(target) || 0));
    let need = 0;
    for (let next = from + 1; next <= to; next += 1) need += next;
    return need;
  }

  function rankFuseCost(tier) {
    const fuse = DATA.rank?.fuse || {};
    return tier === 3 ? (fuse.costMega ?? 5) : (fuse.cost ?? 3);
  }

  // 同属性往目标档位折算：每层 3 换 1，且下一档不能超过 GEM_FUSE_TOP。
  // 目标档位比可合成上限还高（传说档 / 蛋白石）时只能靠直接持有 —— 合不出来。
  // `reserved` 是同一 key 上被别的目标直接占用的数量 —— 只折「用剩的」。
  function rankFusePool(gems, type, tier, reserved = {}) {
    const fuseTop = DATA.rank?.fuse?.top ?? 2;
    const direct = Math.max(0, (Number(gems[`${type}:${tier}`]) || 0) - (Number(reserved[`${type}:${tier}`]) || 0));
    if (tier > fuseTop) return direct;
    let carry = 0;
    for (let level = 0; level < tier; level += 1) {
      if (level + 1 > fuseTop) break;
      const key = `${type}:${level}`;
      const free = Math.max(0, (Number(gems[key]) || 0) - (Number(reserved[key]) || 0));
      carry = Math.floor((carry + free) / rankFuseCost(level));
    }
    return direct + carry;
  }

  // 一只个体升到目标星级要多少、现在有多少、还缺多少、能不能靠合成补上。
  function rankPlan(save, mon, target, reserved = {}) {
    const gems = save?.under?.gems || {};
    const keys = rankKeysOf(mon?.id);
    const need = rankNeed(mon?.rank, target);
    const direct = keys.map((key) => ({
      key,
      tier: rankGemTier(key),
      have: Math.max(0, Number(gems[key]) || 0),
    }));
    // 每条属性路各自能凑出多少（直接持有 + 低阶折算），取最优的那条
    const routes = [...new Set(keys.map(rankGemType))].map((type) => {
      const tier = rankGemTier(keys.find((key) => rankGemType(key) === type));
      const own = Math.max(0, Number(gems[`${type}:${tier}`]) || 0);
      const pool = rankFusePool(gems, type, tier, reserved);
      const synthesizable = Math.max(0, pool - own);
      return { type, tier, own, pool, synthesizable };
    }).sort((a, b) => b.pool - a.pool || a.tier - b.tier);
    const best = routes[0] || null;
    const have = best ? Math.min(best.pool, need) : 0;
    const missing = Math.max(0, need - have);
    return { need, have, missing, routes, best, direct };
  }

  // 为什么现在不能升星（照 rankOf 的 why 顺序），外加 mega 互斥的警告。
  function rankWhy(save, mon) {
    if (!mon) return "missing";
    const max = DATA.rank?.max ?? 5;
    if ((Math.floor(Number(mon.rank) || 0)) >= max) return "max";
    const inBox = (save?.mons || []).some((item) => String(item?.uid) === String(mon.uid));
    if (!inBox) return "not-in-box";
    if ((Number(mon.level) || 0) < (DATA.rank?.maxLevel ?? 100)) return "level";
    const isSupreme = (DATA.rank?.supreme || []).includes(Number(mon.id));
    if (!isSupreme && rankMegaFormIds().has(Number(mon.id))) return "mega";
    return "";
  }

  // 有 mega 形态的图鉴号（42 颗石头 + 8 个没石头的传说 mega）
  let rankMegaCache = null;
  function rankMegaFormIds() {
    if (!rankMegaCache) {
      rankMegaCache = new Set([
        ...(DATA.mega?.gems || []).map((gem) => Number(gem.mega)),
        ...(DATA.mega?.legendForms || []).map((form) => Number(form.id)),
      ]);
    }
    return rankMegaCache;
  }

  const RANK_WHY_LABELS = {
    max: ["已经满档了", "Already at max rank"],
    "not-in-box": ["不在盒子里（寄养 / 探险队 / 交换中都要先放回去）", "Not in the PC box (take it back from the daycare / expedition / trade)"],
    level: ["要先练到 100 级", "Needs level 100 first"],
    mega: ["有 mega 形态但不是 supreme：升过星会被清零并退蛋白石，而且升星后 mega 不了", "Has a mega form but is not supreme: a rank gets wiped (opals refunded) and a ranked Pokémon cannot mega"],
  };

  function rankCandidates(save) {
    return megaOwnedMons(save).filter((mon) => mon && Number(mon.id) > 0);
  }

  function rankPanelHtml(save, options = {}) {
    if (!save) return `<div class="pca-note">${t("rankNoSave")}</div>`;
    const target = Math.min(DATA.rank?.max ?? 5, Math.max(1, Math.floor(Number(options.target) || 5)));
    const showAll = Boolean(options.showAll);
    const mons = rankCandidates(save);
    const gems = save?.under?.gems || {};
    const rows = mons
      .map((mon) => ({ mon, why: rankWhy(save, mon) }))
      // 默认只看闪光和神兽 —— 满图鉴时一屏几百只没意义
      .filter(({ mon }) => showAll || mon.shiny || DATA.species?.[String(mon.id)]?.g || DATA.species?.[String(mon.id)]?.m)
      .filter(({ why }) => why !== "max")
      .sort((a, b) => (a.why ? 1 : 0) - (b.why ? 1 : 0) || (Number(a.mon.rank) || 0) - (Number(b.mon.rank) || 0));

    // 同一 key 上「低阶目标先用」：按星级从低到高把直接持有占掉，剩下的才允许往上合成。
    // 每只自己占掉的那份要扣回来 —— 否则它会把自己手里的宝石全算成「被别人占了」。
    const reserved = {};
    for (const row of rows) {
      if (row.why) continue;
      let left = rankNeed(row.mon.rank, target);
      const used = {};
      for (const key of rankKeysOf(row.mon.id)) {
        if (left <= 0) break;
        const free = Math.max(0, (Number(gems[key]) || 0) - (reserved[key] || 0));
        const use = Math.min(free, left);
        if (use > 0) { reserved[key] = (reserved[key] || 0) + use; used[key] = use; left -= use; }
      }
      row.own = used;
    }
    for (const row of rows) {
      const others = { ...reserved };
      for (const [key, use] of Object.entries(row.own || {})) others[key] = Math.max(0, (others[key] || 0) - use);
      row.plan = rankPlan(save, row.mon, target, others);
    }
    rows.sort((a, b) => (a.why ? 1 : 0) - (b.why ? 1 : 0) || a.plan.missing - b.plan.missing || (Number(b.mon.level) || 0) - (Number(a.mon.level) || 0));

    const stock = Object.entries(gems)
      .filter(([, count]) => Number(count) > 0)
      .sort(([a], [b]) => rankGemTier(b) - rankGemTier(a) || a.localeCompare(b))
      .map(([key, count]) => `<div class="pca-mega-source">${escapeHtml(RANK_TIER_LABELS[rankGemTier(key)] || key)} · ${escapeHtml(rankGemType(key))} ×${Number(count)}</div>`)
      .join("") || `<div class="pca-note">${t("rankNoGems")}</div>`;

    const list = rows.length
      ? rows.map(({ mon, why, plan }) => {
        const name = species(mon.id)?.n || mon.id;
        const best = plan.best;
        const state = why ? "blocked" : plan.missing > 0 ? "gap" : "ready";
        const detail = why
          ? (RANK_WHY_LABELS[why]?.[language() === "en" ? 1 : 0] || why)
          : plan.missing > 0
            ? (language() === "en"
              ? `needs ${plan.need} · have ${plan.have} · short ${plan.missing}`
              : `要 ${plan.need} 颗 · 有 ${plan.have} 颗 · 缺 ${plan.missing} 颗`)
            : (language() === "en" ? `needs ${plan.need} · all covered` : `要 ${plan.need} 颗 · 够了`);
        const route = best
          ? (language() === "en"
            ? `${best.type}:${RANK_TIER_LABELS[best.tier]} · own ${best.own}${best.synthesizable ? ` + ${best.synthesizable} fused` : ""}`
            : `${best.type}:${RANK_TIER_LABELS[best.tier]} · 自有 ${best.own}${best.synthesizable ? ` + 可合成 ${best.synthesizable}` : ""}`)
          : "";
        return `<div class="pca-mega-item ${state}">
          <div class="pca-mega-head"><b>${escapeHtml(name)}</b>${mon.shiny ? `<span class="pca-mega-shiny">${t("megaShiny")}</span>` : ""}<span class="pca-mega-state ${state === "ready" ? "ready" : state === "gap" ? "warn" : "gap"}">★${Math.floor(Number(mon.rank) || 0)} → ★${target}</span></div>
          <div class="pca-mega-detail">${escapeHtml(detail)}</div>
          ${route ? `<div class="pca-mega-source">${escapeHtml(route)}</div>` : ""}
        </div>`;
      }).join("")
      : `<div class="pca-note">${t("rankEmpty")}</div>`;

    return `<div class="pca-card"><h4>${t("rankTitle")}</h4>
      <div class="pca-note">${t("rankNote")}</div>
      <div class="pca-row"><label>${t("rankTarget")}</label><select class="pca-select" data-select-setting="rankTarget">${[1, 2, 3, 4, 5].map((value) => `<option value="${value}" ${target === value ? "selected" : ""}>★${value}</option>`).join("")}</select></div>
      <label class="pca-row"><input type="checkbox" data-setting="rankShowAll" ${showAll ? "checked" : ""}>${t("rankShowAll")}</label>
      <div class="pca-note">${t("rankLevelNote")}</div>
      <div class="pca-mega-list">${list}</div>
    </div>
    <div class="pca-card"><h4>${t("rankStockTitle")}</h4>
      <div class="pca-note">${t("rankStockNote")}</div>
      ${stock}
    </div>`;
  }

  function renderRankPanel() {
    const holder = document.getElementById("pca-rank-body");
    if (!holder) return;
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    const html = rankPanelHtml(save, { target: settings.rankTarget, showAll: settings.rankShowAll });
    if (holder.dataset.signature === html) return;
    holder.dataset.signature = html;
    holder.innerHTML = html;
  }

  // ── 游戏城 + 宝可方块（只读）──────────────────────────────────────────
  // 数据来自 DATA.casino / DATA.tastes（构建期抽好）。三台机器：
  //   老虎机：3 条 20 格 reel、5 条线全打；3 连同符号赔 `pay × 倍率`，
  //           **线头两个树莓果**赔 2×、**线头两个 Kokiyas**赔 1×
  //   弹珠台：和老虎机共用同一份 4 档神秘道具权重表
  //   推币机：一枚硬币 10 jetons，天空每 100 枚掉一个物品，槽 2 是 mega 石头
  // 宝可方块：`mon.taste = { h, up:{stat:level}, sw:{}, n }`，`mult(stat)` 直接乘进种族值。
  //   神秘糖果的重抽用 `zo("taste", uid:td, n)` —— `td` 是已喂次数，所以**下一次抽到什么能精确复算**。
  const CASINO_SYMBOL_NAMES = {
    seven: ["7", "7"], bar: ["BAR", "BAR"], pika: ["皮卡丘", "Pikachu"], magneti: ["小磁怪", "Magnemite"],
    psy: ["喵喵", "Meowth"], koki: ["瓦斯弹", "Koffing"], berry: ["树莓果", "Razz Berry"],
  };

  function casinoSymbolLabel(key) {
    return CASINO_SYMBOL_NAMES[key]?.[language() === "en" ? 1 : 0] || key;
  }

  // 每条 reel 上各符号出现的次数 —— 用来估算三连概率
  function casinoReelCounts() {
    const reels = DATA.casino?.reels || [];
    return reels.map((row) => {
      const counts = {};
      for (const symbol of row) counts[symbol] = (counts[symbol] || 0) + 1;
      return counts;
    });
  }

  // 按 reel 表均匀分布估算「某条线上三连同符号」的概率（游戏实际停止逻辑未公开，这里只给量级）
  function casinoTripleChance() {
    const counts = casinoReelCounts();
    const reels = DATA.casino?.reels || [];
    if (counts.length !== 3 || !reels[0]?.length) return null;
    const size = reels[0].length;
    const symbols = Object.keys(DATA.casino?.symbols || {});
    let total = 0;
    const perSymbol = {};
    for (const symbol of symbols) {
      const chance = ((counts[0][symbol] || 0) / size) * ((counts[1][symbol] || 0) / size) * ((counts[2][symbol] || 0) / size);
      perSymbol[symbol] = chance;
      total += chance;
    }
    return { perSymbol, total };
  }

  // `zo` 的哈希（xmur3 变体），和培育屋蛋闪用的是同一套
  const CASINO_HASH_SEED = [24348, 41597, 15337, 49222];
  function casinoHash(text) {
    let a = 1779033703 ^ ((CASINO_HASH_SEED[0] << 16) | CASINO_HASH_SEED[1]);
    let b = 3144134277 ^ ((CASINO_HASH_SEED[2] << 16) | CASINO_HASH_SEED[3]);
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)) / 9007199254740992;
  }

  function tasteSeed(save) {
    return `${save?.trainer?.since ?? ""}:${save?.trainer?.id ?? ""}`;
  }

  // ── 宝可方块算法（照游戏的 TASTES 模块逐条移植，纯函数、不写存档）──────────────
  function tasteEff(level) {
    const cfg = DATA.tastes?.config || {};
    const max = cfg.MAX || 25;
    const ratio = Math.min(Math.max(Number(level) || 0, 0), max) / max;
    return (cfg.CAP ?? 0.2) * ((1 - (cfg.LIN ?? 0.4)) * (1 - (1 - ratio) ** 2) + (cfg.LIN ?? 0.4) * ratio);
  }

  function tasteFinv(value) {
    const cfg = DATA.tastes?.config || {};
    let low = 0;
    let high = cfg.MAX || 25;
    for (let step = 0; step < 50; step += 1) {
      const mid = (low + high) / 2;
      if (tasteEff(mid) < value) low = mid; else high = mid;
    }
    return (low + high) / 2;
  }

  function tasteMult(taste, stat) {
    const cfg = DATA.tastes?.config || {};
    const flavors = cfg.FLAVORS || {};
    if (!taste || !(stat in flavors)) return 1;
    return 1 + tasteEff(taste.up?.[stat] || 0) - (stat === taste.h ? (cfg.DIS0 ?? 0.2) : 0);
  }

  function tasteUps(taste) {
    return (DATA.tastes?.order || []).filter((stat) => (taste?.up?.[stat] || 0) > 0)
      .sort((a, b) => (taste.up[b] || 0) - (taste.up[a] || 0));
  }

  const TASTE_NATURE_NAMES = {
    "atk+def": ["孤僻", "Lonely"], "atk+spa": ["固执", "Adamant"], "atk+spd": ["淘气", "Naughty"], "atk+spe": ["勇敢", "Brave"],
    "def+atk": ["大胆", "Bold"], "def+spa": ["慎重", "Impish"], "def+spd": ["悠闲", "Lax"], "def+spe": ["坦率", "Relaxed"],
    "spa+atk": ["内敛", "Modest"], "spa+def": ["温和", "Mild"], "spa+spd": ["浮躁", "Rash"], "spa+spe": ["冷静", "Quiet"],
    "spd+atk": ["沉着", "Calm"], "spd+def": ["温顺", "Gentle"], "spd+spa": ["慎重", "Careful"], "spd+spe": ["自大", "Sassy"],
    "spe+atk": ["胆小", "Timid"], "spe+def": ["急躁", "Hasty"], "spe+spa": ["开朗", "Jolly"], "spe+spd": ["天真", "Naive"],
  };

  function tasteNature(taste) {
    if (!taste?.h) return null;
    const ups = tasteUps(taste);
    const up = ups[0];
    if (!up) return { key: "none", name: null, up: null, dn: taste.h, ups };
    return { key: up + taste.h, name: TASTE_NATURE_NAMES[up + taste.h]?.[language() === "en" ? 1 : 0] || DATA.tastes?.natures?.[up]?.[taste.h] || null, up, dn: taste.h, ups };
  }

  // 喂一个 `stat` 口味的方块会变成什么样（返回 { no } 或 { t, reset }），照 feed() 逐条移植
  function tasteFeed(taste, stat) {
    const cfg = DATA.tastes?.config || {};
    const order = DATA.tastes?.order || [];
    const max = cfg.MAX || 25;
    if (!taste?.h) return { no: "none" };
    if (!(stat in (cfg.FLAVORS || {}))) return { no: "bad" };
    if (stat === taste.h) return { no: "hate" };
    const up = { ...(taste.up || {}) };
    const sw = { ...(taste.sw || {}) };
    let reset = null;
    const raised = tasteUps(taste);
    if (!(up[stat] > 0) && raised.length >= (cfg.RAISED ?? 2)) {
      reset = raised[raised.length - 1];
      up[reset] = 0;
      delete sw[reset];
    }
    const other = order.filter((key) => key !== stat && (up[key] || 0) > 0)
      .sort((a, b) => (up[b] || 0) - (up[a] || 0))[0];
    if (other) {
      const state = sw[other] || { e0: tasteEff(up[other]), n: Math.max(1, Math.ceil(up[other] - 1e-9)), i: 0 };
      const next = state.i + 1;
      if (next >= state.n) { up[other] = 0; delete sw[other]; }
      else { sw[other] = { ...state, i: next }; up[other] = tasteFinv(state.e0 * (1 - next / state.n) ** 2); }
      const room = (cfg.CAP ?? 0.2) - order.filter((key) => key !== stat).reduce((sum, key) => sum + tasteEff(up[key] || 0), 0);
      up[stat] = Math.min(max, (up[stat] || 0) + 1, tasteFinv(Math.max(0, room)));
    } else {
      if ((up[stat] || 0) >= max - 1e-9) return { no: "max" };
      up[stat] = Math.min(max, (up[stat] || 0) + 1);
    }
    delete sw[stat];
    for (const key of order) {
      if ((up[key] || 0) > 1e-9) up[key] = Math.round(up[key] * 1e6) / 1e6;
      else delete up[key];
    }
    return { t: { h: taste.h, up, sw, n: (taste.n || 0) + 1 }, reset };
  }

  // 神秘糖果重抽：`draw(taste, rand)`，`rand` 是 `zo("taste", uid:td, n)`
  function tasteDraw(taste, rand) {
    const order = DATA.tastes?.order || [];
    const pool = order.filter((stat) => stat !== taste?.h);
    const h = pool[Math.floor(rand() * pool.length)];
    const rest = order.filter((stat) => stat !== h);
    const up = rest[Math.floor(rand() * rest.length)];
    return { h, up: { [up]: Math.round(tasteFinv((DATA.tastes?.config?.LIKE0 ?? 0.1)) * 1e6) / 1e6 }, sw: {}, n: 0 };
  }

  function tasteValid(taste) {
    const cfg = DATA.tastes?.config || {};
    if (!taste || typeof taste !== "object" || !(taste.h in (cfg.FLAVORS || {}))) return false;
    const up = taste.up || {};
    const keys = Object.keys(up);
    if (keys.some((stat) => !(stat in (cfg.FLAVORS || {})) || stat === taste.h || !(up[stat] > 0) || up[stat] > (cfg.MAX || 25) + 1e-6)) return false;
    return keys.length <= (cfg.RAISED ?? 2) && Number.isFinite(Number(taste.n || 0));
  }

  // 下一次喂神秘糖果会抽到什么 —— 用存档里的 uid / td 精确复算
  function tasteNextDraw(save, mon) {
    const td = Math.max(0, Math.floor(Number(mon?.td) || 0));
    const seed = `${tasteSeed(save)}|taste|${mon?.uid ?? ""}:${td}|`;
    let step = 0;
    const result = tasteDraw(mon?.taste || null, () => casinoHash(`${seed}${step++}`));
    return { h: result.h, up: Object.keys(result.up)[0] || null, td };
  }

  function tastePanelHtml(save) {
    const cfg = DATA.tastes?.config || {};
    const order = DATA.tastes?.order || [];
    const mons = megaOwnedMons(save).filter((mon) => mon?.taste && tasteValid(mon.taste));
    const rows = mons.map((mon) => {
      const nature = tasteNature(mon.taste);
      const next = tasteNextDraw(save, mon);
      const mults = order.map((stat) => `${stat} ×${tasteMult(mon.taste, stat).toFixed(3)}`).join(" · ");
      const ups = tasteUps(mon.taste).map((stat) => `${stat} ${Number(mon.taste.up[stat]).toFixed(1)}`).join(" · ") || "—";
      return `<div class="pca-mega-item ready">
        <div class="pca-mega-head"><b>${escapeHtml(species(mon.id)?.n || mon.id)}</b>${mon.shiny ? `<span class="pca-mega-shiny">${t("megaShiny")}</span>` : ""}<span class="pca-mega-state ready">${escapeHtml(nature?.name || nature?.key || "—")}</span></div>
        <div class="pca-mega-detail">${escapeHtml(language() === "en" ? `hates ${mon.taste.h} · raised ${ups}` : `讨厌 ${mon.taste.h} · 已养 ${ups}`)}</div>
        <div class="pca-mega-source">${escapeHtml(mults)}</div>
        <div class="pca-mega-source">${escapeHtml(language() === "en"
          ? `next Mystery Candy → hates ${next.h}, starts on ${next.up} (fed ${next.td}×)`
          : `下一颗神秘糖果 → 讨厌 ${next.h}、从 ${next.up} 起步（已喂 ${next.td} 次）`)}</div>
      </div>`;
    }).join("") || `<div class="pca-note">${t("tasteEmpty")}</div>`;

    const shop = DATA.tastes?.shop || {};
    return `<div class="pca-card"><h4>${t("tasteTitle")}</h4>
      <div class="pca-note">${t("tasteNote").replace("{max}", String(cfg.MAX ?? 25)).replace("{raised}", String(cfg.RAISED ?? 2)).replace("{cap}", String(Math.round((cfg.CAP ?? 0.2) * 100)))}</div>
      <div class="pca-note">${t("tasteShopNote").replace("{price}", String(shop.price ?? 20)).replace("{mystery}", String(shop.mysteryPrice ?? 150))}</div>
      <div class="pca-mega-list">${rows}</div>
    </div>`;
  }

  function casinoPanelHtml(save) {
    const casino = DATA.casino || {};
    const symbols = casino.symbols || {};
    const counts = casinoReelCounts();
    const chance = casinoTripleChance();
    const reels = casino.reels || [];
    const size = reels[0]?.length || 0;

    const symbolRows = Object.entries(symbols).map(([key, value]) => {
      const per = counts.map((row) => row[key] || 0).join(" / ");
      const pct = chance ? `${(chance.perSymbol[key] * 100).toFixed(3)}%` : "—";
      const extra = value.mon ? `#${value.mon}` : value.item ? value.item : "";
      return `<div class="pca-mega-source">${escapeHtml(casinoSymbolLabel(key))} · ${language() === "en" ? "pays" : "赔"} ${value.pay}× · ${language() === "en" ? "reels" : "各 reel"} ${per}${extra ? ` · ${escapeHtml(extra)}` : ""} · ${language() === "en" ? "3-in-a-row" : "三连"} ${pct}</div>`;
    }).join("");

    const multRows = (casino.mults || []).map((mult) => `<div class="pca-mega-source">×${mult} · ${language() === "en" ? "coef" : "系数"} ${casino.multCoef?.[mult] ?? 1} · ${language() === "en" ? "jackpot pool" : "奖池"} ${casino.jackpot?.[mult] ?? "—"}</div>`).join("");

    const mysteryRows = (casino.mystery || []).map((tier, index) => {
      const total = tier.reduce((sum, [, weight]) => sum + Number(weight), 0);
      const items = tier.map(([item, weight]) => `${item} ${((Number(weight) / total) * 100).toFixed(1)}%`).join(" · ");
      return `<div class="pca-mega-source"><b>${["普通", "少见", "稀有", "极稀有"][index] || index}</b> — ${escapeHtml(items)}</div>`;
    }).join("");

    const houseRows = (casino.houses || []).map((house) => {
      const prizes = (house.prizes || []).map((prize) => `${species(prize.id)?.n || prize.id} Lv.${prize.level}（${prize.price}）`).join(" · ");
      return `<div class="pca-mega-source"><b>${escapeHtml(house.city)}</b> · ${language() === "en" ? "bet" : "底注"} ${house.bet} · ${escapeHtml(prizes)}</div>`;
    }).join("");

    const pusher = casino.pusher || {};
    const sky = pusher.sky || {};
    const milestoneRows = (casino.milestones || []).map((item) => `<div class="pca-mega-source">${language() === "en" ? "paid in" : "累计投入"} ${item.at.toLocaleString()} → ${escapeHtml(species(item.id)?.n || `#${item.id}`)}</div>`).join("");

    const lines = (casino.lines || []).map((line) => `${line.id}:[${line.rows.join(",")}]`).join(" · ");

    return `<div class="pca-card"><h4>${t("casinoSlotsTitle")}</h4>
      <div class="pca-note">${t("casinoSlotsNote").replace("{bet}", String(casino.bet ?? 2500)).replace("{size}", String(size)).replace("{twoBerry}", String(casino.twoBerry ?? 2)).replace("{twoKoki}", String(casino.twoKoki ?? 1))}</div>
      <div class="pca-note">${t("casinoLinesNote").replace("{lines}", escapeHtml(lines)).replace("{total}", chance ? (chance.total * 100).toFixed(2) : "—")}</div>
      ${symbolRows}
      <div class="pca-note">${t("casinoMultTitle")}</div>
      ${multRows}
    </div>
    <div class="pca-card"><h4>${t("casinoMysteryTitle")}</h4>
      <div class="pca-note">${t("casinoMysteryNote")}</div>
      ${mysteryRows}
    </div>
    <div class="pca-card"><h4>${t("casinoPusherTitle")}</h4>
      <div class="pca-note">${t("casinoPusherNote").replace("{coin}", String(pusher.coin ?? 10)).replace("{every}", String(sky.every ?? 100)).replace("{mega}", String(sky.megaSlot ?? 2))}</div>
      <div class="pca-mega-source">${language() === "en" ? "drop mix" : "掉落构成"} — gem ${Math.round((sky.kinds?.gem ?? 0) * 100)}% · stone ${Math.round((sky.kinds?.stone ?? 0) * 100)}% · evo ${Math.round((sky.kinds?.evo ?? 0) * 100)}%</div>
      <div class="pca-mega-source">${language() === "en" ? "gem tiers" : "宝石档位"} — ${(pusher.gemTiers || []).map((weight, index) => `${RANK_TIER_LABELS[index]} ${Math.round(weight * 100)}%`).join(" · ")}</div>
      ${milestoneRows}
    </div>
    <div class="pca-card"><h4>${t("casinoHousesTitle")}</h4>
      <div class="pca-note">${t("casinoHousesNote")}</div>
      ${houseRows}
    </div>
    ${tastePanelHtml(save)}`;
  }

  function renderCasinoPanel() {
    const holder = document.getElementById("pca-casino-body");
    if (!holder) return;
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    const html = casinoPanelHtml(save);
    if (holder.dataset.signature === html) return;
    holder.dataset.signature = html;
    holder.innerHTML = html;
  }

  // ── 攻略阵容 ─────────────────────────────────────────────────────────
  // 数据来自 GUIDE_TEAMS（由 pokecatch攻略.pdf 的表格逐行抽出，见 CHANGELOG 0.22.30）。
  // 这里的取舍：攻略是机器跑过整章模拟的，所以它给出的阵容可以**绕过**上游那条
  // 「模拟不通过就不换队」——但只在 settings.guideTeam 打开时生效，绝不默认开。
  function guideIdByName(name) {
    if (!runtime.guideIds) {
      runtime.guideIds = new Map();
      for (const [id, meta] of Object.entries(DATA.species)) {
        if (meta?.n) runtime.guideIds.set(meta.n, Number(id));
      }
    }
    return runtime.guideIds.get(name) || null;
  }

  // 从开局主角往下走到整个进化家族，用来判断玩家手里是哪条御三家路线。
  function guideFamily(id) {
    const seen = new Set([id]);
    const queue = [id];
    while (queue.length) {
      const current = queue.shift();
      for (const step of DATA.evolutions?.[current] || []) {
        const next = Number(step?.to);
        if (!next || seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return seen;
  }

  // "unova|草主" 这样的键。settings.guideRoute 写死时直接用，否则按当前地区 + 手里那只御三家挑。
  // 「手里哪条线练得最熟」用**家族里最高等级**比：草主/火主/水主三行只差最后那一只，
  // 谁先被遍历到就用谁的话，手里有 Lv.38 炎武王也会被套上「要先练君主蛇」的阵容
  // （2026-12-05 真机就是这个现象：队里明明是 炎武王 38，面板却报缺 君主蛇）。
  function guideRouteKey(save) {
    const forced = String(settings.guideRoute || "auto");
    if (forced !== "auto") {
      const [region, kind] = forced.split("|");
      if (GUIDE_TEAMS[region]?.[kind]) return forced;
    }
    const region = currentRegion(save);
    const routes = GUIDE_TEAMS[region];
    if (!routes) return null;
    const owned = new Map();
    for (const mon of save?.mons || []) {
      const id = Number(mon.id);
      const level = Number(mon.level) || 0;
      if (level > (owned.get(id) || 0)) owned.set(id, level);
    }
    let pick = null;
    let bestLevel = 0;
    for (const kind of ["草主", "火主", "水主"]) {
      const starterId = guideIdByName(routes.starter?.[kind]);
      if (!starterId) continue;
      const family = guideFamily(starterId);
      let level = 0;
      for (const [id, monLevel] of owned) {
        if (family.has(id) && monLevel > level) level = monLevel;
      }
      if (level > bestLevel) {
        bestLevel = level;
        pick = kind;
      }
    }
    if (pick) return `${region}|${pick}`;
    // 卡洛斯目前只有「火主」一条攻略；手里没御三家时也先按它给建议。
    return routes["草主"] ? `${region}|草主` : (routes["火主"] ? `${region}|火主` : null);
  }

  function guideRowFor(routeKey, chapterIndex) {
    const [region, kind] = String(routeKey || "").split("|");
    const rows = GUIDE_TEAMS[region]?.[kind] || [];
    return rows.find((row) => chapterIndex >= row.c[0] && chapterIndex <= row.c[1]) || null;
  }

  // 攻略要的那一只手里没有正主时，往上找**前置形态**：有就等于「有潜质」，
  // 放进队伍就能练出来（队伍经验全员共享 —— 2026-12-05 实测：藤藤蛇 Lv22 塞进第五队，
  // 90 秒升到 23 并自动进化成青藤蛇，人根本不用上场）。返回最近的那一层前置：
  // 「近」= 离目标少一次进化，同层里取等级最高的个体。
  // need 是「练到几级就会变成目标」—— 三段进化时取**最后那一步**的门槛，不是第一段的。
  function guideAncestorOptions(id) {
    const direct = preEvoOf(id).map((step) => ({
      id: Number(step.from),
      need: Number.isFinite(Number(step.level)) ? Number(step.level) : null,
    }));
    const out = direct.slice();
    for (const option of direct) {
      for (const step of preEvoOf(option.id)) {
        const from = Number(step.from);
        if (!from || out.some((item) => item.id === from)) continue;
        out.push({ id: from, need: option.need });
      }
    }
    return out;
  }

  // 反过来：这条线的**进化形态**也算「有」。攻略是按章节等级给的未进化小怪，
  // 而玩家手里养熟的那只往往已经是进化型（2026-12-05 用户：「缺的这个应该是我抓到的
  // 进化版本」；真机上 ch68 那行要哈约克(507)/咕咕鸽(520)/炒炒猪(499)，手里是三只进化型
  // 长毛狗(508)/高傲雉鸡(521)/炎武王(500)，只往前找前置就全被判成缺）。
  // 进化型同等级下种族值更高，顶上不会更差，所以直接算「有」。
  function guideDescendantOptions(id) {
    const out = [];
    const seen = new Set([Number(id)]);
    let frontier = [Number(id)];
    for (let depth = 0; depth < 2; depth += 1) {
      const next = [];
      for (const current of frontier) {
        for (const step of DATA.evolutions?.[current] || []) {
          const to = Number(step?.to);
          if (!to || seen.has(to)) continue;
          seen.add(to);
          next.push(to);
          out.push({ id: to, depth });
        }
      }
      frontier = next;
    }
    return out;
  }

  function guideStandIn(pool, used, identities, id) {
    for (const option of guideAncestorOptions(id)) {
      const candidates = pool
        .filter((mon) => Number(mon.id) === option.id && !used.has(String(mon.uid)))
        .filter((mon) => !identities.has(teamIdentity(mon)))
        .sort((a, b) => (b.level - a.level) || (combinedStatValue(b) - combinedStatValue(a)));
      if (candidates.length) return { mon: candidates[0], from: option.id, need: option.need, direction: "pre" };
    }
    // 前置都没有，就看进化型：越靠前（depth 小）越好，因为它离正主最近、招式也最像。
    for (const option of guideDescendantOptions(id)) {
      const candidates = pool
        .filter((mon) => Number(mon.id) === option.id && !used.has(String(mon.uid)))
        .filter((mon) => !identities.has(teamIdentity(mon)))
        .sort((a, b) => (b.level - a.level) || (combinedStatValue(b) - combinedStatValue(a)));
      if (candidates.length) return { mon: candidates[0], from: option.id, need: null, direction: "evo" };
    }
    return null;
  }

  // 把攻略里的名字换成真实个体：正主优先，没有正主就用前置形态顶（标成替补），
  // 两样都没有才算缺。entries 按攻略原顺序保留，缺的和替补的也留在里面 ——
  // 面板要把整行六只都摆出来，用户才能自己核对助手算得对不对。
  function resolveGuideTeam(save, row) {
    const pool = availableTeamCandidates(save);
    const used = new Set();
    const identities = new Set();
    const entries = [];
    const mons = [];
    const standIns = [];
    const missing = [];
    for (const name of row.t || []) {
      const id = guideIdByName(name);
      if (!id) {
        runtime.guideUnmapped = [...new Set([...(runtime.guideUnmapped || []), name])];
        missing.push({ name, id: 0 });
        entries.push({ name, id: 0, kind: "missing", mon: null });
        continue;
      }
      const candidates = pool
        .filter((mon) => Number(mon.id) === id && !used.has(String(mon.uid)))
        .sort((a, b) => (b.level - a.level) || (combinedStatValue(b) - combinedStatValue(a)));
      if (candidates.length) {
        used.add(String(candidates[0].uid));
        identities.add(teamIdentity(candidates[0]));
        mons.push(candidates[0]);
        entries.push({ name, id, kind: "owned", mon: candidates[0] });
        continue;
      }
      const stand = mons.length < 6 ? guideStandIn(pool, used, identities, id) : null;
      if (stand) {
        used.add(String(stand.mon.uid));
        identities.add(teamIdentity(stand.mon));
        mons.push(stand.mon);
        standIns.push({ name, id, mon: stand.mon, from: stand.from, need: stand.need, direction: stand.direction });
        entries.push({ name, id, kind: "standIn", mon: stand.mon, from: stand.from, need: stand.need, direction: stand.direction });
        continue;
      }
      missing.push({ name, id });
      entries.push({ name, id, kind: "missing", mon: null });
    }
    return { mons, entries, standIns, missing, level: row.lv, total: (row.t || []).length };
  }

  function guideMissingText(missing) {
    return missing.map((item) => (item.id ? `${item.name}(${item.id})` : item.name)).join("、");
  }

  // ── 化石复活 ─────────────────────────────────────────────────────────
  // 游戏里化石复活是 `kind:"trade"` 的剧情节点，只有**背包里带着那块化石**时才会出现，
  // 选项就是复活出来的那一只（app.79501d32e8：
  //   `tt.offers.filter(([ps])=>p.keyHeld(ps)>0)` → 渲染成 `type:"gift"` + `gift.choices`）。
  // 构建时这些细节被裁掉了（DATA 里只剩 stepIndex/kind/name），所以这里写死一张小表。
  // chapter / step 必须和 DATA 里那个 trade 节点对得上 —— 测试里逐条核对，写错就永远去错地方。
  const FOSSIL_REVIVES = {
    "helix-fossil": { id: 138, chapter: 6, step: 5, zone: "红莲岛研究所", zh: "螺旋化石" },
    "dome-fossil": { id: 140, chapter: 6, step: 5, zone: "红莲岛研究所", zh: "甲壳化石" },
    "old-amber": { id: 142, chapter: 6, step: 5, zone: "红莲岛研究所", zh: "古代琥珀" },
    "root-fossil": { id: 345, chapter: 36, step: 7, zone: "得文公司", zh: "根状化石" },
    "claw-fossil": { id: 347, chapter: 36, step: 7, zone: "得文公司", zh: "爪子化石" },
    "skull-fossil": { id: 408, chapter: 48, step: 13, zone: "黑金炭坑博物馆", zh: "头盖化石" },
    "armor-fossil": { id: 410, chapter: 48, step: 13, zone: "黑金炭坑博物馆", zh: "盾甲化石" },
    "cover-fossil": { id: 564, chapter: 67, step: 6, zone: "七宝博物馆", zh: "背盖化石" },
    "plume-fossil": { id: 566, chapter: 67, step: 6, zone: "七宝博物馆", zh: "羽毛化石" },
  };

  // 谁进化成谁 —— 反查表，懒建一次。
  function preEvoOf(id) {
    if (!runtime.preEvoIndex) {
      runtime.preEvoIndex = new Map();
      for (const [from, list] of Object.entries(DATA.evolutions || {})) {
        for (const step of list) {
          const to = Number(step.to);
          if (!runtime.preEvoIndex.has(to)) runtime.preEvoIndex.set(to, []);
          runtime.preEvoIndex.get(to).push({ from: Number(from), level: step.level, item: step.item });
        }
      }
    }
    return runtime.preEvoIndex.get(Number(id)) || [];
  }

  // 这一只（或它的某个前置进化）能不能靠化石复活拿到。
  function guideFossilOf(id, depth = 0) {
    const direct = Object.entries(FOSSIL_REVIVES).find(([, info]) => info.id === Number(id));
    if (direct) return { item: direct[0], info: direct[1], via: null };
    if (depth >= 2) return null;
    for (const step of preEvoOf(id)) {
      const hit = guideFossilOf(step.from, depth + 1);
      if (hit) return { ...hit, via: species(hit.info.id)?.n || String(hit.info.id) };
    }
    return null;
  }

  // 「助手能不能自己把这只搞到手」：野外 / 定点有落点，或者某个前置进化有落点
  // （抓小的练级进化 —— 这条路收集模式会走）。化石复活、赠礼、交换都不算。
  function guideObtainable(save, id, depth = 0) {
    if (!id) return false;
    if (plansForSpecies(save, Number(id)).length) return true;
    if (depth >= 2) return false;
    return preEvoOf(id).some((step) => guideObtainable(save, step.from, depth + 1));
  }

  // 化石这条路的说法：去哪一章、第几个节点、包里有没有那块化石。
  function guideFossilHint(save, id) {
    const hit = guideFossilOf(id);
    if (!hit) return "";
    const { item, info } = hit;
    const mon = species(info.id)?.n || String(info.id);
    const held = Number(save?.items?.[item] || 0) > 0;
    const where = `${chapter(info.chapter)?.name || `章节${info.chapter}`} · ${info.zone}（第 ${info.step + 1} 个节点）`;
    const head = hit.via && hit.via !== mon ? `要先复活${mon}再进化` : `靠${info.zh}（${item}）复活`;
    return held
      ? `${head}：这块化石在背包里 → ${where}`
      : `${head}：背包里没有这块化石 → 先去对应地区拿化石`;
  }

  // 进化道具的中文名（游戏 lang-zh-Hans 的原名，不是自己翻的）。
  const EVO_ITEM_NAMES = {
    "fire-stone": "火之石", "water-stone": "水之石", "thunder-stone": "雷之石",
    "leaf-stone": "叶之石", "moon-stone": "月之石", "sun-stone": "日之石",
    "shiny-stone": "光之石", "dusk-stone": "暗之石", "dawn-stone": "觉醒之石",
    "ice-stone": "冰之石", "oval-stone": "浑圆之石", "link-cable": "连接线",
    "kings-rock": "王者之证", "metal-coat": "金属膜", "dragon-scale": "龙之鳞片",
    "prism-scale": "美丽鳞片", "deep-sea-tooth": "深海之牙", "deep-sea-scale": "深海鳞片",
    protector: "护具", electirizer: "电力增幅器", magmarizer: "熔岩增幅器",
    "razor-fang": "锐利之牙", "razor-claw": "锐利之爪", "shed-shell": "美丽空壳",
    "reaper-cloth": "灵界之布", sachet: "香袋", "whipped-dream": "泡沫奶油",
    "up-grade": "升级数据", "soothe-bell": "安抚之铃",
  };

  function evoItemName(key) {
    return EVO_ITEM_NAMES[key] || key;
  }

  // 栖息地桶 → 触发条件（空串 = 随时都在）。
  const HABITAT_COND_NAMES = {
    base: "", day: "白天", night: "夜里", rain: "雨天", storm: "雷雨", snow: "下雪",
    sun: "晴天", ash: "火山灰", sand: "沙暴", fog: "雾天", blizzard: "暴风雪",
    spring: "春天", summer: "夏天", autumn: "秋天", winter: "冬天", lv: "",
  };

  // 这一只在**能刷到的野外**在哪：habitats 里任一桶权重 > 0 就算。
  // 特意不看当前昼夜/天气 —— 天气预报会变，提示要说的是「去哪、什么条件下」。
  function wildRouteOf(speciesId) {
    const id = String(Number(speciesId));
    const byArea = new Map();
    for (const item of DATA.chapters || []) {
      for (const step of item.steps || []) {
        for (const area of step.areas || []) if (!byArea.has(area)) byArea.set(area, { chapter: item, step });
      }
    }
    const rank = (bucket) => (bucket === "base" || bucket === "lv" ? 0 : bucket === "day" || bucket === "night" ? 1 : 2);
    let best = null;
    for (const [key, buckets] of Object.entries(DATA.habitats || {})) {
      const [label, areaPart] = key.split("|");
      if (!areaPart) continue;
      let hit = null;
      for (const area of areaPart.split("+")) {
        hit = byArea.get(area);
        if (hit) break;
      }
      if (!hit) continue;
      for (const [bucket, table] of Object.entries(buckets)) {
        if (!table || typeof table !== "object") continue;
        const weight = Number(table[id] || 0);
        if (!weight) continue;
        const candidate = {
          chapter: hit.chapter.index,
          chapterName: hit.chapter.name,
          routeName: hit.step.name || label,
          bucket,
          weight,
          rank: rank(bucket),
        };
        if (!best
          || candidate.rank < best.rank
          || (candidate.rank === best.rank && candidate.chapter < best.chapter)) best = candidate;
      }
    }
    return best;
  }

  // 从这只往上把所有进化来路摊开（每条都是「底 → 顶」的一串步骤）。
  // 分支进化（伊布那类）会有多条，交给调用方按「好抓」排序挑。
  function upstreamEvoPaths(id, maxDepth = 4) {
    const out = [];
    const walk = (node, steps, depth) => {
      if (depth >= maxDepth) return;
      for (const step of preEvoOf(node)) {
        const from = Number(step.from);
        const next = [{ from, to: Number(node), level: step.level, item: step.item }, ...steps];
        out.push({ base: from, steps: next });
        walk(from, next, depth + 1);
      }
    };
    walk(Number(id), [], 0);
    return out;
  }

  // 缺的这只只能靠进化时，把整条路说清楚：先抓谁（哪一章哪条路）、练到几级、用哪块石头。
  // 真机 2026-12-09 用户问「花洁夫人(671) 能抓到吗」—— 671 没有任何野生来源，
  // 以前只报「缺 花洁夫人(671)」，玩家不知道该去抓 669 再拿光之石。
  function guideEvolveHint(save, id) {
    const own = wildRouteOf(id);
    // 自己就是「随时能刷、概率也正常」的野怪，不用绕进化。
    if (own && (own.rank === 0 || own.weight >= 1)) return "";
    const unlocked = Number(save?.adv?.unlocked || 0);
    // 挑起点：① 当前已解锁的第 0 优先 ② 无条件（base）优先 ③ 章节早的 ④ 概率高的
    const candidates = upstreamEvoPaths(id)
      .map((entry) => ({ ...entry, wild: wildRouteOf(entry.base) }))
      .filter((entry) => entry.wild)
      .sort((a, b) => (a.wild.chapter > unlocked ? 1 : 0) - (b.wild.chapter > unlocked ? 1 : 0)
        || a.wild.rank - b.wild.rank
        || a.wild.chapter - b.wild.chapter
        || b.wild.weight - a.wild.weight
        || a.steps.length - b.steps.length);
    const picked = candidates[0];
    if (!picked) return "";
    const { base, steps, wild } = picked;
    const label = (monId) => `${species(monId)?.n || monId}(${monId})`;
    const cond = HABITAT_COND_NAMES[wild.bucket] || "";
    const where = `第 ${wild.chapter} 章 ${wild.chapterName || ""} · ${wild.routeName}`
      + `${cond ? `（${cond}才有）` : ""} ${wild.weight}%`;
    const parts = [`先抓${label(base)}（${where}）`];
    const missingItems = [];
    for (const step of steps) {
      const how = step.level != null
        ? `练到 Lv.${step.level}`
        : step.item ? `用${evoItemName(step.item)}` : "再进化";
      parts.push(`${how} 变 ${label(step.to)}`);
      if (step.item && Number(save?.items?.[step.item] || 0) <= 0) missingItems.push(evoItemName(step.item));
    }
    const tail = missingItems.length
      ? `；${missingItems.join("、")}背包里还没有，先自己去弄一块`
      : "";
    return parts.join(" → ") + tail;
  }

  // 「这只怎么弄到」的统一出口：化石复活优先，其次进化链，都没有就返回空串。
  function guideObtainHint(save, id) {
    return guideFossilHint(save, id) || guideEvolveHint(save, id);
  }

  // 15 条路线的下拉：合众 · 草主 / 合众 · 火主 …
  function guideRouteOptions() {
    const rows = [["auto", t("guideRouteAuto")]];
    for (const [region, routes] of Object.entries(GUIDE_TEAMS)) {
      for (const kind of ["草主", "火主", "水主"]) {
        if (!routes[kind]) continue;
        rows.push([`${region}|${kind}`, `${t(region)} · ${kind}`]);
      }
    }
    return rows
      .map(([value, label]) => `<option value="${value}" ${settings.guideRoute === value ? "selected" : ""}>${escapeHtml(label)}</option>`)
      .join("");
  }

  function guideTeamPlan(resolved, chapterIndex) {
    const mons = resolved.mons;
    const standInOf = new Map((resolved.standIns || []).map((item) => [String(item.mon.uid), item]));
    return {
      // guide 标记：applyRecommendedTeam 里靠它跳过「沿用上次通过整章校验的那套」——
      // 攻略阵容本来就不是本地模拟出来的，拿旧结论把它顶掉等于这个功能白做。
      guide: true,
      mons,
      signature: mons.map((mon) => String(mon.uid)).sort().join("|"),
      details: mons.map((mon) => {
        const stand = standInOf.get(String(mon.uid));
        const base = `攻略阵容 · ${chapter(chapterIndex)?.name || `章节${chapterIndex}`} · Lv.${resolved.level ?? "?"}`;
        return {
          uid: mon.uid,
          id: mon.id,
          name: species(mon.id)?.n || String(mon.id),
          // 替补要写清楚练到几级能变成正主，否则用户看到队里有只「不该出现的小怪」会以为算错了。
          // 进化型顶替则要说「已经是进化型」，不能写成「练到某级进化」—— 它不会再进化了。
          reason: stand
            ? (stand.direction === "evo"
              ? `${base} · 替补（已是进化型，同族顶上）`
              : `${base} · 替补（练到 ${stand.need == null ? "道具进化" : `Lv.${stand.need}`} 进化成 ${stand.name}(${stand.id})）`)
            : base,
        };
      }),
      simulation: null,
    };
  }

  // 面板上那张「本攻略阵容 / 缺什么」的小结。
  // 整行六只都要摆出来（用户 2026-12-05：要能一眼核对助手算得对不对），所以
  // 正主、替补、缺三种都进串：正主只写名字，替补写明「拿谁顶、练到几级」。
  function guideLineupText(save, resolved) {
    const cap = regionLevelCap(save);
    return (resolved.entries || []).map((entry) => {
      const label = entry.id ? `${entry.name}(${entry.id})` : entry.name;
      if (entry.kind === "owned") return label;
      if (entry.kind === "missing") return `${label}${t("guideMissingSuffix")}`;
      const from = species(entry.from)?.n || String(entry.from);
      if (entry.direction === "evo") {
        return `${label}${t("guideEvoSuffix").replace("{mon}", `${from} Lv.${entry.mon.level}`)}`;
      }
      const need = entry.need == null ? t("guideNoNeed") : `Lv.${entry.need}`;
      const blocked = entry.need != null && entry.need > cap && entry.mon.level < entry.need
        ? `，本地区上限 Lv.${cap}`
        : "";
      return `${label}${t("guideStandSuffix")
        .replace("{mon}", `${from} Lv.${entry.mon.level}`)
        .replace("{need}", need)}${blocked}`;
    }).join(" · ");
  }

  function guideSummary(save, chapterIndex) {
    const routeKey = guideRouteKey(save);
    const row = routeKey ? guideRowFor(routeKey, chapterIndex) : null;
    if (!row) return { row: null, routeKey, text: t("guideNoRow") };
    const resolved = resolveGuideTeam(save, row);
    const [region, kind] = routeKey.split("|");
    const head = t("guideRouteLabel").replace("{region}", t(region)).replace("{kind}", kind).replace("{lv}", String(row.lv ?? "?"));
    const lineup = `${t("guideLineupHead")}${guideLineupText(save, resolved)}`;
    const tail = resolved.missing.length
      ? t("guideMissing").replace("{list}", guideMissingText(resolved.missing))
      : resolved.standIns.length
        ? t("guideStandInReady").replace("{n}", String(resolved.standIns.length))
        : t("guideReady");
    return { row, routeKey, resolved, ok: !resolved.missing.length, text: `${head} · ${tail} · ${lineup}` };
  }

  async function applyGuideTeam() {
    const save = readSave();
    const chapterIndex = Number(save.adv?.chapter);
    const summary = guideSummary(save, chapterIndex);
    if (!summary.row) {
      log(t("guideNoRow"), "error");
      return summary;
    }
    if (!summary.ok) {
      const list = guideMissingText(summary.resolved.missing);
      // 缺的那几只如果只能靠化石复活 / 进化（道具或等级）/ 赠礼 / 交换，就把「怎么弄」一并说出来，
      // 否则玩家只知道缺谁，不知道下一步做什么。
      const hints = summary.resolved.missing.map((item) => guideObtainHint(save, item.id)).filter(Boolean);
      runtime.teamStatus = t("guideMissing").replace("{list}", list);
      log(`攻略阵容缺 ${summary.resolved.missing.length} 只：${list}${hints.length ? `；${hints.join("；")}` : ""}`, "error");
      notifyUser("攻略阵容成员不齐", `${chapter(chapterIndex)?.name || `章节${chapterIndex}`} 需要：${list}${hints.length ? `\n${hints.join("\n")}` : ""}`);
      renderStatus();
      return summary;
    }
    runtime.userTeamOverride = false;
    await exclusive("应用攻略阵容", () => applyRecommendedTeam(guideTeamPlan(summary.resolved, chapterIndex), "攻略阵容"));
    // 用前置形态顶上的那几只：说清楚「练到几级变成正主」，别让人以为阵容算错了。
    // 放在 applyRecommendedTeam 之后追加，因为它自己会把 teamStatus 写成「已应用：…」。
    const standText = (summary.resolved.standIns || []).map((item) => {
      const from = species(item.from)?.n || String(item.from);
      if (item.direction === "evo") return `${item.name}(${item.id})←${from} Lv.${item.mon.level}（已是进化型）`;
      return `${item.name}(${item.id})←${from} Lv.${item.mon.level}${item.need == null ? "" : `（练到 ${item.need}）`}`;
    });
    if (standText.length) {
      log(`攻略阵容：${standText.length} 只没有正主，先用同族的顶上 —— ${standText.join("；")}`);
      runtime.teamStatus = `${runtime.teamStatus} · ${t("guideStandInReady").replace("{n}", String(standText.length))} ${standText.join("、")}`;
      renderStatus();
    }
    return summary;
  }

  // 攻略优先：`guideTeam` 打开、这一章有攻略行、而且人凑得齐 —— 就直接按攻略上阵。
  // 和 guideStuckFallback 的区别在**时机**：那条是「卡住了才换攻略」，这条是「一开始就用攻略」。
  // 真机 2026-12-06 用户：「明明之前都是按照攻略阵容的」—— 旧逻辑只兜底，
  // 自家启发式一通过就永远走自家那套，攻略等于摆设。
  // 凑不齐就安静地交回下面那条路（缺人时 guideStuckFallback 还有「切图鉴收集」的降级链）。
  async function guidePreferredTeam(save, chapterIndex) {
    if (!settings.guideTeam) return false;
    const routeKey = guideRouteKey(save);
    const row = routeKey ? guideRowFor(routeKey, chapterIndex) : null;
    if (!row) return false;
    const resolved = resolveGuideTeam(save, row);
    if (resolved.missing.length) {
      const hints = resolved.missing.map((item) => guideObtainHint(save, item.id)).filter(Boolean);
      log(`攻略阵容：${chapter(chapterIndex)?.name || `章节${chapterIndex}`} 缺 ${guideMissingText(resolved.missing)} —— 这一轮先按助手自己算的阵容走${hints.length ? `；${hints.join("；")}` : ""}`, "info");
      return false;
    }
    // 同一章 + 同一套人只应用一次：否则等级一动就又换一次队，白折腾。
    const signature = `${chapterIndex}|${(resolved.mons || []).map((mon) => `${mon.id}:${mon.level}`).join(",")}`;
    if (runtime.guideApplied === signature) return false;
    runtime.guideApplied = signature;
    await exclusive("应用攻略阵容", () => applyRecommendedTeam(guideTeamPlan(resolved, chapterIndex), "攻略阵容"));
    const standText = (resolved.standIns || []).map((item) => {
      const from = species(item.from)?.n || String(item.from);
      if (item.direction === "evo") return `${item.name}(${item.id})←${from} Lv.${item.mon.level}（已是进化型）`;
      return `${item.name}(${item.id})←${from} Lv.${item.mon.level}${item.need == null ? "" : `（练到 ${item.need}）`}`;
    });
    if (standText.length) {
      log(`攻略阵容：${standText.length} 只没有正主，先用同族的顶上 —— ${standText.join("；")}`);
      runtime.teamStatus = `${runtime.teamStatus} · ${t("guideStandInReady").replace("{n}", String(standText.length))} ${standText.join("、")}`;
    }
    renderStatus();
    return true;
  }

  // 推图卡关（整章模拟不通过）时的降级链 —— 用户 2026-12-05 的要求：
  //   ① 先按攻略阵容上阵（攻略是机器跑过整章模拟的，可以绕过「模拟不过就不换队」）；
  //   ② 攻略要的人凑不齐 → 直接切到图鉴收集，去把缺的那几只抓回来。
  // 十分钟一次，免得同一章反复切模式。
  const GUIDE_RETRY_MS = 10 * 60_000;

  async function guideStuckFallback(save, frontier) {
    if (!settings.guideTeam) return false;
    if (Date.now() < Number(runtime.guideRetryAt || 0)) return false;
    const routeKey = guideRouteKey(save);
    const row = routeKey ? guideRowFor(routeKey, frontier) : null;
    if (!row) return false;
    runtime.guideRetryAt = Date.now() + GUIDE_RETRY_MS;
    const name = chapter(frontier)?.name || `章节${frontier}`;
    const resolved = resolveGuideTeam(save, row);
    if (resolved.missing.length) {
      const list = guideMissingText(resolved.missing);
      // 「切到图鉴收集」只在**缺的人真的抓得到**时才成立。攻略里有一批成员只能靠化石
      // 复活 / 赠礼 / 交换拿到（合众 70 章起每行都要始祖大鸟 ← 羽毛化石 → 七宝博物馆），
      // 助手没有那条通路：无脑切收集只会空转，还把已经跑着的推图目标丢掉。
      // 真机 2026-12-05 09:5x 用户的 ch70 卡点正是这一条。
      // 每只只算一次：plansForSpecies 要扫全部已解锁章节 × 每条路线，问两遍会白等。
      const flags = resolved.missing.map((item) => Boolean(item.id && guideObtainable(save, item.id)));
      const reachable = resolved.missing.filter((item, index) => flags[index]);
      if (!reachable.length) {
        const hints = resolved.missing.map((item) => guideObtainHint(save, item.id)).filter(Boolean);
        log(`${name}：攻略阵容缺 ${resolved.missing.length} 只，且都不是助手能抓到的 —— ${list}。不切图鉴收集${hints.length ? `；${hints.join("；")}` : ""}`, "error");
        notifyUser("攻略这套人凑不齐，去别的路也没用", `${list}\n${hints.join("\n") || "这几只只能手动弄到手。"}`);
        return false;
      }
      const manual = resolved.missing.filter((item, index) => !flags[index]);
      const extra = manual.length
        ? `（其中 ${guideMissingText(manual)} 助手抓不到，得手动：${manual.map((item) => guideObtainHint(save, item.id)).filter(Boolean).join("；")}）`
        : "";
      log(`${name}：攻略阵容还缺 ${resolved.missing.length} 只 —— ${list}；切到临时补员：只刷当前地区能上阵的成员（含进化前形态），六只齐了自动回推图${extra}`, "error");
      notifyUser("攻略阵容缺成员，先临时补员", `${name} 需要：${list}${extra}。补齐后会自动回到推图。`);
      runtime.guideMissing = resolved.missing.map((item) => item.name);
      // 推图卡关 → 临时补员（issue #3）：记住原推图章节 / 地区 / 缺的成员，只把这几只（及其进化前形态）
      // 放进收集队列，补齐就自动切回推图；普通图鉴收集照旧留给玩家自己点。
      runtime.guideSupplementPending = {
        chapter: Number(frontier),
        region: chapter(frontier)?.region || currentRegion(save),
        routeKey,
        missing: resolved.missing.map((item) => ({ id: Number(item.id) || 0, name: item.name })),
        startedAt: Date.now(),
      };
      startMode("collect");
      return true;
    }
    const standText = (resolved.standIns || []).map((item) => {
      const from = species(item.from)?.n || String(item.from);
      return `${item.name}←${from} Lv.${item.mon.level}${item.need == null ? "" : `（练到 ${item.need}）`}`;
    });
    log(`${name}：整章模拟没过，改用攻略阵容（${resolved.mons.map((mon) => species(mon.id)?.n || mon.id).join("、")}）${standText.length ? `；替补 ${standText.join("；")}` : ""}`);
    await exclusive("应用攻略阵容", () => applyRecommendedTeam(guideTeamPlan(resolved, frontier), "攻略阵容（卡关自动切换）"));
    return true;
  }

  // ── 推图卡关 → 临时补员（261225.1，issue #3） ────────────────────────────
  // 只刷「当前地区能上阵」的缺失成员及其进化前形态（按攻略行顺序，先正主后前置）。
  // 普通收集队列（buildCollectionQueue）照旧不动；补员只是给 collectTick 一个优先目标。
  function guideSupplementPlan(save) {
    const supp = runtime.guideSupplement;
    if (!supp) return null;
    const region = supp.region || currentRegion(save);
    const chapters = DATA.chapters.filter((item) => (
      item.region === region && item.index <= Number(save.adv?.unlocked || 0) && !chapterSwitchBlocked(item.index)
    ));
    const now = Number(save.lastTick) || Date.now();
    const seen = new Set();
    const candidates = [];
    for (const item of supp.missing || []) {
      const id = Number(item.id) || 0;
      if (!id) continue;
      // 正主在前，前置形态按「离正主近」排（guideAncestorOptions 已经是这个顺序）。
      for (const option of [{ id }, ...guideAncestorOptions(id)]) {
        const candidate = Number(option.id) || 0;
        if (!candidate || seen.has(candidate)) continue;
        seen.add(candidate);
        // 图鉴里已经有的（哪怕只在别的地区）收集模式不会再抓；跳过，免得目标刚设好就被判「已完成」。
        if (isCaught(save, candidate)) continue;
        candidates.push(candidate);
      }
    }
    for (const candidate of candidates) {
      const plans = plansForSpecies(save, candidate, now, { chapters });
      if (plans.length) return plans[0];
    }
    return null;
  }

  // 补员 tick：在 collectTick 里调用。
  //   返回 true  = 这一 tick 处理完了（补齐切回推图 / 暂时补不齐、已经给出原因并停在原地等）；
  //   返回 false = 有可刷目标，runtime.guideSupplementPlan 已备好，交给 collectTick 正常流程。
  async function guideSupplementTick(save) {
    runtime.guideSupplementPlan = null;
    const supp = runtime.guideSupplement;
    if (!supp) return false;
    const name = chapter(supp.chapter)?.name || `章节${supp.chapter}`;
    const row = guideRowFor(supp.routeKey, supp.chapter);
    if (!row) {
      log("推图补员：攻略行已失效（路线或章节变了），取消补员");
      runtime.guideSupplement = null;
      return false;
    }
    const resolved = resolveGuideTeam(save, row);
    if (!resolved.missing.length) {
      if (runtime.tabYield) return true;
      // 「六只可上阵」和面板同一判据：resolveGuideTeam 不再缺人（正主或同族前置替补）。
      log(`推图补员完成：${name} 攻略阵容六只齐了 → 回到推图重新配队`);
      notifyUser("推图补员完成", `${name} 的攻略阵容已补齐，已切回推图。`);
      runtime.guideRetryAt = 0;
      startMode("push");
      return true;
    }
    supp.missing = resolved.missing.map((item) => ({ id: Number(item.id) || 0, name: item.name }));
    const plan = guideSupplementPlan(save);
    const missingText = guideMissingText(resolved.missing);
    if (plan) {
      runtime.guideSupplementPlan = plan;
      runtime.teamStatus = t("guideSupplementStatus").replace("{list}", missingText);
      const key = `dex:${plan.speciesId}`;
      if (supp.lastTarget !== key) {
        supp.lastTarget = key;
        const hint = resolved.missing.map((item) => guideObtainHint(save, item.id)).filter(Boolean).join("；");
        log(`推图补员：${name} 还缺 ${missingText} → 先抓 ${species(plan.speciesId)?.n || plan.speciesId}（${chapter(plan.chapter)?.name || `章节${plan.chapter}`} · ${plan.zone}）${hint ? `；${hint}` : ""}`);
      }
      return false;
    }
    // 当前地区暂时没有可刷来源：把缺谁、为什么、怎么拿说清楚，停在原地等（不落回普通图鉴收集）。
    const reasons = resolved.missing.map((item) => {
      const id = Number(item.id) || 0;
      if (!id) return `${item.name}（攻略里的名字没认出来）`;
      const hint = guideObtainHint(save, id);
      const route = wildRouteOf(id);
      const inRegion = route && chapter(route.chapter)?.region === supp.region;
      const why = isCaught(save, id)
        ? "图鉴里已有，但当前地区不能上阵（跨地区限制）"
        : hint || (route && !inRegion
          ? `野外有（${route.chapterName} · ${route.routeName}），但不在当前地区`
          : route ? `野外有（${route.chapterName} · ${route.routeName}），但还没解锁` : "助手找不到可刷的来源");
      return `${item.name}(${id})：${why}`;
    });
    const waitingKey = `guide:waiting:${supp.chapter}:${missingText}`;
    if (runtime.target !== waitingKey) {
      runtime.target = waitingKey;
      runtime.targetPlan = null;
      runtime.teamPlan = null;
      runtime.waitingPlan = null;
      log(`推图补员暂时补不齐：${name} 还缺 ${missingText} —— ${reasons.join("；")}`, "error");
      notifyUser("推图补员暂时补不齐", `${name} 还缺：${missingText}\n${reasons.join("\n")}`);
    }
    runtime.teamStatus = t("guideSupplementWaiting").replace("{list}", missingText);
    return true;
  }

  async function regenerateTeam() {
    if (fixedManualPlan(readSave())) return requestManualFixedTeam();
    if (!runtime.targetPlan) return alert("当前没有目标");
    runtime.userTeamOverride = false;
    const save = readSave();
    const storyTarget = runtime.target?.startsWith("push:") || runtime.target?.startsWith("unlock:");
    const enemyIds = storyTarget
      ? targetEnemiesForChapter(save.adv.chapter)
      : [runtime.targetPlan.speciesId].filter(Boolean);
    const levelWeight = storyTarget ? DEFAULT_LEVEL_WEIGHT : COLLECTION_LEVEL_WEIGHT;
    const targetLevel = storyTarget ? chapter(save.adv.chapter)?.ace : chapter(runtime.targetPlan.chapter)?.ace;
    // 攻略开关打开时，按钮就是"按攻略上阵"，不再走本地推荐算法。
    // 用户 2026-12-05 的原话：「开启后点击重新生成阵容根据这个攻略自动帮我上阵，
    // 如果没有就标出没有哪些角色」——缺成员时只报，不动队伍。
    if (settings.guideTeam) {
      await applyGuideTeam();
      return;
    }
    const plan = runtime.targetPlan.roaming
      ? recommendRoamingTeam(save, runtime.targetPlan.speciesId)
      : recommendTeam(save, enemyIds, { levelWeight, targetLevel, chapterIndex: storyTarget ? save.adv.chapter : null });
    await exclusive("手动重新生成阵容", () => applyRecommendedTeam(plan, "用户要求重新生成"));
  }

  function applyManualTargets() {
    const input = document.querySelector("#pca-manual-targets");
    const tokens = String(input?.value || "").split(/[，,\s]+/).filter(Boolean);
    const save = readSave();
    const ids = tokens
      .map(resolveManualTarget)
      .filter((id) => species(id))
      .filter((id) => !ROAMING_LEGENDARIES.includes(id))
      .filter((id) => !isCaught(save, id))
      .filter((id) => specialTargetStatus(save, id) || potentialWildTarget(save, id, { includeStoryLocked: true }));
    settings.manualTargets = [...new Set(ids)];
    if (input) input.value = manualTargetsInputValue();
    saveSettings();
    runtime.target = null;
    runtime.targetPlan = null;
    runtime.collectionQueueSignature = "";
    renderManualTargetPreview();
    log(settings.manualTargets.length ? `手动优先目标：${settings.manualTargets.map((id) => species(id).n).join("、")}` : "已恢复自动缺失图鉴排序");
  }

  function renderCollectionQueue() {
    const root = document.querySelector("#pca-collection-queue");
    if (!root) return;
    const automatic = runtime.collectionQueue
      .filter((plan) => !settings.manualTargets.includes(plan.speciesId))
      .slice(0, COLLECTION_QUEUE_LIMIT);
    if (!automatic.length) {
      const waiting = runtime.waitingPlan;
      root.innerHTML = waiting
        ? `<div class="pca-target warn"><span>${escapeHtml(t("waitingCondition"))}</span><small>${escapeHtml(`${species(waiting.speciesId)?.n || waiting.speciesId} · ${new Date(waiting.availableAt).toLocaleString()}`)}</small></div>`
        : `<div class="pca-note">${escapeHtml(t("queueEmpty"))}</div>`;
      return;
    }
    root.innerHTML = automatic.map((plan, index) => {
      const condition = [plan.phase, plan.weather].filter(Boolean).join(" / ");
      const region = chapter(plan.chapter)?.region;
      const state = `${region ? `${t(region)} · ` : ""}${plan.chapterName} · ${plan.zone}${condition ? ` · ${condition}` : ""}`;
      const active = runtime.targetPlan?.speciesId === plan.speciesId ? " valid" : "";
      return `<div class="pca-target${active}"><span>${index + 1}. #${escapeHtml(speciesDisplayNumber(plan.speciesId))} ${escapeHtml(species(plan.speciesId)?.n || plan.speciesId)}</span><small>${escapeHtml(state)}</small></div>`;
    }).join("");
  }

  function renderCollectionScope(save) {
    const root = document.querySelector("#pca-scope-summary");
    if (!root || !save) return;
    const regions = collectionScopeRegions(save).map((region) => t(region));
    root.textContent = `${t("region")}：${regions.join(language() === "en" ? ", " : "、") || (language() === "en" ? "None selected" : "未选择地区")}`;
  }

  // 值没变就别碰 DOM：textContent 赋同样的字符串也会触发 mutation 与重排，
  // 而面板每拍（900 ms）都要走一遍 renderStatus。
  function setText(node, value) {
    if (!node) return;
    const text = value == null ? "" : String(value);
    if (node.textContent !== text) node.textContent = text;
  }

  // 面板上那几组静态节点只在 renderPanel 里生成一次，重建时整个 panel 换新对象，
  // 缓存自然失效 —— 所以挂在 panel 自己身上，不会有过期引用。
  function statusNodes(panel, selector) {
    const cache = panel._pcaNodes || (panel._pcaNodes = {});
    if (!(selector in cache)) cache[selector] = [...panel.querySelectorAll(selector)];
    return cache[selector];
  }

  function renderStatus() {
    const panel = document.getElementById(PANEL_ID);
    if (!panel) return;
    perf.renderCalls += 1;
    const startedAt = performance.now();
    let save = null;
    try { save = readSave(); } catch { /* ignore */ }
    const modeLabel = {
      push: t("pushTab"),
      collect: t("dexCollection"),
      roaming: t("roamOnly"),
      combined: t("combined"),
      mega: megaBi("收集超级石", "Mega Stone collection"),
      idle: t("idle"),
    }[runtime.mode] || t("idle");
    const modeText = `${modeLabel}${runtime.paused ? ` (${t("paused")})` : runtime.busy ? ` (${t("working")})` : ""}`;
    statusNodes(panel, '[data-status="mode"]').forEach((node) => {
      setText(node, modeText);
      node.className = runtime.error ? "pca-status err" : runtime.paused ? "pca-status pause" : runtime.mode !== "idle" ? "pca-status run" : "";
    });
    const raidEvent = save?.adv?.event?.raid ? save.adv.event : null;
    const targetName = runtime.dailyRaidActiveRegion || raidEvent
      ? `${t("dailyRaid")}${raidEvent?.id ? ` · ${species(raidEvent.id)?.n || raidEvent.id}` : ""}`
      : runtime.target === "roam:waiting"
        ? t("waitingRoamers")
        : runtime.targetPlan?.mega ? `${runtime.targetPlan.name}${runtime.targetPlan.place ? ` · ${runtime.targetPlan.place}` : ""}`
        : runtime.targetPlan?.independent ? runtime.targetPlan.label
        : runtime.targetPlan?.orbFarm ? orbFarmLabel(runtime.targetPlan)
        : runtime.targetPlan?.prerequisiteFor ? `${language() === "en" ? "Prerequisite" : "图鉴前置"} · ${species(runtime.targetPlan.speciesId)?.n || runtime.targetPlan.speciesId}`
        : runtime.targetPlan?.moneyFarm ? t("moneyFarm")
        : runtime.targetPlan?.speciesId ? species(runtime.targetPlan.speciesId)?.n : runtime.targetPlan?.chapterName;
    statusNodes(panel, '[data-status="target"]').forEach((node) => { setText(node, targetName || "—"); });
    // 自动化的"为什么没动手"，直接写在卡片上，省得开了没反应只能猜。
    const autoSkipText = runtime.autoSkip || "";
    statusNodes(panel, '[data-auto-hint="pension"]').forEach((node) => {
      setText(node, settings.autoPension ? (autoNoteOf("pension") || autoSkipText || t("autoSkipPension")) : "");
    });
    statusNodes(panel, '[data-auto-hint="underground"]').forEach((node) => {
      setText(node, settings.autoUnderground ? (autoNoteOf("underground") || autoSkipText || t("autoSkipUnderground")) : "");
    });
    statusNodes(panel, '[data-auto-hint="candy"]').forEach((node) => {
      setText(node, settings.autoCandy ? (autoNoteOf("candy") || autoSkipText || t("autoSkipCandy")) : "");
    });
    statusNodes(panel, '[data-auto-hint="bloc"]').forEach((node) => {
      setText(node, settings.autoBloc ? (autoNoteOf("bloc") || autoSkipText || t("autoSkipBloc")) : "");
    });
    statusNodes(panel, '[data-auto-hint="tower"]').forEach((node) => {
      setText(node, settings.autoTower ? (autoNoteOf("tower") || autoSkipText || t("autoSkipTower")) : "");
    });
    statusNodes(panel, '[data-auto-hint="megaRaid"]').forEach((node) => {
      setText(node, settings.autoMegaRaid ? (autoNoteOf("megaRaid") || autoSkipText || t("megaRaidTodo")) : "");
    });
    statusNodes(panel, '[data-auto-hint="worldBoss"]').forEach((node) => {
      setText(node, settings.autoWorldBoss ? (autoNoteOf("worldBoss") || autoSkipText || t("worldBossTodo")) : "");
    });
    // 攻略阵容那一行：这一章按攻略要哪六只、缺哪几只。关掉的时候留空。
    statusNodes(panel, '[data-guide-hint="team"]').forEach((node) => {
      setText(node, settings.guideTeam && save ? guideSummary(save, Number(save.adv?.chapter)).text : "");
    });
    renderDailyList();
    renderWeekly();
    statusNodes(panel, '[data-status="place"]').forEach((node) => {
      setText(node, runtime.dailyRaidActiveRegion || raidEvent
        ? `${t("dailyRaid")} · ${t(runtime.dailyRaidActiveRegion || raidEvent?.reg)}`
        : `${chapter(save?.adv?.chapter)?.name || "—"}${runtime.targetPlan?.zone ? ` / ${runtime.targetPlan.zone}` : ""}`);
    });
    let attemptText = runtime.targetPlan?.orbFarm
      ? (language() === "en" ? `Restarts: ${runtime.attempts}` : `重开 ${runtime.attempts} 轮`)
      : String(runtime.attempts);
    // 团体战在进行时，"进度"写它自己的：左上角那张卡的保底表 + 第几次尝试。
    // 原来这里一律写 runtime.attempts（团体战里是 0），用户看到「进度 0」以为停了。
    if (raidEvent) {
      const raidProgress = raidProgressOf(save, raidCardGauge());
      if (raidProgress) attemptText = raidProgressText(raidProgress);
    }
    if (runtime.targetPlan?.roaming && runtime.attempts > 0) {
      const captureKey = save?.buffs?.capture?.key;
      const multiplier = captureKey === "golden-razz-berry" ? 1.5 : captureKey === "razz-berry" ? 1.25 : 1;
      const probability = 1 - (1 - 0.04 * multiplier) ** runtime.attempts;
      attemptText += ` · ${t("cumulative")} ${(probability * 100).toFixed(1)}%`;
    }
    if (runtime.specialFight && Number(save?.adv?.zone?.id) === runtime.specialFight.id) {
      attemptText += language() === "en" ? ` · Losses ${runtime.specialFight.losses}/3` : ` · 连败 ${runtime.specialFight.losses}/3`;
    }
    statusNodes(panel, '[data-status="attempts"]').forEach((node) => { setText(node, attemptText); });
    const activeBuffs = Object.values(save?.buffs || {}).filter((buff) => buff?.until > Date.now()).map((buff) => {
      const left = Math.max(0, buff.until - Date.now());
      return `${berryLabel(BERRIES[buff.key]) || buff.key} ${Math.ceil(left / 60_000)} ${t("minutes")}`;
    });
    statusNodes(panel, '[data-status="buffs"]').forEach((node) => { setText(node, activeBuffs.join(language() === "en" ? ", " : "、") || "—"); });
    const manual = panel.querySelector('[data-act="fixed-manual"]');
    if (manual) {
      manual.hidden = !fixedManualPlan(save);
      manual.disabled = Boolean(runtime.manualFixedTeam);
    }
    statusNodes(panel, '[data-status="team-label"]').forEach((node) => {
      setText(node, fixedManualPlan(save) ? (language() === "en" ? "Zone team" : "专属队伍") : t("fifthTeam"));
    });
    statusNodes(panel, '[data-status="team"]').forEach((node) => { setText(node, runtime.teamStatus === "未生成" ? t("notGenerated") : runtime.teamStatus); });
    const buddyStatus = panel.querySelector("#pca-buddy-status");
    if (buddyStatus) setText(buddyStatus, runtime.buddyStatus || buddyStatusText(save));
    statusNodes(panel, "[data-berry-stock]").forEach((node) => { setText(node, String(save?.items?.[node.dataset.berryStock] || 0)); });
    const errorLine = panel.querySelector("#pca-error");
    if (errorLine) {
      const foot = saveFootprint();
      const saveNote = foot
        ? ` · ${(foot.bytes / 1024).toFixed(0)} KB${foot.healthy ? "" : "（结构异常）"}`
        : "";
      setText(errorLine, runtime.error
        ? `${runtime.error.phase}: ${runtime.error.observed}\n${t("suggestion")}: ${runtime.error.suggestion}`
        : `${t("noError")} · ${t("game")} ${gameBuild()} · ${t("data")} ${DATA.appBuild}${saveNote}`);
      // 正常态是灰色版本行，出错才转红 —— 一眼能分出「有没出事」
      errorLine.classList.toggle("error", Boolean(runtime.error));
    }
    renderRoamingPriority();
    renderCollectionScope(save);
    renderDexProgress(save);
    renderCollectionQueue();
    // 情报卡只在「切到收集页」时渲染一次（renderPanel 重建 / 首次打开在此补一次），
    // 不跟着每拍重算 —— 上面那些面板每拍都要跑，搜索框正打字时更不能被重砌。
    if (settings.activeTab === "collect") {
      const sourceOut = panel.querySelector("#pca-source-out");
      if (sourceOut && sourceOut.dataset.srcReady !== "1") renderSourcePanel();
      const farmOut = panel.querySelector("#pca-item-farm-out");
      if (farmOut && farmOut.dataset.sig === undefined) renderItemFarm();
      renderFarmRank();
      renderShinyForecast();
      renderHuntQueue();
      renderRoamers();
    }
    if (settings.activeTab === "push") renderTaskQueue();
    if (settings.activeTab === "pension") renderPensionPanel();
    if (settings.activeTab === "underground") { renderUndergroundPanel(); renderRankPanel(); }
    if (settings.activeTab === "mega") renderMegaPanel();
    if (settings.activeTab === "casino") renderCasinoPanel();
    // 版本号是异步拿到的，renderPanel 早就砌完了，所以每次刷状态都补一次徽章 / 横幅。
    // 有 dataset.sig 挡着，没变化时不碰 DOM。
    syncUpdateUi();
    perf.statusMs += performance.now() - startedAt;
    perf.statusRuns += 1;
  }

  function renderLog() {
    const root = document.querySelector("#pca-log");
    if (!root) return;
    root.innerHTML = runtime.logs.slice(0, LOG_RENDER_LINES).map((item) => `<div class="${item.level === "error" ? "error" : ""}">${new Date(item.at).toLocaleTimeString()} ${escapeHtml(item.message)}</div>`).join("");
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }

  // 会话记录只是「上次点过启动」的痕迹，不代表任务真的还在跑。
  // 老代码既不看时间也不去重：一条几天前的记录，每次刷新都要喊一遍
  // 「检测到上次未结束的推图任务，请手动点击对应入口恢复」——用户明明早打完了
  // （2026-12-03 真机反馈）。所以过期就顺手抹掉，并且一页只喊一次。
  const SESSION_STALE = 30 * 60_000;
  const SESSION_MODES = ["push", "collect", "roaming", "combined", "mega"];

  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; }
  }

  function clearSession() {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ mode: "idle", running: false, at: Date.now() }));
  }

  function offerResume() {
    if (runtime.resumeOffered || runtime.mode !== "idle") return;
    const session = readSession();
    if (!session) return;
    if (!session.running || !SESSION_MODES.includes(session.mode)) return;
    // 隔了太久的那份记录别信，用户可能早就不想跑了 —— 直接抹掉，别天天喊。
    if (Date.now() - Number(session.at || 0) > SESSION_STALE) {
      clearSession();
      return;
    }
    // 开了自动回场就让自动那条路去接，别在这里再喊一次（两条路会重复）。
    if (settings.autoReloadUpdate && settings.autoResume) return;
    runtime.resumeOffered = true;
    const labels = { push: "推图", collect: "普通图鉴收集", roaming: "神兽收集", combined: "协同收集", mega: "超级石收集" };
    log(`检测到上次未结束的${labels[session.mode]}任务，请手动点击对应入口恢复`);
    notifyUser("发现未结束任务", "为安全起见没有自动恢复，请在面板中确认启动。");
  }

  // 计时包一层，不动 tick 本体（很多测试按 `async function tick()` 定位它的分支）。
  // 数字只进 perf，面板「自检」里能直接看到——优化前后用同一把尺子量。
  async function timedTick() {
    const startedAt = performance.now();
    const waitedBefore = Number(perf.waitMs) || 0;
    try {
      await tick();
    } finally {
      const ms = performance.now() - startedAt;
      // 等待可能并发（Promise.all），累计值偶尔会比墙钟还大 —— 算「计算」时夹到 0。
      const waited = Math.min(ms, Math.max(0, (Number(perf.waitMs) || 0) - waitedBefore));
      perf.ticks += 1;
      perf.tickMsTotal += ms;
      perf.tickWaitMsTotal += waited;
      perf.tickMsLast = ms;
      if (ms > perf.tickMsMax) {
        perf.tickMsMax = ms;
        perf.tickMsMaxWait = waited;
      }
      if (ms - waited > perf.tickCpuMsMax) perf.tickCpuMsMax = ms - waited;
    }
  }

  function init() {
    renderPanel();
    const restored = loadPersistedLogs();
    renderLog();
    // 关页面 / 切后台时补写一次，四秒的节流窗口就不会吃掉最后几条。
    window.addEventListener("pagehide", () => { flushLogs(); });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushLogs();
      // 切回标签页顺手查一次（走的还是半小时节流，不会每切一次就发请求）。
      else if (settings.autoCheckUpdate !== false) checkRemoteVersion({ live: true }).catch(() => {});
    });
    // 上次点过「以后再说」的版本号：按版本记，下一版照样提示。
    try { runtime.updateDismissed = localStorage.getItem(UPDATE_DISMISS_KEY) || ""; } catch { runtime.updateDismissed = ""; }
    offerResume();
    observeFixedFightLog();
    runtime.timer = setInterval(timedTick, 900);
    // 每次刷新页面进来就先查一次版本（force：绕开六小时节流）。
    // 拖 1.2 秒只是让首屏和游戏自己的加载先走完，不是"等半分钟再说"——
    // 原来拖 20 秒，用户开游戏那一下就以为脚本不检查更新。
    if (settings.autoCheckUpdate !== false) {
      setTimeout(() => { checkRemoteVersion({ force: true }).catch(() => {}); }, 1_200);
      // 页面一直挂着（挂机跑图）也要能看到新版本：可见时每 30 分钟查一次（参考 PokeCatch-Helper 的 live check）。
      runtime.updateTimer = setInterval(() => {
        if (document.visibilityState === "visible") checkRemoteVersion({ live: true }).catch(() => {});
      }, UPDATE_LIVE_GAP);
    }
    const timeline = document.querySelector("#timeline");
    if (timeline) {
      let queued = false;
      runtime.timelineObserver = new MutationObserver(() => {
        if (queued || runtime.busy || runtime.paused || !["collect", "combined"].includes(runtime.mode)) return;
        queued = true;
        queueMicrotask(() => {
          queued = false;
          tick();
        });
      });
      runtime.timelineObserver.observe(timeline, { subtree: true, attributes: true, attributeFilter: ["class"] });
    }
    document.addEventListener("pointerdown", (event) => {
      if (event.isTrusted && runtime.fixedAutoEditor && event.target.closest?.("#evt-pick.open")) {
        runtime.fixedAutoEditor.taken = true;
      }
      noteUserTouch(event);
    }, true);
    document.addEventListener("keydown", noteUserTouch, true);
    document.addEventListener("click", (event) => {
      if (runtime.mode === "idle" || runtime.busy || !event.isTrusted) return;
      const manualGo = event.target.closest?.(".mp-go[data-go]");
      if (!manualGo) return;
      runtime.paused = true;
      log("检测到用户手动切换章节，自动任务已暂停");
      // 游走传说追踪的护栏：手动切章 = 立刻停（不再接着追）。
      if (runtime.mode === "roaming" && runtime.roamGuard) {
        runtime.roamGuard = null;
        stopMode(t("roamStopChapter"));
        return;
      }
      renderStatus();
    }, true);
    window.__pokeCatchAssistant = {
      version: VERSION,
      startPush: () => startMode("push"),
      startCollect: () => startMode("collect"),
      startRoaming: () => startMode("roaming"),
      startCombined: () => startMode("combined"),
      startMega: () => startMode("mega"),
      pause: pauseMode,
      stop: stopMode,
      state: runtime,
      dataBuild: DATA.appBuild,
      previewTeam: (chapterIndex = readSave().adv.chapter) => recommendTeam(
        readSave(),
        targetEnemiesForChapter(chapterIndex),
        { targetLevel: chapter(chapterIndex)?.ace, chapterIndex },
      ).details,
      previewChapterSimulation: (chapterIndex = readSave().adv.chapter) => {
        const save = readSave();
        const team = (save.teamSets?.list?.[4] || save.team || []).map((uid) => save.mons.find((mon) => mon.uid === uid)).filter(Boolean);
        return simulateChapterTeam(save, team, chapterIndex);
      },
      previewMissing: () => chooseMissingPlan(readSave()),
    };
    log(`助手已加载，游戏数据版本 ${DATA.appBuild}`);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
