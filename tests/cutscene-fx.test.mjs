import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

// 把真正的「选哪个元素点」抠出来跑。
// 为什么值得跑：孵化那一屏同时有「跳过」和「点击继续」，选错就等于点了个没用的东西；
// 或者动画还没淡入就去点。用一棵假 DOM 把真实会遇到的几种状态都过一遍。
function loadFxPicker() {
  const start = template.indexOf("  const FX_LAYERS =");
  const end = template.indexOf("  async function tapThroughFx(");
  assert.ok(start > 0 && end > start, "FX block not found");
  const source = `
    const getComputedStyle = (node) => ({
      display: node._display || "flex",
      visibility: node._visibility || "visible",
      opacity: node._opacity,
    });
    ${template.slice(start, end)}
    return { fxVisible, fxTapTarget, FX_LAYERS, FX_TAP };
  `;
  return new Function(source)();
}

function fakeNode(spec = {}) {
  const node = {
    className: spec.cls || "",
    tagName: spec.tag || "div",
    hidden: !!spec.hidden,
    disabled: !!spec.disabled,
    textContent: spec.text || "",
    children: spec.children || [],
    dataset: {},
    _opacity: spec.opacity == null ? 1 : spec.opacity,
    _display: spec.display || "flex",
    _visibility: spec.visibility || "visible",
    // 故意给 null：这些层全是 position:fixed，浏览器里 offsetParent 就是 null。
    offsetParent: null,
    getAttribute(name) { return name === "aria-hidden" ? (spec.aria || null) : null; },
    // fxRockTarget 会用 matches(".gd-fx") 判断这一层是不是晶洞。
    matches(selector) {
      const classes = new Set((node.className || "").split(/\s+/).filter(Boolean));
      return selector.split(",").some((part) => {
        const sel = part.trim();
        return sel.startsWith(".") ? classes.has(sel.slice(1)) : node.tagName === sel;
      });
    },
    getBoundingClientRect() {
      return { width: spec.w == null ? 120 : spec.w, height: spec.h == null ? 24 : spec.h };
    },
    querySelectorAll(selector) {
      const wanted = selector.split(",").map((part) => part.trim());
      const hit = [];
      const walk = (list) => {
        for (const child of list) {
          const classes = new Set((child.className || "").split(/\s+/).filter(Boolean));
          if (wanted.some((sel) => (sel.startsWith(".") ? classes.has(sel.slice(1)) : child.tagName === sel))) {
            hit.push(child);
          }
          walk(child.children);
        }
      };
      walk(node.children);
      return hit;
    },
  };
  return node;
}

// 1) 覆盖到的层要对得上游戏真实渲染的类名。多一层不亏，漏一层就是"又卡住"。
test("every cutscene layer the game actually renders is covered", () => {
  const { FX_LAYERS } = loadFxPicker();
  for (const layer of [".rc-fx", ".hatch-fx", ".lab-fx", ".gd-fx"]) {
    assert.ok(FX_LAYERS.includes(layer), `cutscene layer ${layer} must be handled`);
  }
  // 清单是照游戏自己的"有没有东西挡着屏幕"判定抄的，所以不含 .title-fx（那边单独处理）。
  assert.ok(!FX_LAYERS.includes(".title-fx"), "the title screen has its own handler");
});

test("the picker prefers the game's Skip and waits for the fade-in", () => {
  const { fxVisible, fxTapTarget } = loadFxPicker();

  const makeLayer = ({ skipDisabled = false, tapOpacity = 1, skip = true } = {}) => {
    const tap = fakeNode({ cls: "rc-tap", text: "点击继续" });
    tap._opacity = tapOpacity;
    const skipBtn = fakeNode({ cls: "btn ghost fx-skip", text: "跳过 ⏭", disabled: skipDisabled });
    const layer = fakeNode({ cls: "rc-fx lk-fx lk-hatch", children: skip ? [skipBtn, tap] : [tap] });
    return { layer, tap, skipBtn };
  };

  // 两个都在 → 必须点「跳过」。一次快进完整段，比连点「点击继续」稳。
  const both = makeLayer();
  assert.equal(fxTapTarget(both.layer), both.skipBtn, "the game's own Skip must win");

  // 「跳过」已经用过（游戏会把它 disabled）→ 退回归「点击继续」。
  const used = makeLayer({ skipDisabled: true });
  assert.equal(fxTapTarget(used.layer), used.tap, "a used Skip falls back to Tap to continue");

  // 「跳过」还没淡入（.fx-skip 有 0.4 秒 animation-delay）→ 必须等它，
  // 不能抢在前面点「点击继续」，那会把游戏的动画序列点乱。
  const notYet = makeLayer();
  notYet.skipBtn._opacity = 0;
  assert.equal(
    fxTapTarget(notYet.layer),
    null,
    "while Skip is still fading in, wait for it instead of tapping through",
  );

  // 没有「跳过」→ 点「点击继续」。
  const noSkip = makeLayer({ skip: false });
  assert.equal(fxTapTarget(noSkip.layer), noSkip.tap);

  // 「点击继续」还没淡入（.rc-tap / .hx-tap 默认 opacity:0）→ 什么都不点，等动画播完。
  const fading = makeLayer({ skip: false, tapOpacity: 0 });
  assert.equal(fxTapTarget(fading.layer), null, "must not click while the tap is still faded out");

  // 类名全换了，只剩「点击继续」四个字，也要能点。
  const renamed = fakeNode({
    cls: "rc-fx",
    children: [fakeNode({ cls: "brand-new-class", text: "点击继续" })],
  });
  assert.ok(fxTapTarget(renamed), "the text fallback must still find Tap to continue");
});

// 真机 2026-12-25 21:02：交换完成层「你的交换被接受了！」被连点 12 次还停在同一格。
// LinkFx 的 ▼（.lk-more）只是个提示符，游戏没给它绑点击 —— 不能把它算进可点目标。
test("the LinkFx ▼ hint is not a tap target; only Tap-to-continue moves it", () => {
  const { fxTapTarget, FX_TAP } = loadFxPicker();
  assert.ok(!FX_TAP.includes(".lk-more"), "the ▼ dialogue hint must not be treated as a button");
  const hint = fakeNode({ cls: "lk-more", text: "▼" });
  hint._opacity = 1;
  const rcTap = fakeNode({ cls: "rc-tap", text: "Touche pour continuer" });
  rcTap._opacity = 0;
  const layer = fakeNode({ cls: "rc-fx lk-fx tx-fx", children: [hint, rcTap] });
  assert.equal(fxTapTarget(layer), null, "while the link animation is still playing there is nothing to click");
  rcTap._opacity = 1;
  assert.equal(fxTapTarget(layer), rcTap, "once the final Tap-to-continue fades in, click that");
});

// fixed 层没有 offsetParent，用 offsetParent 判可见就等于功能永远不触发 —— 这是本轮踩过的坑。
test("visibility never leans on offsetParent, because these layers are position:fixed", () => {
  const { fxVisible } = loadFxPicker();
  const fixedLayer = fakeNode({ cls: "rc-fx" });
  assert.equal(fixedLayer.offsetParent, null, "the fake mirrors the browser: fixed means no offsetParent");
  assert.ok(fxVisible(fixedLayer), "a fixed layer with a real box counts as visible");

  assert.equal(fxVisible(fakeNode({ cls: "rc-fx", w: 0, h: 0 })), false, "a zero-size layer is not visible");
  assert.equal(fxVisible(fakeNode({ cls: "rc-fx", display: "none" })), false);
  assert.equal(fxVisible(fakeNode({ cls: "rc-fx", visibility: "hidden" })), false);
  assert.equal(fxVisible(fakeNode({ cls: "rc-fx", opacity: 0 })), false);
  assert.equal(fxVisible(fakeNode({ cls: "rc-fx", hidden: true })), false);

  const source = template.slice(template.indexOf("  function fxVisible("), template.indexOf("  // 一个层里先点"));
  assert.ok(!source.includes("offsetParent"), "the real helper must not use offsetParent either");
});

// 真机反馈：宝可梦中心那条一直刷屏。查游戏包，战败分支里每次都会播一遍 heal-fx，
// 联盟输一次还退回联盟开头 —— 队伍打不过就变成"战败→回血→从头"的循环，每轮留一条日志。
// 过场照跳，日志不能重复。
test("the same cutscene is only logged once per window, then turns into a warning", () => {
  const start = template.indexOf("  const FX_LOG_WINDOW =");
  const end = template.indexOf("  async function tapThroughFx(");
  assert.ok(start > 0 && end > start, "fx log block not found");
  const source = `
    const logs = [];
    const runtime = {};
    const log = (message, level) => logs.push({ message, level });
    ${template.slice(start, end)}
    return { fxLogVerdict, noteFxSkipped, logs, runtime };
  `;
  const api = new Function(source)();
  const now = Date.now();

  // 纯判定：没见过 → 记；第二次 → 闭嘴；第三次 → 换提示；之后继续闭嘴。
  assert.equal(api.fxLogVerdict(undefined, now), "log");
  assert.equal(api.fxLogVerdict({ at: now, count: 1, warned: false }, now), "quiet");
  assert.equal(api.fxLogVerdict({ at: now, count: 2, warned: false }, now), "warn");
  assert.equal(api.fxLogVerdict({ at: now, count: 3, warned: true }, now), "quiet");
  // 安静超过窗口 → 重新记一条。
  assert.equal(api.fxLogVerdict({ at: now - 11 * 60 * 1000, count: 9, warned: true }, now), "log");
  // 窗口内的重复仍然闭嘴（窗口是十分钟，不是"永远"也不是"零"）。
  assert.equal(api.fxLogVerdict({ at: now - 5 * 60 * 1000, count: 3, warned: true }, now), "quiet");

  // 点击路径必须走这个去重函数，不能自己再 log 一行；LinkFx 动画（交换等）不进这个记账。
  const tap = template.slice(template.indexOf("  async function tapThroughFx("), template.indexOf("  // 结算 / 图鉴卡这类弹窗"));
  assert.ok(tap.includes("if (done && !linkFx) noteFxSkipped(title, layer);"), "the skip must go through the dedupe helper");
  assert.ok(!tap.includes("跳过全屏结算"), "and must not log the line itself any more");

  const heal = { classList: { contains: (name) => name === "heal-fx" } };
  const hatch = { classList: { contains: (name) => name === "hatch-fx" } };
  // 端到端：同一层失败回血点五次，只留两条日志（第一条 + 一条提示）。
  for (let i = 0; i < 5; i += 1) api.noteFxSkipped("宝可梦联盟宝可梦中心", heal);
  assert.equal(api.logs.length, 2, "five skips must not produce five lines");
  assert.ok(api.logs[0].message.includes("跳过全屏结算：宝可梦联盟宝可梦中心"));
  assert.equal(api.logs[1].level, "error");
  assert.ok(api.logs[1].message.includes("反复战败回血"), "the repeat turns into an actionable hint");
  assert.equal(api.runtime.fxLog["宝可梦联盟宝可梦中心"].count, 5, "the count is still tracked");

  // 不同的过场各记各的。
  api.noteFxSkipped("孵化", hatch);
  assert.ok(api.logs.some((item) => item.message.includes("跳过全屏结算：孵化")));
  // 不是失败回血（`.heal-fx`）的层重复再多，也只记第一条，绝不冒「反复战败回血」。
  for (let i = 0; i < 5; i += 1) api.noteFxSkipped("孵化", hatch);
  assert.ok(!api.logs.some((item) => item.message.includes("反复战败回血") && item.message.includes("孵化")));
  assert.equal(api.runtime.fxLog["孵化"].warned, true, "still marked so it stays quiet");
});

// 真机 2026-12-25：交换完成层（.rc-fx.lk-fx.tx-fx「你的交换被接受了！」）被当成战斗结算去点，
// 点了 12 次停在同一格，还被记成「十分钟内跳过 3 次 —— 反复战败回血」。
test("a link animation is waited out, never clicked at ▼, and never logged as a battle settlement", async () => {
  const vm = await import("node:vm");
  const at = template.indexOf("  async function tapThroughFx(");
  assert.ok(at > 0, "tapThroughFx not found");
  let paren = 0, pi = template.indexOf("(", at);
  for (; pi < template.length; pi += 1) {
    if (template[pi] === "(") paren += 1;
    else if (template[pi] === ")") { paren -= 1; if (!paren) break; }
  }
  let depth = 0, end = template.indexOf("{", pi);
  for (; end < template.length; end += 1) {
    if (template[end] === "{") depth += 1;
    else if (template[end] === "}") { depth -= 1; if (!depth) break; }
  }
  const block = template.slice(at, end + 1);

  const run = async ({ tap, ask = false } = {}) => {
    const calls = { clicks: [], logs: [], notes: [] };
    const layer = {
      className: "rc-fx lk-fx tx-fx",
      dataset: {},
      classList: { contains: (name) => name === "lk-fx" },
      querySelector: (selector) => (ask && selector === ".lk-ask" ? {} : null),
    };
    const sandbox = {
      settings: { autoTapFx: true },
      runtime: { paused: false, busy: false, fxStep: "", fxHold: 0, fxAt: 0, fxWarned: "", fxAskLayer: null, fxLog: {} },
      document: { querySelectorAll: () => [layer] },
      pacedClick: async (node, label) => { calls.clicks.push(label); return true; },
      sleep: async () => {},
      log: (message, level) => calls.logs.push({ message, level }),
      exclusive: async (_label, action) => { await action(); return true; },
      diagnostic: () => {},
      noteFxSkipped: (title, fxLayer) => calls.notes.push({ title, fxLayer }),
      nudgePointer: () => true,
      fxVisible: () => true,
      fxTapTarget: () => tap,
      FX_LAYERS: ".rc-fx, .hatch-fx, .lab-fx, .heal-fx, .gd-fx",
      FX_SKIP: ".fx-skip, .gd-skip",
      USER_TOUCH_KEY: "pcaUser",
      USER_TOUCH_AT: "pcaUserAt",
      USER_FX_HANDOFF_MS: 8_000,
      WeakSet,
      Date,
    };
    vm.createContext(sandbox);
    vm.runInContext(`${block}\nthis.api = { tapThroughFx };`, sandbox);
    return { calls, api: sandbox.api };
  };

  // 动画还在播：没有可点的目标 → 占住这一 tick 等它，不点任何东西、不记「跳过全屏结算」
  const waiting = await run({ tap: null });
  assert.equal(await waiting.api.tapThroughFx(), true, "hold the tick while the link animation plays");
  assert.deepEqual(waiting.calls.clicks, []);
  assert.deepEqual(waiting.calls.notes, []);
  assert.deepEqual(waiting.calls.logs, []);

  // 播到末尾「点击继续」淡入：点它，但依旧不算「跳过全屏结算 / 战败回血」
  const done = await run({ tap: { className: "rc-tap", textContent: "点击继续", matches: () => false } });
  assert.equal(await done.api.tapThroughFx(), true);
  assert.deepEqual(done.calls.clicks, ["点击继续"]);
  assert.deepEqual(done.calls.notes, [], "normal link animations must not enter the battle-settlement log");

  // 中途弹出「保留 / 放弃」：不代选，提示一次，两次调用只出一条日志
  const asked = await run({ tap: null, ask: true });
  assert.equal(await asked.api.tapThroughFx(), true);
  assert.equal(await asked.api.tapThroughFx(), true);
  assert.equal(asked.calls.logs.length, 1);
  assert.match(asked.calls.logs[0].message, /不代选/);
});
