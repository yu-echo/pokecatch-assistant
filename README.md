<div align="center">

# 🎮 PokeCatch Assistant

**每天先打异色团体战，再自动推图、补全图鉴、追踪神兽并智能配队。**

面向 [Poke'Catch](https://pokecatch-online.netlify.app/) 的中英双语 Tampermonkey 助手

<p>
  <a href="CHANGELOG.md"><img alt="Version 261225.4" src="https://img.shields.io/badge/version-261225.4-blue"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-2ea44f"></a>
  <img alt="Tampermonkey userscript" src="https://img.shields.io/badge/Tampermonkey-userscript-00485b?logo=tampermonkey">
  <img alt="Simplified Chinese and English" src="https://img.shields.io/badge/UI-简体中文%20%7C%20English-7c3aed">
  <img alt="Beta" src="https://img.shields.io/badge/status-Beta-orange">
</p>

<p>
  <a href="#中文">中文</a> ·
  <a href="#english">English</a> ·
  <a href="#-三步装上">🚀 安装</a> ·
  <a href="docs/说明书.html">📖 说明书</a> ·
  <a href="docs/功能与模式.md">🧰 全部功能</a> ·
  <a href="docs/攻略阵容.md">🗺️ 攻略阵容</a> ·
  <a href="docs/开发与发版.md">🧑‍💻 开发</a> ·
  <a href="CHANGELOG.md">📋 更新日志</a>
</p>

</div>

> [!WARNING]
> 实验性 Beta。玩家制作的非官方工具，与 Poke'Catch 作者、Nintendo、Game Freak、Creatures、The Pokémon Company 无关。

> [!NOTE]
> **本仓库是 `stdAri/pokecatch-assistant` 的独立分支**，上游停在 v0.17.4（2026-11-21 后无提交），数据基线对不上线上游戏，装上游版会直接跑不动。
> 代码里没有保活 / 心跳 / 联网逻辑，原作者与许可见 `LICENSE`。

---

<a id="中文"></a>

## 🇨🇳 中文

### ⭐ 它能做什么

- ✨ **每日异色团体战** —— 每天优先打完；异色打得慢也照等，判的是保底表有没有推进。
- 🗺️ **自动推图 / 📚 全图鉴 / 🐾 神兽** —— 从当前剧情前沿一路推下去，缺什么抓什么，徘徊神兽按地区追踪。
- ⚔️ **智能配队** —— 按真实出场顺序连续模拟整章，模拟不通过绝不覆盖第五队。
- 🤖 **每日自动** —— 地下通道、培育屋、糖果工厂、宝可方块；只用游戏自己的按钮，不写存档。
- 🪨 **收集超级石** —— 自动去刷还没拿到的野外 / 章节首领 / 定点超级石，拿到一颗自动换下一颗；面板可筛选、标地点与条件、列剧情赠礼，并带版本自检。
- 🩺 **诊断与日志存档** —— 日志带模式 / 拍号 / 版本号并落盘，刷新不丢，可一键复制或下载。

另外十余个辅助模块（培养候选池、自动伙伴练级、跨地区规划、蛋闪预测、超级石掉落预测、地下情报……）与五种自动任务（含「收集超级石」）的差别，见 [`docs/功能与模式.md`](docs/功能与模式.md)。

### 🚀 三步装上

1. 浏览器装 [Tampermonkey](https://www.tampermonkey.net/)。
2. 打开下面这个地址，Tampermonkey 弹安装页，点「安装」。

   ```
   https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js
   ```

   国内直连不稳时换 jsDelivr 镜像：`https://cdn.jsdelivr.net/gh/yu-echo/pokecatch-assistant@main/dist/pokecatch-assistant.user.js`
3. 刷新游戏页，面板出现在顶部。

**自动更新**：脚本头部带 `@updateURL`，Tampermonkey 会定期检查；助手自己也会在刷新页面时查一次、页面常开时每 30 分钟查一次（`dist/version.json`：版本号 + 更新说明 + 最近几版），发现新版在面板顶部挂提示、发一次桌面通知，诊断页「查更新」里能看到上次检查结果和最近版本记录；不想自动查可在那里关掉，只用「查更新」手动查。

> 首次使用建议先保持所有果子开关关闭，用非关键存档确认推图、收集和团体战流程符合预期，再逐项启用。

### 🛡️ 安全边界

- 只读取游戏的 `gachamon-save-v1`，不直接写入或删除存档。
- 只通过页面上的正常按钮、筛选和拖拽执行操作。
- 不替换随机数，不伪造捕获结果，不碰身份令牌，不调用云端存档接口。
- 自动操作带随机节流 —— 降低连续操作频率，不代表绕过平台规则。
- 未知游戏版本显示警告并继续；存档结构或关键页面不兼容时安全暂停。

### 📚 文档

| 文档 | 内容 |
| --- | --- |
| [`docs/说明书.html`](docs/说明书.html) · [`.pdf`](docs/说明书.pdf) | 带截图的完整使用说明 |
| [`docs/功能与模式.md`](docs/功能与模式.md) | 全部功能清单、五种自动任务、中英对照 |
| [`docs/攻略阵容.md`](docs/攻略阵容.md) | 六地区 16 条路线 123 行推图阵容 |
| [`docs/超级进化石与宝石优先度.md`](docs/超级进化石与宝石优先度.md) | 42 块超级进化石获取方式 + 宝石优先度 |
| [`docs/开发与发版.md`](docs/开发与发版.md) | 发版流程、跟进游戏新版本、抓包与锚点核对、CI 顺序 |
| [`CHANGELOG.md`](CHANGELOG.md) | 每个版本改了什么、为什么、怎么验证 |

### 💬 反馈

有问题欢迎提 [issue](https://github.com/yu-echo/pokecatch-assistant/issues/new)。出问题时先点诊断页的「复制诊断」，
连同那行灰字里的游戏包 / 数据包版本一起贴出来；不要上传存档或令牌。
更多说明见 [SECURITY.md](SECURITY.md) 与 [CONTRIBUTING.md](CONTRIBUTING.md)。

### 📄 许可证

代码采用 [MIT License](LICENSE)。生成文件包含从当前游戏前端整理的兼容数据；MIT 不代表项目对 Pokémon 相关名称、素材或第三方数据主张权利或进行再许可。

---

<a id="english"></a>

## 🇬🇧 English

### ⭐ What it does

- ✨ **Daily Shiny raids** — done first every day; slow Shiny runs are fine, it watches the pity gauge instead of the clock.
- 🗺️ **Story / 📚 Pokédex / 🐾 Legendaries** — pushes from the current story frontier, catches what is missing, tracks roamers per region.
- ⚔️ **Deterministic team planning** — simulates the whole chapter in real turn order; a failing team never overwrites preset 5.
- 🤖 **Daily automation** — Underground, Day Care, Candy Factory, Pokébloc; clicks the game's own buttons and never writes the save.
- 🪨 **Mega Stone collection** — farms the wild / chapter-boss / fixed-spot stones you still lack and moves to the next one as soon as a stone drops; filters, place & condition notes, story gift hints and a version self-check.
- 🩺 **Diagnostics and log archive** — every log line carries mode / tick / version and is persisted, so a reload loses nothing.

A dozen more modules and the five automation modes (including Mega Stone collection) are documented in [`docs/功能与模式.md`](docs/功能与模式.md) (bilingual).

### 🚀 Install in three steps

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open the URL below and confirm the install page.

   ```
   https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js
   ```

   jsDelivr mirror: `https://cdn.jsdelivr.net/gh/yu-echo/pokecatch-assistant@main/dist/pokecatch-assistant.user.js`
3. Reload the game page — the panel appears in the top bar.

Settings live in `pca.settings.v1`, so upgrading keeps your configuration. The script carries `@updateURL`; it also checks `dist/version.json` on page load and every 30 minutes while the tab is visible, flags a new version in the header, sends one desktop notification per version, and shows the last check result plus recent versions under **Check updates** in Diagnostics (where automatic checking can be turned off).

### 🛡️ Safety

Reads `gachamon-save-v1` but never writes or deletes it. Uses normal page controls only. Does not alter randomness, forge capture results, touch auth tokens, or call cloud-save APIs. Unknown game builds warn and continue; incompatible saves or missing controls pause safely.

### 📚 Docs

Full manual ([HTML](docs/说明书.html) / [PDF](docs/说明书.pdf)) · [All features and modes](docs/功能与模式.md) · [Guide teams](docs/攻略阵容.md) · [Development and release](docs/开发与发版.md) · [Changelog](CHANGELOG.md)

### 💬 Feedback

[Open an issue](https://github.com/yu-echo/pokecatch-assistant/issues/new). When reporting, hit **Copy diagnostics** and include the grey game-build / data-build line. Never paste your save or tokens. See [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

### 📄 License

Project code is available under the [MIT License](LICENSE). This license does not claim ownership of or relicense Pokémon-related names, assets, or third-party game data.
