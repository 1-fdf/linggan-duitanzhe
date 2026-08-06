/**
 * PROTOTYPE — Day 4-5 Prompt 调优用云函数（跑完即弃）
 *
 * 用途：在微信开发者工具「云端测试」中手动跑附录B场景，
 * 用真实云AI（hunyuan）生成追问，供人工评分（1-5 + 没想到 y/n）。
 *
 * 注意：AI 调用使用新版 API（wx-server-sdk >= 3.0.5-beta.1）：
 *   cloud.ai() + ai.createModel('cloudbase') + model: 'hy3'
 * 旧 API cloud.extend.AI 已在 4.x 中移除，勿再使用。
 *
 * 用法（云端测试入参）：
 * {
 *   "history": [{ "role": "user", "content": "我想转行" }, ...],
 *   "userInput": "我想从产品转数据分析"
 * }
 * 返回：{ question, strategy: { suggestedStrategy, dimension, hints }, round }
 *
 * 注意：shared/ 子目录为部署时从根目录 shared/ 复制的副本，修改根目录后需重新复制再部署。
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV, timeout: 60000 });

const GrillPrompt = require('./shared/grill-prompt');
const StrategySelector = require('./shared/strategy-selector');

exports.main = async (event) => {
  const history = Array.isArray(event.history) ? event.history.slice(-6) : [];
  const userInput = String(event.userInput || '').trim();
  if (!userInput) return { error: 'userInput 不能为空' };

  const theme = event.theme || {};
  const activePath = history.map((_, i) => `n_${i}`);
  const round = history.length + 1;

  // 1. 策略分析
  const strategy = StrategySelector.analyze(userInput, { theme, activePath }, round);

  // 2. 上下文（调优模式：L1 简化，L2 取最近3条）
  const l1Context = [
    '【当前主题】职业决策探索（手动调优模式）',
    '【已探索维度】' + ((theme.exploredDimensions || []).join('、') || '无')
  ].join('\n');
  const l2Lines = history.slice(-3).map((h) => {
    const prefix = h.role === 'user' ? '👤' : '🤖';
    return `${prefix} ${String(h.content).substring(0, 100)}`;
  });
  const l2Context = l2Lines.length ? `【最近对话路径】\n${l2Lines.join('\n')}` : '【最近对话】对话刚开始';

  let systemPrompt = GrillPrompt.buildSystemMessage(l1Context, l2Context);
  if (strategy.hints) {
    systemPrompt = StrategySelector.injectHint(systemPrompt, strategy);
  }

  // 3. 生成追问（新版云AI API，hy3 = 混元；需在控制台开通生文模型）
  let question = '';
  try {
    const ai = cloud.ai();
    const model = ai.createModel('cloudbase');
    const result = await model.streamText({
      model: 'hy3',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: GrillPrompt.buildUserMessage(userInput) }
      ]
    });

    for await (const chunk of result.textStream) {
      question += chunk;
    }
  } catch (err) {
    return {
      error: err.message || String(err),
      round
    };
  }

  return {
    question: question.trim(),
    strategy: {
      suggestedStrategy: strategy.suggestedStrategy,
      dimension: strategy.dimension,
      hints: strategy.hints
    },
    round
  };
};
