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

// 用户纠正过一件事：打不过不等于白打。游戏里每击倒一只敌人都给全队经验
// （Hn 里 XP_WINS_PER_LEVEL=15，训练家/道馆 ×1.5，联盟 ×2.0~2.4），
// 所以"在联盟里反复撞"本身就是最快的练级方式之一。
// 这条结论决定了日志该说"在练级"还是"卡住了"，钉住它。
test("the assistant reports levelling progress instead of pretending the team is stuck", () => {
  const source = block("  function teamLevelTotal(save) {", "  async function pushTick(save) {");
  const api = new Function("regionLevelCap", `${source}\nreturn { teamLevelTotal, teamLevelNote, teamBelowCap };`)(() => 100);

  const save = {
    teamSets: { list: [[], [], [], [], [1, 2, 3]] },
    mons: [{ uid: 1, level: 78 }, { uid: 2, level: 77 }, { uid: 3, level: 80 }],
  };
  assert.equal(api.teamLevelTotal(save), 235, "总等级按第五队的成员累加");
  // 不在第五队里的不算。
  save.mons.push({ uid: 4, level: 100 });
  assert.equal(api.teamLevelTotal(save), 235);

  // 升级才报，没升 / 降级都不吭声。
  assert.equal(api.teamLevelNote(0, 235), "", "第一次见到队伍不该报进度");
  assert.equal(api.teamLevelNote(235, 235), "");
  assert.equal(api.teamLevelNote(235, 232), "");
  assert.equal(api.teamLevelNote(235, 241), "队伍练了 +6 级（全队合计 Lv.241），这一章还没过 —— 接着打还会继续涨经验");

  // 「还能不能练」的判据：有没顶到上限的就有经验吃；全员顶上限才是真卡住。
  const plan = [{ level: 78 }, { level: 100 }, { level: 100 }];
  assert.deepEqual(api.teamBelowCap(save, plan), { cap: 100, size: 3, below: 1 });
  assert.deepEqual(api.teamBelowCap(save, [{ level: 100 }, { level: 100 }]), { cap: 100, size: 2, below: 0 });
  // 空阵容不能算"卡住"（没有 below 就没有红字），也不能抛。
  assert.deepEqual(api.teamBelowCap(save, []), { cap: 100, size: 0, below: 0 });
  assert.deepEqual(api.teamBelowCap(save, [null, { level: 99 }]), { cap: 100, size: 1, below: 1 });
});

// 红字只留给"真卡住"：全员顶到上限、再打 0 经验。
// 之前每一轮重试都刷两条红字（"模拟失败" + "未应用"），看着像助手崩了。
test("a team that can still grow is reported as info, not as an error", () => {
  const apply = block("  async function applyRecommendedTeam(", "  let syntheticPointerId");
  assert.ok(apply.includes("const capInfo = save ? teamBelowCap(save, plan.mons) : null;"), "computed from the recommended team");
  assert.ok(apply.includes("const growing = Boolean(capInfo && capInfo.below > 0);"), "growing means someone is still under the cap");
  assert.ok(apply.includes('log(result, plan.simulation.clear || growing ? "info" : "error");'), "a failing sim on a growing team is not red");
  assert.ok(apply.includes('log(runtime.teamStatus, growing ? "info" : "error");'), "nor is the 未应用 status line");
  assert.ok(apply.includes("只没到本地区上限 Lv."), "and it says how many are still under the cap");
  // 没有存档读不到等级时不能崩，只能保守当"卡住"（红字）。
  assert.ok(apply.includes("const capInfo = save ? teamBelowCap(save, plan.mons) : null;"), "the save may be null");
});

test("the dead-end log says the team is still growing, not that it is stuck", () => {
  const tick = block("  async function pushTick(save) {", "  async function collectionUnlockTick");
  // 联盟章节要说清经验倍率 —— 那正是"接着撞"值得的理由。
  assert.ok(tick.includes("联盟训练家的经验是普通路的 2~2.4 倍"), "league attempts are the best exp, say so");
  assert.ok(tick.includes('const league = Boolean(chapter(frontier)?.league);'), "detected from the chapter data");
  // 只有全员顶到上限才算真卡住（红字），还有人在长个儿就按普通信息记。
  assert.ok(tick.includes('below ? "info" : "error"'), "a growing team is not an error");
  // 升级那一刻要主动报一句，别让人对着静止的日志以为死了。
  // 但只有**同一套人**、纯粹涨级才报：换队会把等级差算成「练了 +54 级」（真机 2026-12-04 23:00）。
  assert.ok(tick.includes("const sameTeam = runtime.teamMembers === teamMembers;"), "a swapped team is not levelling");
  assert.ok(
    tick.includes("const note = wasFailing && sameTeam ? teamLevelNote(runtime.teamLevel, teamLevel) : \"\";"),
    "level-ups are announced while failing, and only for the same roster",
  );
  assert.ok(tick.includes("if (note) log(note);"), "and actually logged");
  // 单次涨超过 6 级（一队六只各涨一级的上限）只能是换队或重算，不报。
  const note = block("  function teamLevelNote(previous, current) {", "  // 「打不过 ≠ 白打」的判据");
  assert.ok(note.includes("if (delta > 6) return \"\";"), "a jump bigger than a full team's level-up is not levelling");
});

// 这些数字是游戏包里的常量，改动前先确认游戏真的变了。
// 包路径不写死：从 package.json 的 build 命令里取当前基线（写死 6cf4932077 的话，
// CI 里没有那个被 gitignore 的旧包，测试直接 ENOENT，还会一直对着三年前的数据自证）。
test("exp constants in the game bundle match what the assistant claims", () => {
  const buildCommand = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts.build;
  const bundlePath = path.join(root, buildCommand.match(/(\S*app\.[^.\s/]+\.js)/)[1]);
  assert.ok(fs.existsSync(bundlePath), `缺游戏包 ${bundlePath}，先跑 node scripts/fetch-build.mjs`);
  const bundle = fs.readFileSync(bundlePath, "utf8");
  assert.ok(bundle.includes("XP_WINS_PER_LEVEL:15"), "15 KOs per level");
  assert.ok(bundle.includes("XP_ACTIVE_BONUS:1.1"), "the mon that lands the hit gets +10%");
  // 联盟训练家的经验倍率：关都 2.4 / 城都 2.2 / 丰缘·神奥·合众 2.0 / 卡洛斯 1.5。
  // 卡洛斯不是漏了 —— 包里就是 1.5（和普通训练家持平），所以这里不再一律要求 ≥2。
  const league = /LEAGUE_TRAINERS:\{[^}]*xp:\{([^}]*)\}/.exec(bundle);
  assert.ok(league, "LEAGUE_TRAINERS.xp not found");
  for (const entry of league[1].split(",")) {
    const [region, raw] = entry.split(":");
    const value = Number(raw);
    assert.ok(value >= 1.5, `league exp multiplier ${entry} must stay above the 1.5 trainer bonus`);
    if (region !== "kalos") assert.ok(value >= 2, `${region} league exp should stay at 2.0 or more`);
  }
  // 顶到等级上限的拿 0 经验 —— 这是"全队顶上限就别打了"的依据。
  assert.ok(bundle.includes("capped:"), "the cap check exists");
});
