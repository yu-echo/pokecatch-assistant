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

const constants = template.slice(
  template.indexOf("  const GAME_UPDATE_MODAL"),
  template.indexOf("  function gameUpdateModal()"),
);
assert.ok(constants.includes("GAME_UPDATE_MODAL") && constants.includes("GAME_RELOAD_KEY"), "game update constants not found");

// 游戏自己的「有新版本！」窗口（app d013573e60 的 V()）：
//   a.UI.modal({className:"dexcard-modal up-modal", dismissable:false,
//     actions:[{label:"Recharger", cls:"primary"}]})
// 结构 = #modal-root.open > .modal.dexcard-modal.up-modal > .modal-actions > button。
function harness({ label = "重新加载", autoReloadUpdate = true, modal = true } = {}) {
  const clicks = [];
  const logs = [];
  const notes = [];
  const store = new Map();
  const clock = { now: 1_000_000 };
  const button = { textContent: label, disabled: false, offsetParent: {}, closest: () => null };
  const box = {
    textContent: "有新版本！重新加载游戏即可玩到新版本。你的进度已保存。",
    querySelectorAll: () => [button],
  };
  const sandbox = {
    clicks,
    logs,
    notes,
    store,
    clock,
    settings: { autoReloadUpdate },
    runtime: {},
    document: { querySelector: (selector) => (modal && selector === "#modal-root.open .modal.up-modal" ? box : null) },
    Date: { now: () => clock.now },
    sessionStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, value); },
      removeItem: (key) => { store.delete(key); },
    },
    pacedClick: async (element, text) => { clicks.push(text); },
    log: (message) => logs.push(message),
    notifyUser: (title, body) => notes.push(`${title}|${body}`),
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`
    ${constants}
    ${["elementNotBlocked", "gameUpdateModal", "acceptGameUpdate"].map(functionText).join("\n")}
    result = { gameUpdateModal, acceptGameUpdate };
  `, sandbox);
  return { ...sandbox.result, clicks, logs, notes, store, clock, runtime: sandbox.runtime };
}

test("the game's own update window is clicked so the page can reload itself", async () => {
  const box = harness();
  const handled = await box.acceptGameUpdate();
  assert.equal(handled, true, "这一 tick 必须被占住，别让后面的动作对着遮罩空转");
  assert.deepEqual(box.clicks, ["重新加载游戏"], "点那颗唯一的按钮 = 游戏自己存档 + location.reload()");
  assert.ok(box.store.get("pca.gameReloadAt"), "要记下这次刷新是我们自己点的，换包那条路才能分开判");
  assert.ok(box.logs.some((line) => line.includes("重新加载")));
});

test("an unrecognised label still finds the only action button", () => {
  const box = harness({ label: "OK" });
  const found = box.gameUpdateModal();
  assert.ok(found?.button, "文案认不出时退回到第一颗按钮，不能因为改字就不点");
  assert.equal(found.button.textContent, "OK");
});

test("a localised label is still recognised", async () => {
  const box = harness({ label: "Reload" });
  await box.acceptGameUpdate();
  assert.deepEqual(box.clicks, ["重新加载游戏"]);
});

test("with the setting off it stops and asks once instead of reloading", async () => {
  const box = harness({ autoReloadUpdate: false });
  assert.equal(await box.acceptGameUpdate(), true, "setting 关着也要占住这一 tick");
  assert.deepEqual(box.clicks, []);
  assert.equal(box.notes.length, 1, "要告诉用户它停在这儿了");
  await box.acceptGameUpdate();
  assert.equal(box.notes.length, 1, "只喊一次，别每 900 毫秒喊一遍");
});

test("a click that does not take is not repeated within 20 seconds", async () => {
  const box = harness();
  await box.acceptGameUpdate();
  box.clock.now += 5_000;
  await box.acceptGameUpdate();
  assert.deepEqual(box.clicks, ["重新加载游戏"], "窗口还在说明没点动，别连着点");
  box.clock.now += 20_000;
  await box.acceptGameUpdate();
  assert.deepEqual(box.clicks, ["重新加载游戏", "重新加载游戏"]);
});

test("no window means nothing happens", async () => {
  const box = harness({ modal: false });
  assert.equal(await box.acceptGameUpdate(), false);
  assert.deepEqual(box.clicks, []);
});

// 这个窗口铺满屏幕、没有关闭按钮，排在任何自动动作之前才有用。
test("the update window is handled before every other step", () => {
  const start = template.indexOf("  async function tick() {");
  assert.ok(start > 0, "tick not found");
  const tick = template.slice(start, template.indexOf("  function renderStatus(", start));
  const updateAt = tick.indexOf("await acceptGameUpdate()");
  assert.ok(updateAt > 0, "tick must handle the game update window");
  for (const later of ["await recoverFromTitleScreen()", "await dismissWelcomeBack()", "readSave()"]) {
    const at = tick.indexOf(later);
    assert.ok(at > updateAt, `${later} must come after the update window`);
  }
  // 忙着的时候（runtime.busy 分支）也要处理，否则那一步只会超时。
  const busyBranch = tick.slice(tick.indexOf("if (runtime.busy) {"), tick.indexOf("try {"));
  assert.ok(busyBranch.includes("await acceptGameUpdate()"), "the busy branch must handle it too");

  // 自己点出来的这次刷新，不能在换包那条路上再触发一次刷新。
  const reloadAt = tick.indexOf("const changed = buildChanged();");
  const adopt = tick.slice(reloadAt, reloadAt + 700);
  assert.ok(adopt.includes("sessionStorage.getItem(GAME_RELOAD_KEY)"), "the self-triggered reload must be recognised");
  assert.ok(adopt.includes("已换到游戏新版本"), "and adopted quietly instead of reloading twice");
});

// 全文件的点击仍然只允许留在 pacedClick 里一处。
test("the single-click invariant still holds", () => {
  assert.equal((template.match(/\.click\(\)/g) || []).length, 1);
});
