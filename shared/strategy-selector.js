/**
 * 追问策略选择器（职业决策专用）
 *
 * Day 3 交付：按实施文档模块三 6.4 实现。
 * 关键点（v2.0）：
 * 1. 每个返回都包含 dimension 字段，用于写入节点meta.dimensions
 * 2. detectMissingDimension 使用职业决策五维度
 * 3. inferDimension 根据用户回答推断当前讨论的维度
 *
 * 文档勘误（已修正）：assessContradiction 最高得分 0.6，
 * 文档中判断条件写的是 score > 0.6，会导致 P1 矛盾检测永远不触发；
 * 按文档意图修为 score >= 0.6。
 */

const StrategySelector = {

  // 职业决策五维度
  DIMENSIONS: ['核心动机', '能力迁移', '风险承受', '现实约束', '验证方式'],

  /**
   * 分析用户输入并返回策略建议
   * @param {string} userInput
   * @param {Object} conversation - { theme, activePath }
   * @param {number} roundCount
   * @returns {Object} { suggestedStrategy, dimension, reason, hints } 或 { action: 'synthesize' }
   */
  analyze(userInput, conversation, roundCount) {
    const text = userInput.trim();
    const history = conversation.activePath || [];
    const theme = conversation.theme || {};

    // 1. 检测终止信号
    if (this.isStopSignal(text)) {
      return { action: 'synthesize', reason: '用户请求生成方案' };
    }

    // 2. P0: 模糊信号检测
    const fuzzyHits = this.detectFuzzy(text);
    if (fuzzyHits.length > 0 && roundCount <= 8) {
      const dim = this.inferDimension(text, theme);
      return {
        suggestedStrategy: 'CLARIFY',
        dimension: dim,
        reason: `检测到模糊词汇: ${fuzzyHits.join(', ')}`,
        hints: `用户说了"${fuzzyHits[0]}"，在【${dim}】维度上追问这个模糊词的具体含义。`
      };
    }

    // 3. P1: 矛盾检测
    const contradictionScore = this.assessContradiction(text, theme);
    if (contradictionScore >= 0.6) {
      return {
        suggestedStrategy: 'CHALLENGE',
        dimension: '风险承受',
        reason: '检测到潜在矛盾',
        hints: '温和地指出矛盾，让用户自己解释，不要替用户下判断。'
      };
    }

    // 4. P2: 缺口检测（按五维度顺序）
    const missingDim = this.detectMissingDimension(text, theme);
    if (missingDim) {
      return {
        suggestedStrategy: missingDim.strategy,
        dimension: missingDim.name,
        reason: `缺少${missingDim.name}维度`,
        hints: missingDim.hint
      };
    }

    // 5. P3: 深度评估（基于轮次）
    if (roundCount <= 3) {
      return {
        suggestedStrategy: 'SOURCE',
        dimension: '核心动机',
        reason: '对话早期，追问来源和依据',
        hints: '追问这个职业想法的来源——是逃离现状还是追向目标？'
      };
    }

    if (roundCount <= 6) {
      return {
        suggestedStrategy: 'IMPACT',
        dimension: '风险承受',
        reason: '对话中期，追问影响和风险',
        hints: '追问如果做了这个决定，最让用户兴奋/担忧的是什么。'
      };
    }

    // 6. 深度对话期
    if (roundCount >= 7 && history.length >= 14) {
      return {
        suggestedStrategy: 'CONNECT',
        dimension: '验证方式',
        reason: '对话深层期，尝试关联历史并引导验证',
        hints: '如果能在用户这句话和之前的某句话之间找到关联，点出来让用户回应。引导用户思考验证方式。'
      };
    }

    // 7. 兜底
    return {
      suggestedStrategy: 'CLARIFY',
      dimension: this.inferDimension(text, theme),
      reason: '默认策略',
      hints: '追问一个细节，帮用户把模糊的感觉变得更具体。'
    };
  },

  injectHint(systemMessage, strategyResult) {
    if (!strategyResult.hints) return systemMessage;
    return `${systemMessage}

【追问方向提示】
${strategyResult.hints}`;
  },

  // --- 辅助函数 ---

  isStopSignal(text) {
    const signals = [
      '帮我整理', '生成方案', '帮我总结', '可以了', '够了',
      '整理一下', '给我方案', '帮我梳理', '差不多了解了',
      '生成报告', '出方案', '汇总一下'
    ];
    return signals.some(s => text.includes(s));
  },

  detectFuzzy(text) {
    const fuzzyDict = ['还行', '差不多', '说不上来', '感觉', '好像',
                       '大概', '可能', '随便', '无所谓', '不太清楚'];
    return fuzzyDict.filter(w => text.includes(w));
  },

  /**
   * 根据用户回答推断当前讨论的职业决策维度
   * @param {string} text
   * @param {Object} theme
   * @returns {string} 五维度之一
   */
  inferDimension(text, theme) {
    if (/钱|薪资|收入|待遇|存款|经济|房贷|生活/.test(text)) return '现实约束';
    if (/喜欢|兴趣|热爱|想做的事|意义|价值|动力|为什么想|讨厌|烦|累/.test(text)) return '核心动机';
    if (/能力|技能|擅长|经验|会做|学过|做过|证书|学历/.test(text)) return '能力迁移';
    if (/风险|失败|后悔|最坏|担心|害怕|万一|承受|代价/.test(text)) return '风险承受';
    if (/试试|验证|小步|试错|先.*再|兼职|业余|周末|副业/.test(text)) return '验证方式';
    const explored = theme.exploredDimensions || [];
    return this.DIMENSIONS.find(d => !explored.includes(d)) || '核心动机';
  },

  assessContradiction(text, theme) {
    let score = 0;
    if (text.includes('但是') || text.includes('不过') || text.includes('虽然')) {
      score += 0.3;
    }
    if (text.includes('不一定') || text.includes('可能不是') || text.includes('其实不对')) {
      score += 0.3;
    }
    return score;
  },

  detectMissingDimension(text, theme) {
    const explored = theme.exploredDimensions || [];
    const dimensions = [
      { name: '核心动机', strategy: 'SOURCE', hint: '追问用户做这个职业决定的深层原因——是逃离现状还是追向目标？' },
      { name: '能力迁移', strategy: 'CLARIFY', hint: '追问用户现有能力中有哪些可以迁移到新方向。' },
      { name: '风险承受', strategy: 'CHALLENGE', hint: '追问用户对这个决定的风险评估和承受能力。' },
      { name: '现实约束', strategy: 'SOURCE', hint: '追问影响这个决定的现实因素——家庭、地理、经济。' },
      { name: '验证方式', strategy: 'IMPACT', hint: '追问用户是否可以先小步试错，而非一步到位。' }
    ];
    for (const dim of dimensions) {
      if (!explored.includes(dim.name)) return dim;
    }
    return null;
  }
};

module.exports = StrategySelector;
