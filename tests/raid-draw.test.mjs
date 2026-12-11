import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

// 真机 2026-12-11 07:12：助手停在宝可方块页，日志一行
//   「检查每日团体战：等待每日团体战抽取超时」
// 随后推图被按成「暂停」—— 同一段里别的分支都有兜底，只有「抽取后等团体战卡」那条漏了。
// 团体战是每天一次的软任务：抽取要服务器确认（离线时点不动），横幅也可能开在侧边面板，
// 两种都只该推迟五分钟，绝不把主线按成暂停。
const source = fs.readFileSync(new URL('../dist/pokecatch-assistant.user.js', import.meta.url), 'utf8');

function block(name) {
  let at = source.indexOf('function ' + name + '(');
  assert.ok(at > 0, '找不到 ' + name);
  if (source.slice(at - 6, at) === 'async ') at -= 6;
  let paren = 0;
  let pi = source.indexOf('(', at);
  for (; pi < source.length; pi += 1) {
    if (source[pi] === '(') paren += 1;
    else if (source[pi] === ')') { paren -= 1; if (!paren) break; }
  }
  let depth = 0;
  let i = source.indexOf('{', pi);
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') { depth -= 1; if (!depth) break; }
  }
  return source.slice(at, i + 1);
}

const raid = block('prioritizeDailyRaid');

test('抽取后的等待在 try 里，超时只推迟五分钟', () => {
  const at = raid.indexOf('if (entry.type === "draw")');
  assert.ok(at > 0, '找不到 draw 分支');
  const branch = raid.slice(at, raid.indexOf('const raidPage', at));
  assert.match(branch, /try \{/, 'draw 分支必须有 try');
  assert.ok(branch.indexOf('try {') < branch.indexOf('await pacedClick'), '点抽取也在 try 里');
  assert.ok(branch.indexOf('try {') < branch.indexOf('await waitFor'), '等待也在 try 里');
  assert.match(branch, /\} catch \{/);
  assert.match(branch, /deferDailyRaidCheck\(/, '超时走推迟，不是往外抛');
  assert.match(branch, /return;/, '推迟后直接收工，不继续往下走');
  assert.match(branch, /抽取后没看到团体战卡/);
});

test('抽取后的等待在整个文档里找，不只在 #raid-root 里', () => {
  const at = raid.indexOf('if (entry.type === "draw")');
  const branch = raid.slice(at, raid.indexOf('const raidPage', at));
  assert.match(branch, /document\.querySelector\("\[data-raid-page=/, '横幅可能开在侧边面板');
  assert.equal(/root\.querySelector\("\[data-raid-page=/.test(branch), false, '不再只盯冒险屏');
});

test('#raid-root 还没渲染出来时也只推迟', () => {
  const at = raid.indexOf('let root = null;');
  assert.ok(at > 0, 'raid-root 等待应改成先声明再 try');
  const head = raid.slice(at, raid.indexOf('let entry;', at));
  assert.match(head, /try \{/);
  assert.match(head, /await waitFor\(\(\) => document\.querySelector\("#raid-root"\)/);
  assert.match(head, /\} catch \{/);
  assert.match(head, /deferDailyRaidCheck\(/);
  assert.match(head, /每日团体战页还没渲染完/);
});

test('整段团体战检查里，往外抛的等待只剩「开打」那一步（它由调用方统一推迟）', () => {
  // launchDailyRaid 内部抛错由调用方的 try/catch 接住 → deferDailyRaidCheck。
  const launch = block('launchDailyRaid');
  assert.match(raid, /try \{\s*await launchDailyRaid\(root, region\);/, '调用方必须兜住');
  assert.match(raid, /每日团体战没开起来/);
  assert.ok(launch.includes('await waitFor('), '开打那步照旧会抛');
});
