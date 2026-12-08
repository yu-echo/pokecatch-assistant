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

// 真机日志 2026-12-03 13:02:18「糖果工厂：等待糖果工厂页超时」，截图里页面明明开着。
// 根因在游戏包里：团体战首页那几张大卡片（`<button class="rh-hb candy" data-raid-page="candy">`）
// 只在 We==="home" 时渲染，进了子页整块 innerHTML 被换掉。所以「先找卡片再点」在
// "已经停在子页"时必然等不到。下面的假 DOM 复刻这个结构。
//
// bd2af65dff（2026-12-08）之后**没有 `[data-raid-page="home"]` 返回按钮了**，回首页改成
// 「再点一次侧栏活动入口」：App.show 即使当前就在这一页也会重跑 raid.enter()，
// 而 enter() 写的是 `page = Ge || "home"`，子页因此被重置回首页。
function navHarness() {
  const nodes = {};
  const clicks = [];
  const make = (name, onclick) => ({ name, onclick, disabled: false });

  const document = { querySelector: (selector) => nodes[selector] || null };
  const api = {
    nodes,
    clicks,
    make,
    add(selector, name, onclick) { nodes[selector] = make(name, onclick); return nodes[selector]; },
    remove(selector) { delete nodes[selector]; },
  };

  const source = block("  async function gotoRaidPage(", "  // 精灵等级从 PC 格的文本里读");
  const fn = new Function(`
    const document = arguments[0];
    const clicks = arguments[1];
    const sleep = async () => {};
    const pacedClick = async (element, label) => { clicks.push(label); if (element?.onclick) element.onclick(); };
    // 真 waitFor 会等 8 秒；测试里只要当场拿不到就算超时，语义（含文案）一样。
    const waitFor = async (getter, { label = "页面状态" } = {}) => {
      const value = getter();
      if (value) return value;
      throw new Error(\`等待\${label}超时\`);
    };
    const openGameScreen = async () => true;
    const findScreenButton = (key) => (key === "raid" ? document.querySelector("#nav-raid") : null);
    // 侧栏分组的开合在 nav-collapse.test.mjs 里单独测；这里只要「点入口」这一步。
    const clickNavEntry = async (element, label) => { pacedClick(element, label); return true; };
    ${source}
    return gotoRaidPage;
  `)(document, clicks);

  return { ...api, gotoRaidPage: fn };
}

test("a raid sub-page that is already open is used instead of waiting for its home card", async () => {
  const harness = navHarness();
  // 用户上次就停在糖果工厂页：卡片不在，子页容器在。
  const candyRoot = harness.add("#candy-root", "candy-root");

  const result = await harness.gotoRaidPage('[data-raid-page="candy"]', "#candy-root", "糖果工厂页");
  assert.equal(result, candyRoot, "必须直接用已经渲染好的子页");
  assert.deepEqual(harness.clicks, [], "不能去点一个不存在的卡片，也不能点返回");
});

test("a different raid sub-page goes back home before clicking the card", async () => {
  const harness = navHarness();
  harness.add("#bloc-root", "bloc-root");
  // 再点一次侧栏「活动」＝重进活动页，游戏把子页重置成 home，卡片才长出来。
  harness.add("#nav-raid", "nav", () => {
    harness.remove("#bloc-root");
    harness.add('[data-raid-page="candy"]', "candy-card", () => {
      harness.add("#candy-root", "candy-root");
    });
  });

  const result = await harness.gotoRaidPage('[data-raid-page="candy"]', "#candy-root", "糖果工厂页");
  assert.equal(result?.name, "candy-root");
  assert.deepEqual(harness.clicks, ["回到活动首页", "糖果工厂页"], "先把子页重置回首页，再点卡片");
});

test("from the raid home the card is clicked straight away", async () => {
  const harness = navHarness();
  harness.add("#nav-raid", "nav", () => { throw new Error("首页上不该再点一次活动入口"); });
  harness.add('[data-raid-page="candy"]', "candy-card", () => {
    harness.add("#candy-root", "candy-root");
  });

  const result = await harness.gotoRaidPage('[data-raid-page="candy"]', "#candy-root", "糖果工厂页");
  assert.equal(result?.name, "candy-root");
  assert.deepEqual(harness.clicks, ["糖果工厂页"], "卡片在首页，直接点，别多点一下");
});

test("an optional raid page returns null instead of throwing when it is locked", async () => {
  const harness = navHarness();
  harness.add("#nav-raid", "nav", () => {
    harness.remove("#nav-raid");
  });

  const result = await harness.gotoRaidPage('[data-raid-page="bloc"]', "#bloc-root", "宝可方块页", { optional: true });
  assert.equal(result, null, "没解锁就是 null，别把诊断日志刷满");
});

test("a required raid page still throws when it never shows up", async () => {
  const harness = navHarness();
  await assert.rejects(
    () => harness.gotoRaidPage('[data-raid-page="candy"]', "#candy-root", "糖果工厂页"),
    /等待糖果工厂页超时/,
    "真出错还是要报，别把失败吞掉",
  );
});

// 会话记录不是「任务还在跑」的证据。老代码不看时间也不去重，一条几天前的记录
// 每次刷新都喊「上次有未结束的推图任务」——用户明明早打完了。
function sessionHarness({ session, settings = {}, mode = "idle" }) {
  const logs = [];
  const notes = [];
  const store = { "pca.session.v1": session == null ? null : JSON.stringify(session) };
  const localStorage = {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = value; },
  };
  const runtime = { resumeOffered: false, mode };
  const source = block("  const SESSION_STALE", "  function init() {");
  const api = new Function(`
    const SESSION_KEY = "pca.session.v1";
    const localStorage = arguments[0];
    const runtime = arguments[1];
    const settings = arguments[2];
    const logs = arguments[3];
    const notes = arguments[4];
    const log = (message) => logs.push(message);
    const notifyUser = (title, body) => notes.push(title + "|" + body);
    ${source}
    return { offerResume, readSession };
  `)(localStorage, runtime, settings, logs, notes);
  return { ...api, logs, notes, runtime, store };
}

const freshPush = { mode: "push", running: true, at: Date.now() - 60_000 };
const stalePush = { mode: "push", running: true, at: Date.now() - 6 * 60 * 60_000 };

test("a stale session is cleared instead of nagging about a task that is long done", () => {
  const harness = sessionHarness({ session: stalePush, settings: { autoResume: false } });
  harness.offerResume();
  assert.deepEqual(harness.logs, [], "几小时前的记录不该再提示");
  assert.deepEqual(harness.notes, []);
  const left = harness.readSession();
  assert.equal(left.running, false, "过期记录要顺手抹掉，别留在那儿天天喊");
  assert.equal(left.mode, "idle");
});

test("a fresh session is still offered when auto resume is off", () => {
  const harness = sessionHarness({ session: freshPush, settings: { autoResume: false, autoReloadUpdate: false } });
  harness.offerResume();
  assert.equal(harness.logs.length, 1);
  assert.match(harness.logs[0], /检测到上次未结束的推图任务/);
  assert.equal(harness.readSession().running, true, "新记录别动，用户还没决定");
});

test("the offer is not repeated and stays quiet when auto resume handles it", () => {
  const off = sessionHarness({ session: freshPush, settings: { autoResume: false, autoReloadUpdate: false } });
  off.offerResume();
  off.offerResume();
  assert.equal(off.logs.length, 1, "一页只喊一次");

  const auto = sessionHarness({ session: freshPush, settings: { autoResume: true, autoReloadUpdate: true } });
  auto.offerResume();
  assert.deepEqual(auto.logs, [], "开了自动回场就交给自动那条路，别重复喊");
});

test("an idle or already-running panel does not offer anything", () => {
  const idleRecord = sessionHarness({ session: { mode: "idle", running: false, at: Date.now() } });
  idleRecord.offerResume();
  assert.deepEqual(idleRecord.logs, []);

  const busy = sessionHarness({ session: freshPush, settings: { autoResume: false }, mode: "push" });
  busy.offerResume();
  assert.deepEqual(busy.logs, [], "已经在跑就别再问一次");
});

// 三次没认出页面 = 当天放弃。放弃之后如果用户还想再试，得有个手动开关，
// 不然只能干等明天（导航 bug 就是这么把一整天浪费掉的）。
test("re-ticking a daily item clears the give-up record for today", () => {
  assert.ok(template.includes("const DAILY_RETRY_KEYS = {"), "must map the checkbox to its give-up field");
  for (const [setting, field] of [["autoCandy", "candySkipDay"], ["autoBloc", "blocSkipDay"], ["autoUnderground", "ugSkipDay"]]) {
    assert.ok(new RegExp(`${setting}: \\{ skip: "${field}"`).test(template), `${setting} → ${field}`);
  }
  assert.ok(template.includes("if (retry && event.target.checked && settings[retry.skip] === ugParisDay()) {"),
    "only when the user turns it back on and today is already given up");
  assert.ok(template.includes("runtime.autoFails[retry.key] = 0;"), "the failure counter has to reset too");
  assert.ok(template.includes("autoSetReady(retry.key, 0);"), "and the next attempt must be allowed right away");
});
