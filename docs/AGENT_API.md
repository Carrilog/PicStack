# PicStack Agent API 文档（v1.2）

PicStack 内置了一套面向多 AI Agent / MCP Server / 视觉多模态工作流的本地 HTTP 接口（默认地址：`http://127.0.0.1:41600/api/v1/agent`），支持 Agent 自主发现接口、查询**已打标 / 待打标 / 待打分状态**、读取现有标准标签词表、读取待分析图片（本地路径或 HTTP/Base64），并在**默认防重复覆盖保护**下为单张照片或整组叠图打标签与打分（1～5 星）。

---

## 多 Agent 协作规范（重要）

当任意新的 AI Agent / LLM 接入 PicStack 执行**打标**或**打分**任务时，必须遵守以下协议（接口也会在 `GET /api/v1/agent/schema` 的 `taggingProtocol` 中自动下发，并在写入接口强制校验）：

1. **先查状态，只拉待处理队列**：
   - 打标前先调 `GET /api/v1/agent/tagging-status` 和 `GET /api/v1/agent/queue?scope=images&filter=needs_tagging`（或 `scope=assets&filter=needs_tagging`），只处理 `aiTagged === false` 的图片。不要靠 `tags.length === 0` 判断——小红书等插件采集的新图往往自带噪声话题标签，但 `aiTagged` 仍为 `false`。
   - 打分前先调 `GET /api/v1/agent/queue?scope=assets&filter=unrated`，只处理尚未评分（`rating === 0`）的素材。
2. **已打标 / 已打分图片默认跳过，禁止重复覆盖**：
   - 数据库在 `assets` 与 `media_items` 两层独立记录了 `aiTagged` / `aiTaggedAt` / `aiTaggedBy` / `aiTagVersion`；评分记录在 `assets.rating` 与 `assets.ai_metadata.scoring`。
   - 打标接口（`/annotate`）与打分接口（`/rate`）均**默认 `force: false`**：对已打标或已打分项再次调用会直接拦截并返回 **HTTP `409 Conflict`**（`reason: "already_tagged"` 或 `"already_rated"`），不会覆盖已有结果。
   - **仅当用户明确要求重新打标 / 重新打分时**，才允许传入 `"force": true`。
3. **复用现有标准词表**：打标前先调 `GET /api/v1/agent/taxonomy` 获取当前已有的维度分组（`groupName`）与规范标签名，优先复用已有词表（含 `桌面`、`窗户`、`墙`、`吧台/柜台`、`座椅/沙发`、`地板`、`灯光/吊灯`、`店面/招牌` 等环境支点），避免造出同义词碎片。
4. **组图必须逐张分析打标**：对多图叠图（`isGroup: true`），除了写整组宏观标签外，组内每一张照片都必须单独看无裁剪原图、单独打全维度标签与画面特点描述；若旧组里后来新拖进了未打标单图，整组 `taggingStatus` 会自动变为 `"partial"`，批量写入时会自动跳过已打标的旧图，只处理新增单图。

---

## 接口一览

| 方法与路径 | 用途 |
| :--- | :--- |
| `GET /api/v1/agent/schema` | 自描述接口清单、本地存储路径与多 Agent 协作协议（Agent 接入入口） |
| `GET /api/v1/agent/tagging-status` | 查看全库（或指定文件夹）已打标 / 待打标 / 已打分 / 待打分统计、版本分布及待处理 ID |
| `POST /api/v1/agent/tagging-status/check` | 批量传入 `assetIds` / `imageIds`，一次查询哪些已打标、哪些待打标 |
| `GET /api/v1/agent/taxonomy` | 获取当前词库中按维度分组的标准标签体系（含 `groupName`、颜色与使用次数） |
| `GET /api/v1/agent/queue` | 获取待处理队列（支持 `scope=images\|assets`、`filter=needs_tagging\|already_tagged\|unrated\|rated\|unanalyzed\|untagged\|all`、`excludeTagVersion`） |
| `GET /api/v1/agent/images/:imageId` | 查看单张照片元数据、打标状态（`aiTagged*`）、所属组图上下文与本地路径（加 `?includeBase64=1` 可内联 Base64） |
| `GET /api/v1/agent/images/:imageId/file` | 直接获取图片二进制流（`?variant=thumb` 或 `original`） |
| `POST /api/v1/agent/images/:imageId/annotate` | 为单张照片写入 `aiDescription`、`aiMetadata` 与独立单图标签（默认 `force: false`，已打标返回 `409`） |
| `POST /api/v1/agent/assets/:assetId/annotate` | 批量标注整组叠图及其内部多张照片（支持 `imageAnnotations[].replaceTags`，默认自动跳过已打标项，传 `force: true` 才覆盖） |
| `POST /api/v1/agent/assets/:assetId/rate` | 为素材进行星级打分（`rating: 0..5` + `scoreReason` + `scoreDimensions`），与标签完全解耦，默认 `force: false`（已打分返回 `409`） |
| `POST /api/v1/agent/search` | 按关键词、搜索范围（`searchScope`）、按颜色开关（`searchByColor`）、标签名、色彩、文件夹、分析状态、`taggingStatus` 组合检索素材 |

---

## 快速示例

### 1. 查询全局进度、词表与待处理队列

```bash
# 查看全库打标与打分进度
curl -s "http://127.0.0.1:41600/api/v1/agent/tagging-status"

# 拉取尚未经 AI 打标的图片队列（自动无视小红书原始脏标签）
curl -s "http://127.0.0.1:41600/api/v1/agent/queue?scope=images&filter=needs_tagging&limit=50"

# 拉取尚未打分（rating = 0）的素材队列
curl -s "http://127.0.0.1:41600/api/v1/agent/queue?scope=assets&filter=unrated&limit=50"

# 读取当前已建好的标准标签词表（按维度分组）
curl -s "http://127.0.0.1:41600/api/v1/agent/taxonomy"
```

### 2. 调用打分接口给素材评星（1～5 星）

```bash
curl -X POST "http://127.0.0.1:41600/api/v1/agent/assets/ast_xxx/rate" \
  -H "Content-Type: application/json" \
  -d '{
    "rating": 5,
    "scoreReason": "窗边逆光质感细腻，桌面与绿植层次自然，整组分镜节奏极佳。",
    "scoreDimensions": {
      "lighting": 5,
      "composition": 5,
      "pose": 4.5,
      "color": 5,
      "referenceValue": 5
    },
    "ratedBy": "antigravity"
  }'
```

若该素材此前已打过分（`rating > 0`），不传 `force: true` 时会收到 `HTTP 409`：

```json
{
  "ok": false,
  "skipped": true,
  "reason": "already_rated",
  "message": "Asset is already rated. Skip re-scoring unless the user explicitly requested it (pass force: true).",
  "assetId": "ast_xxx",
  "rating": 5,
  "scoring": { "rating": 5, "ratedAt": 1797920000000, "ratedBy": "antigravity" }
}
```

仅当用户明确要求重新打分时，补充 `"force": true` 即可覆盖（传 `"rating": 0, "force": true` 可清除星级）。

### 3. 批量核对指定图片是否已经打过标

```bash
curl -X POST "http://127.0.0.1:41600/api/v1/agent/tagging-status/check" \
  -H "Content-Type: application/json" \
  -d '{
    "imageIds": ["img_aaa", "img_bbb"],
    "assetIds": ["ast_xxx"]
  }'
```

### 4. 为单张新照片打标（默认防覆盖，已打标会返回 409）

```bash
curl -X POST "http://127.0.0.1:41600/api/v1/agent/images/img_xxx/annotate" \
  -H "Content-Type: application/json" \
  -d '{
    "aiDescription": "日落逆光下的窗边咖啡馆半身人像，暖木桌面与绿树窗景层次分明。",
    "aiMetadata": {
      "style": "日系胶片",
      "lighting": "晴天逆光",
      "environment": ["窗户", "桌面", "墙"]
    },
    "replaceTags": ["人像", "室内", "咖啡馆", "日系胶片", "晴天逆光", "窗户", "桌面", "墙", "坐姿", "半身"],
    "taggedBy": "antigravity",
    "tagVersion": "v1"
  }'
```

若该图此前已被其他 Agent 打过标，上述请求会收到 `HTTP 409`：

```json
{
  "ok": false,
  "skipped": true,
  "reason": "already_tagged",
  "message": "Image is already AI-tagged. Skip re-tagging unless the user explicitly requested it (pass force: true).",
  "imageId": "img_xxx",
  "aiTagged": true,
  "aiTaggedAt": 1797856032301,
  "aiTaggedBy": "antigravity",
  "aiTagVersion": "v1",
  "existingTags": ["人像", "室内", "咖啡馆"]
}
```

### 5. 为整组叠图及其内部每张单图独立打标

```bash
curl -X POST "http://127.0.0.1:41600/api/v1/agent/assets/ast_xxx/annotate" \
  -H "Content-Type: application/json" \
  -d '{
    "aiDescription": "一组复古咖啡馆室内胶片人像，涵盖窗边、桌面、吧台与墙面多个机位。",
    "replaceTags": ["人像", "室内", "咖啡馆", "日系胶片", "暖木质调", "窗户", "桌面", "墙"],
    "rating": 5,
    "taggedBy": "antigravity",
    "tagVersion": "v1",
    "imageAnnotations": [
      {
        "imageId": "img_1",
        "aiDescription": "窗边木圆桌托腮侧望，桌面放冰咖啡与鲜花",
        "replaceTags": ["人像", "室内", "咖啡馆", "日系胶片", "窗户", "桌面", "墙", "坐姿", "托腮", "咖啡饮品", "半身"]
      },
      {
        "imageId": "img_2",
        "aiDescription": "弧形木书架与吧台前地板抱膝蹲坐，旁有虎斑猫",
        "replaceTags": ["人像", "室内", "咖啡馆", "日系胶片", "吧台/柜台", "书架/木桌", "地板", "蹲姿", "宠物/猫狗", "全景"]
      }
    ]
  }'
```

写入后会通过 SSE 实时推送，Mac 端与手机端界面自动刷新展示 AI 画面特点、新标签与星级评分。
