/**
 * DAG对话数据模型
 *
 * 核心概念：
 * - Node: 对话中的每个用户回答或AI提问
 * - ActivePath: 当前活跃路径（从根到最新节点的有序列表）
 * - Version: 每个Node可以有多个版本（被回滚替换时递增）
 * - Dimensions: 每个用户回答节点标注涉及的职业决策维度（用于失效评估）
 *
 * 说明：本文件为纯数据模型，不依赖 wx-server-sdk，可在 Node 环境直接单测。
 * 部署到云函数时，由构建流程复制到各云函数的 shared/ 子目录。
 */

const DAG = {
  /**
   * 创建一个新节点
   * @param {Object} params
   * @param {string} params.conversationId
   * @param {number} params.round - 轮次序号
   * @param {string} params.content - 用户回答
   * @param {string} params.parentId - 父节点ID
   * @param {string} params.questionId - 对应的AI提问ID
   * @param {string[]} params.dimensions - 涉及的职业决策维度（默认空数组）
   * @returns {Object} 节点对象
   */
  createNode({ conversationId, round, content, parentId, questionId, dimensions = [] }) {
    return {
      _id: DAG.generateId('n'),
      conversationId,
      type: 'user_answer',
      round,
      parentId,
      questionId,
      content: content.trim(),
      version: 1,
      versionHistory: [],
      meta: {
        tags: [],
        extractedInsight: '',
        emotionalTone: 'neutral',
        confidence: 0.5,
        fuzzyWords: DAG.detectFuzzy(content),
        dimensions: dimensions  // ← 由调用方（云函数）从策略选择器获取
      },
      status: 'active',
      children: [],
      createdAt: new Date()
    };
  },

  /**
   * 为节点追加新版本（替换式回滚）
   * @param {Object} node - 数据库中的节点对象
   * @param {string} newContent - 回滚后的新回答
   * @param {string} [reason] - 替换原因，默认"用户主动回滚修改"
   * @returns {Object} 更新后的节点对象（原地修改）
   */
  addVersion(node, newContent, reason) {
    node.versionHistory.push({
      version: node.version,
      content: node.content,
      replacedAt: new Date(),
      replacedReason: reason || '用户主动回滚修改'
    });

    node.version += 1;
    node.content = newContent.trim();
    node.meta.fuzzyWords = DAG.detectFuzzy(newContent);
    node.meta.confidence = 0.3;
    node.status = 'active';

    return node;
  },

  /**
   * 获取活跃路径上的所有节点（批量查询）
   * @param {Object} db - 云开发数据库实例（含 command / collection）
   * @param {string} conversationId - 对话ID（预留，当前实现按 activePath 查询）
   * @param {string[]} activePath - 节点ID的有序列表
   * @returns {Promise<Object[]>} 按 activePath 顺序排列的节点数组
   */
  async getActivePathNodes(db, conversationId, activePath) {
    if (!activePath || activePath.length === 0) return [];

    const _ = db.command;
    const result = await db.collection('nodes')
      .where({ _id: _.in(activePath) })
      .get();

    // 按activePath顺序排序
    const nodeMap = {};
    result.data.forEach(n => { nodeMap[n._id] = n; });
    return activePath.map(id => nodeMap[id]).filter(n => n);
  },

  /**
   * 获取活跃路径上指定轮次节点的当前内容
   * @param {Object[]} activePathNodes - getActivePathNodes 的返回值
   * @param {number} [lastNRounds=3] - 取最近几轮
   * @returns {Object[]} [{ round, role, content }]
   */
  getPathSnapshot(activePathNodes, lastNRounds = 3) {
    const recent = activePathNodes.slice(-lastNRounds);
    return recent.map(n => ({
      round: n.round,
      role: n.type === 'user_answer' ? '👤 用户' : '🤖 AI',
      content: n.content.substring(0, 80)
    }));
  },

  /**
   * 模糊词汇检测
   * @param {string} text
   * @returns {string[]} 命中的模糊词列表
   */
  detectFuzzy(text) {
    const fuzzyDict = [
      '还行', '差不多', '说不上来', '感觉', '好像',
      '大概', '可能', '随便', '无所谓', '不太清楚',
      '说不好', '不确定', '也许', '应该吧'
    ];
    return fuzzyDict.filter(w => text.includes(w));
  },

  /**
   * 生成唯一ID
   * @param {string} prefix - ID前缀，如 'n' / 'q'
   * @returns {string}
   */
  generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).substr(2, 6)}`;
  }
};

module.exports = DAG;
