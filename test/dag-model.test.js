/**
 * DAG 数据模型单元测试（Day 2 验收）
 *
 * 运行方式（项目根目录）：
 *   node --test test/
 *
 * 使用 Node 内置 test runner，零第三方依赖（符合实施文档硬约束）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const DAG = require('../shared/dag-model');

// ---------- createNode ----------

test('createNode: 生成完整节点对象，meta.dimensions 正确填充', () => {
  const node = DAG.createNode({
    conversationId: 'conv_test',
    round: 3,
    content: '  我更在意创造价值的感觉  ',
    parentId: 'q_abc',
    questionId: 'q_abc',
    dimensions: ['核心动机']
  });

  assert.match(node._id, /^n_/);
  assert.equal(node.conversationId, 'conv_test');
  assert.equal(node.type, 'user_answer');
  assert.equal(node.round, 3);
  assert.equal(node.parentId, 'q_abc');
  assert.equal(node.questionId, 'q_abc');
  assert.equal(node.content, '我更在意创造价值的感觉');  // trim
  assert.equal(node.version, 1);
  assert.deepEqual(node.versionHistory, []);
  assert.equal(node.status, 'active');
  assert.deepEqual(node.children, []);
  assert.deepEqual(node.meta.dimensions, ['核心动机']);
  assert.ok(node.createdAt instanceof Date);
});

test('createNode: 未传 dimensions 时默认空数组', () => {
  const node = DAG.createNode({
    conversationId: 'conv_test',
    round: 1,
    content: '我想转行',
    parentId: null,
    questionId: null
  });
  assert.deepEqual(node.meta.dimensions, []);
});

test('createNode: 自动检测模糊词写入 meta.fuzzyWords', () => {
  const node = DAG.createNode({
    conversationId: 'conv_test',
    round: 1,
    content: '我感觉还行吧，好像也差不多',
    parentId: null,
    questionId: null
  });
  // detectFuzzy 按字典表顺序返回命中词（文档实现）
  assert.deepEqual(node.meta.fuzzyWords, ['还行', '差不多', '感觉', '好像']);
});

// ---------- addVersion ----------

test('addVersion: 版本递增，旧内容进入 versionHistory', () => {
  const node = DAG.createNode({
    conversationId: 'conv_test',
    round: 2,
    content: '我就是想多赚点钱',
    parentId: 'n_1',
    questionId: 'q_1'
  });

  const returned = DAG.addVersion(
    node,
    '我其实是想证明自己的价值',
    '用户在Round 7意识到动机不是赚钱而是证明价值'
  );

  assert.equal(returned, node);  // 原地修改
  assert.equal(node.version, 2);
  assert.equal(node.versionHistory.length, 1);
  assert.equal(node.versionHistory[0].version, 1);
  assert.equal(node.versionHistory[0].content, '我就是想多赚点钱');
  assert.equal(node.versionHistory[0].replacedReason, '用户在Round 7意识到动机不是赚钱而是证明价值');
  assert.ok(node.versionHistory[0].replacedAt instanceof Date);
  assert.equal(node.content, '我其实是想证明自己的价值');
  assert.equal(node.meta.confidence, 0.3);
  assert.equal(node.status, 'active');
});

test('addVersion: 未传 reason 时使用默认文案', () => {
  const node = DAG.createNode({
    conversationId: 'conv_test',
    round: 2,
    content: '旧回答',
    parentId: 'n_1',
    questionId: 'q_1'
  });

  DAG.addVersion(node, '新回答');
  assert.equal(node.versionHistory[0].replacedReason, '用户主动回滚修改');
});

test('addVersion: 重新检测新内容的模糊词', () => {
  const node = DAG.createNode({
    conversationId: 'conv_test',
    round: 2,
    content: '我确定了',
    parentId: 'n_1',
    questionId: 'q_1'
  });
  assert.deepEqual(node.meta.fuzzyWords, []);

  DAG.addVersion(node, '我不太清楚，可能再想想');
  assert.deepEqual(node.meta.fuzzyWords, ['可能', '不太清楚']);
});

// ---------- getActivePathNodes ----------

function createMockDb(rows) {
  return {
    command: {
      in: (arr) => ({ $in: arr })
    },
    collection: () => ({
      where: () => ({
        get: async () => ({ data: rows })
      })
    })
  };
}

test('getActivePathNodes: 空路径返回空数组', async () => {
  const db = createMockDb([]);
  const nodes = await DAG.getActivePathNodes(db, 'conv_test', []);
  assert.deepEqual(nodes, []);
});

test('getActivePathNodes: 数据库返回乱序时按 activePath 顺序输出', async () => {
  const path = ['n_a', 'n_b', 'n_c'];
  // 模拟数据库乱序返回
  const db = createMockDb([
    { _id: 'n_c', round: 3, type: 'ai_question' },
    { _id: 'n_a', round: 1, type: 'user_answer' },
    { _id: 'n_b', round: 2, type: 'user_answer' }
  ]);

  const nodes = await DAG.getActivePathNodes(db, 'conv_test', path);
  assert.deepEqual(nodes.map(n => n._id), ['n_a', 'n_b', 'n_c']);
});

test('getActivePathNodes: 缺失节点被过滤且不报错', async () => {
  const db = createMockDb([{ _id: 'n_a', round: 1, type: 'user_answer' }]);
  const nodes = await DAG.getActivePathNodes(db, 'conv_test', ['n_a', 'n_missing']);
  assert.deepEqual(nodes.map(n => n._id), ['n_a']);
});

// ---------- getPathSnapshot ----------

test('getPathSnapshot: 只取最近 lastNRounds 个节点，角色映射正确', () => {
  const nodes = [
    { round: 1, type: 'user_answer', content: '用户第一轮回答' },
    { round: 1, type: 'ai_question', content: 'AI的第一轮追问' },
    { round: 2, type: 'user_answer', content: '用户第二轮回答' },
    { round: 2, type: 'ai_question', content: 'AI的第二轮追问' }
  ];

  const snap = DAG.getPathSnapshot(nodes, 3);
  assert.equal(snap.length, 3);
  assert.equal(snap[0].round, 1);
  assert.equal(snap[0].role, '🤖 AI');
  assert.equal(snap[1].role, '👤 用户');
  assert.equal(snap[2].role, '🤖 AI');
});

test('getPathSnapshot: 内容超过80字符时截断', () => {
  const longContent = '长'.repeat(200);
  const nodes = [{ round: 1, type: 'user_answer', content: longContent }];
  const snap = DAG.getPathSnapshot(nodes);
  assert.equal(snap[0].content.length, 80);
});

// ---------- detectFuzzy ----------

test('detectFuzzy: 识别常见模糊词，无模糊词返回空数组', () => {
  assert.deepEqual(DAG.detectFuzzy('我感觉应该吧，随便吧'), ['感觉', '随便', '应该吧']);
  assert.deepEqual(DAG.detectFuzzy('我下定决心了'), []);
  assert.deepEqual(DAG.detectFuzzy(''), []);
});

// ---------- generateId ----------

test('generateId: 带前缀且不重复', () => {
  const ids = new Set();
  for (let i = 0; i < 1000; i++) {
    ids.add(DAG.generateId('n'));
  }
  assert.equal(ids.size, 1000);
  for (const id of ids) {
    assert.match(id, /^n_/);
  }
});
