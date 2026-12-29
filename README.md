# PicStack（叠图）

[![CI](https://github.com/Carrilog/PicStack/actions/workflows/ci.yml/badge.svg)](https://github.com/Carrilog/PicStack/actions/workflows/ci.yml)
[![Release](https://github.com/Carrilog/PicStack/actions/workflows/release.yml/badge.svg)](https://github.com/Carrilog/PicStack/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

专为视觉参考、人像摄影策划与灵感收集打造的 **macOS 桌面端叠图图片管理工具**，原生支持**多张照片叠加为组图**、**无限自由画布原地展开平铺**、**小红书 & Instagram 多图一键采集**、**iPhone 局域网同步（PWA + 原生 iOS App）**，以及面向多 AI Agent / 视觉大模型的 **本地标准化打标 & 星级打分接口（Agent API v1.2）**。

---

## 核心特性

- **物理叠卡式组图展示**
  - 组图以多张实体照片微倾斜错位叠加呈现，鼠标悬浮微扇展开，左右划过卡片原地翻页。
  - 任意两张图片/组图拖到一起松开即可叠加合并（或 `⌘ + G`），支持组内排序、设封面、拆出单张、整组解散（拆图/合并/解散自动保留单图标签与 AI 标注状态）。
- **瀑布流 / 网格 / 无限自由画布 & 多套主题**
  - 支持 Liquid Glass（深色/浅色液态玻璃）与 Classic Dark 经典深色三套桌面主题；自由画布支持双击叠图原地网格/胶片展开。
- **双层标签体系、精准范围检索、主色板反查与多级文件夹**
  - 支持按**仅标题 / 仅标签 / 标题+标签 / 全部**切换搜索范围，以及独立的**按颜色搜索开关**（默认关闭，防止「咖啡」误命中「咖啡色」或棕色调画面；开启后支持色词 HSL 匹配与主色板反查）。
  - 同时支持**整组共用标签**与**组内每张照片独立标签**，多标签筛选为 AND 交集且自动穿透组内单图。
- **Chrome / Edge 采集扩展（`extension/`）**
  - 支持小红书与 Instagram 多图轮播原图嗅探，采集时支持剔除不要的照片、切换「叠图组图 / 散图」、实时选建文件夹。
- **桌面托盘常驻 + 手机端同步（PWA & `ios/` 原生 App）**
  - 关闭窗口后本地同步与 Agent 服务（端口 `41600`）常驻在线，扫码即可在家庭 Wi-Fi 或个人热点下通过手机 PWA（支持离线缓存）或原生 SwiftUI iOS App 同步查看。
  - 原生 iOS 端支持离线预览/原图缓存、横竖混排叠卡自适应裁切与灯箱拼图，覆盖安装自动保留本地缓存。
- **AI Agent 标准化接口 v1.2（打标 + 星级打分 + 防重复覆盖）**
  - 提供完整 `/api/v1/agent/*` 接口（见 [docs/AGENT_API.md](docs/AGENT_API.md) 与 [AGENTS.md](AGENTS.md)），内置 `aiTagged` 状态追踪、标准词表自发现、待打标/待打分队列，以及默认 `force: false` 的 **HTTP `409` 防重复覆盖守卫**。

---

## 安装与使用（macOS Apple Silicon）

### 方式一：下载 Release 安装包（推荐）

1. 前往 [GitHub Releases](https://github.com/Carrilog/PicStack/releases) 下载 `PicStack-x.x.x-arm64.dmg`，拖入「应用程序」文件夹。
2. 首次打开若提示「已损坏」或「无法验证开发者」，执行：
   ```bash
   xattr -cr /Applications/PicStack.app
   ```
3. **安装 Chrome / Edge 扩展**：打开 PicStack → 顶部菜单「文件 → 打开 Chrome 扩展目录」→ 在 `chrome://extensions` 开启开发者模式并「加载已解压的扩展程序」。

> **数据安全与无损覆盖升级**：所有原图、缩略图与 SQLite 数据库独立存储在 `~/Library/Application Support/PicStack/library`（不在 `.app` 内）。覆盖替换 `PicStack.app` 不会丢失数据，跨 Schema 版本迁移前会自动生成 `.bak` 备份。

### 方式二：源码开发与本地打包

环境要求：**Node.js 22.5+**（使用内置 `node:sqlite`，推荐 Node 24+）。

```bash
git clone https://github.com/Carrilog/PicStack.git
cd PicStack
npm run install:all

# 启动前后端热更新开发（前端 http://localhost:5173，后端 http://127.0.0.1:41600）
npm run dev

# 启动 Electron 桌面端开发预览
npm run desktop:dev

# 运行全套后端自动化测试（覆盖组图生命周期、数据库迁移、Agent 防重复打标与打分）
npm test

# 仅校验并构建前端产物
npm run build:web

# 本地打包 macOS arm64 .app（输出至 release/mac-arm64/PicStack.app）与 .dmg
npm run dist:mac:dir   # 仅打 .app 目录（调试/快速覆盖 /Applications 推荐）
npm run dist:mac       # 打完整 .dmg 与 .zip
```

### 方式三：原生 iOS 伴侣 App（`ios/PicStackMobile`）

1. 使用 Xcode 打开 `ios/PicStackMobile.xcodeproj`（要求 iOS 17+），在 Signing & Capabilities 中选择你的开发者 Team 后直接编译安装到 iPhone / iPad。
2. 首次打开扫码连接电脑端 `41600` 端口即可一键离线同步全库缩略图或无损原图。
3. **无损覆盖更新**：本地离线索引与图片缓存在 App 沙盒 `Application Support/PicStackLibrary/` 中；后续拉取新代码后，只要保持相同 Bundle ID 与签名 Team 直接通过 Xcode 覆盖安装（不要先手动卸载），已缓存图片会完整保留。

---

## 🤖 给其他 AI Agent / 开发者：继续开发与接口调用指南

> 如果你是接手这个仓库的 AI Agent（Antigravity / Codex / Claude Code / Cursor 等），请优先阅读根目录的 **[AGENTS.md](AGENTS.md)** 以及完整接口规范 **[docs/AGENT_API.md](docs/AGENT_API.md)**。下面是核心速查。

### 1. 代码架构与二次开发须知

```text
PicStack/
├── desktop/                # Electron 主进程（托盘、菜单、主题 IPC、内嵌启动 server）
├── server/
│   ├── src/
│   │   ├── db.js           # SQLite Schema（当前 v3）、幂等迁移、双层标签与状态查询
│   │   ├── app.js          # Express 主路由、媒体入库、叠图合并/拆出/解散、SSE 推送
│   │   ├── routes/agent.js # Agent API v1.2（状态查询、词表、队列、防覆盖打标与打分）
│   │   └── utils/          # Sharp 缩略图与主色提取、下载器、局域网 IP
│   └── test/api.test.js    # Node 内置测试套件（npm test）
├── web/                    # React 19 + TypeScript + Tailwind v4 + Zustand（桌面 & PWA）
├── extension/              # Chrome / Edge MV3 采集扩展（小红书 & Instagram）
├── ios/                    # 原生 SwiftUI 伴侣 App（PicStackMobile.xcodeproj）
├── scripts/                # 开发启动、图标生成、AI 仿拍策划生成脚本
├── docs/AGENT_API.md       # Agent HTTP 接口详细文档
└── AGENTS.md               # 面向 AI Agent 的工程约束与操作 SOP
```

**继续开发时的 5 条关键约束**：
1. **数据库变更必须向前兼容**：新增列统一写在 `server/src/db.js` 的 `ensureColumn(...)` 中并递增 `CURRENT_SCHEMA_VERSION`，升级旧库前会自动生成 `.bak` 备份；切勿破坏旧字段。
2. **变更数据必须触发 SSE 同步**：任何新增写接口完成后都应调用 `broadcastUpdate(reason, payload)`，保证 Mac 端与手机端实时无感刷新。
3. **保护单图与整组元信息一致性**：涉及组图拆分（`split`）、合并（`merge`）、解散（`dissolve`）的改动，务必保留 `ai_tagged_at`、`ai_tagged_by`、`ai_tag_version`、`ai_description` 及单图独立标签。
4. **改完代码后必须跑回归验证**：`npm test`（后端与迁移测试）+ `npm run build:web`（TypeScript 类型与前端打包）。
5. **让运行中的本地 41600 端口生效**：如果本机正在运行 `/Applications/PicStack.app`，改完 `server/src/` 后需重新打包并覆盖 `/Applications/PicStack.app` 后重启（或退出桌面端后用 `npm run dev:server` 调试）。

---

### 2. 调用本地接口自动「打分」（1～5 星评分）

PicStack 本地服务默认监听 `http://127.0.0.1:41600`（本地环回无需鉴权）。**打分与打标相互独立**，给已打标素材打分不会触发标签覆盖冲突，且同样内置防重复打分守卫（默认 `force: false`）。

#### 第一步：拉取「尚未打分」的素材队列
```bash
# 查看全库打标与打分总进度（含 ratedAssets / unratedAssets）
curl -s "http://127.0.0.1:41600/api/v1/agent/tagging-status"

# 只拉取尚未打分（rating = 0）的素材列表
curl -s "http://127.0.0.1:41600/api/v1/agent/queue?scope=assets&filter=unrated&limit=20"
```
返回结果中每张图片都包含本地绝对路径 `originalPath` / `thumbPath` 以及 HTTP 二进制接口 `/api/v1/agent/images/:imageId/file`（或加 `?includeBase64=1` 获取 Base64），视觉大模型可直接读图评估光影、构图、美姿与参考价值。

#### 第二步：调用打分接口写入星级（1～5 星）与评分依据
```bash
curl -X POST "http://127.0.0.1:41600/api/v1/agent/assets/ast_xxx/rate" \
  -H "Content-Type: application/json" \
  -d '{
    "rating": 5,
    "scoreReason": "逆光树影层次通透、人物神态松弛自然，多机位分镜可直接用于外拍复刻。",
    "scoreDimensions": {
      "lighting": 5,
      "composition": 5,
      "pose": 4.5,
      "color": 5,
      "referenceValue": 5
    },
    "ratedBy": "your-agent-name"
  }'
```
- **防重复覆盖保护**：如果该素材此前已经打过分（`rating > 0`），不传 `force: true` 时服务端会直接返回 **`HTTP 409 Conflict`**（`reason: "already_rated"`）并附带已有分数与评分理由，避免多个 Agent 互相覆盖。
- **用户明确要求重新打分时**：在请求体里加上 `"force": true` 即可覆盖更新（传 `"rating": 0, "force": true` 可清空评分）。
- 也可以直接通过通用更新接口 `PATCH /api/v1/assets/:assetId` 传入 `{"rating": 4}` 修改星级，或在新图首次打标时于 `POST /api/v1/agent/assets/:assetId/annotate` 中一并写入 `rating`。

---

### 3. 调用本地接口自动「打标」（防重复 + 组图逐张分析）

1. **先查入口协议与待打标队列**（千万不要靠 `tags.length === 0` 判断，因为小红书抓图会自带垃圾话题标签）：
   ```bash
   curl -s "http://127.0.0.1:41600/api/v1/agent/schema"
   curl -s "http://127.0.0.1:41600/api/v1/agent/queue?scope=images&filter=needs_tagging&limit=50"
   ```
2. **先读现有标准词表**（复用已有分组维度与规范词，重点包含 `桌面`、`窗户`、`墙`、`吧台/柜台`、`树/树荫` 等环境支点标签）：
   ```bash
   curl -s "http://127.0.0.1:41600/api/v1/agent/taxonomy"
   ```
3. **写入标签与画面描述**：
   - 单图：`POST /api/v1/agent/images/:imageId/annotate`
   - 整组及组内逐张：`POST /api/v1/agent/assets/:assetId/annotate`（在 `imageAnnotations` 里为组内**每一张照片**单独传入 `imageId`、`aiDescription`、`replaceTags`）
   - **默认 `force: false`**：对已打标照片重复调用会返回 **`HTTP 409 already_tagged`**；除非用户明确要求重打/补充，否则不要传 `force: true`。

详细字段说明与返回结构见 **[docs/AGENT_API.md](docs/AGENT_API.md)** 与 **[AGENTS.md](AGENTS.md)**。
