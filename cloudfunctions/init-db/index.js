/**
 * init-db 云函数 — Day 1 数据库初始化
 *
 * 幂等创建实施文档中的三个集合：users / conversations / nodes。
 * 索引无法通过 SDK 创建，需在云开发控制台手动添加（见 README）。
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

const COLLECTIONS = ['users', 'conversations', 'nodes'];

exports.main = async () => {
  const results = [];

  for (const name of COLLECTIONS) {
    try {
      await db.createCollection(name);
      results.push({ collection: name, status: 'created' });
    } catch (err) {
      // 已存在的集合会报错，按幂等处理
      results.push({
        collection: name,
        status: 'exists',
        detail: err.errMsg || err.message
      });
    }
  }

  return {
    success: true,
    results,
    note: '索引请在云开发控制台手动创建（见 README Day1 清单）'
  };
};
