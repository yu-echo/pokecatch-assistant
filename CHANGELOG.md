# Changelog

## 261226.3 — 2026-12-26

### 世界首领：自动配攻略阵容，连败 10 次跳过今天

- 根因：游戏自己的「一键优化」（`#evt-opt`）对世界首领只是通用最佳伤害重排，不针对阿尔宙斯；配上 3 只初始队（`battle.brought=3`）打不过 —— 敌方每回合 `rage += 6/brought`，brought=3 时 4 回合满怒就放全屏一般系制裁光砾，满编 6 只也要 6 回合。游戏 `legTries[493]` 只在结算出「捕获」时 +1，战败不涨，所以连败界面上一直是「0 次」。
- 新增 `WORLDBOSS_GUIDE`（6 只 / `maxFails: 10` / `key: "zone:493"`）：
  - `worldBossGuideScore(mon)` 用 `bestDamageMove(mon, arceus)` 算期望伤害，幽灵系（一般系免疫制裁光砾）×2.2、其余抗一般 ×1.25；`worldBossGuideTeam(save)` 从 `availableTeamCandidates(save)` 贪心选 6 只，按 `teamMembersConflict` 排除互斥。
  - `worldBossConfigureTeam(team)`：点 `button[data-wbz-team]`（「更换」）开 `#evt-pick.open`，先用 `ugTapPokemon` 撤掉 `#evt-team .slot.filled[data-uid]` 里不在名单的槽（弹窗只认 pointer 事件，DOM 的 click 事件没用），再按名单 `findFixedTeamCard` + `ugTapPokemon` 逐个加入；每步以存档 `eventTeams["zone:493"]` 为准，最后清搜索、校验缺员、`evtPickClose()` 关弹窗。
  - 手动在浏览器里配过一次验证路径：师父鼬 L98 / 斗笠菇 L97 / 投摔鬼 L96 + 三只原有，6/6 写入 `eventTeams["zone:493"]`，进战后 `brought=6`。
- `worldBossAutoTick` 重写为状态机：`worldBossTryOpen` 进战标记 → 下一轮结算（`isCaught(save, 493)` 成功记 `worldBossDoneDay`，否则 `worldBossTryCount` +1，`worldBossTryDay` 按巴黎日；满 10 写 `worldBossSkipDay` 当天不再进战）；捕获期进战前比对名单与攻略队，不一致才配，关弹窗 `App.refresh()` 后重新认 `[data-wbz-go]`，任务没进战则重进一次子页；仍没进战下一轮再来。护盾期逻辑不变。
- settings 新增 `worldBossSkipDay / worldBossTryDay / worldBossTryCount / worldBossTryOpen`；`worldBossTodoToday` / `manageDailyAuto`（`ok: 15_000`）/ `weeklyRows` 都认跳过日；重新勾选 `autoWorldBoss` 清这四项。文案 zh/en：`weeklyBossNote`、`autoWorldBossNote`、`worldBossSkipped / Caught / TeamSet / TryFail`。
- 文档：`docs/功能与模式.md` 世界首领节补整套配队与失败计数判据。

## 261226.2 — 2026-12-26

### 去掉「前往世界首领」按钮

- 按用户要求删除每周玩法世界首领行的「前往」按钮：`weeklyRows` 不再带 `action:"wb-open"` / `actionLabel`，`renderWeekly` 去掉 `row.action` 按钮分支，动作链里的 `wb-open` 分支、`openWorldBoss()`（地图 → 神奥页签 → `Z493`）以及文案 `wbOpen` / `wbOpened`（zh/en）一并删掉。世界首领只由行内勾选框 `autoWorldBoss` → `worldBossAutoTick` 驱动。
- 测试：`tests/weekly-raid.test.mjs` 删 `WB_OPEN` 切片与两条旧断言，改为断言模板里不存在 `openWorldBoss` / `wb-open` / `wbOpen` / `wbOpened`；`tests/weekly-panel.test.mjs` 改为断言世界首领行 `action` 为 `undefined`。

## 261226.1 — 2026-12-26

### 世界首领接入自动化 + 每周玩法行内勾选框（同每日清单）

- 新包 `c66a5bfb29` 把活动屏重排：首页横幅 `.rh-hb.wb[data-wb-go]` → 世界首领子页（`WorldBossView.render`）。护盾期 `.wb-view` 里 `[data-wb-atk]` 的游戏 handlers 自己 `autoTeam` 填队（`ie()` 每次渲染把手动队伍换成当日未休息的最强 6 只，打完再换下一队），每天 3 次（`PER_DAY`）；破盾后 `.wb-view.wb-capv` + `[data-wbz-go]` 进区域 493 的捕获战（每球 1%）。`[data-wb-cap]` 只关结算面板，不点。
- 新增 `worldBossAutoTick()`：活动首页横幅 → 子页；护盾期点 `[data-wb-atk]`，每次等存档 `wb.n` 加一（或页面转捕获期）再点下一次，最多 3 次；捕获期点 `[data-wbz-go]` 进战斗即记 `worldBossDoneDay`（巴黎日）。神奥联盟没通关记 `worldBossLockedDay`；入口横幅找不到同样记 lockedDay，不反复戳。`autoWorldBoss` 默认关；接入 `dailyTodoToday`（挡路）/ `manageDailyAuto`（塔 → 超级团体战 → 世界首领 → 地下）/ `renderStatus` 的 `data-auto-hint="worldBoss"`。
- `weeklyRows` 每行带 `setting` + `on`，`renderWeekly` 像 `renderDailyList` 一样在每行右侧画 `<input type="checkbox" data-setting="…">`（自动/取消就地生效，`change` 里统一 `renderWeekly()`；重新勾 `autoWorldBoss` 清今天的记录）；原「前往世界首领」按钮保留；旧的两只独立开关行去掉（开关进每一行）。文案 zh/en 同步（`weeklyBossNote` / `weeklyNote` / 新 `autoWorldBoss*` / `worldBoss*`）。

### 每日异色团体战「点了开始没反应」根因（新包抽签制）

- 新包 `Raids` 改成**当天抽中一个地区**（`drawFrom`/`drawn()`/`block()`）：`block(region)` 对非抽中地区返回 `"Ce n'est pas ton raid du jour."`，点 `[data-raid-go]` 只弹 toast、不启动。前段 `F().regions()` 在云端同步完成（`he.at === today`）之前不过滤，列表会先把所有已通关地区都画出来 → 助手原先「取第一个可点的 `[data-raid-go]`」会在同步回来前点到关都/别的地区 → 被拦 → toast 2.6 秒即移除，12 秒后 `lastRaidToast()` 读空 → 日志只剩「点了开始没反应」。5 分钟后 `he.at` 已是今天、列表只剩抽中的神奥 → 成功（21:37:48 失败 ↔ 21:42:58 成功）。
- `prioritizeDailyRaid`：列表先等稳定（连续 450ms 候选地区签名不变，最多 10 轮不涨也不再等），再逐个候选地区试；`launchDailyRaid` 点开始后轮询 toast（`readRaidToast` → `runtime.lastRaidToast`），1.4 秒内只弹 toast 无任何结果 = 被 `block` → 抛带 `raidBlocked` 的错（文案「点了开始被游戏拦下（游戏提示：…）」），上层换下一个候选；其他错误仍 5 分钟退避。`lastRaidToast` 优先读轮询存下的那条，错误里能直接看到游戏原文。
- `COMPATIBLE_APP_BUILDS` 收 `c66a5bfb29`；数据基线暂留 `84d26a2ecc`。

### 传说超级团体战：新包缺 base 宝可梦的诊断 + 规则说明

- 新包 `MegaRaid.needs(boss) = [{text:"Possède {name}", ok: owns(base)}]`：没拥有本周 boss 的 base 时横幅只画 `<span class="warn">🔒 Possède {name}</span>`，没有 `data-raid-drawer="mega"`。`megaRaidAutoTick` 在 `gotoRaidPage` 拿不到抽屉时读 `.rh-hb.mr .warn / .mp-chips .warn`，把缺的名字写成 `megaRaidNeedBase`（「缺宝可梦：{name}」）；只在读不到时退回 `megaRaidNoEntry`。`megaRaidNoEntry` 文案改为「本周进不去（缺对应宝可梦或未通关）」。

## 261225.4 — 2026-12-25

### 游戏心跳停更（lastTick 冻住）→ 自动刷新页面：冒险页前台三分钟没动才动手

- 真机 2026-12-25 22:03:29：刚进异色团体战，存档 `lastTick` 停在 22:03:29，22:12 再导出还是它（`updatedAt` 倒被 22:12:20 那一下点「开始」写成了新值）—— 团体战一直 0/150、在线存档 20 分钟没推、面板目标停在「每日团体战 · 掘地兔」。游戏冒险主循环每拍先看 `now - lastTick > 3e4`，超了只睡 500ms 空转；`lastTick` 只由 5 秒心跳在「页面可见 + 没在补算（`tt=false`）+ 没停在未打的道馆（parked）」时刷新 —— 补算（`Ta`）里一旦抛错 / 卡住把 `tt` 留在 `true`，就再没有谁把它放回 `false`，整局冻结，游戏自己没有恢复路径。
- 助手不能替它把 `tt` 放回去；唯一的恢复是刷新页面（存档在 localStorage，不丢）。新增 `gameHeartbeatStalled(save)`：冒险页在前台（`#screen-adventure.active`）+ 页面可见 + 存档 `lastTick` 三分钟没变 → 走 `watchdogReload` 重载（同一本账：十分钟最多三次，超了停手 + 通知）。后台标签页 / 不在冒险页 / 暂停 / 让路 / 有弹层开着（`#modal-root.open`）时不算、计时起点往后推。
- 挂在 `tick()` 主路径：`gameUiSettled()` 之后、`buildChanged()` 之前；`watchdog` 开关与文案（zh/en）同步说明这条。

## 261225.3 — 2026-12-25

### 交换/进化过场不再空点：LinkFx 动画等待播完（不点 ▼）；「反复战败回血」只对回血层报；CI 锚点自检白名单

- 真机 2026-12-25 21:02：日志 `全屏结算点了 12 次还停在同一格（你的交换被接受了！），先放过它`，20:53 起还被记成 `「你的交换被接受了！」十分钟内已经跳过 3 次 —— 多半是在反复战败回血，队伍先练上去`。根因：`FX_TAP` 里带着 `.lk-more`（LinkFx 层的 ▼ 提示符）——游戏**没给它绑任何点击**，它只是「对话打完了」的动画提示；交换完成（`.rc-fx.lk-fx.tx-fx`，标题 `Ton offre a été acceptée !` / `你的交换被接受了！`）是正常动画，播到末尾才淡入 `.rc-tap`（点击继续）等一次 pointerdown。助手点的正是 ▼ → 连点 12 次不动 → 触发 `fxHold` 报错，又被 `noteFxSkipped` 当成「全屏结算」记进日志、十分钟三次就报「反复战败回血」。
- `FX_TAP = ".rc-tap, .hx-tap, .gift-tap, .gd-ok"`（去掉 `.lk-more`）。`fxTapTarget` 在 LinkFx 层里只会拿到 `.rc-tap`（不透明时才返回），▼ 不再入选。
- `tapThroughFx`：`const linkFx = layer.classList.contains("lk-fx")`；LinkFx 层先看 `.lk-ask`（「保留 / 放弃」这种要人选的按钮）——不代选，只提示一次 `过场里有一道要你选的问题（例如「保留 / 放弃」），助手不代选，等你动手`（`runtime.fxAskLayer`）；没弹出问题时 `fxTapTarget` 为空 → `return true` 占住这一 tick 等它自己播完，播完 `.rc-tap` 淡入后再 `pacedClick` 推进。LinkFx 层全程不进「跳过全屏结算」日志（`if (done && !linkFx) noteFxSkipped(title, layer)`）。
- `noteFxSkipped(title, layer)`：「十分钟内已经跳过 N 次 —— 多半是在反复战败回血，队伍先练上去」只在 `layer.classList.contains("heal-fx")` 时才报；交换 / 进化 / 孵化这些正常动画重复了只闭嘴（`warned` 照样记），不再吓玩家。
- 顺带修 CI 一直红的 `scripts/audit-compat.mjs`「页面锚点自检」：`ownAttrs` 漏了助手面板自己的 8 个 `pca-*` data 属性（`data-single / data-group / data-source-pick / data-family-pick / data-family-form / data-task-index / data-hunt-id / data-subgroup`），每条 run 都报 8 条 x0 失败；已加入白名单，本地复跑 `全部命中`。
- 测试：`tests/cutscene-fx.test.mjs` 加「▼ 不是点击目标」与 async vm 用例（LinkFx 层：无 tap → 等待不点不记日志；有 `.rc-tap` → 点；有 `.lk-ask` → 不代选只提示一次）；`noteFxSkipped` 用例改用 `heal` / `hatch` 层并断言非回血层不报战败回血；`tests/geode-fx.test.mjs` 同步 `FX_TAP` 并断言与模板一致。

## 261225.2 — 2026-12-25

### 适配游戏 v0.6.32（app.84d26a2ecc）：树果补时长 + PC「Méga」筛选

- 线上仍是 `app.84d26a2ecc.js`（boot BUILD `d26d21e3d6`，lang `dd74fd52d5`，游戏内更新日志最新一条 v0.6.32 / 2026-12-24）：12-25 21:10 重拉 boot.js 与 app 包，md5 与 261225.1 基线一致，数据/选择器不需要再动。
- 树果（v0.6.32 新规：`BUFF_TOPUP=5`、`BUFF_STACK=8`、`BUFF_MIN=60`）：同种树果在 buff 剩余 ≤ 7h55m 时可再吃一颗补时长，每颗 +60min 封顶 8h。`berryUseCandidates` 同步：剩余 > 60min 不补；≤ 60min 只补当前生效的同一种 key（换种会顶掉旧 buff、剩余时长作废；断货就等过期）；无生效 buff / 对面侧的 buff 照旧按原优先级（金色优先）。补一颗正好吃满 60 分钟，不会一口气把库存烧到 8h。
- PC / 选队 / 培育屋 / 图鉴的「Méga」筛选是 toggle，打开后会出现在 `#pc-active` 药丸里（`data-clear="mega"`）——助手清筛选的 `#pc-active button` 循环本来就会点掉；选队弹窗的 `#evt-active` 由游戏每次打开重置。新增包内 DOM 属性只有 `data-clear="mega"` / `data-gt="open"` / `id="fr-note"` / `data-fr-note`，没有删除。
- 测试：`tests/build-data.test.mjs` 的树果用例补 v0.6.32 补时长断言。

## 261225.1 — 2026-12-25

### issue #2 特殊个体（圣诞皮卡丘 90125 等）入数据 + 配队空值防护；issue #3 推图卡关临时补员

**#2 配队 `reading 'hp'` 报错（圣诞皮卡丘 90125）**

- 根因：`DATA.species` 没有 90125 → `battleStats` 返回 `null` → `recommendTeam → removeClearlyDominatedCandidates → battleProfile → duelEstimate` 读 `allyStats.hp` 崩溃。
- `scripts/build.mjs` 提取游戏包运行时表 `a.SPECIALS`（新包 `app.84d26a2ecc.js`）：`90025 Pika'Squette`（继承 25）、`90225 插画家皮卡丘`（继承 25）、`90125 圣诞皮卡丘`（电+冰，种族值 45/60/50/70/60/95，独立 15 招）；名字用语言包按 `label` 翻译（`Pikachu de Noël → 圣诞皮卡丘`、`Pikachu Illustrateur → 插画家皮卡丘`）；`d` 接在普通形态字母后（`25-A / 25-B / 25-C`），家族图鉴口径仍是 721 基础物种、特殊形态 186 → 189。
- 数据基线随线上换包改到 `84d26a2ecc`（lang `dd74fd52d5`）：与 `3e8639af06` 逐字段比对只差 `appBuild / langBuild` 两个哈希；`COMPATIBLE_APP_BUILDS` 显式保留旧包 `3e8639af06`。
- `recommendTeam`：评分前跳过 `species` 查不到的候选并记日志 `配队跳过资料缺失的候选：…`，其余成员照常配队。
- `duelEstimate`：任一方 `battleStats` 为 null 时返回保守结果（`clears:false, tempo:-99`）；`beforeBattleAction` 混乱自伤补 null 保护。
- `pensionResidents`：SPECIALS 三只在游戏里 `unique:true`（稀有度档 4，不产蛋 / 不可交换）→ `lays` 判据补 `!flags.unique`，可产蛋数仍 803（910 只 − 107 只不可产蛋）；`tests/pension-lays.test.mjs` 口径注释同步 910 / 107。

**#3 推图卡关 → 临时补员（只刷攻略缺的成员，补齐自动回推图）**

- `guideStuckFallback` 缺人切收集时不再进普通图鉴收集：先置 `runtime.guideSupplementPending`（原章节 / 地区 / routeKey / 缺失列表），`startMode("collect")` 里只有带 pending 的才落成 `runtime.guideSupplement`；玩家自己开收集 / 换模式 / 停止 / 切攻略开关或路线都会清掉。
- `guideSupplementPlan`：补员队列 = 攻略缺失成员（按行顺序）+ `guideAncestorOptions` 前置形态，只取**当前地区已解锁章节**的 `plansForSpecies`（不受 `regionScope` 设置影响）；图鉴里已抓过（跨区不能上场）的跳过。
- `guideSupplementTick`（`collectTick` 开头）：`resolveGuideTeam(save, row).missing.length === 0`（六只可上阵，含前置替补）→ 清补员、`guideRetryAt = 0`、`startMode("push")` 自动回推图重新配队；有目标 → 设 `runtime.guideSupplementPlan` 并抢占当前目标（`preferred / next / shouldPreempt`）；当前地区暂时没来源 → 写 `推图补员暂时补不齐：…`（缺谁 / 为什么 / `guideObtainHint` 路线）停在原地等，不落回普通收集。
- 新增双语 `guideSupplementStatus / guideSupplementWaiting`。
- 测试：`tests/special-species.test.mjs`（#2）、`tests/guide-supplement.test.mjs`（#3）；`tests/build-data.test.mjs`、`tests/family-dex.test.mjs` 同步 910 / 189 口径。

## 261224.7 — 2026-12-24

### 家族图鉴 · 特殊形态说明（补齐 261224.2 待办最后一项）

收集页在「获取途径」下新增只读卡片「家族图鉴 · 特殊形态」：

- **家族图鉴**：按 `evolutionFamily` 把整个进化家族按根 → 终态顺序列出（分支进化如伊布 8 条分支全部铺开）；每只标 `#全国编号`、名字、属性、已捕获 / 异色、电脑里拥有几只，以及「进化为」的等级 / 道具条件（`DATA.evolutions[from]` 的 Lv 与 `EVO_ITEM_NAMES`）。
- **特殊形态**：用 `speciesBaseDexNumber` 按 `DATA.species[*].d`（形如 `6-A`）归组，721 个基础物种之外有 186 个特殊形态；每只基础物种下面以标签列出它的 mega / 独占形态 / 特殊形态，图鉴按独立条目记状态。
- **形态说明**：点任一形态标签在下方显示说明 —— mega 写出对应进化石名（`DATA.mega.gems`）+「一队最多一只超级进化」；独占形态（`u`）写明与基础形态共用队伍位、图鉴单独记录；并对未知图腾 / 飘浮泡泡 / 代欧奇希斯 / 洛托姆 / 四季鹿 / 粉彩蝶 / 花蓓蓓 / 阿尔宙斯等家族补一条游戏内规则。
- **搜索与总览**：支持名字、编号（含 `#` 与形态 id）、属性名（中英文）搜索；没选中时显示「基础物种已捕获 721 中多少 / 特殊形态 186 中多少」并列出前 12 个还没抓到的家族，点一下直接看家族。
- 只读：不写存档、不调游戏控件；`runtime.familyQuery / familyAnchor / familyForm` 均不落盘。
- 新增 `tests/family-dex.test.mjs`（6 条：编号归组、搜索排序与属性兜底、家族顺序与形态归属、mega 石 / 独占 / 家族提示、HTML 拼装与选中高亮、界面接线与只读契约）。全量 631 pass。

## 261224.6 — 2026-12-24

### 每日团体战：没有盟友槽的新布局直接开打（不再等「盟友槽1」超时）

- 真机 2026-12-24 20:33–20:54：日志每 5 分钟一条「每日团体战没开起来（等待团体战盟友槽1超时）」，团体战一天没打上。对照线上包 `app.d2ae51c7ab.js`（`RAID: {MINE:2, ALLIES:2, LENT:4, LEGENDS:1}`，`9c5cbb99cb` 起就有）：每日异色团体战的队伍区改成 `lentGroups`（好友借出的 `[data-raid-lend]` + 训练家补空位），`buildRun` 直接取它；`[data-raid-slot]` 只剩 fete 活动在用。助手还在 `#raid-root` 等 `[data-raid-slot="地区|0"]` → 7 秒超时。
- `selectFirstDailyRaidAllies`：`allySlotButton(root, region, 0)` 不存在 = 新布局（盟友由游戏自己补），直接 `return true`、不点任何槽；旧包（`34dfb8a4eb` 及以前）照旧按界面空闲槽（`rc-grp free`）依次补盟友。
- `prioritizeDailyRaidNote` 双语改成「盟友由游戏自己补齐（好友借出的宝可梦，空位由训练家补上）」。
- 测试 `tests/daily-raid-launch.test.mjs` 加 3 条（新布局不点盟友直接进战斗 / 新布局 + 确认框 / 源码契约），沙盒 `raidWorld` 加 `autoAllies`。

## 261224.5 — 2026-12-24

### 第三批 · 模拟测算：最值得练 / 培养方向 / 分段模板 / 迷你条拖动记忆

- **最值得练的**（训练页，`trainingWorthReport / trainingWorthHtml`，`#pca-train-worth`）：第五队按 `battleStats` 算综合战力（`血量×0.5 + 攻 + 防 + 特攻 + 特防 + 速度`，含异色 / 升星倍率），找队里最弱的一只；把 `availableTeamCandidates(save)` 里每只候选练到当前等级上限（`buddyLevelCap → regionLevelCap → maxLevel`），排在队外的写「换下谁」，已在队里的写「已在队里」；列出战力前后、全队战力涨幅、按战力反比估的清场提速与还需等级。只读。
- **培养方向**（训练页，`growthOptionsFor / growthDirectionReport / growthDirectionHtml`，`#pca-growth-dir`）：对每只队伍成员比较 只升级（到上限）/ 一步进化（按当前等级或进化等级 `DATA.evolutions[to/level/item]`）/ 进化后练满；标条件（`已满足` / `缺道具（现有 n）` / `要先练到 Lv.n`）；比只升级多出的部分 ≤1% 记作 ≈ 不单独列。只读，不进化不消费。
- **分段模板**（推图页，`chapterSegments / segmentTemplateReport / segmentTemplateHtml`，`#pca-segment-out`）：按 `chapterBattleSequence` 里的 `heal` 回复点把当前章切成若干段，列出每段场次与（野生 / 训练家 / 首领）计数；「保存并核对」把段落结构 + `sig` + 当时的第五队 uid 存进 `settings.segmentTemplates[章]`（只存助手设置），再拿当前章节逐段核对、标 一致 / 已变 / 队伍不同。只读存档，不换队。
- **迷你条拖动记忆**（`bindMiniDrag / applyMiniPosition / resetMiniPosition`）：拖动 `.pca-native-bar` 超过 6px 才算拖（不误触展开，松手后 400ms 内吞掉那次 click），松手按指针左右贴边留 6px、纵向夹在视口内，位置存 `settings.miniPos`；重绘 / 改窗口尺寸都按它复位；顶栏原位时仍是原来的行内布局。推图页第一个卡片有「重置迷你条位置」按钮（`data-act="mini-reset"`）。`applyDockPosition` 未改，停靠与定位各算各的。
- 新增双语 `TEXT`（`worth* / growth* / segment* / miniReset*`）；新增测试 `tests/batch3-simulate.test.mjs`。

## 261224.4 — 2026-12-24

### 第二批 · 养成效率：收益排行 / 路闪预测 / 孵蛋三列 / 地下全天计划

- **刷图收益排行**（收集页，`farmRankReport / farmRankHtml`）：已解锁章节逐条取野生点最多的路线，算「收益指数/分 = 等级 × 野生点 ÷ 预估一轮分钟」（每场 20 秒、每步路程 4 秒估）；降序列前 8，标出当前图（●）、与最优图的指数差、本地区下一张图的换图门槛（未解锁带 🔒）。
- **路闪预测**（收集页，`wildShinyRate / routeShinyReport / shinyForecastHtml`）：每场异色概率 = `1/2048 × 地区异色图鉴（dexRegionMap + dex[id].shiny，完成 ×2）× 星桃果 buff（activeBuffAt(save,"shiny")，×2）`；给出期望场次、纯野战分钟数、整章一轮（含非野生节点）分钟数、吃星桃果后的场次与分钟。只读。
- **孵蛋三列**（`pensionPanelHtml` 末尾追加 `pensionColumnsHtml`）：已生成蛋（序号 + 倒计时 / 可孵化 + 闪标）｜下一枚自然蛋（亲本 / 概率 / 预计分钟）｜吃靛莓果加成的蛋（接下来几颗、加成后概率、没有加成时还差几颗 Charges）；下面跟「接下来 16 颗蛋」小格（橙色 = 吃靛莓果加成）。样式 `.pca-egg-cols / .pca-egg-col / .pca-egg-grid / .pca-egg-cell`。
- **地下全天计划**（地下页，`ugDayPlan / ugDayPlanHtml`，追加在 `ugPanelHtml` 末尾）：用 `ugAutoWork(save, { dryRun: true })` 只读推算今日剩余次数 / 栏位 / 待敲晶洞；列出正在跑的槽位进度与剩余时间、接下来每一趟派到哪个槽位 + 主题 + 层数区间 + 预计耗时、这批趟数预计开出的四档晶洞数。
- 新双语 `TEXT`（`farm* / shiny* / pensionCol* / pensionNextGrid / ugPlan*`）；新增测试 `tests/batch2-efficiency.test.mjs`。

## 261224.3 — 2026-12-24

### 第一批 · 自动挂机：任务队列 / 追捕队列 / 指定道具刷取 / 游走传说

- **任务队列**（推图页）：把 推图 / 普通图鉴收集 / 神兽收集 / 协同收集 / 收集超级石 / 追捕队列 排成一队（每项可带预算分钟，0 = 不限时）。
  - 「启动队列」从第一项开跑；一项自己收工或预算到点 → `stopMode(原因)` 记完账指针自动挪到下一项，下一拍启动；全跑完自动收队。
  - 点任务卡上的「停止」= 暂停队列（记下这一项已用毫秒，再按「启动队列」接着算预算）；「暂停队列」连当前任务一起停；「跳过当前」直接换下一项；支持移除单项 / 清空。
  - 状态落在 `settings.taskQueue` / `settings.taskQueueRun`（`index / currentId / spentMs / startedAt`），刷新页面后接着当前项跑。
- **追捕队列**（收集页）：在「获取途径」查到宝可梦后点「加入追捕」，按队列顺序排到最前面（`planPriority` 里排在手动手标之前，`collectionQueueSignature` 把队列一起算进签名）。新增 `hunt` 模式：照常走 `collectTick`，队列全抓到自动收工；可以在任务队列里排「追捕队列」这一项。
- **指定道具刷取**（收集页）：从 `roadItemSources` / `eliteItemSources` 里选一个道具 → 按路程步数估的「每小时轮次」排序列出道路来源（标注 章节未解锁 / 缺徽章 / 缺前置神兽）与精英战来源（条件是否满足）。
  - 选中的道路道具并入 `orbFarmNeeds`：跑「神兽收集 / 协同收集」时由现有 `orbFarmPlan / orbFarmTick` 优先去刷，拿到（或收到赠礼）即停；精英战道具只列条件，不代打。
- **游走传说**（收集页）：列出 8 只游走目标的 优先级 / 已抓 / 当前地图位置 + 剩余分钟 / 需要的天气 / 未解锁时缺哪个联盟；「开始追踪」走 `roaming` 模式。
  - 护栏：包里还有大师球（`items["master-ball"] > 0`）拒绝启动并提示；追踪期间检测到手动切章（`mp-go[data-go]` 受托点击）立刻 `stopMode`。
- 新双语文案（`taskQueue* / hunt* / itemFarm* / roam*`）；全部沿用现有只读纯函数 + 原生按钮路径，不读随机、不改存档。
- 测试：新增 `tests/batch1-auto.test.mjs`（队列状态机、追捕优先级、道具报告、游走报告与护栏、界面/文案/只读契约）。

## 261224.2 — 2026-12-24

### 界面：十个页签收成「冒险 / 养成 / 玩法 / 系统」四组 + 组内子页签

- 从同级脚本（ZGRay00/Catch、SeaL773 工具箱、队伍优化器、推关助手）调研回来，先把面板导航理顺：`TAB_GROUPS` 把原来的 10 个 `data-tabpanel` / tab key 分成四组（冒险 = 推图/收集，养成 = 培养/果子/培育屋，玩法 = 地下/超级进化/游戏城/活动，系统 = 诊断）；单页组（系统）隐藏子行，分组按钮直接落到诊断。
- `selectPanelTab` 仍守原白名单，另记 `settings.lastTabs[组] = 子页`：再点分组按钮回到上次那页，没记着就组内第一页；组按钮 / 子页签的激活态与子行显隐都在这一处同步。
- 点击分组按钮与点击子页签共走 `runTabPanelRender(tab)`（training / pension / underground+mega / casino / collect 的面板重绘）。原有 `if (tab === …)` 与 `if (settings.activeTab === …)` 相关测试依赖的字面串都保留。
- 样式：四个等宽分组标签 + 组内子页签行（`.pca-groups / .pca-group / .pca-subtabs / .pca-subtab-row`）。

### 只读情报：本章能抓什么 + 获取途径（谁在哪抓、几场一遇）

- **本章能抓什么**（收集页）：`chapterCatchReport(save)` 读当前章节每条路线的 `routeWeights(route, phase, weather)`，按「该种权重 ÷ 该路线当次全部权重之和」折算成每场遇敌概率，降序列出；未捕获的标橙；时段（夜间）与天气括在路线行里。
- **获取途径**（收集页）：输入编号 / `#编号` / 中文名（`matchSpeciesQuery`）→ 点候选 → `speciesSourceReport(save, id)`：
  - 野外：走 `plansForSpecies(save, id, ts, { chapters })`（新可选参数：已解锁章节全部地区，不受「收集范围」筛选），每条路线用 `routeWaitForSpecies` 补上概率、约几场一遇、一轮（`route.wild` 个野生点）约几轮、仅特定天气才出现；
  - 固定地点：`chapter.staticEncounters` 的条目（含等级）；
  - 特殊地点：`DATA.specialZones` 命中（含条件是否已满足与缺什么，复用 `specialConditionStatus`）；
  - 游走神兽：`ROAMING_LEGENDARIES` 命中时给指引；已解锁路线有栖息记录但当前时段/天气/季节遇不到的，给「换个时段再查」提示；都没有则说明可能靠进化/赠礼/蛋/交换。
- 纯函数：`weightTotal / encounterChance / encounterWait / formatWait / formatChancePercent`；中英 `TEXT` 两边都加了 `group*`、`chapterCatch*`、`source*` 文案。
- 只读：不碰存档、不点游戏控件；`#pca-source-out` 只在切到收集页 / 点候选 / 输入时重绘（`renderStatus` 仅在未渲染过时补一次），不跟每拍刷新。
- 测试：新增 `tests/source-guide.test.mjs`（纯函数归一化与等待场次、名称/编号搜索、`routeWaitForSpecies` 用真实 `DATA`、`speciesSourceReport` 与 `chapterCatchReport` 的拼装、四组覆盖全部 10 个页签、源码结构与双语文案）。全量 `596 pass`。

### 待办（下一版继续，不在这版）

任务队列（排队 / 跳过 / 存进度续跑）；刷钱·练级每分钟收益排行与换图门槛；路闪预测（剩余场次 / 分钟）；独立孵蛋页三列；指定道具刷取；追捕队列（重玩本章直到抓到）；地下全天计划；对战「最值得练的」；培养方向边际收益（升级 / 一步进化 / 进化后升级）；分段模板；家族图鉴 / 特殊形态说明；迷你条拖动记忆。

## 261224.1 — 2026-12-24

### 修：对战塔「没认出可用状态（unknown）」—— 塔已搬出「活动」页，助手还在活动页找旧卡片

真机 00:27:17 / 00:30:09 / 07:04:52 三次 `对战塔：对战塔页没认出可用状态（unknown）` → `diagnostic` 安全暂停。游戏包（`9c5cbb99cb` 起，`ed54d3cde5` 同）已经把塔从「活动」里搬出来单开一屏。

- 游戏结构（`ed54d3cde5` 实测）：
  - 活动子页注册表 `et` 只有 `chroma / candy / bloc / wb`，没有 `[data-raid-page="tower"]` 那张卡片；
  - 塔是独立屏：boot.js 静态壳 `<section class="screen" id="screen-tower"><div id="tower-root"></div></section>`，入口是侧栏「娱乐」分组里的 `[data-screen="tower"]`（未解锁带 `.locked`，游戏 `onclick` 直接忽略 locked 的点击）；
  - `a.Screens.tower = { render: ne, recap: Ce }`，`ne()` 读 `#tower-root` 渲染 `[data-tw-go]` / `[data-tw-tab]` / `[data-tw-quit]` 等（属性集与旧包一致）。
- 根因：`towerAutoTick` 走 `gotoRaidPage('[data-raid-page="tower"]', '#tower-root', …)` —— `gotoRaidPage` 先 `openGameScreen("raid")` 打开活动屏，再 `document.querySelector("#tower-root")`，**命中了 boot 静态壳**（不管人在哪一屏都在文档里）→ 直接返回空的 `#tower-root` → `towerPageState` = `unknown` → 8 秒后 `towerFail` 抛错、诊断暂停。人一直停在「活动」页，塔屏从没被打开。旧测试把 `gotoRaidPage` mock 成 `() => rootNode`，没拦住这类结构变化。
- 修：
  - `GAME_SCREENS` 加 `tower: { id: "screen-tower", labels: ["对战塔", "tour de combat", "tower"], title: "对战塔" }`。
  - `TOWER` 去掉 `tab: '[data-raid-page="tower"]'`；`towerAutoTick` 改走 `openGameScreen("tower")`（含侧栏分组自动展开 / 收起）。
  - 不在塔屏时先看入口是否 `.locked`：锁着 → 记 `towerLockedWeek` + `autoSkip(towerLocked)`（与「没打通丰缘联盟」同义，零点击、不报 unknown）；`openGameScreen` 抛非 `uiNotReady` 的错 → `towerFail("对战塔页没打开（…）")`；进屏后等 `gameScreenActive("tower") && #tower-root` 再进入原来的三态识别（8 秒）；`uiNotReady` 原样上抛，`autoRun` 不计失败。
  - `towerPageState` 先判 `gameScreenActive("tower")`，不在塔屏一律 `missing`（静态壳 / 上次的旧内容不算数）。
- `tests/tower-auto.test.mjs`：沙盒改成塔屏导航（`gameScreenActive` / `findScreenButton` / `openGameScreen`，调 `gotoRaidPage` 直接抛错）；新增 6 条 —— 先 `openGameScreen("tower")` 再点开始、已在塔屏不点导航、侧栏锁着 → `towerLocked` 零点击、静态 `#tower-root` 不算塔页、入口打开超时 / 侧栏入口缺失都报「没打开」而不是误判未解锁 / unknown、源码不再出现 `data-raid-page`。
- `COMPATIBLE_APP_BUILDS` 收录 `ed54d3cde5`（`node scripts/audit-compat.mjs .cache/app.ed54d3cde5.js .cache/app.0bc93a71a6.css .cache/boot-live.js` 全过）；DATA 基线仍 `3e8639af06`。
- 真机核对（Edge 261223.3 页面）：侧栏「娱乐」→「对战塔」→ `#screen-tower.active`，`#tower-root` 渲染出未禁用的「开始挑战」（`[data-tw-go]`），塔可进。

## 261223.3 — 2026-12-23

### 修：远征选队弹窗卡 32 分钟（只剩 1 只、出发灰、`busy` 不释放、无日志）

真机 23:46:03 派出第 2 号槽位后，弹窗停在「烈咬陆鲨 + 2 空位」、`出发` 禁用、`runtime.busy` 一直 `true`、日志停在 23:46:03；00:18:03 才冒出 `把出战队员换出远征队失败（等待补进远征队员超时）` → `这次不派` → 恢复跑图。期间标签页在后台。

- 根因：`ugSafeExpeditionTeam` 补员走 `dragPokemon`（一次 5 个 `setTimeout` + 落点几何），后台标签页被 Chromium 节流到秒级、几分钟后到分钟级，撤两只 + 补两只被拉成半小时；`while (ugPickerTeam(dialog).length < size)` 又没有上限，`等 4 秒` 的 `waitFor` 也是被节流后的计时器才醒过来。回到前台/点掉弹窗那一刻超时才抛出来。
- 补员改成点一下 PC 卡片：新增 `ugTapPokemon(cell)`，对 `.pc-cell` 派发 `pointerdown` → `pointerup`（同坐标、不移动）。游戏 `EventTeam` 的 `pointerup` 判定「没移动 = 点选」→ `Ae(ra, uid, null)` 直接进队；一次动作只要 1 个计时器，也不吃落点坐标。撤人仍走拖拽（队内槽位点选删人依赖 uid 类型，不赌）。
- 循环封顶：`UG_TEAM_ADD_TRIES = 6`（被「同组只能一只」顶掉时长度不涨 → 试满就交 `ugDispatchBay` 关弹窗、这次不派，不再无限换人）。
- 后台闸门：`document.hidden` 时不派（`undergroundAutoTick` 的派出循环 `break`、`ugDispatchBay` / `ugBuySlot` 开头直接 `return false`），不再在后台开选队弹窗。流程中途切后台的：`ugDispatchBay` 走「关弹窗、不记撞车、不退避」那条，日志 `切到后台被浏览器降速，选队弹窗先关上，回到前台再派`。
- `tests/daily-auto.test.mjs` 新增：`ugSafeExpeditionTeam` 沙盒回归（正常撤 1 只 + 点 1 只补回 → `true`；点进去被顶掉 → 试满 6 次返回 `false`；`document.hidden` → 一下都不碰）；静态契约：无上限 `while` 已删、`ugTapPokemon` 在、后台闸门在、全文件仍只 1 处 `.click()`。

## 261223.2 — 2026-12-23

### 修：兼容性自检（`scripts/audit-compat.mjs`）的三条假缺失 + 支持按旧基线复跑

按 DATA 基线 `3e8639af06`（配套 CSS `app.a80453ecc0.css`）复跑自检时，报 3 条「✗」：

- `[data-update-status]` / `[data-update-history]`：面板「检查更新」区块自己的元素；
- `[data-mega-filter]`：超级石筛选按钮自己的属性。

这三条都不是游戏锚点，是脚本 `ownAttrs` 没把助手自己的 `data-*` 列全。补进白名单后，基线包 102 条全过。

- 用法扩展：`node scripts/audit-compat.mjs [app.js] [app.css] [boot.js]`，第 3/4 个参数显式给配套 CSS 与 boot（boot 传 `-` 表示不带）。旧写法默认读同目录 `boot.js`，而 `fetch-build` 每次都用最新 boot 覆盖它 → 旧 app 会配到新 CSS，只存在于旧 CSS 里的 `#id` 会被漏查。
- 同目录没有 boot.js 时「壳构建 window.BUILD」只提示跳过，不再算失败。
- 核对：基线 `3e8639af06` + `a80453ecc0.css` 102/102 命中；默认（基线 + 当前 boot 的 CSS）103/103；当前线上 `9c5cbb99cb` + `c9d44bcad6.css` 103/103。DATA 基线仍为 `3e8639af06`，玩家脚本逻辑无改动。

## 261223.1 — 2026-12-23

### 修：面板展开时挂机守护把自己的说明当成崩溃页 → 一分钟重载 3 次后「停手」

真机 23:22 日志：`23:22:26 / 23:22:30 / 23:22:31 挂机守护：页面已经崩了，重载页面（十分钟内第 1/2/3 次）` → `23:22:33 十分钟内已经自动重载 3 次还是不行，先停手`；游戏本身一直正常。

- 根因：`crashPage()` 读 `document.body.innerText.slice(0, 400)`；助手面板挂在 `.topbar .tb-sep`（页面最上面），推图页的 `watchdogNote` 原文就有「页面变成「喔唷，崩溃啦」…」（英文 `Aw, snap`）当例子，面板展开时落在前 400 字里 → 每次加载后约 1 秒判崩；`collapsed` 持久化，重载后仍展开 → 连判 3 次。
- `crashPage()`：先剔掉 `#pca-panel` 的 `innerText`；标题命中才直接认；正文只在短页面（≤ 800 字）里认，正常游戏页不再因长文本里的一个词误判。
- `tests/watchdog.test.mjs`：补面板文案回归（中文「喔唷，崩溃啦」/ 英文 `Aw, snap`）、长页面里 `ERR_CONNECTION_RESET` 不认、真崩溃页仍认。

### 修：远征队选中正在出战的队员 → 游戏弹「仍然要派出吗？」确认框，助手卡在框上

游戏包 `9c5cbb99cb` 出发前新检查：远征队与 `save.road`（正在推图 / 收集的出战队）有交集就 `UI.confirm`「…正在战斗中：它会离开你的队伍，探险结束后回到电脑。仍然要派出吗？」（取消 / 仍然派出）。点「优化」优先选最强，多半正是 `road` 里那几只（真机截图：暴鲤龙；超级路卡利欧、请假王、请假王）。

- `ugDispatchBay()`：点完「优化」后读 `#evt-team .slot.filled[data-uid]`，撞上 `road` 的拖回 PC（`dragPokemon`，与专属队伍编辑器同一套），再从 `#evt-pc .pc-cell[data-uid]:not(.evt-lock)` 拖不撞 `road` 的替补补满；换不出来就关弹窗并退避。
- 绝不点「仍然派出」：一次抽走 3 只当前出战队。真弹出确认框时点 ghost「取消」。
- 退避：`runtime.ugRoadBlock = { sig: road 签名, until: now + 1 小时 }`；`road` 变了立即解除；退避期间 `undergroundAutoTick` 不再为此开地下通道页、也不买槽位；`ugDispatchBay()` 返回 `false` 时不记 `ugNoteDispatch()`。
- 已选的出战队伍（`eventTeams["under:<bay>"]`）撞 `road` 时不走直接出发键，改走选队弹窗换人；`tests/daily-auto.test.mjs` 契约补确认框 / 选队 DOM 选择器。

## 261222.2 — 2026-12-22

### 修：隔夜回来点「继续」后离线追赶没跑完就开点 → 培育屋 / 糖果工厂两条超时 → 安全暂停

真机 19:03：`19:03:09 停在标题页，已点「继续」回到游戏` → `19:03:28 培育屋自动：等待培育屋页面超时` → `19:03:34 糖果工厂：等待团体战页面超时` → diagnostic 安全暂停；游戏几秒后自己好了，面板却一直停在「空闲（暂停）」。

游戏包 `34dfb8a4eb` 的启动顺序：点继续 → 标题 DOM 立刻移除 → `Cloud.ready()` / `Clock.ready()` → 离线追赶（`body.launching` + `.cu-veil`「Rattrapage de ton absence…」）→ 最后才给 `#side [data-screen]` 绑点击。`#tabs` 和 `#screen-adventure.active` 是 boot.js 静态壳，点完继续那一刻就「看起来就绪」；隔夜（01:17 → 19:03）追赶要十几秒，8 秒静置不够，点击落在未绑定的按钮上。

- `gameUiMounted()`：`body.launching` 或 `.cu-veil` 在时不算就绪（静置计时清零，追赶结束后重新 8 秒）。
- `gameOverlayOpen()`：`.cu-veil` 也算遮罩。
- `tests/startup-ready.test.mjs`：uiHarness 支持 `launching` / `veil`，补「追赶中不就绪」「追赶结束后重新静置 8 秒」。

## 261222.1 — 2026-12-22

### 修：地下远征「起点层」设成 1 无效（issue #1）

- 现象：面板起点层选 `1` 后，每次仍从已解锁的最高层出发；直接手动改游戏里的层数下拉，派出去之前又会被改回最高。
- 根因：`ugAutoFloor` 判的是 `wanted > 1`，把 `1` 当成了「没设」，回退到最高解锁；`ugDispatchBay` 派前又按它写回游戏下拉 `select[data-ug-from]`。
- 改为 `wanted > 0`：`0` = 最高解锁，`1` = 固定第 1 层（未解锁的固定层仍退回最高解锁）。
- 「改完即保存」面板早已有 —— 起点层下拉的 `change` 委托里已有 `saveSettings()`，不另加保存按钮。
- 测试：`tests/daily-auto.test.mjs` 补 `ugAutoFloor: 1` 用例（`best=200 / 30 / 0` 均返回 `1`）。

## 261220.2 — 2026-12-20

### 修：配队拖放找不到空槽 → 抛错 → 收集流程安全暂停 6 小时

真机 2026-12-20 15:40:41：「规划缺失图鉴：找不到将烈焰猴加入队伍的拖放位置」→ `diagnostic` 把 `paused` 置 true，直到 21:43:50 才被重新启动 —— 中间六个小时什么都没干。同一天 15:25–21:47 还在「甲虫徽章 ⇄ 巨人洞窟」之间每 ~2.5 分钟来回换队（每趟 12 次拖放），根因见下面第二条。

- `configurePreset` 加人时不再只认 `#team-slots .slot.empty`：
  - 新增 `dropTargetFor()`：先给空槽 1.5 秒轮询（容忍上一步落盘后页面还没重绘完）；6 个槽全满就找队里**不在目标名单**的已填槽，把卡直接拖到它的槽位 —— 游戏 `x()` 里「电脑 → 已有槽位」就是替换（新成员进这个槽、旧成员回电脑）。换下谁记一条日志「第五队槽位已满，将 X 直接换下 Y」。
  - 移除阶段每轮重新读存档再找多余成员（原来用进入时的快照），槽位没画出来不抛错、交给加人阶段的替换兜底。
  - 超时补拖也走 `dropTargetFor()`；真没位置时抛「找不到将X加入队伍的拖放位置（队伍已满：现有人选）」。
- 配队失败不再触发全局安全暂停：新增 `applyCollectionTeam()` / `deferCollectionTeamRetry()`（`COLLECTION_TEAM_RETRY_MS = 90_000`），「规划缺失图鉴」「返回目标章节」两处换队失败只记一条红字（`…，90 秒后重新规划`）、清掉当前目标、`teamStatus` 写「配队未完成，稍后自动重试」；`collectTick` 开头按 `collectionTeamRetryAt` 等 90 秒后重新规划。`uiNotReady` 照旧不计。

### 修：季节只在「合众 + 室外」才读得到 → 季节限定种每 2.5 分钟来回抢占目标

同一段日志的另一半：`15:38:09 虫宝包优先级已生效，暂停小球飞鱼并重新规划` → `15:39:15 虫宝包当前昼夜或天气条件已变化，重新规划目标` → 下一拍又选回虫宝包，整天循环。游戏只在「合众 + 室外节点」才写 `#arena[data-season]`（bundle 里的 `Sa()`：其它地区 / 洞穴室内 `delete t.dataset.season`）。在巨人洞窟（室内）读到 null → 季节排除整段失效 → 只在春天出没的虫宝包（矢车森林 `spring` 桶）又成可抓目标 → 切回甲虫徽章（室外，`data-season=winter`）立刻失效。

- `currentSeason()` 改为：DOM 上有合法 `data-season` 就信它（能覆盖活动强制季节）；没有就按游戏 `DAYTIME.season()` 同一套公式算：`SEASONS[Math.floor(天序号 / 3) % 4]`，天序号 = 本地日历日按 UTC 零点换算（每 3 天一季，换季日与游戏一致）。

### 测试

- 新增 `tests/team-apply-fallback.test.mjs`（3 条）：六槽全满 + 目标最后一只还没进队 → 把多余成员直接换下而不是抛错；全满且全是目标成员还缺一只 → 报错带「队伍已满：现有人选」且不乱拖；配队失败只记红字 + 90 秒后重试、不设 `paused`，`uiNotReady` 照旧不记。
- `tests/build-data.test.mjs`：`currentSeason` 用例改成「DOM 优先 + 按日历公式兜底」（12-20 冬 / 12-21 春 / 12-24 夏 / 12-27 秋 / 12-30 冬）。
- `tests/mega-collect.test.mjs`：季节切片终点标记跟着新签名改成 `function currentSeason(`。
- 全量 `node --test "tests/*.test.mjs"`：586 pass。

## 261220.1 — 2026-12-20

### 适配线上新包 `3e8639af06`（游戏 v0.6.29，2026-12-19～20 连续换包后的当前版本）

- `package.json` `build` 改指 `.cache/app.3e8639af06.js` / `.cache/lang-zh-Hans.2bd229d5ee.js`；`COMPATIBLE_APP_BUILDS` 自动含新包，旧包 `242da9ca97`、`d8f0c00f1d`、`1c6ca6eb54` 等留在列表。
- 逐字段比对新旧包数据：只有 **2 处**改动 —— `mega.spotFresh.from` 30 → 35、`mega.chapter.pity.shinyFrom` 5 → 10；物种 / 章节 / 神兽区 / 巢穴 / 战斗 / 游戏城全部照旧，语言包 0 条差异。
- `scripts/build.mjs`：新包把口味方块商店改成 `["spicy",…].map(s=>({id:"taste-"+s,price:20,region:"unova"}))`，价格正则从写死 `t` 放宽到任意变量名。
- 选择器审计（`scripts/audit-compat.mjs .cache/app.3e8639af06.js`）：依赖的 id / data-* / 类名全部命中；线上 20 分钟一检查的 v0.6.29 新特性（新图标、交易市场、联盟奖金）不涉及自动流程。

### 修：宝可方块在零点换日时「没渲染出按钮」→ 三次失败把今天整天跳过

真机 2026-12-20 07:02（= 巴黎 00:02）：「宝可方块：宝可方块页没渲染出按钮」。巴黎零点后的几分钟，今日节目还没从云端下发，游戏整页只画 `.pg-empty`（`Le programme du jour arrive dans quelques minutes.` / `Chargement…` / `Le boss du jour n'a pas pu être chargé…`）。旧代码干等 8 秒就抛错，`autoRun` 连记三次失败写 `blocSkipDay`，当天不再打。

- `blocAutoTick` 等待时一并识别 `.pg-empty`：有内容就记一条日志（带游戏原文，同一条只记一次）、`autoNote` 写「今日节目还没加载出来，等一会儿再看」，返回 `autoSkip(...)` 不抛错；下一次按 `autoRun` 的 2 分钟冷却再来看，直到按钮出现。真的既没按钮也没占位时仍抛「宝可方块页没渲染出按钮」。

### 修：地下通道跨零点第一趟把昨天的计数带过来（07:00 就报「次数对不上」）

真机 2026-12-20 07:00（巴黎 00:00 换日）：07:00:03「派出第 1 号槽位（今日还肯派 8 趟）」→ 07:00:08「我们记的次数和游戏对不上（游戏还剩 7 趟），按游戏的重算一次」。根因 `ugNoteDispatch` 先把 `ugSentDay` 写成今天，再调 `ugSelfSent()` —— 它看到「今天」就把昨天剩下的计数（7）带过来 +1 = 8，第一趟就记成满额，只好再触发一次校正。

- 先判断旧 `ugSentDay` 是不是今天再取旧值：跨日从 0 开始 +1，同一天照常累加。

### 测试

- `tests/bloc-states.test.mjs` 新增「`.pg-empty` 加载中不抛错 / 不记完成 / 不记跳过，日志带原文」；`tests/daily-auto.test.mjs` 新增跨零点计数用例；`tests/build-data.test.mjs` 更新基线构建号并钉住两处概率改动。全量 **583 pass / 0 fail**。

## 261218.1 — 2026-12-18

### 修：每日团体战卡死一整天（「不选就卡了，选完又卡了一个弹窗，最后没有打」）

对着线上包 `242da9ca97` 的团体战源码逐行核过，卡点都在「存档说选好了、游戏说不算」和「游戏弹的框没人处理」：

- **盟友槽改以界面为准**：游戏对「存档 `raids.pick` 的 key 在名单里找不到」（换了 boss / 机器人重建 / 好友没了）也画成空槽 `rc-grp free`，旧代码只看存档 pick 就跳过 → 永远不补。现在 `selectFirstDailyRaidAllies` 只跳过界面非 `free` 的槽；名单是空的框先关掉、隔 1.2 秒再看一次（数据可能还没拉下来），两回都没有才返回失败。
- **点「开始」后游戏弹的框全部就地处理**：新增 `raidStartOutcome()` 区分 进入战斗 / 确认框（已有异色或当天还能重抽时的 `Lancer`）/ 游戏自己弹的盟友框 `#modal-root.open .raid-dlg` / 配队面板 `#evt-pick.open`。确认框点掉继续等；盟友框选一个（名单空就关掉）后重查槽位再点一次开始；配队面板优化关闭后重来。最多 4 轮，不再把弹框当「配置已失效」抛错、把框留在屏上。
- **弹窗串行清理**：游戏的 `a.UI.modal` 排在一条链上，前一个没关后一个永远不开。新增 `pickFromAllyDialog()` / `drainAllyDialogs()`：选槽前最多 4 轮，能选就选 `[data-pick]`，不能选就点 `.dc-x` 关掉。
- **点了开始没反应时带出游戏原话**：新增 `lastRaidToast()` 读 `#toasts .toast` 最后一条，12 秒没进战斗就报「点了开始没反应（游戏提示：……）」，交给调用方推迟 5 分钟。
- **`.pg-empty` 不再误记「今日已完成」**：`#chroma-root` 里的 `.pg-empty` 只是加载占位 → `dailyRaidEntryState` 返回 `waiting`，推迟 5 分钟后再看；只有整页未解锁才记完成。

### 测试

- 新增 `tests/daily-raid-launch.test.mjs`：假 DOM 复刻这一屏的 7 个用例（空槽补选、已选槽不点、游戏弹框选/关、点开始后弹盟友框/确认框/配队面板、只弹提示时报错带原话）。
- `tests/build-data.test.mjs` 更新对应断言。

## 261217.2 — 2026-12-17

### 修：「第五队未能完整应用」—— 队伍按游戏互斥规则先过滤再拖

游戏 `beingOf` 把所有超级进化形态并进同一个 `"mega"` 组，`keepOne` 一队只留一只 mega；`TEAM_APART` 是 `[[643,[64602]],[644,[64601]]]`（只有焰白/暗黑酋雷姆，640 普通酋雷姆不冲突）。旧的 `teamIdentity` 只比独占形态 `u` 与种族号，推荐阵容可能带两只 mega，拖第二只时游戏把第一只踢回电脑，最后一个 uid 永远等不到，整条收集链卡死在「第五队未能完整应用」。

- `scripts/build.mjs` 给 `DATA.species` 的 mega 形态补 `mega: true`（50 个）；`teamIdentity` 改为 mega 共用一组、闪光与普通分组不同、独占形态按基础种族；新增 `teamMembersConflict` 同时检查 `beingOf` 同组与 `TEAM_APART`。
- `recommendTeam`、章优化 / worker（`teamApart` 传入 worker）、`fixedTeamCompatible` 全部改用冲突判定：自动阵容不再出现两只 mega、不再成对放 TEAM_APART。
- 新增 `legalizePresetTeam`：`configurePreset` 拖拽前先按互斥规则过一遍 desired 名单，冲突者剔除并写日志「第五队按游戏互斥规则调整：剔除 X（一队只能一只超级进化）；换成 Y」，用同地区可出战、能力最高的替补顶上；替补也不够时不再静默，报「未能完整应用：X（被 Y 顶掉）」。
- `applyRecommendedTeam` 以 `configurePreset` 实际落盘的名单回写 `teamPlan` 与签名。

### 修：固定神兽一直连败不换人 / 换上去还是打不过

5 级鲤鱼王级别的强度卡在 100 级由克希时，旧逻辑要「连败 3 次 → 换 4 套近似阵容 → 全输才放弃」；而且选队只看模拟伤害，98% 血但赢不了的阵容也会被换上去白打 3 场。

- 删掉 `SPECIAL_HOPELESS_DAMAGE`（0.8 阈值）：进地点前 `specialForecast` 只要模拟最强阵容 **赢不了** 就判定打不过并跳过，不再看打掉多少血；`specialForecast` 同时模拟玩家自己配的专属队伍/当前第五队，能赢就不判死。
- `automaticFixedTeam`：固定神兽换队时若最佳模拟结果 `win === false`（含回退的启发式阵容），不拖进专属队伍，直接返回 `{ exhausted: true, best }`；`specialCollectionTick` 写「自动阵容打不过（没有能赢的阵容，模拟最高约 X% 血，累计失败 N 次），先跳过，换下一个收集目标」并 `markSpecialSkipped`。
- 精英赛不套此规则（模拟公式不同）。

### 改：宝可方块打首领前先点游戏自己的「Optimiser」

- `blocAutoTick`：已有队伍（`data-bb-go` 在位）时也先点 `data-bb-team`（「Changer」）打开队伍面板 → 点 `#evt-pick #evt-opt`（「Optimiser」，无首领时不渲染则跳过）→ 关面板 → 点攻击；日志分别写「已用游戏优化配队并开始今日攻击」/「队伍已就绪，直接开始今日攻击」。
- 页面三态注释更新：已配队时 `.bb-acts` 同时有 `data-bb-team` 与 `data-bb-go`。

## 261217.1 — 2026-12-17

### 更新机制向 PokeCatch-Helper 看齐

对照了 PokeCatch-Helper 的更新流程（`version.json` + 后台定时查 + 页面内每几分钟 live check + 顶部提示卡 + 设置里的更新页），把它能用到油猴脚本的部分搬了过来：

- **远端版本清单 `dist/version.json`**：构建时从 `CHANGELOG.md` 自动生成（版本号 / 日期 / 这一版的 `###` 标题当更新说明 / 最近 6 版记录 / 体积）。脚本查更新先取这几十行 JSON（几百字节），失败再退回读脚本头部 1KB 的 `@version`；解析时版本号严格按 `YYMMDD.N` 校验，说明文字只当纯文本（去尖括号 + 截断 200 字）再转义显示。
- **页面常开也会发现新版本**：以前只在刷新页面时查一次（六小时缓存），挂机几天都看不到新版。现在标签页可见时每 30 分钟查一次（`UPDATE_LIVE_GAP`），切回标签页也顺手查（仍受节流）；失败后 10 分钟就重试（`UPDATE_RETRY_GAP`），不是白等六小时。
- **发现新版弹一次桌面通知**：每个版本只提醒一次（`pca.update-notified.v1` 跨刷新记住），日志同时写「发现新版本 …：更新说明」。
- **提示带上更新说明**：顶部横幅显示「已发布新版本 v（当前 vc） · 更新说明」，头部徽章的 tooltip 也有；诊断页「查更新」里新增：
  - 「自动检查更新」开关（默认开；关掉后只留手动「查更新」按钮）；
  - 上次检查时间与结果（已是最新 / 发现新版本 / 失败原因分四类：源上还没有 404、忙或挂了 429/5xx、连不上、其它）；
  - 「最近几个版本」列表（来自远端 `version.json`，比当前新的标「可更新」）。
- 仍然保留：`@updateURL` 让 Tampermonkey 自己更新、点「更新」打开安装页、「以后再说」按版本忽略、默认不自动弹安装页。
- 说明：Tampermonkey 的脚本不能像扩展那样把新文件写回自己的目录再自 reload（PokeCatch-Helper 靠 `showDirectoryPicker` 写文件夹），安装那一步仍由 Tampermonkey 的安装页完成。

## 261216.5 — 2026-12-16

### 固定神兽：自动阵容打不过就跳过，换下一个收集目标

借鉴 PokeCatch-Helper 的传说流程（用游戏自己的战斗代码先算胜率，低于 5% 的目标直接 `dropped`，本轮不再碰）。
之前这边是「连败 3 次 → 换一套启发式阵容 → 4 套换遍 → 卡在原地」，所以 5–8 级的队被送进 100 级由克希（#480）的地点后会永远卡住。
现在：

- **进地点前先模拟**：`specialForecast` 按游戏公式（`LEGEND_ZONE.HP 3`、`POWER 0.5`、队伍光环 `Lt(teamMons)` 的 `1.15^rank`、`ENEMY_HP_PER_ALLY`）把最佳阵容重放一遍；
  赢不了且最强阵容打不掉 **80%** 血（`SPECIAL_HOPELESS_DAMAGE`）→ 判定打不过，写日志「自动阵容打不过（模拟最强阵容只打掉约 X% 血），先跳过，换下一个收集目标」，直接不进去。
- **连败 3 次换队时也按模拟选**：`bestSpecialLineup` 在 `recommendFixedTeam` 给出的前 4 套未试阵容里各跑一次真实战斗公式，赢优先、否则选打掉血最多的；日志写「模拟最多约 X% 血」。
- **4 套阵容换遍仍不过** → `markSpecialSkipped` 记下原因（累计失败次数），若还在地点内立刻 `switchChapter` 离开，清掉目标让 `collectTick` 选下一个；
  不再只显示「无新的合格阵容，可手动换队」然后每拍空转。
- **跳过的有效期**：6 小时（`SPECIAL_SKIP_MS`）或电脑前 24 只候选（等级/星级/闪光）变了即失效，自动重试；全部固定目标都被跳过且没别的可做时，
  日志写「暂时没有可收集的目标：… 自动阵容打不过已跳过，等 PC 变强或 6 小时后自动重试」，不误报「图鉴收集完成」。
- `collectionPlansForSpecies`、`collectionQueueSignature`、`legendaryCollectionTick` 的手动/彩色宝珠/选择目标都会过滤掉被跳过的固定神兽，队列签名改变时立即重排。

### 战斗失败也写日志

- 固定神兽：`noteFixedLoss` 每次新败都写「由克希（睿智洞窟）：战斗失败（本阵容连败 N/3）」。
- 精英：`continueIndependentCondition` 记「精英 …：战斗失败（本阵容连败 N/3）」，换队后 `notedLosses` 归零重新数。
- 徘徊神兽：`collectTick` 的 `failed` 分支写「…：战斗失败（累计失败 X 次，本次连败 Y 次），重开路线再试」。

### 其它

- `simulateDeterministicBattle` 支持 `encounter.roundLimit`（固定神兽按游戏 60 回合上限），不再一直磨到 200 回合。
- 删掉未使用的 `SPECIAL_SIM_POOL` 常量。

## 261216.4 — 2026-12-16

### 修：「超级进化」页签一大片空白

`261216.3` 把阵容三张卡（`guideTeam` / `teamCopy` / `duplicateKeepTitle`）挪进推图面板时多写了一个 `</div>` —— 推图面板提前闭合，
后面的页签面板全被吞进 `pca-tabpanel push` 里面，父级 `:not(.active){display:none}` 一挂，切到「超级进化」就整片空白（面板其实在，只是被隐藏了）。
现已把三张卡各自闭合、推图面板闭合数对齐（`<div>`/`</div>` 各 114），所有页签恢复正常渲染。

### 修：收集超级石「已启动但没反应 / 原地重进章节」

真机监控（实时存档 + 日志 + 浏览器）：`原石徽章` 每 ~2 分钟来一条「已进入：原石徽章」，节点进度却一直在 4 之前、石头拿不到。两个原因：

- **把 `adv.zone` 当成"不在本章"**：道馆 / 首领 / 定点战斗时 `adv.zone` 非空，旧逻辑每拍都走 `switchChapter(目标章)`，
  而 `switchChapter` 的早退要求 `!adv.zone` → 于是真的打开地图**重进同一章**，把节点表冲回开头，永远走不到 102-103 号道路那个野生节点。
  现在只有 `adv.chapter` 不对、或停在活动 / 联盟 / 对战塔时才切章；人在本章且游戏正在打关卡（`adv.zone`）一律等它打完（冷却分支同样处理）。
- **野外目标不看「这条路线此刻刷不刷它的家族」**：旧逻辑只确认章里有这个地点，于是选中火焰鸡石（原石徽章 · 102-103 号道路 · 夜晚），
  而心金魂银 102-103 夜里火稚鸡只占 **4%** 权重，还要再乘 1% 掷点，等于永远空转。
  新增 `megaWildFamilyShare`：按游戏栖息地权重（昼夜 + 天气 + 季节，含季节硬排除）算目标家族在路线里的占比，占比为 0 的路线直接跳过；
  新增 `megaStepCost` 估算走到该节点要打几场，`megaCollectEffort = 剩余次数 / (占比 × 野生数) × 路程`，
  `megaCollectPlan` 改为 `pending` 优先 → `effort` 升序 → `left` → 名字（不再只按 `left` 拿苹果比橘子）。
- 新增阻断原因 `species`「路线此刻不刷它的家族」，和 `weather` 分开报（有匹配路线且天气过、但家族占比全 0）。

### 适配新游戏包：构建 242da9ca97（lang 0c72ec696e）

- `package.json` `build` 改指 `.cache/app.242da9ca97.js` / `.cache/lang-zh-Hans.0c72ec696e.js`；`COMPATIBLE_APP_BUILDS` 自动含新包，旧包 `784c82c0ab` 仍留列表。
- 与上一版逐字段 diff 只有 3 处：章节 67（七宝市 Maillard）第 5 步等级带 `[20,21] → [18,20]`；推币机天空币 `every 100 → 50`、`bins` 权重 `30/66/80/66/30 → 24/80/64/80/24`；lang 包 0 条差异。
- `scripts/build.mjs` 的 `tasteOrder` 正则不再绑定混淆名 `r`（新包改名），改成 `=["atk","def","spa","spd","spe"],`。

## 261216.3 — 2026-12-16

### 新：收集超级石（第五种自动任务）

「超级进化」页签顶部新增「开始收集超级石」（`startMode("mega")` / `runtime.mode === "mega"`）。
自动去刷还没拿到的超级石，**拿到一颗自动换下一颗**；每日任务照旧先做（`manageDailyAuto` / `prioritizeDailyRaid` / `hold` 都不改）。

- `megaCollectAction(save, item, now)`：只看三类可刷来源 —— 野外掉落（`drop` 的 `at` 地点 + `when` 天气/昼夜，`megaStepWeatherSet` 照游戏 `ma(node)` 取昼夜+天气+季节）、
  章节首领（`chapterIndex <= unlocked` + `megaBossSlotOpen` 每小时窗口 + 该路线天气等于 `when`）、定点判定（章节含该地点、`pending` 直接去、冷却、天气、队伍缺员）。
  其余原因：`kalos` / `geode` / `locked` / `team` / `other`。
- `megaCollectPlan`：`pending` 优先、其次 `left` 升序、再按名字；`megaCollectBlockedNote` 把阻断按原因计数写进日志。
- `megaCollectTick`：没通关卡洛斯只记一次；全刷完（只剩晶洞）→ 通知 + `stopMode("超级石已集齐")`；有目标 → 写 `runtime.target = "mega:<key>"` 与 `targetPlan`（面板「目标」列显示石头名 + 地点），
  不在目标章就走 `switchChapter`；定点缺队伍成员 → 从盒子里挑**等级最高**的补进第五队（保留现有成员，最多 6 只，`configurePreset(4, uids)`）；
  到章后按存档签名（`key, mega.q, mega.qb, battles, team`）重开本章一次把定点判定掷出去；冷却中 → 去那一章攒战斗数，节点走完就重开；没东西可刷只记一条，不空转。
- `megaChapterExhausted`：按章节节点类型判「后面只剩 `item / heal / gift / unlock` 这类游戏自己过的节点」，四类战斗节点 `wild / trainer / gym / static` 只要还在就不算走完。
- 接线：`SESSION_MODES` 加 `"mega"`、`startMode` / `stopMode` / `resumeLastSession` / `offerResume` / `modeLabelOf` / `renderStatus` 标签与字段重置、`window.__pokeCatchAssistant.startMega`。

### 新：超级石面板补齐黑猫那三件（筛选 / 地点条件标注 / 自检指纹）+ 剧情赠礼提示

- **筛选**：地区（含地下晶洞）/ 来源 / 远近（≤20 · 21–80 · >80）/ 成色（下一颗普通 / 异色）+ 名称搜索；选中 chip 高亮，计数「共 N 项 · 很近 M 项（未集齐 K 项）」。
  筛选存在 `settings.megaFilter`，搜索框重绘后恢复焦点与光标（否则每敲一个字就丢焦点）。
- **地点 / 条件标注**：每行写出中文地点（`megaPlaceLabel`，补了 `Tour Maîtrise / Cave Connecterre / Route Victoire / Palais Chaydeuvre`）、
  还没打到的章节打 `.locked` 并写「（还没打到）」、「未限定专属地图」、限天气/昼夜、定点队伍要求、未通关卡洛斯前置、待领取提示。
- **剧情赠礼提示**：列出实验室赠礼与卡洛斯剧情直接给的 3 颗（`story`：`gem-lucario` / `gem-mawile` / `gem-tyranitar`），状态分「已领 / 可领 / 还没打到 / 条件未满足」，位置写到章节 + 地点。
- **自检指纹**：比对页面游戏脚本名（`gameBuild()` 得到的 `app.<build>.js`）与 `DATA.appBuild` / `COMPATIBLE_APP_BUILDS`，存档 `trainer.since/id`、`mega.n/r/q/g/s`、`stats.battles`、`under.opened[4]` 是否齐全，
  预测引擎是否产出有效数字；折叠展示，pass / warn / fail 三档。只读，不联网。
- `build.mjs` 新增剧情赠礼抽取：遍历章节步骤的 `gift` / `reward`，收集含 `gem-*` 的条目写成 `kind: "story"`（带 `chapterIndex / chapter / region / place / gift / once?`），
  3 条都抽不到直接抛错。DATA：42 颗石头 / 11 类来源 / 49 条记录。

### 删：每日整体规划页签

按用户「这个规划没啥用删掉，按活动顺序做就行」：删掉 `data-tabpanel="plan"`、`ENGINE_SOURCES` 沙盒引擎与全部 `plan*` / 规划 i18n / 默认设置、
`vendor/engine/`、`tests/engine-plan.test.mjs`、`docs/每日整体规划.md` 以及 `build.mjs` 的引擎源码内嵌。每日任务仍按现有活动顺序调度。

### 移：阵容三张卡并入推图页签

`guideTeam` / `reteam` / `dup-on/off/cancel` 与 `data-guide-hint="team"` 从原「阵容」页签挪到「推图」页签；删掉 `team` 页签与 `data-tabpanel="team"`。`allowed` 现为 10 个页签。

### 修

- 预测项的 `kind`（`wild`）和 DATA 来源的 `kind`（`drop`）不是一套字：加 `MEGA_SOURCE_KIND` 映射，否则野外石头全部落进 `other`（测试抓到）。
- 章节走完判定只认 `wild|item|static` 会漏掉 `trainer / gym` 节点：改成「后面没有四类战斗节点」。

### 数据与测试

- `tests/mega-panel.test.mjs` 37 项（+6）：来源 11 类 / 3 颗剧情赠礼、筛选与计数、筛选高亮与搜索、
  地点条件标注与 locked、赠礼卡与 `story` 状态、自检指纹各档、面板接线与事件字符串。
- 新增 `tests/mega-collect.test.mjs` 18 项：来源映射、卡洛斯 / 晶洞门槛、野外天气、不限地图、未解锁、章节窗口 + 天气、定点 pending / 冷却 / 缺员 / 盒里没有、待天气定点、计划排序与阻断备注、
  节点走完判定、tick 六条路径（未通关、刷完停止、下一目标 + 进章 + 重开一次、换队伍、到手切换、冷却与消耗节点、野外原地等 / 重开、不可动只记一次）。
- `scripts/check-mega-data.mjs` 期望来源 11 类并断言 3 条 story（班基拉斯带 `once`、路卡利欧无 `once`）。
- 全量 `node --test "tests/*.test.mjs"`：564 项全绿；`grep -c '\.click()' dist/…` = 1。
- 同步 `README.md`、`docs/功能与模式.md`、`docs/超级进化石与宝石优先度.md`。

## 261216.2 — 2026-12-16

### 修：精灵觉醒配队卡死「等待电脑中的喷火龙 (Méga Y) 超时」

- 根因：游戏电脑搜索框（`#pc-search`）按**家族所有成员在 DEX 里的真名**做子串匹配；游戏里 70062 的
  DEX 名是「超级喷火龙Y」，而我们的物种名是「喷火龙 (Méga Y)」—— 拿它当搜索词，家族里
  一个成员都对不上，`#pc-grid` 直接是空的，`waitFor` 只能等到超时，`configurePreset` 卡死。
- 修法：新增 `pcSearchTerm(id)`，有形态后缀（`d`）的取基础种名，并去掉括号 / 字母尾巴：
  `70062 → 喷火龙`、`20107 → 未知图腾`、`49317 → 阿尔宙斯`、`67001 → 花叶蒂`。
  4 处 `#pc-search` 填值统一改用它：`configurePreset`、`revealPokemonCard`、`setDuplicateKeepForMon`、
  `findFixedTeamCard`。

### 修：刚加载就冲每日 →「找不到培育屋入口 / 找不到地下通道入口」

- 新增界面就绪闸门：标题页「继续」还在（`.ti-go`）、导航没挂（`#tabs [data-screen]`）、
  没有活动主屏（`[id^="screen-"].active`）都算「界面没就绪」；挂好后再**静置 8 秒**
  （`GAME_UI_SETTLE_MS = 8_000`）才放行自动动作，期间状态栏写「等待游戏界面加载完（导航和主屏挂好后再静置 8 秒）」。
- `openGameScreen` / `openScreen` 在导航没挂时抛 `error.uiNotReady`；`exclusive` 收到它只
  `runtime.uiNotReadySeq += 1`，**不调 `diagnostic`、不暂停、不报警**；`autoRun` 发现 seq 变了就当
  「这一拍不算数」，不记失败、不推进放弃计数。

### 修：刚启动 idle 就白烧增效果子（蔓莓果 捕获率 ×1.25）

- 新增 `berryMomentReady(save)`：buff 按真实时间走 60 分钟（同种可叠到 8 小时），刚进游戏还没开打就吃不划算。
  现在只有「自动目标在跑」或游戏里确实在打（战斗 / 待选择 / 联盟 / 对战塔 / 团体战）才自动吃；
  界面未就绪的前 8 秒由上面的闸门统一拦住。

### 新：超级石掉落预测 + 章节首领战轮换（只读，参考「超级黑猫」补齐）

数据来自新包 784c82c0ab 里游戏自己的规则常量（`build.mjs` 新增抽取）：

- `DATA.mega.spotRate = 0.01`、`spotGap = 15`、`spotFresh = {from:30, step:0.005}`；
- `DATA.mega.chapter = {gem:0.03, shiny:0.1, event:0.075, pity:{from:30, step:0.005, shinyFrom:5, shinyStep:0.01}}`；
- `DATA.mega.weatherSlotMs = 3600000`；章节来源 `lucarionite` 标 `fixedRate: true`。

超级进化页签新增两张卡片：

1. **超级石掉落预测** —— 35 颗非定点来源逐颗算「还需约几次」（野外按 `gem:<tag>` + 家族同池、
   章节首领 `mraid:<key>`、定点判定 `spot:<key>`、至尊晶洞 `geode4` 的通道 20/21/22）：
   首颗何时出、什么成色、异色还需几次、同池里谁会先出（约 n 次）、已触发待结算（`mega.wait` / `mega.spot`）、
   定点冷却还差几场战斗（`mega.qd` 保底 / `mega.qb` 冷却 / 章节 `mega.r`+`mega.dry` 保底全按游戏公式）。
2. **章节 mega 首领战 · 轮换时段** —— 按游戏 `WEATHER.chance("mraid:"+key+"|"+slot) < 0.075` 的 FNV 哈希
   复算每小时轮换：当前开放（到几点、还剩多久）、1 小时内将开、今日全部时段（可折叠），已拿异色石的首领隐藏。

核对：`compare-cat.cjs` 对拍黑猫引擎 —— 野外 / 晶洞 760 项 0 差异（章节与定点黑猫是旧模型，没实现
游戏新包的保底与异色强制）；`ref-mega.cjs` 按游戏源码逐行重写的独立参考实现对拍定点 + 章节 3200 项 0 差异。

### 测试

- 新增 `tests/startup-ready.test.mjs`（`pcSearchTerm`、`gameUiMounted/gameUiSettled`、`uiNotReady` 不计失败、`berryMomentReady`）。
- `tests/mega-panel.test.mjs` 追加 9 项：野外同池/晶洞通道/章节首领、保底、固定异色、定点冷却与 pending、天气黄金向量、轮换时段、两张卡片渲染；新文案 key 中英齐全。全套 552 项全绿。

## 261216.1 — 2026-12-16

### 适配新包：构建 784c82c0ab（lang b47274157a）

- 新包数据差异：`species` 906 → 907，多了 **49317 阿尔宙斯 (妖精)**（`fairy`，图鉴号 493-Q）；
  好友狩猎区（Safari des Amis）出没键从 `day/night/rain` 改成 `storm`，个别权重改 5 / 0.2。
  章节 102 / 特殊区域 56 / 招式 / mega / 游戏城全部照旧。
- `COMPATIBLE_APP_BUILDS` 加入新包并保留旧包 `95e43dca13`（旧包仍可识别）。
- `scripts/build.mjs` 里 5 处依赖混淆变量名的正则改成锚点匹配（`matchNear`），新包压缩名换了也能解析。
- 新包玩法变化：糖果工厂 / 宝可方块新增 `CONFIG.*.MORE = ["kalos"]` —— **卡洛斯联盟通关后每天各多一趟**
  （`runs` 字段记录今天已跑趟数）；游戏城再见转盘新增 `SB_SLOW` 档；糖果每日 Super Bonbon 上限 `SB_DAY = 1/0`（不设上限）。

### 修：糖果工厂没打却显示「今天的 run 跑完了」

两处原因，一起修：

1. **状态认错了**。新包把「Nouveau run dans …」倒计时也挂到了标题栏 —— 所有非 played 状态的页面都有
   `[data-cr-timer]`。旧 `candyPageState` 只要整个 root 里见到 `[data-cr-timer]` 就判 `played`，
   于是「还没配队（team）」「日计划没到（day）」「丰缘没通关（locked）」这些**禁用按钮**的状态
   全被当成「今天打完了」，直接把 `candyPlayedDay` 记成今天并写进今日清单。
   现在只认**禁用 `.mp-go` 按钮里面**的 `[data-cr-timer]`；禁用按钮再按页面结构分成 `team` / `day` / `locked`：
   - `team` → 走配队流程开跑；
   - `day`（云端日计划还没到）→ 多等一会儿，仍没到就返回、不记失败、不记跳过；
   - `locked`（丰缘没通关）→ 记 `candyLockedDay`，清单显示「还没解锁（要先打通丰缘）」。
2. **完成判据漏了 `runs`**。新包 `playedToday` = `played === 今天 && runs >= 当天趟数`
   （卡洛斯通关后每天 2 趟，第 1 趟跑完 `runs=1` 页面仍可再跑）。旧 `candyDoneToday` 只看
   `played === 今天 && !run`，第 1 趟跑完就报「今天跑完了」。
   现在 `candyDoneToday` 要 `runs >= 每天趟数`（旧包存档没 `runs` 按 1 趟算），
   并新增 `candyFinishedToday` 统一清单 / 调度的判定；旧版误记的 `candyPlayedDay` 在存档明说
   「今天只跑了 1 趟、还能再跑」时自动作废，清掉重跑。
   另外存档说跑满也要开一次页面确认（云端可重掷当天糖果，`day` 带 `reset`；重掷后 `played` 仍是今天但页面允许再跑），
   页面确认过倒计时后才写 `candyPlayedDay` 当天不再碰。
3. 清单在「第 1 趟跑完、还剩 1 趟」时显示「第 1 趟跑完了，还能再跑 1 趟（卡洛斯）」。

### 修：宝可方块同样按 `runs` 判完成

- 新包每次攻击写 `bloc.runs`，卡洛斯通关后每天可攻击 2 次。以前 `blocRunDay = 今天` 点完第 1 次攻击就写，
  当天第 2 次不会再打。现在 `blocDoneToday` / `blocFinishedToday` 同糖果一样按 `runs >= 每天次数` 判，
  `blocRunDay` 只当页面确认过的标记。

### 修：`regionChampionDone` 恒为 false（卡洛斯通关也认不出来）

- 判据写的是 `step.kind === "champion"`，但生成数据里冠军步骤的 `kind` 是 `"gym"`，只多带 `champion: true`
  （例如 `Maître Kalos`）。于是这个函数**永远返回 false**：卡洛斯通关后「传说超级团体战」仍显示锁定、
  `weeklyRows` 的 `kalosOpen` 恒为 false、每日多一趟的趟数也判不出来。
- 改按游戏 `STORY.regionDone` 的判据：`step.kind === "gym" && step.champion && badges.includes(step.badge)`，
  并且 `adv.unlocked` 越过该地区最后一个联盟章也算通关。
- `nextCapChapter` 里同款冠军步骤判定一并修正（之前那一条也永远匹配不到，不过程序仍靠 `gym` 分支跳过）。

## 261213.3 — 2026-12-13

### 修：战斗一直在跑时，培育屋 / 地下通道被整条饿死

真机自检（2026-12-13 10:23）：本章连着战败 **56** 次、`adv.battle` 一直为真，结果是

- 培育屋「还有 1 颗蛋到点」不孵；
- 地下通道「已结束待领 1」不领、「还能派 0」；
- 面板只写一句「战斗进行中，等这一场打完」——而那句话永远等不到。

原因：空闲分支拿 `save.adv.battle` 当总闸，一句 `return` 把整条流水线停了。

改法：`adv.battle` 不再当总闸，只记成 `battleLive`，**只挡住「要占整块冒险屏」的四件**
（糖果工厂 / 宝可方块 / 对战塔 / 传说超级团体战）。培育屋和地下通道只「看一眼就走」，
切页面不会打断游戏自己的推进（2026-12-05 已实测），照旧放行。
`adv.pending`（碑文这类当场要做选择的）仍然是一票否决。

### 说明：那拍 26 分钟不是卡死

自检里「最长 1560162 ms（其中等 1559696 ms）」是标签页被浏览器挂起时定时器被节流导致的，
不是死循环 —— 同一时间 `最长等待` 标签是「孵化结果卡 · 60.0 秒」，说明没有任何一次等待真的超了 60 秒。
真正偏慢的是面板状态栏：6509 次 × 86.4 ms 全量重排，后续再优化。

## 261213.2 — 2026-12-13

### 新增：传说超级团体战接入自动化

面板「活动 → 每周玩法」多了一个开关。整个流程只用游戏自己的按钮：

1. 活动页 → `[data-raid-drawer="mega"]` 抽屉 → 等 `.mr-pn` 渲染；
2. `[data-mr-team]` 打开游戏的队伍面板 → 点它自带的「优化」→ 关掉；
3. `[data-mr-go]` 出发（它的回调就是 `goZone(区域, 层级)`），进去以后和糖果工厂一样由游戏自己跑战斗。

- 已经在打（只剩 `[data-mr-follow]`）就什么都不点，只报「跟随即可」。
- 按钮被禁用时把按钮上写的原因（等级 / 传说数量 / 本期结束）原样搬到面板，**绝不硬点**。
- 只有存档里真出现 `adv.zone` 才记「本周已参战」；点完没进去下一轮再试。
- 按周记账（UTC 周一），排在塔之后、地下之前 —— 三者抢同一块冒险屏。
- 解锁条件是通关卡洛斯联盟；活动页没这张卡就记「本周入口不存在」，不再反复试。

### 新增：世界首领 · 阿尔宙斯「前往」按钮（**不代打**）

面板那一行右侧多一个按钮，点了走：地图 → 神奥页签 → `.mp-row[data-ch="Z493"]` → `.wb-view`。

**攻击永远不代点**，理由写在代码和文档里：每天只有 3 次（`PER_DAY`），每次换一队、打完回复到明天，
伤害还要提交到云端 —— 盲点等于替你把当天额度用掉。

- 游戏包里两处 DOM：护盾期只有 `[data-wb-atk]`，破盾后是 `.wb-view.wb-capv` + `[data-wbz-go]`；
  宝可方块那页也用 `.wb-view` 前缀，所以选择器写成 `.wb-view:not(.bb-view)`。
- 碑文封印（`.lz-seal`）如实报出来，不硬点。

### 顺带修的

- 每周卡片的三行状态不再是写死的「待接入」：团体战那一行读自己的按周记账，
  世界首领那一行在自动化开着时写明「助手只送你到页面」。
- 重新勾上「传说超级团体战」开关会清掉本周的「未解锁 / 已参战」记账，等于「本周再试一次」。

### 测试

532 条全绿。新增 `tests/weekly-raid.test.mjs`（14 条）：选择器与游戏包一致、世界首领导航只点两下、
团战三种互斥状态的分支顺序、禁用按钮不点只报、进战斗才记账、调度位置、双语 key、单点不变式。
`tests/weekly-panel.test.mjs` 补两条：世界首领永远挂「前往」按钮、团战那一行反映本周记账。


## 261213.1 — 2026-12-13

### 新增：每日整体规划（新页签「规划」，只读）

同一只宝可梦一天只能出发一次，逐趟「各挑最强」会互相抢人 —— 主力被塞进眼前分高的那趟，
真正能出传说晶洞的趟反而凑不出人。新页签把**今天剩下的趟当成一个整体**来算。

**不是估算，是游戏自己的推演**：助手从页面里找到正在跑的那份游戏 bundle，原文下载下来，
连同 `vendor/engine/` 里的沙盒引擎塞进一个 `sandbox="allow-scripts"` 的 iframe，
在那个不透明源里跑一份游戏副本（DOM / 存储 / 网络全是空壳），用真实的 `Underground.simulate`
和存档里的真实趟次序号推演 —— 路线、战斗、掉落和游戏里点出发逐项一致。

- **探底** → **排趟次**（每个洞 × 每个候选趟次的收益矩阵，全排列求最优）→ **按天花板分配** →
  **逐趟穷举已解锁起点**（1 / 25 / 50 / 75 / 100 / 150 层）→ **跨趟爬山**
- **只在今天打开的洞里挑**：一趟绑一个洞，主题就是洞里显示的那个；派出去一个洞游戏会立刻换新主题，
  所以一轮最多排「空闲洞数」趟，打完点一次重算接着排
- 三套目标预设（传说晶洞优先 / 稀有晶洞优先 / 神奇糖果优先）+ **六项自定义权重**
- 预算 120 / 240 / 420 次精确推演，带进度、随时可停

**边界**：面板只读存档、只算，不点游戏任何按钮；沙盒是不透明源，读不到页面 DOM / localStorage，
策略是 `default-src 'none'` 不许联网；存档只把**原文**交给引擎，游戏存档一个字节都不会被改；
副本占几十 MB，闲置 8 分钟自毁。

**真机实测**（内置浏览器 + 0.6.231 真实 bundle + 465 只存档）：启动引擎约 1.7 秒，
规划 2 趟 / 预算 60 次约 14 秒。

### 新增：vendor/engine/（vendored 沙盒引擎）

`engine-core.js` + `engine.js` 原样落地，构建期内嵌进产物。来源是 **PokeCatch传说精英 v1.38.4**（Chtholly），
逐字符比对有测试守着；对战 / 世界 / 任务三个模块助手用不上，没带。来源、授权与两条构建期硬约束见
`vendor/engine/README.md`。

### 顺带修的

- `scripts/build.mjs` 的两处占位符替换改成**函数式替换** —— 字符串替换会把 JSON 里的 `$&` / `$'` / `$``
  当成替换模式，内嵌大段源码之后这是个真雷。
- 构建期新增守卫：vendored 引擎里只要出现 `.click()` 就直接构建失败（单点不变式对 vendored 代码同样成立）。

### 测试

新增 `tests/engine-plan.test.mjs`（12 条）：vendored 引擎与产物逐字符一致 / Node 可加载 / 桥接页认得 `underPlan`、
引擎客户端只读（不点、不写 localStorage、不用 GM 接口、沙盒不联网）、坑洞板、配额、权重、方案渲染、
面板控件与 52 个双语键、页签接线、默认设置、设置落盘、沙盒页 token、下载候选回退链。
全量 **516** 条通过（原 504 + 12）。

## 261212.4 — 2026-12-12

### 新增：升星宝石缺口（只读，地下页签底部）

按目标星级算「还缺几颗、能不能靠合成补上」。**只读** —— 助手不替你升星、不动宝石。

- 升到第 N 星要 N 颗，**升满 ★5 共 15 颗**
- 同属性 **3 换 1** 往上一档，最多合到**稀有**（`GEM_FUSE_TOP = 2`，传说宝石和蛋白石都合不出来）
- **低阶宝石只折「低阶目标用剩的」** —— 同一 key 上低星目标先占，高星目标只能用剩下的
- 双属性两条路各算一遍，取能凑出最多的那条
- 默认只看**闪光和神兽**（满图鉴时一屏几百只没意义），可勾「显示全部」
- 阻断按游戏原判据逐条报：满档 / 不在盒子里（寄养·探险队·交换中）/ 没到 100 级 /
  **有 mega 形态但不是 supreme**（升过星会被 `r0` 迁移清零并退蛋白石）

顺手把构建期的 `tierIndex` 完整实现了（捕获率 + 栖息地占比 + 家族种族值 + `TIER_MIN` + mega 形态加成），
每个物种的宝石档位和 key 都写进 `DATA.rank`。

> **一个重要结论**：蛋白石（`:4`）只给 **supreme mega** 升星，而 supreme 正好就是那 8 个
> 「有 mega 形态但没石头」的传说 mega（超梦 X/Y、拉帝亚斯、拉帝欧斯、盖欧卡 Primo、固拉多 Primo、
> 烈空坐、蒂安希）—— 42 颗石头对应的 mega 形态**都不是 supreme**，升星会被清零。

### 新增：游戏城页签（只读）+ 宝可方块预测

新页签「游戏城」，三台机器 + 方块，**全部只读**（不投币、不喂方块）。

**老虎机**：3 条 20 格 reel、5 条线全打、底注 2500。三连同符号按 `pay × 倍率` 赔
（7 = 220×、BAR = 66×、皮卡丘 15×、小磁怪 12×、喵喵 10×、瓦斯弹 8×、树莓果 6×）；
**线头两个树莓果赔 2×、线头两个瓦斯弹赔 1×**。6 档倍率 `[1,5,10,50,100,250]` 带系数和奖池。
面板还按 reel 表给出各符号的出现次数和「三连概率」的量级估算（明确标注游戏停止逻辑未公开）。

**神秘道具**：老虎机和弹珠台**共用**同一份 4 档权重表。

**推币机**：一枚硬币 10 jetons，天空每 100 枚掉一个物品（宝石 55% / 石头 30% / 进化道具 15%），
槽位 2 是 mega 石头；宝石 4 档 60/28/10/2%；累计投入 2.5 万 / 5 万 / 10 万 / 15 万 / 20 万各送一只。

**宝可方块**：`mon.taste = { h, up, sw, n }` 的完整算法移植（`eff` / `finv` / `mult` / `feed` / `draw` / `valid`）。
每项最多 25 级、同时只能养 2 项（超了顶掉最低的那项）、总加成上限 20%，倍率直接乘进种族值。
**下一次神秘糖果会抽到什么可以精确复算** —— 随机源是 `zo("taste", uid:td, n)`，`td` 是已喂次数。

### 测试

新增 `tests/rank-casino.test.mjs` 16 条：升星数据自洽（supreme 正好 8 个、42 颗石头的 mega 都不是 supreme）、
`rankNeed` 15/12/0、合成规则（3:1、上限、reserved 扣减）、`rankWhy` 五种判据、最优路线与缺口、
「低阶目标先用」、三块面板的只读不变式、老虎机数据完整性 + 三连概率推导、方块曲线与反函数、
喂食顶替、神秘糖果预测的确定性（换 uid / 已喂次数 / 训练师种子都要变）、tab 接线 + 双语文案。
全量 **504 条通过**；dist 里仍只有 1 处 `.click()`（在 `pacedAction` 内）。

## 261212.3 — 2026-12-12

### 新增：超级进化面板（只读）

面板多了一个「超级进化」页签。**只读** —— 助手不替你 mega、不取回石头、不点任何按钮，
只告诉你「现在能 mega 谁 / 缺哪颗 / 去哪拿」。

数据全部在构建期从游戏包抽出来（`DATA.mega`），42 颗石头 + 8 个没有石头的传说 mega，
**每颗石头都至少有一个来源**（这条有测试钉着）。

| 来源 | 数量 | 门槛 |
| --- | --- | --- |
| 野外捕捉掉落（`DROPS`） | 16 | 抓这一家时按概率掉，有些限天气 / 时段 / 路段 |
| 章节 mega 首领战（`MegaChapters`） | 10 | 指定章节的指定路段 + 指定天气，3% 掉（路卡利欧那只是 100%） |
| 固定地点神秘石头（`SPOTS`） | 6 | 队伍里要有指定宝可梦 + 天气，每 15 场战斗最多掷一次，每次 1% |
| 晶洞第 5 档（`MEGA_STONES`） | 3 | 至尊晶洞 10% 掉（化石翼龙 / 大钢蛇 / 勾魂眼） |
| 地下强化满档（`RANK_GEMS`） | 3 | 沙奈朵 / 暴飞龙 / 烈咬陆鲨 升到满档 |
| 布拉塔诺博士实验室赠礼 | 4 | 妙蛙花（默认）/ 喷火龙 X·Y（初始是小火龙，二选一）/ 水箭龟（初始是杰尼龟） |
| 对战塔（`TOWER_GEM`） | 1 | 巨金怪：普通 165 层 / 异色 200 层 |
| 培育屋孵蛋 | 2 | 袋兽（蛋孵的）、差不多娃娃（孵满 25 颗蛋） |
| 推币机天空 mega 槽位 | 1 | 胡地：普通 + 异色都到手后不再掉 |

所有来源都要**卡洛斯联盟通关**才掉。面板会直说这一点。

### 纠正：升过星就 mega 不了

之前记的是「必须 ★0 才能 mega」—— **对的**；中途一度被「`evoBlocked` 传了 `rank:0`」误导改成
「升星不挡」，这次照源码逐行核回来：判定函数里有一条显式的

```js
if ((+mon.rank || 0) > 0) return e("Un Pokémon ranké ne peut pas méga-évoluer.");
```

**升过星的个体不能 mega，要先在地下仓库退星。** 后面那句 `evoBlocked({...mon, rank: 0}, mega)`
把 rank 抹成 0，只是为了不让 `evoBlocked` 重复报同一个原因 —— 拦截在它前面。

挡 mega 的一共五条：个体在**培育屋** / 在**地下探险队** / 在**交换中** / **升过星** / **跨地区**
（link 模式下）。面板按这五条报「被拦住了」，并注明是哪一条。

### 纠正：实验室赠礼按「初始宝可梦」分支，不是「领了几次」

`adv.gifts["starter-kanto-kalos"]` 存的是**初始宝可梦的图鉴号**（1 妙蛙种子 / 4 小火龙 / 7 杰尼龟），
不是次数。所以这份赠礼覆盖 **4 颗**石头，不止喷火龙 X/Y：

| 初始宝可梦 | 给 |
| --- | --- |
| 妙蛙种子（默认支） | 妙蛙花进化石 |
| 小火龙（#4） | 喷火龙进化石 X / Y 二选一，**合计只留 1 颗** |
| 杰尼龟（#7） | 水箭龟进化石 |

补正逻辑：已领过这份赠礼 + 初始是小火龙 + 没从野外掉过 charizardite 时，游戏会把普通版 X+Y
的持有数压回 1 颗（多余的直接删掉）。

### 面板怎么分类

| 状态 | 含义 |
| --- | --- |
| 现在可 mega | 有石头 + 有可用个体 |
| 缺石头 | 有可用个体，没石头 → 列出所有来源和进度 |
| 被拦住了 | 有个体但全被上面五条拦着（**不管有没有石头** —— 报「缺石头」会误导人白刷） |
| 有石头没个体 | 石头在手，但没有对应的 base 宝可梦 |
| 已 mega | 石头已用掉 / 存档里已有 mega 形态 |

另外单独统计**蛋白石库存**（地下第 5 档宝石，只给 supreme mega 升星用），
并列出 8 个「有 mega 形态但游戏里根本没石头」的传说 mega（超梦 X/Y、拉帝亚斯、拉帝欧斯、
盖欧卡 Primo、固拉多 Primo、烈空坐、蒂安希），免得人去白找。

### 测试

新增 `tests/mega-panel.test.mjs` 22 条：数据完整性（42 颗都有来源、章节索引对得上地区）、
存档读取（含脏数据夹取）、**升星挡 mega**、五条真阻断、异色石只配异色、已 mega 的不算候选、
各来源的真实进度（含实验室三支分支）、只读不变式（不写存档 / 不 click / 不调游戏 API / 不碰 DOM）、
双语文案齐全。全量 487 条通过。

`scripts/check-mega-data.mjs` 顺手修好：原来硬编码了已失效的 `.cache/live/lang-zh-Hans.*.js` 路径，
跑一次就 ENOENT；现在改读 `dist` 里的 `DATA.mega`，并加了一堆断言（石头 42 块、10 类来源齐全、
章节索引可定位、攻略表 42 行图鉴编号对得上、legendForms 一一对应），任何一条不过就退出码 1。


## 261212.2 — 2026-12-12

### 修复：培育屋的异色结果已经由服务器掷骰子

游戏 0.6.x 起孵蛋多了一步云端确认（`app.95e43dca13`）：

```js
// openEgg 的判据（ol）
!sandbox && Number.isInteger(egg.k) && !("shiny" in egg) && !Number.isInteger(egg.so)
  && !本地兜底集合.has(uid) && !!Cloud.eggServer
// → await Cloud.eggOpen({k, id, sp, bx, g}) → 把 s 写进 egg.so
// hatchEgg：Number.isInteger(ca.so) ? ca.so === 1 : Jo(ca)
```

**有 `so` 就完全用服务器结果，本地哈希只作兜底。** 本地公式一点没变（哈希种子、
`SHINY_RATE 1/512`、`SHINY_PARENT_RATE 1/16`、`SHINY_BERRY_MULT 2`、`SHINY_BERRY_MAX 4`
逐项对过），物种和亲本也仍是本地掷的 —— 变的只是「异色结果能不能提前知道」。

| 我们的东西 | 原来 | 现在 |
| --- | --- | --- |
| 面板「预测 N 颗蛋」的结果列 | 给「闪光 / 普通」 | **「服务器决定」**；只保留闪光率 |
| 亲代交换对比 | 数「几颗会闪」 | 比**期望异色率**（服务器也认 `sp` / `bx`，概率是同一套） |
| 自动喂靛莓果 | 只在「不吃果是普通、吃一颗就变闪」的那颗上喂 —— 拿本地骰子算的，服务器一接管就是**瞎喂** | 不挑蛋：有果 + 有百变怪 + 孵化栏没满 + 层数没到 4 就喂 |
| 孵化栏里已开过的蛋 | — | `egg.so` 有值就直接报服务器的结果；带 `k` 未开的报「未定」 |

### 修复：孵蛋被拦下的两种原因认不出来

游戏 `Me(egg)` 按 `wait` 分三种提示，中文原文（`lang-zh-Hans.f8a09da287`）：

| `wait` | 原文 | 我们原来 |
| --- | --- | --- |
| `off` / `auth` | 登录后即可让这颗蛋孵化。 | ✗ 正则写的是「请先登录」—— **中文里根本没这四个字**，于是「没登录」一直被记成「孵化点了，但存档里这颗蛋还没消失」 |
| `soon` | 请稍等：几分钟后再试。 | ✗ 完全没有这一类 |
| 其他（`net`） | 无法连接服务器：蛋会等着你，请稍后再试。 | ✓ |

`soon` 单独退避三分钟（不是十分钟）—— 那颗蛋马上就能孵，别压着。

### 新增：挂机守护（崩溃页 / 失联超过一小时就重载）

按需求**不做心跳巡检**（用户脚本没有 service worker，起不了后台定时器）。只做两件事：

- 页面变成浏览器崩溃页（喔唷，崩溃啦 / Aw, snap / `chrome-error:` / `ERR_*`）→ 重载；
- 这一拍距上一拍**超过一小时** → 说明标签页被冻结 / 休眠 / 挂起过，游戏自己的计时器和
  存档早就错位了 → 重载。后台标签页最多被节流到一分钟一拍，所以一小时一定是真被挂住了。

防死循环：十分钟内最多三次，再不行就停手 + 通知。暂停 / 让路给别的标签页时不算失联。
重载只刷新网页，存档在 localStorage 不会丢。面板「换包刷新」那张卡里多了开关，默认开。

### 测试

新增 `tests/watchdog.test.mjs` 11 条、`tests/daily-auto.test.mjs` 2 条（服务器判定 / 靛莓果按期望喂），
改写 1 条（孵蛋被拦下的三种原因）。全量 465 条通过。

## 261212.1 — 2026-12-12

### 新增：对战塔自动化（每周）

面板「活动 → 每周玩法」里的对战塔从「待接入」变成真实状态，并多了一个开关。

| 事实 | 来源（游戏包 `app.95e43dca13`） | 助手怎么做 |
| --- | --- | --- |
| 塔**没有选队按钮** | `newRun()` 自己从 `[...allMons(), ...underMons()]` 按种族值总和从强到弱排，每物种只上一次、中途不回复，差 `MARGIN`(10) 级以上的休息 | 只点游戏自己的 `[data-tw-go]`，不碰队伍面板 |
| 一周以 **UTC 周一** 为起点 | `weekKey()`：`new Date(Date.UTC(y, m, d - (getUTCDay()+6)%7)).toISOString().slice(0,10)` | `towerWeekKey()` 照抄同一套算法，记账按周不按天 |
| 跨周自动作废 | `run()` 里 `run.week !== weekKey() && (save.tower.run = null)`；`best()` 只认本周 | `towerSnapshot()` 只取本周的 `run` / `best` |
| 只有**首次过层**发奖励 | `cleared()` 里 `floor > best.floor ? K(floor) : 0` | 本周已有成绩且没有进行中的 run → 直接收工，不再从第 1 层重爬 |
| 解锁条件 | `unlocked() = regionDone("hoenn") \|\| ignoreLock()`；首页卡片也只在这个条件为真时渲染 | 用 `gotoRaidPage(..., { optional: true })` 探卡片，没有就记 `towerLockedWeek`，本周不再试 |
| 三态按钮互斥 | 正在跑 → `[data-tw-follow]`+`[data-tw-quit]`；中途停下 → `[data-tw-go]`+`[data-tw-quit]`；没开跑 → 只有 `[data-tw-go]` | `towerPageState()` 靠按钮组合认，不看文案（中/法/英三套都会变） |
| 停在「商店」页签时三种按钮都不渲染 | 页签是 `[data-tw-tab="tower"]` / `[data-tw-tab="shop"]` | 认出 `shop` 就先点回「塔」页签再认一次 |
| `[data-tw-quit]` 的回调是 `leaveTower()` + 重开一趟 | 会把这一趟的层数白扔掉 | **永远不点**，只在 `querySelector` 里用来认状态 |
| `[data-tw-go]` 被禁用 | `fe() = !!Cloud?.hold`，或 PC 里没有可出战的宝可梦 | 认成 `busy`：只等，不算「没认出状态」；连续 5 次才放弃本周 |
| 开塔会 `Raids.clear()` | 和每日团体战抢同一块冒险屏 | 团体战在跑时让路；塔排在糖果 / 方块之后 |

放弃记账不走 `autoRun` 的 `giveUpDay`（那个写的是巴黎日期），由 `towerAutoTick` 自己按周记：
连续 3 次认不出页面、或「继续」点了 8 次还在原地，就写 `towerSkipWeek` 并弹一次通知。
在面板上重新勾选开关会清掉本周的「跳过 / 未解锁」记账。

### 顺带

- 游戏今天又换包（`4a1547283b` → `95e43dca13`），数据逐字段无差异，只追 build 号；`dist` 已用新包重建。
- 每周卡片的对战塔一行现在报真实状态：未解锁 / 本周可开跑 / 进行中 · 第 N 层 / 本周最高 N 层 / 本周已跳过。

### 修复：通用关弹窗逻辑会去点「要你做选择」的弹窗

日志里那条 `有个弹窗点了关不掉：选择一位同伴 好友 星者无疆` 不是弹窗坏了，是**助手自己在跟自己的代码打架**。

| 事实 | 后果 |
| --- | --- |
| 助手自己会开盟友选择框（`#modal-root.open .raid-dlg`，里面是 `[data-pick]` 选项），并有专门的 `closeAllyPicker()` | 通用出口 `dismissIdleModal` / `dismissGameModal` 也在扫 `.dexcard-modal`，一点 `.dc-x` 就把它关了 |
| 关闭逻辑的兜底是 `modal.querySelector("..., button")` | 认不出 `.dc-x` 时会点到**某个选项**上 —— 等于替你乱选一个盟友 |

改法：加 `choiceModal()`（认 `.raid-dlg` / `[data-pick]` / `.raid-pick` / `.raid-allies`），
`dismissGameModal` 遇到它直接返回 false 不点；`dismissIdleModal` 占住这一 tick、
在面板上写「在等一个需要选择的弹窗，助手不替你乱点」，只记一次日志。

### 调整：地下通道「再点一次」不再当错误报

`点了领取，结算层还没出来，再点一次` 原来每次都按 error 记，但第二次点到了就是正常路径
（结算层动画慢）。现在只在第一轮记一次、且按 info 级别；真失败的那条
（`奖励没领到（结算层没弹）`）仍然是 error 并退避十分钟。

### 还没动的（需要真机复现才能改）

- `全屏结算点了 12 次还停在同一格` —— 晶洞结算层。礼物层那一类已经在 261209.7 修掉了，
  这条是另一层；现在的行为是报一次错 + 占住 tick，不会刷屏，但也不会自己恢复。
- `有个增益点了 5 次不生效` —— 需要知道是哪个增益、点在哪个元素上。
- 终结洞窟宝可梦中心「十分钟内已经败退 3 次」—— 多半是队伍真的打不过，属于预期行为。

### 测试

新增 `tests/tower-auto.test.mjs` 14 条（开跑只点一次且不配队、暂停的 run 走「继续」、
正在跑时不碰页面、糖果的 `adv.tower` 不会被当成塔、本周有成绩不再重爬、上周成绩不算数、
未解锁只记一次、按钮禁用只等不记失败、禁用太久才放弃、商店页签先切回、认不出三次放弃、
「继续」点太多次放弃、调度顺序在糖果 / 方块之后且团体战在跑时让路、面板开关与重勾清账），
`tests/weekly-panel.test.mjs` 改成断言真实状态并补了周键算法（UTC 周一、跨年）与
「本周有成绩就不值得再跑」两条，`tests/idle-modal.test.mjs` 新增 2 条
（选择弹窗一律不点且只说一次、`choiceModal` 按类名和选项按钮都能认出来）。
全量 453 条通过。

## 261209.15 — 2026-12-11

### 修复

| 问题 | 根因 | 改法 |
| --- | --- | --- |
| 助手停在宝可方块页不动，推图被按成「暂停」 | 日志一行「检查每日团体战：等待每日团体战抽取超时」—— 点完「抽取」后等团体战卡的那 20 秒**没有兜底**，超时直接抛给 `exclusive` → `diagnostic` → 整条自动化暂停。同一段里别的分支（页没打开 / 入口不可用 / 列表不出来 / 开打失败）都有兜底，只有这条漏了 | 抽取那一步整体包进 try：点不动或等不到卡都只 `deferDailyRaidCheck` 推迟五分钟，不牵连主线 |
| 抽取后只在冒险屏里找卡 | v0.6.0 起横幅可能开在**侧边面板**，不在 `#raid-root` 里 | 等待改成 `document.querySelector`，两个位置都认 |
| `#raid-root` 还没渲染出来就报错 | 同上，裸 `waitFor` | 同样改成推迟五分钟 |

### 现场（2026-12-11 08:07 连 Edge 读到的）

- 页面停在「宝可方块首领」64%，底部按钮是「明天再来吧！」（今日方块已打完）。
- 侧栏挂着「每日异色团体战 · 点击抽取你的今日团体战 · 5 / 6 个地区」—— 抽取没成功。
- 游戏处于离线状态（「上次在线保存：1 小时 7 分钟前」），抽取大概率需要服务器确认。
- 面板上推图显示「(暂停)」，错误行写着「等待每日团体战抽取超时」。

### 测试

新增 `tests/raid-draw.test.mjs` 4 条：抽取那步的点击与等待都在 try 里且超时走推迟、
等待范围是整个文档、`#raid-root` 未渲染也只推迟、开打那步仍由调用方统一兜住。

## 261209.14 — 2026-12-10

### 真机数据（261209.13 自检，跑了 3300 拍 / 约 50 分钟）

| 指标 | 数值 | 结论 |
| --- | --- | --- |
| tick | 平均 46.93 ms（等游戏 34.61 · 计算 12.31） | 计算占 26%，其中面板每拍都在重画 |
| 最长一拍 | 11 681.8 ms，其中等 11 681.8 | 纯等待，不是性能问题 |
| 存档读取 | 20 338 次调用 / 743 次解析 | 缓存命中 96.3% |
| 面板渲染 / 清单重算 | 3396 / 3396 次（1.03 次/拍） | 第二刀的目标 |
| 日志落盘 | 10 次 · 平均 0.1 ms | 可忽略 |

### 改动

| 改动 | 说明 |
| --- | --- |
| 面板写入去重 | `setText(node, value)`：值没变就不碰 DOM —— `textContent` 赋同样的字符串同样会触发 mutation 与重排 |
| 节点缓存 | `statusNodes(panel, selector)` 把 13 组 `[data-status]` / `[data-auto-hint]` / `[data-guide-hint]` / `[data-berry-stock]` 节点缓存在 panel 自身上；`renderPanel` 重建时整个 panel 换新对象，缓存自然失效，不会留过期引用 |
| 分段计时 | 状态栏 / 每日清单 / 周卡三段各记耗时与次数，自检新增「面板耗时」行 |
| 最长等待标签 | `waitFor` 记下最长那次等待的 label 与耗时，自检新增「最长等待」行 —— 11.7 秒那一拍到底在等什么，日志里看不出 |
| 伙伴冷却 60 秒 → 5 分钟 | 真机 17:32 / 17:34 同一只暴鲤龙被设了两次（间隔 106 秒）：游戏换队 / 回血会重置伙伴，频繁重设只会刷日志、抢屏幕 |

### 测试

新增 `tests/panel-render.test.mjs` 8 条（写入去重 / 空值 / 节点缓存 / 面板重建后不留过期引用 /
renderStatus 里没有裸 `querySelectorAll` 与 `textContent` 赋值 / 最长等待只在更长时覆盖 / 超时也记一笔 / 自检有那两行）。
写法变化牵动三处既有断言（`guide-team` 的 hint 赋值、`weekly-panel` 的 `dataset.sig` 写法、伙伴冷却时长），语义未变。

## 261209.13 — 2026-12-10

### 改动

| 改动 | 说明 |
| --- | --- |
| tick 耗时拆成「等游戏」与「计算」 | `sleep` 累计 `perf.waitMs`，`timedTick` 记录每拍等待量、最长那拍的等待量、计算峰值；等待并发时夹到 0，不会算出负数 |
| 自检 tick 行 | `13 次 · 平均 158.82 ms（等游戏 X · 计算 Y）· 最长 1856.0 ms（其中等 W）· 计算峰值 Z ms · 上一拍 …` |
| 日志体积显示一位小数 | 3 条日志不再被四舍五入成 0 KB |

### 为什么

261209.12 的真机自检给出 tick 平均 158.82 ms、最长 1856.0 ms。那是**墙钟时间**，包含 `waitFor` / `pacedClick` 里的 sleep ——
不拆开就没法判断该不该优化。其余 12 拍合计约 209 ms（平均 17 ms），只有一拍拍掉 1.86 秒，嫌疑集中在等待而不是计算。

### 文档

- README 从 296 行压到 143 行：徽章 + 5 条特点 + 三步安装 + 安全边界 + 文档表。
  明细拆到 `docs/功能与模式.md`（中英对照）与 `docs/开发与发版.md`（发版流程 / 跟进游戏新版本 / 抓包与锚点核对 / CI 顺序）。
- CHANGELOG 全篇去掉对话转述，统一成「现象 / 需求 / 决策 / 改动 / 实测」。

## 261209.12 — 2026-12-10

需求：日志字段更详细、保留条数更多、刷新不丢；持久化带开关，并评估性能影响。

### 先回答「有没有更好的方案」

| 方案 | 存哪 | 刷新后 | 代价 | 结论 |
|---|---|---|---|---|
| 只留内存（原来） | `runtime.logs`，上限 80 条 | **全丢** | 0 | 找 bug 只能靠截图 |
| **localStorage 整份（本版）** | `pca.logs.v1` | 留着 | 500 条写一次 ≈ 8.9 ms，且只在有新日志时写 | ✅ 采用 |
| IndexedDB 追加写 | 异步、不阻塞主线程 | 留着 | 要重写一套读写层 | 之前那套 227 行 IndexedDB 记录已经删掉了，不走回头路 |
| `GM_setValue` | 油猴沙箱 | 留着 | 与 localStorage 同量级 | 要新增 `@grant`，升级时会弹权限确认，不值得 |
| 分片存（每 100 条一个键） | localStorage 多键 | 留着 | 单次写降到 ≈ 2 ms | 复杂度换 7 ms —— 日志几分钟才一条，不值 |

**日志不是存在缓存里，是存在内存里**：页面一刷新 `runtime` 重建，80 条全没。
现在默认落盘（可关），刷新 / 关页面都不丢。

### 改了什么

| 改动 | 说明 |
|---|---|
| 每条日志更详细 | 原来只有 `{ 时间, 级别, 文本 }`；现在多带 **模式**（推图 / 收集 / 团体战…）、**第几拍 tick**、**本会话序号**、**助手版本号** —— 两条日志之间隔了几拍、当时在干什么，比光看时间戳好定位 |
| 持久化（默认开，可关） | 诊断页 →「日志存档」：开关 + 上限 200 / 500 / 1000 + 「复制全部」+「下载 .log」+「清空」。关掉只是不再写，盘上的数据留着 |
| 面板画 200 条 | 原来只画 60 条；自检里的「最近日志」从 6 条加到 15 条 |
| 落盘不逐条写 | 标脏 → 八秒后合并写一次；关页面 / 切后台再强制补写一次，刷新不丢 |
| 多标签不互相抹日志 | 写之前先读盘，按 `时间+序号+文本` 合并去重再截断 |
| 脏数据不炸 | 盘上不是数组 / 有坏条目 / 配额满了：恢复 0 条或降级成「只留内存」，日志本身绝不能把助手搞崩 |
| 自检里装上尺子 | 「日志落盘 N 次 · 平均 X ms · 最长 Y ms · 500/500 条 · 74 KB」—— 觉得卡就自己看一眼数字 |

### 实测（`.cache/bench-logs.mjs`，30 次取平均）

| 上限 | 落盘体积 | 写一次（平均 / 最长） | 启动读回 |
|---|---|---|---|
| 200 条 | 28.7 KB | 2.76 ms / 7.96 ms | 0.54 ms |
| 500 条（默认） | 74.1 KB | 8.90 ms / 13.85 ms | 2.65 ms |
| 1000 条 | 149.8 KB | 15.84 ms / 24.50 ms | 1.47 ms |

一拍 tick 是 900 ms，而**只有出新日志时才写**（日常几分钟一条）—— 摊下来没有可感知的卡顿。
觉得不舒服就关掉开关，或者把上限留在 200。

### 顺手修掉的 bug（这一轮体检出来的）

| 问题 | 根因 | 改法 |
|---|---|---|
| 同一只伙伴被连着记两次「自动伙伴」（真机 13:28:33 / 13:28:37、13:35:35 / 13:36:21） | `setBuddyThroughGame` 里按钮已经写着「已设置」时**既不点也不复核**就返回成功，`exclusive()` 只看有没有抛错 | 按钮已按下时不能点（会把伙伴取消），但必须以存档为准复核；游戏没认 → 记一条「游戏没认这次设置」+ 十分钟退避，绝不谎报；同一只刚设成功一分钟内不再折腾 |
| 点一次「更新」弹出两个安装页标签 | 横幅按钮与「自动打开安装页」的定时检查撞在同一刻，各开各的 | `openUpdatePage` 两秒内只开一次 |
| 「背包里有货，但页面没渲染出这个格子」标成红字 | 核对过游戏包：八颗树果的 `data-k` 与助手用的 key 完全一致，也不是版本问题 —— 是背包面板还留着上一屏的旧 DOM | 降成普通日志、文案改成「下一轮再试」；下一轮自己会好 |
| 死代码两处 | `saveRev()`（上一版加的，没人用）、`targetEnemyIdsForChapter()`（被 `targetEnemiesForChapter` 取代） | 删掉，测试改用 `perf.saveParses` |

「十分钟内已经跳过 3 次宝可梦中心」不是 bug：查过游戏包，`case "defeat"` 每次战败都会播一遍回血过场，
而联盟输一次就退回联盟开头 —— 那是「战败 → 回血 → 从头 → 战败」的循环提示，本来就该留着。

新增 `tests/log-store.test.mjs` 13 条、`tests/buddy-update.test.mjs` 8 条，`npm test` 416 全绿。

## 261209.11 — 2026-12-10

目标：性能优化。先量后改。

### 量出来的东西

`readSave()` 全文件被调 113 处，一轮 tick 里十几二十次（面板渲染、每日清单、
每条 `waitFor` 的轮询条件各调各的），**每次都把整份存档 `JSON.parse` 一遍**。
合成存档基准（`.cache/bench-save.mjs`，同一份 raw 连读 200 次取平均）：

| 存档 | 每次都 parse | 现在 | 倍数 | 一轮 tick 10 次 |
|---|---|---|---|---|
| 111 KB（300 只） | 0.611 ms | 0.001 ms | ×766 | 6.1 ms → 0.01 ms |
| 272 KB（900 只） | 1.428 ms | 0.001 ms | ×2659 | 14.3 ms → 0.01 ms |
| 702 KB（2500 只） | 4.030 ms | 0.001 ms | ×6825 | 40.3 ms → 0.01 ms |

### 改了什么

| 改动 | 说明 |
|---|---|
| 存档按原始字符串缓存 | `raw === saveCacheRaw` 就复用上一次解析出来的对象；游戏一存盘 raw 就变，下一拍自然拿到新对象 |
| `localStorage.getItem` 每次照旧调 | 新鲜度不靠缓存换，缓存只省重复解析 |
| `perf` 计数器 | tick 耗时（平均 / 最长 / 上一拍）、readSave 调用次数 vs 解析次数、面板渲染次数、每日清单重算次数 —— 全写进「自检」 |
| `timedTick` | 计时包在 tick 外面，不动 `async function tick()` 本体（测试都按它定位分支） |
| 只读守卫 | 缓存对象是共享的，所以全文件扫一遍：往 `save` 上赋值 / 原地改数组 / `delete` / `Object.assign` 一律红 |

缓存出来的对象是**共享**的 —— 以前每次 `readSave()` 都是新副本，谁偷偷改了也看不出来；
现在改一次全链路都跟着错。所以那条守卫测试是硬门槛。

### 还没动的第二刀

面板渲染和每日清单重算的计数器已经装上了，等真机数据：自检里那行
「面板渲染 N 次 · 每日清单重算 M 次」出来之后，再决定要不要给清单加签名缓存。

`tests/perf-save.test.mjs` 10 条（缓存命中 / 存盘后重解析 / 坏存档不污染缓存 /
内容与直接 parse 一致 / 全文件只读守卫 / 计时 / 自检里的尺子），`npm test` 395 全绿。

## 261209.10 — 2026-12-10

装上 261209.9 之后的两句反馈：「进度没对上，其他看着正常」「打完之后要把具体的计数输出来」。

### 进度没对上

面板写 `0/150 · 第 1 次`，左边那张卡明明是 `102 / 150`。查了游戏包才明白：

```
J = () => n.S.raids || (n.S.raids = { done, last, bots, pick, allies, clears: 0 })
```

`raids` 的默认结构里**没有 `pity`**，它是第一次上球时才建出来的 `{ n, whole, date }`，
而 `date` 用的是游戏自己的 `H()` 日键 —— 和 `event.raid.date` 未必同一口径。
所以「存档里的保底」这条路一开始就靠不住。

| 改成 | 说明 |
|---|---|
| 以卡片为准 | `raidCardGauge()` 读 `#chapter-btn .ac-pity b`（就是左上角那根条），拿 `102 / 150` |
| 满了也认 | 卡片写 `Prête !` 时按 `150/150` 算 |
| 存档只当兜底 | 卡片读不到（不在冒险页 / 是普通章节的 `Niv. 100`）才退回 `raids.pity` |
| 第几次不再瞎写 | `event.raid.loops` 存档里没有就不写 —— 原来那句「第 1 次」是硬凑的 |

### 打完要带数

团体战那一屏消失时（抓到 / 放掉 / 换天），tick 输出一条：

```
异色团体战结束：神奥 · 钳尾蝎 | 保底 102/150 | 今日第 12 次 | 累计 42 局 · 抓到 7
```

保底取卡片读数，第几次取 `event.raid.loops`，累计取 `raids.tries / raids.clears`。
缺哪一项就不写哪一项，不编数。

`tests/raid-progress.test.mjs` 从 16 条加到 25 条（卡片读数、`Prête !`、跨上下文只比字段、收尾那句的措辞），
`npm test` 385 全绿。

## 261209.9 — 2026-12-10

现象：每日异色团体战耗时较长被判定为超时；活动界面布局变化；需适配新游戏版本。

连上 Edge 读了面板，日志摆在那儿：

```
09:26:29 已换到游戏新版本 8a5d825966 → 4a1547283b
09:47:04 今天的团体战二十分钟还没收尾，糖果 / 方块照跑
09:52:36 地下通道：领取第 1 号槽位
09:52:45 自动远征：等待远征结算超时          ← diagnostic → 安全暂停
```

左边那张卡还是 `异色团体战 · 神奥 钳尾蝎`，保底表 `75 / 150`。所以是两件事撞在一起：
**异色本来就慢**，而**「远征结算」六秒没弹**直接把整条自动化按成了暂停。

| 改了什么 | 说明 |
|---|---|
| 团体战改判"有没有在动" | 进度签名 = `event.raid.id / date / loops` + `raids.tries / clears` + 保底 `pity[地区].n`；任一项变了就重置看门狗 |
| 十分钟没动才说话 | 同一个签名只报一条，动过之后重新武装；不按分钟判死、不暂停 |
| 糖果 / 方块的时间阀同源 | 原来死时钟二十分钟起算，现在「二十分钟**没有推进**」才放行 |
| 面板"进度" | 原来一律写 `runtime.attempts`（团体战里恒为 0），现在写 `75/150 · 第 12 次` |
| 远征结算改软失败 | 点两次（8 秒 / 12 秒），还在就退避十分钟并跳过这个槽位，**不抛异常** |
| 领取按钮消失 = 已收下 | 游戏 `collect()` 成功会重绘掉 `.ug-veil-in`，结算层没弹也照记这一趟 |

团体战进度的四个数从哪来（游戏包里可查）：`RAID.PITY = 150`，`pity[地区] = { n, date }`
每上一次球 +1、抓到清零；`event.raid.loops` 是"第几次尝试"（卡片上那句
`▶ 进行中 · 第 N 次`）；`raids.tries / clears` 是总数。左上角那根条显示的就是保底表。

### 顺带：新包适配（4a1547283b）

`boot.js` 已经指向 `app.4a1547283b` + `lang-zh-Hans.7e87a6c308`。用新包重建后与旧包
（`04653a29e3`）逐字段比对 DATA：

| 字段 | 旧包 | 新包 |
|---|---|---|
| species / chapters | 906 / 102 | 906 / 102 |
| moves / specialZones | 663 / 56 | 663 / 56 |
| encounters / habitats | 74 / 265 | 74 / 265 |
| battle 参数 | — | 完全相同 |
| 有差异的章节 / 新物种 | 0 / 0 | 0 / 0 |

选择器计数也一模一样（`ug-back` 16/16、`oc-modal` 11/11、`rc-det` 2/2、`data-raid-go` 2/2、
`raid-slot` 6/6、`raid-draw` 5/5）。**所以「界面变了」是观感，不是结构改版。**

看游戏的 v0.6.0 更新说明就明白了：*「每个横幅（异色团体战、糖果工厂、对战塔、宝可方块首领……）
都会在主页上方的侧边面板中打开。异色团体战卡片采用了新布局。」* 卡片从 `rc-card` 换成了
`mp-det rc-det`（`rc-card` 在新包里已经不存在了），多了一个 `[data-raid-leave]`「退出团体战」。
我们一直用的是 `[data-rc]` / `[data-raid-go]` / `[data-raid-draw]`，都在。

`tests/raid-progress.test.mjs` 16 条，`npm test` 376 全绿。

## 261209.8 — 2026-12-10

真机 03:41–08:35 卡死五小时。截图是「大舌贝 异色 No.090 关都 118/151」的图鉴卡带「继续」按钮。

复盘日志就对上了：

```
03:40:41 本轮节点已刷完，重玩本章：岩壁徽章
03:41:33 自动伙伴练级：等待宝可梦详情超时     ← 一超时就 diagnostic → 安全暂停
```

根因是一条缝：**图鉴卡不属于全屏过场层**。

| 层 | 谁管 | 结果 |
|---|---|---|
| `.rc-fx / .hatch-fx / .lab-fx / .heal-fx / .gd-fx` | `tapThroughFx` | 点得掉 |
| `.dexcard-modal / .oc-modal / #modal-root.open` | 只有买道具、孵化那几条具体流程里调 `dismissGameModal` | tick 里没有统一出口 |

于是图鉴卡一直挡着：`自动伙伴练级` 去点队伍里的卡片，实际点在遮罩上，
等「宝可梦详情」六秒超时 → `diagnostic` → `runtime.paused = true` → 之后每个 tick 都早退，
面板还正常显示「暂停」，没人知道。

| 改了什么 | 说明 |
|---|---|
| `dismissIdleModal()` | tick 的统一出口：能关就关，关不掉就记一条错 + `autoSkip` 写上「有个弹窗关不掉，等你处理」 |
| tick 两个分支都接上 | 空闲分支和 `runtime.busy` 分支各一处 —— 忙着的那条更要清，否则正在 await 的动作永远等不到页面 |
| 顺序 | 过场层在前、普通弹窗在后（过场在下、弹窗在上时反了就点空） |
| 手动优先 | 八秒内有真人输入就不碰（手动点开的详情卡不会被抢） |
| 二十分钟退避 | 同一块弹窗（类名 + 前 40 字）点不掉就退避，不每 tick 硬怼 |
| `revealPokemonCard` 预清理 | 切到队伍页之前先关掉挡着的弹窗，再点卡片 |

`tests/idle-modal.test.mjs` 8 条。`npm test` 360 全绿。

## 261209.7 — 2026-12-10

真机 00:13 现象：进化动画期间助手卡顿。

连上他的 Edge 看了一眼：进化已经成功了（花洁夫人 Lv.42 在队伍里，图鉴家族 1/3）。
所以不是卡死，是**两边一起点** —— 他手动进化，脚本每隔一秒多点一次「点击继续」，
每段动画都被掐成半截，看着就是一顿一顿。

| 改了什么 | 说明 |
|---|---|
| `noteUserTouch(event)` | 只认 `isTrusted` 的真输入。脚本发出的点击是 element 的 click 方法与合成 PointerEvent，`isTrusted` 恒为 false —— 天然不会自我触发 |
| 命中过场层就标记 `data-pca-user` | 你在哪一层点过，这一屏就归你，脚本连「跳过」都不碰（直接 `return true` 占住 tick，别让别的任务隔着遮罩乱点） |
| 八秒兜底 | 从你最后一次点算起。八秒没再动还停在这一屏，就当人走开了，清标记、收回来自己点，并在日志里说一句 |

日志一行：`这一屏你手动在点，助手先让开` / `这一屏你八秒没动，助手接手` —— 每层各一次，不刷屏。

顺带从游戏 UI 里读到的（之前只知道「商店 10 万」）：**光之石获取地点 = 地下通道守护者 第 25 层起稀有 + 商店 100,000 ₽**。
这条写在游戏自己的道具提示里，比数据里那个 `region:"sinnoh"` 更准。

`tests/fx-handoff.test.mjs` 新增 7 条：点过就完全不动、每层只提示一次、八秒收回、没点过照旧、
合成事件不算、层外点击不影响过场、监听确实挂在页面上。

## 261209.6 — 2026-12-09

真机 21:26 疑问：攻略阵容缺花洁夫人(671)，图鉴中查不到该条目。
查完的结论是**抓不到野生的**：全量数据里 670 / 671 的野外权重只有 0，671 在任何表里都不出现，
只能 `669 花蓓蓓 →Lv.19→ 670 花叶蒂 →光之石→ 671 花洁夫人`。以前只报「缺 花洁夫人(671)」，
玩家不知道该去抓谁。

**这一版只补提示，不买、不点、不进化**（21:37 决策：花金币有风险，只做提示）。

| 新增 | 说明 |
|---|---|
| `wildRouteOf(id)` | 从 `DATA.habitats` 反查「能刷到的野外」：章节 / 路线中文名 / 触发桶 / 权重。**不看当前天气**，提示要说的是「去哪、什么条件下」 |
| `upstreamEvoPaths(id)` | 把这只的所有进化来路摊开（含分支进化），交给下面排序挑 |
| `guideEvolveHint(save, id)` | 拼成一句：`先抓花蓓蓓(669)（第 85 章 密阿雷市 · 4号道路 11.1%） → 练到 Lv.19 变 花叶蒂(670) → 用光之石 变 花洁夫人(671)；光之石背包里还没有，先自己去弄一块` |
| `guideObtainHint(save, id)` | 统一出口：化石复活优先（原有 `guideFossilHint`），其次进化链，都没有就空串 |

挑起点的排序：**已解锁章节** > `base`（无条件）> 章节早 > 概率高。

这条很关键 —— 670 在「朋友狩猎区」雨天挂着 0.2%（第 101 章，通关后才开），
纯按「最近的进化前置」会把人支去等一场 0.2% 的雨；排序后一律选 4 号道路那 11.1% 的花蓓蓓。

`preEvoOf` 的反查表补记了 `item`（原来只记 `level`），否则道具进化那一步说不出来。
道具中文名走 `EVO_ITEM_NAMES`（29 种，取自游戏 `lang-zh-Hans` 原名，不是自己翻的）。

三处提示都换成新出口：`applyGuideTeam` 的通知、`guidePreferredTeam` 的日志、
`guideStuckFallback` 的「抓不到得手动」。

`tests/guide-evolve-hint.test.mjs` 新增 10 条，`tests/guide-fossil.test.mjs` 两条断言跟着改名。
`npm test` 345 全绿。

## 261209.5 — 2026-12-09

修真机 21:00 报的「规划缺失图鉴：等待进入章节87超时」。先核过包：线上 `boot.js` 还是
`app.04653a29e3` + `lang-zh-Hans.8b3062d6c4`，下载回来跟 `.cache` 那份 **sha256 逐字节相同** ——
不是游戏更新，是脚本自己的取向问题。

三个动作：

| 改了什么 | 为什么 |
|---|---|
| 进入按钮先取「刚点过那一行」里的 `.mp-go`，找不到才退到 document | 地图重绘会整块换 HTML，文档级选择器可能命中上一帧残影：点得下去、游戏没反应、也不报错 |
| 点了没切章 → 重选条目 → 再点一次，最多两次 | 重绘瞬间按钮上的 onclick 可能还没挂上；单靠一次点击 + 十秒等待只会撞墙 |
| 失败一次记十分钟黑名单，`availableChapters` 跳过它 | 21:00:25 与 21:01:14 连续两轮算出同一个目标，等于每十秒撞同一堵墙；让别的目标（别的章 / 神兽 / 条件等待）顶上来 |

错误文案保持不变（`等待进入章节${n}超时`），诊断页照旧认得出。重试全部失败才抛。

`tests/chapter-switch.test.mjs` 新增 6 条：一次死点会重试再成功、两次死点抛原文案且只点三次、
一次就成功不重试、黑名单十分钟内排除该章十分钟后恢复、同一章只记一条 error 日志、
纯函数沙盒里没有 `runtime` 时当作没被拦住（窗口长度写成字面量，抽函数不会丢常量）。

## 261209.4 — 2026-12-09

「活动」页的三张每周卡先登记进面板（依据 2026-12-09 20:39 的三张截图）：

| 卡 | 周期 | 面板怎么写的 |
|---|---|---|
| 每周 · 对战塔 | 每周一换周（卡面写「N 天后进入新的一周」） | 名字 + 周期 + `待接入` |
| 世界首领 · 阿尔宙斯 | 每周六 07:00 换期（卡面写「下一期：星期六07:00」） | 名字 + 周期 + `待接入` |
| 每周二 · 传说超级团体战 | 每周二 | 未通关卡洛斯联盟 → `🔒 卡洛斯联盟通关后开放`；通了 → `已开放 · 每周二刷新` |

**这一版只做界面**：不自动进入、不配队、不点击（`tests/weekly-panel.test.mjs` 里有一条专门守着
—— `weeklyRows` / `renderWeekly` 里出现 `pacedClick` / `openGameScreen` / `exclusive` 就报红）。
等真机测过再往上接行为。

唯一从存档读的是第 3 项的解锁状态，用的是新加的 `regionChampionDone(save, region)`：
某地区章节里 `kind:"champion"` 步骤的 `badge` 进了 `adv.badges` 才算通关 —— 和等级上限
（`nextCapChapter`）用的是同一个判据，不是另起一套。别的地区的冠军徽章不算数。

面板位置：「活动」页签 → 今日清单卡片下面新增一张「每周玩法」卡，
容器 `#pca-weekly`，跟着 `renderStatus` 那条路重画（解锁状态会变）。

## 261209.3 — 2026-12-09

真机 20:13 截图：地下通道停在「晶洞」页，页签徽章写着 **1**，助手一整天没去打开过它。

### 版本核对（先做的）

线上 `boot.js` 仍然是 `app.04653a29e3` + `lang-zh-Hans.8b3062d6c4`，与项目基线**同一个包**：
把线上 `app.04653a29e3.js` 下载下来算 sha256，和本地 `.cache` 里那份**逐字节一致**
（`04653a29e3…544d7b89`），所以这次的锅不在换包。

### 三个原因

| # | 位置 | 之前 | 现在 |
|---|---|---|---|
| ① | `ugWatchDecision` 的触发条件 | 只有「有趟跑完 / 还有次数有空槽 / 全在跑且一小时没动静」才去看。当天 **今日剩余 0/8、槽位 0/1** → 判定 `wait` → **一整天一次都不打开地下通道** | 晶洞单独一条触发线 `ugGeodeWatch`：存档里还有待开晶洞就去看 |
| ② | 敲晶洞只认「全部打开」 | `querySelector("[data-ug-all]")`。游戏包里的条件是 `${it>1 ? 按钮 : ""}` —— **只剩 1 颗时这颗按钮根本不存在**，于是一颗都敲不了 | 有按钮就点它；没有了就按 `[data-ug-geode="tier"]` 逐颗点（数量 0 的档位本身 disabled） |
| ③ | 面板「晶洞存量」 | `under.geodes[tier] + under.opened[tier]` —— 把**今日已敲**加进了「待开」，显示「普通2｜少见3｜稀有3｜传说1」＝9 颗 | 待开只读 `under.geodes`，另起一行「今日已敲」读 `under.opened`。徽章那个 1 才是真数 |

### 顺带

* 敲之前先确认在晶洞页签（游戏把上次看的页签存在 localStorage `pc-ug-tab`，`data-ug-tab="geo"` 且带 `.on` 才算选中）—— 否则可能点在一张 `display:none` 的页面上，点了也不报错，看起来就是「没打开」。
* 敲开的动画 `.gd-fx` 画在 canvas 上、靠 `pointerdown` 前进，「跳过」要等第一下敲完才显形 —— 直接复用 `tapThroughFx({ force: true })` 收尾，收完再 `dismissGameModal()`。
* 同一批晶洞**十分钟内只试一次**（`runtime.ugGeodeTried` 记签名）：签名不变说明没敲动（服务器没回 / 界面改了），别每 tick 切页面。
* 第 5 档「至尊晶洞」（Mega）以前在面板上根本不存在，现在有存货时会显示。
* 日志多一句 `地下通道：敲开 N 颗晶洞`，面板「上一轮」也会带上。

### 验证

`tests/ug-geode.test.mjs` 新增 12 条：待开只读 `geodes`（1 而非 9）、面板拆两行、单颗时走逐颗路径、多颗时用「全部打开」、空档位跳过、先切页签、页签已选中不重复点、没货时一点不动、0/8 次也因晶洞去看一眼、关掉开关不去、同签名十分钟退避、tick 里晶洞判断排在 `ugWatchDecision` 之前且 tick 内不再只认 `[data-ug-all]`。
`npm test` 323/323、`npm run check` 通过。

## 261209.2 — 2026-12-09

真机 19:50:22：`全屏结算点了 12 次还停在同一格（在洞窟深处，一位科学家为你复活了一块化石：选一个吧！）`。

### 为什么点 12 次不动

两个原因叠在一起：

| # | 位置 | 之前 | 现在 |
|---|---|---|---|
| ① | `tapThroughFx` 的礼物豁免 | 要求层里**已经有** `.gift-ball` 才算礼物 | 认 `.hatch-fx.gift` 本身或 `.gift-balls` 容器 —— 球是**先建容器、再逐个渲染**的，中间那一帧一个球都没有，旧判据就会去点那颗还隐着的「点击继续」 |
| ② | `giftChoiceTick` 的 busy 判定 | `if (runtime.busy) return false` | 新增 `{force}`：busy 分支里直接动手，不抢锁、不等 60 秒（那一屏压住时，正在跑的那一步只会等到超时） |

`acceptGameUpdate → giftChoiceTick(force) → tapThroughFx(force)` 是 busy 分支里的顺序。

### 「选一个」到底有没有最优解

有，但得看数据。判据按顺序取，**真打平就返回 `null`**，退回原来「等你 60 秒、不选我替你选第一个」那条路 —— 没有依据时不替人拍板：

| 顺序 | 判据 | 依据 |
|---|---|---|
| ① | 图鉴里还没有的那一家 | 全数据里 `gift:` 节点**只出现一次**，选一只等于放弃另一只 |
| ② | 最终形态种族值更高的 | 进化线取 BST 最高的那只（化石是一段 362 → 二段 521，比的必须是 521） |
| ③ | 双防（`s[2]+s[4]`）更厚的 | 同 BST 时，耐久更难被推图翻车 |
| ④ | 游戏给的顺序 | 前三条全平才轮到它，也就是「随便」 |

卡洛斯 · 岩壁徽章第 5 步 `Grotte Étincelante` 的 `gift:{key:"fossil-kalos", choices:[696,698]}`：

```
696 宝宝暴龙 [rock,dragon] 362 → 697 怪颚龙   521 · 双防 119+59 = 178
698 冰雪龙   [rock,ice]    362 → 699 冰雪巨龙 521 · 双防  72+92 = 164
```

②打平、③见分晓 → **选 696 宝宝暴龙**（怪颚龙耐久高 14；属性上岩石+龙只怕格斗/地面/钢/冰/龙/妖精，
而岩石+冰的冰雪巨龙吃**四倍**格斗和钢）。日志会写成
`游戏让你选：宝宝暴龙 / 冰雪龙。替你选「宝宝暴龙」—— 最终形态都是 521 种族值，怪颚龙双防 178 比冰雪巨龙的 164 厚`。

图鉴里已经有怪颚龙一家时，结论自动翻到 698。同一屏只记一条日志（`runtime.giftAdvice` 按 id 串去重）。

### 验证

`tests/gift-choice.test.mjs` 重写为 20 条：真打平只提示不点、60 秒后拿第一个、手动选过就直接确认、单选项不打扰、读不到存档只比数值、
化石 696 具体结论与日志原文、图鉴已有则翻到 698、BST 压过双防、进化线三段能双向找全、未知 id 不给结论、
busy 下不 force 不动手、busy + force 自救、force 遇打平也不等 60 秒、暂停时 force 也不动、
以及 `tapThroughFx` 新判据 + busy 分支顺序（更新窗口 > 礼物 > 过场）。

## 261209.1 — 2026-12-09

跟到游戏新包 `04653a29e3`（19:30 弹「有新版本」那次换的）。逐字段对比 `d013573e60 → 04653a29e3`：

```
变了: appBuild  d013573e60 → 04653a29e3
变了: langBuild 2051fa74c5 → 8b3062d6c4
（chapters / battle / species / habitats 0 处变化）
```

也就是说这是一次纯重编译的包，数据我们这边完全不用改 —— 只是哈希换了、旧包会被判成「未验证」。
所以顺手把 `d013573e60` 留在 `COMPATIBLE_APP_BUILDS` 里（它和新包数据一致，玩家 CDN 没刷过来也不至于报红字）。

## 261208.12 — 2026-12-09

真机截图：游戏自己弹了个「有新版本！」窗口，铺满屏幕、只有一个「重新加载」。助手面板停在 `进度 0 · 目标 —`，一动不动。

### 这个窗口是什么

游戏包里的 `V()`（app d013573e60）：

```js
a.UI.modal({
  className: "dexcard-modal up-modal",
  dismissable: false,
  body: '<div class="dc-head"><h2>有新版本！</h2></div><div class="sup-banner"></div>' +
        '<p class="cl-note">重新加载游戏即可玩到新版本。你的进度已保存。</p>',
  actions: [{ label: "重新加载", cls: "primary", value: true }],
}).then(() => { onDone(); te(); });      // te() = 存档 + location.reload()
```

游戏每 5 秒检查一次版本，冷却到点就弹；而且**故意允许在团体战 / 神兽区 / 战斗塔里弹**（v0.3.12 的更新日志写明「entre deux essais」）。它 `dismissable: false`，没有关闭按钮。

### 为什么助手不会自己好

助手只会「换包后刷新」：`buildChanged()` 比较的是**当前已加载包的 hash**，而页面没刷新就一直是旧 hash —— 永远看不出有新版。于是 `gameOverlayOpen()` 恒真（`#modal-root.open`），每一步都在等一个不会出现的界面。

### 改了什么

| 项 | 之前 | 现在 |
|---|---|---|
| 认窗口 | 不认识 | `#modal-root.open .modal.up-modal` + `.modal-actions` 里那颗按钮 |
| 动作 | 干等 | 点「重新加载」—— 游戏自己先 `save()` 再 `location.reload()` |
| 位置 | — | tick 最前面（连着 `runtime.busy` 分支也处理），比过场层还优先 |
| 防连点 | — | 点过 20 秒内不再点（遮罩动画没走完时点不掉） |
| 文案 | — | 认不出译文就退回到「这个窗口唯一那颗按钮」 |
| 设置 | — | 跟着 `autoReloadUpdate` 走；关着就只喊一次、不替你点 |
| 刷新后 | 一会儿又刷一遍（60 秒阈值把它判成「刚刷过」并记 error） | 记住这次是自己点的（`pca.gameReloadAt`），换包那条路直接认账记 `已换到游戏新版本` |

### 验证

`tests/game-update.test.mjs`，8 条：点、记标记、off 时不点只喊一次、20 秒防连点、无窗口不动、译文改了仍能认（`Reload`）、认不出标签时退回唯一按钮、以及 tick 内顺序（更新窗口 > 过场 > 标题页）。

原有 `evolve-stuck` 的「busy 时先清过场」改为允许更新窗口排在最前面，其余不变。

## 261208.11 — 2026-12-08

真机截图：助手跑完团体战，左侧「活动」分组一直敞着 —— 培育屋 / 游戏城 / 活动 / 地下通道 四个子条目顶在侧栏上，收起不回去。

### 原因

`expandNavGroup()` 只会「点开」，没有对应的收：

```js
if (!navGroupCollapsed(nav)) return true;
await pacedClick(head, "展开侧栏分组");   // ← 只开不收
```

游戏把分组的开合状态存进 localStorage `pc-nav-open`，所以这一开是**跨刷新永久有效**的 —— 助手为了点一次入口，把玩家的侧栏改成常开。

### 改了什么

| 项 | 之前 | 现在 |
|---|---|---|
| 点入口 | 展开 → 点 → 完事（分组留着） | 展开 → 点 → **等落地 → 收起** |
| 落地时机 | — | 目标页面 `active` / `gameScreenActive` 确认后才收，免得收早了把没派发的点击吃掉 |
| 本来就开着 | — | 照样收（只收我们点过的这一次；不收的话 `pc-nav-open` 会一直是开） |
| 游戏自己收了 | 可能再点开 | 收之前先看 `inert`，已经收了就不动 |
| 三个入口 | 各自实现 | 统一走 `clickNavEntry()`：`openScreen` / `openGameScreen` / `gotoRaidPage` |

### 验证

`tests/nav-collapse.test.mjs` 用假 DOM 跑真函数，覆盖 5 条：

```
ok 展开→点→收起 顺序 = ["展开侧栏分组", "活动页面按钮", "收起侧栏分组"]
ok 本来就开着 → 只补一次「收起」
ok 游戏自己收了 → 不再点（不然又给点开）
ok 展开不了 → 返回 false，不点 inert 里的条目
ok 不在分组里的入口 → 原样点击，不碰侧栏
```

再加一条静态检查：三个入口都必须出现 `clickNavEntry(`，且不许自己 `pacedClick` 侧栏条目；全文件 `.click()` 仍然只有 1 处。

## 261208.10 — 2026-12-08

两件事：跟到游戏的新包 `d013573e60`，以及诊断里那条 `name: "NaN"`。

### 跟包 `bd2af65dff → d013573e60`

23:01 游戏自己换了包（助手日志那行 `游戏版本 d013573e60 尚未验证` 就是这个）。逐字段对比新旧 DATA：

| 项 | 变化 |
|---|---|
| `chapters` | **0 章有变化** —— 102 章、等级上限、`ace`、步骤全一致（所以 261208.9 的 everyCap 修正照旧成立，密阿雷市还是 22） |
| `battle` | 一条没变（`maxLevel` / `levelGap` / `gymDamage` / `gymTrainers` 全同） |
| `species` / `moves` / `specialZones` | 无变化（906 种） |
| `habitats` | **朋友狩猎区重排**：`Safari des Amis` 的 base 从 197 个物种缩到 94，权重也换了 |

`package.json` 的 build 命令指向新包，`COMPATIBLE_APP_BUILDS` 基线随之变成 `d013573e60`（旧的自动退化成「未验证但结构兼容」）。

### 诊断里的 `NaN`

```
"enemies": [ { "name": "小拉达", ... }, { "name": "NaN", ... } ]
```

`battleSnapshot` 里原来是：

```js
const id = Number(entry.id ?? entry.species ?? entry);
name: species(id)?.n || String(id)      // entry 没有 id → Number(undefined) → NaN → "NaN"
```

改成认不出就跳过、原文留底：

| 项 | 之前 | 现在 |
|---|---|---|
| 没有 id/species 的行 | `name: "NaN"` 混进列表 | 整条跳过 |
| 认不出的原文 | 丢了 | 进 `unparsed.enemies / unparsed.allies`（各留 4 条，160 字符） |
| 文本型条目（`"小拉达 Lv.21"`） | `NaN` | 原样当名字，`id: null` |
| 数字 id | `String(id)` 兜底 | 保留，另给 `id` 字段方便比对 |

下次再出现认不出的行，诊断里能直接看到游戏把结构换成了什么。

## 261208.9 — 2026-12-08

卡洛斯 · 第2章 密阿雷市（第17/26步）真机报的：

> 整章确定性模拟在 trainer 失败，完成 2/3（队里还有 6 只没到本地区上限 **Lv.32**）

游戏顶栏同一时刻写的是 `Lv.21–22`。**32 是错的，多算了 10 级。**

### 怎么读的（原实现）

`regionLevelCap()` 从 `adv.unlocked` 往后找**第一个带 `kind: "gym"` 步骤的章节**，取它的 `levelCap`：

```js
const nextGym = DATA.chapters.find((item) => (
  item.region === region
  && item.index >= unlocked
  && (item.steps || []).some((step) => step.kind === "gym")
  && !(item.steps || []).some((step) => step.kind === "champion" && badges.includes(step.badge))
));
return Math.min(maxLevel, Number(nextGym?.levelCap) || ...);
```

### 根因

游戏的 `STORY.nextGymOf(region, adv)` 有一层我们漏掉了：

```js
const everyCap = this.REGIONS.find((R) => R.key === region)?.everyCap;
return this.chaptersOf(region).find((idx) => idx >= unlocked
  && (everyCap || this.CHAPTERS[idx].steps.some((s) => s.kind === "gym")) && ...);
```

`REGIONS` 里**卡洛斯是 `everyCap: !0`** —— 每章都自带等级上限，普通剧情章也算数。

于是同一份存档（`adv.unlocked = 85`）两边选出不同的章：

| 立场 | 选中的章 | gym | 上限 |
|---|---|---|---|
| 脚本（只认 gym） | 87 岩壁徽章 | true | **32** |
| 游戏（everyCap） | 85 密阿雷市（进行中） | false | **22** |

中间还夹着 86 巴尔法姆香殿（27，`static` 步骤、没有馆），两个都被跳过。

### 危害

不只是面板数字难看：

* `teamBelowCap` 一直认为「还有人没顶帽子 → 接着撞也会练级」，于是打不过也不喊停、不报警；
* 等真到 22 级时游戏里已经是 0 经验，助手的红字判据（全员顶上限）却要等到 32 才触发 —— **卡死也不会通知**；
* `buddyLevelCap` 同一条判定，伙伴会挂在一只已经封顶的宝可梦身上不轮换。

### 改了什么

| 项 | 之前 | 现在 |
|---|---|---|
| build 产物 | 只有 `chapters[].levelCap` | 新增 `DATA.regionEveryCaps`（从 `REGIONS[].everyCap` 提，当前是 `["kalos"]`） |
| 章节选择 | `regionLevelCap` 内联、只认 gym | 抽成 `nextCapChapter(save, region)`：`(everyCap \|\| 有 gym 步骤)` |
| 伙伴上限 | link 模式自己再抄一遍 gym 筛选 | 同样走 `nextCapChapter` |

非 everyCap 地区（关都→合众）判定不变 —— 仍然等下一座道馆。

### 真机核对

面板（`卡洛斯 · 第2章 密阿雷市 · 第18步/26步 · Lv.21–22`）与助手导出存档实测：

```
chapter 85 unlocked 85 region kalos
脚本(只认 gym) : 32 ← 87 岩壁徽章 gym=true ace=32 cap=32
游戏(everyCap) : 22 ← 85 密阿雷市 gym=false ace=22 cap=22
```

修好后两处一致，都是 22。

## 261208.8 — 2026-12-08

真机（Edge · 账号 echo#2602 · 城都 · 尾立）复现的：

> 检查每日团体战: 等待第一个可用团体战盟友超时 · safeStopped

### 根因

`selectFirstDailyRaidAllies()` 每次都把**两个盟友槽无差点一遍**，不管里面是不是已经有人。

点开一个**已经有盟友**的槽位，游戏弹的是「更换」对话框，里面只列**没被另一个槽选走**的人（游戏自己的 `wt()` 过滤）。
名单短的时候（或者盟友数据还没从服务器拉下来）这个过滤结果是空的 —— 对话框照常打开，但**一个 `[data-pick]` 都没有**，我们只能干等到 5 秒超时。

超时抛出后，主循环把它记成「安全暂停」，整条推图 / 收集停在那儿等人手动点。这就是 `safeStopped: true` 的来历。

真机验证过同一动作：槽位是空的时候点开，对话框里有 6 位候选（星者无疆 / Build V / 嚼嚼者 / Morpheus / Yatoro IV / 不关张张的事），能正常选。所以问题不是选择器坏了，是「已经有人的槽位不该再点」。

### 改了什么

| 项 | 之前 | 现在 |
|---|---|---|
| 盟友槽 | 两个都点 | **已经有盟友的槽跳过**，只补缺的那个 |
| 空名单 | 立刻超时 | 关掉弹窗 → 等 1.2 秒 → 再点一次（数据可能还在路上），仍空才认输 |
| 认输之后 | 抛错 → 安全暂停 | `return false` → 外层 `deferDailyRaidCheck`（5 分钟后再试），**不牵连主线** |
| 弹窗 | 失败时留在屏幕上 | `closeAllyPicker()` 先关掉 —— 不关的话遮罩会吃掉后面所有点击 |
| 面板状态 | 失败后一直显示「进行中」 | 失败路径清掉 `dailyRaidActiveRegion`，不再假报进度 |

配队 / 选盟友 / 开打顺手挪进 `launchDailyRaid()`，`prioritizeDailyRaid` 外面套 `try/catch`：团体战是每天一次的软任务，任何一步没走通都只是「5 分钟后再试」。

### 真机跑通记录（20:00–20:06）

```
20:00:24 普通图鉴与神兽协同收集已启动
20:00:24 今天的每日任务先做完（每日团体战），跑完再接着协同收集
20:02:15 已优先开始每日团体战：城都        ← 配 2 只队伍、选 2 名盟友、开打，全程无报错
```

同时验证了 261208.7 的更新提示：刷新后 1.2 秒查到 `261208.8`，头部橙色 `↑ 261208.8`、顶部横幅、折叠栏标记三处都出现，点「更新」正常打开安装页。

`dist` 重建（1,328,881 B），测试 281 条全绿。

## 261208.7 — 2026-12-08

现象与需求：

- 日志已提示发现新版，但面板顶部没有更新入口
- 每次刷新页面都要检测更新：有新版就自动更新，或至少给出提示
- 不更新时旧版本照常可用

截图里日志已经写着「发现新版本 261208.6」，可面板顶部只有一个 GitHub 图标和 `v261208.5` —— **那个「↑ 261208.6」根本不存在**。

原因很具体：徽章只在 `renderPanel()` 砌 HTML 的那一刻取值，而版本号是二十秒后才异步拿到的；拿到之后没有任何代码去补 DOM，`renderStatus()` 又只扫 `[data-status]` 那几个节点。所以日志指的那个位置永远是空的。

顺带还发现更糟的一层：面板**默认是折叠的**（`collapsed: true`），折叠时弹窗整个 `display:none`，就算徽章渲染出来了也一样看不见。

### 改了什么

| 项 | 之前 | 现在 |
|---|---|---|
| 检查时机 | 启动后 20 秒、六小时节流 | **每次刷新进来 1.2 秒就查**，强制绕开节流 |
| 检测到新版 | 头部一个 11px 小标（永远不出现） | 头部徽章**事后补进 DOM** + 头部下方**通栏横幅** |
| 折叠状态 | 什么都看不到 | 窄条上挂 `↑ 261208.7` |
| 更新动作 | 只能手点那个不存在的标 | 横幅「更新」按钮 → 打开安装页；「以后再说」按版本号记住 |
| 自动更新 | 无 | 设置「发现新版本就自动打开安装页」（**默认关**，同一个版本只开一次） |
| 旧版本 | — | 明确保留：不装就继续用，横幅只是提示，不挡任何功能 |

`GM_openInTab` 加进 `@grant`（没有时退回 `window.open`）。安装页打开后由 Tampermonkey 决定装不装 —— 脚本没有权限静默替换自己，能做到的是把它送到你眼前。

「以后再说」记的是**版本号**：忽略 261208.7 不影响 261208.8 再提醒一次。

`dist` 重建（1,325,864 B），测试 281 条全绿（新增 1 条把「刷新即查 + 事后补 DOM + 可忽略」钉住）。

## 261208.6 — 2026-12-08

现象：

- 同时开启每日团体战与糖果工厂时，团体战未完成就切到了糖果工厂

糖果工厂、宝可方块、每日团体战用的是**同一块冒险屏**（都寄生在 `#screen-raid` 里）。原来的顺序是错的：

`manageDailyAuto()` 排在 tick 里那句「团体战进行中就早退」**前面**，而它只把 `adv.battle` / `adv.pending` 当真忙 —— 团体战是背景推进，`adv.battle` 一直是假，于是下一轮 tick 直接照着 idle 的顺序把糖果页打开了：点侧栏「活动」、点糖果卡片，团体战的战场当场被顶掉。

反向也一样：`prioritizeDailyRaid()` 排在「糖果挑战进行中就早退」前面，糖果还在跑的时候它会点开团体战页开始组队。

改成排队，两边各加一道闸：

| 位置 | 判据 | 行为 |
|---|---|---|
| `manageDailyAuto()` | `save.adv.event.raid` 有值 | 糖果 / 方块让开，面板写「等今天的团体战打完」 |
| `manageDailyAuto()` | 同上，但已持续 20 分钟 | 放行糖果 / 方块，记一条「团体战还没收尾」的错日志（别为一场卡死的团体战把今天全废掉） |
| `prioritizeDailyRaid()` | `save.candy.run` 或 `adv.tower.kind === "candy"` | 团体战让开，面板写「等糖果挑战跑完」；超过半小时记一条 |

两道闸**只认 `raid`，不认 `adv.event`**。早期用 `adv.event` 一刀切，结果任何还没收尾的事件都能把整天的自动化饿死，那个坑不再踩。

`dist` 重建（1,318,270 B），测试 280 条全绿。

## 仓库：CI 红灯修好 — 2026-12-08（脚本无改动）

疑问：CI 工作流失败是否影响使用。

**对使用者零影响。** Tampermonkey 的自动更新读的是 `main` 分支上的 `dist/pokecatch-assistant.user.js` 静态文件，跟 Actions 红绿无关；`dist` 是提交时一起入库的，就算 CI 全废，装脚本的人照常更新。红的只是「这道门从来没关过」，不是「产物有问题」。

但门一直红等于没有门，三个根因串在一起：

| # | 问题 | 后果 |
|---|---|---|
| 1 | `.gitignore` 把 `.cache/` 连同 `app.*.js` / `lang-*.js` 全排掉了 | CI 上根本没有构建输入 |
| 2 | 原 CI 只有 `npm test` + `npm run check`，**没有 `npm ci`、没有 `npm run build`** | 从没验证过「源码能构建出与入库 dist 一致的产物」 |
| 3 | `tests/level-progress.test.mjs` 写死 `.cache/app.6cf4932077.js` | 换包后本地测试自己也 ENOENT |

修了四处：

- 新增 `scripts/fetch-build.mjs`：从 `package.json` 的 `build` 命令解析出点名的包名，按需下载 `app` / `lang` / `boot` / `css`。`boot.js` 每次都重取（哈希会变，缓存里的旧 boot 会拼出已经不存在的 CSS 名），两个包命中缓存就跳过。
- `.github/workflows/ci.yml` 重写：`npm ci` → 抓包 → `npm run build` → **`git diff --exit-code -- dist/`**（构建产物必须与入库一致，这条才是真正的门）→ `npm test` → `npm run check` → `audit-compat`。外加 `.cache` 缓存与 `timeout-minutes: 15`。
- `tests/level-progress.test.mjs`：包路径改成从 `package.json` 现取；`kalos` 的经验倍率阈值按真实数据放宽到 1.5。
- `package.json` 的 `build` 命令指回 `.cache/` 基线。

本地把整条流水线跑了一遍，全部通过：

```
node scripts/fetch-build.mjs     → app 4,118,377 B / lang 414,463 B / css app.1ee61de78f
npm run build                     → built dist/pokecatch-assistant.user.js (1,315,012 bytes)
git diff --exit-code -- dist/     → 空（产物可复现）
npm test                          → # pass 279  # fail 0
npm run check                     → 通过
node scripts/audit-compat.mjs     → 全部命中，脚本与这份包对得上
```

`dist` 无改动，版号仍是 `261208.5`。

## 文档：超级进化石与宝石优先度 — 2026-12-08（脚本无改动）

输入：一份 `超级进化石获取一览(1).xlsx` 与一张「宝石优先度」自用截图；目标：产出最新攻略分析。

新增 [`docs/超级进化石与宝石优先度.md`](docs/超级进化石与宝石优先度.md)：

- 42 块超级进化石的完整获取方式（石头 / 宝可梦 / 图鉴编号 / 途径 / 地点条件 / 概率），按 8 类途径归纳。
- 玩家自用的宝石优先度表逐格转录（16 属性 × 稀有 / 少见 × 三档优先度）。
- **先分清两个概念**：表里 68 只推荐对象只有 16 只有超级形态，说明「宝石」不是超级进化石；写清楚以免照着买错。

数据互相核对（两份脚本已入库，可复现）：

```
node scripts/check-mega-data.mjs
  形态条目 48 条（未翻译成中文的 4 条：喷火龙 (Méga X/Y)、超梦 (Méga X/Y)）
  有超级形态的基础物种 46 只 · 语言包「XX进化石」41 种
  攻略表 42 块 / 41 只，图鉴编号不符 0 条
  有形态但没有进化石：超梦、拉帝亚斯、拉帝欧斯、烈空坐、蒂安希

node scripts/check-guide-names.mjs
  名字去重 69 个，图鉴里查不到 5 个 → 班吉拉斯→班基拉斯、铁鳌龙虾→铁螯龙虾、
  雪女妖→雪妖女、请假的/无印请假王→请假王
```

顺带记了两条游戏侧的小毛病：4 条超级形态没翻译（直接显示法文 `Méga X/Y`）；攻略表里「龙·少见」那行三只都不是龙系（原表抄串行，已原样保留并在文档里标注存疑）。

脚本产物无改动，`dist` 不重建，版号仍是 `261208.5`。

## 261208.5 — 2026-12-08

需求：

- `pokecatch-assistant-dist` 分发仓已无用，删除
- 游戏包文件备份进仓库，便于快照对比
- 抓一份新版本并核对脚本功能
- 去掉第二个 dist，核对 README 里过时的内容

### 一、旧分发仓：先桥接，再归档，没有直接删

`pokecatch-assistant-dist` 现在是死的，但**不能一刀删**：`261208.2` 及更早的安装，`@updateURL` 指的就是
那个仓里的 `pokecatch-assistant.user.js`。直接删 = 那些安装从此再也收不到更新（静默 404）。

做法：

1. 把 `261208.5` 推成那个仓里的「桥接版」—— 它自己的 `@updateURL` 已经指向主仓 `main/dist`；
   老安装只要查一次更新，就跳到主仓，从此跟着主仓走（Tampermonkey 会把整份元数据一起换掉）。
2. README 改成弃用说明，description 写清楚去向。
3. 仓库 **归档**（只读，不可再提交）。

实测桥接生效：那个仓的 raw 现在返回 `@version 261208.5`，`@updateURL` 是主仓地址。
确认没人在用旧版后要彻底删，随时可以。

### 二、游戏包快照进私有仓 `yu-echo/pokecatch-builds`

原始包不进主仓：`app.<hash>.js` 4.1 MB、`css` 800 KB，都是第三方的压缩产物，公开仓里成堆转发
既占体积也容易惹麻烦。改成**私有快照仓**：

```
builds/<appBuild>-<langBuild>/
  boot.js · app.<appBuild>.js · app.<cssBuild>.css · lang-zh-Hans.<langBuild>.js
  META.json       抓取时间 + 每个文件 bytes/sha256 + 关键计数
index.json        所有快照的索引
```

新增 `scripts/snapshot-build.mjs`：自己从 `boot.js` 解析当前四个哈希 → 下载 → 落 `.cache/live/` →
`--push` 时传进私仓（内容相同就跳过，不产生空提交），顺手更新 `index.json`。

`sanity`：`META.json` 的 `summary` 只数稳定标记（每只物种一条 `captureRate:`、每处 `region:"`、
`MOVES`/`HABITATS`/`EVOLUTIONS` 三张表是否存在）—— 包内是压缩后的 JS 字面量而不是 JSON，
按结构猜正则会天天空，按标记数才不会。

### 三、新增 `scripts/audit-compat.mjs`：换包后核对锚点

把模板里依赖的 id / `data-*` / 类名全抠出来，逐条到新包里找。写这个脚本踩了两个坑：

| 坑 | 后果 | 处理 |
| --- | --- | --- |
| 注释里提到的选择器也被抠出来 | `[data-season]`、`data-toast` 假缺失 | 抽取前先剥 `//` 与 `/* */` |
| 大量 id 根本不在 JS 里 | 第一版报 18 条假缺失 | 这个游戏的块结构大量动态生成，`#modal-root` `#arena` `#screen-adventure` 只在 **CSS** 的 `#xxx` 里 —— 必须把 `app.<hash>.js` 与 `app.<hash>.css` 拼起来找 |

现在对当前包 **全部命中**，结论一行：`全部命中，脚本与这份包对得上`。

另清掉一处真·死代码：`pensionHatchBlocked` 原来查 `.toast, #toast, [data-toast]`，
后两个在包里从来没有过，只删了这一个属性选择器（`.toast` 保留），并改掉对应断言。

### 四、抓包核对结果：线上没变

```
boot.js            …  app=bd2af65dff  lang=0087f1dd1b  css=1ee61de78f  window.BUILD=36a57471c9
app  sha256 bd2af65dff0cab0f…  4,118,377 B   ← 与本地基线逐字节相同
lang sha256 0087f1dd1b107fac…    414,463 B   ← 同上
```

用**刚从线上抓的**包重建，产物与已发布的 `261208.4` 逐字节一致（md5 `0bf2abc4…`）；
`node scripts/check-game-version.mjs` 输出 `PokeCatch 版本未变化：bd2af65dff:0087f1dd1b`。
即：当前基线准确，脚本不需要兼容性改动。

### 五、README 过时内容清理

| 原文 | 现状 | 改成 |
| --- | --- | --- |
| 反馈里挂 `Poke'Catch Discord` 邀请（中英各一处） | 与本项目无关，链接挂了也说不清 | 删掉，只留 issue |
| 攻略「只覆盖 Ch.0–82」 | `GUIDE_TEAMS` 实际到 **Ch.96**（含卡洛斯 84/87–92/96），97–101 没有 | 改成 Ch.0–96 并说明卡洛斯只有前段 |
| `npm run build` 指向 `/private/tmp/pokecatch-app.6cf4932077.js` | macOS 临时路径 + 早就不用的构建号，Windows 上直接跑不动 | 改成 `.cache/app.bd2af65dff.js .cache/lang-zh-Hans.0087f1dd1b.js` |
| 章节计数、标签页数量、私人仓措辞 | 已在前两版改过 | 复核一遍，无残留 |
| 安装/更新地址、版号 | 主仓 `main/dist` + `261208.5` | 同步 |

`check-game-version.mjs` 的哈希提取正则同时接受 `pokecatch-app.<hash>.js`（老路径）与 `app.<hash>.js`（现在），
否则改了构建命令这条监控就哑了。

测试 279 条全绿（改了 1 条 toast 断言）。

## 261208.4 — 2026-12-08（公开仓库）

需求：

- 仓库转为公开，更新源指向本仓
- 参照上游的公开方式，另加实用新功能

### 一、仓库转公开，更新源指向本仓 `main/dist`

`yu-echo/pokecatch-assistant` 已从私有改为 public。`@homepageURL`、`@updateURL`、`@downloadURL`、
`UPDATE_URL` 全部改指本仓 `main` 上的 `dist/pokecatch-assistant.user.js`：

```
https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js
```

公开前扫过一遍产物：`echo#数字`、邮箱、token、本地路径都没有；唯一的 `19925474099` 是
`9007199254740992` 的子串误报。源码和产物同仓公开，所以「别人能快捷访问」和「代码保密」
这个老矛盾自然消失了 —— 脚本装进浏览器，代码本来就是把全文给出去的。

### 二、发布链路合并：`git push` 就是发布

上一版拆成「私库写码 + 公开分发仓发版」，中间还有一层 gist 兜底，三条命令、两个仓库、两份产物。
仓库公开后这套全成了多余环节，删掉：

| 删掉 | 原因 |
| --- | --- |
| `scripts/make-public.mjs` | 剥注释只为「给别人装的干净版」，现在源码本来就在同一个公开仓里 |
| `scripts/publish.mjs` | 走 GitHub Contents API 推分发仓，等于把 `git push` 重写了一遍 |
| `yu-echo/pokecatch-assistant-dist` | 分发仓不再被指向，可弃用（或直接删除） |
| `.gitignore` 里的 `dist/public/` | 没有这个临时产物了 |

现在的发布流程三步：`build.mjs` → `node --test tests/*.test.mjs` → `git push`。
`dist` 是构建完直接入库的，跟模板逐字一致，所以 `git push` 完成推送即发布；
Raw 有几分钟 CDN 缓存，推完立刻拉可能还是旧的。

### 三、新功能：存档导出 + 存档体型体检

游戏存档只在 `localStorage["gachamon-save-v1"]` 里，回档或吞档就是全丢。诊断页工具条加了个
「存档」按钮，**只读**导出成 `pokecatch-save-<时间>.json`（含脚本版本、游戏构建号、数据包号），
助手从不写回游戏存档。同时诊断页那行灰字版本信息后面挂上存档体型：

```
无错误 · game 36a57471c9 · data bd2af65dff · 1280 KB
```

几 MB 的 JSON 每 900ms parse 一次会把面板拖死，所以 `saveFootprint()` 用
「原始串长度 + 尾部 64 字符」当指纹，没变就直接复用上次结果；`healthy` 判据是
`adv` / `mons` / `team` / `dex` 四个字段都在，结构异常就把 `· KB` 后面标「（结构异常）」。

导出走 `link.dispatchEvent(new MouseEvent("click"))` 而不是程序化点击 —— 全文件只留
`pacedClick` 里那一处点击，测试是逐个数出来的。

### 四、新功能：图鉴进度（按地区）

游戏数据里每只只标了属性，没标地区，只能倒推。四条线索按顺序叠：

| 线索 | 覆盖 |
| --- | --- |
| 章节步骤里的地区 → 那块 `area` → 该地 `DATA.encounters` 遭遇表 | 主力 |
| `DATA.habitats`（按天气分桶，键是「地点名\|area+area」）用 `area` 反查地区 | 补天气刷新 |
| `DATA.specialZones[].region` | 神兽/幻兽区 |
| 进化链继承（子代没地方就跟着亲代，最多四跳） | 只在进化形态出现的那些 |

906 只里 716 只能落地区，剩下 190 只是礼物、化石、活动赠送这类没有野外出处的，
显示成「其他来源」—— 与其硬猜，不如让那格说实话。

收集页顶部新增「图鉴进度」卡（真实存档实测）：

```
372 / 906 · 41%
关都      105 / 126   缺 21
城都       69 /  99   缺 30
丰缘       66 /  85   缺 19
神奥       58 /  86   缺 28
合众       33 / 171   缺 138
卡洛斯     27 / 149   缺 122
其他来源   14 / 190   缺 176
[复制缺失编号]
```

进度每 tick 都要重算，用「dex 条目数 / 已捕获数」当指纹挡住重复计算；地区推断只在第一次跑，
结果缓存在内存里。「复制缺失编号」把缺失的编号按 `#id,#id,…` 写进剪贴板，
可以直接粘到「手动优先编号」里。

### 五、README / 测试

- README：安装地址换成主仓 `main/dist`，jsDelivr 同步；「私库写码、公库发版」整节重写成
  「一个仓库，源码和产物同仓」；`私人构建` / `issue 只有本人可见` / `八个标签页`（实为九个）
  这些过期表述全部清掉，中英两节同步。
- 新增 `tests/dex-progress.test.mjs` 5 条：四条线索倒推地区（含对象形式与 area 反查）、进化链继承、
  按地区分桶与缺失编号升序（推不出地区必须落 other）、指纹缓存随捕获变化重算、卡片与复制按钮接线
  （并盯住不许出现程序化点击）。
- 测试总数 274 → **279**，全绿。

> 版号说明：这一轮的改动先用 `261208.3` 推了两次 —— 第二次把图鉴地区推断从「章节点名的物种」换成
> 四条线索（原来 906 只里 818 只会落到「其他」）。同一个版号两份内容，Tampermonkey 按版号判「无更新」，
> 早期装上的人就拿不到修正了，所以统一升到 **261208.4**。

## 261208.2 — 2026-12-08（私人构建）

需求：

- Tampermonkey 列表里的「主页」一列要显示主页地址
- 每次运行前检查新版本并自动更新
- 调研同类开源项目作对照

### 一、面板头部加主页图标 + 启动自检远端版本

头部版本号右边挂一个仓库图标，点一下进 `yu-echo/pokecatch-assistant`。
每次启动 20 秒后自己比对一次远端版本：`GM_xmlhttpRequest` + `Range: bytes=0-1024` 只取远端
头部 1KB，正则 `^\/\/ @version\s+(\S+)\s*$` 解析，六小时最多查一次（`UPDATE_GAP`）。
查到比本地新就在头部挂橙色 `↑ 261208.3`（点进安装页）；查不到就静默 —— 版本查不到不是故障，
不触发 `diagnostic` 的安全暂停。诊断页工具条另给一个「查更新」按钮，点了强制查一次并报「已是最新」。

版本比较按数字分段，不按字符串：`261208.10 > 261208.9`，测试钉死这条 —— Tampermonkey 也是这个规则，
所以版本号只能是 `YYMMDD.N`，`261208v1` 那种写法会被判成降级不更新。

### 二、同类开源项目盘点落盘

GitHub 搜 `pokecatch` 192 个仓库 → 去重 42 → 相关 6 个，README（含中文版）落到
`桌面\WorkBuddy\pokecatch-refs\` 并带 `INDEX.md`。重叠最多的是 `LiuHawke/PokecatchAutofarm`
（★12，Chrome MV3）：沙盒重放配队、主线推进、喂糖不溢出、培育屋托管、存档备份、禁招提示、分段伤害统计。
我们没有而它有的：禁招提示 · 喂糖不溢出 · 存档备份 · 每场胜率评分 · 野生闪光预测 ——
存档备份这一条就是上一节「存档导出」的来由；其余几条要么我们已经用别的方式做了
（配队按 `deterministicDamage` 算最优招，等价于自动避禁招；培育屋有闪光预测表），
要么得先确认游戏侧的规则，没有一次全塞进来。

## 261208.1 — 2026-12-08（私人构建）


现象与需求：

- 新版本每日活动界面改版，糖果工厂与地下通道卡住
- 需监控浏览器定位并优化
- 新版本新增地区，游戏数据包同步更新
- `111.txt` 是新地区攻略，需核对正确性

需求：

- 脚本页面精简，版本号跟随游戏大版本
- 诊断页收缩后的面板几乎没人用，去掉
- GitHub 入口指向本仓，并清理上游已失效的内容
- 版本号改用「日期 + 当日序号」（如 `261208.1`），替代过长的小数点版本
- 攻略整理进仓库 `docs/`，便于后续更新与核对脚本内容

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

### 五、卡洛斯攻略入 `GUIDE_TEAMS`（来源：`111.txt`）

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

### 七、诊断页瘦身：折叠区四张卡全拆了

原来诊断页底下挂着一个 `<details>`，里面塞通知 / 调试模式 / 诊断 / 自检 / 项目链接五张卡。问题是这层折叠**一年开不了两次**，真正的日志反而被压在下面。

改完只剩三样：

| 位置 | 内容 |
| --- | --- |
| 日志卡标题行 | `复制诊断` `自检` `复制结果` 三个小按钮挤在右侧 |
| 标题行下面 | 一行灰字：`无异常 · 游戏 bd2af65dff · 数据 bd2af65dff`，出错才转红 |
| 日志卡下面 | `自检结果` 折叠块，点「自检」自动展开（不然点了像没反应） |

删掉的东西：

- **战斗调试模式整套**（`DEBUG_DB_NAME` … `clearDebugRuns`，227 行 + 11 处调用点）。它把每场战斗的配队、节点、伤害写进 IndexedDB 再导出 JSON —— 这是上游作者调自己 bug 用的，私人使用里从没打开过，白占一块地方还多一个 observer 挂在 `#arena` 上。
- **项目与反馈卡**：头部本来就有 GitHub 图标，重复。
- **通知开关**：挪到「推图」页，跟自动重载放一起。

顺带清掉的死键：`diagnosticMore` / `projectLinks` / `githubProject` / `reportIssue` / `issueNote`，中英文各一份。

### 八、版本号改成 `261208.1`（日期 + 当日序号）

小数点的 `0.22.41` 有两个毛病：看不出是哪天，且每次升级要手工改六个文件。

新格式 `261208.1` = 2026-12-08 当天第 1 版。**`v` 换成了点**，不是 `261208v1` —— Tampermonkey 按 `.` 分段比较版本号，同段带字母的 `v10` 和 `v9` 会按字符串比，`v10 < v9` 会被判成降级、不更新。纯数字分段就没有这个坑，还少一个字符。

顺手收成单点：

| 位置 | 以前 | 现在 |
| --- | --- | --- |
| `package.json` | `version: "0.22.41"` | 唯一真相 |
| `@version` | 手抄 | 必须等于它，否则构建报错 |
| `const VERSION` | 手抄 | 同上 |
| `vite.config.mjs` | 手抄 | 运行时从 package.json 读 |

`scripts/build.mjs` 里加了三方校验，还会检查格式是不是 `^\d{6}\.\d+$` —— 带着两个版本号发出去这种事不会再发生。

### 九、链接换私库，清掉上游的失效内容

`stdAri/pokecatch-assistant` 停在 **v0.17.4**（2026-11-21 之后没有提交），它那个数据基线早就对不上线上游戏 —— **装上游版是跑不动的**。所以：

- `PROJECT_URL` / `ISSUES_URL` → `yu-echo/pokecatch-assistant`；头部图标 title 从「作者: stdAri · GitHub」改成仓库路径。
- README 删掉整节「安装（上游公开版）」，那里面两条 raw 链接会把人直接带进坑；英文安装节同步改写。
- README 去掉上游 CI 徽章（别人的仓库，早就红了）、过期的 `app.6cf4932077` / `41c9f7ee07` 构建号示例（改成 `<构建号>` 占位）。
- 「相对上游的差异只有四条」那段重写 —— 现在早就不止四条了。
- 反馈链接全部指向私库 issues（只有本人可见），保留 Discord。

### 十、攻略进 `docs/攻略阵容.md`，和脚本双向绑定

六个地区 16 条路线 123 行阵容，从 `GUIDE_TEAMS` 生成成一张人可读的表（按脚本生成，不手抄，避免第一天就漂）。

关键是**不是把文档当摆设**：`tests/guides-doc.test.mjs` 三条会逐行比对文档与代码，另外两条顺手核：

1. 逐行一致 —— 章节区间、参考等级、六只阵容，对不上直接指出「哪个地区哪条路线的第几行」。
2. 名字必须能在图鉴里查到 —— 写错一个字就等于那条阵容静默失效。
3. 章节归属 —— 不许把关都的章写进城都；每条路线必须从本地区第一章起步。
4. 同路线同章允许两套备选（合众第 76 章就是两套），但参考等级必须一致，抓「复制粘贴忘了改等级」。

所以以后改攻略的流程是：改 md → `npm test` 报错 → 照提示同步 `GUIDE_TEAMS` → 全绿。

### 十一、发布链路：私库写码，公库发版（别人也能一键装）

要「别人能快捷访问」又「私库保持私有」，唯一可行的拆法是**把源码和产物分开**：

```
yu-echo/pokecatch-assistant       私有：源码 + 注释 + 测试 + 攻略 + 变更记录
        ↓ build → make-public（剥注释）→ publish
yu-echo/pokecatch-assistant-dist  公开：只放一个 .user.js + 说明
        ↓
raw.githubusercontent.com / cdn.jsdelivr.net  → 别人一键装 & 自动更新
```

- `scripts/make-public.mjs`：自己写的词法剥离器（跳过字符串 / 模板字符串 / 正则），只删注释、**换行全保留**。1,298,992 → 1,229,160 B，省 69,832 B。
- 验证方式不是「看着对」：把公开版临时替换成 `dist` 跑了一遍全量测试，**271 条通过**，唯一失败的是「dist 必须与模板逐字一致」那条 —— 它本来就在比对文本。
- `scripts/publish.mjs`：推到公开仓（Contents API），发布前会检查公开版里有没有残留内部注释。
- 脚本头补回 `@updateURL` / `@downloadURL`，指向公开仓的 raw（不带 commit sha，否则永远拉同一版）。
- 先试过 secret gist：能拉，但 CDN 缓存要等、大文件支持一般，弃用并删掉。

**必须说清的一点**：脚本要装进别人浏览器，代码就是全给的 —— 打开 Tampermonkey 就能看全文。这个架构保住的是**私库**（源码、测试、攻略、这些变更记录），不是代码本身。

### 十二、诊断里补一份战场快照

战斗调试那 227 行删掉之后，有个真空白：出问题时看不到「这一仗怎么崩的」。

补一个 30 行的 `battleSnapshot(save)`，只在 `diagnostic()` 触发时抓**一次**：章节 / 节点 / 战败次数 / 敌方阵容（名字、等级、血量、异常状态）/ 我方阵容 / 战斗日志最后 12 行，塞进 `runtime.error.battle`，跟着「复制诊断」走。

区别在按需：不写 IndexedDB、不挂常驻 observer、不留历史。

### 十三、主页图标 + 每次启动自检版本

现象：Tampermonkey 列表里「主页」一列为空：

- 补 `@homepageURL` 指向公开分发仓，列表里就出现那个房子图标。
- 补 `GM_xmlhttpRequest` 权限，脚本启动 20 秒后自己去比对一次远端 `@version`：
  用 `Range: bytes=0-1024` 只取头部（不是把 1.2MB 整个拉下来），解析出版本号，
  **比当前新**就在面板头部挂一个橙色 `↑ 261208.3`，点一下直接进 Tampermonkey 安装页。
- 六小时内只查一次（`UPDATE_GAP`），别每开一页就发请求；网络失败静默吞掉，不会触发安全暂停。
- 诊断页工具条加了个「查更新」，想立刻查就点它。

版本比对是**按数字分段**的（`versionNewer`），测试专门锁了 `261208.10 > 261208.9` —— 字符串比较会在这里翻车，跟当初不肯用 `261208v1` 是同一个坑。

Tampermonkey 本身的检查周期是 24 小时、时间点不由我们定，所以「每次运行前检查」这件事只能脚本自己干；装了这版之后两层都有。

### 十四、同类开源项目盘点（落盘在 `桌面\WorkBuddy\pokecatch-refs\`）

GitHub 上 `pokecatch` 关键词下 192 个仓库，去重 42 个，真正相关的六个：

| 项目 | ★ | 形态 | 值得看的地方 |
| --- | --- | --- | --- |
| Krasimir146/pokecatch-auto-catcher | 163 | PowerShell + Python | 走 Discord/Telegram 社区路线，不是页游脚本 |
| SeaL773/pokecatch-tools | 15 | Userscript | 每场战斗胜率、下一只野生闪光预测、游戏城结果 |
| LiuHawke/PokecatchAutofarm | 12 | Chrome 扩展 MV3 | **功能和我们重叠最多**：沙盒重放配队、主线推进、喂糖不溢出、培育屋托管、存档备份、禁招提示、按章节分段伤害统计 |
| SeaL773/pokecatch-egg-stargazing | 1 | Userscript | 蛋闪预测（已并入 tools），我们有同类功能 |
| Bobastic/PokeCatchScorer | 1 | Python 静态站 | 0–200 分评分体系，神兽/地下/塔/联盟分榜 |
| EEEEEEEEdison/pokecatch-online-guide | 1 | 文档站 | 实测攻略 |

我们没有、但它们有的：**禁招提示**、**经验糖不溢出**、**存档备份**、**每场胜率评分**、**野生闪光预测**。

### 十五、测试

- 266 → **272 条全绿**（新增 `tests/kalos.test.mjs` 三条 + `tests/guides-doc.test.mjs` 三条）。
- 随新数据更新 8 处旧断言：图鉴 906、栖息地表 265、`bd2af65dff` 基线、`prison-bottle`、
  产蛋 803（906 − 103）、罗托姆只许走静态事件（442/610/636 在 Safari des Amis 是真野生）、
  索罗亚白天权重 0、`pt` 攻略表 123 行 / 16 条路线。
- 随这次改版改写 6 条：版本号断言改成「格式 + 三方一致」、战斗调试改成「必须删干净」、
  项目链接改私库、诊断页结构重写、两处引用已删函数的文本顺序断言。
- `.cache` 里那批探针脚本（dbg-*.mjs）是逐个字段核对留下的，不进仓库。

## 0.22.40 — 2026-12-07（私人构建）

需求：

- 每日糖果工厂 / 团体战 / 宝可方块都要优先跑
- 脚本启动后先完成每日任务，再执行推图、收集等目标
- 宝可方块已解锁，需监控模拟验证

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
每日优先一上线糖果会常态在跑，这条不拦住，表现为「糖果跑着跑着变成今天跳过」。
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

现象 16:29 / 16:31：

- 另一个游戏页已关闭、本页重新接管后问题依旧
- 需监控定位
- 第二个页面究竟是什么

决策：

- 不做第二个脚本的节流功能
- 确认实际只开一个标签页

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

现象 14:33 / 14:36：

- 另一个游戏页已关闭、本页重新接管；另一个游戏页仍在跑同一份存档
- 实际只开了一个网页，原因待查
- 章节不再推进是否与通关状态有关
- 只需打未解锁的目标

### 一、多页互斥在自我打架：让路的那页还在写心跳

`tabGuard()` 每 tick 无条件标记心跳。让路页也照写，于是把自己的 id 盖在持页的记录上：

| 轮次 | 心跳里是谁 | 结果 |
| --- | --- | --- |
| A 让路并写 `id=a` | a | B 读到的是自己的旧记录 → 判「对方不在了」→ 接管 |
| B 接管并写 `id=b` | b | A 又读到 b → 再让路，并再写一次 a |

两边每 6~10 秒来回刷一次 —— 正是日志里 14:29:58 / 14:30:08 / 14:32:09 / 14:32:15 的节奏。
只开一个网页这一点也就说得通了：第二份是**同一页里的第二个实例**（Tampermonkey 的副本 + 注入的那份）。

改法：让路期间**只读不写**，只有持页续心跳；持页真关了，心跳 9 秒过期，让路页自然接管。
新增用例「让路页不能和持页乒乓」：连跑 8 轮，心跳必须是对方的 id，且「本页自动让路」只喊一次、「重新接管」一次都不许出现。

### 二、本地区通关后自动收工回空闲，并把「为什么停」写清楚

`pushTick` 在「最后章 + 徽章到手」时 `stopMode()` —— 行为保持这样（2026-12-07 决策：
「过关后自动关闭推关功能，进入空闲就行」，**不**自动转收集）。

改的只是措辞：以前这条路也写「推图已停止（点了「停止」）」，看着像有人偷偷按了按钮。
现在 `stopMode(reason)` 收一个原因，自动收工写「推图已停止（本地区已通关）」，
留空才是人点的「停止」。

测试 **247 条全绿**（新增 2 条：让路不能乒乓、过关收工写明原因）。

## 0.22.37 — 2026-12-06（私人构建）

现象 14:48：

- 早期日志显示此前一直按攻略阵容配队
- 每十分钟停止一次，且并非手动触发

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

现象 22:5x：

- 图鉴收集在目标未出现的时间段仍在持续捕捉
- 糖果工厂未运行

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

现象 13:5x：

- 配队无法识别，需排查
- 服务器只有离线模式，孵蛋一直卡住
- 目标不存在，需按攻略打该目标

### 一、配队识别不了：养熟的那只已经是进化型

ch68 火主那行要的是 `地幔岩 / 酷豹 / 铁骨土人 / 哈约克 / 咕咕鸽 / 炒炒猪`，
当前队伍是 `庞岩怪 / 酷豹 / 修建老匠 / 长毛狗 / 高傲雉鸡 / 炎武王` —— **全是攻略那只的进化型**。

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
「蛋到点要孵」是必然要发生的事，却要先在一个叫「培育屋自动」的开关上打勾 —— 没人是这么理解的。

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

截图里那张卡是 `世界首领阿尔宙斯 Lv.100`，存档 `adv.zone = {id:493, foe:493, level:100, back:68}`。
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

当时上阵的六只是 `暴鲤龙 93 / 罗丝雷朵 136 / 烈咬陆鲨 141 / 象牙猪 118 / 自爆磁怪 106 / 烈焰猴 228`，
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

现象 11:29：

- 页面加载脚本后没有出现助手面板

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

现象 11:08：

- 页面上疑似有两份脚本同时运行，怀疑旧实例未关闭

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

需求 10:50：

- 攻略阵容要列出全部成员，便于核对是否算错
- 缺角色时检测是否存在可进化或初始形态的同族个体，并在阵容里一并显示

### 之前的问题：面板只报「缺谁」，看不到整行

`guideSummary` 只在缺人时输出一句「缺 君主蛇(497)」，**其余五只根本不显示** ——
这样没法核对攻略表，也没法判断缺的那只是不是「手里有小的、练练就有」。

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
  免得队里多了只小怪被误认为算错
- `applyGuideTeam` 在上阵后把替补串追加到 `teamStatus`（放在 `applyRecommendedTeam` 之后，
  否则会被它那句「已应用：…」覆盖掉）

### 测试

- `tests/guide-standin.test.mjs`（新增 9 条）：整行齐全 / 有前置就顶上 /
  两段链取最终门槛 36 而非 17 / 前置已超门槛仍算替补 / 一样都没有才算缺 /
  面板六只全列并标「（缺）」「（替补 … 练到 Lv.37 进化）」/ 地区上限练不到要写明 /
  替补阵容允许上阵 / 计划里写明替补原因
- 全量 226 条全绿；`.cache/mutate-0232.mjs` 3/3 捕获（改门槛、关掉替补、丢条目各一枪）

## 0.22.31 — 2026-12-05（私人构建）

需求 09:50：

- 验证攻略阵容里缺的那几只是否还能收集
- 其中一只靠化石羽毛复活，路径不明
- 需查攻略或游戏包确认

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

存档里 `items["plume-fossil"] = 1`、`adv.gifts["fossil-unova"] = true`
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

输入：`pokecatch攻略.pdf`，需求两条：

- 增加「内置攻略阵容」选项：开启后点「重新生成阵容」按攻略自动上阵，缺谁就标出谁
- 推图卡关、模拟失败后自动切到攻略阵容模式；攻略成员不齐就降级到图鉴收集模式

### 这份攻略是什么

机器生成的：C++ 战斗模拟器跑完整章节点，逐章给出「不换人也能零死亡打通」的六人阵容。
基准写得很干净 —— `shiny=false / rank=0 / taste=null`、不吃增益树果、等级不超过本章 `levelCap`，
主线零传说、零游戏城兑换、遵守地区隔离。终局约 Lv.94–98 微压级通关联盟。

局限也明确：**只给六个人名，不给招式/树果/道具**；数据基于 `v0.5.18 / adf601dce2`
（当前是 `79501d32e8`）；只覆盖 Ch.0–82，番外与精英联盟不在内。所以它是「阵容表」，
不是「操作手册」—— 正好对上「自动帮我上阵」这个需求。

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

09:00 看图发现：地图详情里明明有「重玩本章」/「重新开始」，助手却每次都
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
所以目标章还没打到（在前方）时按钮确实不存在 —— 这就是「有的地图没有」的来源。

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

真机 08:43 现象：「培育屋、地下依旧卡着」—— 两个开关都开着、2 颗蛋已到点、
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
那时候是手动在玩，抢屏幕才是打扰。

### 顺手把面板说清楚

推图分支原来不写培育屋的提示，面板停在上一次的旧话，「在等倒计时」和「卡住」长得一模一样。
抽出 `notePensionWait()`，两条路径共用。

### 三种结局在日志里分开

08:48 疑问：「收集怎么自动变空闲了，是完成了还是有 bug」—— 因为「跑完了」和「被点了停止」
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
2. **先给提示**：`游戏让你选：A / B / C。60 秒内可以自己在游戏里点，不选就替你选「A」`（面板 + 通知）；
3. 60 秒内不点球，就替他选第一个（等球 `.ready` 再点，别抢在掉落动画里）；
4. 点球 → 等 `.gift-go` 可点 → 点确认 → 等 `.gift-tap` 淡入 → **派发 pointerdown** 收尾；
5. 只有一个选项的礼物不打扰人，直接拿；手动点过的（球上有 `.on`）不再问，直接确认。

### 验证

- 163 项测试全绿（新增 `tests/gift-choice.test.mjs` 8 条：假 DOM 复刻球/确认/pointerdown 三步）。
- 反向验证 7 条变异全抓到（礼物层仍按过场点、不发 pointerdown、不提示直接选、不等手动选择、单选项也打扰、面板没渲染也报错、树果不限频）。

## 0.22.16 — 2026-12-03（私人构建）

真机两条：**糖果工厂进不去**、**早就打完的推图还在喊"未结束"**。

### 一、「糖果工厂：等待糖果工厂页超时」——页面明明开着

游戏包里，团体战首页那几张大卡片只在 `We === "home"` 时渲染：

```js
We === "candy"
  ? (Ce.querySelector(":scope > #candy-root") || (Ce.innerHTML = '<div id="candy-root"></div>'), …)
  : Ce.innerHTML = …            // ← 进子页时首页卡片整块被换掉
```

也就是说：**已经停在糖果工厂页时，`[data-raid-page="candy"]` 那张卡片根本不存在**。而 `gotoRaidPage` 的老顺序是「先等卡片 → 再点」，于是必然空等 8 秒然后报超时 —— 截图里页面开得好好的，日志却说等不到（游戏会记住上次停在哪一页，手动点进去过也一样）。

改法：顺序反过来。

1. 先看目标子页容器（`#candy-root` / `#bloc-root`）在不在 —— 在就直接用，一次点击都不发；
2. 不在就先点 `[data-raid-page="home"]` 退回首页（卡片只长在首页上）；
3. 再等卡片、点卡片、等容器。

### 二、「检测到上次未结束的推图任务」—— 任务其实早跑完了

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

真机截图：糖果工厂停在**第 58 层**，按钮是「继续挑战」，队伍 6/6 还能打，助手在旁边**空闲** —— 页面就这么一直杵着。另外补上「多次认不出来就直接当日跳过」。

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
- 记账放在 `configurePreset` **之后**：锁队 / 手动接管的路径提前 return，那不算"这套能过"。
- 只在 `runtime.target.startsWith("push:")` 时启用，收集 / 神兽的配队不受影响。
- 真到了连账本那套也过不了的地步，日志会补一句「上次通过过的那套现在也过不了」，别让人以为助手又把队伍丢了。

### 二、地下通道别一直去看

需求：地下通道不要频繁查看，等远征结束后再去；只有超过一小时仍未结束才主动看一眼。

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

**方向纠正：上游优先。** 0.22.9 那套"打不过也自动派上场"是按推断加的，已否掉 —— 需要的是「模拟通过才换队，没模拟过自己去练级」。全部撤回，只保留一个明显的 bug 修复。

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
- 修复助手自动应用第五队后，因 `teamSets.list[4]` 延迟同步而把自己的换队误判为手动修改；第五队处于当前预设时改为读取即时的 `team` 状态。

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
- 移除本机与 OpenMausBot 的 PokeCatch 游戏版本检测任务及仓库内检测脚本，不再自动检查或唤醒兼容更新。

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

