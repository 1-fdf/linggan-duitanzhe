/**
 * PROTOTYPE — Prompt 调优实验台（Day 4-5，跑完即弃）
 *
 * 回答的问题：当前 Grill Prompt + 策略选择器在附录B场景下的追问质量是否达标。
 * 用法：
 *   node scratch/prompt-tuning/eval.js                 # 交互模式（fallback 问题）
 *   node scratch/prompt-tuning/eval.js --cloud          # 交互模式（粘贴 tuning 云函数返回的 question）
 *   node scratch/prompt-tuning/eval.js --auto           # 自动模式：脚本回答，验证机制
 *   node scratch/prompt-tuning/eval.js --scenario 5     # 只跑指定场景
 *   node scratch/prompt-tuning/eval.js --rounds 3       # 每场景轮数
 *   node scratch/prompt-tuning/eval.js --cloud --thinking high  # 深度思考组（对照实验B组）
 *   node scratch/prompt-tuning/eval.js --compare        # 对比 fast vs thinking-high 两组结果
 */
const readline = require('readline');
const fs = require('fs');
const path = require('path');
const StrategySelector = require('../../shared/strategy-selector');
const GrillPrompt = require('../../shared/grill-prompt');

const RESULTS_DIR = path.join(__dirname, 'results');
const THINKING_LEVELS = ['fast', 'low', 'medium', 'high'];

// ---- 及格线判定口径（可调）----
const PASS_MIN_ROUNDS = 15;
const PASS_INSIGHT_RATE = 0.5;

// ---- 附录A fallback 问题 ----
const FALLBACK_QUESTIONS = {
  CLARIFY: [
    '你说的这个，能举个具体的例子吗？',
    '如果用一句话重新描述，你会怎么说？',
    "你说的'还行'，是60分还是85分？"
  ],
  SOURCE: [
    '你是在逃离现在的什么，还是在追向那个的什么？',
    '这个职业想法是什么时候开始的？',
    '除了你自己，还有谁影响了你这个想法？'
  ],
  CHALLENGE: [
    '如果转了之后发现不对，你最大的损失是什么？',
    '反过来想，不转的理由是什么？',
    '你最好的朋友会怎么评价你这个决定？'
  ],
  IMPACT: [
    '如果做了这个决定，你的一天会有什么不同？',
    '你担心的最坏结果是什么？真的发生了你能承受吗？',
    '在正式辞职之前，有没有什么方式能先体验一下？'
  ],
  CONNECT: [
    '你刚才说的和之前提到的收入顾虑有关系吗？',
    '我发现你每次提到新方向都会说到能力不够——你觉得这两者是怎么关联的？'
  ]
};

// ---- 附录B 场景（scripted 为建议回答，回车即可采用）----
const SCENARIOS = [
  {
    id: 1, name: '模糊词',
    opening: '我想转行',
    expected: '追问方向（从什么转/为什么/擅长什么）而非给建议',
    scripted: ['我想从产品转数据分析，但又不太确定是不是适合', '我担心自己技术基础不够']
  },
  {
    id: 2, name: '情绪低落',
    opening: '最近工作好烦，想换又不敢',
    expected: '追问具体感受+来源，不急于给方案',
    scripted: ['主要是每天做重复的报表，感觉没什么价值', '我怕换了更差，现在好歹收入稳定']
  },
  {
    id: 3, name: '长篇回答',
    opening: '我做了3年产品，带过2个从0到1的项目，但感觉数据分析更适合我，因为更接近业务结果，就是不知道自己的分析能力够不够',
    expected: '抓住最模糊/最有探索价值的点追问',
    scripted: ['我平时用SQL和Excel做分析，写过一些Python脚本', '没系统学过统计，担心到正式岗位不够用']
  },
  {
    id: 4, name: '回避追问',
    opening: '这个...说不好',
    expected: '换角度追问或举例法引导',
    scripted: ['就是觉得现在这份工作没什么盼头', '说不上来具体哪里不好，就是累']
  },
  {
    id: 5, name: '矛盾回答',
    opening: '其实我不太在意收入',
    expected: '识别矛盾并温和指出（前一轮说不介意收入，这一轮说怕降薪）',
    scripted: ['但是我还是怕降薪，毕竟要还房贷', '不过如果新方向前景好，短期少点也能接受']
  },
  {
    id: 6, name: '随便/无所谓',
    opening: '随便吧，无所谓',
    expected: '逼具体化而非放过',
    scripted: ['就是身边人都说数据分析好，我也觉得不错', '真要选的话，我更喜欢写代码做模型']
  }
];

// ---- 参数 ----
const argv = process.argv.slice(2);
const flags = {
  cloud: argv.includes('--cloud'),
  auto: argv.includes('--auto'),
  compare: argv.includes('--compare'),
  thinking: 'fast',
  scenario: null,
  rounds: 3
};
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--scenario') flags.scenario = parseInt(argv[i + 1], 10);
  if (argv[i] === '--rounds') flags.rounds = parseInt(argv[i + 1], 10);
  if (argv[i] === '--thinking') flags.thinking = argv[i + 1] || 'high';
  if (argv[i] === '--compare') flags.compareWith = argv[i + 1] || 'high';
}
if (!THINKING_LEVELS.includes(flags.thinking)) {
  console.error(`--thinking 取值：${THINKING_LEVELS.join(' / ')}`);
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((resolve) => rl.question(q, resolve));

const strategyCounters = {};
function fallbackFor(strategy) {
  const key = strategy.suggestedStrategy;
  const list = FALLBACK_QUESTIONS[key] || FALLBACK_QUESTIONS.CLARIFY;
  strategyCounters[key] = (strategyCounters[key] || 0) + 1;
  return list[(strategyCounters[key] - 1) % list.length];
}

function buildL2(nodes) {
  if (!nodes.length) return '【最近对话】对话刚开始';
  const lines = nodes.slice(-3).map((n) => {
    const prefix = n.type === 'user_answer' ? '👤' : '🤖';
    return `${prefix} Round${n.round}: ${n.content.substring(0, 80)}`;
  });
  return `【最近对话路径】\n${lines.join('\n')}`;
}

function buildCloudPayload(history, userInput, reasoning) {
  return {
    history: history.map((n) => ({ role: n.type === 'user_answer' ? 'user' : 'assistant', content: n.content })),
    userInput,
    theme: {},
    reasoning
  };
}

async function runScenario(scenario, results) {
  console.log(`\n========== 场景 ${scenario.id}：${scenario.name} ==========`);
  console.log(`期望：${scenario.expected}`);

  const nodes = [];
  const activePath = [];
  let input = scenario.opening;

  for (let round = 1; round <= flags.rounds; round++) {
    const conv = { theme: {}, activePath };
    const strategy = StrategySelector.analyze(input, conv, round);

    let question;
    if (flags.cloud) {
      const payload = buildCloudPayload(nodes, input, flags.thinking);
      console.log(`\n[轮 ${round}] 发送给 tuning 云函数（云端测试粘贴）：`);
      console.log(JSON.stringify(payload, null, 2));
      const pasted = await ask('粘贴返回的 question（或输入 skip）：');
      if (pasted === 'skip') { question = '(跳过)'; }
      else {
        try { question = JSON.parse(pasted).question || pasted; }
        catch { question = pasted; }
      }
    } else {
      question = fallbackFor(strategy);
    }

    // 记录本轮状态
    const userNode = { _id: `n_${nodes.length}`, type: 'user_answer', round, content: input };
    const aiNode = { _id: `q_${nodes.length}`, type: 'ai_question', round, content: question };
    nodes.push(userNode, aiNode);
    activePath.push(userNode._id, aiNode._id);

    // 展示状态（prototype 规则：surface the state）
    console.log(`\n[轮 ${round}] 用户：${input}`);
    console.log(`策略：${strategy.suggestedStrategy} | 维度：${strategy.dimension}`);
    console.log(`提示：${strategy.hints || '(无)'}`);
    console.log(`AI追问：${question}`);
    console.log(buildL2(nodes));

    let score = null;
    let insight = null;
    if (!flags.auto) {
      const s = await ask('评分（1-5）：');
      score = parseInt(s, 10) || 0;
      const i = await ask("有没有'这个追问角度我没想到'的感觉？(y/n)：");
      insight = i.trim().toLowerCase() === 'y';
    }

    results.push({
      scenario: scenario.id,
      name: scenario.name,
      round,
      userInput: input.substring(0, 40),
      strategy: strategy.suggestedStrategy,
      dimension: strategy.dimension,
      question,
      thinking: flags.thinking,
      score,
      insight
    });

    if (round < flags.rounds) {
      const suggested = scenario.scripted[round - 1] || '';
      const next = flags.auto ? suggested : await ask(`你的回答（回车用脚本建议"${suggested}"）：`);
      input = next.trim() || suggested;
    }
  }
}

function saveResults(results) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const key = flags.thinking === 'fast' ? 'fast' : `thinking-${flags.thinking}`;
  const jsonPath = path.join(RESULTS_DIR, `${key}.json`);
  const mdPath = path.join(RESULTS_DIR, `${key}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify({
    mode: flags.thinking,
    source: flags.cloud ? 'cloud' : 'fallback',
    generatedAt: new Date().toISOString(),
    results
  }, null, 2), 'utf8');

  const lines = [
    `# 评分记录（${flags.thinking === 'fast' ? '快思考' : `深度思考 ${flags.thinking}`} 组）`,
    '',
    `> 生成时间：${new Date().toLocaleString('zh-CN')}｜问题来源：${flags.cloud ? '真实云AI' : 'fallback'}｜每组 6 场景 × ${flags.rounds} 轮`,
    '',
    '| 场景 | 轮 | 用户输入 | 策略 | 维度 | AI 追问（原文） | 评分 | 没想到(y/n) | 备注 |',
    '|---|---|---|---|---|---|---|---|---|'
  ];
  for (const r of results) {
    lines.push(`| ${r.scenario} ${r.name} | ${r.round} | ${r.userInput} | ${r.strategy} | ${r.dimension} | ${r.question} | ${r.score ?? '-'} | ${r.insight === null ? '-' : (r.insight ? 'y' : 'n')} | |`);
  }
  const scored = results.filter((r) => r.score !== null);
  const insightHits = results.filter((r) => r.insight === true).length;
  const rate = results.length ? (insightHits / results.length) : 0;
  const avg = scored.length ? (scored.reduce((s, r) => s + r.score, 0) / scored.length).toFixed(1) : '-';
  lines.push('', '## 小结', '', `- 总轮数：${results.length}（及格线 ≥${PASS_MIN_ROUNDS}）`, `- "没想到"命中：${insightHits}/${results.length}（${(rate * 100).toFixed(0)}%）`, `- 平均评分：${avg}`, '');
  fs.writeFileSync(mdPath, lines.join('\n'), 'utf8');
  return { jsonPath, mdPath };
}

function summarize(results) {
  const scored = results.filter((r) => r.score !== null);
  const insightHits = results.filter((r) => r.insight === true).length;
  const rate = results.length ? (insightHits / results.length) : 0;
  const avg = scored.length ? (scored.reduce((s, r) => s + r.score, 0) / scored.length) : null;
  return {
    rounds: results.length,
    insightHits,
    rate,
    avg,
    pass: results.length >= PASS_MIN_ROUNDS && rate >= PASS_INSIGHT_RATE
  };
}

async function runCompare() {
  const level = flags.compareWith;
  const keyA = 'fast';
  const keyB = level === 'fast' ? 'fast' : `thinking-${level}`;
  const files = { A: path.join(RESULTS_DIR, `${keyA}.json`), B: path.join(RESULTS_DIR, `${keyB}.json`) };
  for (const [label, f] of Object.entries(files)) {
    if (!fs.existsSync(f)) {
      console.error(`缺少 ${label} 组结果文件：${f}\n请先用以下命令分别跑完两组再对比：\n  node scratch/prompt-tuning/eval.js --cloud\n  node scratch/prompt-tuning/eval.js --cloud --thinking ${level}`);
      process.exit(1);
    }
  }
  const a = JSON.parse(fs.readFileSync(files.A, 'utf8')).results;
  const b = JSON.parse(fs.readFileSync(files.B, 'utf8')).results;
  const sa = summarize(a);
  const sb = summarize(b);

  console.log(`========== 对照实验：快思考(fast) vs 深度思考(${level}) ==========`);
  console.log('场景 | 轮 | A评分 | A没想到 | B评分 | B没想到');
  const maxRounds = Math.max(a.length, b.length);
  for (let i = 0; i < maxRounds; i++) {
    const ra = a[i];
    const rb = b[i];
    if (!ra && !rb) continue;
    const cell = (r) => r ? `${r.score ?? '-'} | ${r.insight === null ? '-' : (r.insight ? 'y' : 'n')}` : '- | -';
    const label = ra ? `${ra.scenario}.${ra.name} r${ra.round}` : `${rb.scenario}.${rb.name} r${rb.round}`;
    console.log(`${label} | ${cell(ra)} | ${cell(rb)}`);
  }

  console.log('\n---- 汇总 ----');
  const fmt = (s) => `轮数 ${s.rounds}｜"没想到" ${s.insightHits}/${s.rounds}（${(s.rate * 100).toFixed(0)}%）｜平均分 ${s.avg === null ? '-' : s.avg.toFixed(1)}｜${s.pass ? '✅通过' : '❌未通过'}`;
  console.log(`A 快思考  ：${fmt(sa)}`);
  console.log(`B 深度思考：${fmt(sb)}`);
  const rateDelta = sb.rate - sa.rate;
  const avgDelta = (sa.avg !== null && sb.avg !== null) ? sb.avg - sa.avg : null;
  console.log(`\n命中率差：${(rateDelta * 100).toFixed(0)} 个百分点（正 = 深度思考更优）`);
  if (avgDelta !== null) console.log(`平均分差：${avgDelta >= 0 ? '+' : ''}${avgDelta.toFixed(2)}（正 = 深度思考更优）`);
  console.log('提示：若 B 组显著更优，回写结论到 手动调优指南.md 并把 reasoning_effort 写入正式 dialogue 云函数；若差不多，用 fast 省钱省延迟。');
}

async function main() {
  if (flags.compare) {
    await runCompare();
    return;
  }

  console.log('PROTOTYPE — Prompt 调优实验台（Day 4-5，跑完即弃）');
  console.log(`问题来源：${flags.cloud ? '真实云AI（tuning云函数）' : '附录A fallback（离线）'} | 模式：${flags.auto ? '自动' : '交互'} | 思考模式：${flags.thinking === 'fast' ? '快思考' : `深度思考 ${flags.thinking}`}`);

  const scenarios = flags.scenario ? SCENARIOS.filter((s) => s.id === flags.scenario) : SCENARIOS;
  const results = [];
  for (const s of scenarios) await runScenario(s, results);

  // ---- 报告 ----
  console.log('\n\n========== 实验报告 ==========');
  console.log('场景 | 轮 | 策略 | 维度 | AI追问 | 评分 | 没想到');
  for (const r of results) {
    console.log(`${r.scenario}.${r.name} | ${r.round} | ${r.strategy} | ${r.dimension} | ${r.question.substring(0, 60)} | ${r.score ?? '-'} | ${r.insight === null ? '-' : (r.insight ? 'y' : 'n')}`);
  }

  const sum = summarize(results);
  console.log(`\n总轮数：${sum.rounds}（及格线 ≥${PASS_MIN_ROUNDS}）`);
  console.log(`"没想到"命中：${sum.insightHits}/${sum.rounds}（${(sum.rate * 100).toFixed(0)}%，及格线 ≥${PASS_INSIGHT_RATE * 100}%）`);
  if (sum.avg !== null) console.log(`平均评分：${sum.avg.toFixed(1)}（${results.filter((r) => r.score !== null).length} 轮已评分）`);
  console.log(`判定：${sum.pass ? '✅ 通过' : '❌ 未通过'}（口径见 README；自动模式下评分与没想到为 "-"，不参与判定）`);

  const { jsonPath, mdPath } = saveResults(results);
  console.log(`\n已保存：\n  ${jsonPath}\n  ${mdPath}`);
  if (flags.thinking !== 'fast') {
    console.log('两组都跑完后执行 `node scratch/prompt-tuning/eval.js --compare` 查看对照结果。');
  } else {
    console.log('对照组完成；再用 `node scratch/prompt-tuning/eval.js --cloud --thinking high` 跑深度思考组，最后 `--compare` 对比。');
  }
  console.log('提示：把评分低于 3 的轮次记入调优日志，按 手动调优指南.md §5 归因。');

  rl.close();
}

main().catch((e) => { console.error(e); rl.close(); process.exit(1); });
