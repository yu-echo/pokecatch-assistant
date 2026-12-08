import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 攻略文档是给人核对用的，脚本里那份 GUIDE_TEAMS 是给解析器用的。
// 两边一旦对不上，面板就会照着旧阵容走 —— 所以这里做双向绑定：
// 改文档不改代码，或改代码不改文档，都会在这里直接失败。
const built = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");
const doc = fs.readFileSync(new URL("../docs/攻略阵容.md", import.meta.url), "utf8");

function builtData() {
  const marker = "const DATA = ";
  const start = built.indexOf(marker) + marker.length;
  return JSON.parse(built.slice(start, built.indexOf(";", start)));
}

function builtGuideTeams() {
  const marker = "const GUIDE_TEAMS = ";
  const start = built.indexOf(marker) + marker.length;
  const open = built.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < built.length; index += 1) {
    if (built[index] === "{") depth += 1;
    if (built[index] === "}") {
      depth -= 1;
      if (depth === 0) return vm.runInThisContext(`(${built.slice(open, index + 1)})`);
    }
  }
  throw new Error("GUIDE_TEAMS 没找到收尾");
}

// 表格行形如：| 0-0 | 20 | 妙蛙草 / 地鼠 / 拉达 |；标题行和分隔行靠格式自然排除。
function parseDoc(text) {
  const regions = {};
  let region = null;
  let route = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const heading2 = line.match(/^##\s+.+?（([a-z]+)）$/);
    if (heading2) {
      region = heading2[1];
      route = null;
      regions[region] = regions[region] || {};
      continue;
    }
    if (/^##\s/.test(line)) {
      region = null;
      route = null;
      continue;
    }
    const heading3 = line.match(/^###\s+(草主|火主|水主)/);
    if (heading3) {
      if (!region) throw new Error(`路线标题出现在地区之外：${line}`);
      route = heading3[1];
      regions[region][route] = [];
      continue;
    }
    if (!region || !route) continue;
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length < 5) continue;
    const range = cells[1].match(/^(\d+)-(\d+)$/);
    if (!range || !/^\d+$/.test(cells[2])) continue;
    regions[region][route].push({
      c: [Number(range[1]), Number(range[2])],
      lv: Number(cells[2]),
      t: cells[3].split(" / ").map((name) => name.trim()).filter(Boolean),
    });
  }
  return regions;
}

test("攻略文档与脚本里的 GUIDE_TEAMS 逐行一致", () => {
  const fromDoc = parseDoc(doc);
  const fromCode = builtGuideTeams();

  assert.deepEqual(Object.keys(fromDoc).sort(), Object.keys(fromCode).sort(), "地区集合必须一致");

  for (const region of Object.keys(fromCode)) {
    const routes = Object.keys(fromCode[region]).filter((key) => key !== "starter");
    assert.deepEqual(Object.keys(fromDoc[region] || {}).sort(), [...routes].sort(), `${region} 的路线集合对不上`);

    for (const route of routes) {
      const docRows = fromDoc[region][route];
      const codeRows = fromCode[region][route];
      assert.equal(docRows.length, codeRows.length, `${region} · ${route} 行数对不上`);
      codeRows.forEach((row, index) => {
        assert.deepEqual(
          docRows[index],
          { c: row.c, lv: row.lv, t: row.t },
          `${region} · ${route} 第 ${index + 1} 行对不上（文档：${JSON.stringify(docRows[index])} / 代码：${JSON.stringify({ c: row.c, lv: row.lv, t: row.t })}）`,
        );
      });
    }
  }
});

test("文档里的阵容名字都能在图鉴里查到", () => {
  const fromDoc = parseDoc(doc);
  const names = new Set(Object.values(builtData().species).map((meta) => meta.n));
  const missing = [];
  for (const [region, routes] of Object.entries(fromDoc)) {
    for (const [route, rows] of Object.entries(routes)) {
      rows.forEach((row, index) => {
        for (const name of row.t) {
          if (!names.has(name)) missing.push(`${region} · ${route} 第 ${index + 1} 行：${name}`);
        }
      });
    }
  }
  assert.deepEqual(missing, [], "这些名字在 DATA.species 里查不到，写错就等于那条阵容静默失效");
});

test("文档覆盖的章节都归本地区，且每条路线从本地区第一章起步", () => {
  const fromDoc = parseDoc(doc);
  const chapters = builtData().chapters;
  const regionOf = (index) => chapters.find((item) => item.index === index)?.region;
  const problems = [];
  // 同一路线内同一章允许出现多套阵容（合众第 76 章就是两套备选），但参考等级必须一致，
  // 否则多半是复制粘贴忘了改等级 —— 这种错会让配队按错误等级去练级。
  // 跨路线不比：草主/火主/水主的终点等级本来就各自微调过。
  const levelByChapter = new Map();

  for (const [region, routes] of Object.entries(fromDoc)) {
    for (const [route, rows] of Object.entries(routes)) {
      for (const row of rows) {
        for (let index = row.c[0]; index <= row.c[1]; index += 1) {
          const actual = regionOf(index);
          if (actual && actual !== region) {
            problems.push(`${region} · ${route} 第 ${index} 章其实属于 ${actual}`);
          }
          const key = `${region}|${route}|${index}`;
          if (levelByChapter.has(key) && levelByChapter.get(key) !== row.lv) {
            problems.push(`${region} · ${route} 第 ${index} 章出现两个参考等级：${levelByChapter.get(key)} 与 ${row.lv}`);
          }
          levelByChapter.set(key, row.lv);
        }
      }
    }
  }

  assert.deepEqual(problems, []);
  for (const [region, routes] of Object.entries(fromDoc)) {
    const own = chapters.filter((item) => item.region === region).map((item) => item.index);
    const first = Math.min(...own);
    for (const [route, rows] of Object.entries(routes)) {
      assert.equal(rows[0].c[0], first, `${region} · ${route} 应该从第 ${first} 章起步`);
    }
  }
});
