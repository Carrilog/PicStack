# AGENTS.md — PicStack AI Agent 开发与接口操作手册

本文件面向接入本仓库进行**二次开发**或调用本地接口执行**视觉分析 / 自动打标 / 星级打分**的 AI Agent（Antigravity、Codex、Claude Code、Cursor 等）。

---

## 1. 项目概览与运行位置

- **技术栈**：Electron（macOS 托盘常驻） + Express 4 + Node 内置 `node:sqlite` + Sharp（缩略图与主色提取） + React 19 / TypeScript / Tailwind v4 / Zustand + Chrome MV3 扩展 + 原生 iOS SwiftUI App。
- **本地服务地址**：`http://127.0.0.1:41600`（桌面端常驻运行，本机访问无需鉴权）。
- **用户真实图库目录**（绝对不要无备份直接覆盖）：
  `~/Library/Application Support/PicStack/library/`
  - `picstack.db`（SQLite WAL 模式，当前 `user_version = 3`）
  - `originals/`（高清原图）
  - `thumbs/`（WebP 缩略图）

---

## 2. 二次开发指南与核心约定

### 目录职责
| 目录 / 文件 | 职责 |
| :--- | :--- |
| `server/src/db.js` | SQLite 建表、幂等字段迁移（`CURRENT_SCHEMA_VERSION` + `ensureColumn`）、双层标签（`asset_tags` / `media_tags`）、筛选检索与统计 |
| `server/src/app.js` | 主 HTTP API（入库 `/ingest`、资源 CRUD、叠图合并/拆出/解散、文件夹/标签管理、局域网同步、SSE `broadcastUpdate`） |
| `server/src/routes/agent.js` | 面向 AI Agent 的独立路由 `/api/v1/agent/*`（自描述协议、状态检查、词表发现、防覆盖打标与星级打分） |
| `server/test/api.test.js` | 完整端到端与数据库迁移测试（使用临时目录，绝不碰真实用户库） |
| `web/src/` | React 桌面端与手机 PWA（`store/useLibraryStore.ts`、`api/client.ts`、`components/`、`utils/offlineMedia.ts`） |
| `desktop/main.mjs` | Electron 窗口、菜单栏托盘、主题切换 IPC，以及在进程内启动 Express 服务 |
| `extension/` | Chrome / Edge MV3 采集扩展（小红书 & Instagram 轮播抓图） |
| `ios/PicStackMobile/` | 原生 iOS SwiftUI 客户端，通过局域网同步接口与桌面端通信 |

### 强制工程纪律
1. **Schema 迁移必须幂等且保数据**：
   - 新增列必须同时加入 `CREATE TABLE` 和 `ensureColumn(db, table, col, def)`，并递增 `CURRENT_SCHEMA_VERSION`。
   - `createDatabase()` 检测到旧库升级前会自动生成 `picstack.db.v{old}-{ts}.bak` 备份，切勿删除该保护。
2. **所有写接口必须广播 SSE**：写完数据库后调用 `broadcastUpdate(reason, payload)`，通知桌面端、移动端与扩展即时刷新。
3. **维护拆图 / 合并 / 解散的状态一致性**：修改 `split` / `merge` / `dissolve` 时必须同步保留 `ai_description`、`ai_metadata`、`ai_analyzed_at`、`ai_tagged_at`、`ai_tagged_by`、`ai_tag_version` 以及单图独立标签。
4. **改完后必须运行验证**：
   ```bash
   npm test            # 运行全部后端接口与迁移测试（需允许绑定 127.0.0.1 临时端口）
   npm run build:web   # 校验 TypeScript 类型并构建前端 dist/
   ```
5. **后端代码生效提醒**：
   - 用户日常通过 `/Applications/PicStack.app` 运行内嵌的 `server/src/`。
   - 修改 `server/src/` 或 `web/src/` 后，开发调试可先退出桌面端再运行 `npm run dev`；若要正式生效到本机桌面端，执行 `npm run dist:mac:dir` 生成 `release/mac-arm64/PicStack.app`，退出旧应用后覆盖 `/Applications/PicStack.app` 并重启。
6. **不要提交运行产物与个人状态**：`web/dist/`、`release/`、`*.db`、`xcuserdata/` 均已在 `.gitignore` 中忽略。

---

## 3. 调用接口执行「自动打分」（1～5 星评分 SOP）

当用户要求你给 PicStack 里的图片/组图**打分（评星）**时，严格遵循以下流程：

1. **先查打分进度与未打分队列**：
   ```bash
   curl -s "http://127.0.0.1:41600/api/v1/agent/tagging-status"
   curl -s "http://127.0.0.1:41600/api/v1/agent/queue?scope=assets&filter=unrated&limit=50"
   ```
   - `filter=unrated` 只返回 `rating === 0` 的素材；已有星级的素材默认跳过。
2. **读取无裁剪原图进行视觉评估**：
   - 从队列项中直接读取 `images[].originalPath`（或 `thumbPath`），或通过 `GET /api/v1/agent/images/:imageId/file?variant=original`（或 `?includeBase64=1`）送入视觉模型。
   - 建议参考维度（1～5 分）：光线质感（`lighting`）、构图与环境借景（`composition`）、人物美姿神态（`pose`）、色彩氛围（`color`）、实战复刻参考价值（`referenceValue`）。
3. **提交星级评分（带防重复覆盖守卫）**：
   ```bash
   curl -X POST "http://127.0.0.1:41600/api/v1/agent/assets/<assetId>/rate" \
     -H "Content-Type: application/json" \
     -d '{
       "rating": 5,
       "scoreReason": "自然逆光层次通透，环境借景（窗框+桌面+绿植）与动作自然度极高，可直接做外拍模板。",
       "scoreDimensions": { "lighting": 5, "composition": 5, "pose": 4.5, "color": 5, "referenceValue": 5 },
       "ratedBy": "your-agent-name"
     }'
   ```
   - **默认 `force: false`**：若该素材已有评分（`rating > 0`），接口会返回 **`HTTP 409`**（`reason: "already_rated"`），绝不误覆盖已有分数；该接口也不会触碰任何标签或 `aiTagged` 状态。
   - **仅当用户明确要求重新打分**时才传 `"force": true`（传 `"rating": 0, "force": true` 可重置评分）。

---

## 4. 调用接口执行「自动打标」（多 Agent 防重复 SOP）

当用户要求你给新图片**打标签**时，严格遵循以下协议（服务端同样会在 `GET /api/v1/agent/schema` 中下发并强制校验）：

1. **先查状态与待打标队列**（禁止使用 `tags.length === 0` 判断——小红书抓图会自带噪声话题标签）：
   ```bash
   curl -s "http://127.0.0.1:41600/api/v1/agent/tagging-status"
   curl -s "http://127.0.0.1:41600/api/v1/agent/queue?scope=images&filter=needs_tagging&limit=50"
   ```
   - 若要批量核对指定 ID 是否已经打过标，调 `POST /api/v1/agent/tagging-status/check`。
2. **先读现有标准标签词表，杜绝造同义词**：
   ```bash
   curl -s "http://127.0.0.1:41600/api/v1/agent/taxonomy"
   ```
   - 现有 9 大规范维度：`场地空间`、`风格氛围`、`穿搭季节`、`光影色调`、`借景支点`（含 `桌面`、`窗户`、`墙`、`吧台/柜台`、`座椅/沙发`、`地板`、`灯光/吊灯`、`店面/招牌`、`树/树荫` 等环境支点）、`姿势神态`、`道具互动`、`景别机位`、`素材形态`。
   - 若确实需要新增规范词，先调 `POST /api/v1/tags` 指定好 `groupName` 与对应维度颜色，再给图片打标。
3. **无裁剪高清看图，组图内每张照片必须单独分析、单独打标**：
   - 切勿只看小裁剪缩略图或把整组标签直接糊弄套给所有子图；组内每张图应分别看清环境元素（桌面、窗户、墙面、光影、道具、姿势、景别机位），通过 `imageAnnotations`（带 `replaceTags` + `aiDescription` + `aiMetadata`）或 `POST /api/v1/agent/images/:imageId/annotate` 逐张独立写入。
   - 替换小红书噪声标签后，可检查 `GET /api/v1/tags` 并清理 `count === 0` 的垃圾标签。
4. **尊重 `409 already_tagged` 防覆盖守卫**：
   - `POST .../annotate` 默认 `force: false`；对已 `aiTagged: true` 的图片/素材重复打标会直接收到 **`HTTP 409`**。
   - **除非用户明确要求「重新打标」或「给老图补充某类标签」**，否则永远不要传 `force: true`（增量补充时请用 `addTags` + `force: true`，避免抹掉原有标签）。

---

## 5. 接口速查表

| 方法与路径 | 用途 |
| :--- | :--- |
| `GET /api/v1/health` | 检查服务存活、数据库 Schema 版本与统计信息 |
| `GET /api/v1/agent/schema` | 自描述接口清单、本地路径与 `taggingProtocol` |
| `GET /api/v1/agent/tagging-status` | 全库已打标/待打标/已打分/待打分进度总览 |
| `POST /api/v1/agent/tagging-status/check` | 批量查询指定 `assetIds` / `imageIds` 的打标状态 |
| `GET /api/v1/agent/taxonomy` | 读取按维度分组的规范标签词表 |
| `GET /api/v1/agent/queue` | 拉取待处理队列（`needs_tagging` / `already_tagged` / `unrated` / `rated` / `all`） |
| `GET /api/v1/agent/images/:imageId` | 单图详情、路径、标签状态（`?includeBase64=1` 可内联图） |
| `GET /api/v1/agent/images/:imageId/file` | 直接拉取图片二进制（`?variant=original\|thumb`） |
| `POST /api/v1/agent/images/:imageId/annotate` | 单图打标与写描述（默认 `force: false`，防覆盖 409） |
| `POST /api/v1/agent/assets/:assetId/annotate` | 整组及组内多图批量打标（默认 `force: false`，防覆盖 409） |
| `POST /api/v1/agent/assets/:assetId/rate` | 素材星级打分 0～5 星 + 评分维度（默认 `force: false`，防覆盖 409） |
| `POST /api/v1/agent/search` | 多条件结构化检索（关键词、标签交集、色彩、文件夹、`taggingStatus`） |
