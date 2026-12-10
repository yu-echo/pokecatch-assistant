<div align="center">

# 🎮 PokeCatch Assistant

**每天先打异色团体战，再自动推图、补全图鉴、追踪神兽并智能配队。**

面向 [Poke'Catch](https://pokecatch-online.netlify.app/) 的中英双语 Tampermonkey 助手

<p>
  <a href="CHANGELOG.md"><img alt="Version 261209.12" src="https://img.shields.io/badge/version-261209.12-blue"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-2ea44f"></a>
  <img alt="Tampermonkey userscript" src="https://img.shields.io/badge/Tampermonkey-userscript-00485b?logo=tampermonkey">
  <img alt="Simplified Chinese and English" src="https://img.shields.io/badge/UI-简体中文%20%7C%20English-7c3aed">
  <img alt="Beta" src="https://img.shields.io/badge/status-Beta-orange">
</p>

<p>
  <a href="#中文">中文</a> ·
  <a href="#english">English</a> ·
  <a href="#安装"><strong>🚀 安装</strong></a> ·
  <a href="docs/说明书.html"><strong>📖 使用说明书</strong></a> ·
  <a href="docs/攻略阵容.md"><strong>🗺️ 攻略阵容表</strong></a> ·
  <a href="CHANGELOG.md">📋 更新日志</a>
</p>

</div>

> [!WARNING]
> 当前为实验性 Beta。它是玩家制作的非官方工具，与 Poke'Catch 作者、Nintendo、Game Freak、Creatures 或 The Pokémon Company 无关。

> [!NOTE]
> **本仓库是 `stdAri/pokecatch-assistant` 的独立分支**，不是上游官方发布。上游停在 v0.17.4（2026-11-21 后无提交），
> 数据基线早就对不上线上游戏，**装上游版会直接跑不动**。
> 这里已经独立演进到 `261209.6`：跟到线上当前构建、支持卡洛斯地区、侧栏折叠入口修复、全屏礼物/化石自动选最优、地下晶洞自动敲开、章节进入重试与十分钟退避、缺人提示给出进化路径、手动操作时脚本让开过场、图鉴卡自动关掉、诊断页瘦身、存档导出与图鉴进度。
> 代码里没有任何保活/心跳/联网逻辑，原作者与许可（MIT）见 `LICENSE`。

---

<a id="中文"></a>

## 🇨🇳 中文

### ⭐ 核心功能

| 功能 | 一眼看懂 | 关键行为 |
| --- | --- | --- |
| ✨ 每日异色团体战 | 每天优先完成可用团体战 | 调用游戏原生“优化”生成2人队，两个盟友槽依次选择列表第一项；**异色打得慢也照等**——判的是存档里的尝试次数与保底表有没有推进，十分钟一点没动才提一句；完成后恢复原任务，不改第五队 |
| 🗺️ 自动推图 | 从当前地区剧情前沿持续推进 | 根据 Boss 与已观察敌人配队；等级不足时练级，排除等级因素后连续失败会更换组合 |
| 📚 全图鉴收集 | 自动寻找并捕获缺失目标 | 支持普通路线、特殊地点及洛托姆条件静态事件；显示最多5个待抓目标，必要时只推进到下一次解锁 |
| 🐾 神兽收集 | 按所选地区追踪徘徊神兽、满足可执行的前置并挑战固定地点 | 显示所有缺项。支持道路道具、图鉴和训练家胜场、原生碑文与酋雷姆的精英前置 |
| ⚔️ 智能配队 | 为推图、收集和神兽任务生成阵容 | 按真实出场顺序、同时在场槽位、自动换人和异常状态连续模拟整章；没有校验通过的队伍时不会覆盖第五队 |

### 🧰 辅助功能

| 模块 | 用途 |
| --- | --- |
| 🌱 培养候选池 | 自动配队优先使用勾选个体，并用“当前形态种族值 × 异色加成 × 地下强化”筛选培养对象；不足六种时从其他可出战成员补足 |
| 💞 自动伙伴练级 | 位于“培养”页，可选择队伍内外全部、仅队伍内或仅队伍外；从所选范围挑选综合能力最高且未达到徽章等级上限的宝可梦，到达上限或100级后自动轮换 |
| 🧭 跨地区规划 | 按关都→城都→丰缘→神奥→合众处理目标；先切地区和章节，再使用当地可出战成员配队 |
| 🏛️ 特殊捕获地点 | 识别漩涡列岛、铃铛塔等49个特殊目标地点，并显示缺少的徽章、宝可梦或前置条件 |
| 🔣 特殊形态编号 | 支持未知图腾 `201-H`、阿尔宙斯 `493-A` 等游戏可见编号 |
| 👥 队伍管理 | 支持第五队锁定、人工接管、重新生成及任意预设复制；所有换队均通过游戏原生拖拽 |
| ♻️ 重复宝可梦保留 | 按地区逐图鉴编号开启或关闭“保留重复”，遵循游戏的进化家族共享规则 |
| 🍓 果子管理 | 独立设置战斗果子开关和最低保留量，并按游戏时钟自动续用已启用的增益 |
| 🪟 双语界面 | 简体中文 / English，可跟随游戏语言；含九个标签页、顶部状态栏和可拖动缩放的浮动窗口 |
| 🥚 培育屋蛋闪预测 | 位于“培育屋”页，按游戏原生哈希（`trainer.since:id` + 蛋序号）本地推算当前孵化栏与未来 N 颗蛋的闪光结果、亲本和产蛋时间；可对比“把某位换成闪光个体”或“再喂靛莓果”的效果 | 纯计算只读，不写存档、不点游戏按钮；已用游戏包内原函数交叉验证 |
| ⛏️ 地下通道情报 | 位于“地下”页，按游戏内置掉落权重表推算收益，跟踪远征进度，并按洞窟主题给出配队建议 | 纯计算只读（要真动手就打开下方“每日自动”，默认关闭）；数值为期望值，实际掉落由游戏结算 |
| 🤖 每日自动（地下 / 培育屋） | 自动领取已完成的远征、用游戏自带“优化”配队再派出、次数还有却满槽时买一个槽位、顺手全开晶洞；培育屋自动孵化（含图鉴卡确认）、按需喂靛莓果 | 只用游戏自己的按钮，不写存档；推图 / 收集 / 神兽在跑时不动手；地下**当天派几趟自己记账**（防“跑完退次数”导致的无限切页），培育屋到点优先；失败连挂 2 次退 2 分钟；结算层没弹出来只记一条、退避十分钟后重试，不牵连主线 |
| 🩺 诊断与保护 | 诊断页只留日志，工具按钮挤在标题行（复制诊断 / 自检 / 复制结果）；正常时那行灰字就是「游戏包 + 数据包」版本，出错才转红；未知游戏版本会警告，存档结构或关键页面不兼容时安全暂停 |
| 📝 日志存档 | 每条日志带模式、第几拍、序号和版本号；默认存进浏览器，刷新 / 关页面都不丢（可关，上限 200 / 500 / 1000），「复制全部」或「下载 .log」直接贴给别人定位 |
| 🐙 源码入口 | 标题栏 GitHub 图标直达本仓库（`yu-echo/pokecatch-assistant`），诊断页底部标版本与作者 |

### 🗺️ 攻略阵容表

六个地区的推图阵容整理在 [`docs/攻略阵容.md`](docs/攻略阵容.md)：按「地区 → 路线（草主/火主/水主）→ 章节区间 / 参考等级 / 六只出场顺序」排列，共 16 条路线 123 行。

这份文档和脚本里的 `GUIDE_TEAMS` 是**双向绑定**的：`tests/guides-doc.test.mjs` 逐行比对，改了一边没改另一边会直接失败，并指出「哪个地区哪条路线的第几行」。改攻略的流程写在文档末尾。

### 💎 超级进化石与宝石

[`docs/超级进化石与宝石优先度.md`](docs/超级进化石与宝石优先度.md)：42 块超级进化石的获取方式（按野外掉落 / 章节任务 / 定点遭遇 / 地下探险 / 仓库满阶 / 培育屋 / 游戏城 / 战斗塔 分八类），外加玩家自用的「属性宝石该喂给谁」优先度表。

写进文档前三份数据先互相对过：`node scripts/check-mega-data.mjs`（42 块石头 ↔ 图鉴编号 ↔ 语言包，编号 0 错）、`node scripts/check-guide-names.mjs`（69 个名字，5 个笔误/别称已列正名）。文档里也写清了「宝石」与「超级进化石」是两套东西 —— 前者不能当后者用。

### 🎯 四种自动任务

| 模式 | 普通图鉴 | 神兽收集 | 自动推图 |
| --- | :---: | :---: | :---: |
| 推图 | — | — | 持续推进当前地区 |
| 普通图鉴收集 | ✓ | — | 仅在目标受剧情锁定时按需推进 |
| 神兽收集 | — | ✓，徘徊优先，其次固定地点和前置 | 开启相关设置且神兽仍需解锁时推进 |
| 普通 + 神兽协同 | ✓ | ✓，徘徊优先，其次固定地点 | 仅在目标受剧情锁定时按需推进 |

固定地点使用你当前保存的专属队伍。挑战时可以点「手动换队」，调整后随游戏下一次整队生效。同一队伍连败三场后，助手才根据已启用的候选池、有效 BST 和出战规则自动轮换，并优先参考游戏的「最常选用」成员。对战塔船票、蛋和世界首领奖励仍按游戏各自的流程获取。

### 🚀 安装

**一键装（推荐，任何人都能装）**

```
https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js
```

浏览器打开这个地址 → Tampermonkey 弹安装页 → 点「安装」→ 刷新游戏页。

国内直连 Raw 不稳时用 jsDelivr 镜像：

```
https://cdn.jsdelivr.net/gh/yu-echo/pokecatch-assistant@main/dist/pokecatch-assistant.user.js
```

**自动更新**：脚本头部带 `@updateURL` 指向本仓库 `main` 上的 `dist`，Tampermonkey 会定期检查；想立刻更新就在面板里点「检查更新」（面板头部出现橙色 `↑ 新版本号` 就是查到新版了）。

**本地开发版**（带注释）：`dist/pokecatch-assistant.user.js`，粘贴或拖进浏览器窗口都行。

### 🏗️ 发布架构：一个仓库，源码和产物同仓

```
yu-echo/pokecatch-assistant
├── src/template.user.js          ← 源码（唯一手写的地方）
├── dist/pokecatch-assistant.user.js   ← 构建产物，与模板逐字一致，随 git 一起提交
└── tests/ · docs/ · CHANGELOG.md

raw / jsDelivr → 指向 main 上的 dist → 别人一键装 & 自动更新
```

跟一次新版就三步：

```bash
node scripts/build.mjs .cache/app.<构建号>.js .cache/lang-zh-Hans.<构建号>.js
node --test tests/*.test.mjs
git push
```

`dist` 是构建出来直接入库的，所以 **`git push` 就是发布** —— 不再有中间的分发仓、也不用 gist。Raw 有几分钟 CDN 缓存，推完立刻拉可能还是旧的，等一会儿或换个 jsDelivr 地址。

首次使用建议先保持所有果子开关关闭，用非关键存档确认推图、收集和团体战流程符合预期，再逐项启用。

### 🛡️ 安全边界

- 只读取游戏的 `gachamon-save-v1` 状态，不直接写入或删除游戏存档。
- 只通过游戏页面中的正常按钮、筛选和拖拽执行操作。
- 不替换随机数，不伪造捕获结果，不访问身份令牌，不调用云端存档接口。
- 自动操作采用随机节流；这用于降低连续操作频率，不代表绕过游戏平台规则。
- 未知游戏资源版本会显示警告并继续运行；关键 DOM 或存档结构不兼容时安全暂停并显示诊断。

### 🔄 跟进游戏新版本（日常迭代）

游戏几乎每天换混淆包，资源基线过期时面板会提示「未知版本」。三步跟到最新：

```bash
# 1. 看线上当前构建号（会打印 app.xxxxxxxxxx.js / lang-zh-Hans.xxxxxxxxxx.js）
curl -s https://pokecatch-online.pages.dev/boot.js | grep -o "app\.[a-z0-9]*\.js\|lang-zh-Hans\.[a-z0-9]*\.js"

# 2. 下载（换成上一步拿到的文件名）
curl -O https://pokecatch-online.pages.dev/bundle/app.<构建号>.js
curl -O https://pokecatch-online.pages.dev/bundle/lang-zh-Hans.<构建号>.js

# 3. 改版本号 + 重建 + 自检
#    package.json 的 version 改成「YYMMDD.当日序号」，例如换包当天第一版就是 261209.1
node scripts/build.mjs app.<构建号>.js lang-zh-Hans.<构建号>.js
npm test && npm run check
```

版本号是**单点**的：只改 `package.json`，构建脚本会校验文件头 `@version` 与代码里的 `VERSION` 是否跟它一致，不一致直接报错，不会带着两个版本号发出去。

`npm test` 里 `generated data matches the inspected game build` 会核对 build 号与物种数；官方新增形态时把预期值一并更新即可。
构建脚本按属性名（`.POKEDEX=`、`.STATUS=`）匹配，不再绑定 `a./s./i.` 这类混淆变量，小版本更新通常不用改代码。

### 🧑‍💻 开发与验证

构建数据来自当前游戏前端包，运行时不使用 LLM：

```bash
npm install
node scripts/fetch-build.mjs   # 按 package.json 里点名的基线抓包（CI 也跑这一步）
npm run build
npm test
npm run check
```

`fetch-build.mjs` 只下 `.gitignore` 掉的那几个包（app / lang / boot / css），已存在就跳过，加 `--force` 重下。CI 要求的顺序是：抓包 → `npm run build` → `git diff --exit-code -- dist/`（构建产物必须与入库的一致）→ `npm test` → `npm run check` → `audit-compat`。

本地开发使用 `vite-plugin-monkey`：

```bash
npm run dev
```

开发版名称以 `Dev:` 开头，并使用独立命名空间。开发时关闭稳定版；日常游玩时关闭开发版，避免两个脚本同时控制游戏。正式安装包由 `npm run build` 生成到 `dist/pokecatch-assistant.user.js`。

游戏换包之后先做两件事 —— 抓包、核对锚点：

```bash
# ① 把线上包抓一份（app / css / lang / boot），落到 .cache/live/
node scripts/snapshot-build.mjs             # 加上 --push 就同步进私有快照仓
# ② 核对脚本依赖的页面锚点在新包里还在不在（js + css 一起找）
node scripts/audit-compat.mjs .cache/live/app.<构建号>.js
```

游戏前端包不入本仓：那是第三方的压缩产物（主包 4.1 MB），公开仓里成堆转发既占体积也容易惹麻烦。
原始快照存在私有仓 [yu-echo/pokecatch-builds](https://github.com/yu-echo/pokecatch-builds)，
每份构建一个目录，带 `META.json`（sha256 + 关键计数），主仓这边只留哈希与计数。

自动测试覆盖数据构建、跨地区切章、图鉴队列、天气条件、实时神兽状态、团体战优先与配队、第五队拖拽、果子续用、界面状态、只读存档边界与图鉴进度分桶。

### 💬 反馈

- 用着有问题欢迎提 issue：[提一个 issue](https://github.com/yu-echo/pokecatch-assistant/issues/new)

出问题时先点诊断页的「复制诊断」，连同那行灰字里的游戏包 / 数据包版本一起贴出来。不要上传存档或令牌。更多说明参见 [SECURITY.md](SECURITY.md) 和 [CONTRIBUTING.md](CONTRIBUTING.md)。

### 📄 许可证

项目代码采用 [MIT License](LICENSE)。生成文件包含从当前游戏前端整理的兼容数据；MIT License 不代表项目对 Pokémon 相关名称、素材或第三方数据主张权利或进行再许可。

---

<a id="english"></a>

## 🇬🇧 English

### ⭐ Core features

| Feature | What it does | Key behavior |
| --- | --- | --- |
| ✨ Daily Shiny raids | Completes the available raid before other automation | Uses the game's native optimizer for the two-Pokémon raid team, chooses the first option for both ally slots, then resumes the previous task without changing Team 5 |
| 🗺️ Story progression | Continues from the current region's story frontier | Recommends a team for bosses and observed enemies, trains when underleveled, and changes combinations after repeated non-level-related defeats |
| 📚 Pokédex completion | Finds and catches missing targets | Supports the current region, all unlocked regions, or a custom scope; shows up to five queued targets and advances only to the next required unlock |
| 🐾 Legendary collection | Track roamers, complete eligible prerequisites, and enter fixed locations in the selected regions | Lists all missing requirements, including items, road encounters, inscriptions, and Kyurem's Elite prerequisites |
| ⚔️ Deterministic team planning | Builds teams for story, collection, and roamers | Simulates turn order, active battle slots, automatic switching, persistent status effects, and healing across the chapter; a failing team is never applied to preset 5 |

### 🧰 Supporting features

| Module | Purpose |
| --- | --- |
| 🌱 Training pool | Prioritizes selected individuals using current-form stats, Shiny bonus, and Underground rank, then fills remaining slots from other usable species |
| 💞 Automatic Buddy training | Lives under Training and can use the team and PC, the team only, or the PC only; chooses the highest combined-stat eligible Pokémon and rotates at the badge cap or level 100 |
| 🧭 Cross-region planning | Processes Kanto → Johto → Hoenn → Sinnoh → Unova, switching region and chapter before building a team from locally available members |
| 🏛️ Special locations | Recognizes 49 special targets such as Lugia's Whirl Islands and Ho-Oh's Bell Tower, including unmet requirements |
| 🔣 Alternate-form numbers | Supports visible identifiers such as Unown `201-H` and Arceus `493-A` |
| 👥 Team tools | Locks or regenerates Team 5, supports manual takeover and preset copying, and uses the game's native drag interaction |
| ♻️ Duplicate retention | Enables or disables Keep duplicates by region while respecting the game's shared evolution-family setting |
| 🍓 Berry automation | Provides per-berry switches and reserves, and renews enabled battle buffs using the game clock |
| 🪟 Bilingual interface | Simplified Chinese / English, nine tabs, a native top-bar summary, and an optional draggable, resizable floating window |
| ⛏️ Underground intel | Lives under Underground, forecasts loot from the game's own drop-weight tables, tracks active expedition progress, and ranks mons per cave theme | Read-only by itself (the Daily auto switches below do the clicking, off by default); figures are expected values and the game still rolls the real drops |
| 🤖 Daily auto (Underground / Day Care) | Collects finished expeditions, re-teams with the game's own Optimise and sends again, buys one bay when runs are left but every bay is busy, cracks all geodes; hatches ready eggs and feeds a Belue Berry only when it flips the result | Clicks the game's own buttons and never writes the save; stays out while push / collect / roaming runs, at most once per 15 s; one bay purchase per day |
| 🩺 Diagnostics and safeguards | The tab is just the log, with copy / self-check / copy-result buttons inline in the card header; the grey line under it is the live game-build + data-build version and turns red on error; unknown builds warn, incompatible saves or missing controls pause safely |
| 📝 Log archive | Every line carries the mode, the tick number, a sequence number and the assistant version; kept in the browser by default so a reload or a closed tab loses nothing (can be switched off, 200 / 500 / 1000 lines), with "Copy all" and "Download .log" for pasting it to someone else |
| 🐙 Source | The GitHub icon in the title bar opens this private repo (`yu-echo/pokecatch-assistant`); the diagnostics footer prints version and author |

### 🎯 Automation modes

| Mode | Ordinary Pokédex | Legendary collection | Story advancement |
| --- | :---: | :---: | :---: |
| Story | — | — | Continues through the current region |
| Pokédex collection | ✓ | — | Only when a target is story-locked |
| Legendary collection | — | ✓, active roamers before fixed locations and their prerequisites | When automatic story advancement is enabled and a target still needs an unlock |
| Pokédex + legendaries | ✓ | ✓, active roamers before fixed locations | Only when a target is story-locked |

Fixed encounters start with the saved zone team. Use **Edit zone team** to make manual changes, which apply at the next native heal or regroup. Automatic rotation starts after three consecutive losses with the same team and prioritizes eligible Pokémon from the game's most-used list.

### 🚀 Installation

This is an independent branch of `stdAri/pokecatch-assistant`; the upstream stopped at v0.17.4 and no longer matches the live game. One-click install: `https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js`. Three ways to install the local file (see the Chinese section above for details):

1. **Paste** the contents of `dist/pokecatch-assistant.user.js` into a new Tampermonkey script.
2. **Local server**: `python -m http.server 8765`, then open `http://127.0.0.1:8765/dist/pokecatch-assistant.user.js`.
3. **Drag** the file into the browser window.

Settings live in `pca.settings.v1`, so upgrading keeps your configuration.

### 🛡️ Safety

The userscript reads `gachamon-save-v1` but never writes or deletes it directly. It uses normal page controls, does not alter randomness, forge capture results, access authentication tokens, or call cloud-save APIs. An unverified game build produces a warning; incompatible save structures or critical controls still pause safely.

### 🧑‍💻 Development

```bash
npm install
npm run build
npm test
npm run check
```

Use `npm run dev` for the separate `Dev:` userscript. Keep the stable and development userscripts from running at the same time.

### 💬 Feedback

- [Open an issue](https://github.com/yu-echo/pokecatch-assistant/issues/new)

When reporting, hit **Copy diagnostics** and include the grey game-build / data-build line. Never paste your save or tokens. See [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

### 📄 License

Project code is available under the [MIT License](LICENSE). This license does not claim ownership of or relicense Pokémon-related names, assets, or third-party game data.
