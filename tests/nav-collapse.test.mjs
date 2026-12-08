import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

function functionText(name) {
  const signature = `function ${name}(`;
  let from = template.indexOf(signature);
  assert.ok(from > 0, `missing function ${name}`);
  // 别把 `async ` 切掉，否则函数体里的 await 直接语法错误。
  if (template.slice(from - 6, from) === "async ") from -= 6;
  const parametersStart = template.indexOf("(", from);
  let parameterDepth = 0;
  let bodyStart = -1;
  for (let index = parametersStart; index < template.length; index += 1) {
    if (template[index] === "(") parameterDepth += 1;
    if (template[index] === ")" && (parameterDepth -= 1) === 0) {
      bodyStart = template.indexOf("{", index);
      break;
    }
  }
  assert.ok(bodyStart > 0, `missing body for ${name}`);
  let depth = 0;
  for (let index = bodyStart; index < template.length; index += 1) {
    if (template[index] === "{") depth += 1;
    if (template[index] === "}") depth -= 1;
    if (depth === 0) return template.slice(from, index + 1);
  }
  throw new Error(`unterminated function ${name}`);
}

// 新侧栏：<div class="nav-grp"><button class="nav-grp-h">活动</button>
//            <div class="nav-grp-in" inert>…子条目…</div></div>
// 折叠的唯一权威是 `.nav-grp-in[inert]`；点标题按钮就是 toggle。
function harness({ open = false } = {}) {
  const clicks = [];
  const state = { open };
  const inner = {};
  Object.defineProperty(inner, "inert", {
    get: () => !state.open,
    set: (value) => { state.open = !value; },
  });
  const head = { name: "head" };
  head.onclick = () => { state.open = !state.open; };
  const group = {
    classList: { contains: (name) => (name === "open" ? state.open : false) },
    querySelector: (selector) => (selector === ".nav-grp-in" ? inner : selector === ".nav-grp-h" ? head : null),
  };
  const entry = { name: "entry" };
  entry.onclick = null;
  entry.closest = (selector) => (selector === ".nav-grp" ? group : null);

  const sandbox = {
    clicks,
    state,
    sleep: async () => {},
    pacedClick: async (element, label) => {
      clicks.push(label);
      if (element?.onclick) element.onclick();
    },
    // 真 waitFor 会轮询；测试里当场判定，语义（拿不到就抛）一致。
    waitFor: async (getter, { label = "状态" } = {}) => {
      const value = getter();
      if (value) return value;
      throw new Error(`等待${label}超时`);
    },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`
    ${["navGroupOf", "navGroupCollapsed", "expandNavGroup", "collapseNavGroup", "clickNavEntry"].map(functionText).join("\n")}
    result = { navGroupOf, navGroupCollapsed, expandNavGroup, collapseNavGroup, clickNavEntry };
  `, sandbox);
  return { ...sandbox.result, clicks, state, entry, group };
}

// 真机 2026-12-08 截图：助手跑完团体战，左侧「活动」分组一直敞着（培育屋/游戏城/
// 活动/地下通道 四个子条目顶在侧栏上）。分组开合状态由游戏存进 localStorage
// `pc-nav-open`，不收就一直开着 —— 所以「点完入口要收回」是硬要求。
test("opening a screen through a collapsed group closes the menu again", async () => {
  const box = harness({ open: false });
  let verifiedAt = null;
  const landed = await box.clickNavEntry(box.entry, "活动页面按钮", async () => {
    verifiedAt = box.state.open;
  });

  assert.equal(landed, true);
  assert.equal(verifiedAt, true, "点条目的时候分组必须还开着，否则被 inert 吃掉");
  assert.deepEqual(box.clicks, ["展开侧栏分组", "活动页面按钮", "收起侧栏分组"]);
  assert.equal(box.state.open, false, "用完必须收回，别把二级菜单晾在侧栏上");
});

test("a group that was already open is still closed after the jump", async () => {
  const box = harness({ open: true });
  await box.clickNavEntry(box.entry, "地下通道页面按钮");
  assert.deepEqual(box.clicks, ["地下通道页面按钮", "收起侧栏分组"], "本来就开着就不用再点一次展开");
  assert.equal(box.state.open, false);
});

test("the menu is left alone when the game closed it first", async () => {
  const box = harness({ open: true });
  // 游戏自己会因为切屏收分组（singleton screen）。
  box.entry.onclick = () => { box.state.open = false; };
  await box.clickNavEntry(box.entry, "培育屋页面按钮");
  assert.deepEqual(box.clicks, ["培育屋页面按钮"], "已经收好了就别再点一下把它点开");
  assert.equal(box.state.open, false);
});

test("a group that never expands still fails loudly instead of clicking into inert", async () => {
  const box = harness({ open: false });
  // 点了标题但游戏没反应：inert 一直没解除。
  box.group.querySelector(".nav-grp-h").onclick = () => {};
  box.entry.onclick = () => { throw new Error("不该点到被 inert 挡住的条目"); };
  const landed = await box.clickNavEntry(box.entry, "团体战入口");
  assert.equal(landed, false, "展开不了就返回 false，让调用方报「被折叠的分组挡住」");
  assert.deepEqual(box.clicks, ["展开侧栏分组"]);
});

test("an entry outside any group is clicked without touching the sidebar", async () => {
  const box = harness({ open: false });
  const plain = { name: "plain", onclick: null, closest: () => null };
  const landed = await box.clickNavEntry(plain, "进度页面按钮");
  assert.equal(landed, true);
  assert.deepEqual(box.clicks, ["进度页面按钮"]);
});

// 三个入口（openScreen / openGameScreen / gotoRaidPage）必须都走这条一条龙，
// 否则总有一条路径漏收，二级菜单又留在那儿。
test("every screen entry goes through the same expand-click-collapse helper", () => {
  const openScreen = functionText("openScreen");
  assert.ok(openScreen.includes("clickNavEntry("), "openScreen must use clickNavEntry");
  assert.equal(/pacedClick\(/.test(openScreen), false, "openScreen must not click the entry on its own");

  const openGameScreen = functionText("openGameScreen");
  assert.ok(openGameScreen.includes("clickNavEntry("), "openGameScreen must use clickNavEntry");
  assert.equal(/pacedClick\(/.test(openGameScreen), false, "openGameScreen must not click the entry on its own");

  const gotoRaidPage = functionText("gotoRaidPage");
  assert.ok(gotoRaidPage.includes("clickNavEntry(navButton"), "gotoRaidPage must use clickNavEntry for the sidebar entry");
  assert.equal(/pacedClick\(\s*navButton/.test(gotoRaidPage), false, "the sidebar entry must go through clickNavEntry");

  // 全文件的点击仍然只允许留在 pacedClick 里一处。
  assert.equal((template.match(/\.click\(\)/g) || []).length, 1, "the single-click invariant still holds");
});
