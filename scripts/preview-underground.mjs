// 离线渲染台：用真实图鉴数据 + 构造存档跑一遍地下通道面板，产出 HTML 供截图检查。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");
const dist = fs.readFileSync(path.join(root, "dist/pokecatch-assistant.user.js"), "utf8");

const dataStart = dist.indexOf("const DATA = ") + "const DATA = ".length;
const dataEnd = dist.indexOf("\n", dataStart);
const DATA = JSON.parse(dist.slice(dataStart, dataEnd).replace(/;$/, ""));

const textStart = template.indexOf("  const TEXT = {");
const textEnd = template.indexOf("  const DEFAULT_SETTINGS = {");
const TEXT = new Function(`${template.slice(textStart, textEnd)}; return TEXT;`)();

const ugStart = template.indexOf("  const UG = {");
const ugEnd = template.indexOf("  function renderUndergroundPanel(");

const helpers = `
  function language() { return "zh"; }
  function t(key) { return TEXT.zh[key] || TEXT.en[key] || key; }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }
  function species(id) { return DATA.species[String(id)] || DATA.species[id] || null; }
  function typeEffect(attackType, defenderTypes) {
    const row = DATA.typeChart[attackType] || {};
    return (defenderTypes || []).reduce((value, type) => value * (row[type] ?? 1), 1);
  }
  function learnedMoves(meta, level, damagingOnly = true) {
    return (meta && meta.l || [])
      .filter(([learnLevel, key]) => learnLevel <= level && DATA.moves[key] && (!damagingOnly || DATA.moves[key][1] > 0))
      .map(([, key]) => ({ key, type: DATA.moves[key][0], power: DATA.moves[key][1] }));
  }
  function pensionMinutes(ms) {
    const minutes = Math.max(0, Math.round(ms / 60000));
    if (minutes < 60) return minutes + " 分钟";
    return Math.floor(minutes / 60) + " 小时 " + (minutes % 60) + " 分";
  }
`;

const settings = { ugFrom: 100, ugTo: 300 };
const scope = `${helpers}
  const settings = ${JSON.stringify(settings)};
  const DATA = ${JSON.stringify(DATA)};
  const TEXT = ${JSON.stringify(TEXT)};
  ${template.slice(ugStart, ugEnd)}
  return { ugPanelHtml, renderPanelHtml: null };`;

const api = new Function(scope)();

const now = Date.now();
const start = now - Math.round(3200 * 2800);
const save = {
  adv: { badges: ["Roche", "Forêt"], chapter: 40 },
  team: ["u1", "u2", "u3"],
  mons: [
    { uid: "u1", id: 149, level: 100 },      // 快龙 dragon/flying
    { uid: "u2", id: 260, level: 100 },      // 巨沼怪 water/ground
    { uid: "u3", id: 448, level: 98 },       // 路卡利欧 fighting/steel
    { uid: "u4", id: 445, level: 95 },       // 烈咬陆鲨 dragon/ground
    { uid: "u5", id: 6, level: 92 },         // 喷火龙 fire/flying
    { uid: "u6", id: 143, level: 88 },       // 卡比兽 normal
    { uid: "u7", id: 94, level: 80, shiny: true }, // 耿鬼 ghost/poison
    { uid: "u8", id: 212, level: 76 },       // 巨钳螳螂 bug/steel
    { uid: "u9", id: 3, level: 40 },         // 妙蛙花（等级不足，应被过滤）
  ],
  under: {
    day: "2026-12-01",
    sent: 3,
    extra: 1,
    best: 187,
    used: { u1: 1, u2: 1, u3: 1 },
    geodes: [2, 1, 0, 0],
    opened: [1, 0, 0, 0],
    slots: [
      {
        id: "a1", team: ["u1", "u2", "u3"], theme: "volcanic", from: 100, bay: 0,
        start: start, end: start + 7600 * 2800,
        res: { floors: 500, at: Array.from({ length: 501 }, (_, i) => Math.round(i * 15.2)) },
      },
      {
        id: "a2", team: ["u4", "u5", "u7"], theme: "crystal", from: 25, bay: 1,
        start: start - 1200 * 2800, end: now + 300 * 2800,
        res: { floors: 500, at: Array.from({ length: 501 }, (_, i) => Math.round(i * 15.2)) },
      },
    ],
  },
};

const panelHtml = api.ugPanelHtml(save);

const css = (() => {
  const marker = "style.textContent = `";
  const from = template.indexOf(marker);
  if (from < 0) return "";
  const start = from + marker.length;
  const end = template.indexOf("`;", start);
  return end > start ? template.slice(start, end) : "";
})();

const page = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8">
<title>地下通道面板预览</title>
<style>
  html,body{margin:0;background:#0d111c;font-family:"Microsoft YaHei",system-ui,sans-serif}
  body{display:flex;justify-content:center;padding:18px}
  #pca-panel{width:390px;background:#1a1f30;border:1px solid #2b3350;border-radius:10px;padding:8px;color:#dbe5ff}
  #pca-panel h4{margin:0 0 6px;font-size:13px;color:#8fb6ff}
  ${css}
</style></head><body><div id="pca-panel">${panelHtml}</div></body></html>`;

const out = path.join(root, "docs", ".preview-underground.html");
fs.writeFileSync(out, page, "utf8");
console.log("wrote", out, "bytes", Buffer.byteLength(page));
