# PicStack Agent API 文档（v1.1）

PicStack 内置了一套面向 AI Agent / MCP Server / 视觉多模态工作流的本地 HTTP 接口（默认地址：`http://127.0.0.1:41600/api/v1/agent`），支持 Agent 自主发现接口、读取待分析图片（本地文件路径或 HTTP/Base64）、写入视觉特点描述与结构化属性，以及为单张照片或整组叠图打标签。

## 接口一览

| 方法与路径 | 用途 |
| :--- | :--- |
| `GET /api/v1/agent/schema` | 自描述接口清单与本地存储路径（Agent 接入入口） |
| `GET /api/v1/agent/queue` | 获取待分析 / 未打标的图片或组图队列（支持 `scope=images\|assets`、`filter=unanalyzed\|untagged\|all`） |
| `GET /api/v1/agent/images/:imageId` | 查看单张照片元数据、所属组图上下文、原图与缩略图本地绝对路径（加 `?includeBase64=1` 可直接内联 Base64） |
| `GET /api/v1/agent/images/:imageId/file` | 直接获取图片二进制流（`?variant=thumb` 或 `original`） |
| `POST /api/v1/agent/images/:imageId/annotate` | 为单张照片写入 `aiDescription`、`aiMetadata`、备注与独立单图标签（可选同步到所属组图） |
| `POST /api/v1/agent/assets/:assetId/annotate` | 一次为整组叠图及其内部多张照片批量写入特点描述与标签 |
| `POST /api/v1/agent/search` | 按关键词、标签名、色彩、文件夹、分析状态组合检索素材 |

## 快速示例

### 1. 拉取待分析图片队列

```bash
curl "http://127.0.0.1:41600/api/v1/agent/queue?scope=images&filter=unanalyzed&limit=10"
```

返回结果中每张图均带有 `originalPath`、`thumbPath` 与 `thumbEndpoint`，本地 Agent 可直接读取文件或通过 HTTP 拉取给多模态模型。

### 2. 为单张照片写入画面特点与独立标签

```bash
curl -X POST "http://127.0.0.1:41600/api/v1/agent/images/img_xxx/annotate" \
  -H "Content-Type: application/json" \
  -d '{
    "aiDescription": "日落逆光下的日系胶片半身人像，暖橙与深蓝冷暖对比强烈，浅景深虚化背景。",
    "aiMetadata": {
      "style": "日系胶片",
      "lighting": "逆光暖调",
      "composition": "三分法半身",
      "mood": "情绪感"
    },
    "addTags": ["日系胶片", "逆光", "冷暖对比"],
    "propagateTagsToAsset": false
  }'
```

### 3. 批量标注整组叠图与组内单图

```bash
curl -X POST "http://127.0.0.1:41600/api/v1/agent/assets/ast_xxx/annotate" \
  -H "Content-Type: application/json" \
  -d '{
    "aiDescription": "一组 4 张傍晚海边胶片情绪人像，统一偏青橙色调。",
    "addTags": ["海边", "青橙色调", "胶片人像"],
    "imageAnnotations": [
      { "imageId": "img_1", "aiDescription": "远景背影剪影", "addTags": ["背影", "远景"] },
      { "imageId": "img_2", "aiDescription": "侧脸近景特写", "addTags": ["侧脸", "特写"] }
    ]
  }'
```

写入后会通过 SSE 实时推送，Mac 端与手机端界面自动刷新展示 AI 画面特点与新标签。
