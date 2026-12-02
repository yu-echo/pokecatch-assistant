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
  const end = template.indexOf("  async function tapThroughFx()");
  assert.ok(start > 0 && end > start, "FX block not found");
  const source = `
    const getComputedStyle = (node) => ({
      display: node._display || "flex",
      visibility: node._visibility || "visible",
      opacity: node._opacity,
    });
    ${template.slice(start, end)}
    return { fxVisible, fxTapTarget, FX_LAYERS };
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
