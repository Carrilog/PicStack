# PicStack（叠图）

[![CI](https://github.com/Carrilog/PicStack/actions/workflows/ci.yml/badge.svg)](https://github.com/Carrilog/PicStack/actions/workflows/ci.yml)
[![Release](https://github.com/Carrilog/PicStack/actions/workflows/release.yml/badge.svg)](https://github.com/Carrilog/PicStack/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

专为视觉参考与灵感收集打造的 **macOS 桌面端叠图图片管理工具**（Eagle 极简深色风格），原生支持**多张照片叠加展示为组图**、**无限自由画布原地展开平铺**、**小红书帖子一键采集为组图**，以及 **iPhone 局域网扫码实时同步（PWA 离线缓存）**。

---

## 核心特性

- **物理叠卡式组图展示**
  - 组图以多张实体照片微倾斜错位叠加的形式呈现在画布上，角标简洁提示张数。
  - 鼠标悬浮时背卡自然微扇展开，**左右划过卡片即可原地翻页浏览整组照片**。
  - 任意两张图片/组图**拖到一起松开即可叠加合并为组图**，多选后 `⌘ + G` 也可一键合并；右侧检查器随时支持组内排序、设为封面、拆出单张为散图或整组解散。
- **瀑布流 / 网格 / 无限自由画布三视图**
  - 自由画布支持平滑缩放、拖拽自由排版；**双击叠图可直接在画布上展开为网格或横向胶片拼图**，随时一键「叠起」。
  - 沉浸式组图灯箱支持键盘翻页、滚轮缩放与「全组拼图」连看。
- **Eagle 风格标签、色彩与多级文件夹**
  - 自动提取图片主色板，支持点击色条按相近色调反查素材；支持标签管理、多维筛选（仅组图/仅散图、色彩、评分、标签）、多级文件夹树与拖拽归档。
- **Chrome / Edge 采集扩展（内置于 Mac App，亦可在 `extension/` 获取）**
  - **小红书帖子一键存为组图**：在小红书笔记详情页或信息流弹窗自动浮现「叠图收藏组图」按钮，一次提取整篇高清原图、标题、文案、作者及 `#话题标签`。
  - **通用网页批量抓图**：按 `Alt + Shift + S` 或右键打开可视化抓图浮窗，自由选择「打包存为叠图组图」或「存为散图」。
  - **拖拽采集与暂存组图篮**：拖拽网页图片时底部自动滑出浮窗，可单图速存或连续拖入多图进「组图篮」打包入库。
- **macOS 原生桌面体验 + 手机局域网扫码同步**
  - 原生 macOS 隐藏式标题栏与菜单栏常驻托盘，关闭窗口后后台同步服务（端口 `41600`）持续在线，浏览器插件与手机随时可用。
  - 点击右上角二维码图标，用 iPhone 相机扫码即可在家庭 Wi-Fi 下打开手机端，在 Safari「添加到主屏幕」即可免续签全屏使用，支持相册多选上传组图与一键离线缓存缩略图。

---

## 安装与使用（macOS Apple Silicon）

### 方式一：下载 Release 安装包（推荐）

1. 前往 [GitHub Releases](https://github.com/Carrilog/PicStack/releases) 下载 `PicStack-x.x.x-arm64.dmg`，拖入「应用程序」文件夹。
2. 由于本软件尚未购买 Apple 公证签名，首次打开若提示「已损坏」或「无法验证开发者」，在终端执行一次：
   ```bash
   xattr -cr /Applications/PicStack.app
   ```
   然后即可正常双击打开。
3. **安装 Chrome / Edge 插件**：
   - 打开 PicStack 后，点击顶部菜单栏「文件 → 打开 Chrome 扩展目录」（或在「手机同步」弹窗中点击「打开插件目录」）。
   - 在浏览器打开 `chrome://extensions` → 开启右上角「开发者模式」→ 点击「加载已解压的扩展程序」→ 选择刚才打开的 `extension` 文件夹即可。

> **本地数据目录**：Mac App 默认将原图、缩略图与 SQLite 数据库存储在 `~/Library/Application Support/PicStack/library`（可通过菜单栏「文件 → 打开本地图库文件夹」直达）。

---

### 方式二：源码开发与本地打包

环境要求：Node.js 22.5+（推荐 Node 24+，使用内置 `node:sqlite`）。

```bash
git clone https://github.com/Carrilog/PicStack.git
cd PicStack
npm run install:all
```

常用命令：

```bash
# 运行前端 + 后端热更新开发（浏览器访问 http://localhost:5173）
npm run dev

# 启动 macOS Electron 桌面端开发预览
npm run desktop:dev

# 本地打包 macOS arm64 .app 与 .dmg 安装包（产物位于 release/）
npm run dist:mac

# 运行后端全流程自动化测试
npm test
```

### 发布新版本（GitHub Actions 自动构建 `.dmg`）

推送版本标签后，GitHub Actions 会自动在 Apple Silicon 运行器上构建并发布 `.dmg`、`.zip` 与 Chrome 扩展包到 GitHub Releases：

```bash
git tag v1.0.0
git push origin v1.0.0
```

---

## 目录结构

```text
PicStack/
├── desktop/          # Electron macOS 主进程、菜单栏托盘与 IPC 桥接
├── server/           # Express + SQLite + Sharp 缩略图/主色提取 + SSE 实时同步服务
├── web/              # React 19 + TypeScript + Tailwind v4 桌面端与手机 PWA 界面
├── extension/        # Chrome / Edge MV3 浏览器扩展（小红书组图 + 网页批量采集）
├── scripts/          # 开发启动脚本与 macOS .icns 图标构建脚本
└── .github/workflows # CI 测试与 macOS Release 自动打包工作流
```
