// 灵感对谈者 - 全局入口
App({
  globalData: {
    // 填入你的云开发环境 ID（云开发控制台 → 设置 → 环境ID）
    // 例如 'linggan-xxxxxx'，不知道怎么找的话见下方说明
    envId: 'cloud1-8gk914qkdde24515',  // ← 把引号里填上你的环境ID
    openid: ''
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('当前基础库不支持云开发，请升级到 2.2.3 以上（推荐 ≥ 3.7.1）');
      return;
    }

    const config = { traceUser: true };
    if (this.globalData.envId) {
      config.env = this.globalData.envId;
    }
    wx.cloud.init(config);
  }
});
