/**
 * dialogue 云函数 — Day 1 骨架
 *
 * Week 1 Day 1 验收：云函数能被小程序调用。
 * 当前仅实现 ping（连通性自检）；
 * start / continue / rollback / load 将在 Week 2 按实施文档模块八接入，
 * 届时把根目录 shared/ 下的模块复制到本函数的 shared/ 子目录。
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const { action } = event || {};

  switch (action) {
    case 'ping':
      return {
        pong: true,
        env: wxContext.ENV || 'unknown',
        hasOpenid: !!wxContext.OPENID,
        serverTime: new Date().toISOString(),
        version: '0.1.0'
      };

    case 'start':
    case 'continue':
    case 'rollback':
    case 'load':
      return {
        error: '该功能将在 Week 2 接入（实施文档模块八）',
        code: 'NOT_IMPLEMENTED'
      };

    default:
      return { error: '未知action' };
  }
};
