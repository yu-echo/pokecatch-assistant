import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

function block(startMarker, endMarker) {
  const start = template.indexOf(startMarker);
  const end = template.indexOf(endMarker, start + 1);
  assert.ok(start > 0, `${startMarker} not found`);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return template.slice(start, end);
}

// 真机 2026-12-04 13:33：卡在进化界面，下方只有「跳过 / 点击继续」，点多少下都不动。
// 查游戏包：进化序列最后一句 `R.skip.hide()` 把「跳过」藏了，然后 `skip.tap(V.el)`
// —— 监听的是**容器上的 pointerdown**。我们点「继续」走的是 element 的 click 方法，
// 只派发 click 事件、不含 pointerdown，所以永远推不动。
// 和 0.22.17 礼物界面是同一个坑，那次只修了礼物层，通用过场没修。
test("the cutscene tapper nudges pointerdown, because the game waits for it", () => {
  const tap = block("  async function tapThroughFx(", "  // ── 礼物 / 选择界面");

  // 补 pointerdown 的助手必须存在，而且派发的是 pointerdown（不是 mousedown / click）。
  assert.ok(template.includes("function nudgePointer(node)"), "a pointerdown nudge helper is required");
  const nudge = block("  function nudgePointer(node) {", "  async function tapThroughFx(");
  assert.ok(nudge.includes('new PointerEvent("pointerdown"'), "it must dispatch pointerdown itself");
  assert.ok(nudge.includes("bubbles: true"), "and bubble up to the layer that listens");
  assert.ok(nudge.includes("isConnected"), "a detached node must not be touched");

  // 点完「继续」要补一次，否则 element 的 click 只派发 click，游戏永远等不到 pointerdown。
  const clickAt = tap.indexOf('await pacedClick(tap, "点击继续");');
  const nudgeAt = tap.indexOf("nudgePointer(tap)");
  assert.ok(clickAt > 0, "the tap is still clicked");
  assert.ok(nudgeAt > clickAt, "the nudge must follow the click");

  // 「跳过」自己挂的是 onclick，click 就够了；给它补 pointerdown 反而会被
  // `onpointerdown = e => e.stopPropagation()` 吃掉，没有意义。
  assert.ok(tap.includes("if (!tap.matches(FX_SKIP)) nudgePointer(tap);"), "skip buttons are excluded");

  // 全项目仍然只允许 pacedClick 里那一处 .click()。
  assert.equal((template.match(/\.click\(\)/g) || []).length, 1);
});

// 同一时段的第二个根因：进化层弹出时正在换伙伴，那一步去等「宝可梦详情」，
// 隔着遮罩必然超时；而 tick 看到 runtime.busy 就直接 return，过场层永远轮不到。
test("a busy tick still clears the cutscene that is blocking it", () => {
  const busyHead = block("    if (runtime.busy) {", "    try {\n      // 丢档 / 花宝石这种确认框");
  assert.ok(busyHead.includes("tapThroughFx({ force: true })"), "a busy tick must still clear the overlay");
  // 游戏自己的「有新版本」窗口比过场更外层：它一挡，过场层根本露不出来。
  const updateAt = busyHead.indexOf("await acceptGameUpdate()");
  const clearAt = busyHead.indexOf("tapThroughFx({ force: true })");
  assert.ok(updateAt > 0 && updateAt < clearAt, "the game's update window is the outermost blocker");
  // 过场排在其余动作之前，点完就 renderStatus 收工；中间不许再插别的动作。
  const renderAt = busyHead.lastIndexOf("renderStatus()");
  assert.ok(renderAt > clearAt, "clearing the overlay comes before anything else");

  // force 才能越过 busy；普通调用不许越。
  const tap = block("  async function tapThroughFx(", "  // ── 礼物 / 选择界面");
  assert.ok(tap.includes("if (runtime.busy && !force) return false;"), "force is the only way past a busy tick");
  // busy 时不再抢锁（抢了必然失败），直接点；否则照旧走 exclusive。
  assert.ok(tap.includes("if (runtime.busy) {"), "busy path runs without the lock");
  assert.ok(tap.includes('exclusive("跳过结算动画", act)'), "the normal path still takes the lock");
});

// 真机 2026-12-04 14:25 之后：面板一切正常，画面停在队伍页，得手动点一下「战斗」才动。
// 根因：换伙伴 / 配队都会把页面切走，走完没人切回来 —— 游戏只在冒险页推进战斗，
// 于是「游戏不动、助手也不动」互相等。
function adventureHarness({
  adventure = false, map = false, overlay = false, danger = false, tab = true,
  lastScreenAt = 0, stalled = false, lastNoteAt = 0, arena = false,
  mode = "push", busy = false, awaySince = 0,
} = {}) {
  const source = block("  const ADVENTURE_TAB =", "  function findScreenButton(");
  const runtime = { lastScreenAt, screenNoteAt: lastNoteAt, mode, busy, awaySince };
  const calls = { logs: [] };
  const api = new Function(`
    const runtime = arguments[0];
    const state = arguments[1];
    const calls = arguments[2];
    const document = {
      querySelector(selector) {
        if (selector === "#screen-adventure.active, #screen-map.active") {
          return state.adventure || state.map ? {} : null;
        }
        if (selector === state.tabSelector) return state.tab ? { classList: { contains: () => false } } : null;
        if (selector === "#arena") return state.arena ? {} : null;
        return null;
      },
    };
    const gameOverlayOpen = () => state.overlay;
    const dangerModal = () => (state.danger ? { selector: ".cl-modal" } : null);
    const exclusive = async (label, action) => { calls.locked = label; await action(); return true; };
    const pacedClick = async (node, label) => { calls.clicked = label; return true; };
    const waitFor = async () => { calls.waited = true; return true; };
    const log = (message) => calls.logs.push(message);
    ${source}
    return { adventureAway, adventureStalled, backToAdventure, strandedBattle, strandedAdventure, ADVENTURE_TAB, ADVENTURE_IDLE_MS, ADVENTURE_CHECK_MS, STRANDED_AWAY_MS };
  `)(runtime, { adventure, map, overlay, danger, tab, arena, tabSelector: '#tabs [data-screen="adventure"]' }, calls);
  if (stalled) {
    // 先让它记住当前进度的 key，再把"多久没变"回拨到阈值以外。
    api.adventureStalled(SAVE);
    runtime.advAt = Date.now() - (api.ADVENTURE_IDLE_MS + 30_000);
  }
  return { ...api, calls, runtime };
}

const SAVE = { adv: { chapter: 3, node: 16 } };

test("standing on another screen is treated as being away from the battle", () => {
  // 已经在冒险页 / 地图页：不用管。
  assert.equal(adventureHarness({ adventure: true }).adventureAway(), false);
  assert.equal(adventureHarness({ map: true }).adventureAway(), false);
  // 有弹窗或过场层：由别的分支负责，这里不许抢。
  assert.equal(adventureHarness({ overlay: true }).adventureAway(), false);
  assert.equal(adventureHarness({ danger: true }).adventureAway(), false);
  // 停在队伍页 / 图鉴页：就是它。
  assert.equal(adventureHarness().adventureAway(), true);
  // 连标签栏都没有（标题页之类）：认不出来就别乱点。
  assert.equal(adventureHarness({ tab: false }).adventureAway(), false);

  assert.equal(adventureHarness().ADVENTURE_TAB, '#tabs [data-screen="adventure"]');
});

// 真机 2026-12-04 23:00：这套检查每十几秒跑一次、每次都记一条，日志被刷满。
// 用户要求「每五分钟检查一次就好，或者检测到我很久没动再检测」——
// 判据换成"推图进度停住了多久"，而不是"现在在不在冒险页"（游戏在别的页面也能推进战斗）。
test("progress that is still moving is never treated as a stall", () => {
  const moving = adventureHarness();
  // 第一次看到这个进度：只记下起点，不算卡住。
  assert.equal(moving.adventureStalled(SAVE), false);
  assert.equal(moving.runtime.advKey, "3|16|||");
  // 进度变了就重新计时。
  moving.runtime.advAt = Date.now() - 10 * 60_000;
  assert.equal(moving.adventureStalled({ adv: { chapter: 3, node: 17 } }), false, "a new step resets the clock");
  // 同一个进度放满四分钟：这才叫停住。
  moving.runtime.advAt = Date.now() - (moving.ADVENTURE_IDLE_MS + 1_000);
  assert.equal(moving.adventureStalled({ adv: { chapter: 3, node: 17 } }), true);
  assert.equal(moving.ADVENTURE_CHECK_MS, 5 * 60_000, "切页本身五分钟一次");
});

test("going back takes the lock, waits for the screen, and says so once", async () => {
  const harness = adventureHarness({ stalled: true });
  assert.equal(await harness.backToAdventure(SAVE), true);
  assert.equal(harness.calls.locked, "回到战斗界面", "it must hold the lock like every other page switch");
  assert.equal(harness.calls.clicked, "战斗界面");
  assert.equal(harness.calls.waited, true, "and wait for #screen-adventure to actually become active");
  assert.equal(harness.calls.logs.length, 1, "one line is enough");
  assert.match(harness.calls.logs[0], /推图进度四分钟没动/);

  // 已经在冒险页时什么都不做。
  const home = adventureHarness({ adventure: true, stalled: true });
  assert.equal(await home.backToAdventure(SAVE), false);
  assert.equal(home.calls.clicked, undefined);
});

test("going back stays quiet while progress moves, and does not repeat itself", async () => {
  // 进度还在走：停在队伍页只是我们自己刚切过去，别拽。
  const moving = adventureHarness();
  assert.equal(await moving.backToAdventure(SAVE), false, "moving progress is left alone");
  assert.equal(moving.calls.clicked, undefined);

  // 刚切过一次：五分钟内不再切。
  const fresh = adventureHarness({ stalled: true, lastScreenAt: Date.now() });
  assert.equal(await fresh.backToAdventure(SAVE), false, "a fresh switch is left alone");
  assert.equal(fresh.calls.clicked, undefined);

  // 超过五分钟才再切一次。
  const stale = adventureHarness({ stalled: true, lastScreenAt: Date.now() - 6 * 60_000 });
  assert.equal(await stale.backToAdventure(SAVE), true, "after five minutes it takes the page back");

  // 日志十分钟一条，别把诊断页刷满。
  const chatty = adventureHarness({ stalled: true, lastNoteAt: Date.now() - 60_000 });
  assert.equal(await chatty.backToAdventure(SAVE), true);
  assert.deepEqual(chatty.calls.logs, [], "the same stall is only announced once per window");
});

test("the push tick runs only after the battle screen is back", () => {
  const tail = block("      // 推进之前先确认自己在战斗页", '      if (runtime.mode === "push") await pushTick(current);');
  assert.ok(tail.includes("if (await backToAdventure(current)) {"), "the tick must check the screen before pushing");
  const tick = template.slice(template.indexOf("  async function tick()"));
  assert.ok(
    tick.indexOf("await backToAdventure(current)") < tick.indexOf('if (runtime.mode === "push") await pushTick(current);'),
    "and before pushTick",
  );
});

// 真机 2026-12-05 00:00：每日团体战检查完不切回来，存档里还留着 adv.pending，
// 于是 tick 每轮都在「存档说在战斗」那里早退 —— 面板写着「推图」，
// 进度卡在 4/28，日志八分钟一个字没动。这不是「可能停错」，是确定停错。
test("a save that still owes a battle does not excuse standing on another screen", () => {
  const pending = { adv: { chapter: 3, node: 4, pending: true } };
  const battle = { adv: { chapter: 3, node: 4, battle: { kind: "wild" } } };

  // 存档欠着一场、人却在团体战页、页面上也没有战斗界面 → 就是它。
  assert.equal(adventureHarness().strandedBattle(pending), true);
  assert.equal(adventureHarness().strandedBattle(battle), true);

  // 已经回到冒险页：什么都不用做。
  assert.equal(adventureHarness({ adventure: true }).strandedBattle(pending), false);
  // 页面上真有战斗界面：那就是在打，别抢。
  assert.equal(adventureHarness({ arena: true }).strandedBattle(pending), false);
  // 有弹窗 / 危险框：由别的分支负责。
  assert.equal(adventureHarness({ overlay: true }).strandedBattle(pending), false);
  assert.equal(adventureHarness({ danger: true }).strandedBattle(pending), false);
  // 存档本身不欠战斗：交给四分钟那套慢慢判断。
  assert.equal(adventureHarness().strandedBattle(SAVE), false);
});

test("the stranded rescue runs before the battle early return swallows the tick", () => {
  const tick = template.slice(template.indexOf("  async function tick()"));
  const rescue = tick.indexOf("if (strandedAdventure(current)) {");
  const earlyReturn = tick.indexOf("if (current.adv.battle || current.adv.pending");
  assert.ok(rescue > 0, "the rescue branch must exist in tick");
  assert.ok(earlyReturn > 0, "the early return is still there");
  assert.ok(rescue < earlyReturn, "the rescue must come first, otherwise it never runs");
  // 救援只切页，不越权：仍然要拿锁、等页面真的变成冒险页。
  const branch = tick.slice(rescue, earlyReturn);
  assert.ok(branch.includes('exclusive("回到战斗界面"'), "the page switch takes the lock");
  assert.ok(branch.includes('waitFor(() => document.querySelector("#screen-adventure.active")'), "and waits for the screen");
});

// 真机 2026-12-05 07:10–08:11：推图模式，页面停在团体战首页，章节 70 卡在节点 0/29 一小时。
// 存档里**没有** battle/pending，所以 strandedBattle 不认；而 `adventureStalled` 的 key 含
// `zone.id`，游戏反复进出宝可梦中心回血时这个值一直在变，四分钟永远攒不满。
// 结果是：没有任何一条路能把页面拽回冒险页。
test("a page that drifted off with no battle flag still gets pulled back", () => {
  // 存档不欠战斗、人漂在团体战页 → strandedBattle 不管，但 strandedAdventure 要管。
  const drifted = adventureHarness();
  assert.equal(drifted.strandedBattle(SAVE), false, "strandedBattle keeps its narrow meaning");
  assert.equal(drifted.strandedAdventure(SAVE), false, "the first sighting only starts the clock");
  assert.ok(drifted.runtime.awaySince > 0, "and the clock is running");

  // 90 秒还没回来 → 认定漂丢。宽限期要写死断言，否则把常量改大测试会跟着一起变。
  assert.equal(adventureHarness().STRANDED_AWAY_MS, 90_000, "the grace period is a fixed 90 seconds");
  const late = adventureHarness({ awaySince: Date.now() - (90_000 + 1_000) });
  assert.equal(late.strandedAdventure(SAVE), true, "after the grace period it takes the page back");

  // 回到冒险页就把计时清掉，别让下次误判。
  const home = adventureHarness({ adventure: true, awaySince: Date.now() - 10 * 60_000 });
  assert.equal(home.strandedAdventure(SAVE), false);
  assert.equal(home.runtime.awaySince, 0, "coming home resets the clock");

  // 空闲模式不管页面在哪 —— 用户自己点开的页面不许抢。
  assert.equal(adventureHarness({ mode: "idle" }).strandedAdventure(SAVE), false);
  // 正在忙（换队 / 地下通道）时别插一脚。
  assert.equal(adventureHarness({ busy: true, awaySince: Date.now() - 10 * 60_000 }).strandedAdventure(SAVE), false);
  // 页面上真有战斗界面：那就是在打。
  assert.equal(adventureHarness({ arena: true, awaySince: Date.now() - 10 * 60_000 }).strandedAdventure(SAVE), false);
  // 存档说在打：不用等 90 秒，立刻切。
  assert.equal(adventureHarness().strandedAdventure({ adv: { chapter: 70, node: 0, pending: true } }), true);
});
