/**
 * 追问策略选择器单元测试（Day 3）
 * 运行：node --test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const StrategySelector = require('../shared/strategy-selector');

const ALL_DIMENSIONS = ['核心动机', '能力迁移', '风险承受', '现实约束', '验证方式'];

test('DIMENSIONS: 职业决策五维度按文档顺序', () => {
  assert.deepEqual(StrategySelector.DIMENSIONS, ALL_DIMENSIONS);
});

test('analyze: 停止信号返回 synthesize', () => {
  const result = StrategySelector.analyze('帮我整理一下思路', {}, 3);
  assert.equal(result.action, 'synthesize');
});

test('analyze: 模糊词触发 CLARIFY 且带 dimension 与 hints', () => {
  const result = StrategySelector.analyze('我感觉还行吧', { theme: {} }, 2);
  assert.equal(result.suggestedStrategy, 'CLARIFY');
  assert.ok(ALL_DIMENSIONS.includes(result.dimension), 'dimension 必须是五维度之一');
  assert.ok(result.hints.includes('还行'), 'hints 应引用模糊词');
});

test('analyze: 矛盾信号（但是+其实不对）触发 CHALLENGE', () => {
  const result = StrategySelector.analyze(
    '我想转行做数据分析，但是父母反对，其实不对，他们其实支持我',
    { theme: {} },
    4
  );
  assert.equal(result.suggestedStrategy, 'CHALLENGE');
  assert.equal(result.dimension, '风险承受');
});

test('analyze: 未探索维度按顺序补齐（P2 缺口检测）', () => {
  const result = StrategySelector.analyze('我最近在考虑换工作', { theme: {} }, 5);
  assert.equal(result.dimension, '核心动机');
  assert.equal(result.suggestedStrategy, 'SOURCE');
  assert.ok(result.reason.includes('核心动机'));
});

test('analyze: 早期轮次（维度已全覆盖）走 SOURCE', () => {
  const conv = { theme: { exploredDimensions: ALL_DIMENSIONS }, activePath: [] };
  const result = StrategySelector.analyze('我考虑清楚要转行', conv, 2);
  assert.equal(result.suggestedStrategy, 'SOURCE');
  assert.equal(result.dimension, '核心动机');
});

test('analyze: 中期轮次（4-6）走 IMPACT', () => {
  const conv = { theme: { exploredDimensions: ALL_DIMENSIONS }, activePath: [] };
  const result = StrategySelector.analyze('我已经确认了方向', conv, 5);
  assert.equal(result.suggestedStrategy, 'IMPACT');
  assert.equal(result.dimension, '风险承受');
});

test('analyze: 深度期（>=7轮且路径>=14）走 CONNECT', () => {
  const conv = {
    theme: { exploredDimensions: ALL_DIMENSIONS },
    activePath: Array.from({ length: 14 }, (_, i) => `n_${i}`)
  };
  const result = StrategySelector.analyze('我发现我其实很在乎自主性', conv, 7);
  assert.equal(result.suggestedStrategy, 'CONNECT');
  assert.equal(result.dimension, '验证方式');
});

test('analyze: 兜底策略返回 CLARIFY + inferDimension', () => {
  const conv = {
    theme: { exploredDimensions: ALL_DIMENSIONS },
    activePath: Array.from({ length: 4 }, (_, i) => `n_${i}`)
  };
  const result = StrategySelector.analyze('我对收入不太满意', conv, 7);
  assert.equal(result.suggestedStrategy, 'CLARIFY');
  assert.equal(result.dimension, '现实约束');
});

test('analyze: 每个非 synthesize 返回都包含五维度之一的 dimension', () => {
  const cases = [
    ['我感觉可以', { theme: {} }, 1],
    ['我做了三年产品，想转数据', { theme: { exploredDimensions: ALL_DIMENSIONS } }, 5],
    ['风险有点大，我担心失败', { theme: {} }, 3]
  ];
  for (const [input, conv, round] of cases) {
    const result = StrategySelector.analyze(input, conv, round);
    if (result.action !== 'synthesize') {
      assert.ok(ALL_DIMENSIONS.includes(result.dimension), `缺少有效 dimension: ${JSON.stringify(result)}`);
    }
  }
});

test('inferDimension: 关键词映射', () => {
  const theme = { exploredDimensions: [] };
  assert.equal(StrategySelector.inferDimension('工资太低了，还房贷压力大', theme), '现实约束');
  assert.equal(StrategySelector.inferDimension('我是真的喜欢写代码', theme), '核心动机');
  assert.equal(StrategySelector.inferDimension('我的数据分析技能能迁移', theme), '能力迁移');
  assert.equal(StrategySelector.inferDimension('担心失败，怕承受不起代价', theme), '风险承受');
  assert.equal(StrategySelector.inferDimension('想先做个副业试试水', theme), '验证方式');
});

test('inferDimension: 无关键词时取第一个未探索维度', () => {
  assert.equal(StrategySelector.inferDimension('我在考虑一个问题', { exploredDimensions: [] }), '核心动机');
  assert.equal(
    StrategySelector.inferDimension('我在考虑一个问题', { exploredDimensions: ['核心动机'] }),
    '能力迁移'
  );
  assert.equal(
    StrategySelector.inferDimension('我在考虑一个问题', { exploredDimensions: ALL_DIMENSIONS }),
    '核心动机'
  );
});

test('detectMissingDimension: 按五维度顺序返回缺口', () => {
  assert.equal(StrategySelector.detectMissingDimension('', { exploredDimensions: [] }).name, '核心动机');
  assert.equal(
    StrategySelector.detectMissingDimension('', { exploredDimensions: ['核心动机', '能力迁移'] }).name,
    '风险承受'
  );
  assert.equal(
    StrategySelector.detectMissingDimension('', { exploredDimensions: ALL_DIMENSIONS }),
    null
  );
});

test('isStopSignal: 识别生成方案类请求', () => {
  assert.equal(StrategySelector.isStopSignal('帮我生成方案'), true);
  assert.equal(StrategySelector.isStopSignal('今天天气不错'), false);
});

test('injectHint: 追加追问方向提示块', () => {
  const base = '系统提示';
  const withHint = StrategySelector.injectHint(base, { hints: '追问模糊词含义' });
  assert.ok(withHint.includes(base));
  assert.ok(withHint.includes('【追问方向提示】'));
  assert.ok(withHint.includes('追问模糊词含义'));
  assert.equal(StrategySelector.injectHint(base, { hints: '' }), base);
});
