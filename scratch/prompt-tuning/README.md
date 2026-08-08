# PROTOTYPE — Prompt 调优实验台（Day 4-5）

> ⚠️ **一次性原型，跑完即弃（WIPE ME）**。它回答的问题是：
> "当前的 Grill Prompt + 策略选择器，在附录 B 场景下的追问质量是否达到及格线？"
> 验证通过的结论要**回写**到 `shared/grill-prompt.js` 与 `shared/strategy-selector.js`（并记入实施文档 v2.1 修订清单），原型本身不进入正式代码。

## 一、快速开始

```bash
# 交互模式：跑全部 6 个场景，每场景 3 轮（问题来自附录A fallback，离线可跑）
node scratch/prompt-tuning/eval.js

# 只看某个场景
node scratch/prompt-tuning/eval.js --scenario 5

# 自动模式：脚本回答，不询问评分，用于快速验证管道机制
node scratch/prompt-tuning/eval.js --auto

# 真实云AI模式：问题从 tuning 云函数获取（需要先部署，见下）
node scratch/prompt-tuning/eval.js --cloud

# 深度思考组（对照实验B组）
node scratch/prompt-tuning/eval.js --cloud --thinking high

# 两组都跑完后对比结果
node scratch/prompt-tuning/eval.js --compare
```

## 二、两种问题来源

### 模式 1：fallback（默认，离线）

问题来自实施文档附录 A 的 `FALLBACK_QUESTIONS`，按策略选择器输出的 strategy 取对应模板。
作用是**验证机制**（策略→维度→问题→评分链路），不代表真实 AI 质量。

### 模式 2：真实云 AI（hunyuan）

1. **开通生文模型**：云开发控制台 → 左侧「AI」→「生文模型」→ 开通混元 `hy3`（未开通会报"模型未开通"）
2. 在微信开发者工具中部署 `cloudfunctions/tuning`（PROTOTYPE 云函数，右键 → 创建并部署：云端安装依赖）
3. 找「云端测试」按钮（2.01 版本）：
   - 左侧文件树展开 `cloudfunctions/tuning`，**单击打开 `index.js`**
   - 编辑器顶部会出现云函数专属工具栏，「云端测试」按钮就在这里（"上传并部署"旁边，带云朵/播放图标）
   - 如果没有这个按钮：点顶部工具栏「云开发」→ 云开发控制台 → 左侧「云函数」→ 点 `tuning` → 页面右上/详情区有「云端测试」，效果相同
   - 前提：函数必须先部署，否则会提示先上传
4. 在云端测试面板粘贴 `eval.js --cloud` 每轮打印的 JSON payload（形如 `{ "history": [...], "userInput": "..." }`），点「运行」
5. 把返回结果里的 `question` 粘贴回终端，继续下一轮

> **AI 调用说明**：`tuning/index.js` 使用新版 API（`cloud.ai()` + `createModel('cloudbase')` + `model: 'hy3'`）。
> 旧 API `cloud.extend.AI` 在 wx-server-sdk 4.x 已移除；若报 `Cannot read properties of undefined (reading 'AI')`，说明云端仍跑着旧代码，重新部署即可。
> 返回 `error` 字段时，最常见原因是「生文模型未开通」或模型名写错。

> 只有真实云 AI 跑出来的分数才算数；fallback 只能验证管道。

### 模式 3：对照实验（快思考 vs 深度思考，Day 5）

hy3 默认是快思考（不加 `reasoning_effort` 参数）。要验证"深度思考"是否真的能提高追问质量，按下面流程跑两组（每组 6 场景 × 3 轮 = 18 轮，题目和回答脚本完全一致，唯一变量是思考模式）：

1. **部署**：`cloudfunctions/tuning` 已支持 `reasoning` 入参（`fast` / `low` / `medium` / `high`），重新部署一次即可
2. **A 组（对照组，快思考）**：`node scratch/prompt-tuning/eval.js --cloud`（默认 fast）
3. **B 组（实验组，深度思考）**：`node scratch/prompt-tuning/eval.js --cloud --thinking high`
4. **对比**：`node scratch/prompt-tuning/eval.js --compare`，并排显示每组每轮评分/"没想到"，并输出命中率差和平均分差

每组结果自动保存到 `scratch/prompt-tuning/results/`（`fast.json/.md` 和 `thinking-high.json/.md`），不会互相覆盖；重跑同组会覆盖旧文件。

注意：`--cloud` 模式下每轮会把带 `reasoning` 字段的 JSON payload 打印出来，粘贴进云端测试即可；评分照旧（1-5 + y/n）。

结论回写：若 B 组命中率明显更高 → 正式 dialogue 云函数写入 `reasoning_effort`（建议 medium 起步，high 用于复杂轮次）；若差距不大 → 用 fast，省延迟省 token。

## 三、及格线判定（文档原文）

> Day 4-5 及格线：**"15轮追问中对AI的追问产生了'这个追问角度我没想到'的感觉"**

实验台的默认判定口径（可在脚本头部调整）：

- 总轮数 ≥ 15（6 场景 × 3 轮 = 18 轮，天然满足）
- "没想到"命中率 ≥ 50%（记录每轮 y/n）

## 四、回写位置

| 发现的问题 | 改哪里 |
|---|---|
| 追问太泛/不给方向 | `shared/grill-prompt.js` 的【追问句式模板】与决策树 |
| 策略选错 | `shared/strategy-selector.js` 的 `analyze` 优先级 |
| 维度推断错 | `shared/strategy-selector.js` 的 `inferDimension` 关键词表 |
| 模糊词漏检 | 两侧 `detectFuzzy` 词表（建议日后收敛到 `shared/constants.js`） |
| 矛盾没识别 | `assessContradiction`（当前不比对历史，见调优指南 §6） |
