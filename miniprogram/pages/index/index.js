const api = require('../../utils/api');

Page({
  data: {
    checking: false,
    cloudStatus: '尚未检测',
    cloudStatusClass: ''
  },

  // Day 1 验收：云函数能被小程序调用
  onTestCloud() {
    if (this.data.checking) return;

    this.setData({
      checking: true,
      cloudStatus: '正在连接云函数…',
      cloudStatusClass: 'status-loading'
    });

    api.callFunction('dialogue', { action: 'ping' })
      .then((res) => {
        const r = res.result || {};
        if (r.pong) {
          this.setData({
            cloudStatus: '云函数连通 ✔  环境：' + (r.env || '未知'),
            cloudStatusClass: 'status-ok'
          });
        } else {
          this.setData({
            cloudStatus: '云函数返回异常：' + JSON.stringify(r),
            cloudStatusClass: 'status-error'
          });
        }
      })
      .catch((err) => {
        this.setData({
          cloudStatus: '连接失败：' + (err.errMsg || err.message || '未知错误'),
          cloudStatusClass: 'status-error'
        });
      })
      .then(() => {
        // 保证 loading 一定复位（兼容不支持 finally 的基础库）
        this.setData({ checking: false });
      });
  },

  onStartNew() {
    wx.navigateTo({ url: '/pages/chat/chat' });
  }
});
