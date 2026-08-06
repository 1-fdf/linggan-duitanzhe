/**
 * Grill Prompt 单元测试（Day 3）
 * 运行：node --test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const GrillPrompt = require('../shared/grill-prompt');

test('buildSystemPrompt: 包含职业决策五维度框架', () => {
  const prompt = GrillPrompt.buildSystemPrompt();
  for (const dim of ['核心动机', '能力迁移', '风险承受', '现实约束', '验证方式']) {
    assert.ok(prompt.includes(dim), `Prompt 缺少维度: ${dim}`);
  }
});

test('buildSystemPrompt: 包含绝对禁止规则（不给建议/不总结/限字数）', () => {
  const prompt = GrillPrompt.buildSystemPrompt();
  assert.ok(prompt.includes('禁止在任何追问轮次中给出建议'), '缺少禁止建议规则');
  assert.ok(prompt.includes('禁止做总结'), '缺少禁止总结规则');
  assert.ok(prompt.includes('50字'), '缺少字数限制');
});

test('buildSystemPrompt: 包含追问策略决策树与句式模板', () => {
  const prompt = GrillPrompt.buildSystemPrompt();
  assert.ok(prompt.includes('追问策略决策树'), '缺少决策树');
  assert.ok(prompt.includes('句式模板'), '缺少句式模板');
  assert.ok(prompt.includes('矛盾检测'), '缺少矛盾检测');
});

test('buildSystemMessage: 拼接 L1/L2 上下文', () => {
  const msg = GrillPrompt.buildSystemMessage('【当前主题】测试', '【最近对话】刚开始');
  assert.ok(msg.includes('【当前主题】测试'));
  assert.ok(msg.includes('【最近对话】刚开始'));
  assert.ok(msg.includes('只能追问，不能给建议'));
});

test('buildUserMessage: 包装用户输入并强调只输出追问', () => {
  const msg = GrillPrompt.buildUserMessage('我想转行做数据分析');
  assert.ok(msg.includes('我想转行做数据分析'));
  assert.ok(msg.includes('只需输出追问本身'));
});

test('getOpeningMessage: 返回三个引导语之一', () => {
  const openings = [
    '你今天脑子里在转的一个职业想法是什么？',
    '最近有什么职业上的决定让你犹豫不决？',
    '如果只有一个职业问题想聊聊，你会选什么？'
  ];
  for (let i = 0; i < 30; i++) {
    assert.ok(openings.includes(GrillPrompt.getOpeningMessage()));
  }
});
