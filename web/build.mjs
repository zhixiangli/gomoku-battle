import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const webDir = __dirname;
const distDir = path.join(repoRoot, 'dist');

const OG_WIDTH = 1280;
const OG_HEIGHT = 640;

const PUBLIC_FILES = [
  'index.html',
  'styles.css',
  'app.js',
  'replay.js',
  'default-game.js',
  'favicon.svg',
  'og.svg',
  'robots.txt',
  'sitemap.xml',
  'llms.txt',
];

function commandExists(cmd) {
  const res = spawnSync('which', [cmd], { stdio: 'ignore' });
  return res.status === 0;
}

function assertValidPngDimensions(pngPath, expectedWidth, expectedHeight) {
  const buf = fs.readFileSync(pngPath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) {
    throw new Error(`${pngPath} is not a valid PNG file.`);
  }
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR') {
    throw new Error(`${pngPath} is missing PNG IHDR header.`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width !== expectedWidth || height !== expectedHeight) {
    throw new Error(
      `${pngPath} has dimensions ${width}x${height}; expected ${expectedWidth}x${expectedHeight}.`,
    );
  }
  return { width, height, bytes: buf.length };
}

function renderOgWithChrome(chromeBin, svgPath, pngPath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-og-'));
  try {
    const svgContent = fs.readFileSync(svgPath, 'utf8');
    const htmlPath = path.join(tmpDir, 'og.html');
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:${OG_WIDTH}px;height:${OG_HEIGHT}px;overflow:hidden;background:#141517;}svg{display:block;width:${OG_WIDTH}px;height:${OG_HEIGHT}px;}</style></head><body>${svgContent}</body></html>`;
    fs.writeFileSync(htmlPath, html, 'utf8');
    execFileSync(
      chromeBin,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--window-size=${OG_WIDTH},${OG_HEIGHT}`,
        `--screenshot=${pngPath}`,
        `file://${htmlPath}`,
      ],
      { stdio: 'pipe' },
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function renderOgPng(svgPath, pngPath) {
  const preferred = process.env.OG_RENDERER;

  const tryRsvg = () => {
    if (!commandExists('rsvg-convert')) return false;
    execFileSync('rsvg-convert', ['-w', String(OG_WIDTH), '-h', String(OG_HEIGHT), svgPath, '-o', pngPath], {
      stdio: 'pipe',
    });
    return 'rsvg-convert';
  };

  const tryChrome = () => {
    const chrome = process.env.CHROME_BIN || ['google-chrome', 'chromium', 'chromium-browser'].find(commandExists);
    if (!chrome) return false;
    renderOgWithChrome(chrome, svgPath, pngPath);
    return chrome;
  };

  const tryMagick = () => {
    if (!commandExists('magick')) return false;
    execFileSync(
      'magick',
      ['-background', 'none', '-density', '96', svgPath, '-resize', `${OG_WIDTH}x${OG_HEIGHT}!`, pngPath],
      { stdio: 'pipe' },
    );
    return 'magick';
  };

  const order =
    preferred === 'rsvg'
      ? [tryRsvg]
      : preferred === 'chrome'
        ? [tryChrome]
        : preferred === 'magick'
          ? [tryMagick]
          : [tryRsvg, tryChrome, tryMagick];

  for (const attempt of order) {
    const used = attempt();
    if (used) {
      return used;
    }
  }

  throw new Error(
    'No SVG-to-PNG renderer found. Install rsvg-convert (librsvg2-bin), google-chrome/chromium, or ImageMagick.',
  );
}

function build() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  for (const file of PUBLIC_FILES) {
    const src = path.join(webDir, file);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required source file: ${src}`);
    }
    fs.copyFileSync(src, path.join(distDir, file));
  }

  const svgPath = path.join(webDir, 'og.svg');
  const pngPath = path.join(distDir, 'og.png');
  const renderer = renderOgPng(svgPath, pngPath);
  const info = assertValidPngDimensions(pngPath, OG_WIDTH, OG_HEIGHT);
  console.log(
    `Built dist/ (${PUBLIC_FILES.length} files + og.png ${info.width}x${info.height}, ${info.bytes} bytes via ${renderer})`,
  );
}

build();
