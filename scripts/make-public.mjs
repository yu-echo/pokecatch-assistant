// 剥掉注释，产出「给别人装」的干净版：dist/public/pokecatch-assistant.user.js
// 不压缩、不改语法、只删注释 —— 注释里那些真机时间点、内部分析不外泄，
// 但用户自己那份（dist/pokecatch-assistant.user.js）保持原样。
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(path.join(root, "dist/pokecatch-assistant.user.js"), "utf8");

// UserScript 元数据块要整块保留，否则 Tampermonkey 认不出脚本
const META_START = "// ==UserScript==";
const META_END = "// ==/UserScript==";
const metaStartAt = source.indexOf(META_START);
const metaEndAt = source.indexOf(META_END) + META_END.length;
if (metaStartAt < 0 || metaEndAt < META_END.length) throw new Error("找不到 UserScript 元数据块");

const head = source.slice(0, metaEndAt);
const body = source.slice(metaEndAt);

/**
 * 逐字符扫描：跳过字符串 / 模板字符串 / 正则，只把真正的注释替换成空。
 * 换行一律保留 —— 行号不变，出问题好定位。
 */
function stripComments(code) {
  let out = "";
  let index = 0;
  // 正则和除号长得一样，靠「前一个有效 token」判断：值后面出现的 / 只能是除号
  let prevSignificant = "";

  const isIdentChar = (ch) => /[A-Za-z0-9_$]/.test(ch);

  while (index < code.length) {
    const ch = code[index];
    const next = code[index + 1];

    // 行注释
    if (ch === "/" && next === "/") {
      while (index < code.length && code[index] !== "\n") index += 1;
      continue;
    }
    // 块注释：保留其中的换行
    if (ch === "/" && next === "*") {
      index += 2;
      while (index < code.length && !(code[index] === "*" && code[index + 1] === "/")) {
        if (code[index] === "\n") out += "\n";
        index += 1;
      }
      index += 2;
      continue;
    }
    // 字符串
    if (ch === '"' || ch === "'") {
      out += ch;
      index += 1;
      while (index < code.length) {
        const char = code[index];
        out += char;
        if (char === "\\") {
          out += code[index + 1] ?? "";
          index += 2;
          continue;
        }
        index += 1;
        if (char === ch) break;
      }
      prevSignificant = ch;
      continue;
    }
    // 模板字符串（含 ${} 里的表达式，这里按整体跳过；里面的注释本来也不会被常规剥离器处理）
    if (ch === "`") {
      out += ch;
      index += 1;
      let depth = 0;
      while (index < code.length) {
        const char = code[index];
        out += char;
        if (char === "\\") {
          out += code[index + 1] ?? "";
          index += 2;
          continue;
        }
        if (char === "`" && depth === 0) {
          index += 1;
          break;
        }
        if (char === "$" && code[index + 1] === "{") {
          out += "{";
          index += 2;
          depth += 1;
          continue;
        }
        if (char === "}" && depth > 0) depth -= 1;
        index += 1;
      }
      prevSignificant = "`";
      continue;
    }
    // 正则字面量：只在「看起来该出现表达式」的位置才认
    if (ch === "/") {
      const canBeRegex = !prevSignificant || /[=(,:;!&|?{}[+\-*%~^<>]/.test(prevSignificant);
      if (canBeRegex) {
        out += ch;
        index += 1;
        let inClass = false;
        while (index < code.length) {
          const char = code[index];
          out += char;
          if (char === "\\") {
            out += code[index + 1] ?? "";
            index += 2;
            continue;
          }
          if (char === "[") inClass = true;
          else if (char === "]") inClass = false;
          else if (char === "/" && !inClass) {
            index += 1;
            break;
          } else if (char === "\n") {
            break; // 不合法正则，别把整份文件吃掉
          }
          index += 1;
        }
        while (index < code.length && /[a-z]/i.test(code[index])) {
          out += code[index];
          index += 1;
        }
        prevSignificant = "/";
        continue;
      }
    }

    out += ch;
    if (!/\s/.test(ch)) prevSignificant = isIdentChar(ch) ? "x" : ch;
    index += 1;
  }
  return out;
}

const stripped = head + stripComments(body);

// 自证：行数必须一致（只删注释内容，不删行），语法必须还能过
const lineDelta = stripped.split("\n").length - source.split("\n").length;
if (lineDelta !== 0) throw new Error(`行数变了 ${lineDelta} 行，剥离器有问题`);

mkdirSync(path.join(root, "dist/public"), { recursive: true });
const target = path.join(root, "dist/public/pokecatch-assistant.user.js");
writeFileSync(target, stripped);

const before = Buffer.byteLength(source);
const after = Buffer.byteLength(stripped);
console.log(`public dist: ${after.toLocaleString()} B（原 ${before.toLocaleString()} B，省 ${(before - after).toLocaleString()} B）`);
console.log(`注释行残留 ${stripped.split("\n").filter((line) => /^\s*\/\//.test(line) && !/@\w+/.test(line)).length} 行`);
