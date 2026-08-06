# 「灵感对谈者」— Week 1 Day 1 搭建清单

> 验收标准：小程序能在开发者工具跑起来，云函数能调用。

## 已在本目录完成（代码部分）

- 完整项目结构：`miniprogram/`（前端）+ `cloudfunctions/`（云函数）
- `project.config.json`：导入微信开发者工具即可打开
- `dialogue` 云函数：已实现 `ping` 连通性自检（`start/continue/rollback/load` 为 Week 2 预留）
- `synthesize` / `init-db` 云函数骨架
- 首页「检测云函数连通性」按钮，直连 `dialogue` 云函数验证端到端通路
- `utils/api.js`：统一云函数调用封装

## 需要你手动完成（涉及微信账号 / 工具）

### 1. 准备

- 注册小程序账号并获取 AppID（个人主体即可）：https://mp.weixin.qq.com
- 安装微信开发者工具：https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html
- 开发者工具 → 导入项目 → 选择本目录，AppID 填自己的（不要用游客模式）

### 2. 开通云开发

- 工具顶部点击「云开发」→ 按提示开通并创建环境（如 `linggan-xxxx`）→ 记下**环境 ID**
- 打开 `miniprogram/app.js`，把 `globalData.envId` 填为你的环境 ID

### 3. 创建数据库集合

方式 A（推荐，控制台）：

- 云开发控制台 → 数据库 → 创建集合：`users`、`conversations`、`nodes`

方式 B（云函数）：

- 部署 `init-db` 后调用一次，自动幂等创建以上三个集合

创建完成后，每个集合都要设置权限（控制台 → 数据库 → 点集合名 → 权限设置）：

| 集合 | 推荐权限 | 说明 |
|---|---|---|
| `users` | 仅创建者可读写 | 用户隐私数据 |
| `conversations` | 仅创建者可读写 | 对话内容隐私，禁止公开 |
| `nodes` | 仅创建者可读写 | 追问节点隐私，禁止公开 |

> 本项目所有数据库读写都走云函数，云函数端不受该权限限制；「仅创建者可读写」是最安全的默认项。
> 如果你的控制台版本有「所有用户不可读写」，也可选择它（客户端彻底不能直连数据库）。
> 不要选「所有用户可读」或「所有用户可读写」——职业决策内容属于私密数据。

### 4. 创建索引（控制台 → 数据库 → 集合管理 → 索引管理）

**操作步骤（每个索引重复一次）：**

1. 云开发控制台 → 数据库 → 集合管理
2. 左侧集合列表点选要建索引的集合（如 `nodes`）
3. 顶部页签切换到「**索引管理**」
4. 点击右上角「**＋ 添加索引**」，弹出添加索引对话框
5. 填写：
   - **索引名称**：按下面表格的「索引名称」填写（建议按命名，方便识别）
   - **索引属性**：选「**非唯一**」（默认即可，不要选唯一）
   - **索引字段**：点「添加字段」，依次添加两个字段，每个字段选择字段名 + 排序（升序/降序）
6. 点击「创建索引」完成

> 字段下拉列表如果没有 `conversationId` 等字段（因为集合里还没有数据），可以直接手动输入字段名。

`nodes` 集合需要创建 **3 个组合索引**：

| 索引名称 | 字段 1 | 排序 | 字段 2 | 排序 | 用途 |
|---|---|---|---|---|---|
| `conv_round` | `conversationId` | 升序 | `round` | 升序 | 按对话+轮次查节点 |
| `conv_status` | `conversationId` | 升序 | `status` | 升序 | 查失效/陈旧节点 |
| `conv_parent` | `conversationId` | 升序 | `parentId` | 升序 | 回滚时 BFS 查子节点 |

`conversations` 集合需要创建 **1 个组合索引**：

| 索引名称 | 字段 1 | 排序 | 字段 2 | 排序 | 用途 |
|---|---|---|---|---|---|
| `user_updated` | `userId` | 升序 | `updatedAt` | 降序 | 首页对话列表按最近更新排序 |

`users` 集合无需额外索引（按 `_id` = openid 直接查询，走系统自带主键索引）。

### 5. 部署云函数

在开发者工具中，**不要对 `cloudfunctions` 根目录操作**，而是展开它，对每个函数目录单独操作：

1. 展开 `cloudfunctions`，右键函数目录（如 `init-db`）→「**创建并部署：云端安装依赖（不上传 node modules）**」
   - 选这个即可，依赖会在云端自动安装，不需要本地先执行 `npm install`
   - 不要选「创建并部署：所有文件」（会把本地 node_modules 一起上传，慢且没必要）
2. 部署顺序：`init-db` → `dialogue` → `synthesize`
3. `init-db` 部署完成后，到控制台 → 云函数 → `init-db` →「云端测试」运行一次（幂等创建三个集合；已在控制台手动建过也不影响）

> 本机 PowerShell 若提示禁止运行 npm 脚本，改用 `npm.cmd install`。

### 6. 验证

- 编译小程序，首页点击「检测云函数连通性」→ 显示「云函数连通 ✔」
- 控制台确认三个集合已创建、索引已生效

## 注意事项

- `project.config.json` 中 `appid` 目前是 `touristappid`（游客模式只能预览界面，云开发必须换真实 AppID）
- AI 调用走云函数端新版 API（`cloud.ai()` + `createModel('cloudbase')` + `model: 'hy3'`，wx-server-sdk ≥ 3.0.5-beta.1），旧 `cloud.extend.AI` 已移除；云开发控制台需先开通「AI → 生文模型」
- 小程序基础库建议 ≥ 3.7.1，可在详情 → 本地设置中调整
- 云函数不引入任何第三方 npm 包（实施文档硬约束），当前仅依赖 `wx-server-sdk`
- Week 2 起，`shared/` 目录下的模块在部署时复制到云函数 `shared/` 子目录（实施文档约定）

---

## Day 2（已完成）：DAG 对话数据模型 + 单元测试

- [shared/dag-model.js](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/shared/dag-model.js)：`createNode`（含 `dimensions` 参数）/ `addVersion` / `getActivePathNodes` / `getPathSnapshot` / `detectFuzzy` / `generateId`，与实施文档模块一代码一致
- [test/dag-model.test.js](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/test/dag-model.test.js)：13 个用例，覆盖 Day 2 验收标准（节点创建、版本追加、活跃路径顺序、模糊词检测）
- 测试命令（项目根目录）：`node --test`（Node 内置 test runner，零第三方依赖）

**Day 2 验收标准对照：**

- [x] 创建节点：`meta.dimensions` 正确填充
- [x] 追加版本：version 递增，旧内容进入 versionHistory
- [x] 活跃路径查询：批量查询，按 activePath 顺序返回节点数组
- [x] 模糊词检测：正确识别"还行""感觉"等词汇

---

## Day 3（已完成）：Grill Prompt（职业决策五维度）+ 策略选择器

- [shared/grill-prompt.js](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/shared/grill-prompt.js)：职业决策专用系统提示词（五维度框架 + 追问策略决策树 P0-P4 + 句式模板）+ 开场引导语，按实施文档 6.3 实现
- [shared/strategy-selector.js](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/shared/strategy-selector.js)：策略选择器（模糊词 CLARIFY / 矛盾 CHALLENGE / 缺口检测 / 轮次深度策略 / inferDimension / injectHint），按实施文档 6.4 实现
- 测试：`test/grill-prompt.test.js` + `test/strategy-selector.test.js`，共 21 个新用例，全部通过（全项目 34/34）
- **文档勘误 1 处**：实施文档 6.4 中矛盾检测条件写的是 `score > 0.6`，但 `assessContradiction` 最高只得 0.6 分，会导致 P1 永远不触发；已按文档意图修为 `>= 0.6`，代码中有注释说明

**Day 3 验收标准对照：**

- [x] 系统 Prompt 包含职业决策五维度框架
- [x] 策略选择器每个返回都包含 dimension 字段（synthesize 信号除外）
- [x] inferDimension 能根据关键词正确推断维度
- [x] detectMissingDimension 按五维度顺序检查
- [ ] 实际测试：输入 5 组职业决策场景，追问质量达标（Day 4-5 调优任务）

---

## Day 4-5（进行中）：Prompt 调优实验

原型实验台（**PROTOTYPE，跑完即弃**，结论回写 `shared/` 后删除）：

- [scratch/prompt-tuning/eval.js](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/scratch/prompt-tuning/eval.js) — 附录 B 六个场景 × 每场景 3 轮的交互实验台（6×3=18 轮 ≥ 及格线 15 轮）
  - 默认 fallback 模式：问题来自附录 A，离线验证机制
  - `--cloud` 模式：问题来自真实云 AI（hunyuan），用于正式评分
  - `--auto` 模式：脚本回答，快速验证管道
- [cloudfunctions/tuning](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/cloudfunctions/tuning) — 手动调优云函数（PROTOTYPE）：云端测试里传 `{ history, userInput }`，返回真实 AI 追问 + 策略/维度
  - AI 调用已迁移到新版 API（`cloud.ai()` → `createModel('cloudbase')` → `model: 'hy3'`），部署前需在云开发控制台开通「AI → 生文模型」；旧 `cloud.extend.AI` 已在 wx-server-sdk 4.x 移除（详见 [实施文档 v2.1 修订清单](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/灵感对谈者_实施文档_20260806.md) 附录C）
- [评分表模板.md](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/scratch/prompt-tuning/评分表模板.md) — 1-5 分评分 + "没想到 y/n" 记录表
- [手动调优指南.md](D:/Users/junjie.ren/Desktop/微信小程序开发大赛/scratch/prompt-tuning/手动调优指南.md) — 调优循环、失败模式→修改点对照表、回写流程

**原型机制验证已完成**（自动模式 18 轮跑通），暴露的优先验证项：

1. 矛盾检测不比对历史——场景 5"前轮说不介意收入、本轮说怕降薪"被判为 SOURCE 而非 CHALLENGE
2. 近义词漏检——`inferDimension` 有"薪资"无"薪水/工资"；两侧 `detectFuzzy` 词表不一致
3. fallback 模板按策略循环取用，与用户原话可能错位（如问"你说的'还行'…"但用户说的是"说不上来"）——仅机制验证用，真实 AI 不受影响

**正式评分需两步**：部署 `cloudfunctions/tuning` → `node scratch/prompt-tuning/eval.js --cloud` 逐轮粘贴云端测试返回的 question 并打分。
