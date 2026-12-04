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

// 游戏包 6cf4932077 重写了「两份存档」界面：从「在线 / 本设备」二选一，变成
// 对比两份存档（游玩时长 / 徽章 / 图鉴）后确认「L'autre partie sera remplacée. Tu perdras :」。
// 点错就是覆盖掉一份存档。这类确认框一个手指头都不能碰。
function guardHarness({ present = [] } = {}) {
  const calls = { logs: [], notes: [] };
  const runtime = { dangerModal: "" };
  const source = block("  const DANGER_MODALS = [", "  function gameOverlayOpen() {");
  const api = new Function(`
    const document = { querySelector: (selector) => arguments[0][selector] || null };
    const runtime = arguments[1];
    const calls = arguments[2];
    const log = (message, level) => calls.logs.push((level || "info") + "|" + message);
    const notifyUser = (title, body) => calls.notes.push(title + "|" + body);
    ${source}
    return { dangerModal, warnDangerModal };
  `)(Object.fromEntries(present.map(([selector, text]) => [selector, { textContent: text }])), runtime, calls);
  return { ...api, calls, runtime };
}

test("the save-conflict dialog is recognised as untouchable", () => {
  const harness = guardHarness({ present: [[".cl-modal", "Deux parties trouvéesTon compte a deux parties différentes."]] });
  const found = harness.dangerModal();
  assert.equal(found?.selector, ".cl-modal");
  assert.match(found.why, /两份存档/);
});

test("the rank-up confirmation is untouchable too — it spends gems", () => {
  const harness = guardHarness({ present: [[".rk-modal", "Faire passer Pikachu au rang 5 ?"]] });
  assert.equal(harness.dangerModal()?.selector, ".rk-modal");
  assert.match(harness.dangerModal().why, /宝石/);
});

test("nothing dangerous on screen means no warning", () => {
  const harness = guardHarness();
  assert.equal(harness.dangerModal(), null);
  assert.deepEqual(harness.calls.logs, [], "没事就别喊");
});

test("the warning is said once, not every 900 ms", () => {
  const harness = guardHarness({ present: [[".cl-modal", "Deux parties trouvées"]] });
  for (let i = 0; i < 10; i += 1) harness.warnDangerModal(harness.dangerModal());
  assert.equal(harness.calls.logs.length, 1, "只喊一次");
  assert.equal(harness.calls.notes.length, 1);
  assert.match(harness.calls.logs[0], /^error\|停手：游戏发现两份存档/);
  assert.match(harness.calls.notes[0], /需要你决定/);
});

test("the guard runs before anything else in the tick", () => {
  const tick = block("  async function tick() {", "      // 全屏结算层压在所有东西上面");
  assert.ok(tick.includes("const danger = dangerModal();"), "必须最先判");
  assert.ok(tick.includes("if (danger) {"), "命中就占住这一 tick");
  const dangerAt = tick.indexOf("dangerModal()");
  const titleAt = tick.indexOf("recoverFromTitleScreen()");
  assert.ok(dangerAt > 0 && dangerAt < titleAt, "连标题页处理都要排在它后面");
});

test("the generic modal closer refuses to act while a dangerous dialog is up", () => {
  const closer = block("  async function dismissGameModal(", "  // ── 版本更新 / 刷新回场");
  assert.ok(closer.includes("if (dangerModal()) return false;"), "兜底：通用关弹窗也要停手");
  const overlay = block("  function gameOverlayOpen() {", "  function findScreenButton(key) {");
  assert.ok(overlay.includes(".rk-modal"), "rank-up 弹窗也算遮罩，地下通道/培育屋别隔着它乱点");
});
