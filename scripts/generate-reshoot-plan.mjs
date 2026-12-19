#!/usr/bin/env node
/**
 * PicStack AI Reshoot Plan Generator (CLI Prototype)
 *
 * Reads a selected asset/group from the PicStack library, prepares labeled
 * individual images + a stitched contact sheet via sharp, runs two parallel
 * local CLI calls (Codex CLI via ChatGPT login), and renders a standalone
 * interactive `仿拍策划_Checklist.html` with embedded reference thumbnails.
 *
 * Usage:
 *   node scripts/generate-reshoot-plan.mjs --asset ast_iWn8WV9bO5ih \
 *     --out ../shooting-plan-templates/样板_游走在街巷的日常松弛感_仿拍策划.html
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const defaultDataDir =
  process.env.PICSTACK_DATA_DIR ||
  path.join(os.homedir(), 'Library', 'Application Support', 'PicStack', 'library');
const defaultTemplatePath = path.resolve(
  projectRoot,
  '../shooting-plan-templates/仿拍策划_Checklist.html'
);

function parseArgs(argv) {
  const args = {
    asset: '',
    provider: 'codex',
    model: '',
    note: '',
    dataDir: defaultDataDir,
    template: defaultTemplatePath,
    out: '',
    maxImages: 10,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--asset' && v) { args.asset = v; i++; }
    else if (k === '--provider' && v) { args.provider = v; i++; }
    else if (k === '--model' && v) { args.model = v; i++; }
    else if (k === '--note' && v) { args.note = v; i++; }
    else if (k === '--data-dir' && v) { args.dataDir = v; i++; }
    else if (k === '--template' && v) { args.template = v; i++; }
    else if (k === '--out' && v) { args.out = v; i++; }
    else if (k === '--max-images' && v) { args.maxImages = Number(v) || 10; i++; }
  }
  return args;
}

function loadAssetFromDb(dataDir, assetId) {
  const dbPath = path.join(dataDir, 'picstack.db');
  if (!fs.existsSync(dbPath)) {
    throw new Error(`PicStack database not found: ${dbPath}`);
  }
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const asset = assetId
      ? db
          .prepare(
            `SELECT a.*, f.name AS folder_name
             FROM assets a
             LEFT JOIN folders f ON f.id = a.folder_id
             WHERE a.id = ? AND a.is_trashed = 0`
          )
          .get(assetId)
      : db
          .prepare(
            `SELECT a.*, f.name AS folder_name,
                    (SELECT COUNT(*) FROM media_items m WHERE m.asset_id = a.id) AS img_count
             FROM assets a
             LEFT JOIN folders f ON f.id = a.folder_id
             WHERE a.is_trashed = 0 AND a.is_group = 1
             ORDER BY img_count DESC, a.created_at DESC
             LIMIT 1`
          )
          .get();

    if (!asset) {
      throw new Error(`Asset not found: ${assetId || '(latest group)'}`);
    }

    const images = db
      .prepare(
        `SELECT id, filename, thumb_filename, width, height, colors, caption, sort_order
         FROM media_items
         WHERE asset_id = ?
         ORDER BY sort_order ASC, created_at ASC`
      )
      .all(asset.id);

    const tags = db
      .prepare(
        `SELECT t.name
         FROM asset_tags at
         JOIN tags t ON t.id = at.tag_id
         WHERE at.asset_id = ?`
      )
      .all(asset.id)
      .map((r) => r.name);

    let dominantColors = [];
    try {
      dominantColors = JSON.parse(asset.dominant_colors || '[]');
    } catch {
      dominantColors = [];
    }

    return { ...asset, dominantColors, tags, images };
  } finally {
    db.close();
  }
}

async function prepareImages(asset, dataDir, tmpDir, maxImages) {
  const selected = asset.images.slice(0, maxImages);
  const prepared = [];
  const tileW = 240;
  const tileH = 320;
  const gap = 8;

  for (let i = 0; i < selected.length; i++) {
    const img = selected[i];
    const index = i + 1;
    const origPath = path.join(dataDir, 'originals', img.filename);
    const thumbPath = path.join(dataDir, 'thumbs', img.thumb_filename || img.filename);
    const srcPath = fs.existsSync(origPath) ? origPath : thumbPath;
    if (!fs.existsSync(srcPath)) continue;

    const resizedBuf = await sharp(srcPath)
      .rotate()
      .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();

    const badgeSvg = Buffer.from(
      `<svg width="96" height="34" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="84" height="30" rx="7" fill="rgba(15,23,42,0.86)"/>
        <text x="42" y="21" text-anchor="middle" fill="#ffffff" font-family="PingFang SC, Helvetica, Arial, sans-serif" font-size="16" font-weight="700">图 ${index}</text>
      </svg>`
    );

    const analysisPath = path.join(tmpDir, `ref_${String(index).padStart(2, '0')}.jpg`);
    await sharp(resizedBuf)
      .composite([{ input: badgeSvg, top: 8, left: 8 }])
      .jpeg({ quality: 80 })
      .toFile(analysisPath);

    // Tile buffer for contact sheet
    const tileBuf = await sharp(srcPath)
      .rotate()
      .resize({ width: tileW, height: tileH, fit: 'cover', position: 'attention' })
      .composite([{ input: badgeSvg, top: 8, left: 8 }])
      .jpeg({ quality: 80 })
      .toBuffer();

    // Embedded thumbnails for standalone HTML
    const embedThumbBuf = await sharp(srcPath)
      .rotate()
      .resize({ width: 320, height: 320, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 74 })
      .toBuffer();

    const embedPreviewBuf = await sharp(srcPath)
      .rotate()
      .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78 })
      .toBuffer();

    prepared.push({
      index,
      id: img.id,
      analysisPath,
      tileBuf,
      thumbDataUri: `data:image/jpeg;base64,${embedThumbBuf.toString('base64')}`,
      previewDataUri: `data:image/jpeg;base64,${embedPreviewBuf.toString('base64')}`,
    });
  }

  // Build stitched contact sheet for holistic analysis (Call 1)
  const cols = Math.min(5, Math.max(1, prepared.length));
  const rows = Math.ceil(prepared.length / cols);
  const sheetW = cols * tileW + (cols + 1) * gap;
  const sheetH = rows * tileH + (rows + 1) * gap;
  const composites = prepared.map((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      input: item.tileBuf,
      left: gap + col * (tileW + gap),
      top: gap + row * (tileH + gap),
    };
  });
  const contactSheetPath = path.join(tmpDir, 'contact_sheet.jpg');
  await sharp({
    create: {
      width: sheetW,
      height: sheetH,
      channels: 3,
      background: { r: 242, g: 244, b: 248 },
    },
  })
    .composite(composites)
    .jpeg({ quality: 82 })
    .toFile(contactSheetPath);

  return { prepared, contactSheetPath };
}

function buildStyleWardrobePrompt(asset, count, extraNote) {
  const colorHint =
    asset.dominantColors.length > 0 ? asset.dominantColors.join(', ') : '根据画面提取';
  const tagsHint = asset.tags.length > 0 ? asset.tags.join('、') : '无';

  return `你是资深人像与街拍策划总监。附件是 ${count} 张参考成片（图 1~图 ${count}）的拼图。
素材：标题「${asset.title || '未命名'}」｜作者「${asset.author || '未知'}」｜主色：${colorHint}｜标签：${tagsHint}｜约束：${extraNote || '常规低成本高出片率实战'}。

严格基于画面真实细节反推（禁用空泛套话），只返回一个合法 JSON 对象（不要多余文字）：
{
  "executive_summary": "2-3句总策划导语：整组灵魂氛围、选址特征与拍出质感的关键",
  "section01_basic": {
    "topic": "精准拍摄主题名",
    "ref_src": "作者/平台/共${count}张参考",
    "scene_type": { "studio": false, "indoor": false, "outdoor": true },
    "purpose": { "main": true, "bts": false, "test": false },
    "date_time": "基于画面光影反推的最佳天气与具体时段",
    "venue_dur": "具体选址类型与建议拍摄时长"
  },
  "section02_visual": {
    "tones": { "white": false, "gray": true, "dark": false, "warm": false, "color": false, "color_val": "" },
    "vibe_words": "3-5个核心氛围词，斜杠分隔",
    "col_60": "主色60%（环境背景色+具体元素）",
    "col_30": "辅色30%（服装/大道具颜色材质）",
    "col_10": "点缀色10%（小道具/配饰色块）",
    "soul_anchors": "①... ②... ③...（3个去掉就变味的灵魂锚点）",
    "harmony_ban": "本组协调防冲突红线与避坑项",
    "bg_paper": false, "bg_paper_col": "", "bg_wall": true,
    "fx": { "smoke": false, "water": false, "petal": false, "proj": false, "other": false, "other_val": "" },
    "grading_note": "Lightroom/ACR调色反推：影调曲线、肤色、高光阴影色偏、颗粒与柔光建议"
  },
  "section03_wardrobe_props": {
    "out_main": "画面实际主服装款式/版型/材质",
    "out_main_col": "主色与环境协调度",
    "out_main_note": "叠穿/内衬/熨烫细节",
    "out_shoe": "画面实际外搭/袜子高度/鞋型",
    "out_shoe_col": "鞋袜色彩协调与避坑",
    "out_shoe_note": "外拍鞋袜备注",
    "out_hair": "画面实际发型刘海与妆容质感",
    "out_hair_col": "肤感与色调倾向",
    "out_hair_note": "补妆与碎发细节",
    "big_props": [
      { "name": "现场借景大支点1", "size": "约尺寸", "material_color": "材质颜色", "own": false, "rent": false, "buy": false, "cost": "0元借景" },
      { "name": "现场借景大支点2", "size": "约尺寸", "material_color": "材质颜色", "own": false, "rent": false, "buy": false, "cost": "0元借景" },
      { "name": "现场借景大支点3", "size": "约尺寸", "material_color": "材质颜色", "own": false, "rent": false, "buy": false, "cost": "0元借景" }
    ],
    "small_props": [
      { "name": "画面真实小道具1", "qty": "1", "material_color": "材质颜色", "hand_carry": true, "table_ground": true, "own": false, "buy_or_rent": true, "cost": "约X元" },
      { "name": "画面真实小道具2", "qty": "1", "material_color": "材质颜色", "hand_carry": false, "table_ground": true, "own": false, "buy_or_rent": true, "cost": "约X元" },
      { "name": "画面真实小道具3", "qty": "1", "material_color": "材质颜色", "hand_carry": true, "table_ground": false, "own": true, "buy_or_rent": false, "cost": "自带" }
    ],
    "hanging_props": [
      { "name": "外拍前景借景/便携控光项", "pos": "位置", "material_color": "材质", "rod": false, "tape": false, "velcro": false, "fishing_line": false, "note": "备注" }
    ]
  }
}`;
}

function buildLightingOpsPrompt(asset, count, extraNote) {
  return `你是资深商业人像灯光指导兼执行制片。附件是 ${count} 张参考成片（图 1~图 ${count}）的拼图，主题「${asset.title || '街拍人像'}」，额外约束：${extraNote || '常规外拍低成本高出片率'}。

请通过画面里的空间层次、鼻影/投影软硬、发丝边光与实景环境，反推空间三层布局、布光方案、5段执行时间线、4条现场B计划与10条出发前核对备注。只返回一个合法 JSON 对象（不要多余文字）：
{
  "section04_space": {
    "bg": { "content": "背景层元素", "distance": "距人物距离", "camera_lens": "推荐焦段", "note": "穿帮避坑" },
    "mid": { "content": "主体层支点", "distance": "基准0m", "camera_lens": "推荐焦段", "note": "退步与构图空间" },
    "fg": { "content": "前景层借景", "distance": "距镜头距离", "camera_lens": "贴镜头拍法", "note": "遮挡比例备注" }
  },
  "section05_lighting": {
    "lt_dir": "从鼻影/投影反推的主光方向",
    "lt_soft": "阴影软硬与光质判断",
    "lt_rim": "轮廓光与背景光比判断",
    "mode_a": { "enabled": true, "note": "具体实操建议" },
    "mode_b": { "enabled": false, "note": "如不采用说明原因或备选用法" },
    "mode_c": { "enabled": false, "note": "如不采用说明原因" },
    "mode_d": { "enabled": true, "led": false, "proj": false, "practical": false, "reflector": true, "note": "反光板/现场光补充建议" }
  },
  "section07_timeline": [
    { "time_slot": "时段1", "task": "到场置景/勘景试光具体任务" },
    { "time_slot": "时段2", "task": "热身与环境大景任务" },
    { "time_slot": "时段3", "task": "核心支点与道具互动任务" },
    { "time_slot": "时段4", "task": "情绪特写与补漏任务" },
    { "time_slot": "时段5", "task": "清点复原收尾任务" }
  ],
  "section08_risks": [
    { "plan_b": "针对本组道具缺失/损坏的B计划", "note": "现场备注" },
    { "plan_b": "针对本组实景穿帮(路人/车流/招牌)的B计划", "note": "现场备注" },
    { "plan_b": "针对本组光线/天气突变的B计划", "note": "现场备注" },
    { "plan_b": "针对本组时间/体力紧张的B计划", "note": "现场备注" }
  ],
  "section09_notes": [
    "1服装全套具体核对项", "2发型发饰具体核对项", "3补妆具体核对项", "4大小道具核对", "5固定辅料/便携夹具",
    "6推荐镜头与滤镜(如柔光镜/反光板)", "7参考图离线存手机", "8充电宝数据线", "9饮水零食", "10选址交通与避高峰备注"
  ]
}`;
}

function buildShotsPrompt(asset, count) {
  return `你是资深商业人像摄影师兼美姿导演。附件按顺序是 ${count} 张参考成片（左上角已标「图 1」到「图 ${count}」），主题参考：「${asset.title || '街拍人像'}」。
请逐张仔细查看每张图的真实场景支点、机位高低、等效焦段、景别构图和人物肢体细节，为全部 ${count} 张图各生成 1 条可直接拿去现场指挥模特的分镜数据。
要求：
1. refImageIndex 严格为 1 到 ${count}，按顺序一一对应，不可漏图。
2. 挑出最核心出片的 4-5 张将 priority 设为 true（★ 必拍），其余 false。
3. pose_script 写成现场能直接念给模特听的动作指令（包含：身体重心与腿脚角度 + 头肩视线方向 + 手部/道具细节 + 神态情绪，每条 45-70 字）。
4. 只返回一个合法 JSON 对象（不要额外解释）：
{
  "section06_shots": [
    { "refImageIndex": 1, "priority": true, "location_anchor": "具体场景支点+机位高低", "framing_lens": "景别 · 等效焦段 · 构图法", "pose_script": "现场美姿引导话术" }
  ]
}`;
}

function extractJsonObject(rawText) {
  const trimmed = String(rawText || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Could not parse JSON object from CLI response');
  }
}

function runCodexCall({ label, prompt, imagePaths, model, cwd }) {
  return new Promise((resolvePromise, rejectPromise) => {
    const cmdArgs = [
      'exec',
      '--ignore-user-config',
      '--ephemeral',
      '--skip-git-repo-check',
      '-s',
      'read-only',
      '-c',
      'model_reasoning_effort="low"',
    ];
    if (model) {
      cmdArgs.push('-m', model);
    }
    for (const imgPath of imagePaths) {
      cmdArgs.push('-i', imgPath);
    }
    // Pass prompt as positional CLI argument after "--" (avoids stdin hang)
    cmdArgs.push('--', prompt);

    const t0 = Date.now();
    console.error(`[codex:${label}] Starting (${imagePaths.length} image(s))...`);

    const child = spawn('codex', cmdArgs, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderrTail = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      rejectPromise(new Error(`codex:${label} timed out after 120s`));
    }, 120_000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2500);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      rejectPromise(new Error(`Failed to spawn codex:${label}: ${err.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      if (code !== 0) {
        rejectPromise(new Error(`codex:${label} exited ${code} after ${elapsed}s:\n${stderrTail}`));
        return;
      }
      console.error(`[codex:${label}] Done in ${elapsed}s (${stdout.length} chars)`);
      try {
        resolvePromise(extractJsonObject(stdout));
      } catch (e) {
        rejectPromise(
          new Error(`Invalid JSON from codex:${label}: ${e.message}\nRaw: ${stdout.slice(0, 600)}`)
        );
      }
    });
  });
}

function planToFieldMap(plan) {
  const m = {};
  const s1 = plan.section01_basic || {};
  m.topic = s1.topic || '';
  m.ref_src = s1.ref_src || '';
  m.sc_studio = Boolean(s1.scene_type?.studio);
  m.sc_indoor = Boolean(s1.scene_type?.indoor);
  m.sc_outdoor = Boolean(s1.scene_type?.outdoor);
  m.pur_main = Boolean(s1.purpose?.main);
  m.pur_bts = Boolean(s1.purpose?.bts);
  m.pur_test = Boolean(s1.purpose?.test);
  m.date_time = s1.date_time || '';
  m.venue_dur = s1.venue_dur || '';

  const s2 = plan.section02_visual || {};
  m.tone_white = Boolean(s2.tones?.white);
  m.tone_gray = Boolean(s2.tones?.gray);
  m.tone_dark = Boolean(s2.tones?.dark);
  m.tone_warm = Boolean(s2.tones?.warm);
  m.tone_color = Boolean(s2.tones?.color);
  m.tone_color_val = s2.tones?.color_val || '';
  m.vibe_words = s2.vibe_words || '';
  m.col_60 = s2.col_60 || '';
  m.col_30 = s2.col_30 || '';
  m.col_10 = s2.col_10 || '';
  m.soul_anchors = s2.soul_anchors || '';
  m.harmony_ban = s2.harmony_ban || '';
  m.bg_paper = Boolean(s2.bg_paper);
  m.bg_paper_col = s2.bg_paper_col || '';
  m.bg_wall = Boolean(s2.bg_wall);
  m.fx_smoke = Boolean(s2.fx?.smoke);
  m.fx_water = Boolean(s2.fx?.water);
  m.fx_petal = Boolean(s2.fx?.petal);
  m.fx_proj = Boolean(s2.fx?.proj);
  m.fx_other = Boolean(s2.fx?.other);
  m.fx_other_val = s2.fx?.other_val || '';
  m.grading_note = s2.grading_note || '';

  const s3 = plan.section03_wardrobe_props || {};
  m.out_main = s3.out_main || '';
  m.out_main_col = s3.out_main_col || '';
  m.out_main_note = s3.out_main_note || '';
  m.out_shoe = s3.out_shoe || '';
  m.out_shoe_col = s3.out_shoe_col || '';
  m.out_shoe_note = s3.out_shoe_note || '';
  m.out_hair = s3.out_hair || '';
  m.out_hair_col = s3.out_hair_col || '';
  m.out_hair_note = s3.out_hair_note || '';

  (s3.big_props || []).slice(0, 3).forEach((p, idx) => {
    const n = idx + 1;
    m[`bp_${n}_n`] = p.name || '';
    m[`bp_${n}_s`] = p.size || '';
    m[`bp_${n}_m`] = p.material_color || '';
    m[`bp_${n}_own`] = Boolean(p.own);
    m[`bp_${n}_rent`] = Boolean(p.rent);
    m[`bp_${n}_buy`] = Boolean(p.buy);
    m[`bp_${n}_cost`] = p.cost || '';
  });

  (s3.small_props || []).slice(0, 3).forEach((p, idx) => {
    const n = idx + 1;
    m[`sp_${n}_n`] = p.name || '';
    m[`sp_${n}_q`] = p.qty || '';
    m[`sp_${n}_m`] = p.material_color || '';
    m[`sp_${n}_h`] = Boolean(p.hand_carry);
    m[`sp_${n}_d`] = Boolean(p.table_ground);
    m[`sp_${n}_own`] = Boolean(p.own);
    m[`sp_${n}_buy`] = Boolean(p.buy_or_rent);
    m[`sp_${n}_cost`] = p.cost || '';
  });

  (s3.hanging_props || []).slice(0, 2).forEach((p, idx) => {
    const n = idx + 1;
    m[`hg_${n}_n`] = p.name || '';
    m[`hg_${n}_pos`] = p.pos || '';
    m[`hg_${n}_m`] = p.material_color || '';
    m[`hg_${n}_rod`] = Boolean(p.rod);
    m[`hg_${n}_tape`] = Boolean(p.tape);
    m[`hg_${n}_vel`] = Boolean(p.velcro);
    m[`hg_${n}_fish`] = Boolean(p.fishing_line);
    m[`hg_${n}_note`] = p.note || '';
  });

  const s4 = plan.section04_space || {};
  m.sp_bg_c = s4.bg?.content || '';
  m.sp_bg_d = s4.bg?.distance || '';
  m.sp_bg_cam = s4.bg?.camera_lens || '';
  m.sp_bg_n = s4.bg?.note || '';
  m.sp_mid_c = s4.mid?.content || '';
  m.sp_mid_d = s4.mid?.distance || '';
  m.sp_mid_cam = s4.mid?.camera_lens || '';
  m.sp_mid_n = s4.mid?.note || '';
  m.sp_fg_c = s4.fg?.content || '';
  m.sp_fg_d = s4.fg?.distance || '';
  m.sp_fg_cam = s4.fg?.camera_lens || '';
  m.sp_fg_n = s4.fg?.note || '';

  const s5 = plan.section05_lighting || {};
  m.lt_dir = s5.lt_dir || '';
  m.lt_soft = s5.lt_soft || '';
  m.lt_rim = s5.lt_rim || '';
  m.lt_a = Boolean(s5.mode_a?.enabled);
  m.lt_a_n = s5.mode_a?.note || '';
  m.lt_b = Boolean(s5.mode_b?.enabled);
  m.lt_b_n = s5.mode_b?.note || '';
  m.lt_c = Boolean(s5.mode_c?.enabled);
  m.lt_c_n = s5.mode_c?.note || '';
  m.lt_d = Boolean(s5.mode_d?.enabled);
  m.lt_led = Boolean(s5.mode_d?.led);
  m.lt_proj = Boolean(s5.mode_d?.proj);
  m.lt_prac = Boolean(s5.mode_d?.practical);
  m.lt_refl = Boolean(s5.mode_d?.reflector);
  m.lt_d_n = s5.mode_d?.note || '';

  (plan.section06_shots || []).forEach((sh, idx) => {
    const n = idx + 1;
    m[`sh_${n}_p`] = Boolean(sh.priority);
    m[`sh_${n}_loc`] = sh.location_anchor || '';
    m[`sh_${n}_fr`] = sh.framing_lens || '';
    m[`sh_${n}_pose`] = sh.pose_script || '';
  });

  (plan.section07_timeline || []).slice(0, 5).forEach((tl, idx) => {
    const n = idx + 1;
    m[`tl_${n}_t`] = tl.time_slot || '';
    m[`tl_${n}_c`] = tl.task || '';
  });

  (plan.section08_risks || []).slice(0, 4).forEach((rk, idx) => {
    const n = idx + 1;
    m[`rk_${n}_b`] = rk.plan_b || '';
    m[`rk_${n}_n`] = rk.note || '';
  });

  (plan.section09_notes || []).slice(0, 10).forEach((note, idx) => {
    m[`ck_${idx + 1}_n`] = note || '';
  });

  return m;
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderFilledHtml({ templatePath, asset, plan, preparedImages, providerLabel }) {
  let html = fs.readFileSync(templatePath, 'utf8');
  const planId = `${asset.id}_${crypto.randomBytes(3).toString('hex')}`;
  const initialMap = planToFieldMap(plan);
  const generatedAt = new Date().toLocaleString('zh-CN', { hour12: false });

  const safeTopic = escapeHtml(plan.section01_basic?.topic || asset.title || '仿拍策划');
  html = html.replace(/<title>.*?<\/title>/, `<title>仿拍策划 · ${safeTopic}</title>`);

  const extraCss = `
  .ai-brief {
    margin: 0 0 14px;
    padding: 10px 13px;
    border: 1px solid #c7d6ff;
    border-left: 4px solid var(--accent);
    background: #f5f8ff;
    border-radius: 6px;
  }
  .ai-brief-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-bottom: 4px;
    font-size: 11px;
    font-weight: 600;
    color: var(--accent);
  }
  .ai-brief-meta {
    font-weight: 400;
    color: var(--muted);
  }
  .ai-brief-body {
    font-size: 12.2px;
    color: var(--ink);
    line-height: 1.55;
  }
  .ref-board {
    margin-bottom: 14px;
    border: 1px solid var(--line);
  }
  .ref-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 8px;
    padding: 10px;
    background: #fafbfd;
  }
  .ref-card {
    position: relative;
    border: 1px solid var(--line-soft);
    border-radius: 5px;
    overflow: hidden;
    background: #fff;
    cursor: zoom-in;
    transition: transform 0.15s ease, box-shadow 0.15s ease;
  }
  .ref-card:hover {
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  }
  .ref-card img {
    display: block;
    width: 100%;
    aspect-ratio: 3 / 4;
    object-fit: cover;
  }
  .ref-badge {
    position: absolute;
    top: 5px;
    left: 5px;
    background: rgba(15, 23, 42, 0.82);
    color: #fff;
    font-size: 10px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 999px;
  }
  .ref-palette {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-top: 1px solid var(--line-soft);
    background: #fff;
    font-size: 11px;
    color: var(--muted);
  }
  .swatch-dot {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px 1px 3px;
    border: 1px solid var(--line-soft);
    border-radius: 999px;
    font-size: 10.5px;
    color: var(--ink);
  }
  .swatch-dot i {
    display: inline-block;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 1px solid rgba(0,0,0,0.12);
  }
  .shot-thumb-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }
  .shot-thumb {
    width: 56px;
    height: 74px;
    object-fit: cover;
    border-radius: 4px;
    border: 1px solid var(--line-soft);
    cursor: zoom-in;
    display: block;
  }
  .shot-thumb-cap {
    font-size: 10px;
    color: var(--muted);
    font-weight: 600;
  }
  .lightbox-mask {
    position: fixed;
    inset: 0;
    z-index: 999;
    background: rgba(10, 12, 16, 0.86);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 24px;
    cursor: zoom-out;
  }
  .lightbox-mask.open { display: flex; }
  .lightbox-inner {
    max-width: 90vw;
    max-height: 90vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .lightbox-inner img {
    max-width: 88vw;
    max-height: 82vh;
    border-radius: 8px;
    box-shadow: 0 18px 50px rgba(0,0,0,0.5);
  }
  .lightbox-cap {
    color: #e5e7eb;
    font-size: 12.5px;
    font-weight: 500;
  }
  textarea.auto-field {
    min-height: 22px;
    overflow: hidden;
    resize: none;
    display: block;
    line-height: 1.48;
  }
  @media print {
    .ref-grid { gap: 4px; padding: 5px; }
    .shot-thumb { width: 42px; height: 56px; }
    .ai-brief { padding: 6px 9px; margin-bottom: 7px; }
    .lightbox-mask { display: none !important; }
  }
</style>`;
  html = html.replace('</style>', extraCss);

  const swatchHtml = (asset.dominantColors || [])
    .slice(0, 6)
    .map(
      (hex) =>
        `<span class="swatch-dot"><i style="background:${escapeHtml(hex)}"></i>${escapeHtml(hex)}</span>`
    )
    .join('');

  const refCardsHtml = preparedImages
    .map(
      (img) => `
      <div class="ref-card" data-preview-idx="${img.index}" title="点击放大查看图 ${img.index}">
        <img src="${img.thumbDataUri}" alt="参考图 ${img.index}" />
        <span class="ref-badge">图 ${img.index}</span>
      </div>`
    )
    .join('');

  const topBlocksHtml = `</header>

  <div class="ai-brief">
    <div class="ai-brief-head">
      <span>AI 视觉拆解与仿拍总览</span>
      <span class="ai-brief-meta">PicStack × ${escapeHtml(providerLabel)} · 生成于 ${escapeHtml(generatedAt)}</span>
    </div>
    <div class="ai-brief-body">${escapeHtml(plan.executive_summary || '')}</div>
  </div>

  <section class="section">
    <div class="section-bar">
      <span>00｜参考成片视觉板（共 ${preparedImages.length} 张 · 点击可放大给模特现场看图）</span>
      <span class="sec-sub">编号与第 06 节分镜表一一对应</span>
    </div>
    <div class="ref-board" style="border-top:none;">
      <div class="ref-grid">${refCardsHtml}</div>
      ${
        swatchHtml
          ? `<div class="ref-palette"><strong>图库提取主色参考：</strong>${swatchHtml}</div>`
          : ''
      }
    </div>
  </section>`;

  html = html.replace('</header>', topBlocksHtml);

  const imgByIdx = new Map(preparedImages.map((img) => [img.index, img]));
  const shots = plan.section06_shots || [];
  const shotsRowsHtml = shots
    .map((sh, i) => {
      const rowNo = i + 1;
      const img = imgByIdx.get(sh.refImageIndex);
      const thumbCell = img
        ? `<div class="shot-thumb-wrap">
             <img class="shot-thumb" src="${img.thumbDataUri}" data-preview-idx="${img.index}" alt="图 ${img.index}" title="点击放大查看图 ${img.index}" />
             <span class="shot-thumb-cap">图 ${img.index}</span>
           </div>`
        : `<span class="shot-thumb-cap">图 ${sh.refImageIndex}</span>`;
      return `        <tr>
          <td class="center">${rowNo}</td>
          <td class="center">${thumbCell}</td>
          <td class="center"><label class="chk"><input type="checkbox" data-k="sh_${rowNo}_p" ${sh.priority ? 'checked' : ''} /> ★</label></td>
          <td><input type="text" data-k="sh_${rowNo}_loc" /></td>
          <td><input type="text" data-k="sh_${rowNo}_fr" /></td>
          <td><textarea data-k="sh_${rowNo}_pose" class="tall"></textarea></td>
          <td class="center"><label class="chk"><input type="checkbox" class="track-chk shot-chk" data-k="sh_${rowNo}_ok" /></label></td>
        </tr>`;
    })
    .join('\n');

  html = html.replace(
    /<thead>\s*<tr>\s*<th style="width:5%;" class="center">#<\/th>[\s\S]*?<\/tbody>/,
    `<thead>
        <tr>
          <th style="width:4%;" class="center">#</th>
          <th style="width:10%;" class="center">参考图</th>
          <th style="width:6%;" class="center">优先</th>
          <th style="width:14%;">场景支点 / 机位</th>
          <th style="width:18%;">景别 &amp; 焦段构图</th>
          <th style="width:41%;">美姿引导话术（重心 + 头部视线 + 手部与道具动作）</th>
          <th style="width:7%;" class="center">已拍</th>
        </tr>
      </thead>
      <tbody id="shots-body">
${shotsRowsHtml}
      </tbody>`
  );

  html = html.replace(
    '<button class="btn" id="btn-reset" type="button">清空重填</button>',
    '<button class="btn" id="btn-restore-ai" type="button">恢复 AI 初稿</button>\n    <button class="btn" id="btn-reset" type="button">清空重填</button>'
  );

  const previewMap = {};
  for (const img of preparedImages) {
    previewMap[img.index] = img.previewDataUri;
  }

  const enhancedScript = `<div class="lightbox-mask" id="ref-lightbox">
  <div class="lightbox-inner">
    <img id="ref-lightbox-img" src="" alt="参考图放大预览" />
    <div class="lightbox-cap" id="ref-lightbox-cap"></div>
  </div>
</div>

<script>
(function () {
  const STORAGE_KEY = ${JSON.stringify(`reshoot_plan_state_${planId}`)};
  const EXTRA_SHOTS_KEY = ${JSON.stringify(`reshoot_plan_extra_${planId}`)};
  const BASE_SHOT_COUNT = ${shots.length};
  const AI_INITIAL_STATE = ${JSON.stringify(initialMap)};
  const REF_PREVIEWS = ${JSON.stringify(previewMap)};

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...AI_INITIAL_STATE };
      return { ...AI_INITIAL_STATE, ...JSON.parse(raw) };
    } catch {
      return { ...AI_INITIAL_STATE };
    }
  }

  function autoResizeTextareas() {
    document.querySelectorAll('textarea').forEach((ta) => {
      ta.style.height = 'auto';
      ta.style.height = Math.max(ta.scrollHeight, ta.classList.contains('auto-field') ? 22 : 38) + 'px';
    });
  }

  function saveState() {
    const state = {};
    document.querySelectorAll('[data-k]').forEach((el) => {
      const k = el.getAttribute('data-k');
      state[k] = el.type === 'checkbox' ? el.checked : el.value;
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      const hint = document.getElementById('save-hint');
      if (hint) hint.textContent = '已自动保存 · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
    } catch {}
    updateProgress();
  }

  function updateProgress() {
    const chks = Array.from(document.querySelectorAll('.track-chk'));
    const total = chks.length;
    const done = chks.filter((c) => c.checked).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const txt = document.getElementById('progress-text');
    const fill = document.getElementById('progress-fill');
    if (txt) txt.textContent = \`Checklist 进度：\${done} / \${total} (\${pct}%)\`;
    if (fill) fill.style.width = pct + '%';

    chks.forEach((c) => {
      const row = c.closest('tr');
      if (row) row.classList.toggle('done-row', c.checked);
    });
  }

  function createShotRow(idx) {
    const tr = document.createElement('tr');
    tr.innerHTML = \`
      <td class="center">\${idx}</td>
      <td class="center"><span class="shot-thumb-cap">加拍</span></td>
      <td class="center"><label class="chk"><input type="checkbox" data-k="sh_\${idx}_p" /> ★</label></td>
      <td><input type="text" data-k="sh_\${idx}_loc" /></td>
      <td><input type="text" data-k="sh_\${idx}_fr" /></td>
      <td><textarea data-k="sh_\${idx}_pose" class="tall"></textarea></td>
      <td class="center"><label class="chk"><input type="checkbox" class="track-chk shot-chk" data-k="sh_\${idx}_ok" /></label></td>
    \`;
    return tr;
  }

  function bindInputs(root) {
    root.querySelectorAll('[data-k]').forEach((el) => {
      el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
        if (el.tagName === 'TEXTAREA') {
          el.style.height = 'auto';
          el.style.height = Math.max(el.scrollHeight, 38) + 'px';
        }
        saveState();
      });
    });
  }

  const extraCount = Number(localStorage.getItem(EXTRA_SHOTS_KEY) || '0');
  const shotsBody = document.getElementById('shots-body');
  for (let i = 0; i < extraCount; i++) {
    shotsBody.appendChild(createShotRow(BASE_SHOT_COUNT + 1 + i));
  }

  const saved = loadState();
  document.querySelectorAll('[data-k]').forEach((el) => {
    const k = el.getAttribute('data-k');
    if (k in saved) {
      if (el.type === 'checkbox') el.checked = Boolean(saved[k]);
      else el.value = saved[k] ?? '';
    }
  });

  bindInputs(document);
  autoResizeTextareas();
  updateProgress();

  const mask = document.getElementById('ref-lightbox');
  const lbImg = document.getElementById('ref-lightbox-img');
  const lbCap = document.getElementById('ref-lightbox-cap');
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-preview-idx]');
    if (!trigger) return;
    const idx = trigger.getAttribute('data-preview-idx');
    const src = REF_PREVIEWS[idx];
    if (!src) return;
    lbImg.src = src;
    lbCap.textContent = '参考成片 · 图 ' + idx + '（点击任意空白处关闭）';
    mask.classList.add('open');
  });
  mask.addEventListener('click', () => mask.classList.remove('open'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') mask.classList.remove('open');
  });

  document.getElementById('btn-add-shot').addEventListener('click', () => {
    const nextIdx = shotsBody.querySelectorAll('tr').length + 1;
    const row = createShotRow(nextIdx);
    shotsBody.appendChild(row);
    bindInputs(row);
    const currExtra = Number(localStorage.getItem(EXTRA_SHOTS_KEY) || '0');
    localStorage.setItem(EXTRA_SHOTS_KEY, String(currExtra + 1));
    updateProgress();
  });

  document.getElementById('btn-print').addEventListener('click', () => {
    autoResizeTextareas();
    window.print();
  });

  document.getElementById('btn-restore-ai').addEventListener('click', () => {
    if (!confirm('确认丢弃手动修改，恢复为 AI 刚生成的初始策划方案吗？')) return;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(EXTRA_SHOTS_KEY);
    location.reload();
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    if (!confirm('确认清空全部内容，变为空白策划表吗？')) return;
    const blank = {};
    document.querySelectorAll('[data-k]').forEach((el) => {
      blank[el.getAttribute('data-k')] = el.type === 'checkbox' ? false : '';
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(blank));
    localStorage.removeItem(EXTRA_SHOTS_KEY);
    location.reload();
  });
})();
</script>`;

  // Convert full-width single-line text inputs (not inline-short / inline-med) into auto-growing textareas
  // so rich AI-generated descriptions wrap cleanly both on screen and in A4 PDF printouts.
  html = html.replace(
    /<input\s+type="text"\s+data-k="([^"]+)"([^>]*)\/>/g,
    '<textarea class="auto-field" rows="1" data-k="$1"$2></textarea>'
  );

  html = html.replace(/<script>[\s\S]*?<\/script>/, enhancedScript);
  return html;
}

async function main() {
  const tStart = Date.now();
  const args = parseArgs(process.argv.slice(2));
  const asset = loadAssetFromDb(args.dataDir, args.asset);
  console.error(
    `[picstack] Loaded asset ${asset.id} ("${asset.title}", ${asset.images.length} images)`
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'picstack-reshoot-'));
  try {
    const { prepared, contactSheetPath } = await prepareImages(
      asset,
      args.dataDir,
      tmpDir,
      args.maxImages
    );
    if (prepared.length === 0) {
      throw new Error('No readable image files found for this asset.');
    }
    console.error(`[sharp] Prepared ${prepared.length} labeled images + contact sheet.`);

    const styleWardrobePrompt = buildStyleWardrobePrompt(asset, prepared.length, args.note);
    const lightingOpsPrompt = buildLightingOpsPrompt(asset, prepared.length, args.note);
    const shotsPrompt = buildShotsPrompt(asset, prepared.length);

    let styleWardrobe;
    let lightingOps;
    let shotsRes;
    let providerLabel;
    if (args.provider === 'codex') {
      [styleWardrobe, lightingOps, shotsRes] = await Promise.all([
        runCodexCall({
          label: 'style_wardrobe',
          prompt: styleWardrobePrompt,
          imagePaths: [contactSheetPath],
          model: args.model,
          cwd: tmpDir,
        }),
        runCodexCall({
          label: 'lighting_ops',
          prompt: lightingOpsPrompt,
          imagePaths: [contactSheetPath],
          model: args.model,
          cwd: tmpDir,
        }),
        runCodexCall({
          label: 'shots',
          prompt: shotsPrompt,
          imagePaths: prepared.map((p) => p.analysisPath),
          model: args.model,
          cwd: tmpDir,
        }),
      ]);
      providerLabel = args.model ? `Codex CLI (${args.model})` : 'Codex CLI (ChatGPT 订阅)';
    } else {
      throw new Error(`Unsupported provider: ${args.provider}`);
    }

    const plan = {
      ...styleWardrobe,
      ...lightingOps,
      section06_shots: shotsRes.section06_shots || [],
    };

    const safeFileName = (plan.section01_basic?.topic || asset.title || asset.id)
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 40);
    const outPath =
      args.out ||
      path.resolve(
        projectRoot,
        `../shooting-plan-templates/样板_${safeFileName}_仿拍策划.html`
      );

    const html = renderFilledHtml({
      templatePath: args.template,
      asset,
      plan,
      preparedImages: prepared,
      providerLabel,
    });

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, html, 'utf8');

    const totalSec = ((Date.now() - tStart) / 1000).toFixed(1);
    console.log(
      JSON.stringify(
        {
          ok: true,
          elapsedSeconds: Number(totalSec),
          assetId: asset.id,
          title: asset.title,
          imageCount: prepared.length,
          provider: providerLabel,
          outputHtml: outPath,
          topic: plan.section01_basic?.topic,
          shotCount: plan.section06_shots.length,
          executiveSummary: plan.executive_summary,
        },
        null,
        2
      )
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[error]', err.message);
  process.exit(1);
});
