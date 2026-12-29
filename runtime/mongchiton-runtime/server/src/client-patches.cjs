// Serve-time patches for the mirrored client. The files under client/ are never edited: the static
// handler in app.cjs passes each text response through apply() after the domain rewrite.
//
// Every patch is an exact-string replacement keyed by the file's path under the CDN root, and its
// `find` must occur exactly once in that file. If any patch of a file does not (another client
// build, a re-mirrored chunk), the whole file is served unpatched and a warning is logged once,
// rather than serving a half-patched chunk. CLIENT_PATCHES=0 turns the layer off.
//
// A patch sees the text actually served: by default the readable client (client-readable/, plain
// string literals, prettier-formatted), or the obfuscated mirror with CLIENT_READABLE=0, where strings
// sit in an encoded table and a patch has to replace the decoder call at the use site (`d(0x424)`).
// Give such a patch `variant: 'readable'` or `'original'`; a patch without one applies to both. The
// key is always the mirror path. docs/CLIENT-CHUNKS.md.
//
// The five patches that rewrote the quest-gate copy (Ám khí, Cung tên, the Ám khí inspect text, the
// Đan điền tab tooltip and its guide step) were removed when those systems went back to the original
// Trưởng Lão quests (508, 509, 510), so the client shows its own text again (docs/FEATURE-UNLOCKS.md).
//
// Full kungfu names (user decision, 2026-12-11): the Mộng Chí Tôn client abbreviates Độc Cô Cửu Kiếm
// and Giáng Long Thập Bát Chưởng as "Độc Cô 9 Kiếm" / "GL 18 Chưởng" on the Công pháp tab buttons, the
// GL18 panel title and the two lực chiến lines; its own tips and notices use the full names. The tab
// buttons are 80 px wide with nowrap, which is why the client shortened them, so kungfu.css lets a
// button wrap to two lines (one-line buttons keep their 20 px height). Readable form only for the JS:
// with CLIENT_READABLE=0 the encoded strings are left as they are.
const crypto = require('crypto');
const { encodeLiteral } = require('./auth/client-strings.cjs');

const BUILD = 'v/7c1bebf98598/src/';
const DUGU = 'Độc Cô Cửu Kiếm', GL18 = 'Giáng Long Thập Bát Chưởng';
const DEV_NOTICE_JS = '(window.__vlcmDevNotice?window.__vlcmDevNotice():alert("Tính năng đang được phát triển"))';
const ENC_CHUA_MO = encodeLiteral('Chưa mở');
const ENC_DEV_HASH = encodeLiteral('#dev');
const ENC_PAY_NOTE_ORIG = encodeLiteral('Chỉ nạp ở hai nơi này để được đảm bảo.');
const ENC_PAY_NOTE_NEW = encodeLiteral('Tính năng đang được phát triển.');
// Each entry: { id, file: BUILD + '<chunk>.js', find: "<exact text>", replace: "<text>", variant? }.
const PATCHES = Object.freeze([
  { id: 'kf-tab-dugu', file: BUILD + 'main.js', variant: 'readable',
    find: 'label: "Độc Cô 9 Kiếm",', replace: `label: "${DUGU}",` },
  { id: 'kf-tab-gl18', file: BUILD + 'main.js', variant: 'readable',
    find: 'label: "GL 18 Chưởng",', replace: `label: "${GL18}",` },
  { id: 'gl18-title', file: BUILD + 'chunk-TT4VHDC7.js', variant: 'readable',
    find: 'title: "GL 18 Chưởng",', replace: `title: "${GL18}",` },
  { id: 'power-gl18', file: BUILD + 'chunk-E7IVD3HZ.js', variant: 'readable',
    find: '"GL 18 Chưởng cộng:  "', replace: `"${GL18} cộng: "` },
  { id: 'power-dugu', file: BUILD + 'chunk-E7IVD3HZ.js', variant: 'readable',
    find: '"Độc Cô 9 Kiếm cộng: "', replace: `"${DUGU} cộng: "` },
  { id: 'kf-tab-wrap', file: 'v/7c1bebf98598/css/kungfu.css',
    find: '.kf-menu-btn{position:relative;isolation:isolate;width:80px;height:20px;padding:0;border:0;background:none;color:var(--c-blue50);text-align:center;line-height:19px;white-space:nowrap;cursor:pointer}',
    replace: '.kf-menu-btn{position:relative;isolation:isolate;width:80px;min-height:20px;height:auto;padding:3px 2px;border:0;background:none;color:var(--c-blue50);text-align:center;line-height:14px;white-space:normal;cursor:pointer}' },
  // --- v0.3.0: Same-tab S1 launch (readable & original) ---
  { id: 'portal-same-tab-open-r', file: BUILD + 'portal-main.js', variant: 'readable',
    find: 'ai = aj || ak ? null : window.open("", "_blank");', replace: 'ai = null;' },
  { id: 'portal-same-tab-nav-r', file: BUILD + 'portal-main.js', variant: 'readable',
    find: 'if (ak) {\n    location.replace(aq);\n    return;\n  }', replace: 'location.replace(aq);\n  return;' },
  { id: 'portal-discord-dev-r', file: BUILD + 'portal-main.js', variant: 'readable',
    find: 'ag.addEventListener("click", () => G(qt, { ui: Q.body })),',
    replace: `ag.addEventListener("click", () => ${DEV_NOTICE_JS}),` },
  { id: 'portal-same-tab-open-o', file: BUILD + 'portal-main.js', variant: 'original',
    find: "ai=aj||ak?null:window[b(0x41b)]('',b(0x1ea));", replace: 'ai=null;' },
  { id: 'portal-same-tab-nav-o', file: BUILD + 'portal-main.js', variant: 'original',
    find: 'if(ak){location[b(0x3e6)](aq);return;}', replace: 'location[b(0x3e6)](aq);return;' },
  { id: 'portal-discord-dev-o', file: BUILD + 'portal-main.js', variant: 'original',
    find: "ag[b(0x2b8)](b(0x28e),()=>G(qt,{'ui':Q[b(0x2c4)]})),ag;",
    replace: `ag[b(0x2b8)](b(0x28e),()=>${DEV_NOTICE_JS}),ag;` },
  // --- v0.3.0: Remove 3rd-party payment links (chunk-PDHAXXNK.js, readable & original) ---
  { id: 'pay-url1-r', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'readable',
    find: 'url: "https://pay.tpl.vn/"', replace: 'url: ""' },
  { id: 'pay-url2-r', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'readable',
    find: 'url: "https://ctv.tepaylink.vn/"', replace: 'url: ""' },
  { id: 'pay-host1-r', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'readable',
    find: 'host: "pay.tpl.vn"', replace: 'host: "Chưa mở"' },
  { id: 'pay-host2-r', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'readable',
    find: 'host: "ctv.tepaylink.vn"', replace: 'host: "Chưa mở"' },
  { id: 'pay-note-r', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'readable',
    find: 'i = "Chỉ nạp ở hai nơi này để được đảm bảo."', replace: 'i = "Tính năng đang được phát triển."' },
  { id: 'pay-open-r', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'readable',
    find: 'j.open(g, "_blank", "noopener");', replace: `${DEV_NOTICE_JS};` },
  { id: 'pay-url1-o', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'original',
    find: "'Ahr0Chm6lY9WyxKUDhbSlNzUlW'", replace: "''" },
  { id: 'pay-url2-o', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'original',
    find: "'Ahr0Chm6lY9JDhyUDgvWyxLSAw5RlNzUlW'", replace: "''" },
  { id: 'pay-host1-o', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'original',
    find: "'Cgf5lNrWBc52BG'", replace: `'${ENC_CHUA_MO}'` },
  { id: 'pay-host2-o', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'original',
    find: "'y3r2lNrLCgf5BgLUAY52BG'", replace: `'${ENC_CHUA_MO}'` },
  { id: 'pay-note-o', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'original',
    find: `'${ENC_PAY_NOTE_ORIG}'`, replace: `'${ENC_PAY_NOTE_NEW}'` },
  { id: 'pay-open-o', file: BUILD + 'chunk-PDHAXXNK.js', variant: 'original',
    find: 'function u(g,j=window){j[d(0x1ac)](g,d(0x1a0),d(0x1ab));}',
    replace: `function u(g,j=window){${DEV_NOTICE_JS};}` },
  // --- v0.3.0: Remove 3rd-party launcher links (chunk-VX66INII.js, readable & original) ---
  { id: 'launcher-dev-url-r', file: BUILD + 'chunk-VX66INII.js', variant: 'readable',
    find: '$ = "http://151.158.65.42/eflashdir0918/launcher/VLCM-Launcher-Dev.exe"', replace: '$ = "#dev"' },
  { id: 'launcher-prod-url-r', file: BUILD + 'chunk-VX66INII.js', variant: 'readable',
    find: 'C = "https://cdn-mct.tepaylink.vn/launcher/VLCM-Launcher.exe"', replace: 'C = "#dev"' },
  { id: 'launcher-H-r', file: BUILD + 'chunk-VX66INII.js', variant: 'readable',
    find: 'return (o && n.open(o, "_blank", "noopener"), o);', replace: `return (${DEV_NOTICE_JS}, "");` },
  { id: 'launcher-onpc-r', file: BUILD + 'chunk-VX66INII.js', variant: 'readable',
    find: 'P(this.win) ? this.download() : this.say(D, !0);', replace: `${DEV_NOTICE_JS};` },
  { id: 'launcher-dl-r', file: BUILD + 'chunk-VX66INII.js', variant: 'readable',
    find: 'this.win.open(this.url, "_blank", "noopener");', replace: `${DEV_NOTICE_JS};` },
  { id: 'launcher-dev-url-o', file: BUILD + 'chunk-VX66INII.js', variant: 'original',
    find: "'Ahr0CdOVlZe1ms4XntGUnJuUndiVzwzSyxnOzgLYmdKXoc9SyxvUy2HLCI9wtennluXHDw5JAgvYlurLDI5LEgu'", replace: `'${ENC_DEV_HASH}'` },
  { id: 'launcher-prod-url-o', file: BUILD + 'chunk-VX66INII.js', variant: 'original',
    find: "'Ahr0Chm6lY9Jzg4TBwn0lNrLCgf5BgLUAY52BI9SyxvUy2HLCI9wtennluXHDw5JAgvYlMv4zq'", replace: `'${ENC_DEV_HASH}'` },
  { id: 'launcher-H-o', file: BUILD + 'chunk-VX66INII.js', variant: 'original',
    find: 'return o&&n[c(0x1ac)](o,c(0x1b4),c(0x1d8)),o;', replace: `return ${DEV_NOTICE_JS},'';` },
  { id: 'launcher-onpc-o', file: BUILD + 'chunk-VX66INII.js', variant: 'original',
    find: 'P(this[c(0x1af)])?this[c(0x197)]():this[c(0x1b3)](D,!0x0);', replace: `${DEV_NOTICE_JS};` },
  { id: 'launcher-dl-o', file: BUILD + 'chunk-VX66INII.js', variant: 'original',
    find: 'this[c(0x1af)][c(0x1ac)](this[c(0x181)],c(0x1b4),c(0x1d8));', replace: `${DEV_NOTICE_JS};` },
  // --- v0.3.0: Copy link on Nạp modal also triggers dev notice (readable & original) ---
  { id: 'nap-copy-r', file: BUILD + 'm-nap-USJ6CZZV.js', variant: 'readable',
    find: 'onBam: () => z(window, document, F.url, () => K.datChu(v), E.el),',
    replace: `onBam: () => ${DEV_NOTICE_JS},` },
  { id: 'nap-copy-o', file: BUILD + 'm-nap-USJ6CZZV.js', variant: 'original',
    find: "'onBam':()=>z(window,document,F[c(0x18f)],()=>K[c(0x193)](v),E['el'])",
    replace: `'onBam':()=>${DEV_NOTICE_JS}` },
]);

function count(text, find) {
  let n = 0;
  for (let i = text.indexOf(find); i >= 0; i = text.indexOf(find, i + find.length)) n++;
  return n;
}

function createPatcher({ enabled = process.env.CLIENT_PATCHES !== '0', patches = PATCHES, warn = console.warn } = {}) {
  const byFile = new Map();
  for (const p of patches) {
    if (!p.find || p.find === p.replace) throw Error('client patch ' + p.id + ': empty or no-op');
    if (p.variant && p.variant !== 'readable' && p.variant !== 'original') throw Error('client patch ' + p.id + ': unknown variant ' + p.variant);
    if (!byFile.has(p.file)) byFile.set(p.file, []);
    byFile.get(p.file).push(p);
  }
  const warned = new Set();
  // file -> {key, text, etag}: the last result, so a 1.9 MB main.js is patched once per content.
  const cache = new Map();

  // Returns { text, applied: [ids], etag } where etag is set only when the file was patched.
  // `variant` ('readable' | 'original') selects the patches written for that form of the file.
  function apply(file, text, variant) {
    const all = enabled ? byFile.get(file) : undefined;
    const list = all && variant ? all.filter((p) => !p.variant || p.variant === variant) : all;
    if (!list || !list.length) return { text, applied: [], etag: null };
    const key = crypto.createHash('sha1').update(text).digest('hex');
    const hit = cache.get(file);
    if (hit && hit.key === key) return hit.result;
    const bad = list.filter((p) => count(text, p.find) !== 1);
    let result;
    if (bad.length) {
      if (!warned.has(file + key)) {
        warned.add(file + key);
        warn(
          `[client-patches] ${file}: ${bad.map((p) => `${p.id} (khớp ${count(text, p.find)} lần, cần đúng 1)`).join(', ')}` +
            ' — phục vụ file gốc không vá. Bản client khác build 7c1bebf98598? Cập nhật server/src/client-patches.cjs.',
        );
      }
      result = { text, applied: [], etag: null };
    } else {
      let out = text;
      for (const p of list) out = out.replace(p.find, () => p.replace);
      const etag = '"vlcm-' + crypto.createHash('sha1').update(out).digest('hex').slice(0, 20) + '"';
      result = { text: out, applied: list.map((p) => p.id), etag };
    }
    cache.set(file, { key, result });
    return result;
  }
  return { apply, enabled, files: [...byFile.keys()] };
}

module.exports = { createPatcher, PATCHES, count };
