/**
 * synthesize 云函数 — Day 1 骨架
 * Week 2 Day 10：接入 synthesis-prompt.js，合成职业决策方案。
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event) => {
  const { action } = event || {};

  if (action === 'ping') {
    return { pong: true, serverTime: new Date().toISOString() };
  }

  return { error: 'synthesize 将在 Week 2 接入', code: 'NOT_IMPLEMENTED' };
};
