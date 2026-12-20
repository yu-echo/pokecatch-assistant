import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// 真机 2026-12-20 15:40:41（收集模式，甲虫徽章 ⇄ 巨人洞窟 反复换队）：
//   「规划缺失图鉴：找不到将烈焰猴加入队伍的拖放位置」→ diagnostic 安全暂停 6 小时。
// 现场日志：换队前队伍 6 只全是上一套的；6 个槽位全满但目标里还有「烈焰猴」没进队。
// 现在 configurePreset 加人时：没有空槽就找队里不在目标名单的那只，直接把卡拖到它的槽位上
// （游戏 x() 里「电脑 → 已有槽位」= 替换，旧成员回电脑），不再干等到 null 就抛错。
// 另外移除阶段每轮重新读存档，不拿快照，槽位没画出来时也交给这里的替换兜底。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

function extractFunction(name) {
  const signature = `function ${name}(`;
  const start = template.indexOf(signature);
  assert.notEqual(start, -1, `missing function ${name}`);
  const parenStart = template.indexOf("(", start);
  let depth = 0;
  let bodyStart = -1;
  for (let index = parenStart; index < template.length; index += 1) {
    if (template[index] === "(") depth += 1;
    if (template[index] === ")" && --depth === 0) { bodyStart = template.indexOf("{", index); break; }
  }
  const head = template.lastIndexOf("async", start);
  const prefix = head !== -1 && head >= start - 8 && /^\s*$/.test(template.slice(head + 5, start)) ? "async " : "";
  let braces = 0;
  for (let index = bodyStart; index < template.length; index += 1) {
    if (template[index] === "{") braces += 1;
    if (template[index] === "}") braces -= 1;
    if (braces === 0) return prefix + template.slice(start, index + 1);
  }
  throw new Error(`unterminated function ${name}`);
}

const NAMES = {
  445: "烈咬陆鲨", 73: "毒刺水母", 405: "伦琴猫", 154: "大竺葵", 55: "哥达鸭", 392: "烈焰猴",
  130: "暴鲤龙", 143: "卡比兽", 289: "请假王", 426: "随风球", 448: "路卡利欧", 495: "君主蛇",
};

function teamWorld({ injectExtraOnAdd = -1 } = {}) {
  const calls = [];
  const logs = [];
  const save = {
    mons: Object.keys(NAMES).map((id) => ({ uid: `u${id}`, id: Number(id), level: 100 })),
    team: ["u130", "u143", "u289", "u426", "u448", "u495"],
    teamSets: { on: 4, list: [null, null, null, null, ["u130", "u143", "u289", "u426", "u448", "u495"]] },
  };
  const wanted = ["u445", "u73", "u405", "u154", "u55", "u392"]; // 最后一个是烈焰猴
  const slots = [];
  const sync = () => {
    slots.length = 0;
    for (let index = 0; index < 6; index += 1) {
      const uid = save.team[index];
      if (uid) {
        slots.push({
          kind: "filled", uid,
          classList: { contains: (name) => name === "filled" },
          dataset: { teamUid: uid, uid },
          getBoundingClientRect: () => ({ left: index * 100, top: 0, width: 90, height: 120 }),
        });
      } else {
        slots.push({
          kind: "empty",
          classList: { contains: (name) => name === "empty" },
          dataset: {},
          getBoundingClientRect: () => ({ left: index * 100, top: 0, width: 90, height: 120 }),
        });
      }
    }
  };
  sync();
  const card = (uid) => ({ dataset: { uid }, getBoundingClientRect: () => ({ left: 0, top: 400, width: 60, height: 60 }) });
  const pcGrid = { kind: "pc", getBoundingClientRect: () => ({ left: 0, top: 300, width: 1000, height: 500 }) };
  let addedCount = 0;
  const drop = (source, destination, label) => {
    calls.push(label);
    const uid = source.dataset.uid;
    if (destination === pcGrid) {
      save.team = save.team.filter((item) => item !== uid);
      sync();
      return;
    }
    if (destination.kind === "empty") {
      const index = slots.indexOf(destination);
      if (save.team.length === index) save.team.push(uid);
      else save.team.splice(index, 0, uid);
      addedCount += 1;
      // 模拟真机：加第 5 只时游戏/页面把一只多余成员塞回了满槽（旧代码就是在这里之后找不到空槽）
      if (injectExtraOnAdd === addedCount) save.team = [...save.team.slice(0, 5).filter((item) => item !== uid), uid, "u130"].slice(0, 6);
      sync();
      return;
    }
    if (destination.kind === "filled") {
      const index = slots.indexOf(destination);
      save.team[index] = uid;
      sync();
    }
  };
  const search = { value: "", dispatchEvent: () => {} };
  const preset = { id: "preset4" };
  const document = {
    querySelector: (selector) => {
      if (selector === "#team-sets [data-set=\"4\"]") return preset;
      if (selector === "#pc-evo.on" || selector === "#pc-shiny.on") return null;
      if (selector === "#pc-search") return search;
      if (selector === "#pc-grid") return pcGrid;
      const cell = /^#pc-grid \.pc-cell\[data-uid="(.+)"\]$/.exec(selector);
      if (cell) return card(cell[1]);
      if (selector === "#team-slots .slot.empty") return slots.find((slot) => slot.kind === "empty") || null;
      const slotMatch = /^#team-slots \[data-team-uid="(.+)"\]$/.exec(selector);
      if (slotMatch) return slots.find((slot) => slot.kind === "filled" && slot.uid === slotMatch[1]) || null;
      return null;
    },
    querySelectorAll: (selector) => {
      if (selector === "#team-slots .slot.filled[data-team-uid]") return slots.filter((slot) => slot.kind === "filled");
      return [];
    },
  };
  return { save, wanted, document, drop, calls, logs, sync };
}

function loadConfigure(world) {
  const deps = {
    readSave: () => world.save,
    openScreen: async () => {},
    waitFor: async (getter, { label = "页面状态" } = {}) => {
      for (let tries = 0; tries < 30; tries += 1) {
        const value = getter();
        if (value) return value;
        await Promise.resolve();
      }
      throw new Error(`等待${label}超时`);
    },
    pacedClick: async () => true,
    jitter: async () => {},
    dragPokemon: async (source, destination, label) => {
      if (!source || !destination) throw new Error(`找不到${label}的拖放位置`);
      world.drop(source, destination, label);
    },
    log: (message) => world.logs.push(message),
    species: (id) => ({ n: NAMES[id] || String(id) }),
    pcSearchTerm: () => "x",
    CSS: { escape: (value) => value },
    teamMembersConflict: () => false,
    availableTeamCandidates: () => [],
    combinedStatValue: () => 0,
    document: world.document,
  };
  const body = `${["legalizePresetTeam", "configurePreset"].map(extractFunction).join("\n")}
    return configurePreset;`;
  const names = Object.keys(deps);
  return new Function(...names, body)(...names.map((name) => deps[name]));
}

test("六个槽全满、目标最后一只还没进队：把多余成员直接换下，而不是抛错卡死", async () => {
  const world = teamWorld({ injectExtraOnAdd: 5 });
  const configurePreset = loadConfigure(world);
  const result = await configurePreset(4, world.wanted);
  assert.equal(result.uids.includes("u392"), true, "烈焰猴必须进队");
  assert.deepEqual(result.uids.slice().sort(), world.wanted.slice().sort(), "最终就是目标那 6 只");
  assert.ok(world.logs.some((line) => line.includes("直接换下")), "换下谁要写日志");
  assert.ok(world.calls.some((label) => label === "将烈焰猴加入队伍"));
});

test("队伍满了但里面全是目标成员、目标仍缺一只：报错里写清楚队伍已满和现有人选", async () => {
  // 目标 7 只（比槽位多一只）：前 6 只已经在队里，第 7 只 u999 既没有空槽，队里也没有「不在目标名单」的多余成员
  // —— 这时不能瞎拖（会把已经在队的目标换掉），应抛出带「队伍已满：现有人选」的错误，不无限循环。
  const world = teamWorld();
  world.save.mons.push({ uid: "u999", id: 495, level: 100 });
  world.save.team = ["u445", "u73", "u405", "u154", "u55", "u495"];
  world.wanted.splice(0, world.wanted.length, "u445", "u73", "u405", "u154", "u55", "u495", "u999");
  world.sync(); // 改了 save.team 之后要让假 DOM 的槽位跟上，否则槽位还是旧队伍
  const configurePreset = loadConfigure(world);
  await assert.rejects(
    () => configurePreset(4, world.wanted),
    /找不到将君主蛇加入队伍的拖放位置（队伍已满：烈咬陆鲨、毒刺水母、伦琴猫、大竺葵、哥达鸭、君主蛇）/,
  );
  assert.equal(world.calls.includes("将君主蛇加入队伍"), false, "没位置时不能乱拖");
});

test("配队失败不再把整条收集流程安全暂停：记红字、清目标、90 秒后重试（界面没就绪照旧不记）", async () => {
  assert.match(template, /const COLLECTION_TEAM_RETRY_MS = 90_000;/, "重试间隔");
  assert.ok(template.includes('await exclusive("规划缺失图鉴"') && template.includes('"规划缺失图鉴");'), "收集换队走 applyCollectionTeam");
  assert.ok(template.includes('"返回目标章节");'), "返回目标章节的换队也走同一套软失败");
  assert.ok(template.includes("if (runtime.collectionTeamRetryAt) {"), "collectTick 开头要认这个重试时间");

  const make = (apply) => {
    const runtime = { target: "dex:392", targetPlan: { speciesId: 392 }, teamPlan: { mons: [1] }, teamStatus: "推荐完成：烈焰猴", paused: false };
    const logs = [];
    let renders = 0;
    const deps = {
      COLLECTION_TEAM_RETRY_MS: 90_000,
      runtime,
      log: (message, level) => logs.push({ message, level: level || "info" }),
      renderStatus: () => { renders += 1; },
      applyRecommendedTeam: apply,
    };
    const body = `${extractFunction("deferCollectionTeamRetry")}
      ${extractFunction("applyCollectionTeam")}
      return { deferCollectionTeamRetry, applyCollectionTeam };`;
    const api = new Function(...Object.keys(deps), body)(...Object.values(deps));
    return { api, runtime, logs, renders: () => renders };
  };

  const before = Date.now();
  const failed = make(async () => { throw new Error("找不到将烈焰猴加入队伍的拖放位置（队伍已满：暴鲤龙、卡比兽）"); });
  const ok = await failed.api.applyCollectionTeam({ mons: [] }, "烈焰猴", "规划缺失图鉴");
  assert.equal(ok, false);
  assert.equal(failed.runtime.paused, false, "绝不能安全暂停");
  assert.equal(failed.runtime.target, null);
  assert.equal(failed.runtime.targetPlan, null);
  assert.equal(failed.runtime.teamPlan, null);
  assert.equal(failed.runtime.teamStatus, "配队未完成，稍后自动重试");
  assert.ok(failed.runtime.collectionTeamRetryAt >= before + 90_000 && failed.runtime.collectionTeamRetryAt <= Date.now() + 90_000);
  assert.equal(failed.logs.length, 1);
  assert.equal(failed.logs[0].level, "error");
  assert.match(failed.logs[0].message, /^规划缺失图鉴：找不到将烈焰猴加入队伍的拖放位置（队伍已满：暴鲤龙、卡比兽），90 秒后重新规划$/);
  assert.equal(failed.renders(), 1);

  const notReady = make(async () => { throw Object.assign(new Error("界面还没就绪"), { uiNotReady: true }); });
  await assert.rejects(() => notReady.api.applyCollectionTeam({ mons: [] }, "烈焰猴", "规划缺失图鉴"), /界面还没就绪/);
  assert.equal(notReady.runtime.collectionTeamRetryAt, undefined, "界面没就绪不算配队失败");
  assert.equal(notReady.logs.length, 0);
  assert.equal(notReady.runtime.target, "dex:392");

  const passed = make(async () => {});
  assert.equal(await passed.api.applyCollectionTeam({ mons: [] }, "烈焰猴", "规划缺失图鉴"), true);
  assert.equal(passed.runtime.target, "dex:392");
  assert.equal(passed.runtime.collectionTeamRetryAt, undefined);
  assert.equal(passed.logs.length, 0);
});
