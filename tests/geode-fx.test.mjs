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

const FX_SKIP = ".fx-skip, .gd-skip";
// 和模板里的声明保持一致（见下方 test）；`.lk-more`（LinkFx 的 ▼ 提示符）不是可点目标。
const FX_TAP = ".rc-tap, .hx-tap, .gift-tap, .gd-ok";
const FX_TAP_TEXT = /^(?:点击继续|點擊繼續|Touche pour continuer|Tap to continue|Toca para continuar|Pulsa para continuar)$/i;

test("the FX_TAP constant in this test matches the template", () => {
  assert.equal(/const FX_TAP = "([^"]+)";/.exec(template)?.[1], FX_TAP);
  assert.ok(!FX_TAP.includes("lk-more"));
});

// 假节点：只实现 fxVisible / fxTapTarget 真正会碰到的那些方法。
function node(overrides = {}) {
  const base = {
    hidden: false,
    disabled: false,
    dataset: {},
    className: "",
    textContent: "",
    children: [],
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 120, height: 90 }),
    matches: () => false,
    ...overrides,
  };
  return base;
}

function layer({ isGeode = false, hintHidden = false, skips = [], taps = [], canvas = null } = {}) {
  const hint = node({ hidden: hintHidden });
  return node({
    matches: (selector) => isGeode && selector === ".gd-fx",
    querySelector: (selector) => {
      if (selector === ".gd-hint") return hint;
      if (selector === "canvas") return canvas;
      return null;
    },
    querySelectorAll: (selector) => {
      if (selector === FX_SKIP) return skips;
      if (selector === FX_TAP) return taps;
      return [];
    },
  });
}

function load() {
  const source = [
    block("  function fxVisible(node) {", "  // 晶洞（GeodeFx"),
    block("  function fxRockTarget(layer) {", "  // ── 礼物 / 选择界面"),
  ].join("\n");
  return new Function(
    "FX_SKIP", "FX_TAP", "FX_TAP_TEXT", "getComputedStyle",
    `${source}
     return { fxVisible, fxRockTarget, fxTapTarget };`,
  )(
    FX_SKIP, FX_TAP, FX_TAP_TEXT,
    // fading: true 模拟「已经挂上但还在淡入」—— .fx-skip 有 0.4 秒 animation-delay。
    (target) => ({ display: "block", visibility: "visible", opacity: target?.fading ? "0" : "1" }),
  );
}

// 真机 2026-12-04 23:40：晶洞弹在队伍页上，画面写着「点击晶洞把它敲开」，
// 助手一动不动。原因是这个层里「跳过」和「确定」都还藏着（hidden），
// 唯一能推进的动作是敲 canvas —— 而旧代码只会找按钮。
test("the geode is cracked by tapping its canvas, because nothing else is clickable yet", () => {
  const api = load();
  const canvas = node({ className: "" });
  const geode = layer({ isGeode: true, canvas });
  assert.equal(api.fxRockTarget(geode), canvas, "the canvas is the only target before the first hit");
  assert.equal(api.fxTapTarget(geode), canvas, "and it must win over the wait-for-fade-in branch");
});

test("once the hint is gone the geode hands over to its own buttons", () => {
  const api = load();
  const canvas = node({});
  const skip = node({ className: "gd-skip" });
  const cracked = layer({ isGeode: true, hintHidden: true, canvas, skips: [skip] });
  assert.equal(api.fxRockTarget(cracked), null, "no more cracking after the hint disappears");
  assert.equal(api.fxTapTarget(cracked), skip, "the skip button takes over");
});

test("a hidden skip button is not a reason to wait", () => {
  const api = load();
  // 晶洞/升级动画一开始把「跳过」藏在 hidden 里。旧判据只看了 disabled，
  // 于是把它当成「0.4 秒后淡入」而直接返回 null —— 一等等到天荒地老。
  const hiddenSkip = node({ className: "gd-skip", hidden: true });
  const ok = node({ className: "btn gold gd-ok" });
  const layerWithOk = layer({ isGeode: true, hintHidden: true, skips: [hiddenSkip], taps: [ok] });
  assert.equal(api.fxTapTarget(layerWithOk), ok, "a hidden skip must not block the confirm button");

  // 没 hidden 也没 disabled 的 skip 仍然要等它淡入（孵化序列不能抢点）。
  const fadingSkip = node({ className: "fx-skip", fading: true });
  const waiting = layer({ skips: [fadingSkip], taps: [ok] });
  assert.equal(api.fxTapTarget(waiting), null, "a visible-but-fading skip still gets its half second");
});

test("only a geode layer may hand back a canvas", () => {
  const api = load();
  // 升级动画（.rk-fx）里也有 canvas，但它不在 FX_LAYERS 里，也没有 gd-hint。
  const rankCanvas = node({});
  const rank = layer({ isGeode: false, canvas: rankCanvas });
  assert.equal(api.fxRockTarget(rank), null);
  assert.equal(api.fxTapTarget(rank), null, "a canvas alone is never a tap target");
});

test("the geode branch sits before the fade-in wait and after a live skip", () => {
  const tap = block("  function fxTapTarget(layer) {", "  // ── 礼物 / 选择界面");
  const liveSkip = tap.indexOf("const live = skips.find(fxVisible);");
  const rock = tap.indexOf("const rock = fxRockTarget(layer);");
  const wait = tap.indexOf('node.dataset.gone !== "1"');
  assert.ok(liveSkip > 0 && rock > liveSkip, "a skip that is already visible still wins");
  assert.ok(wait > rock, "the fade-in wait must not run before the geode check");
});
