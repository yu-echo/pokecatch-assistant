# Changelog

## 0.22.41 — 2026-12-08（私人构建）

用户：

> 新版本每日活动界面都变了，糖果屋地下都卡了，你监控浏览器优化一下；新版本多了地区还有游戏数据包也更新

> @111.txt 这个是新地区的攻略，你看看对不对

游戏包换了：`app.fa3dcbd8be → app.bd2af65dff`（4,118,377 B），语言包 `d496f956d6 → 0087f1dd1b`。

### 一、糖果工厂 / 地下通道 / 培育屋集体卡在入口（根因：侧栏折叠 = `inert`）

新版把顶栏换成了带分组的侧栏（`boot.js` 里的壳）：

```html
<nav id="tabs">
  <button data-screen="adventure">…</button>
  <div class="nav-grp" data-grp="activities">          <!-- 默认折叠 -->
    <button class="nav-grp-h">Activités</button>
    <div class="nav-grp-in" inert>                       <!-- 折叠时游戏给这里加 inert -->
      <button data-screen="pension">…</button>
      <button data-screen="raid">Event</button>
      <button data-screen="underground">…</button>
    </div>
  </div>
</nav>
```

折叠状态锁在 `localStorage["pc-nav-open"]`，默认全关；`.nav-grp-in{grid-template-rows:0fr}` +
`overflow:hidden` + **`inert`**。`inert` 子树不接受任何点击（程序化点击也一样），
于是「点活动入口」等于没点，5 秒后抛 `等待团体战页面超时` —— 糖果、方块、地下、培育屋四条线一起死。
宝可方块当天早上跑过，只是那会儿分组还开着。

修法：新增 `expandNavGroup()`，点击前先看目标是不是在 `.nav-grp-in[inert]` 里，
是就先点 `.nav-grp-h` 展开、等 `inert` 解除、再点目标项；`openScreen()` / `openGameScreen()` /
`findScreenButton()` 三处统一走它。`findScreenButton` 的兜底也从「必须有 `offsetParent`」
改成「不在 inert 子树里」——折叠项 `offsetParent` 有值，旧判据等于永远找不到。

### 二、活动子页不再有「返回首页」按钮

`[data-raid-page="home"]` 在 bd2af65dff 里消失了（首页返回改成动态生成的 `.rh-back`）。
现在停在糖果页要跳宝可方块时，`gotoRaidPage` 的做法是**再点一次侧栏「活动」**：
游戏的 `App.show` 即使当前就在这一页也会重跑 `raid.enter()`，而 `enter()` 写的是
`page = Ge || "home"`，子页因此被重置回首页，卡片才会重新渲染。
目标卡片已经在首页时**不**多做这一下（测试里逐条钉住点击序列）。

### 三、每日团体战卡片换了类名

`.rc-card` → `.rc-det[data-rc="<地区>"]`（里面的 `<button data-raid-go="<地区>">` 没变）。
`dailyRaidEntryState` 与两处「等列表出现」的判据都补上新类名，老类名保留兼容。

### 四、数据重建：卡洛斯（Kalos）进图鉴 + 助手一等公民

| 项 | 旧包 | 新包 |
| --- | --- | --- |
| 图鉴条目 | 727 | **906**（720 + 186 形态；650–721 卡洛斯全量） |
| 章节 | 85 | **102**（84–101 是卡洛斯，18 章） |
| 栖息地表 | 227 | **265** |
| 神兽区 | — | 新增 716 哲尔尼亚斯 / 717 伊裴尔塔尔 / 718 基格尔德 / 719 蒂安希 / 720 胡帕(×2) / 721 波尔凯尼恩 |
| 精英道具 | — | 新增 `prison-bottle`（狱之瓶 → 720 胡帕，精英 I） |
| 产蛋 `NO_EGG` | 9 项 | 10 项（多了 **707 钥圈儿**） |

`REGION_ORDER`、`duplicateKeepRegions`、`pokemonHomeRegion`、面板两处地区勾选框、
中英地区名全部加上卡洛斯；两处面板勾选框改成 `REGION_ORDER.map(...)` 生成，
以后再加地区只改一行。`COMPATIBLE_APP_BUILDS` 基线改成 `bd2af65dff`。

### 五、卡洛斯攻略入 `GUIDE_TEAMS`（来自用户给的 111.txt）

只有一条「火主」路线（攻略原文就写「✨ 请选火主」，没有草主 / 水主版）：

| 关卡 | 章节 | 参考等级 | 阵容 |
| --- | --- | --- | --- |
| 1 | 84–86 | 16 | 长尾火狐 / 暴鲤龙 / 掘地兔 / 土龙弟弟 / 花叶蒂 |
| 2 | 87 岩壁 | 32 | 暴鲤龙 / 花叶蒂 / 长尾火狐 / 掘地兔 / 土龙弟弟 / 花洁夫人 |
| 3 | 88 战斗 | 37 | 暴鲤龙 / 花叶蒂 / 长尾火狐 / 掘地兔 / 勇基拉 / 花洁夫人 |
| 4 | 89 植物 | 42 | 毒刺水母 / 大嘴鸥 / 长尾火狐 / 彩粉蝶 / 花洁夫人 / 暴鲤龙 |
| 5 | 90 电压 | 47 | 铁掌力士 / 大嘴鸥 / 暴鲤龙 / 咚咚鼠 / 摔角鹰人 / 花洁夫人 |
| 6 | 91 妖精 | 52 | 电龙 / 岩殿居蟹 / 妖火红狐 / 随风球 / 花洁夫人 / 暴鲤龙 |
| 7 | 92–95 | 57 | 沙漠蜻蜓 / 三地鼠 / 妖火红狐 / 花洁夫人 / 暴鲤龙 / 尖牙陆鲨 |
| 8 | 96–101 | 96 | 沿用第 7 关（攻略第八关当时还没写） |

攻略原文两处需要按数据纠正，已在注释里写明：第 2 关把「花叶蒂」写了两遍（第六只补成花洁夫人）；
「花叶蒂」是 670（花洁夫人 671 的前一阶），不是笔误但也别当成同一只。

### 六、测试

- 266 → **269 条全绿**（新增 `tests/kalos.test.mjs` 三条：地区接线、每章都有攻略档位、神兽与徽章落地）。
- 随新数据更新 8 处旧断言：图鉴 906、栖息地表 265、`bd2af65dff` 基线、`prison-bottle`、
  产蛋 803（906 − 103）、罗托姆只许走静态事件（442/610/636 在 Safari des Amis 是真野生）、
  索罗亚白天权重 0、`pt` 攻略表 123 行 / 16 条路线。
- `.cache` 里那批探针脚本（dbg-*.mjs）是这次逐个字段核对留下的，不进仓库。

## 0.22.40 — 2026-12-07（私人构建）

用户：

> 每日糖果工厂，每日团体站，每日宝可方块都要优先跑，脚本启动的，优先完成这些每日再执行目标比如推图，收集等等

> 宝可方块已经解锁了，你监控模拟看看咋样

### 一、每日三件事提到推图 / 收集前面

0.22.39 之前，糖果工厂 / 每日团体战 / 宝可方块只排在「空闲」分支里：
`manageDailyAuto` 的忙碌分支只放行培育屋和地下通道，其余一律 `autoSkip(autoSkipBusy)`。
于是推图一开跑，这三件整天都轮不到，清单还替它打圆场写「等推图 / 收集停下来就跑」。

现在加了一层 **每日优先（`dailyHold`）**，在目标刚开跑那一瞬间挡上：

| 项 | 判据（都已在存档 / 设置里） |
| --- | --- |
| 糖果工厂 | `candyDoneToday(save) || candyPlayedDay === 今天 || candySkipDay === 今天` |
| 每日团体战 | `raidDoneDay === 今天`（入口五分钟退避期间不算挡路） |
| 宝可方块 | `blocRunDay === 今天 || blocSkipDay === 今天 || blocLockedDay === 今天` |

挡上之后 `busyMode` 失效 → 走空闲那套顺序（培育屋 → 糖果 → 方块 → 地下），
主循环这一 tick 也不再驱动推图 / 收集，等每日都落账了再放行，日志逐条写明原因。

为什么是「挡住目标」而不是「插队」：推图期间 `adv.battle` 几乎恒为真（2026-12-05 实测，
500ms 连采 60 次 100%），而糖果工厂自己在 `adv.battle` 为真时一步都不肯动 —— 插队只能干等。
目标停手后这一场自然结束，每日才点得动。

三个安全阀，避免这套东西把推图冻死：

- 挡满一小时还没做完 → 放行，当天不再挡；
- 战斗五分钟都停不下来（游戏自己在连场）→ 放行，20 分钟后再试；
- 每天最多重试 3 次，数满当天彻底放开。

### 二、糖果跑着的时候不再被记成「今天跳过」

`candyAutoTick` 认出 `watching`（挑战在冒险页里跑）时返回 `false`，
`autoRun` 把这当成「没认出页面状态」，连着三个 tick 就把当天写成 `candySkipDay`。
每日优先一上线糖果会常态在跑，这条不拦住，用户看到的就是「糖果跑着跑着变成今天跳过」。
现在调度层先看存档 `candy.run`：还在跑就只更新提示、占住这一 tick，不喂给 `autoRun`。

### 三、宝可方块：三种按钮状态逐个模拟过

`tests/bloc-states.test.mjs` 用假 DOM 把页面会出现的每种组合都跑了一遍：

| 页面状态 | 行为 |
| --- | --- |
| 只有 `.mp-go[disabled]` | 记今天已完成，不点任何东西 |
| 只有 `data-bb-team` | 开队伍 → 有 `#evt-opt` 就用游戏自己的优化 → 关面板 → 攻击 |
| 只有 `data-bb-go` | 直接攻击 |
| `data-bb-go[disabled]` | 认作「攻击中」，当天记账，不死点 |
| 团体战首页没有方块入口 | 记「未解锁」，不冒充已完成 |
| 页面上一个按钮都没有 | 抛错交给 `autoRun` 计数，三次后当天放弃 |
| 战斗中 | 连页面都不碰，不记任何账 |

约定没变：「没有 `data-bb-go`」**不等于**今天打完了，必须先看有没有 `data-bb-team`。

测试 **266 条全绿**（新增每日优先 7 条、方块状态 10 条）。

## 0.22.39 — 2026-12-07（私人构建）

用户 16:29 / 16:31：

> 另一个游戏页已经不在了，本页重新接管 …… 怎么还是一样你监控一下

> 这个第二个页面到底是啥

> 不要这个第二个脚本的节流功能

> 我确认就一个标签

### 多页互斥改成默认关

只有一个标签页时，这套判定读到的任何东西都只能被误判成「另一个页面」——
残留心跳、被浏览器节流的后台页、同一页里的第二个实例，全都会触发让路，代价是任务被反复暂停。

现在 `multiTabGuard` **默认 false**：`tabGuard()` 只写心跳、不读心跳，任何情况下都不暂停、不让路。
面板「刷新后自动接着跑」下面多了一个开关，真要开两个页面时再手动打开。

打开时仍保留 0.22.38 的修正（让路期间不写心跳，防止两边来回刷「让路 / 接管」）。

诊断线索也留在心跳里了：打开开关后，日志会写清对方的 `id 前 6 位 · 版本 · 心跳年龄`，
一眼能看出第二个实例是不是旧副本。

测试 **249 条全绿**（新增：默认关时永不让路、开关存在）。

## 0.22.38 — 2026-12-07（私人构建）

用户 14:33 / 14:36：

> 另一个游戏页已经不在了，本页重新接管 / 另一个游戏页也在跑同一份存档……为什么会这个，目前看就一个网页开着

> 这个和我游戏通关了有关系吗，现在章节不会推进了，我只需要去打未解锁的就行

### 一、多页互斥在自我打架：让路的那页还在写心跳

`tabGuard()` 每 tick 无条件标记心跳。让路页也照写，于是把自己的 id 盖在持页的记录上：

| 轮次 | 心跳里是谁 | 结果 |
| --- | --- | --- |
| A 让路并写 `id=a` | a | B 读到的是自己的旧记录 → 判「对方不在了」→ 接管 |
| B 接管并写 `id=b` | b | A 又读到 b → 再让路，并再写一次 a |

两边每 6~10 秒来回刷一次 —— 正是日志里 14:29:58 / 14:30:08 / 14:32:09 / 14:32:15 的节奏。
用户说「就一个网页开着」也就说得通了：第二份是**同一页里的第二个实例**（Tampermonkey 的副本 + 注入的那份）。

改法：让路期间**只读不写**，只有持页续心跳；持页真关了，心跳 9 秒过期，让路页自然接管。
新增用例「让路页不能和持页乒乓」：连跑 8 轮，心跳必须是对方的 id，且「本页自动让路」只喊一次、「重新接管」一次都不许出现。

### 二、本地区通关后自动收工回空闲，并把「为什么停」写清楚

`pushTick` 在「最后章 + 徽章到手」时 `stopMode()` —— 行为保持这样（用户 2026-12-07 明确要求：
「过关后自动关闭推关功能，进入空闲就行」，**不**自动转收集）。

改的只是措辞：以前这条路也写「推图已停止（点了「停止」）」，看着像有人偷偷按了按钮。
现在 `stopMode(reason)` 收一个原因，自动收工写「推图已停止（本地区已通关）」，
留空才是人点的「停止」。

测试 **247 条全绿**（新增 2 条：让路不能乒乓、过关收工写明原因）。

## 0.22.37 — 2026-12-06（私人构建）

用户 14:48：

> 奇怪你看看再早的日志，明明之前都是按照攻略整容的，而且每十分钟停止一次这个不是我点的

### 一、「每十分钟停止一次」不是人点的，是守护脚本在救火 —— 救错了

`.cache/watch.mjs` 的卡住判据原来是**「面板日志 5 分钟没更新 = 卡住」**。
但助手推图顺利时根本不写日志，一场 leader 战又要几分钟 —— 于是每次顺风推进都被判成卡死：

| 时间 | 守护自己记的进度 | 它的判断 |
| --- | --- | --- |
| 12:07:56 | `ch76/19` | ok |
| 12:08:16 | `ch76/20` | ok |
| 12:08:36 | `ch76/22` | ok |
| 12:09:36 | `ch76/24` | ok |
| 12:13:16 | —— | **STUCK，日志 498 秒没更新 → stop → startPush** |

节点明明在往前走，它却按日志时间判死。一天下来 `[STUCK]` 记了 **94 次**，
每次都是 `stop()` → 2.5 秒后 `startPush()`，也就是你看到的「每十分钟一轮」。

- 判据换成**节点是否推进**：`chapter/node/dex` 二十分钟没变才动手（战斗慢不会再误伤）。
- 冷却从 10 分钟放到 30 分钟。
- 重启时接回**原来那条线**（原来写死 `startPush`，收集 / 神兽模式一律被掰成推图）。

### 二、页面跑的一直是 0.22.34：Tampermonkey 的旧副本把新代码顶掉了

12-05 装的是 0.22.36，今早 07:57 页面重载后 `__pokeCatchAssistant` 已经在了（Tampermonkey 里那份 0.22.34 先跑），
守护看到「助手在」就不补注入 —— 于是季节修复、进化型顶替全都没生效，白装一天。

守护新增版本比对：页面版本 ≠ 本地 dist 版本 → 拆旧实例（删面板 / 样式 / 原生条 + `delete window.__pokeCatchAssistant`）
→ 注入新版 → 按原来的模式接回去。已实测：`0.22.34 → 0.22.36`、`0.22.36 → 0.22.37` 两次换版都自动完成。

### 三、攻略阵容以前只是「卡关兜底」，顺风时等于摆设

`guideStuckFallback` 只在**自家整章模拟通不过**时才切攻略，自家模拟一通过就永远走自家那套 ——
所以你看到的阵容一直是助手自己算的。真机 ch76 对比：

| 来源 | 阵容 |
| --- | --- |
| 助手自己 | 始祖大鸟、炎武王、秃鹰娜、投摔鬼、勇士雄鹰、地幔岩 |
| 攻略（ch76 火主） | 坚果哑铃、始祖大鸟、电蜘蛛、劈斩司令、泥巴鱼、炎武王 |

新增 `guidePreferredTeam(save, chapter)`，在 `pushTick` 里**排在 `recommendTeam` 前面**：
攻略行存在、人凑得齐 → 直接按攻略上阵；凑不齐就安静退回自家阵容（缺人时还有「切图鉴收集」的降级链）。
同一章 + 同一套人只应用一次，等级一动不会反复换队。进化型顶替的措辞和卡关那条保持一致。

实测换成攻略那套：`已应用：坚果哑铃、始祖大鸟、电蜘蛛、劈斩司令、泥巴鱼、炎武王`。

### 四、团体战页打不开，别再按暂停

换完实例后助手第一次去开团体战页超时，一条「等待raid页面超时」把整条推图按成 `paused`，
人还得手动点一次启动。现在 `openScreen("raid")` 失败只 `deferDailyRaidCheck`（5 分钟后重试），不牵连主线。

测试 **245 条全绿**（新增 3 条：攻略优先、raid 软失败、季节层）。

## 0.22.36 — 2026-12-05（私人构建）

用户 22:5x：

> 这收集图鉴也有问题，现在没有出没这个虫子的时间段还在一直抓

> 为啥糖果没跑

### 一、收集图鉴：助手从来没有「季节」这一层

矢车森林（`Forêt d'Empoigne`）的表里，`base` 有 虫宝包(540) / 宝包茧(541) / 百足蜈蚣(543) / 车轮球(544)
各 5.2~10.3%，**但这四只其实是春季限定**：`spring` 桶里才有 15.5 / 15.5 / 7.8 / 7.8。

游戏侧对「出现在某个季节桶里」的种是**硬排除**的（bundle `Xe()`）：
`Ps[id] = [季节…]` → `Ja[id] = 那个列表` → 当前季节不在列表 → `Rt.add(id)` → `Be[id] = 0`。

助手只拼 `base / 昼夜 / 天气` 三张表，季节层整个缺席 —— 于是秋天照样算 10.3%，
收集目标锁死在 `dex:540`，整晚「本轮节点已刷完，重玩本章：甲虫徽章」。

改法：

- 新增 `currentSeason()`：读 `#arena[data-season]`（`spring / summer / autumn / winter`，3 天一换）。
  认不出就返回 `null`，**未知时不做排除** —— 宁可多抓，也不要凭空的把目标砍掉。
- `habitatWeights(habitat, phase, weather, season = currentSeason())`：把季节桶一起叠进去，
  然后按「出现过在任何季节桶里 → 当前季节必须在名单内」清零。`routeWeights` 透传。
- `collectionQueueSignature` 带上 `currentSeason()`：季节一换队列立刻重算。

实测（真存档 `unlocked 75`、`chapter 68`、2026-12-05 页面 `data-season=autumn`）：

| 季节 | 540 / 541 / 543 / 544 权重 | 收集计划 |
| --- | --- | --- |
| spring | 15.5 / 15.5 / 7.8 / 7.8 | 2 / 4 / 2 / 2 条，目标就是矢车森林 |
| summer | 全部消失 | 0 条 |
| autumn（当前） | 全部消失 | 0 条 |
| winter | 全部消失 | 0 条 |

### 二、糖果「没跑」，其实是助手在让路，而且日志写错了地方

糖果挑战和推图 / 收集**共用同一个冒险屏**，`adv.tower = {back: 68, kind: "candy"}`。
助手按 0.22.8 的规矩让路（`manageDailyAuto` 的 busyMode 分支只放行培育屋和地下），
对流程本身是对的 —— 但那一段日志写的是

> 在对战塔里由游戏自动推进（当前 甲虫徽章），助手先不插手

明明在跑糖果第 16 层，日志却在说甲虫徽章，看上去就像「助手没管糖果」。
现在按 `adv.tower.kind` 分家：

> 在糖果挑战里由游戏自动推进（第 16 层），助手先不插手；跑完自动接着推图 / 收集

清单那一行也不再撒谎：`autoCandy` 开着、但当前有推图 / 收集在跑时，
待办文案从「今天还没跑」改成「等推图 / 收集停下来就跑」。

### 三、测试

- 新增「季节限定种离开季节必须消失」：spring 桶加权覆盖 base、autumn 四只全清零、
  `day` 桶的 0 值照旧清零、季节未知时保持旧行为。
- 新增「`currentSeason` 只认 `#arena[data-season]`」：非法值 / 没 `#arena` 都返回 `null`。
- 单测没有 DOM，`sourceFunctions` 统一注入 `currentSeason: () => null`，235 条旧断言原样保留。
- 修正 `quest-only` 用例里被误删的 `questOnly` 常量（下一行还在用它）。
- **243 条全绿**（另有 `season plan` 离线对照，不进 CI）。

构建：游戏 2026-12-05 又换了两次包（`fa3dcbd8be` → `a41f22be20`），本次仍按
`fa3dcbd8be` 构建；`a41f22be20` 助手按「未知构建但结构正常」继续跑。

## 0.22.35 — 2026-12-05（私人构建）

用户 13:5x：

> 我想看看这个配队怎么识别不了，现在服务器只有离线模式，孵蛋一直卡，

> 是这个目标没有，我要打这个看攻略

### 一、配队识别不了：养熟的那只已经是进化型

ch68 火主那行要的是 `地幔岩 / 酷豹 / 铁骨土人 / 哈约克 / 咕咕鸽 / 炒炒猪`，
用户手里是 `庞岩怪 / 酷豹 / 修建老匠 / 长毛狗 / 高傲雉鸡 / 炎武王` —— **全是攻略那只的进化型**。

0.22.32 的 `guideStandIn` 只往前找**前置形态**（"你抓的是小的，练上去就有"），
往后一步都没看。于是三格全被判成「缺」，`summary.ok` 直接 false，阵容根本不上阵 ——
面板上就一句「攻略阵容缺 3 只」，而队伍其实打得过。

补 `guideDescendantOptions(id)`：沿 `DATA.evolutions` 往下走两层，先取离正主最近的那一层。
顺序上**前置优先于进化型**：前置能被练成正主，进化型只是同族凑数，两样都有时先走能练的那条。

措辞也分开写，不能再说「练到 Lv.N 进化」—— 已经进化到头了，那句话会让人白练：

| 方向 | 面板写法 | plan.reason |
| --- | --- | --- |
| `pre` | `（替补 石丸子 Lv.22，练到 Lv.25 进化）` | `替补（练到 Lv.25 进化成 地幔岩(525)）` |
| `evo` | `（替补 炎武王 Lv.43，已是进化型）` | `替补（已是进化型，同族顶上）` |

真存档复算（`node .cache/preview-guide.mjs 68`）：

```
改前  ok=false  缺 哈约克(507)、咕咕鸽(520)、炒炒猪(499)
改后  ok=true   正主 4 · 替补 2 · 缺 0
      六只：地幔岩(525)（替补 石丸子 Lv.22，练到 Lv.25 进化） · 酷豹(510) · 铁骨土人(533)
          · 哈约克(507) · 咕咕鸽(520) · 炒炒猪(499)（替补 炎武王 Lv.43，已是进化型）
```

### 二、孵蛋一直卡：孵化被绑在「培育屋自动」这个总开关后面

存档里两颗蛋，一颗 `hatchAt` 已经过期 **14 分钟**，页面上的 `#screen-pension .pen-egg.ready`
按钮好端端地亮着、`disabled:false` —— 就是没人去点。

根因：`manageDailyAuto` 的第一道门是 `pensionOn = settings.autoPension && save.pension`，
而 `autoPension` **默认 false**。于是 `pensionAutoPlan` 算得再对也轮不到执行。
「蛋到点要孵」是必然要发生的事，却要求用户先在一个叫「培育屋自动」的开关上打勾 —— 没人是这么理解的。

改成孵化独立生效：

```js
const hatchOn  = Boolean(settings.penAutoHatch && save?.pension);  // 只管孵已经到点的蛋
const pensionOn = Boolean(settings.autoPension && save?.pension);  // 管喂果 / 催蛋
const pensionAny = pensionOn || hatchOn;
```

`pensionAutoPlan` 里把**会花资源**的两项（靛莓果 / 普通果催蛋）重新挂回总开关，
`hatch` 保持只受 `penAutoHatch` 控制。面板文案改成：

- 总开关 → 「自动喂果 / 催蛋」
- 子项 → 「孵化已就绪的蛋」
- 加一行说明：「孵化单独生效：蛋到点就会孵，不用先打开「培育屋自动」。」

每日清单里那一行也改成 `onOverride = autoPension || penAutoHatch`，
否则总开关关着时它会一直显示「关」，即使孵化照跑。

#### 但真正的墙在服务器那边

改完解耦后顺手用真实鼠标点了一下那颗蛋（`.cache/hatch-real.mjs` → `.cache/hatch-toast.mjs`）：

```
egg rect: { x: 712, y: 528 }
0 {"hits":["蛋","服务器","连接"],"hatching":false,"eggCls":"pen-egg ready",
   "tail":"... 无法连接服务器：蛋会等着你，请稍后再试。"}
```

**点下去 300ms 内游戏自己弹了「无法连接服务器：蛋会等着你，请稍后再试。」**，
蛋的 class 还是 `pen-egg ready`，`pension.eggs` 一颗没少。翻源码对上了：

```js
async function F(k){ ... const K = await la.openEgg(k.dataset.egg);
  if(!K.ok){ ... N(K.wait==="off"||K.wait==="auth" ? "Connecte-toi…"
              : K.wait==="soon" ? "Encore un instant…"
              : "Serveur injoignable : l'œuf attend, réessaie bientôt."); return }
  const Ae = la.hatchEgg(k.dataset.egg); ... }
```

孵蛋要 **服务器确认**（`openEgg` 是 RPC）。离线时点了就是这个结果 —— 跟世界首领的削血、
氪金一样，属于服务器侧的限制，助手绕不过去。

所以补了两件事：

1. `pensionHatchBlocked()`：从 `.toast / #toast / [data-toast]` 里读游戏自己弹的那句，
   把「离线 / 未登录」认出来，不再记成「点了但存档没更新」（那句话看着像助手的 bug）。
2. 认出来就退避 **10 分钟**（`runtime.pensionBlockedUntil`），别在服务器挂着的时候
   每分钟去戳一次蛋；面板上写「孵蛋要服务器确认，现在连不上；服务器回来会自动孵」。

注意用的是**节点**而不是 `document.body.innerText` —— 整页 grep 会被任何一处同名字串误判。

### 三、世界首领 / 起始之间：查清了，但不改代码

用户截图里那张卡是 `世界首领阿尔宙斯 Lv.100`，存档 `adv.zone = {id:493, foe:493, level:100, back:68}`。
把 `app.fa3dcbd8be.js`（又一个新构建）里 `WORLDBOSS` 那块读了一遍：

```
WORLDBOSS: SHIELD_DAYS 3 / CAPTURE_H 24 / PER_DAY 3 / TEAM 6 / BARS 4 /
           RUN_S 60 / MIN_HP 5e5 / BOOST [[.5,2],[.8,1.5]] / CATCH .01
```

- **削血阶段（shield）是纯服务器事件**：选 1~6 只 → 客户端本地模拟 60 秒算出 `dmg` →
  `Cloud.wb.attack({n, day, uids, dmg})` 上报，服务器汇总全场伤害。离线模式下这条 RPC 必然失败
  （`Ia.attack` 里 `!Q?.user` → `{error:"not_signed_in"}`，然后统一成 `error:"network"`），
  UI 报「Pas de connexion」。**所以这一半离线真打不了**，不是助手的问题。
- **捕获阶段（capture）是纯本地的**：boss 倒下后开 24 小时窗口，`起始之间`（zone 493）作为
  传奇遭遇开放，就是普通 6 打 1 的竞技场战斗。存档 `wb.fight.fallAt = 1796432057684`
  = 2026-12-05 00:54Z，窗口到 12-06 00:54Z —— **现在正在窗口内**，能打。
- 捕获率写死在 `CATCH: .01`（`l.zone && LegendZones.get(l.zone)?.wb ? {prob: CATCH}`），
  **每颗球 1%**，`save.legTries[493]` 记尝试次数。
- `起始之间` **不在 `DATA.specialZones` 里**（那是 49 个常驻特殊区域），它只在事件期间存在，
  没有章节锚点也没有解锁条件。所以助手认不出它、也不会替它配队 —— 这次**不硬塞**，
  要的话应该单开一个「世界首领」目标，而不是往 specialZones 里塞一条假数据。

按助手自己的伤害公式（`battleStats` + `deterministicDamage`）对 `阿尔宙斯 Lv.100 / 一般系 / HP 7745`
算了一遍 Lv100 的输出排行（`.cache/arceus.mjs`），格斗招式吃 ×2：

```
请假王(289) 287 · 赫拉克罗斯(214) 272 · 路卡利欧(448) 241 · 烈焰猴(392) 228
豪力(67) 220 · 卡比兽(143) 160(HP 1182，能多撑两回合) · 隆隆岩(76) 180(自爆)
```

用户当时上阵的六只是 `暴鲤龙 93 / 罗丝雷朵 136 / 烈咬陆鲨 141 / 象牙猪 118 / 自爆磁怪 106 / 烈焰猴 228`，
前五只对一般系全是 ×1，等于把一半输出浪费掉了。

### 测试

```
$ node --test tests/*.test.mjs
# tests 241
# pass 241
# fail 0
```
新增 5 条：

- `guide-standin.test.mjs`：进化型顶替算「有」/ 前置优先于进化型 / 面板措辞写成「已是进化型」/
  `direction` 落到 `standIns`
- `daily-auto.test.mjs`：`autoPension:false` 时 `hatch` 仍为 true，但 `shinyBerry`/`berry` 为 false；
  主循环的门必须是 `pensionOn || hatchOn`；被服务器拦下要退避、且 toast 判据按节点取

### 顺手跟上新构建 fa3dcbd8be

读世界首领那块的同时发现页面已经换成 `app.fa3dcbd8be.js`（`0.22.34` 打包时还是 `95859f460f`）。
新包下下来重建再 diff：

```
旧 appBuild: 95859f460f 新 appBuild: fa3dcbd8be
差异条数: 1
   DATA.appBuild: "95859f460f" → "fa3dcbd8be"
```

依旧是纯重新打包。`tests/build-data.test.mjs` 只改了两处构建号，其余 239 条断言一条没动。

## 0.22.34 — 2026-12-05（私人构建）

用户 11:29：

> 加载脚本

### 页面怎么会没有助手

一查：页面 30 秒前 **reload** 过一次，而且游戏换了构建 —— `app.79501d32e8.js` → **`app.95859f460f.js`**。
之前那种「Runtime.evaluate 打进去」的注入只活在当前文档里，刷新就没了；持久的那份（
`Page.addScriptToEvaluateOnNewDocument`）是 12-04 装进去的旧副本，浏览器重启后连 identifier 都失效了。
所以现在用 `.cache/install.mjs` 重新装了一份持久的，任何刷新都会自动起来。

### 顺手跟上新构建

新包下下来重建一遍数据：

```
node scripts/build.mjs .cache/app.95859f460f.js .cache/lang-zh-Hans.d496f956d6.js
```

用 `.cache/diff-data.mjs` 把新旧产物逐字段比了一遍：

```
旧 appBuild: 79501d32e8 新 appBuild: 95859f460f
差异条数: 1
   DATA.appBuild: "79501d32e8" → "95859f460f"
```

也就是又一次纯重新打包（换了混淆种子）：727 只种族值、章节表、战斗参数、攻略表全都一模一样。
所以 `tests/build-data.test.mjs` 只改了两处构建号（`appBuild` 断言 + `expected` 串）。

### 测试

- 全量 236 条全绿（数据断言一条没动，因为数据真的没变）
- 持久脚本 identifier 已换成新的（`.cache/cdp-script-id.json`）

## 0.22.33 — 2026-12-05（私人构建）

用户 11:08：

> 好像两个。脚本打架了你看一下是不是旧旧的没关掉？

### 诊断：真的是两个游戏页

CDP 一看就明白了 —— 内置浏览器里躺着两个 `pokecatch-online.app` 页面：

| 页面 | 助手版本 | 状态 |
|---|---|---|
| `A2BC7D2C…` | 0.22.32 | 推图 |
| `DD5F9F28…` | **0.22.29**（旧） | 空闲 |

两个页面在**同一个 origin**，`localStorage` 是同一份；再加上同一个云存档账号，
两边的游戏主循环各推各的进度、各写各的 `lastTick` / 队伍 / 节点。
表现出来就是「队伍刚换好又被改回去」「进度一会儿前一会儿后」。

旧那页已经关掉了（`/json/close/{id}`，脚本 `.cache/close-tab.mjs`，只关版本旧的那页）。

### 顺手加了个真保险：多标签页互斥

关掉一次不代表以后不会再开出来（点浏览器里一个链接就又开一个）。所以脚本现在自己让路：

- 每 900ms 的 tick 先写一份心跳到 `pca.active-tab`（`{id, at, version, mode}`）
- 心跳 **9 秒**内有效；两页都在时 **`id` 大的（后打开的）胜出**，另一页
  ① 打一行红字日志 ② 发通知 ③ 把自己 `paused` 掉 ④ `startMode` 直接拒绝启动
- 对方那页关掉 → 心跳过期 → 原来的页自动「重新接管」

排版上遵守项目铁律：只在 `tick` 最前面调用一次 `tabGuard()`，让路时整轮直接 `return`，
一根手指头都不碰页面。

### 测试

- `tests/tab-guard.test.mjs`（新增 6 条，把 `tabGuard` 原文切出来在 vm 里跑真逻辑）：
  单页只写心跳不动作 / 老页给新页让路（含日志与通知）/ 新页无视老页 /
  60 秒前的心跳不拦人 / 让路是黏性的、对方死了会收回 / tick 先守、startMode 拒启动
- 全量 234 条全绿；`.cache/mutate-0233.mjs` 5/5 捕获

## 0.22.32 — 2026-12-05（私人构建）

用户 10:50：

> 自动生成的攻略阵容里面要显示。所有的角色这样子，我可以看一下你有没有算错。如果没有对应的角色看一下有没有对应角色的潜质比如说未进化化或者初始形态有的话也要放到阵容里面显容里面显示出来。

### 之前的问题：面板只报「缺谁」，看不到整行

`guideSummary` 只在缺人时输出一句「缺 君主蛇(497)」，**其余五只根本不显示** ——
用户没法核对攻略表、也没法判断缺的那只是不是「手里有小的、练练就有」。

### 现在：整行六只全列，缺的按「有潜质 / 真没有」分开

面板那行变成：

```
合众 · 火主 · 参考 Lv.36 · 正主缺 1 只，先用前置形态顶上 · 六只：
始祖大鸟(567)（替补 始祖小鸟 Lv.36，练到 Lv.37 进化） · 蟾蜍王(537) · 达摩狒狒(500) · …
```

- 正主：只写 `名称(图鉴号)`
- **替补**：`名称(号)（替补 前置名 Lv.当前，练到 Lv.N 进化）` —— 并**真的进队**
- 真没有：`名称(号)（缺）`
- 本地区等级上限练不到那个门槛时，追加 `，本地区上限 Lv.38`，不画饼

### 凑人逻辑：正主 → 前置形态 → 才算缺

`resolveGuideTeam` 原来只按物种号精确匹配，手里有 495 藤藤蛇也认不出 497 君主蛇要它。
现在多了一层 `guideStandIn`：

1. `guideAncestorOptions(id)` 从目标往上爬**两层**（三段进化：495 → 496 → 497）
2. 同层优先等级高的个体；已占用的家族不重复上（`teamIdentity`）
3. `need` 取**最后那一步**的门槛 —— 手里只有 495 时要报「练到 36」，
   报成第一段的 17 会让人以为早该进化了（这条专门有测试守着）
4. 没有前置形态才算 `missing`，缺人拦截逻辑不变

`entries` 按攻略行原顺序保留全部条目（含缺的），面板据此逐格列出。

### 为什么这条路成立

游戏的经验是**队伍全员共享**（`app.79501d32e8.js`：

```js
const Et = qa * (tt ? s.XP_ACTIVE_BONUS : 1) * (buddy…) * (offline…) * p.buffMult("xp");
```

`tt = l.allies.includes(uid)`，只有上场的吃 `XP_ACTIVE_BONUS`，其余按 1 倍照拿）。
2026-12-05 真机实测：藤藤蛇 Lv22 塞进第五队，**90 秒升到 23 并自动进化成青藤蛇**，
人根本不用上场。所以「放进去陪练」不是权宜之计，是正路。

### 顺手补的两处

- `guideTeamPlan.details[].reason` 对替补写明「练到 Lv.N 进化成 X(号)」，
  免得用户看到队里多了只小怪以为算错
- `applyGuideTeam` 在上阵后把替补串追加到 `teamStatus`（放在 `applyRecommendedTeam` 之后，
  否则会被它那句「已应用：…」覆盖掉）

### 测试

- `tests/guide-standin.test.mjs`（新增 9 条）：整行齐全 / 有前置就顶上 /
  两段链取最终门槛 36 而非 17 / 前置已超门槛仍算替补 / 一样都没有才算缺 /
  面板六只全列并标「（缺）」「（替补 … 练到 Lv.37 进化）」/ 地区上限练不到要写明 /
  替补阵容允许上阵 / 计划里写明替补原因
- 全量 226 条全绿；`.cache/mutate-0232.mjs` 3/3 捕获（改门槛、关掉替补、丢条目各一枪）

## 0.22.31 — 2026-12-05（私人构建）

用户 09:50：

> 你验证一下缺的那几只能不能收集。有个画石羽毛复活的。我不知道怎么搞，你看一下攻略，或者是看一下游戏包

### 先查清楚：缺的那几只是怎么来的

拿当前存档（ch70 / dex 392 / owned 349）对着 `GUIDE_TEAMS` 里「合众·火主」剩下的 8 行算，
缺 12 只。逐只回溯来源后，只有一类是**助手拿不到**的：

| 缺口 | 来源 | 助手能做吗 |
|---|---|---|
| 蟾蜍王 537 | 圆蝌蚪 535 @ch68 矢车森林 → Lv25 → Lv36 | ✅ 抓小的练级 |
| 流氓鳄 553 | 混混鳄 552 @ch69 古代城 → Lv40 | ✅ |
| 电蜘蛛 596 | 电电虫 595 @ch70 5号道路(storm) / ch72 电气石洞穴 → Lv36 | ✅ |
| 坚果哑铃 598 | 种子铁球 597 @ch72 电气石洞穴 → Lv40 | ✅ 章节解锁后 |
| 齿轮怪 601 | 齿轮儿 599 @ch72 → Lv38 → Lv49 | ✅ 章节解锁后 |
| 双倍多多冰 584 | 迷你冰 582 @ch71 冷冻仓库 → Lv35 → Lv47 | ✅ 章节解锁后 |
| 大宇怪 606 / 泥巴鱼 618 / 劈斩司令 625 / 勇士雄鹰 628 / 秃鹰娜 630 | ch74 / ch83 起野外 | ✅ 章节解锁后 |
| **始祖大鸟 567** | **始祖小鸟 566，只能化石复活** | ❌ 助手没有这条通路 |

而 567 出现在剩下**每一个**指南行里（70、71、72、73–74、75、76、76、77–82）。

### 化石复活在游戏里是怎么做的

`app.79501d32e8.js`：

```js
else if (tt.kind === "trade") {
  const _t = tt.offers.filter(([ps]) => p.keyHeld(ps) > 0);   // 只列你身上带着的化石
  _t.length && Xa.push({ ...Et, type: "gift", gift: {
    key: "trade:" + tt.name,
    choices: _t.map(ps => ps[1]),            // 复活出来的那一只
    trade: Object.fromEntries(_t.map(([ps, mn]) => [mn, ps])),
    level: h.levelAt(l, tt.level, true),     // 复活出来的等级
    text: tt.text }});
}
```

也就是说：**化石复活点是一个 `kind:"trade"` 的剧情节点，只有背包里带着那块化石时才会出现，
界面长得和「礼物选一只」完全一样（`.hatch-fx.gift` + `.gift-ball`）。**

四个复活点（构建时这些细节被裁掉了，所以写死在 `FOSSIL_REVIVES`）：

| 章节 | 节点 | 地点 | 化石 → 复活 |
|---|---|---|---|
| ch6 深红徽章 | 5 | 红莲岛研究所 | helix 螺旋 / dome 甲壳 / old-amber 古代琥珀 |
| ch36 平衡徽章 | 7 | 得文公司 | root 根状 / claw 爪子 |
| ch48 煤炭徽章 | 13 | 黑金炭坑博物馆 | skull 头盖 / armor 盾甲 |
| ch67 基础徽章 | 6 | 七宝博物馆 | cover 背盖(564) / **plume 羽毛(566)** |

用户存档里 `items["plume-fossil"] = 1`、`adv.gifts["fossil-unova"] = true`
——**羽毛化石早就拿到了，一直躺在背包里没去复活**（荒野名胜区 ch69 的那个二选一，
选了羽毛）。始祖小鸟复活出来是 Lv25，进化成始祖大鸟要 Lv37。

### 因此改了一处真 bug

0.22.30 的降级链是「缺人 → 切图鉴收集」。但收集队列只认野外 / 定点，
**化石、赠礼、博物馆交换都不在里面**。于是 ch70 这种「缺一只只能靠化石」的情况会：
切到图鉴收集 → 队列里根本没有它 → 空转，还把已经跑着的推图目标丢掉。

现在先算一遍「缺的这几只助手能不能自己搞到」（`guideObtainable`：野外/定点有落点，
或前置进化有落点 —— 抓小的练级进化是收集模式会走的路）：

- 至少有一只抓得到 → 照旧切收集，日志里额外标出「哪几只助手抓不到，得手动」
- **一只都抓不到 → 不切模式**，直接把「去哪弄」报出来：

```
甲虫徽章：攻略阵容缺 1 只，且都不是助手能抓到的 —— 始祖大鸟(567)。不切图鉴收集；
靠羽毛化石（plume-fossil）复活：这块化石在背包里 → 基础徽章 · 七宝博物馆（第 7 个节点）
```

按「重新生成阵容」缺人时也会带上这句，不再只报「缺谁」。

### 测试

- `tests/guide-fossil.test.mjs`（新增 5 条）：`FOSSIL_REVIVES` 逐条对上 DATA 里真正的
  `kind:"trade"` 节点、这 9 只确实没有野外/定点来源、化石链要往前置进化爬一层、
  抓不到时不切模式、缺人上报必须带「去哪弄」
- 全量 217 条全绿；`.cache/mutate-02231.mjs` 5/5 捕获
- `.cache/audit-guide-gaps.mjs` / `.cache/audit-species.mjs` 是这次的只读审计脚本，
  下次再问「这只从哪来」直接跑

## 0.22.30 — 2026-12-05（私人构建）

用户给了 `pokecatch攻略.pdf`，要求两件事：

> 增加一个内置攻略阵容的选项，我开启后点击重新生成阵容根据这个攻略自动帮我上阵，如果没有就标出没有哪些角色

> 推图卡关，模拟失败后自动切换攻略阵容模式，如果攻略阵容角色不满足就切换图鉴收集模式

### 这份攻略是什么

机器生成的：C++ 战斗模拟器跑完整章节点，逐章给出「不换人也能零死亡打通」的六人阵容。
基准写得很干净 —— `shiny=false / rank=0 / taste=null`、不吃增益树果、等级不超过本章 `levelCap`，
主线零传说、零游戏城兑换、遵守地区隔离。终局约 Lv.94–98 微压级通关联盟。

局限也明确：**只给六个人名，不给招式/树果/道具**；数据基于 `v0.5.18 / adf601dce2`
（当前是 `79501d32e8`）；只覆盖 Ch.0–82，番外与精英联盟不在内。所以它是「阵容表」，
不是「操作手册」—— 正好符合用户要的「自动帮我上阵」。

### 抽出来的表

`GUIDE_TEAMS`（在 `src/template.user.js` 顶部，构建时原样带进产物）：

```js
kanto: {
  starter: { 草主: "妙蛙种子", 火主: "小火龙", 水主: "杰尼龟" },  // 自动选路线用
  草主: [{ c: [0, 0], lv: 20, t: ["妙蛙草","地鼠","拉达","皮卡丘","大针蜂","比比鸟"] }, …],
}
```

- **15 条路线** = 5 地区 × 3 御三家，**115 行**，逐行对应原 PDF 的表格
- 名字是中文名，运行时用 `DATA.species` 反查 id（反查不到的记进 `runtime.guideUnmapped`，不静默丢）
- 合众 Ch.66 那三行原文只有 5 只 —— 开局还没解锁第六只，不是漏抄
- 测试里锁死了：**0 个名字查不到**、**没有一行超过该章 `levelCap`**、**章节段不越出本地区**

### 三条功能

**① 开关 + 路线**（team 页签「攻略阵容」卡片）

`settings.guideTeam` 打开后，「重新生成当前目标阵容」不再走本地推荐算法，直接按攻略上阵。
路线默认 `auto`：按当前地区 + 玩家手里实际有的那只御三家（用 `DATA.evolutions` 从开局主角
往上找整个进化家族）挑；也可以从下拉里写死 15 条之一。

**缺人不硬上** —— `resolveGuideTeam` 只统计「表里有、手里没有」的，缺谁就报谁：

```
甲虫徽章 · 攻略阵容 · 参考 Lv.36 · 缺 大针蜂(15)、拉达(20)
```

面板上那行小结（`data-guide-hint="team"`）实时跟着章节走，不用等按按钮。

**② 绕过「模拟不通过就不换队」**

上游铁律：`applyRecommendedTeam` 里整章模拟不过就一个都不换。攻略阵容不是本地模拟出来的，
拿这条把它拦下等于功能白做，所以加 `!plan.guide` 两处放行（换成队 / 记账），
**只在 `settings.guideTeam` 打开时**才会产生带 `guide: true` 的 plan。默认路径一字未动。

**③ 卡关降级链**（`guideStuckFallback`，挂在 `pushTick` 的 dead-end 分支）

```
整章模拟不过
  ├─ 攻略阵容人齐   → 按攻略上阵，本轮回 true（不再空转）
  └─ 攻略阵容缺人   → 记下缺谁 → startMode("collect") 去把缺的抓回来
```

十分钟限一次（`GUIDE_RETRY_MS`），免得同一章反复切模式把图鉴收集搅碎；
切换开关或换路线都会清掉这个计时。放在 `deadEnd` 记账**外面**：`deadEnd` 管的是日志不刷屏，
降级是要真动手，两者节奏不同。

### 测试

- `tests/guide-team.test.mjs`（新增 13 条）：数据完整性（15 条路线 / 115 行 / 名字全可查 /
  不超 `levelCap` / 不越地区）、按钮优先走攻略、`!plan.guide` 两处守卫、缺人不硬上、
  降级链两个分支、十分钟限流、下拉校验、面板小结
- `tests/push-stability.test.mjs`：第一条断言跟着新守卫改成 `if (pushChapter != null && !plan.guide)`
  —— 守的意图不变（老账本必须先重跑再比较），只是多了攻略例外
- `.cache/mutate-02230.mjs`：8 条变异全部被抓

## 0.22.29 — 2026-12-05（私人构建）

用户 09:00 看图发现：地图详情里明明有「重玩本章」/「重新开始」，助手却每次都
「转去别的地图中转，再转回来」—— 两次完整的地图交互只为重置一章。

### 游戏本来就给了一键重置

`app.79501d32e8.js` 里：

```js
function Ls(Je, le) {
  const Qe = ra.state;
  return Qe.event || Qe.zone || Qe.tower || Qe.league || Qe.chapter < Je || Qe.chapter > le
    ? ""
    : `<button class="btn outline mp-restart" data-restart="${Je}">${e("Recommencer")}</button>`;
}
restartChapter(t) { De.setChapter(t) && (fe = "", ba = null), a.App.show("adventure"); }
```

`setChapter` → `buildChapter` 重新抽节点 + `healTeam` + `save`。
也就是说**一下点击就重置完，还顺手回满血**。

渲染条件只有三条：在地图里、不在 `zone/event/tower/league`、`当前章 >= 目标章`。
所以目标章还没打到（在前方）时按钮确实不存在 —— 这就是用户问的「有的地图没有」。

### 为什么原来只能中转

`switchChapter()` 进门第一句：

```js
if (group.some((item) => item.index === initial.adv.chapter) && !zone && !event && …) {
  return initial.adv.chapter;   // 已经在目标章 → 直接返回
}
```

`resetChapter()` 本来就在目标章里，于是这句把 `restart: true` 整个吞掉，
`switchChapter(…, { restart: true })` 等于没调用。于是只剩中转这一条路。

改成 `if (!restart && …)`：带 `restart` 的调用不再早退，正常去地图上点那个按钮。

### 现在的顺序

1. 这个种类在别的章节也有 → 去别的章节（不变，天然换一张新图）
2. **`plan.chapter <= 当前章` 且不在特殊界面 → 点「重玩本章」**（新增）
3. 都不行 → 中转章节（保留兜底）

判据用 `<=` 而不是 `===`：游戏是 `当前章 >= 目标章` 就渲染，目标章在身后时也能一下点回去。

日志两种都写明：`本轮节点已刷完，重玩本章：基础徽章` / `中转已完成，立即返回：…`。

### 测试

- `tests/chapter-reset.test.mjs`（新增 3 条）：重玩要排在兜底中转之前、`switchChapter`
  早退不能吞掉 `restart`、两条路的日志分得开。
- `.cache/mutate-02229.mjs`：5 条变异全部被抓。

## 0.22.28 — 2026-12-05（私人构建）

真机 08:43：用户报「培育屋、地下依旧卡着」—— 两个开关都开着、2 颗蛋已到点、
地下还有 8 趟一次没派，面板上却一直挂着 **「战斗进行中，等这一场打完」**。

### 那句提示永远不会变成假

推图模式下每 500ms 读一次存档、连采 60 次，`adv.battle` **100% 为真**：

```
B-10 B-10 … B-10 B-11 B-11 …      ← 60/60，中间没有一帧是空的
```

战斗一场接一场，切换只在几毫秒内发生。而 `manageDailyAuto` 进门第一句就是：

```js
if (save?.adv?.battle || save?.adv?.pending) return autoSkip(t("autoSkipBattle"));
```

于是培育屋和地下通道被永久饿死 —— 提示写着「等这一场打完」，可那一场永远打不完。

### 切页面并不会打断战斗

同一时段把页面停在培育屋页 12 秒，章节节点照样 **11 → 0 → 1**（0 是团灭重置，
`deaths` 3099 → 3100 对得上）。游戏自己的推进和当前看哪一页无关，
`pensionAutoTick` 里早就写着这条结论，外层这句判据跟它是矛盾的。

### 改成只避让真正要避让的

三处（`manageDailyAuto` 推图分支、`pensionAutoTick`、`undergroundAutoTick`）统一收窄成：

```js
if (save?.adv?.pending) return …;   // 碑文这类当场要做选择的
```

弹窗判断（`gameOverlayOpen()`）保留，空闲分支仍然保留 `adv.battle` ——
那时候用户在自己玩，抢屏幕才是打扰。

### 顺手把面板说清楚

推图分支原来不写培育屋的提示，面板停在上一次的旧话，「在等倒计时」和「卡住」长得一模一样。
抽出 `notePensionWait()`，两条路径共用。

### 三种结局在日志里分开

用户 08:48 问「收集怎么自动变空闲了，是完成了还是有 bug」—— 因为「跑完了」和「被点了停止」
当时都只写一句含糊的话。现在：

| 结局 | 日志 |
| --- | --- |
| 跑完了 | `图鉴收集完成：unova 已没有可自动刷取的缺失目标，剩余只能靠进化 / 孵蛋 / 交换 / 特殊事件，已进入等待状态` |
| 手动停 | `普通图鉴收集已停止（点了「停止」）` |
| 卡住 | 不变（`[STUCK]` 由外部守护记） |

### 游戏包 79501d32e8

官方又打包了一次。新旧包各构建一遍再 diff，全文件只有 `appBuild` / `langBuild` 两个字段不同，
数据逐字节一致，已加进 `COMPATIBLE_APP_BUILDS`。

### 测试

- `the underground keeps levelling the team while the story is pushing`：断言推图分支里
  **不许**出现 `save?.adv?.battle`，`pending` 守卫要排在派单之前。
- `the daily ticks themselves only yield to a pending choice, not to a battle`：外层放行、
  里层不放行等于白改，两个 tick 各查一遍。
- `the panel explains what the incubator is waiting for on both paths`：两条路径都要写提示。
- `finishing the dex collection reads differently from stopping it`：三种结局文案互斥。
- `.cache/mutate-02228.mjs`：6 条变异全部被抓。

## 0.22.27 — 2026-12-05（私人构建）

真机 07:10–08:11 整晚监控现场：推图模式，**页面停在团体战首页**，章节 70 卡在节点 0/29，
日志最后一条是「未应用：没有通过整章校验的阵容（3/5）」—— 一小时里只在 0 和 29 之间晃，
中间被外部守护强制重启了六次，每次都只是短暂恢复。

### 两条判据都够不着

`strandedBattle` 只在**存档写着** `adv.battle` / `adv.pending` 时才动手：

```js
if (!save?.adv?.battle && !save?.adv?.pending) return false;
```

可这次存档里干干净净 —— 游戏没在打，只是页面被留在团体战页。于是这条不认。

另一条 `backToAdventure` 依赖 `adventureStalled`，而它的 key 里含 `zone.id`：

```js
const key = [chapter, node, league, tower, save?.adv?.zone?.id || ""].join("|");
```

游戏反复进出宝可梦中心回血，`zone.id` 一直在变 → `advAt` 被反复刷新 → 四分钟永远攒不满。
两边一起失效，页面就没人拽回来了。

### 加一条独立计时

```js
const STRANDED_AWAY_MS = 90_000;

function strandedAdventure(save) {
  if (!runtime.mode || runtime.mode === "idle") return false;
  if (!adventureAway()) { runtime.awaySince = 0; return false; }   // 回家就清零
  if (runtime.busy) return false;                                  // 换队/地下通道时别抢
  if (document.querySelector("#arena")) return false;               // 真在打
  if (save?.adv?.battle || save?.adv?.pending) return true;         // 存档说在打：立刻切
  const now = Date.now();
  if (!runtime.awaySince) { runtime.awaySince = now; return false; }
  return now - runtime.awaySince >= STRANDED_AWAY_MS;              // 漂够 90 秒就切
}
```

`tick()` 里的救援分支改用它。判据从「存档说在打」放宽到「存档说在打 **或** 漂够 90 秒」，
不再依赖那个会被 `zone.id` 反复重置的四分钟。

### 五条变异测试

`.cache/mutate-02227.mjs` 逐条改坏确认测试会红：救援退回旧行为、宽限期改无限长、
回家不清计时、tick 换回旧函数名、忙的时候也抢页面 —— **5/5 捕获**。

其中「宽限期改无限长」第一次漏了：测试拿 `adventureHarness().STRANDED_AWAY_MS` 自己构造时间差，
常量改大测试也跟着改。改成写死断言 `90_000` 才抓到。

---

## 0.22.26 — 2026-12-05（私人构建）

真机 00:22 自检现场：报告里有一行 `战败次数：[object Object]`。

### `adv.deaths` 不是数字，是按章节索引的表

存档里它是这个形状：

```json
{"0":6,"1":13,"2":788,…,"68":40}
```

自检直接 `String(adv.deaths)`，于是打印出 `[object Object]` —— 排查时最想知道「这个节点到底死过多少次」，
恰恰被吞掉了。

改成读本章那一格，再附累计：

```
战败次数：本章 41 · 累计 3000
```

数字类型的老存档、以及没有这个字段的存档都还照原样走（`7` / `0`），不会因为兼容写法报错。

### 一条测试锁住它

`tests/self-check.test.mjs` 加了 `the defeat counter reads the per-chapter table, not a bare number`：
四种输入（有表、表里没这章、完全没字段、老式纯数字）逐个断言，并显式禁止输出里出现 `[object`。

---

## 0.22.25 — 2026-12-05（私人构建）

真机 00:00 现场：面板写着「任务 推图」，进度卡在 **4/28**，日志最后一条是 23:57:28，
**八分钟一个字没动**。页面停在团体战首页，底部两个按钮「重新开始 / 继续」谁都没人点。

### 存档说「在战斗」，人却不在战斗页

`tick()` 里有一条早退：

```js
if (current.adv.battle || current.adv.pending || current.adv.zone?.riddle || current.adv.zone?.elite) {
  renderStatus();
  return;                 // ← 每轮都从这里出去
}
```

它只看**存档**。而 `adv.pending` 在「章节打了一半、等玩家点继续」时会一直是真 ——
偏偏这个状态要**在冒险页上点「继续」才会消失**。于是：

1. `prioritizeDailyRaid` 检查完每日团体战，把页面留在团体战首页；
2. 存档里 `adv.pending` 还挂着（推图有未完成进度）；
3. 每轮 tick 都在上面那条早退 —— 不切页、不推进、不写日志；
4. 而 `backToAdventure` 排在它**后面**，永远轮不到。

两边一起死等：游戏不在冒险页就不推进，助手因为「存档说在战斗」就不切页。

### 加一条救援分支

```js
// 存档说还有战斗/进度等着继续，人却停在团体战、队伍、图鉴这些页面 ——
// 这不是"可能停错了"，是确定停错了。
function strandedBattle(save) {
  if (!save?.adv?.battle && !save?.adv?.pending) return false;
  if (document.querySelector("#screen-adventure.active, #screen-map.active")) return false;
  if (document.querySelector("#arena")) return false;   // 有战斗界面 = 真在打，别抢
  return adventureAway();
}
```

`#arena` 是关键判据：它只在真正开打时存在。没有它就不是「正在战斗」，
而是打完没清干净、或者被别的任务打断后停错了页面。

救援排在早退**之前**，并且**不等 `adventureStalled` 的四分钟** ——
那是给「可能停错」用的缓冲，这里已经确定停错。切页仍然拿锁、仍然等
`#screen-adventure.active` 真的出现，只记一条日志。

### 验证

全量 **190 项全绿**（188 + 2）。`tests/evolve-stuck.test.mjs` 增加两条：

- `adv.pending` / `adv.battle` + 不在冒险页 + 无 `#arena` → 必须认出来；
  回到冒险页、有 `#arena`、有弹窗、存档不欠战斗 → 一律不许动；
- 救援分支必须排在 `if (current.adv.battle || current.adv.pending …)` 之前，
  否则等于没写；且必须拿锁 + 等页面。

反向验证 4/4 全抓到（`.cache/mutate-02225.mjs`）：救援永不触发、去掉 `#arena` 判据、
去掉「不在冒险页」判据、忽略 `adv.pending` —— 每一种都变红。


## 0.22.24 — 2026-12-04（私人构建）

真机截图：画面中央一个晶洞，写着「点击晶洞把它敲开」，助手一动不动。
左侧进度「第 4 步 / 共 28 步」—— 这一章刚团灭重开，晶洞还压在上面。

### 晶洞不是按钮，是 canvas

游戏包里的 `GeodeFx`（`.gd-fx`）：

```html
<div class="gd-fx"><div class="gd-stage">
  <canvas></canvas>                                   ← 敲它
  <div class="gd-hint">点击晶洞把它敲开</div>
  <button class="gd-skip" hidden>Passer ⏭</button>     ← 一开始藏着
  <button class="btn gold gd-ok" hidden>Super !</button>
</div></div>
```

```js
B.addEventListener("pointerdown", Y);            // B = canvas
$e(".gd-skip").onclick = () => { …; de() };      // 跳过
$e(".gd-ok").onclick  = () => { …; U() };        // 收下
```

`Y()` 里第一件事就是：

```js
g.phase = "hit", g.taps++,
$e(".gd-hint").hidden = !0,      // 提示消失
$e(".gd-skip").hidden = !1,      // ★ 跳过按钮这才显形
```

也就是说：**不先敲一下 canvas，整层里没有任何东西可点**。旧代码只会找按钮，
`fxTapTarget()` 返回 `null`，`tapThroughFx()` 直接 `continue` 到下一层 —— 于是永远停在那儿。

### 两个改动

**1. 加一条晶洞路径**（`fxRockTarget`）：

```js
function fxRockTarget(layer) {
  if (!layer.matches(".gd-fx")) return null;
  const hint = layer.querySelector(".gd-hint");
  if (!hint || hint.hidden) return null;          // 敲过了就交给按钮
  return fxVisible(layer.querySelector("canvas")) ? layer.querySelector("canvas") : null;
}
```

返回 canvas 之后，`tapThroughFx` 照常 `pacedClick` + `nudgePointer` ——
游戏只听 `pointerdown`，而敲打只看次数（`g.taps++`）不看坐标，所以派发到 (0,0) 也有效。

**2. `hidden` 的「跳过」不再被当成"正在淡入"**

旧判据是 `!node.disabled && node.dataset.gone !== "1"` → `return null`（等它淡入）。
但晶洞/升级动画一开始把「跳过」藏在 `hidden` 里，那不是"0.4 秒后要出现"，
是在等玩家先敲。补一个 `!node.hidden` 就分开了。

### 验证

全量 **188 项全绿**（183 + 5）。新增 `tests/geode-fx.test.mjs`：

- `.gd-fx` + hint 可见 → 返回 canvas，且必须**排在等淡入之前**；
- hint 消失 → 交回给 `.gd-skip`；
- `hidden` 的 skip 不拦 `.gd-ok`，但**未 hidden 且 opacity 低**的 skip 仍然要等；
- `.rk-fx` 里也有 canvas，但它没有 `.gd-fx`，绝不能被当成晶洞。

反向验证 5/5 全抓到（`.cache/mutate-02224.mjs`）：删掉晶洞分支、去掉 `!node.hidden`、
去掉 `.gd-fx` 判断、去掉 `hint.hidden` 判断、把晶洞判断挪到可见 skip 之前 —— 每一种都变红。


## 0.22.23 — 2026-12-04（私人构建）

排查通道。没有新功能，只有一层「随时能问它现在什么状态」的只读自检。

### 为什么需要它

远程排查一直是靠截图 + 日志片段猜。想在页面里直接跑一段代码看状态，
试过三条路都不通（2026-12-04 实测）：

- WorkBuddy 内置浏览器能力只有 `navigation / screenshot / cua / dom_cua`，**没有执行通道**；
- `F12`、`Ctrl+Shift+J` 全被禁，DevTools 打不开；
- 地址栏敲 `javascript:` 进不去（键盘事件被页面吃掉），也不支持装扩展。

也就是说：**能点、能读 DOM、能截图，但不能执行代码**。那就不执行 ——
把该看的字段全摊成一段文本，点一下按钮、读 DOM 就等于拿到了快照。

### 诊断页新增「自检」

```
【页面】      构建号 / 当前页面 / 弹窗遮罩 / 全屏过场 / 是否离开战斗页
【推图进度】  章节节点 / 地区 / 进度停了多久 / 是否判定卡住 / 上次切回战斗页 / 战败次数
【任务】      模式 / 暂停 / 忙 / 尝试次数 / 目标 / 阵容状态 / 卡点提示
【第五队】    每只的等级 / 本地区上限 / 还差几只没到顶
【每日任务】  糖果 / 培育屋 / 方块 / 地下 / 团体战 五行，开关 + 完成 + 说明
【地下通道】  游戏记的次数 vs 我们记的次数 / 还能派 / 待领 / 在跑的槽位
【当日记账】  candy* / ugSent* / raidDoneDay / bloc* / 巴黎日
【最近日志】  最后 6 条
```

后面跟着「复制结果」，直接贴到 Issue 里就行。

### 只读是硬约束

自检全程不碰页面、不改设置、不写存档。唯一会出问题的是地下计数校正 ——
`ugAutoWork` 里每天允许校正一次、那一步会写 `settings.ugSentCount`。
自检顺手把它用掉，就等于偷走了当天的校正额度，所以给整条链加了 `dryRun`：

```js
function ugAutoWork(save, { dryRun = false } = {}) {
  …
  if (!dryRun && bySelf === 0 && byGame > 0 && settings.ugSentFixDay !== ugParisDay()) { … }
}
function dailyChecklist(save, { dryRun = false } = {}) {
  const work = ugAutoWork(save, { dryRun });
}
```

自检走 `dryRun: true`，`tick` 和面板走的还是原来那条。

### 顺手：游戏重新打包了（6cf4932077 → d9070633e4）

写这一版的时候正好撞上官方换包。查了一遍，**功能没变**：

| 检查项 | 结果 |
|---|---|
| 文件长度 | 3536464 → 3536464，一字节不差 |
| 首个差异 | 偏移 217，`Co` → `$o`（变量名映射） |
| 30 个关键符号的出现次数 | `side-chapter` / `fx-skip` / `lk-evo` / `teamSets` / `pointerdown` / `data-gone` … 全部相同 |
| 语言包 | `41c9f7ee07`，没动 |
| CSS | `332186ee71`，没动 |
| `window.BUILD` | `451b9f1a63`，没动 |

也就是说，只有混淆器的随机种子变了（`879907444` → `4105280082` 那一片）。
构建基线跟到 `d9070633e4`，旧 hash 留在兼容列表里 —— CDN 还在发旧文件时不会被误判成未验证。

### 验证

全量 **183 项全绿**（178 + 5）。新增 `tests/self-check.test.mjs`：

- 报告函数体内不许出现 `saveSettings(` / `pacedClick(` / `dispatchEvent(` / `notifyUser(` / `localStorage.setItem`；
- 八个段落一个不能少，卡住判据（`adventureStalled`）、离页判据（`adventureAway`）、过场层必须在内；
- `dryRun: true` 时 `ugSentCount` 不动、`ugSentFixDay` 不被占、不写盘、不记日志；默认调用照样校正；
- `dailyChecklist` 必须把 `dryRun` 透传下去。

反向验证 5/5 全抓到（`.cache/mutate-02223.mjs`）：去掉 `!dryRun`、把 `{ dryRun }` 改回 `{}`、
自检改用实时清单、报告里塞一句 `saveSettings()`、删掉卡住判据 —— 每一种都让测试变红。

### 关于旧的「战斗调试模式」

保留，但它解决的是另一类问题：配队决策、节点推进、团灭原因（IndexedDB 里按章节存）。
**默认关闭**，而且覆盖不到现在真正在出问题的三类 —— 过场卡死、页面漂移、每日任务记账。
自检补的就是这一层：不用开开关、随时能看。


## 0.22.22 — 2026-12-04（私人构建）

真机截图：第五队六只全是 **Lv.27**，日志却说「队里还有 **1 只**没到本地区上限 Lv.27」。

### 判据用错了对象

```js
const { cap, below } = teamBelowCap(save, planMons);   // planMons = 模拟阵容
```

`planMons` 是**整章模拟用的候选阵容**，不是真正上场的第五队 —— 里面可能混着没上场、
或者等级不一样的个体。而 `below` 这个数直接决定「是在练级还是真卡住」：

- 算成 1 → 一直安慰「接着打还会继续涨经验」，实际全队已顶上限、再打是 0 经验；
- 算成 0 → 红字报警 + 通知。

改成读第五队：

```js
const teamMons = (save.teamSets?.list?.[4] || [])
  .map((uid) => (save.mons || []).find((mon) => String(mon.uid) === String(uid)))
  .filter(Boolean);
const { cap, below } = teamBelowCap(save, teamMons.length ? teamMons : planMons);
```

第五队为空时才退回模拟阵容（那种情况下 `planMons` 也是空的，会走「候选池没有能出战的」分支）。

### 顶到上限还打不过，得喊人

以前这种情况只记一条红字，然后助手什么都不做 —— 玩家看到的是「面板一片红但没动静」。
现在补一条桌面通知：全队都到上限了、再打 0 经验、得换属性/换阵容或者先推别的章节。
`runtime.deadEnd` 保证同一条死胡同只喊一次。

### 验证

全量 **178 项全绿**。`tests/daily-auto.test.mjs` 增加三条断言：
上限判断必须读 `teamSets.list[4]`、空队才退回模拟阵容、全队顶上限必须 `notifyUser`。

反向验证（`.cache/mutate-02222.mjs`，2 条变异全红）：退回用 `planMons`、去掉通知。

## 0.22.21 — 2026-12-04（私人构建）

0.22.20 装上之后的实机日志，两个毛病：

```
23:00:39 回到战斗界面：停在别的页面时游戏不会推进
23:00:22 回到战斗界面：停在别的页面时游戏不会推进
23:00:03 回到战斗界面：停在别的页面时游戏不会推进
23:00:40 队伍练了 +54 级（全队合计 Lv.158）
```

### 一、「回到战斗界面」每十几秒一次，日志被刷满

上一版把判据写成「现在在不在冒险页」，于是只要助手自己刚切过页（换伙伴、配队），
下一个 tick 就把它拽回来，还记一条。

**盯了六分钟实机才发现，这个判据本身是错的**：游戏在「进度」页、图鉴页照样推进战斗
（进度从 16 步一路涨到 17 步，页面根本没在冒险页）。真正卡住那次（14:25）是**进度停了**。

改成看**进度停住了多久**：

| 判据 | 结果 |
| --- | --- |
| 章节 / 节点 / 联盟 / 塔 / 区域变了 | 重新计时，不管 |
| 同一进度未满 4 分钟 | 不管（游戏只是在别的页面推进） |
| 同一进度满 4 分钟 + 距上次切页满 5 分钟 | 才切回战斗界面 |
| 同一个「卡住」十分钟内 | 只记一条日志 |

### 二、`+54 级` 是换队算出来的假数

`teamLevelNote` 只比较「第五队合计等级」，而队伍从平均 17 换成平均 26 时，
差值就是 +54 —— 看起来像一次涨了 54 级，纯误导。

两道闸：

- `runtime.teamMembers` 记成员 uid，**成员变了就不报**「练了」；
- `teamLevelNote` 里单次涨幅超过 6（一队六只各涨一级的上限）直接不报。

### 顺带确认（实机，不是改代码）

- **地下已经修好**：0.22.20 的计数校正生效，日志外看到「今日剩余 6/8 · 槽位 1/1」，
  远征派出去了，提示变成「N 秒后再看」。
- **推图在原地重开**：第 2 步 / 共 28 步，阵容走完 2/3 个节点、打完剩 0% 血。
  这不是 bug —— 队里还有 1 只没到本地区上限 Lv.27，接着撞就是在练级（0.22.15 定的策略）。

### 验证

全量 **178 项全绿**。`tests/evolve-stuck.test.mjs` 换成三条更贴行为的用例：
进度在动不算卡住 / 满四分钟才算 / 五分钟一次 + 日志十分钟一条。
`tests/level-progress.test.mjs` 增加「换队不报练级」和「单次涨幅上限 6」。

反向验证（`.cache/mutate-02221.mjs`，4 条变异全红）：不看进度就切页、去掉五分钟节流、
去掉日志去重、把成员判断去掉。

## 0.22.20 — 2026-12-04（私人构建）

两条真机反馈，都是「画面定住、面板一切正常」：

```
13:33 卡在进化界面了，下方有个跳过
14:25 这边好像卡住了 …… 要到当前进度，左上角那个战斗界面才行
```

### 一、进化界面：点「继续」永远不动

查游戏包，所有全屏过场共用一套「跳过」按钮工厂（`De(ee)`），但**推进方式分两种**：

| 元素 | 挂的是什么 | 我们的 click 管不管用 |
| --- | --- | --- |
| `.fx-skip`（Passer ⏭） | `onclick` | 管用 |
| 其余全部（孵化 / 徽章 / 进化 / 实验室链接） | `skip.tap(V.el)` —— **等容器上的 `pointerdown`** | **不管用** |

进化序列的收尾是这样：

```js
async function Ue(V){
  V.skip.hide(),                    // 「跳过」藏起来（disabled + data-gone）
  V.tap.animate(…),                 // 「点击继续」淡入
  await V.skip.tap(V.el)            // ← 等 .rc-fx 容器上的 pointerdown
}
```

`element.click()` 只派发 click 事件、**不含 pointerdown**。所以进化动画播完、
「跳过」消失之后，只剩「点击继续」——点多少下都不动，整段推图停在那儿。

和 0.22.17 的礼物界面是同一个坑，那次只修了礼物层，通用过场没修。这次补 `nudgePointer()`：
点完「继续」再派发一次 `PointerEvent("pointerdown")`，冒泡到层容器。
`.fx-skip` 排除在外 —— 它自己有 onclick，而它又 `onpointerdown = e => e.stopPropagation()`。

### 二、忙碌时过场层没人管，把动作拖成 15 秒超时

`tick()` 看到 `runtime.busy` 就直接 return。而进化层弹出的时机正是战斗结算 ——
此时「自动伙伴练级」正在 `exclusive` 里等「宝可梦详情」，隔着遮罩必然超时（13:33:42 那条）。
超时释放锁之后再来一轮，又是超时；日志一片空白，看起来就是助手死了。

改成：忙碌分支里也先处理过场层（`tapThroughFx({ force: true })`）。
过场层压在最上面，点掉它是**帮忙**，不是抢。force 时不再抢锁（抢了必然失败），直接点。

### 三、停在别的页面 = 游戏不推进，助手也不推进

游戏**只在 `#screen-adventure.active` 时推进战斗**。换伙伴（`setBuddyThroughGame`）、
配队、看详情都会把页面切走，而 `setBuddyThroughGame` 的 `finally` 只关详情卡和清搜索框，
**从不切回冒险页**。于是：游戏不动 → 存档不变 → 助手以为没事 → 双向卡死，
玩家必须手动点一下左上角「战斗」才继续。

新增 `adventureAway()` / `backToAdventure()`，每个空闲 tick 在 `pushTick` 之前确认一次：

| 判据 | 结论 |
| --- | --- |
| `#screen-adventure.active` 或 `#screen-map.active` | 不算离开（地图页是推图路径上的正常页面） |
| 有弹窗 / 过场层 / 危险确认框 | 不算离开（别的分支负责） |
| 标签栏都没有（标题页之类） | 认不出来，不乱点 |
| 其余任何页面 | 点回战斗界面，等 `#screen-adventure.active` |

6 秒宽限：别的任务刚切过页时不抢，让它把自己的事做完（`runtime.lastScreenAt`）。

### 四、地下通道整天不派：我们自己的计数虚高

真机同时问「为啥现在没做地下」——面板写着「今日剩余 **7 / 8** · 槽位占用 **0 / 1**」，
没有任何远征在跑，助手一趟都不派。

根因在 `ugAutoWork` 的这行：

```js
const left = Math.max(0, Math.min(budget - ugSentToday(state), budget - ugSelfSent()));
```

- `ugSentToday(state)` = **游戏侧**今天实际用掉几次，团灭会退还，所以它会变小；
- `ugSelfSent()` = **我们自己**记的今天派过几趟，`ugNoteDispatch()` 只增不减。

两个数取小，本意是防「游戏退还次数 → 我们以为还能派 → 每 15 秒派一趟、页面来回弹」（0.22.11 修过）。
但只要游戏退过几次，我们的数就永远比游戏高；虚到 8 就一整天不动 —— 正是这次的现象。

改成**每天允许校正一次**：

| 情况 | 结果 |
| --- | --- |
| 我们自己记满、游戏还剩 N 趟 | 把 `ugSentCount` 校正成「游戏侧已用次数」，`left` 按游戏算，并写一条日志 |
| 校正过之后又记满 | 不再校正，`left = 0` —— 否则游戏侧压根不记账时会变成无限派 |
| 游戏侧本来就没剩 | 不碰设置 |

同时把「为什么没动」写上面板：原来推图分支里一句都不说，提示还停在上一次的值
（所以面板才会显示「今天次数用完了」而游戏上明明还剩 7 趟）。现在三种原因分开说：
今天已放弃 / N 秒后再看 / 真的没得派。

### 验证

`tests/evolve-stuck.test.mjs` 新增 6 项，`tests/daily-auto.test.mjs` 新增 1 项，全量 **177 项全绿**：

- `nudgePointer` 存在、派发的是 `pointerdown`、带 `bubbles`、不碰已脱离的节点
- 补 pointerdown 必须发生在 `pacedClick` 之后，且 `.fx-skip` 除外
- 忙碌分支里 `tapThroughFx({ force: true })` 排在 `captureDebugState` 之前
- `force` 是越过 busy 的唯一途径；busy 路径不抢锁，普通路径仍走 `exclusive`
- `adventureAway` 五种状态真值表（冒险页 / 地图页 / 遮罩 / 危险框 / 无标签栏 / 其它页）
- `backToAdventure` 拿锁 + 等页面 + 只记一条；6 秒内不抢、7 秒后抢回
- 计数虚高时按游戏校正一次；校正过就不再校正；游戏没剩时不碰设置

反向验证（`.cache/mutate-02220.mjs`，7 条变异全红）：去掉 pointerdown 补发、给「跳过」也补、
忙碌分支不处理过场、`adventureAway` 把地图页算作离开、去掉 6 秒宽限、
去掉计数校正、把「每天一次」改成每次都校正。

## 0.22.19 — 2026-12-04（私人构建）

面板说「糖果工厂 进行中，会接着点继续挑战」，游戏上写着「今天的挑战已完成 20/25 · 18 小时 03 分后可开始新挑战」。
两个说法只有一个是对的 —— 游戏那个。

### 一、根因：完成状态靠「我们去看过没有」记账

0.22.12 起，糖果的完成判定有两道：`candyPlayedDay === day`（看到倒计时就记）和 `candyRunDay === day`。
两者都是**我们自己的记账**，前提是「今天真的走到糖果页看过」。

但 0.22.8 定过一条让路规则：**推图期间糖果整个不调度**。于是只要今天一直在推图，
`candyPlayedDay` 就永远记不上；面板只能退回到「存档里 `candy.run` 还在 → 进行中」。

问题在 `run` 的语义 —— 它不代表「正在跑」，只代表「有一趟没结算」。

### 二、存档里一直有答案

游戏侧（`E()` 写入 / `finish()` 收尾）：

```js
S.candy = { v, played: "YYYY-MM-DD", best, total: {}, run: {…}|null, last: {…} }
```

- `played` = **开跑那天的日期键**，用 `Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" })`
  算出来 —— 和我们自己的 `ugParisDay()` 是同一套（这也是为什么换日点一直是巴黎零点）；
- `finish()` 里 `E().run = null`，**结算即清空**。

所以 `played === 今天 && !run` 就是「今天这趟跑完了」，不需要看页面，也不需要我们自己记账。

新增：

```js
function candyDoneToday(save) {
  const candy = save?.candy;
  if (!candy || candy.run) return false;
  return String(candy.played || "") === ugParisDay();
}
```

### 三、改了三处

| 位置 | 改动 |
| --- | --- |
| `candyAutoTick()` | 开头先用 `candyDoneToday(save)` 判；成立就直接 `autoSkip`，并**回填** `candyPlayedDay`/`candyRunDay`，让清单和面板同源 |
| `dailyChecklist()` | 完成 = `candyDoneToday(save)` ∨ 旧的两条判据；文案改成看 `save.candy.run` 分「进行中 / 待办」 |
| `runtime.autoFails.candy` | 回填后计数归零，明天从干净状态开始 |

顺带修正一处措辞：清单原来把「今天没跑过」和「跑到一半」都写成一句，现在分开 ——
只有存档里真有 `run` 才说「进行中，会接着点继续挑战」。

### 验证

`tests/candy-states.test.mjs` 6 项全绿，其中新增一项对 `candyDoneToday` 做真值表：

| 存档 | 期望 |
| --- | --- |
| `{played:"今天", run:null}` | 已完成 |
| `{played:"今天", run:{floor:47}}` | 未完成（该点继续挑战） |
| `{played:"昨天", run:null}` | 未完成 |
| `{played:null, run:null}` / `{}` / `null` | 未完成 |

外加断言 `candyAutoTick` 必须用这条判据、必须回填 `candyPlayedDay` —— 防止退回「看页面记账」。

反向验证（`.cache/mutate-02219.mjs`，4 条变异全红）：`candyDoneToday` 不看 `run`、不比对日期、
`candyAutoTick` 不用它、清单退回只用 `candyRunDay`。

## 0.22.18 — 2026-12-04（私人构建）

跟进游戏包 `6cf4932077`（lang `41c9f7ee07`、css `332186ee71`）。

### 一、数据零变化，只换基线

用现有提取器重建 DATA 后与 `f382fb907a` 逐字段比对：**除 `appBuild`/`langBuild` 外完全一致**
（727 物种 / 84 章节 / 战斗常量 / 特殊区域 / 道路掉落 / 地下参数全等）。
`data-*` 钩子无增无减；新增的 class 只有两组，都在新界面上（`cl-*`、`rk-*`）。
所以这次只更新基线，不做任何无依据的兼容改动。

### 二、新构建重写了「两份存档」界面 —— 这条必须挡住

旧版是「在线 / 本设备」二选一；新版变成对比两份存档后确认：

```
Deux parties trouvées            发现两份存档
Ton compte a deux parties différentes.
Garde celle où tu as le plus joué.
  ┌ local        游玩时长 / 徽章 / 图鉴
  └ autre appareil …
[Garder cette partie]            ← 确认后：
L'autre partie sera remplacée. Tu perdras : …   另一份被覆盖
```

它和普通确认框长得一样（`.dexcard-modal` + `.dc-actions .btn`），而我们的
`dismissGameModal()` 正是「在弹窗里找第一个 button 点掉」—— 一旦撞上就是**覆盖存档**。
同批新增的 `.rk-modal`（`Monter en rang`，花宝石提升等级）同理。

新增守卫 `DANGER_MODALS`：

- `.cl-modal`（存档冲突）、`.rk-modal`（提升等级）→ **一个都不点**；
- 排在 `tick()` 最前面，连标题页 / 欢迎回来都排在它后面；命中就占住这一 tick；
- 只喊一次：`停手：游戏发现两份存档，要你选保留哪一份（选错会覆盖另一份）。这一步我不替你点` + 桌面通知；
- 兜底：`dismissGameModal()` 见到这类弹窗直接返回 false；`.rk-modal` 也计入 `gameOverlayOpen()`，
  地下通道 / 培育屋不会隔着它乱点。

### 验证

- 169 项测试全绿（新增 `tests/danger-modal.test.mjs` 6 条）。
- 反向验证 6 条变异全抓到（不认两种弹窗、tick 不先拦、不限频、通用关弹窗照样点、遮罩判定漏掉）。
- 选择器契约：游戏侧 46 个关键钩子（`#candy-root` / `data-cr-go` / `gift-ball` / `bag-cell` …）逐条在新包里复核，**0 缺失**。

## 0.22.17 — 2026-12-04（私人构建）

真机两条：**兰萨果刷屏**、**礼物选择界面卡死**。

### 一、「已启用兰萨果（金币 +25%），但页面没有对应按钮」每 5 秒一条

12:14:21–12:15:43 连刷 17 条。查游戏包，背包格子的渲染条件是：

```js
function Ln(){ const t = s("#bag-panel"); if(!t) return; … }
so(() => { ia() && (Ln(), $e()) }, 1e3);     // ← 只在冒险页才渲染
```

助手当时停在地下通道 / 团体战，`#bag-panel` 里根本没有格子 —— 这不是异常，是"不在那个页面"。旧代码把它当错误报，而且 5 秒一轮不限频。

改法：`noteBerryMissing()` 记账。

- 面板里连别的格子都没有 = 根本没渲染 → **安静跳过**，一个字都不记；
- 面板在、偏偏少了这颗 = 真异常 → 记一条，同一颗树果 **10 分钟只记一次**。

### 二、「选择你的宝可梦吧！」反复"跳过"却毫无进展

每个地区开头的博士礼物是**真的要选一只**（游戏数据 `kind:"gift", gift:{choices:[…]}`：关都 `[1,4,7]`、城都 `[152,155,158]`、丰缘 `[252,255,258]`、神奥 `[387,390,393]`、合众 `[495,498,501]`）。

它长成 `.hatch-fx.gift`，和过场一模一样，所以以前被当成过场去点「继续」—— 而游戏在等的是：

```js
Lo.onclick = () => Rn(Lo);                                    // 点球才算选
await new Promise(Jn => v.addEventListener("pointerdown", Jn, { once: true }));   // 最后等 pointerdown
```

`element.click()` 只派发 click，**不含 pointerdown**，所以点多少下都没反应，章节就卡死在那儿，日志还误报成"多半是在反复战败回血"。

改法：新增 `giftChoiceTick()`，排在通用过场之前。

1. 认出 `.hatch-fx.gift` 里的 `.gift-ball`（≥2 个才是真选择）；
2. **先提示用户**：`游戏让你选：A / B / C。60 秒内你可以自己在游戏里点，不选我替你选「A」`（面板 + 通知）；
3. 60 秒内不点球，就替他选第一个（等球 `.ready` 再点，别抢在掉落动画里）；
4. 点球 → 等 `.gift-go` 可点 → 点确认 → 等 `.gift-tap` 淡入 → **派发 pointerdown** 收尾；
5. 只有一个选项的礼物不打扰人，直接拿；用户自己点过的（球上有 `.on`）不再问，直接确认。

### 验证

- 163 项测试全绿（新增 `tests/gift-choice.test.mjs` 8 条：假 DOM 复刻球/确认/pointerdown 三步）。
- 反向验证 7 条变异全抓到（礼物层仍按过场点、不发 pointerdown、不提示直接选、不等用户、单选项也打扰、面板没渲染也报错、树果不限频）。

## 0.22.16 — 2026-12-03（私人构建）

真机两条：**糖果工厂进不去**、**早就打完的推图还在喊"未结束"**。

### 一、「糖果工厂：等待糖果工厂页超时」——页面明明开着

游戏包里，团体战首页那几张大卡片只在 `We === "home"` 时渲染：

```js
We === "candy"
  ? (Ce.querySelector(":scope > #candy-root") || (Ce.innerHTML = '<div id="candy-root"></div>'), …)
  : Ce.innerHTML = …            // ← 进子页时首页卡片整块被换掉
```

也就是说：**已经停在糖果工厂页时，`[data-raid-page="candy"]` 那张卡片根本不存在**。而 `gotoRaidPage` 的老顺序是「先等卡片 → 再点」，于是必然空等 8 秒然后报超时 —— 截图里页面开得好好的，日志却说等不到（游戏会记住上次停在哪一页，用户自己点进去过也一样）。

改法：顺序反过来。

1. 先看目标子页容器（`#candy-root` / `#bloc-root`）在不在 —— 在就直接用，一次点击都不发；
2. 不在就先点 `[data-raid-page="home"]` 退回首页（卡片只长在首页上）；
3. 再等卡片、点卡片、等容器。

### 二、「检测到上次未结束的推图任务」——用户早打完了

`offerResume()` 只读 `pca.session.v1`，**既不看到期时间也不去重**。那条记录只是「上次点过启动」的痕迹，几天前留下的也会在每次刷新时喊一遍，让人以为任务还在跑。

改法：和自动回场共用一套判据。

- 超过 30 分钟的记录直接抹成 idle，不再提示（顺手清掉，免得明天再喊）；
- 开了「自动回场」就交给自动那条路，不重复喊；
- 一页只喊一次（`runtime.resumeOffered`）；已经在跑就不问。

### 三、放弃之后要能反悔

连续三次认不出页面 → 当天跳过。之前跳过之后就真没辙了，只能等明天。现在把清单里那项**重新勾上**就会清掉 `candySkipDay` / `blocSkipDay` / `ugSkipDay`、失败计数归零、立刻允许重试。

### 验证

- 155 项测试全绿（新增 `tests/raid-nav.test.mjs` 10 条，用假 DOM 复刻"卡片只在首页"的结构）。
- 反向验证 6 条变异全抓到（去掉"已经在子页"判断、不先返回首页、过期会话照样喊、反复喊、跑着还问、自动回场重复喊）。

## 0.22.15 — 2026-12-03（私人构建）

**打不过 ≠ 白打。** 之前把"整章模拟没过"一律按红字报出来，看着像助手崩了；实际上队里只要还有没顶到上限的，撞一次就涨一次经验 —— 那是在练级，不是卡死。

### 依据（游戏包）

```js
XP_WINS_PER_LEVEL: 15      // 每击倒 15 只升一级，经验分摊给全队
XP_ACTIVE_BONUS: 1.1       // 出手的那只多 10%
gym/trainer 战斗: ×1.5
LEAGUE_TRAINERS.xp: { kanto: 2.4, johto: 2.2, 其余: 2.0 }   // 联盟最高
capped: 顶到地区上限的那只拿 0
```

所以「在联盟里反复撞」本身就是最快的练级方式之一，助手不该拿红字赶人。

### 改法

- 新增 `teamLevelTotal()` / `teamLevelNote()`：上一轮没过、这一轮队伍总等级涨了，就记一条 `队伍练了 +N 级（全队合计 Lv.X），这一章还没过 —— 接着打还会继续涨经验`。没涨 / 降级不吭声（换人、放生会降）。
- 新增 `teamBelowCap(save, mons)`：`{ cap, size, below }`，一次算清"队里还有几只能长个儿"。
- **三处日志改成按 `growing` 分级**（`below > 0` 即 `growing`）：
  - 整章模拟失败 → `info`，并附「（队里还有 N 只没到本地区上限 Lv.X）」
  - `未应用：没有通过整章校验的阵容` → `info`
  - 死胡同那条（每章一次）→ `info`；联盟章节额外写明「联盟训练家的经验是普通路的 2~2.4 倍，接着撞本身就是练级」
- **红字只留给真卡住**：全队顶到地区上限 Lv.X，再打是 0 经验 —— 那时才报 `error`，并建议换属性/换阵容。

### 验证

- 145 项测试全绿（新增 `tests/level-progress.test.mjs` 3 条）。
- 反向验证 8 条变异全部被抓到（日志级别回退、上限判据 `<` 改 `<=`、`wasFailing` 判据改「已应用」、升级不报、联盟倍率抹掉等）。

## 0.22.14 — 2026-12-03（私人构建）

「宝可梦中心一直刷屏」查清了：不是我们的点击循环，是**游戏每战败一次就播一遍回血过场**。

### 游戏包里的证据

```js
// 冒险流程的败北分支
case "defeat": {
  await Fa(["Ton équipe est K.O. !"]);            // 提示全队 K.O.
  await Wa(() => { ...切到宝可梦中心场景... });
  await ut(t.center);                              // ← 播 heal-fx，每次战败都播
  await Wa(() => { ...; un("En route !") });
  t.league ? await pn("Retour au début de la Ligue")   // 联盟：退回联盟开头
           : await pn("Retour au début du chapitre");
}
```

而 `ut()` 里就是 `HealFX.play(...)` —— 标题 `Centre Pokémon de {place}`，翻译过来正好是「宝可梦联盟宝可梦中心」。

所以链路是：**打不过 → 战败 → 回血过场 → 退回联盟开头 → 再打 → 再战败**。每轮一次过场，我们每轮记一条「跳过全屏结算」。队伍练不上去的时候，这个循环能一直转。

### 改法

- 过场照跳（省时间，`onHeal` 在 `try/finally` 之后调用，跳过动画不影响回血），但**日志去重**：同一标题十分钟内只记一条，第三次起换成一句能指导行动的话 ——
  `「宝可梦联盟宝可梦中心」十分钟内已经跳过 3 次 —— 多半是在反复战败回血，队伍先练上去`
- 新增 `fxLogVerdict()`（纯函数）+ `noteFxSkipped()`，`runtime.fxLog` 存 `{ at, count, warned }`。
- 不同过场各记各的（孵化 / 徽章 / 晶洞互不影响）；安静超过十分钟再记一条。

### 顺带确认的两处游戏实现（不是 bug，但是坑）

- **糖果工厂顶部的倒计时和按钮状态是两回事**：`Ue==="played" ? "" : <span>Nouveau run dans {time}</span>` —— run 还没打完时**也**会显示「18小时57分钟后可开始新挑战」，所以截图里「倒计时 + 继续挑战」并存。看到倒计时不代表今天的挑战结束了。
- **游戏的「跳过」是全局快进**：`skippable()` 点一次会把 `document.getAnimations()` 里所有有限时长的动画 `finish()` 掉，并且在跳过计数 `ea>0` 期间每 16ms 再扫一遍。所以点一次「跳过」整段过场瞬间结束是正常的；也意味着自动点击会连带快进当时正在播的其他动画。

测试：`cutscene-fx` 新增 1 项（去重判定真值表 + 连点五次只出两条日志 + 计数仍然累计）。**141 项全绿**。

- 版本号 0.22.13 → 0.22.14。

## 0.22.13 — 2026-12-03（私人构建）

真机截图：糖果工厂停在**第 58 层**，按钮是「继续挑战」，队伍 6/6 还能打，助手在旁边**空闲** —— 页面就这么一直杵着。另外补上用户要的「多次认不出来就直接当日跳过」。

### 一、糖果工厂：「开跑」不等于「跑完」（真 bug）

游戏糖果工厂的按钮一共四种形态（从游戏包里读出来的，跟语言无关）：

| 状态 | DOM 特征 | 中文文案 |
|---|---|---|
| 今天已打完 | 只有 `[data-cr-timer]` 倒计时 | 18小时57分钟后可开始新挑战 |
| 正在冒险页里打 | `[data-cr-follow]` | 观看挑战 |
| **中途停下（可继续）** | `[data-cr-go]` + `[data-cr-stop]` | **继续挑战** |
| 还没开跑 | 只有 `[data-cr-go]` | 开始挑战 |

「继续挑战」和「开始挑战」**共用 `data-cr-go`**，只能靠旁边有没有 `data-cr-stop` 区分。

0.22.12 及以前只认「开始挑战」：点完就把 `settings.candyRunDay` 记成今天，之后**再也不进这个页面** —— 而实际上一趟要跑很多层，中途停下就等人点「继续挑战」。队伍停在第 58 层不动，就是这个原因。

- 新增 `candyPageState()`，按上表返回 `played / watching / resume / start / busy / unknown`。
- `candyAutoTick` 改成状态机：`played` 才记「今天打完」；`resume` 就点「继续挑战」；`watching` 什么都不点（等这趟自己结束）；`start` 才走原配队流程。
- `settings.candyPlayedDay` 取代 `candyRunDay` 作为「完成」判据（后者只表示"开过跑"）。今日清单的文案分三种：`今天还没跑` / `进行中，会接着点继续挑战` / `连续没认出状态，今天跳过`。
- 同一趟点「继续挑战」超过 12 次还在原地 → 当天放弃（`candySkipDay`），别死磕。

### 二、多次认不出来 → 当日跳过

`autoRun` 新增 `giveUpDay`：连续 **3 次**动作抛错（认不出页面状态、找不到按钮这类）就把当天标记成「跳过」，记一条 error 日志 + 一条通知，然后不再重试 —— 原来会每 2 分钟重试到天荒地老。

- 糖果 / 宝可方块 / 地下通道三条线都接上了（`candySkipDay` / `blocSkipDay` / `ugSkipDay`），地下那两处调度（推图中 / 空闲）都带。
- **忙碌不算失败**：`runtime.busy` 时直接返回，不计数 —— 否则连着三个 tick 撞上别的长动作，就会被误判成"卡住"把当天跳过。
- 卡片上会写「连续 3 次没认出状态，今天跳过」，不用翻日志也知道发生过什么。

测试：新增 `tests/candy-states.test.mjs`（5 项）—— 六种页面状态的真值表、resume 分支必须真点且有点击上限、清单文案、`autoRun` 连续三次失败才放弃（一次两次不算）、四条调度都带 giveUpDay。`daily-auto` 里两条把"一天只做一次 = 看 candyRunDay"钉住的老断言，改成"看 candyPlayedDay"。**140 项全绿**。反向验证 8 条变异（回到一次性 / 不点继续挑战 / 去掉上限 / 不区分 stop / 清单沿用旧判据 / 取消放弃 / 忙碌也计数 / 地下少带 giveUpDay）全部被断言抓到。

- 版本号 0.22.12 → 0.22.13。

## 0.22.12 — 2026-12-02（私人构建）

真机日志暴露三件事：模拟结果在"通过 / 失败"之间来回翻、地下通道被反复打开看、诊断页日志太小。逐条处理。

### 一、同一章模拟结果来回翻（真 bug）

真机（菊野，21:30→21:41）：

```
21:30:18 整章确定性模拟通过，剩余生命 72%
21:32:16 整章确定性模拟在trainer失败，完成 3/5
21:33:25 整章确定性模拟通过，剩余生命 72%
21:39:38 整章确定性模拟在trainer失败，完成 3/5
21:41:47 整章确定性模拟通过，剩余生命 77%
```

**模拟本身没有随机数**（`simulateChapterTeam` 全链路无 `Math.random`），所以晃的不是模拟，是**候选**：升级 / 观察到新对手之后贪心起点变了，整章重排落到一个更差的局部解 —— 于是把玩家已经验证过、真打也能过的阵容丢掉，报「未应用」，等下一次重算再通过。**等级涨了反而更难，完全反了。**

- 新增 `settings.pushBest`：`chapter -> { uids, score, hp, at }`，只有**整章通过**才记账，**落盘**（刷新不丢，真机 21:37 刷新后立刻又开始重排正是这个）。只留最近 12 章。
- `applyRecommendedTeam` 在 `push:` 目标下先 `replayPushBest(chapter)`：把账本那套**重新跑一遍模拟**，没过赢过候选（`incumbentScore >= candidateScore`）就沿用它，日志写「沿用上次通过整章校验的阵容，剩余生命 77%」。
- 判据永远是**重新模拟**，不是记忆里的旧分数 —— 升级只会让它更好；队员被放生 / 交换掉则作废（`forgetPushBest`）。
- 记账放在 `configurePreset` **之后**：锁队 / 用户手动接管的路径提前 return，那不算"这套能过"。
- 只在 `runtime.target.startsWith("push:")` 时启用，收集 / 神兽的配队不受影响。
- 真到了连账本那套也过不了的地步，日志会补一句「上次通过过的那套现在也过不了」，别让人以为助手又把队伍丢了。

### 二、地下通道别一直去看

用户原话：「地下通道也是不要一直去看，应该是等结束了再去，除非过特别久比如一个小时都没结束再主动去看。」

根因：`ugAutoWork` 的 `buy` 为真就每轮切一次页面；碎片不够买不成 `ugSlotBoughtDay` 就不会落，于是**每次 tick 都去开一次地下通道**。

- 新增纯函数 `ugWatchDecision(work, now, lastLookAt)`：有趟跑完了 → 去看；有空槽且还有次数 → 去派；全都在跑 → **安静等着**，只有超过 `UG_QUIET_MS`（1 小时）才主动瞄一眼。
- `buy` 不再单独触发开页面，改成"人已经在里面"时顺带试一次，且只在确实还想派下一趟（`work.left > 0`）时试。
- 买槽位失败（碎片不够、按钮禁用）压一小时退避 `runtime.ugBuyBlockUntil`，别每次路过都试。
- `ugAutoWork` 多返回 `running` / `soonestEnd`，为下一步"按最早结束时间排下一次查看"留好数据。

### 三、诊断页：日志是主体

- 日志卡搬到**最上面**，高度 `min(56vh, 440px)`（原来 `max-height:120px` 挤在最后），显示 60 行（原来 25 行）。
- 通知 / 调试 / 诊断 / 项目链接四张卡收进 `<details>`（「通知 / 调试 / 诊断 / 项目链接」），默认折叠。
- 顺手修掉样式表里一行 `//` 注释 —— CSS 里那是语法错误，会把紧随其后的 `.pca-daily-item.off` 规则整条吃掉（关闭态的行一直没变淡，就是这个）。

测试：新增 `tests/push-stability.test.mjs`（7 项），含**行为级**用例（候选没过 + 账本那套通过 → 必须沿用并报「已应用」、真的配到第五队、日志说清是沿用）和 `ugWatchDecision` 的真值表。`daily-auto` 的 `ugAutoWork` 断言补上 `running` / `soonestEnd`。**135 项全绿**。反向验证 7 条变异（短路账本分支 / 账本不经模拟 / 记账挪到换队前 / 恢复 buy 触发 / 取消一小时上限 / 日志卡挪回最下 / 日志高度退回）全部被断言抓到。

- 版本号 0.22.11 → 0.22.12。

## 0.22.11 — 2026-12-02（私人构建）

UI 收敛：活动页从三张卡收成一张，团体战回到它该在的地方。

原来「每日」这一件事散在四个页签：培育屋、地下通道各占一个独立页签，糖果工厂和宝可方块在活动页，**团体战开关却藏在推图页的「更新与回场」卡片里**（跟换包刷新毫无关系）。改一个开关要翻三个页签。

- **今日清单变"进度 + 开关"一体**：五行（培育屋 / 糖果工厂 / 宝可方块 / 地下通道 / **每日团体战**），每行左侧直接挂勾选框，勾完就地重算「未开启 / 待办」。
  - `dailyChecklist` 的 `add()` 增加 `setting` 参数，行数据带出该绑哪个设置键；`on` 仍可另外给（地下通道要等解锁）。
  - 新常量 `DAILY_SETTING_KEYS`；统一事件处理器里勾完调 `renderDailyList()`。
  - 不整行包 `<label>`：点状态文字不应该误触开关。
- **团体战补进清单**：完成状态用新增的 `settings.raidDoneDay`。原来只有 `runtime.dailyRaidCompletedDate`，**刷新页面就忘**，清单会一直显示"还没打"；糖果/方块早就有 `candyRunDay` / `blocRunDay`，这次补齐。文案分三种：`进行中` / `入口暂不可用，稍后重试` / `还没打`。
- **活动页合并成一张卡**：糖果工厂、宝可方块两张独立卡片删除，它们和培育屋/地下/团体战的说明一起收进清单卡片底部的 `<details>`（默认折叠）。上一轮运行记录（`data-auto-hint`）四条全部保留在里面。
- **推图页删掉团体战开关**：`prioritizeDailyRaid` 的勾选框与其说明从「更新与回场」卡移出，说明文案改在活动页折叠区展示。
- 样式：清单行 `input[type=checkbox]`、`<details>` 的 `▸ / ▾` 折叠标记。

测试：新增 `tests/daily-ui.test.mjs`（2 项）—— 清单五行齐全且各自绑定开关、`raidDoneDay` 落盘、活动页只有一张卡、糖果/方块独立卡不许回来、推图页不许再出现团体战开关、行内勾选要重算。`daily raids run before automatic tasks…` 的 `data-setting="prioritizeDailyRaid"` 断言改为断言清单里的 `add("raid", …)`。**128 项全绿**。反向验证 3 条变异（去掉团体战行 / 去掉落盘 / 恢复糖果独立卡）全部被断言抓到。

- 版本号 0.22.10 → 0.22.11。

## 0.22.10 — 2026-12-02（私人构建）

**方向纠正：上游优先。** 0.22.9 那套"打不过也自动派上场"是我按自己的推断加的，用户否掉了 —— 他要的是「模拟通过才换队，没模拟过我自己去练级」。全部撤回，只保留一个明显的 bug 修复。

### 撤回（回到上游行为）

- **`pushTick` 不再强制上场**：整章模拟不通过时，队伍一个都不动，只报结论。
- **连败重配恢复上游条件**：`ourMin >= enemyMax && series.count >= 3`。0.22.9 曾放宽到"连败 6 次也换"，等于在玩家练级期间反复换队。
- **`applyRecommendedTeam` 恢复无条件拒绝**：`plan.simulation.clear` 不成立就不应用，没有 `grind` 旁路。
- **删除 `autoGrind` 开关**：设置项、两套文案（中/英）、推图页 UI 行、反向验证全部清掉，源码里搜不到 `autoGrind`。

### 保留

- **升级自动重算**（0.22.7）：第五队 `uid:等级` 签名一变就重新模拟，**通过才换队** —— 这正是"练级完成后再自动模拟换阵容"。加 60 秒节流（`runtime.teamRetryAt`），避免升一级就跑一遍整章 worker。
- **死胡同日志去重**（0.22.8）：`runtime.deadEnd`，一章只讲一次。

### 修（明显 bug）

- **`buddyLevelCap` 把地区写死成 `"kanto"`**：章节是全局连续编号的（kanto 0-13 / johto 14-30 / hoenn 31-47 / sinnoh 48-65 / unova 66-83），通关关都后 `adv.unlocked` 早就 >13，关都再也找不到 `index >= unlocked` 的道馆 → `nextGym` 为 `undefined` → **恒返回 `leagueDoneCap = 100`**。于是「未到本地区徽章上限才轮换」在关都之后完全失效，伙伴会一直挂在一只已经顶帽子（打赢是 0 经验）的宝可梦身上。
  - 新增 `regionLevelCap(save)`，复刻游戏的 `STORY.levelCap(adv)`：按**当前地区**找下一个还没拿到徽章的道馆（`step.kind === "gym"`，跳过已拿冠军徽章的联盟章）。
  - `buddyLevelCap` 走它；`save.link` 模式仍按宝可梦归属地区算，跟上游一致。

实测（`dist` 里的真 DATA）：

| 场景 | 修好 | 上游 |
|---|---|---|
| 关都起步 / 第2章 | 20 / 24 | 20 / 24 |
| 城都中段 | 66 | **100** |
| 丰缘中段 | 62 | **100** |
| 神奥 · 打阿柳前 | **83** | **100** |
| 神奥 · 联盟已通 | 95 | **100** |
| 合众中段 | **58** | **100** |

### 诊断改成有用的

`未应用` 的日志不再只是"没有能通过的阵容"，而是：

```
四天王：阿柳：没有能通过整章校验的阵容（走完 2/5 个节点，打完剩 12% 血）。
队伍不动 —— 队里还有 4 只没到本地区上限 Lv.83，去练级；
等级或成员一变会自动重新模拟，通过了才换队
```

- 测试：删掉 0.22.9 的三条（强制上场 / 上限跳过 / grind 旁路），新增 `a lineup that failed validation never replaces the player's team` 和 `the buddy cap follows the region the player is actually in`；`automatic Buddy training…` 补注入 `chapter` / `currentRegion` / `regionLevelCap`。**126 项全绿**。
- 反向验证 5 条变异（恢复强制上场 / 恢复开关 / 加回 grind 旁路 / 去掉等级门槛 / 退回写死 kanto）全部被断言抓到。
- 版本号 0.22.9 → 0.22.10。

## 0.22.9 — 2026-12-02（私人构建）

上一版把死胡同**念出来**了，这一版把它**拆掉**。

根本问题不是"配不出阵容"，而是"配不出阵容就什么都不做"：队伍不上场 → 一场都打不了 → 拿不到任何经验 → 等级不动 → 下次模拟还是同样的结论。闭环，永远出不来。而游戏里唯一的练级来源就是**赢战斗**：

```js
// 游戏自己的结算（Hn）：章内每赢一场，全队都吃经验
const xp = levelXp(敌等级) / 15 * sqrt(BASE_EXP/60) * (训练家 1.5 倍)
for (const mon of teamMons()) {
  const capped = p.capped(mon);          // 顶到等级上限 → 0 经验
  gainXp(mon, xt * (出手? 1.1 : 1) * ...)
}
```

约 **15 场一级**；`event / tower / league` 的战斗不发经验。

- **打不过就让队伍上场练级**（新开关 `autoGrind`，默认开）：整章模拟不通过时，仍然把模拟走得最远的那套派上去。章内每赢一场全队吃经验，输了游戏自己退回前面节点重来。等级一变就重新做整章校验，通过了自动切回正常推图。
  - `applyRecommendedTeam(plan, reason, { grind })`：只有 `grind: true` 能绕过"不过就不应用"的拒绝分支，收集 / 神兽 / 竞赛那几条流程一律不受影响。
  - 已经在场上时不重复配置（比对当前第五队 UID 集合），只在阵容总等级变化时记一句进度。
  - **重算节流 60 秒**：整章重算是后台 worker 跑的，一场经验分摊到全队、几分钟涨一级，不节流会变成"升一级跑一遍模拟"的循环。
  - `runtime.teamStatus` 新增 `练级中：…` 前缀；`runtime.teamSig` 的解锁条件同时认 `未应用` 和 `练级中`，否则练级期间升级永远不会重新校验，等于白练。
- **全员顶到等级上限时直说**：`chapterLevelCap(save, index)` 读章节自带的 `levelCap`（游戏里 `STORY.levelCap(adv)` 就是这么算的，阿柳一章是 Lv.83）。这时再打是 0 经验，不再骗人说"在练级"：
  `四天王：阿柳：这套阵容已经全员顶到本地区等级上限 Lv.83，再打也拿不到经验，练不动了 —— 只能靠换属性/换阵容硬过这一章`
- **练级撞墙会换阵**：原来那条"连败 3 次就重配"还卡着 `ourMin >= enemyMax`（我方最低等级不低于对手），练级时恰恰是等级更低，所以永不触发，一套阵容撞到死。现在练级模式下放宽到连续 6 次，排掉这套签名换一套继续练（不弹通知，只记日志）。
- 新增测试三条：`a chapter that fails validation still sends the team out to level up`、`levelling is skipped when the whole lineup is already at the region cap`、`only the grind path may apply a lineup that failed validation`；`a team that failed validation…` 补上节流与 `练级中` 的断言。反向验证五条变异（拿掉 grind 入口 / 拆掉 grind 守卫 / 去掉节流 / 练级中不重算 / 不判等级上限）全部会被断言抓到。
- 关于"上游那套换人练级"：`git grep -i "练级" upstream/main -- src/template.user.js` 只命中 `autoBuddyTitle: "自动伙伴练级"`（伙伴系统，不是队伍练级）。**上游并没有这套机制**，这里是按游戏真实结算逻辑自己实现的。
- 版本号 0.22.8 → 0.22.9。

## 0.22.8 — 2026-12-02（私人构建）

真机跑了一下午，`0.22.5` 的孵蛋卡点确认解决（`18:58:06 跳过全屏结算：孵化`），`0.22.7` 的重算也生效过一次（`15:36:12 整章确定性模拟通过，剩余生命 53%` → `15:36:26 已应用：烈咬陆鲨、暴鲤龙…`）。但也暴露两个新问题。

- **死胡同日志刷屏**：`0.22.7` 用 `runtime.sideNote` 做去重，而这个字段在 `tick` 里每轮都会被清空 —— 等于没去重。真机三分钟刷了 12 条一模一样的记录。改用独立字段 `runtime.deadEnd`。
- **推图期间地下通道被挡死**：这是更严重的一条。`manageDailyAuto` 的 busy 分支只放培育屋过去，地下通道 / 收集 / 糖果 / 方块全部让路。可地下通道是**练级的主要来源**：队伍打不过的时候，唯一能翻盘的路就是靠它喂经验，等级一变 `pushTick` 才会重算阵容。挡掉它 = 等级永远不动 = 模拟永远不过 = 彻底锁死。
  - 现在推图期间放行**培育屋 + 地下通道**（糖果 / 方块仍让路，它们是一次性的，且切页面更重）。
  - **真打起来时仍然一律让路**（`adv.battle` / `adv.pending` 优先判断），否则切视图会把这一场打断。
  - 仍然只在"有得干"时才动（`ready` / `dispatch` / `buy`），槽位都在跑就不去切页面。
- 死胡同日志改成说清「在练级」：`地下通道继续练级，等级一变会自动重算换队`，不再写「不会自动换队」。
- 新增测试 `the underground keeps levelling the team while the story is pushing`；`a team that failed validation…` 补上「不许再用 `sideNote` 去重」。反向验证四条变异（改回 `sideNote` / 干脆不去重 / busy 分支去掉地下 / 去掉战斗判断）全部会被断言抓到。
- 版本号 0.22.7 → 0.22.8。

## 0.22.7 — 2026-12-02（私人构建）

真机第二次盯出来的，是一个**真死胡同**，不只是"看起来像卡了"。

现象：`目标 = 位置 = 四天王：阿柳`、`进度 0`、日志只剩喂果子，章节在「第2步 ↔ 第3步」之间来回。

链路（都在 `pushTick`）：

1. 首次进章节 → `runtime.target = "push:60"` → 生成阵容 → 整章模拟 `3/5` 不通过
2. 模拟不通过就**不应用**阵容（设计如此，免得换上一套"确定会输"的配置）
3. 之后 `runtime.target` 已经等于 `targetKey`，**再也不生成阵容**
4. 唯一能重配的路是「同一对手连败 3 次」，但它还卡着 `ourMin >= enemyMax`（我方最低等级不低于对手最高等级）—— 等级不够时永远不触发

结果：一次判定「打不过」= 永久摆烂，玩家升级半天助手还在按老结论不动。

- **队伍一变就重算**：拿第五队的 `uid:等级` 拼签名，变了就把 `runtime.target` 清空，下一轮重新生成。只在上一轮是「未应用」时才清，否则会「应用成功 → 签名变 → 重算」无限循环。
- **把死胡同说出来**：没通过整章校验时记一条 error 日志，带失败节点和进度，例如
  `四天王：阿柳：候选里没有能通过整章校验的阵容（模拟在trainer失败，走完 3/5），助手不会自动换队……`
  同一章只讲一次。
- 新增测试 `a team that failed validation is retried as soon as the roster changes`，并做了反向验证：把等级从签名里拿掉、去掉「未应用」守卫、去掉日志去重、不报失败节点，四条变异全部会被断言抓到。

> 顺带纠正 0.22.6 的一个误判：那轮 14 分钟的安静**不是** `adv.league` 造成的（这一整轮联盟都没让 `adv.league` 为真，新加的联盟日志一次没触发）。真正的原因就是上面这条。

- 版本号 0.22.6 → 0.22.7。

## 0.22.6 — 2026-12-02（私人构建）

真机盯了十几分钟，`0.22.5` 的过场跳过正常，但发现另一种「看起来像卡了」。

- **联盟 / 对战塔里助手是让路的**：游戏自己的 Aventure 会在后台推进四天王，`tick` 看到 `adv.league` 就提前返回，**不写任何日志**。于是面板上十几分钟一片安静、日志停在原地，观感就是"又卡死了"——实际上 `进度` 一直在涨。
- 现在进联盟/塔时**记一条日志**，而且报**真实章节名**：
  `在联盟里由游戏自动推进（当前 四天王：阿柳），助手先不插手；打完后自动接着推`
  同一章只记一次，换到下一个四天王才再记；离开联盟后清标志。
- 顺便解决一个显示错位：联盟期间「目标 / 位置」恒显示联盟入口那一章（`actualStoryChapter` 在 `adv.league` 为真时固定返回 `group[0]`），所以看不出打到第几个。日志里的章节名绕开了这个。
- 行为完全不变，只是把「让路」这件事说出来。
- 新增测试 `stepping aside inside a league says so once, and names the real chapter`。
- 版本号 0.22.5 → 0.22.6。

## 0.22.5 — 2026-12-02（私人构建）

孵化完那一屏「点击继续」不再等人点，全屏过场一律自动过掉。

- **自动跳过全屏过场**：孵化（`.rc-fx.lk-hatch`）、实验室链接、团体战每日抽签（`.rd-fx`）、礼物、徽章（`.hatch-fx.*`）、陈博士开场（`.lab-fx`）、晶洞（`.gd-fx`）—— 这些层铺满屏幕、底部写「点击继续」，不点它整条自动任务就死在那儿。
- **优先用游戏自己的「跳过」**：这些层里都挂着一个 `<button class="fx-skip">跳过 ⏭</button>`，点一下直接把整段动画快进完（内部会 `finish()` 掉所有动画），比一格一格点「点击继续」稳得多。用过的跳过会被游戏 `disabled`，这时自动退回归点「点击继续」。
- **只点玩家真看得见的东西**：`getComputedStyle` 查 `display / visibility / opacity`，再要一个真实盒子。`.rc-tap`、`.hx-tap` 默认 `opacity:0`，`.fx-skip` 有 0.4 秒入场延迟 —— 动画还没播完就不动手，也不抢在「跳过」淡入之前去点「点击继续」。
  > 这里踩了个坑：这些层全是 `position:fixed`，`offsetParent` 对它们恒为 `null`。一开始用 `offsetParent` 判可见，等于功能永远不触发。
- **兜底认文案**：类名全换了也不怕，只要还写着「点击继续 / Touche pour continuer / Tap to continue」就点得中。
- **不会死循环**：同一格连点 12 次还没进展就放手并在日志里报错。暂停时不动手。
- 位置排在 `readSave()` 之前 —— 这层压着的时候，后面按存档推演的动作全是白跑。
- 推图页「更新与回场」卡片新增开关 `autoTapFx`（默认开）。
- 新增测试 `tests/cutscene-fx.test.mjs`（用假 DOM 真跑一遍选择逻辑）+ `full-screen cutscenes are clicked through, and never judged by offsetParent`。两套都做过反向验证：故意改坏实现，8 条断言全部会红。
- 版本号 0.22.4 → 0.22.5。

## 0.22.4 — 2026-12-02（私人构建）

游戏更新后不用再守着，刷新和回场全自动。

- **换包自动刷新**：每轮记一次 `<script src>` 里的构建号（`gameBuild()`）。构建号一变就刷新页面去拿新代码。**战斗中不刷**，会等这一场打完再动。**一分钟内最多刷一次**，并用 `sessionStorage` 记时间戳 —— CDN 缓存把旧包发回来时不会来回刷个没完。第一次见到构建号只记账不刷新（否则装完脚本那一下页面就被刷掉了）。
- **自动「登录」**：刷新多半停在标题页，脚本会点那个大红按钮。关键在于它按**文案**认：写「继续」才点，写「新游戏」绝不碰（那会直接开一个新档）。同时要求页面上没有 `.ti-discord` / `.ti-google` 登录按钮，双重保险。失败最多试 3 次就停手。
  > 严格说不需要真去登录 —— 登录态一直在浏览器里，刷新后首页自然会显示「继续」并带上「已登录为 xxx」。所以点它就是「自动登录」。
- **自动关「欢迎回来」**：那个黄色结算窗会盖住整个界面，自动任务全被挡住。现在按文案（`欢迎回来 / Bon retour / Welcome back`）认出它再点确认，不会误关别的弹窗。
- **刷新后接着跑**：会话本来就记在 `localStorage`（`pca.session.v1`），回场时读出来直接恢复上次的任务（推图 / 图鉴 / 神兽 / 协同）。超过 30 分钟的记录不恢复，每页只恢复一次。
- 推图页新增「更新与回场」卡片，两个开关都可关（`autoReloadUpdate` / `autoResume`）。
- 新增回归测试 `a build change reloads once, and the title screen is only ever left through Continue`：钉住「按文案认按钮」「先查登录按钮」「战斗中不刷」「一分钟防循环」「首次只记账」。
- 版本号 0.22.3 → 0.22.4。

## 0.22.3 — 2026-12-02（私人构建）

线上真机日志暴露的问题一次清掉，并且跟上游戏包 `f382fb907a`。

- **面板尺寸终于一致**：两张截图的宽度差不是浮动窗口造成的，是 `#pca-panel.training-open .pca-dialog{width:min(780px,…)}` —— **培养页独享 780px，其他页 620px**。这条删掉，全站统一 620px；`training-open` 这个类也一并去掉。高度上次已经是固定的，现在宽高都不随页签变。
- **浮动窗口整套移除**：既然多一套「可拖拽/可改尺寸」的形态就等于多一种不一致，把「浮动窗口 / 回到顶部」按钮、`.floating` 样式、`applyFloatPosition` / `observeFloatSize` / `enableFloatDragging` 全删了。面板永远居中固定，`aria-modal` 恒为 `true`。
- **头部不再挤爆**：`.pca-head b{flex:1}` 缺 `min-width:0`，窄屏时语言下拉会被标题顶出可视区。补 `min-width:0` + `text-overflow:ellipsis`，并给下拉 `flex:0 0 auto;max-width:34vw`。
- **糖果只配 1 只**（真机 `08:32:19 按游戏克制标记配了 1 只`）：`candyCandidates()` 原来是 `edge.length ? edge : cells` —— **只要有一只带 `.eff-up`，就只用克制的那几只**，队伍根本凑不满。改成全量参与排序，克制的一律排前面、其余按等级补齐，然后取前 6。
- **推图模式下培育屋整天轮不到**（「自动收孵蛋没有做」的根因）：`manageDailyAuto` 开头 `if (runtime.mode !== "idle") return` 在推图期间把整条每日线全挡住了。现在推图期间单独放培育屋过去（蛋到点有硬时效，只点两下就切回来），其余每日任务继续让路。
- **孵蛋只按倒计时走**：主动切页面只为了「蛋到点」和「靛莓果能翻盘」；单纯喂普通果不再主动切页（进去了才顺手喂），不会再每分把钟往培育屋跑一趟。卡片上直接写「最快一颗还要 N 分钟到点」，不用点进去看。
- **治卡**：`pensionResidents()` 每 tick 被调用 3~5 次，每次都要遍历 720 多只 resident；`pensionAutoPlan` 还会在里面跑两次完整产蛋预测。现在 resident 名单按 tick 缓存（`runtime.tickId` + 存档关键字段做 key），百变怪也改成直接在父母名单里查 id，不再为此全量建一遍。孵化栏空着时也不做预测。
- **伙伴按钮找不到**：页面上可能同时挂着好几张 `.dexcard.v2`（图鉴/收藏/队伍页都会渲染），只等 `.dexcard.v2` 会抓到别人的卡。改成等「带 `.dc-buddy` 的那张」。
- **吃果「页面没有对应按钮」**：背包面板可能收起着或刚切完页还没渲染，现在先等 2 秒再判失败，不再一次抖动就记错误。
- **「等待加入队伍超时」**：默认只等 6 秒，游戏落盘跟不上。加长到 10 秒，超时先补拖一次再等一轮，不直接判整队失败。
- 游戏包跟进到 `app.f382fb907a.js` / `lang-zh-Hans.a869b004bc.js`。37 条选择器逐条核对**全部还在**，物种 727 / 章节 84 / 战斗常量完全一致；`f0f2fa4e23` 留在兼容列表。
- 版本号 0.22.2 → 0.22.3。

## 0.22.2 — 2026-12-01（私人构建）

把「团体战」这一整页接进自动化，并修掉三个真机才暴露出来的 bug。0.22.0 / 0.22.1 没单独发说明，这里一并写。

**新功能**

- **糖果工厂**（`#candy-root`）：切到团体战页 → 选最深的起点层 → 开游戏自己的选队面板 → 按**游戏算好的克制标记**挑 6 只 → 关面板 → 点游戏自己的「开始挑战」。糖果页传的是 `noBoss:true`，`#evt-opt`（优化）根本不渲染，所以唯一的原生信号是 PC 格上的 `.eff-up` 类（`je = e => e > 0 ? "eff-up" : ""`，游戏自己判的属性克制）。一天一次，记 `settings.candyRunDay`。
- **宝可方块**（`#bloc-root`）：有首领时游戏自己会渲染 `#evt-opt`，直接用它配队，再点游戏的「攻击」。一天一次，记 `settings.blocRunDay`。
- **今日清单**：活动页顶部四行（培育屋 / 糖果 / 方块 / 地下），做完的划掉并显示绿色「✓」，没做完的显示还剩多少。带 `data-sig` 去抖，不会每 900ms 重建 DOM。
- **浅色主题**：面板 51 处深色值整体换成浅色调（`#ffffff` 卡片 / `#f5f7fb` 底 / `#3b6fe0` 主色），补 `color-scheme: light`（不补的话浅底上的复选框会被画成黑块）、`accent-color`、浅色滚动条。
- **页签等高**：`.pca-dialog` 从只有 `max-height` 改成固定 `height` + flex，内容区自己滚 —— 以前切到内容少的页签，整个窗口会塌下去一截。

**真机 bug**

- **糖果工厂必定超时**：`[data-raid-page="candy"]` 这个子页按钮**只在 `#screen-raid` 里渲染**，不先切到团体战页就永远查不到。真机日志 `22:31:30 糖果工厂：等待糖果工厂页超时` 就是这么来的。`gotoRaidPage()` 现在先 `await openGameScreen("raid")` 再找按钮。
- **方块被误判成「今天做过了」**：游戏按状态渲染三种互斥的按钮 —— 今天已打是一个不带 `data-bb-*` 的禁用 `.mp-go`；**还没队伍时只有 `data-bb-team`，压根没有 `data-bb-go`**；配好队才有 `data-bb-go`。旧代码 `if (!go || go.disabled)` 直接记「已完成」，首次启用必然命中 → 方块从此永远不打。现在按 `data-bb-go` → `data-bb-team` → 只剩禁用 `.mp-go` 的顺序判。
- **糖果也会被误记已完成**：今天跑完后游戏渲染的是**不带 `data-cr-go`** 的禁用按钮（里面是 `[data-cr-timer]` 倒计时）。旧代码把「等不到按钮」一律当成做完，一次渲染抖动就能让当天再也跑不起来。现在用 `[data-cr-timer]` 把「做完了」和「还没渲染完」分开，真没渲染出来就抛错重试，而不是静默跳过。
- **方块未解锁时刷日志**：方块要打通**合众**才出现在团体战首页（游戏侧 `BlocBoss.unlocked = regionDone("unova")`）。以前没解锁就等 8 秒超时抛错，`autoRun` 记成失败后每 2 分钟重试一次，一天几百条。现在 `gotoRaidPage(..., { optional: true })` 返回 `null`，当天记 `settings.blocLockedDay` 不再尝试，清单里如实写「还没解锁（要先打通合众）」，不冒充「已完成」。

**其他**

- 游戏包跟进到 `app.f0f2fa4e23.js` / `lang-zh-Hans.e0bebc14f0.js`（旧包 `c6e894e455` 留在兼容列表里，别人还在缓存上也能用）。物种 727 / 招式 / 章节 / 进化 / 战斗常量逐字比对**完全一致**，只有构建号和内部压缩标识符变了（例如稀有度档函数 `wa` → `ka`）。
- 产蛋资格在新包上重算：`NO_EGG`、`LAYS`、稀有度档函数体（604 字节逐字一致）都没动，**727 − 87 = 640 只**的结论不变。
- 新增 `tests/daily-auto.test.mjs` 两项：`the events screen leans on the game's own judgement wherever it exists`（糖果必须读 `.eff-up`，方块必须先用 `#evt-opt`）、`a missing button is only read as done when the game itself says so`（三种按钮状态各钉一条断言）。
- 版本号 0.22.1 → 0.22.2。

## 0.21.0 — 2026-12-01（私人构建）

两个真机反馈：地下切页面太频繁、培育屋还是不收蛋。都参考了鼠鼠版（`Pokecatch助手-鼠鼠版-v1.5.0.js`）的实现。

- **地下无限派单（切页频繁的根因）**：游戏 `ja()` 有「当天跑完退还一次次数」的机制 —— 只看存档里的 `sent` 会以为次数永远用不完，于是每 15 秒就派一趟、切一次页面。现在自己也记一份账：`settings.ugSentDay` / `ugSentCount`（按 `Europe/Paris` 跨天归零），实际可派趟数取 `min(游戏剩余, 自己配额 - 自己已派)`，跑完退还也不再多派。每派一趟立刻 `ugNoteDispatch()` 记账，卡片上写「上一轮：收了 N 趟，派了 M 趟」。
- **培育屋不收蛋**：原来点完蛋只 `sleep(280)` 就去下一件事，游戏那边图鉴卡还开着、存档还没落盘，下一轮读到的还是「这颗蛋在」。现在按鼠鼠版 `autoHatchPending` 的流程走完整链：点蛋 → `waitFor(#modal-root.open .dexcard-modal)` → 点卡上确认键（`.btn.gold / .btn.primary / .dc-actions .btn`）→ `dismissGameModal()` → `waitFor(存档里该 uid 消失)`。等不到就在卡片上写明「孵化点了，但存档里这颗蛋还没消失」，不再假装成功。
- **调度重写**：培育屋优先（蛋到点有时效性），两条**独立冷却线**（`autoNext.pension` / `autoNext.underground`），失败退避（连挂 2 次退 120 秒，单次失败退 6 秒）。地下成功冷却 90 秒，不再和培育屋互相饿死。
- **两处动作守卫收敛**：只在 `adv.battle` / `adv.pending`（真打起来）时让路，`zone / league / tower / event` 不再拦 —— 切页面不会打断游戏自己的推进。
- 状态行改为「每个功能各说各的」：优先显示本功能上一轮的结果（`autoNoteOf(key)`），没结果才显示全局跳过原因。
- 新增测试：`our own dispatch counter stops the refund loop from farming all day`（配额封顶 + 跨天归零）、`the manager gives each feature its own cooldown so neither starves the other`（优先级 / 独立冷却 / 退避常量）。
- 版本号 0.20.1 → 0.21.0。

## 0.20.1 — 2026-12-01（私人构建）

三个真机问题，其中两个是硬伤。

- **自动化整天轮不到**：`tick()` 在 `save.adv.event.raid` 有值时就早退了，而「每日团体战」几乎天天亮着 → 排在后面的 `manageDailyAuto` 一次都没执行过。现在把每日自动挪到 raid 早退**之前**，并把 `adv.event` 从拦路条件里去掉（事件只是后台推进，不占视图）；只保留「真打起来」（`adv.battle` / `adv.pending`）才让路。区 / 联盟 / 塔同理不再拦。
- **培育屋不自动孵蛋**：同上，被 raid 早退挡住；另外 `pensionAutoTick` 里 `adv.zone/league/tower` 的条件也太宽，一并收敛。
- **产蛋资格判错了（影响全部预测）**：游戏 `Ka()` 用的是 `wa(物种) < 3`，而 `wa` 是**稀有度档**（传说/幻兽=3），不是进化阶数。旧实现按「进化阶数 < 3」筛，结果多排除 80 只三阶进化体（妙蛙花、烈咬陆鲨、三首恶龙…）、多放行 77 只传说/幻兽。候选池长度一变，`floor(roll × 池长)` 选出来的亲本就整体错位 —— 这才是和别家工具（鼠鼠版）对不上的根因。现在按稀有度判：727 只里 640 只能产蛋，与游戏包算出来的数字逐一对上，`LABEL` 也补上玛纳霏 / 霏欧纳的 `LAYS` 例外。
- 自动化卡片上多一行状态（「战斗中，等这一场打完」「没有要孵的蛋」…），开着没反应时不用再猜。
- 新增 `tests/pension-lays.test.mjs`（2 项）：对着 `app.c6e894e455.js` 锁死可产蛋集合（640 只）+ 三阶/传说/例外/NO_EGG 的逐只断言 + 「池子里有三阶时不能少一位」。
- 版本号 0.20.0 → 0.20.1。

## 0.20.0 — 2026-12-01（私人构建）

把「地下通道」和「培育屋」从只读预测升级成真自动化。**只用游戏自己的按钮**：不写存档、不调游戏内部 API、不合成假事件；每一步先确认页面状态，认不出来就停手并记账。

- 调度沿用「自动伙伴练级」那套：`exclusive()` 包住 + 15 秒节流 + `runtime.mode !== "idle"` 时不动手（推图 / 收集 / 神兽在跑会抢屏幕）；干完活把界面切回冒险页，不把人留在半路。
- **地下通道**：自动领取已完成远征（点 `.ug-veil-in [data-ug-take]`，关掉 `.oc-modal.ug-back` 结算）→ 自动派出（有现成队伍就点槽位自带的 `[data-ug-go]`，否则走 `[data-ug-slot]` → 游戏自带的「优化」`#evt-opt` → `#evt-go .mp-go`）→ 次数还有但槽位全占时买一个远征槽位（`.modal-actions` 里非 `ghost` 的确认键）。
- **培育屋**：自动孵化已就绪的蛋（`.pen-egg.ready[data-egg]`）、按需喂 1 颗靛莓果（`[data-myrte]`，只在"不吃是普通、吃一颗就变闪"的那颗上喂）、可选自动喂普通果加速（保留量可设，`belue-berry` 永不参与）。
- 起点层可选（默认取已解锁最高层），也支持固定层；固定层还没解锁时自动退回最高解锁，不会硬派一个没开的层。
- 买槽位**一天最多一次**（槽位是永久升级且价格逐级上涨），记在 `settings.ugSlotBoughtDay`，按 `Europe/Paris` 跨天重置。
- 每日次数自己按 `Europe/Paris` 判日期（游戏只在打开地下界面时重置 `sent`，脚本读到的存档可能是昨天的）。
- `.click()` 全文件仍然只有 `pacedClick` 里那一处；所有自动化点击都走 `pacedClick`。
- 新增 `tests/daily-auto.test.mjs`（8 项）：起点层默认/回退、`ugAutoWork` 的 badge 与槽位判定、跨天次数归零、孵化开关、靛莓果不浪费、普通果保留量、主循环接线与互斥节流、**选择器契约**（对着 `app.c6e894e455.js` 逐个核过的 16 条选择器，改一处就红）。
- 已逐条对着游戏包核对 DOM：`.ug-bay[data-bay]` 的状态类就是 `idle/run/done/ko`；`[data-ug-from]` 靠 `change` 冒泡到 `#ug-root`；`#evt-opt` 在非 boss/精英时一定存在；`[data-pen-tab]` 的高亮类是 `.on`；果子按钮的 `onclick` 判 `detail===0`，合成 click 走的是完整动画流程（不是连喂）。
- 顺带把资源基线跟进到线上 `app.c6e894e455.js` / `lang-zh-Hans.c86210ae37.js`（上一版 `355cbfe644` / `8966451780` 仍保留在兼容列表里）。物种仍 727、章节/遭遇/进化/战斗常量未变。
- 版本号 0.19.0 → 0.20.0。

## 0.19.0 — 2026-12-01（私人构建）

新增「地下」页签：地下通道的收益预估、进度时钟与主题配队建议。上游 `stdAri/pokecatch-assistant` 停在 0.17.x（最后提交 2026-11-21），没有地下通道实现，这一版是自研。

- 常量表全部取自游戏包内 `CONFIG.UNDERGROUND`：`BANDS/MONEY/FIGHT/SHARDS/GUARD_SHARDS`、20 条掉落权重（含 `guard` 限定）、`WALL_FROM` / `WALL_SLOW`、`START_FLOORS` / `START_BONUS`、`GUARD_EVERY` / `GUARD_MULT`、`DEEP_FROM` / `DEEP_OVER`。
- **收益预估**：选起点层与目标层，按 `Ta(base, bonus)` 的期望值逐层累加，输出金钱、碎片、8 类物资产出、四档晶洞数量与预计耗时；分层权重按 `bands` 取档，第 10 层整倍数单独结算守卫（固定碎片 + 2 次守卫 roll，金钱/碎片 ×3）。
- **远征进度**：读 `save.under.slots[].res.at`（每层累计步数）配合 `start/end` 还原当前层与剩余时间，监听游戏冻结后仍能对上；显示主题、起点层、进度条与"等待领取"状态。
- **主题配队建议**：按 `THEMES[].types` 计算「敌方属性打该个体的倍率」（越低越抗）与「招式打敌方的倍率」（越高越痛），`attack - 0.9 × defense` 排序，每主题给 3 只，只统计 70 级以上、会攻击招式的个体，并标出首发输出。
- 概览卡显示今日剩余次数（`PER_DAY 8` + 已购槽位 `PER_BOUGHT [1,1,2]`）、槽位占用、最深层数与四档晶洞存量；里程碑按 100 / 150 / 200 层打勾。
- 全程只读存档，不派远征、不开晶洞、不写 `localStorage`；数值为期望值，实际掉落在领取时由游戏结算。
- 新增 `tests/underground-model.test.mjs`（11 项）：常量与游戏包对齐、分档/等级/属性倍率公式、墙体计时、每日次数、掉落权重归一、守卫只落在 10 的倍数层、进度换算、页签注册与只读性。
- 版本号 0.18.1 → 0.19.0。

## 0.18.1 — 2026-11-30（私人构建）

- 资源基线跟进到线上 `app.355cbfe644.js` / `lang-zh-Hans.8966451780.js`（上一版是 `e2eb68ec8c` / `be0c65fd1e`）。
- 本次官方更新只重新混淆主包：物种仍为 727、章节/遭遇/进化/战斗常量与助手用到的选择器全部未变，无需兼容代码改动，`node scripts/build.mjs` 直接通过。
- 培育屋蛋闪预测的本地产蛋哈希 `qo()` 在新包中逐字节一致（种子 `[24348,41597,15337,49222]` 未变），预测结果不受影响。
- 版本号 0.18.0 → 0.18.1，仅同步基线。

## 0.18.0 — 2026-11-26（私人构建）

新增「培育屋」页签：本地推算蛋闪结果，不读不写任何额外接口。

- 哈希完全对齐游戏原生 `qo()`（种子 `[24348,41597,15337,49222]`）、`or()`（产蛋选亲本）、`ao()` / `wo()`（闪光判定），key 为 `${trainer.since}:${trainer.id}|egg|${k}|${offset}`；已用游戏包内原函数做交叉验证（见 `tests/pension-forecast.test.mjs`）。
- 面板内容：孵化栏概况（容量、产蛋进度、每颗耗时、靛莓果层数）、培育屋成员与能否产蛋、孵化栏内每颗蛋的闪光判定与破壳倒计时、未来 N 颗蛋（亲本 / 闪光率 / 判定 / 距产出时间，可选 6/12/24/48）。
- 亲代交换对比：在同一份哈希下重算"把某一位换成闪光个体"后的结果，给出闪光蛋数量提升最多的方案；同时给出再喂靛莓果能达到的上限。
- 亲本池按游戏规则过滤：排除百变怪、`NO_EGG` 名单、以及三阶进化体（保留 `LAYS` 例外）。
- 全程只读存档，不写 `localStorage`，不点游戏按钮，不改变任何结算。

## 0.17.5 — 2026-11-26（私人构建）

- 资源基线更新至线上当前构建 `app.e2eb68ec8c.js` / 简体中文包 `lang-zh-Hans.be0c65fd1e.js`，物种表由 721 增至 727。
- 构建脚本不再绑定混淆后的命名空间：`a.POKEDEX=` / `a.STATUS=` 等改为按属性名匹配，并新增 `extractLiteralEndingAtPattern` 处理 `STATUS=function(){const s={` 这类嵌套括号，修复新包内变量改名导致的提取失败。
- 移除 `@updateURL` / `@downloadURL`：私人仓库没有可匿名访问的 raw 地址，保留它们会被上游 0.17.4 自动覆盖。
- `@match` 增加 `https://pokecatch-online.app/*`，与 `.netlify.app` / `.pages.dev` 两个域名同等支持。
- 无保活、无心跳：脚本零网络请求（全文无 `fetch` / `XMLHttpRequest` / `WebSocket`），只读 `localStorage` 存档并通过页面原生按钮操作。

## 0.17.4 — 未发布

- 核验并更新官方资源基线至 `app.afa835c8d5.js`；简体中文语言包仍为 `lang-zh-Hans.db096ca203.js`。
- 官方更新仅重新混淆主包；物种、招式、进化、章节、遭遇、战斗常量、存档关键字段、助手使用的页面选择器、天气、徘徊分组和49个特殊地点保持兼容，助手无需兼容代码改动。

## 0.17.3 — 未发布

- 核验并更新官方资源基线至 `app.b9a56b0fa6.js`；简体中文语言包仍为 `lang-zh-Hans.db096ca203.js`。
- 官方更新仅重新混淆主包；物种、招式、进化、章节、遭遇、战斗常量、存档关键字段、助手使用的页面选择器、天气、徘徊分组和49个特殊地点保持兼容，助手无需兼容代码改动。

## 0.17.2 — 未发布

- 核验并更新官方资源基线至 `app.8474191186.js`；简体中文语言包仍为 `lang-zh-Hans.db096ca203.js`。
- 官方更新仅重新混淆主包；物种、招式、进化、章节、遭遇、战斗常量、存档关键字段、助手使用的页面选择器、天气、徘徊分组和49个特殊地点保持兼容，助手无需兼容代码改动。

## 0.17.1 — 未发布

- 核验并更新官方资源基线至 `app.f19cb4e2b6.js`；简体中文语言包仍为 `lang-zh-Hans.db096ca203.js`。
- 官方更新仅重新混淆主包；物种、招式、进化、章节、遭遇、战斗常量、存档关键字段、助手使用的页面选择器、天气、徘徊分组和49个特殊地点保持兼容，助手无需兼容代码改动。

## 0.17.0 — 未发布

- 神兽收集会自动完成可由正常道路、图鉴、训练家胜场、剧情、原生碑文和精英挑战取得的固定地点前置条件；对战塔船票、孵蛋和世界首领等奖励仍按游戏原有流程处理。
- 固定地点沿用游戏保存的专属队伍，支持手动换队；同一阵容连续失败三次后才自动轮换，并优先参考游戏“最常选用”成员及助手培养候选池。
- 修复地图停留在精英页签时普通联盟入口可能超时的问题，并保留联盟内当前阶段和节点。
- 构建数据分别提取道路掉落与精英奖励来源；白金宝珠及四种卡带按当前游戏规则通过对应神兽的精英阶数获取。

## 0.16.5 — 未发布

- 核验并更新官方资源基线至 `app.5c3965db17.js`；简体中文语言包仍为 `lang-zh-Hans.db096ca203.js`。
- 官方更新仅重新混淆域名、支持链接校验及等价的本地键编码；物种、招式、进化、章节、遭遇、战斗常量、存档关键字段、助手使用的页面选择器、天气、徘徊分组和49个特殊地点保持兼容，助手无需兼容代码改动。

## 0.16.4 — 未发布

- 核验并更新官方资源基线至 `app.3671fc39a0.js`；简体中文语言包仍为 `lang-zh-Hans.db096ca203.js`。
- 官方更新调整域名与支持链接校验，并移除上一版进度页矮屏布局修复及其公告；物种、招式、进化、章节、遭遇、战斗常量、存档关键字段、助手使用的页面选择器、天气、徘徊分组和49个特殊地点保持兼容，助手无需兼容代码改动。

## 0.16.3 — 未发布

- 核验并更新官方资源基线至 `app.22e8497d28.js`；简体中文语言包仍为 `lang-zh-Hans.db096ca203.js`。
- 官方更新仅修复进度页在小屏幕上的信息卡裁切，并压缩矮屏布局；物种、招式、进化、章节、遭遇、战斗常量、存档关键字段、页面选择器、天气、徘徊分组和49个特殊地点保持兼容，助手无需兼容代码改动。

## 0.16.2 — 未发布

- 核验并更新官方资源基线至 `app.f01c6dd773.js` 与简体中文语言包 `lang-zh-Hans.db096ca203.js`；物种、招式、进化、助手使用的章节结构、战斗常量、存档关键字段、页面选择器、天气、徘徊分组和49个特殊地点保持兼容。
- 兼容官方章节数据新增的玛纳霏蛋共享掉落条件，并同步白金宝珠、四种卡带和葛拉西蒂亚花的最新前置条件说明；孵蛋目标继续按人工任务处理。
- 修复游戏已经停留在异色团体战列表、包括今日全部完成时，助手因只等待入口按钮而超时暂停的问题；现在直接识别团体战卡片，没有可挑战项时记录“今日可用团体战已完成”。
- 团体战入口或云端列表暂时不可用时不再安全暂停整个任务；助手继续原推图或收集任务，并在5分钟后重试团体战检查。
- 修复助手自动应用第五队后，因 `teamSets.list[4]` 延迟同步而把自己的换队误判为用户修改；第五队处于当前预设时改为读取即时的 `team` 状态。

## 0.16.1 — 未发布

- 核验并更新官方资源基线至 `app.3bdd8140e1.js` 与简体中文语言包 `lang-zh-Hans.db67ebc671.js`；物种、招式、进化、战斗常量、存档关键字段、页面关键字、天气、徘徊分组和49个特殊地点保持兼容。
- 同步五种洛托姆条件静态事件的生成概率由10%提高到25%。
- 兼容官方遭遇表新增的 `quest:*` 任务数据：构建时从普通昼夜／天气遭遇中剔除任务物种，避免把洛托姆、花岩怪、燃烧虫蛋或牙牙巢穴误判成普通野怪。

## 0.16.0 — 未发布

- 将“仅追踪神兽”升级为“神兽收集”：徘徊目标扩展至游戏官方分组中的雷公、炎帝、水君、拉帝亚斯、拉帝欧斯、艾姆利多、龙卷云和雷电云，并遵循收集页选择的地区范围。
- 没有实时徘徊目标时，自动选择所选地区内已经满足条件的固定地点神兽，切换地区、生成神兽专用队伍并通过游戏原生地图入口进入挑战。
- 收集页新增固定地点与其他传说／幻兽状态列表，显示捕获状态、地点及徽章、前置宝可梦、道具、图鉴、计数、精英挑战、谜题、昼夜和月相条件；孵蛋、世界首领和形态切换等人工目标只提供说明。
- 特殊地点入口临时关闭、封印或缺失时记录原因并节流重试，不循环点击或暂停整个任务；修复联盟内部阶段导航和已经生成的洛托姆静态节点在天气变化后的继续执行。
- 保留 v0.14.2 的整章真实状态模拟与 v0.15.0 的 GitHub、作者和问题反馈入口。

## 0.15.0 — 未发布

- 助手标题栏增加 GitHub 图标，可在新标签页直接打开项目仓库。
- 诊断页增加作者、项目源码和问题反馈入口，并提示反馈前复制诊断信息。

## 0.14.2 — 未发布

- 整章配队模拟改用游戏当前战斗规则：按速度行动、同时处理单打/双打槽位、按场上敌人自动换人，并让灼伤、中毒、麻痹、睡眠、冰冻和混乱影响能力、行动、持续伤害与状态时长；Boss 使用独立的状态持续与伤害规则。
- 招式池补齐进化前可继承招式，路线优先读取章节显式物种并按训练家等级进化；当前章节优先按存档已经生成的节点顺序、野生敌人、训练家队伍和治疗点做模拟，修复宇宙中心被错误替换成道馆队伍的问题。
- 后台快速搜索得到候选阵容后，主线程会再用完整状态模型校验；没有任何队伍通过整章校验时只显示失败节点和进度，不再把已知无法通关的阵容写入第五队。
- 核验并更新官方资源基线至 `app.0a7dcb2280.js` 与简体中文语言包 `lang-zh-Hans.383a4bbde8.js`；章节、存档与页面结构保持兼容，同时同步新增的状态招式与战斗常量。

## 0.14.1 — 未发布

- 修复整章阵容搜索在浏览器主线程同步执行过多逐回合模拟、导致游戏页面长时间无响应的问题；单场战斗改为数学等价的批量回合结算，整队搜索移入 Web Worker，主线程只准备快照并在结果返回且状态仍有效时应用第五队。搜索同时限制为最多12名候选并缓存重复阵容结果。
- 删除已过期且重复维护的 `HANDOFF.md` 与旧 Codex 会话交接文件；`REQUIREMENTS.md` 只保留长期产品需求，当前状态由 README、CHANGELOG、测试和 Git 历史表达。

## 0.14.0 — 未发布

- 阵容推荐从逐只满血单挑扩展为独立实现的整章确定性模拟：按真实章节顺序连续经过道路、训练家、治疗点和道馆，传递剩余生命与阵亡状态，并用整队替换搜索优化第五队。
- 修复道馆队伍等级按静态原始表计算的问题；例如羽毛徽章的娜琪队伍现在按章节实际强度缩放至 `Lv.41–47`，不再按 `Lv.29–33` 低估。
- 新增默认关闭的战斗调试模式，以一次完整章节挑战为单位在 IndexedDB 中记录配队决策、节点状态、战斗日志、伤害和结果，支持保留 `20/50/100` 次、导出 JSON 与清空。
- 官方资源更新检测改为先做结构与内容语义兼容性分析；资源哈希变化不再自动视作插件不兼容，只有确认接口、结构或行为实际变化时才修改兼容代码。
- 已核对游戏 `app.c742526349.js` 与简体中文语言包 `lang-zh-Hans.42252d10e8.js`：章节、战斗常量、存档关键字和页面关键字保持兼容；变化仅为合众部分道路的季节遭遇权重，已更新数据基线。
- 修复 Windows CRLF 构建产物无法被本地 Vite 开发版读取的问题。

## 0.13.0 — 未发布

- 将自动伙伴练级从“阵容”移至“培养”，使功能入口与实际用途一致。
- 新增伙伴候选范围，可选择队伍内外全部、仅队伍内或仅队伍外（电脑中）；升级后默认保持原有的全部候选行为。

## 0.12.0 — 未发布

- 新增可选的自动伙伴练级：从当前地区队伍与电脑中选择综合能力最高且尚未达到徽章等级上限的宝可梦作为伙伴。
- 伙伴达到其地区当前等级上限或100级后，自动轮换至下一只符合条件的高能力宝可梦；战斗和事件期间不会切换。
- 伙伴设置通过游戏原生宝可梦详情页按钮完成，不直接写入游戏存档；阵容页会显示当前伙伴、等级上限和综合能力。
- 构建数据新增各章节精确等级上限、道馆和冠军标记，以复用游戏当前的地区徽章限制。

## 0.11.0 — 未发布

- 阵容推荐加入独立实现的确定性战斗评估：按游戏当前能力计算、招式分类、属性克制、等级差、最低伤害区间和“失手后下次必中”规则评估当前路线对位。
- 长期培养评分读取实际可达进化；等级进化按目标章节等级计算，道具进化只在背包确实持有对应道具时计算，不假定尚未获得的条件。
- 候选充足时淘汰同主属性中能力、培养上限和当前攻防对位均被明显压制的成员，修复综合能力 220 的橡实果挤掉更强草系成员的问题。
- 保留 v0.10.1 之前加入的联盟、静态遭遇、候选池偏好与自动阵容种类去重逻辑，并将它们纳入新评分流程。
- 更新兼容数据至游戏 `app.ac708615ae.js` 与简体中文语言包 `lang-zh-Hans.d925dec528.js`。
- 修复 Windows/D 盘环境下构建脚本把盘符重复拼接的问题；缺少指定临时资源时可从官方静态资源地址读取同版本文件。
- 按当前要求恢复每5分钟运行的本机版本检测脚本，并改为仅在版本变化时通过 Bot API 唤醒开发工程师。

## 0.10.1 — 未发布

- 更新数据基线至游戏主包 `app.7acad22262.js`；简体中文语言包仍为 `lang-zh-Hans.e31962e671.js`。
- 已核对新版仅启用云端暂停开关并轮换内部校验常量；图鉴、招式、章节、遭遇、天气、特殊地点、关键页面节点及存档结构保持兼容。
- 按用户要求移除本机与 OpenMausBot 的 PokeCatch 游戏版本检测任务及仓库内检测脚本，不再自动检查或唤醒兼容更新。

## 0.10.0 — 未发布

- 推图进入四天王或联盟冠军内部章节时，改为选择所属地区地图上的“宝可梦联盟”入口，再用存档中的独立章节序号确认当前对手。
- 收集模式提取并规划五种洛托姆条件静态事件；满足前置、昼夜和天气条件后进入对应章节，事件未以10%概率生成时自动重进，生成后运行到对应静态节点。
- 放宽游戏版本检查：未知主包哈希会记录警告并继续运行；关键页面节点缺失或存档结构不兼容仍会安全暂停。

## 0.9.8 — 未发布

- 兼容 Netlify 外壳的 Service Worker 仍可能加载的 `app.6e45170313.js` 缓存包，同时继续以 `app.021c85dbba.js` 作为当前数据基线。
- 已核对两个主包提取出的图鉴、招式、章节、遭遇、天气和49个特殊地点数据完全一致，关键页面选择器与现有存档字段保持兼容。

## 0.9.7 — 未发布

- 更新兼容基线至游戏 `v0.5.05` 热更新的 `app.021c85dbba.js`；简体中文语言包仍为 `lang-zh-Hans.e31962e671.js`。
- 已核对新版仅启用游戏云端暂停开关并轮换站点内部校验常量；助手提取的图鉴、招式、章节、遭遇和特殊地点数据未变化，关键页面选择器及现有存档字段保持兼容。

## 0.9.6 — 未发布

- 更新兼容基线至游戏 `v0.5.05` 的 `app.6ad3c84383.js` 与简体中文语言包 `lang-zh-Hans.e31962e671.js`。
- 已核对新版万人活动、状态招式与团体战调整；助手提取的图鉴、招式、章节、遭遇和特殊地点数据未变化，关键页面选择器及现有存档字段保持兼容。

## 0.9.5 — 未发布

- 修正培养候选池被错误实现为硬性配队范围的问题；启用后优先使用合格的已勾选个体，不足六个不同种类时从当前地区其他可出战成员补足。
- 培养页现在同时显示当前合格个体数和去重后的种类数，并明确提示是否会从候选池外补足。

## 0.9.4 — 未发布

- 修复“跟随游戏”模式下完整设置面板错误居中显示的问题；面板现在根据游戏顶部栏的实际位置吸附在其下方，并在窗口尺寸变化后重新对齐。
- 浮动窗口模式继续保留独立拖动、缩放和位置记忆，不受顶部吸附布局影响。

## 0.9.3 — 未发布

- 修复自动配队可能同时推荐多个同种宝可梦，触发游戏原生的同类冲突规则，把先前成员移回电脑并最终报“第五队未能完整应用”的问题。
- 推荐器现在按宝可梦种类去重，并同步识别代欧奇希斯、洛托姆、阿尔宙斯等游戏原生互斥形态；同种的普通、异色或多个个体只保留评分最高者参与最终阵容。
- 当前地区可用成员不足六种时，完整队伍门槛按可用的不同种类数量计算。

## 0.9.2 — 未发布

- 更新兼容数据至游戏 `app.9637252c96.js` 与简体中文语言包 `lang-zh-Hans.0911ae03c7.js`；同步合众冠军之路新增的中途宝可梦中心及其拆分后的路线节点。
- 构建器自动识别特殊捕获条件辅助变量名，不再依赖压缩器为神兽持有条件和事件门条件分配的具体名称。
- 已核对新版图鉴、招式、遭遇、神兽入口、关键页面选择器及未压缩本地存档结构；其他助手行为不变。

## 0.9.1 — 未发布

- 每日团体战开始前自动点击游戏原生“优化”，针对当天 Boss 生成该地区的2人团体战队伍。
- 两个盟友槽依次选择各自列表中的第一个可用项；选择完成并验证存档状态后才启动团体战。

## 0.9.0 — 未发布

- 增加默认开启的“每天优先完成团体战”：启动任一自动任务后，助手会先完成当天可用的异色团体战，再恢复原推图或收集任务。
- 团体战严格使用游戏团体战页面按地区独立配置的2人队伍与2名盟友，不读取或覆盖第五队；配置缺失时停在团体战页面并安全暂停。
- 每日边界与游戏一致使用欧洲巴黎日期；团体战云端数据暂时不可用时不误判为已完成，而是在继续原任务后每5分钟重试。

## 0.8.1 — 未发布

- 更新兼容数据至游戏 `app.17255d8d2e.js` 与简体中文语言包 `lang-zh-Hans.2e9ef5e5f5.js`；新版只删除了合众冠军之路两条权重为零的无效昼夜遭遇，现有收集规划行为不变。
- 构建器不再依赖游戏压缩包中 `FORMS` 与特殊地点数组的临时变量名，可同时提取旧版与新版官方资源。

## 0.8.0 — 未发布

- 浮动窗口支持从右下角双向调整大小，并保存宽度、高度和位置；再次浮动时恢复上次尺寸，屏幕尺寸变化后会自动限制在可视范围内。

## 0.7.0 — 未发布

- 增加按个体配置的培养候选池（该版本最初将其实现为硬限制，已在 0.9.5 改为优先规则）。
- 增加综合能力值筛选：当前形态六项种族值总和乘以异色加成和地下强化加成，统一用于培养候选展示与门槛筛选。
- 助手状态栏嵌入游戏顶部原生区域；配置层默认居中显示，可切换为可拖动且记忆位置的浮动窗口。

## 0.5.3 — 未发布

- 修复跨地区自动切章超时：目标章节不在当前地图列表时，助手会先切换到目标章节所属地区，再选择并进入目标章节；例如从丰缘收集任务返回城都章节16时，不再因丰缘列表中不存在该章节而安全暂停。

## 0.5.2 — 未发布

- 自动待抓队列的显示上限由3项提高为5项；目标不足5个时按实际数量显示，超过5个时只显示排序后的前5项，手动目标仍不重复显示。
- 实现提交 `9d34cc37a2b46abef24463db3db7c5f8a76f6a26` 与 README 提交 `cabe176b7cc0a34d51b7461d146e68913bdc93bc` 已进入远端 `main` 且 CI 成功；本地通过 `npm run build`、`npm test`（39项）、`npm run check` 和 `git diff --check`。尚未完成正式存档实机验证，未创建标签或 Release。

## 0.5.1 — 未发布

- 普通自动收集改为先按关都、城都、丰缘、神奥、合众固定地区顺序选择最早仍有目标的地区，再在地区内比较效率；自定义地区不再受勾选先后影响。手动目标与当前天气窗口的既有优先级保持不变。
- 地区内捕获效率加入当地队伍等级适配修正：使用当地等级最高六名成员的平均等级与章节 `ace` 比较，低等级队伍受到向下惩罚；队伍平均等级变化会触发动态队列重建。
- 实现提交 `23d278654602a1d39b9e2e407f39d41db665d78d` 与 README 提交 `a8da88f400558bd5182535dfd77f904087aac53f` 已进入远端 `main` 且 CI 成功；本地通过 `npm run build`、`npm test`（39项）、`npm run check` 和 `git diff --check`。尚未完成正式存档实机验证，未创建标签或 Release。

## 0.5.0 — 未发布

- 收集页增加默认开启的“为全收集自动推图”：仅在所选范围没有立即可抓目标、但仍有野外或特殊目标受剧情锁定时推进；每产生一次新章节解锁就立即停止并重新扫描，关闭后绝不为收集推图。
- 严格区分当前地区、所有已解锁地区和自定义地区；空自定义范围不再回退到其他地区。界面显示实际地区列表，自动队列项显示地区名，手动剧情锁定目标会保留并显示所需章节。
- 修复跨地区收集配队顺序：普通、特殊和徘徊神兽目标均先切到目标章节，再读取当地存档并使用当地成员配队；成员不足六只时按实际人数。
- 捕获轮次重置按目标章节所属地区选择中转；切换到跨地区替代地图时会重新读取存档并重新配队。
- 功能提交 `aef2325d5974b5b04c5cb43c2b39762ca856478d` 与文档提交 `df286649b0c19fd996a4f1d892871829a09fa676` 已进入远端 `main` 且 CI 成功；本地开发交付已通过 `npm run build`、`npm test`（38项）、`npm run check` 和 `git diff --check`。尚未完成正式存档实机验证，未创建标签或 Release。

## 0.4.5 — 未发布

- 兼容新地区尚未初始化顶层 `teamSets` 的正常存档状态；如果 `teamSets` 已存在但 `list` 不是数组，仍按存档结构不兼容安全停止。
- 城都、丰缘、神奥、合众等 `link` 隔离地区只从当前一侧可用的宝可梦中推荐阵容，不再误选暂存在另一地区的一方；不足六只时使用全部可用成员。
- 连败重配的完整队伍门槛改为 `min(6, 当前地区可用数量)`，并在队伍复制前先打开游戏队伍页，由游戏原生逻辑初始化队伍预设。

## 0.4.4 — 未发布

- 实现动态收集队列：手动天气目标在条件不满足时仍保留，当前天气限时目标会抢占普通目标，窗口结束后重新规划；普通收集不追踪徘徊神兽，仅神兽模式只追踪实时神兽，协同模式由实时神兽最高优先。
- 收集页最初在手动目标之外显示自动待抓队列前3项（`v0.5.2` 已将当前上限提高为5项）；主循环每900毫秒轻量检查，仅在天气小时槽、昼夜、捕获数、地区/手动设置、当前或已解锁章节、徽章、特殊入口、持有道具、地区统计、精英状态或徘徊天气签名变化时重建完整队列；徘徊天气签名会随 `until` 在小时中途到期而立即变化并触发重排。
- 当前无即时缺失目标但未来168小时存在条件目标时，不推图；改为在所选地区内按已解锁章节的 `ace` 等级及章节编号选择刷钱章节，在最后一个野生区域重复运行，并在天气目标出现时立即让位。

## 0.4.3 — 未发布

- 增加游戏特殊捕获地点数据与解锁条件识别；洛奇亚、凤王等目标不再误报“没有野外地点”，条件满足后可加入收集目标并由助手进入对应特殊区域，未满足时显示地点和缺少的前置条件。

## 0.4.2 — 未发布

- “保留重复”增加关都、城都、丰缘、神奥、合众地区多选；批量开启和关闭只检查所选地区中已拥有的图鉴编号，同时保留游戏原生的跨地区家族共享规则。

## 0.4.1 — 未发布

- “保留重复”批量管理改为逐图鉴编号检查详情页状态，不再依赖助手推断进化家族；已符合目标状态的编号直接跳过，避免特殊进化链、形态或跨地区重复出现时漏开。

## 0.4.0 — 未发布

- 阵容页增加“保留重复”批量管理：可为当前可访问、可重复获取的非传说家族全部开启、全部关闭或中途取消，并显示处理进度；异色与普通个体共用家族设置，所有变更通过游戏详情页原生开关完成。

## 0.3.5 — 未发布

- 修复白银山山顶等使用特殊遭遇表键的路线无法规划目标的问题；路线数据现在保留游戏显式指定的 `habitat`，梦妖等夜间目标可正常匹配。

## 0.3.4 — 未发布

- 修复未知图腾、阿尔宙斯等特殊形态无法按游戏显示编号识别的问题；构建数据现在包含全部特殊形态，并支持 `201-H`、`493-A` 等编号输入与回显。

## 0.3.3 — 未发布

- 增加雾莲果自动管理：支持独立开关和最低保留量，启用后可自动维持“徘徊宝可梦停留30分钟”增益。

## 0.3.2 — 未发布

- 修复普通图鉴收集在目标路线最后一个有效野生节点结束后未重置、继续刷完整个道馆的问题；路线边界改为读取存档中的原始节点名称，并由时间线变化即时触发检查。

## 0.3.1 — 未发布

- 将 GitHub 稳定版与本地开发版明确分离：稳定版增加 GitHub 自动更新地址，开发版使用独立命名空间；日常刷新不再依赖本地开发服务。

## 0.3.0 — 未发布

- 增加简体中文 / English 双语界面；默认跟随游戏语言，也可在助手标题栏手动切换。

## 0.2.3 — 未发布

- 收集规划改为按每个道馆/章节独立计算当前天气，并把该章节的昼夜与天气条件共同应用到可遇见宝可梦；条件变化后会重新规划。
- 当前没有符合条件的野外目标时，按各章节未来48小时的独立天气预报寻找最近可用条件并保持等待，到点自动继续。

## 0.2.2 — 未发布

- 修复普通图鉴收集把 18:00–20:00 错判为夜晚、继续追踪夜间限定目标的问题；昼夜边界现在与游戏一致，并在条件变化后立即重新规划。

## 0.2.1 — 未发布

- 修复徘徊神兽配队容易选入70多级成员的问题；神兽专用评分现在为 `Lv.90+` 设置明显档位奖励，并对低于90级的差距施加强惩罚，只有高等级候选不足六只时才选低等级候补。

## 0.2.0 — 未发布

- 将普通图鉴收集、仅追踪神兽、普通与神兽协同拆为三个独立入口，并保持与推图模式互斥。
- 将面板整理为推图、收集、阵容、果子、诊断五个标签页；支持拖动面板并记忆位置和当前标签页。
- 增加雷公、炎帝、水君优先级上移/下移，以及手动目标编号、名称和可用状态即时预览。
- 收集与神兽模式把当前等级权重提高到 `1.2`；推图继续使用 `0.22`，手动重新生成阵容跟随当前任务模式。
- 果子按游戏名称显示效果；第五队应用改用游戏原有拖拽交互。
- 接入 `vite-plugin-monkey` 本地开发流程。
- 神兽追踪改为以有效的 `roam.at` 实时条目为候选源；首次捕获失败立即重置，目标消失后只确认一次捕获结果并重新规划，实时条目与捕获状态冲突时安全暂停。
- 自动点击、切章、换队、拖放和使用果子统一采用随机节流，避免短时间连续操作。
- 修复果子到期后在空闲模式不续吃的问题；改用游戏时钟判断到期，并确认库存扣除和新增益生效。
- 增加上述神兽状态转换及收集界面的自动测试。

## 0.1.0 — 2026-11-16

- 首个可安装的 Tampermonkey 版本。
- 增加持续推图与同一对手连续失败后的阵容重算。
- 增加缺失图鉴和徘徊神兽协同收集。
- 增加有效野生节点完成后的切章重置。
- 增加第五队推荐、锁定、人工接管和队伍复制。
- 增加战斗增益果子的独立开关与最低保留量。
- 增加游戏版本校验、诊断日志和安全暂停。

