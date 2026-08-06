/**
 * 云函数调用封装
 * 所有 前端 -> 云函数 的通信统一走这里，方便后续统一加 loading / 错误处理。
 */
function callFunction(name, data = {}) {
  return wx.cloud.callFunction({ name, data });
}

function callDialogue(action, payload = {}) {
  return callFunction('dialogue', Object.assign({ action }, payload));
}

module.exports = {
  callFunction,
  callDialogue
};
