// 本机部署启动器 (Node / playwright-core)
// 用本机真实 Chrome + 持久化 profile 打开网课站点，按站点自动注入对应 userscript。
//
// 用法:
//   node launcher.mjs                          // 默认学习通（满分助手）
//   node launcher.mjs --site unipus            // U校园（UnipusAI-Helper）
//   node launcher.mjs --url <URL>              // 指定页面
//   node launcher.mjs --profile D:\x           // 指定 profile 目录
//   node launcher.mjs --no-inject              // 只开浏览器
//   node launcher.mjs --headless               // 无头（调试/自检）

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// 站点 → 注入包 / profile / 默认入口
const SITES = {
  chaoxing: {
    label: '满分助手 2.2.4（学习通 / 超星）',
    url: 'https://i.chaoxing.com/base',
    bundle: path.join(ROOT, 'vendor', 'bootstrap.js'),
    profile: 'browser-profile',
    pidfile: '.launcher.pid',
  },
  unipus: {
    label: 'UnipusAI-Helper 0.2.0（U校园）',
    url: 'https://uai.unipus.cn/',
    bundle: path.join(ROOT, 'vendor-unipus', 'bootstrap-unipus.js'),
    profile: 'browser-profile-unipus',
    pidfile: '.launcher-unipus.pid',
  },
};

const argv = process.argv.slice(2);
const opt = (name, def = null) => {
  const i = argv.indexOf('--' + name);
  if (i === -1) return def;
  const v = argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
};

const SITE_KEY = String(opt('site', 'chaoxing')).toLowerCase();
const site = SITES[SITE_KEY] || SITES.chaoxing;
const BOOTSTRAP = site.bundle;
const PIDFILE = path.join(ROOT, site.pidfile);

const URL_TARGET = opt('url', site.url);
const PROFILE = opt('profile', path.join(ROOT, site.profile));
const NO_INJECT = Boolean(opt('no-inject', false));
const HEADLESS = Boolean(opt('headless', false));

// 单实例：同一站点重复双击时提示，别抢同一个 profile
if (fs.existsSync(PIDFILE)) {
  const old = Number(String(fs.readFileSync(PIDFILE, 'utf8')).trim());
  if (old) {
    try {
      process.kill(old, 0);
      console.log('已经有一个「' + site.label + '」浏览器在运行了（pid ' + old + '）。');
      console.log('请直接用那个窗口；要重开就先把它关掉。');
      process.exit(0);
    } catch {
      try { fs.rmSync(PIDFILE, { force: true }); } catch {}
    }
  }
}
fs.writeFileSync(PIDFILE, String(process.pid));
const cleanup = () => { try { fs.rmSync(PIDFILE, { force: true }); } catch {} };
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

const CANDIDATES = [
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const LAUNCH_ARGS = [
  '--disable-web-security',
  '--disable-features=IsolateOrigins,site-per-process',
  '--allow-running-insecure-content',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-blink-features=AutomationControlled',
];

function findBrowser() {
  return CANDIDATES.find((p) => fs.existsSync(p)) || null;
}

if (!NO_INJECT && !fs.existsSync(BOOTSTRAP)) {
  console.error('缺少注入包: ' + BOOTSTRAP + '\n先执行: python build_bootstrap.py 或 python build_unipus.py');
  process.exit(1);
}
fs.mkdirSync(PROFILE, { recursive: true });

const exe = findBrowser();

const ctx = await chromium.launchPersistentContext(PROFILE, {
  ...(exe ? { executablePath: exe } : { channel: 'chromium' }),
  headless: HEADLESS,
  args: LAUNCH_ARGS,
  ignoreDefaultArgs: ['--enable-automation', '--disable-extensions'],
  viewport: null,
  acceptDownloads: true,
});

if (!NO_INJECT) await ctx.addInitScript({ path: BOOTSTRAP });

const wire = (page) => {
  page.on('console', (m) => {
    const t = m.text() || '';
    if (t.includes('[满分助手]') || t.includes('[满分')) console.log('  [page]', t);
  });
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e.message || e).slice(0, 220)));
  page.on('framenavigated', (f) => {
    if (f === page.mainFrame()) console.log('  [nav]', f.url().slice(0, 140));
  });
};
ctx.pages().forEach(wire);
ctx.on('page', wire);

const page = ctx.pages()[0] || (await ctx.newPage());
try {
  await page.goto(URL_TARGET, { waitUntil: 'domcontentloaded', timeout: 90000 });
} catch (e) {
  console.log('打开页面超时/失败（可直接在地址栏重试）:', String(e.message).slice(0, 120));
}

console.log('='.repeat(70));
console.log('浏览器已启动  profile:', PROFILE);
console.log('站点        :', site.label);
console.log('注入状态    :', NO_INJECT ? '已关闭' : '已启用（' + path.basename(BOOTSTRAP) + '）');
console.log('浏览器      :', exe || 'chromium');
console.log('下一步      : 登录后进入课程页；' + (SITE_KEY === 'unipus' ? '右下角/侧边会出现 U校园助手面板' : '右下角悬浮按钮点开配置后启动'));
console.log('关闭浏览器窗口即退出；终端保持打开可看到脚本日志。');
console.log('='.repeat(70));

await new Promise((resolve) => {
  ctx.on('close', resolve);
  const t = setInterval(() => {
    if (ctx.pages().length === 0) {
      clearInterval(t);
      resolve();
    }
  }, 800);
});
process.exit(0);