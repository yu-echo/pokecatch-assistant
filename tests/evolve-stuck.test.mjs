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
  assert.ok(
    busyHead.indexOf("tapThroughFx({ force: true })") < busyHead.indexOf("captureDebugState"),
    "clearing the overlay comes before anything else",
  );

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
  adventure = false, map = false, overlay = false, danger = false, tab = true, lastScreenAt = 0,
} = {}) {
  const source = block("  const ADVENTURE_TAB =", "  function findScreenButton(");
  const runtime = { lastScreenAt };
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
    return { adventureAway, backToAdventure, ADVENTURE_TAB };
  `)(runtime, { adventure, map, overlay, danger, tab, tabSelector: '#tabs [data-screen="adventure"]' }, calls);
  return { ...api, calls, runtime };
}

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

test("going back takes the lock, waits for the screen, and says so once", async () => {
  const harness = adventureHarness();
  assert.equal(await harness.backToAdventure(), true);
  assert.equal(harness.calls.locked, "回到战斗界面", "it must hold the lock like every other page switch");
  assert.equal(harness.calls.clicked, "战斗界面");
  assert.equal(harness.calls.waited, true, "and wait for #screen-adventure to actually become active");
  assert.equal(harness.calls.logs.length, 1, "one line is enough");
  assert.match(harness.calls.logs[0], /停在别的页面时游戏不会推进/);

  // 已经在冒险页时什么都不做。
  const home = adventureHarness({ adventure: true });
  assert.equal(await home.backToAdventure(), false);
  assert.equal(home.calls.clicked, undefined);
});

test("going back does not fight whatever just switched the page", async () => {
  // 别的任务刚切过页：给 6 秒把自己的事做完，别当场拽回来。
  const fresh = adventureHarness({ lastScreenAt: Date.now() });
  assert.equal(await fresh.backToAdventure(), false, "a fresh switch is left alone");
  assert.equal(fresh.calls.clicked, undefined);

  const stale = adventureHarness({ lastScreenAt: Date.now() - 7_000 });
  assert.equal(await stale.backToAdventure(), true, "after the grace period it takes the page back");
});

test("the push tick runs only after the battle screen is back", () => {
  const tail = block("      // 推进之前先确认自己在战斗页", '      if (runtime.mode === "push") await pushTick(current);');
  assert.ok(tail.includes("if (await backToAdventure()) {"), "the tick must check the screen before pushing");
  const tick = template.slice(template.indexOf("  async function tick()"));
  assert.ok(
    tick.indexOf("await backToAdventure()") < tick.indexOf('if (runtime.mode === "push") await pushTick(current);'),
    "and before pushTick",
  );
});
