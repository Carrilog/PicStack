import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const buildDir = path.join(root, 'build');
const iconsetDir = path.join(buildDir, 'icon.iconset');
const desktopAssetsDir = path.join(root, 'desktop', 'assets');

fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(iconsetDir, { recursive: true });
fs.mkdirSync(desktopAssetsDir, { recursive: true });

// High-craft macOS Big Sur / Sequoia squircle stacked-photos app icon
const macAppIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <linearGradient id="bg" x1="120" y1="80" x2="900" y2="940" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#252830"/>
      <stop offset="100%" stop-color="#131418"/>
    </linearGradient>
    <linearGradient id="frontCard" x1="280" y1="220" x2="720" y2="760" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#38BDF8"/>
      <stop offset="52%" stop-color="#3B82F6"/>
      <stop offset="100%" stop-color="#6366F1"/>
    </linearGradient>
    <linearGradient id="midCard" x1="220" y1="220" x2="660" y2="780" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#475569"/>
      <stop offset="100%" stop-color="#1E293B"/>
    </linearGradient>
    <linearGradient id="backCard" x1="360" y1="220" x2="820" y2="780" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#334155"/>
      <stop offset="100%" stop-color="#0F172A"/>
    </linearGradient>
    <filter id="cardShadow" x="-18%" y="-14%" width="136%" height="136%">
      <feDropShadow dx="0" dy="22" stdDeviation="24" flood-color="#000000" flood-opacity="0.52"/>
    </filter>
  </defs>

  <!-- macOS standard padded squircle background -->
  <rect x="82" y="82" width="860" height="860" rx="194" fill="url(#bg)" stroke="rgba(255,255,255,0.12)" stroke-width="6"/>

  <!-- Back-right rotated photo print -->
  <g transform="translate(556 520) rotate(9.5) translate(-205 -252)" filter="url(#cardShadow)">
    <rect width="410" height="504" rx="34" fill="url(#backCard)" stroke="rgba(255,255,255,0.22)" stroke-width="6"/>
  </g>

  <!-- Back-left rotated photo print -->
  <g transform="translate(468 518) rotate(-8.5) translate(-205 -252)" filter="url(#cardShadow)">
    <rect width="410" height="504" rx="34" fill="url(#midCard)" stroke="rgba(255,255,255,0.28)" stroke-width="6"/>
  </g>

  <!-- Front hero stacked photo print -->
  <g transform="translate(512 512) translate(-205 -252)" filter="url(#cardShadow)">
    <rect width="410" height="504" rx="34" fill="#1F2229" stroke="rgba(255,255,255,0.85)" stroke-width="8"/>
    <rect x="24" y="24" width="362" height="390" rx="22" fill="url(#frontCard)"/>
    <circle cx="132" cy="134" r="42" fill="#FEF08A" fill-opacity="0.92"/>
    <path d="M24 342 L134 236 L228 326 L296 266 L386 350 L386 414 L24 414 Z" fill="#0F172A" fill-opacity="0.55"/>
    <rect x="112" y="444" width="186" height="18" rx="9" fill="rgba(255,255,255,0.32)"/>
  </g>
</svg>`;

// Monochrome template icon for macOS Menu Bar Tray (black shapes on transparent background)
const traySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" fill="none">
  <rect x="12" y="6" width="16" height="20" rx="2.5" transform="rotate(8 20 16)" stroke="#000000" stroke-width="2.4"/>
  <rect x="7" y="8" width="16" height="20" rx="2.5" transform="rotate(-7 15 18)" fill="#000000" fill-opacity="0.18" stroke="#000000" stroke-width="2.4"/>
  <rect x="10" y="9" width="16" height="20" rx="2.5" fill="#000000"/>
</svg>`;

const svgBuf = Buffer.from(macAppIconSvg);
const trayBuf = Buffer.from(traySvg);

const sizes = [
  [16, 'icon_16x16.png'],
  [32, 'icon_16x16@2x.png'],
  [32, 'icon_32x32.png'],
  [64, 'icon_32x32@2x.png'],
  [128, 'icon_128x128.png'],
  [256, 'icon_128x128@2x.png'],
  [256, 'icon_256x256.png'],
  [512, 'icon_256x256@2x.png'],
  [512, 'icon_512x512.png'],
  [1024, 'icon_512x512@2x.png'],
];

await Promise.all([
  ...sizes.map(([px, filename]) =>
    sharp(svgBuf).resize(px, px).png().toFile(path.join(iconsetDir, filename))
  ),
  sharp(svgBuf).resize(1024, 1024).png().toFile(path.join(buildDir, 'icon.png')),
  sharp(trayBuf).resize(18, 18).png().toFile(path.join(desktopAssetsDir, 'trayTemplate.png')),
  sharp(trayBuf).resize(36, 36).png().toFile(path.join(desktopAssetsDir, 'trayTemplate@2x.png')),
]);

if (process.platform === 'darwin') {
  execFileSync('iconutil', [
    '-c',
    'icns',
    iconsetDir,
    '-o',
    path.join(buildDir, 'icon.icns'),
  ]);
  console.log('Generated build/icon.icns and macOS tray template icons.');
} else {
  console.log('Generated PNG icons (iconutil skipped on non-macOS).');
}
