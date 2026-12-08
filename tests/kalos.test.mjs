import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const source = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");
const marker = "const DATA = ";
const start = source.indexOf(marker) + marker.length;
const data = JSON.parse(source.slice(start, source.indexOf(";", start)));

// 卡洛斯（Kalos）是 2026-12-08 新包 bd2af65dff 加的地区：dex 650–721、章节 84–101（18 章）。
// 下面这些断言盯的是「助手有没有把它当一等公民」——漏一处就会出现「推图跳到第 84 章却按关都算」。
test("Kalos is wired into every region list, not just present in the data", () => {
  assert.match(source, /const REGION_ORDER = \["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"\];/);
  // 批量保重复选框的默认值跟着 REGION_ORDER 走（加地区只改一处）
  assert.ok(source.includes("duplicateKeepRegions: [...REGION_ORDER],"));
  // 主宠归属白名单也读同一份清单
  assert.ok(source.includes("return REGION_ORDER.includes(mon?.reg) ? mon.reg : \"kanto\";"));
  // 面板里两处地区勾选框都由 REGION_ORDER 生成，不再各写一份写死的数组
  assert.equal((source.match(/REGION_ORDER\.map\(\(key\)=>\[key,t\(key\)\]\)/g) || []).length, 2);
  assert.equal(source.includes('["kanto",t("kanto")]'), false, "地区勾选框不能再用写死数组");
  // 中英文地区名都有
  assert.ok(source.includes('kalos: "卡洛斯"'));
  assert.ok(source.includes('kalos: "Kalos"'));
});

test("every Kalos chapter has a guide row, so the panel never falls back to nothing", () => {
  const kalos = data.chapters.filter((item) => item.region === "kalos");
  assert.equal(kalos.length, 18);
  assert.equal(kalos[0].index, 84);
  assert.equal(kalos.at(-1).index, 101);

  const guideStart = source.indexOf("kalos: {\n      starter:");
  assert.ok(guideStart > 0, "GUIDE_TEAMS.kalos missing");
  const guide = source.slice(guideStart, source.indexOf("\n  const COLLECTION_LEVEL_WEIGHT", guideStart));
  const rows = [...guide.matchAll(/c:\[(\d+),(\d+)\],lv:(\d+)/g)].map((match) => ({
    from: Number(match[1]),
    to: Number(match[2]),
    lv: Number(match[3]),
  }));
  assert.ok(rows.length >= 7, "卡洛斯至少要有 7 关阵容");
  for (const chapter of kalos) {
    const covered = rows.some((row) => chapter.index >= row.from && chapter.index <= row.to);
    assert.ok(covered, `第 ${chapter.index} 章（${chapter.name}）没有对应攻略档位`);
  }
  // 参考等级不许超过该章节的 badge 上限
  for (const row of rows) {
    let cap = 0;
    for (let index = row.from; index <= row.to; index += 1) cap = Math.max(cap, data.chapters[index].levelCap);
    assert.ok(row.lv <= cap, `${row.from}-${row.to} 的参考等级 ${row.lv} 超过上限 ${cap}`);
  }
});

test("Kalos legendaries and the champion badge land in the shipped data", () => {
  for (const id of [716, 717, 718, 719, 720, 721]) {
    assert.ok(data.specialZones.some((zone) => zone.id === id), `缺神兽区 #${id}`);
  }
  const champion = data.chapters[100];
  assert.equal(champion.boss.name, "卡露妮");
  assert.equal(champion.boss.badge, "Maître Kalos");
  // 八个道馆徽章 + 联盟冠军（冠军那章也带 gym 标记，所以按「非联盟」过滤）
  const gyms = data.chapters.filter((item) => item.region === "kalos" && item.gym && !item.league && item.boss?.badge);
  assert.deepEqual(gyms.map((item) => item.boss.badge), [
    "Coléoptère", "Mur", "Lutte", "Végétal", "Tension", "Nymphe", "Psychisme", "Iceberg",
  ]);
});
