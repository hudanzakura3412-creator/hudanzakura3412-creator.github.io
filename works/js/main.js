/* MIRA MUSIC — Works : 3D空間ギャラリー */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = (q, r = document) => r.querySelector(q);
const $$ = (q, r = document) => [...r.querySelectorAll(q)];
const { clamp, lerp, degToRad } = THREE.MathUtils;
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const fmt = t => { t = Math.max(0, Math.floor(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const pad2 = n => String(n).padStart(2, '0');

const ALL = (window.MIRA_WORKS || []).map((w, i) => ({ ...w, _n: i }));
const PROFILE = window.MIRA_PROFILE || { about: '', links: [] };
const CFG = Object.assign({ volume: 40, hoverVolume: 30, mediaBase: '' }, window.MIRA_CONFIG || {});
// 本編の動画は、公開時だけ別の置き場（mediaBase）から読む。ローカルでは手元の assets/video を使う。?remote を付けるとローカルでも置き場から読む
const USE_REMOTE = !!CFG.mediaBase && (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || new URLSearchParams(location.search).has('remote'));
const media = src => (USE_REMOTE && src && !/^https?:/.test(src)) ? CFG.mediaBase.replace(/\/$/, '') + '/' + src.split('/').pop() : src;
const volOf = (w, hover) => clamp(w.volume ?? (hover ? CFG.hoverVolume : CFG.volume), 0, 100);
// YouTubeの音量を決め、字幕を外す（字幕は再生が始まってからでないと外れないので何度か呼ぶ）
function tamePlayer(pl, vol) {
  try { pl.setVolume(vol); } catch (e) {}
  for (const m of ['captions', 'cc']) { try { pl.unloadModule(m); } catch (e) {} }
  try { pl.setOption('captions', 'track', {}); } catch (e) {}
}
const FORCE_HQ = new URLSearchParams(location.search).has('hq');
const PALETTE = ['#3d7bff', '#7fe7ff', '#ff4fa3', '#8b6bff', '#4fffc1'];
const PAIR2 = ['#7fe7ff', '#8b6bff', '#ffb86b', '#ff4fa3', '#3d7bff'];   // グラデーションの相手色
// 分類ごとの配色と空気感。mv = 青〜水色（これまでどおり）/ anime = 夕焼けの暖色・映画調 / short = ネオンのライム〜シアン・速い
const PALS = {
  mv:    { a: PALETTE, b: PAIR2, speed: 1 },
  anime: { a: ['#ff8a3d', '#ffd166', '#ff4f6d', '#ff6ad5', '#ffb14f'], b: ['#ffd166', '#ff4f6d', '#ffb86b', '#8b6bff', '#ff4f6d'], speed: 0.55 },
  short: { a: ['#2fe0a8', '#b6ff4f', '#3df0ff', '#ff4fa3', '#ffe14f'], b: ['#3df0ff', '#2fe0a8', '#b6ff4f', '#ffe14f', '#3df0ff'], speed: 1.9 },
};
const accentOf = w => PALS[catOf(w)].a[w._n % 5];
const accent2Of = w => PALS[catOf(w)].b[w._n % 5];
const isPortrait = w => w.orientation === 'portrait';
// 分類: mv = ミュージックビデオ / anime = AIアニメ / short = ショート動画（以前の 'ai' は anime として扱う）
const CATS = { mv: 'MUSIC VIDEO', anime: 'AI ANIME', short: 'SHORTS' };
const catOf = w => (w.category === 'ai' ? 'anime' : (CATS[w.category] ? w.category : 'mv'));
let toastT = 0;
function toast(msg) { const el = $('#toast'); if (!el) return; el.textContent = msg; el.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('is-on'), 1900); }
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOUCH = matchMedia('(hover:none)').matches;   // スマホ・タブレット
let mobVid = null;   // スマホ用: ENTER のタップで音の許可をもらった video を、作品が替わっても使い回す（新しい video だと音付きの自動再生が止められる）

const S = {
  list: ALL.slice(), s: 0, target: 0, anchor: 0, vel: 0, focus: -1,
  mx: 0, my: 0, pmx: 0, pmy: 0, hover: -1, focusSince: 0,
  theater: false, index: false, ready: false, narrow: false, lite: false,
};
S.pulse = 0; S.colA = new THREE.Color(PALETTE[0]); S.colB = new THREE.Color(PAIR2[3]);
S.mood = 'mv'; S.filterCat = ''; S.speedK = 1; S.flow = 0;
S.res = 1;   // 3Dを描く解像度の倍率。コマ数が足りない端末では自動で下げる（下のほうの「重い端末では」を参照）
let N = S.list.length;

/* ------------------------------------------------------------------ loader */
const ld = { shown: 0, goal: 0.05, t: performance.now() };
function tickLoader() {
  const now = performance.now(), dt = Math.min(0.25, (now - ld.t) / 1000); ld.t = now;
  ld.shown = Math.min(ld.goal, ld.shown + dt * (0.9 + (ld.goal - ld.shown) * 3));
  $('#ldNum').textContent = String(Math.round(ld.shown * 100)).padStart(3, '0');
  $('#ldBar').style.width = (ld.shown * 100) + '%';
  if (ld.shown < 0.999) requestAnimationFrame(tickLoader); else { $('#ldNum').textContent = '100'; $('#loader').classList.add('is-done'); }
}

/* ------------------------------------------------------------------ text fx */
function splitChars(el) {
  const text = el.textContent; el.textContent = '';
  [...text].forEach((c, i) => {
    const s = document.createElement('span'); s.className = 'ch'; s.style.setProperty('--i', i);
    s.textContent = c === ' ' ? ' ' : c; el.appendChild(s);
  });
}
const GLYPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/_<>*+';
function scramble(el, text) {
  cancelAnimationFrame(el._raf); let f = 0; const total = 20, chars = [...text];
  (function step() {
    f++; const p = f / total;
    el.textContent = chars.map((c, i) => (i / chars.length < p || c === ' ') ? c : GLYPH[Math.random() * GLYPH.length | 0]).join('');
    if (f < total) el._raf = requestAnimationFrame(step); else el.textContent = text;
  })();
}

/* ------------------------------------------------------------------ posters & textures */
function poster(w) {
  if (w._poster) return w._poster;
  const land = !isPortrait(w), W = land ? 1024 : 576, H = land ? 576 : 1024;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), col = accentOf(w);
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b1436'); bg.addColorStop(1, '#04060f');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(W * .72, H * .3, 0, W * .72, H * .3, Math.max(W, H) * .75);
  rg.addColorStop(0, col + '77'); rg.addColorStop(1, col + '00'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
  const col2 = accent2Of(w), rg2 = g.createRadialGradient(W * .1, H * .95, 0, W * .1, H * .95, Math.max(W, H) * .6);
  rg2.addColorStop(0, col2 + '55'); rg2.addColorStop(1, col2 + '00'); g.fillStyle = rg2; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.055)'; g.lineWidth = 1;
  for (let x = -H; x < W; x += 26) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H, 0); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,.92)'; g.textBaseline = 'top';
  g.font = `700 ${land ? 150 : 128}px Syncopate, sans-serif`; g.fillText(pad2(w._n + 1), 44, 40);
  g.textBaseline = 'alphabetic'; g.font = `700 ${land ? 40 : 30}px Syncopate, "Zen Kaku Gothic New", sans-serif`;
  const words = String(w.title || '').split(' '); let line = '', y = H - 110; const lines = [];
  for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (g.measureText(t).width > W - 88 && line) { lines.push(line); line = wd; } else line = t; }
  lines.push(line); y -= (lines.length - 1) * (land ? 46 : 36);
  lines.forEach((l, i) => g.fillText(l, 44, y + i * (land ? 46 : 36)));
  g.fillStyle = col; g.font = '500 20px "JetBrains Mono", monospace';
  g.fillText(w.placeholder ? 'COMING SOON' : 'MIRA MUSIC', 44, H - 48);
  w._poster = c; return c;
}
function thumbURL(w) {
  if (w.thumb) return w.thumb;
  if (w.source?.type === 'youtube') return `https://i.ytimg.com/vi/${w.source.id}/maxresdefault.jpg`;
  return null;
}
function prepTexture(w) {
  if (w._tex) return w._ready;
  const t = new THREE.CanvasTexture(poster(w)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  w._tex = t; w._texAspect = poster(w).width / poster(w).height; w._img = null;
  const url = thumbURL(w);
  w._ready = !url ? Promise.resolve() : new Promise(res => {
    const tryLoad = (u, fallback) => {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (img.naturalWidth < 200 && fallback) return tryLoad(fallback, null);
        // 作品数が多いので、サムネは長辺1024pxまで縮めてからテクスチャにする（GPUメモリの節約）
        const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
        w._tex = tx; w._texAspect = img.naturalWidth / img.naturalHeight; w._img = u;
        const card = $(`.ix-card[data-n="${w._n}"] .ix-thumb`); if (card) card.style.setProperty('--img', `url("${new URL(u, location.href).href}")`);
        res();
      };
      img.onerror = () => fallback ? tryLoad(fallback, null) : res();
      img.src = u;
    };
    const fb = (!w.thumb && w.source?.type === 'youtube') ? `https://i.ytimg.com/vi/${w.source.id}/hqdefault.jpg` : null;
    tryLoad(url, fb); setTimeout(res, 4500);
  });
  return w._ready;
}

/* ------------------------------------------------------------------ three setup */
let renderer, scene, camera, GL_OK = true;
const canvas = $('#gl');
try {
  // 先に別の小さなキャンバスで描画方式を調べる（CPUで描く環境では、輪郭のなめらか処理を最初から切るため）
  const pc = document.createElement('canvas'), pg = pc.getContext('webgl2') || pc.getContext('webgl'), ext = pg && pg.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? String(pg.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  S.lite = /swiftshader|basic render|llvmpipe|software/i.test(name) || new URLSearchParams(location.search).has('lite');
  const lose = pg && pg.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !S.lite, alpha: false, powerPreference: 'high-performance' });
  // 軽量表示は後処理が無いので、CSS側で同じだけ暗くする。カーソルはブラウザ標準のものを使う（描画が遅くても動きが遅れない）
  if (S.lite) { document.body.classList.add('lite', 'native-cur'); S.res = 0.75; }
} catch (e) { GL_OK = false; document.body.classList.add('no-gl'); }

const FOV = 50, FOV_T = Math.tan(degToRad(FOV / 2));
let SP = 16;
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const path = (s, out) => out.set(Math.sin(s * 0.85) * 5.5, Math.sin(s * 0.55 + 1.0) * 2.2 - 1.85, -s * SP);
const tangent = (s, out) => { path(s + 0.01, _a); path(s - 0.01, _b); return out.copy(_a).sub(_b).normalize(); };
const UP = new THREE.Vector3(0, 1, 0);

const world = new THREE.Group();
let panels = [], gates = [], stars = [], streaks, streakData = [], grid, core, coreBars, endRings, glowTex;
let nebula, shards, shardData = [], shock, composer, bloom, fxPass;
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(-9, -9);

const PANEL_VS = `
varying vec2 vUv; uniform float uTime, uVel, uHover;
void main(){ vUv = uv; vec3 p = position;
  p.z += sin(p.y * 1.6 + uTime * 2.2) * 0.07 * clamp(abs(uVel), 0., 1.6) + sin(p.x * 2. + uTime * 3.) * 0.02 * uHover;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`;
const PANEL_FS = `
varying vec2 vUv;
uniform sampler2D uTex, uTex2; uniform float uMix, uTexAspect2, uVid, uVid2; uniform vec2 uSize; uniform vec3 uAccent, uAccent2;
// 動画のテクスチャは、画像と違って色の変換（sRGB→リニア）が自動で掛からない。ここで掛けないと、最後にもう一度明るく変換されて
// 全体が白っぽく浅い色になる（全画面の <video> と見比べると分かる）
vec3 toLin(vec3 c){ return mix(pow(c * .9478672986 + .0521327014, vec3(2.4)), c * .0773993808, vec3(lessThanEqual(c, vec3(.04045)))); }
uniform float uTexAspect, uFocus, uHover, uAlpha, uTime, uVel;
float sdRB(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main(){
  vec2 p = (vUv - .5) * uSize; float m = .22; vec2 hs = uSize * .5 - m;
  float d = sdRB(p, hs, .07); float aa = fwidth(d) * 1.2 + .0005;
  vec2 iuv = p / (hs * 2.) + .5; float pa = hs.x / hs.y;
  vec2 sc = uTexAspect > pa ? vec2(pa / uTexAspect, 1.) : vec2(1., uTexAspect / pa);
  iuv = (iuv - .5) * sc * (1. - .05 * uHover) + .5;
  float v = min(abs(uVel), 1.6);
  float tear = step(.94, sin(iuv.y * 38. + uTime * 11.)) * v * .035;
  float sh = .0035 * uHover + v * .012 + tear;
  vec3 col = vec3(texture2D(uTex, iuv + vec2(sh, 0.)).r, texture2D(uTex, iuv).g, texture2D(uTex, iuv - vec2(sh, 0.)).b);
  if (uVid > .5) col = toLin(col);
  // 2枚目（スマホの動画）。サムネの上にふわっと重ねる
  vec2 sc2 = uTexAspect2 > pa ? vec2(pa / uTexAspect2, 1.) : vec2(1., uTexAspect2 / pa);
  vec2 iuv2 = (p / (hs * 2.)) * sc2 * (1. - .05 * uHover) + .5;
  vec3 col2 = vec3(texture2D(uTex2, iuv2 + vec2(sh, 0.)).r, texture2D(uTex2, iuv2).g, texture2D(uTex2, iuv2 - vec2(sh, 0.)).b);
  if (uVid2 > .5) col2 = toLin(col2);
  col = mix(col, col2, uMix);
  col *= mix(.28, .8, uFocus);
  vec3 grad = mix(uAccent, uAccent2, clamp(iuv.y + .25 * sin(iuv.x * 3. + uTime * .6), 0., 1.));
  col = mix(col, grad * .5, .3 * (1. - uFocus)); col += grad * .02;
  col *= .965 + .035 * sin(p.y * 240.);
  float sweep = smoothstep(.06, 0., abs(fract(iuv.x * .6 + iuv.y * .25 - uTime * .11) - .5)) * .01 * uFocus;
  col += sweep;
  float inside = 1. - smoothstep(-aa, aa, d);
  float line = 1. - smoothstep(.006, .006 + aa, abs(d - .11));
  vec2 ap = abs(p); float corner = step(hs.x - .5, ap.x) * step(hs.y - .5, ap.y);
  line *= mix(corner, 1., uFocus);
  vec3 fc = mix(uAccent, uAccent2, .5 + .5 * sin(atan(p.y, p.x) * 2. + uTime * 1.2));
  float rim = smoothstep(-.9, 0., d) * inside; col += mix(uAccent, uAccent2, iuv.x) * rim * rim * (.03 + .05 * uFocus);
  vec3 outc = col * inside + fc * line * (.5 + .45 * uFocus) * (1. - inside);
  gl_FragColor = vec4(outc, max(inside, line) * uAlpha);
  #include <colorspace_fragment>
}`;

const SDRB = `float sdRB(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }`;
const GHOST_FS = `varying vec2 vUv; uniform vec2 uSize; uniform vec3 uA, uB; uniform float uAlpha, uTime, uK;
${SDRB}
void main(){ vec2 p = (vUv - .5) * uSize; vec2 hs = uSize * .5 - .22; float d = sdRB(p, hs, .07); float aa = fwidth(d) * 1.2 + .0005;
  float inside = 1. - smoothstep(-aa, aa, d); float line = 1. - smoothstep(.008, .008 + aa, abs(d));
  float g = clamp(vUv.x * .6 + vUv.y * .6 + .15 * sin(uTime * .7 + uK), 0., 1.); vec3 c = mix(uA, uB, g);
  gl_FragColor = vec4(c, (inside * (.035 + .16 * g * g) + line * .32) / uK * uAlpha); }`;
const NEBULA_FS = `varying vec3 vD; uniform float uTime; uniform vec3 uA, uB;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * n3(p); p *= 2.03; a *= .5; } return s; }
void main(){ vec3 d = normalize(vD); float t = uTime * .03;
  float a = fbm(d * 2.4 + vec3(t, 0., t * .6)); float b = fbm(d * 3.6 + vec3(4., t * .8, -t) + a);
  vec3 col = vec3(.012, .018, .05);
  col += uA * smoothstep(.45, .85, a) * .13; col += uB * smoothstep(.5, .9, b) * .1;
  col += mix(uA, uB, d.x * .5 + .5) * pow(clamp(1. - abs(d.y + .12) * 3., 0., 1.), 3.) * .07;
  gl_FragColor = vec4(col, 1.); }`;
const FX_FS = `uniform sampler2D tDiffuse; uniform float uVel, uPulse, uTime; varying vec2 vUv;
void main(){ vec2 c = vUv - .5; float r = length(c);
  float ca = (.0012 + uVel * .006 + uPulse * .003) * (.3 + r * 2.4);
  vec3 col = vec3(0.); float blur = (uVel * .05 + uPulse * .015) * r;
  for (int i = 0; i < 6; i++) { float f = float(i) / 5.; vec2 uv = vUv - c * blur * f;
    col += vec3(texture2D(tDiffuse, uv + c * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * ca).b); }
  col /= 6.;
  col *= (1. - .34 * smoothstep(.3, .85, r)) * .72;   // 全体の明るさ（.84 → .72。白飛びするとの指摘で下げた）
  col = clamp(col, 0., 64.); if (!(col.r + col.g + col.b >= 0.)) col = vec3(0.);
  gl_FragColor = vec4(col, 1.); }`;
const INST_VS = `attribute vec3 aCA, aCB; attribute float aOp; varying vec3 vA, vB; varying vec2 vUv; varying float vG, vO;
void main(){ vA = aCA; vB = aCB; vO = aOp; vUv = uv; vG = position.z + .5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`;
function instColors(geo, n, opFn) {
  const a = new Float32Array(n * 3), b = new Float32Array(n * 3), o = new Float32Array(n), c1 = new THREE.Color(), c2 = new THREE.Color();
  for (let i = 0; i < n; i++) { const k = Math.random() * 5 | 0; c1.set(PALETTE[k]); c2.set(PAIR2[k]); a.set([c1.r, c1.g, c1.b], i * 3); b.set([c2.r, c2.g, c2.b], i * 3); o[i] = opFn(i); }
  geo.setAttribute('aCA', new THREE.InstancedBufferAttribute(a, 3)); geo.setAttribute('aCB', new THREE.InstancedBufferAttribute(b, 3)); geo.setAttribute('aOp', new THREE.InstancedBufferAttribute(o, 1));
}
function recolorInst(geo, pal) {
  const A = geo.getAttribute('aCA'), B = geo.getAttribute('aCB'); if (!A || !B) return;
  const c1 = new THREE.Color(), c2 = new THREE.Color();
  for (let i = 0; i < A.count; i++) { const k = Math.random() * 5 | 0; c1.set(pal.a[k]); c2.set(pal.b[k]); A.setXYZ(i, c1.r, c1.g, c1.b); B.setXYZ(i, c2.r, c2.g, c2.b); }
  A.needsUpdate = B.needsUpdate = true;
}
// 空間全体の色と空気感を、分類に合わせて切り替える（光の筋・破片・床・中央の多面体と輪）
function setMood(cat) {
  if (!PALS[cat] || S.mood === cat) return;
  S.mood = cat; document.body.dataset.cat = cat;
  if (!GL_OK || !streaks) return;
  const pal = PALS[cat];
  recolorInst(streaks.geometry, pal); if (shards) recolorInst(shards.geometry, pal);
  grid.material.uniforms.uCol.value.set(pal.a[0]);
  core.userData.ico.material.color.set(pal.a[1]); core.userData.ico2.material.color.set(pal.a[0]);
  core.children.forEach(c => { if (c.isSprite) c.material.color.set(pal.a[0]); });
  const bc = new THREE.Color(), b1 = new THREE.Color(pal.a[0]), b2 = new THREE.Color(pal.a[1]), b3 = new THREE.Color(pal.a[2]), BN = coreBars.count;
  for (let i = 0; i < BN; i++) { const f = i / BN; bc.copy(f < .5 ? b1 : b2).lerp(f < .5 ? b2 : b3, (f % .5) * 2); if (f > .85) bc.lerp(b1, (f - .85) / .15); coreBars.setColorAt(i, bc); }
  if (coreBars.instanceColor) coreBars.instanceColor.needsUpdate = true;
}
const CARD = { all: 'ALL WORKS', mv: 'MUSIC VIDEO', anime: 'AI ANIME', short: 'SHORTS', landscape: 'LANDSCAPE', portrait: 'PORTRAIT' };
function catCard(f, n) {
  const el = $('#catCard'); if (!el) return;
  el.innerHTML = '<b></b><span></span>'; $('b', el).textContent = CARD[f] || ''; $('span', el).textContent = pad2(n) + (n === 1 ? ' WORK' : ' WORKS');
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
}
function ringMat(a, b, op) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uOp: { value: op }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vP; uniform vec3 uA, uB; uniform float uOp, uTime; void main(){ float g = atan(vP.y, vP.x) / 6.2832 + uTime * .06;
      vec3 c = mix(uA, uB, .5 + .5 * sin(g * 6.2832)); float w = clamp(.5 + .5 * sin(g * 12.566 + 1.), 0., 1.); float a = .18 + .82 * w * w; gl_FragColor = vec4(c, a * uOp); }` });
}

function makeGlowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,.55)'); r.addColorStop(.4, 'rgba(255,255,255,.14)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}

function initScene() {
  renderer.setClearColor(0x04060f, 1);
  scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x04060f, 0.016);
  camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 600);
  scene.add(world); glowTex = makeGlowTex();

  // 星（タイル2枚をカメラに追従させて無限に続ける）
  const count = S.lite ? 900 : 2600, L = 300, pos = new Float32Array(count * 3), colr = new Float32Array(count * 3);
  const cA = new THREE.Color('#7f9be0'), cB = new THREE.Color('#7fe7ff'), cC = new THREE.Color('#ff9ccb');
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - .5) * 170; pos[i * 3 + 1] = (Math.random() - .5) * 110; pos[i * 3 + 2] = -Math.random() * L;
    const c = Math.random() < .75 ? cA : Math.random() < .6 ? cB : cC; colr[i * 3] = c.r; colr[i * 3 + 1] = c.g; colr[i * 3 + 2] = c.b;
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  const sm = new THREE.PointsMaterial({ size: 0.2, map: glowTex, vertexColors: true, opacity: 0.45, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let k = 0; k < 2; k++) { const p = new THREE.Points(sg, sm); p.frustumCulled = false; p.userData.L = L; stars.push(p); scene.add(p); }

  // 光の筋
  const n = S.lite ? 50 : 190;
  const sgeo = new THREE.BoxGeometry(0.04, 0.04, 1);
  for (let i = 0; i < n; i++) {
    let x, y; do { x = (Math.random() - .5) * 46; y = (Math.random() - .5) * 22 + 1; } while (Math.abs(x) < 5.5 && Math.abs(y) < 4);
    const big = Math.random() < 0.12;
    streakData.push({ x, y, z0: Math.random() * 120, sp: 4 + Math.random() * 18, len: (2 + Math.random() * 11) * (big ? 2.2 : 1), w: big ? 2 : 1, big });
  }
  instColors(sgeo, n, i => streakData[i].big ? 0.5 : 0.1 + Math.random() * 0.55);
  streaks = new THREE.InstancedMesh(sgeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: INST_VS,
    fragmentShader: `varying vec3 vA, vB; varying float vG, vO; void main(){ float g = clamp(vG, 0., 1.); gl_FragColor = vec4(mix(vB, vA, g), vO * g * g * .34); }` }), n);
  streaks.frustumCulled = false; scene.add(streaks);

  // グリッドの床
  grid = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCol: { value: new THREE.Color('#3d7bff') } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vW; uniform vec3 uCam, uCol; uniform float uTime;
      void main(){ vec2 g = vW.xz / 4.; vec2 f = abs(fract(g - .5) - .5) / fwidth(g); float l = 1. - min(min(f.x, f.y), 1.);
        float dist = length(vW.xz - uCam.xz); float fade = exp(-dist * .022);
        float pulse = smoothstep(.9, 1., sin(dist * .12 - uTime * 1.6) * .5 + .5);
        vec3 c = mix(uCol, vec3(1., .31, .64), smoothstep(15., 80., dist)); gl_FragColor = vec4(c * (.5 + .22 * pulse), l * fade * .26); }`,
  }));
  grid.rotation.x = -Math.PI / 2; grid.frustumCulled = false; scene.add(grid);

  // ヒーローの核（ワイヤー多面体＋スペクトラムの輪）
  core = new THREE.Group();
  const ico = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(2.3, 1)), new THREE.LineBasicMaterial({ color: 0x7fe7ff, transparent: true, opacity: .24, blending: THREE.AdditiveBlending }));
  const ico2 = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(3.3, 0)), new THREE.LineBasicMaterial({ color: 0x3d7bff, transparent: true, opacity: .18, blending: THREE.AdditiveBlending }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x3d7bff, transparent: true, opacity: .2, blending: THREE.AdditiveBlending, depthWrite: false })); halo.scale.setScalar(17);
  const BARS = 96; coreBars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.028, 1, 0.028), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .17, blending: THREE.AdditiveBlending, depthWrite: false }), BARS);
  { const bc = new THREE.Color(), b1 = new THREE.Color('#3d7bff'), b2 = new THREE.Color('#7fe7ff'), b3 = new THREE.Color('#ff4fa3');
    for (let i = 0; i < BARS; i++) { const f = i / BARS; bc.copy(f < .5 ? b1 : b2).lerp(f < .5 ? b2 : b3, (f % .5) * 2); if (f > .85) bc.lerp(b1, (f - .85) / .15); coreBars.setColorAt(i, bc); } }
  core.add(halo, ico, ico2, coreBars); core.userData = { ico, ico2 }; scene.add(core);

  // 終点の輪
  endRings = new THREE.Group();
  [3.2, 4.6, 6.2].forEach((r, i) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 6, 120), new THREE.MeshBasicMaterial({ color: PALETTE[i], transparent: true, opacity: .34, blending: THREE.AdditiveBlending, depthWrite: false }));
    t.userData.sp = (i % 2 ? -1 : 1) * (0.25 + i * 0.12); endRings.add(t);
  });
  const eh = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff4fa3, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false })); eh.scale.setScalar(20); endRings.add(eh);
  scene.add(endRings);

  // 衝撃波（作品に着いた瞬間に広がる輪）
  shock = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 128), ringMat(PALETTE[0], PAIR2[0], 0)); shock.visible = false; shock.userData.t = 9; scene.add(shock);

  S.touch = matchMedia('(hover:none)').matches;
  if (!S.lite) {
    // 星雲（作品ごとに色が移り変わる背景）
    nebula = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { uTime: { value: 0 }, uA: { value: S.colA.clone() }, uB: { value: S.colB.clone() } },
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: NEBULA_FS }));
    nebula.renderOrder = -10; nebula.frustumCulled = false; scene.add(nebula);

    // ガラスの破片（不透明度がばらばらの三角形）
    const m = 80, tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute([-.6, -.4, 0, .7, -.2, 0, 0, .7, 0], 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, .5, 1], 2));
    for (let i = 0; i < m; i++) {
      let x, y; do { x = (Math.random() - .5) * 40; y = (Math.random() - .5) * 20 + 1; } while (Math.abs(x) < 6.5 && Math.abs(y) < 4.5);
      shardData.push({ x, y, z0: Math.random() * 120, sp: 0.6 + Math.random() * 3, sc: 0.4 + Math.random() * Math.random() * 3.4, rx: (Math.random() - .5) * 1.2, ry: (Math.random() - .5) * 1.2, rz: (Math.random() - .5) * .8 });
    }
    instColors(tg, m, () => 0.05 + Math.random() * Math.random() * 0.5);
    shards = new THREE.InstancedMesh(tg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: INST_VS,
      fragmentShader: `varying vec3 vA, vB; varying vec2 vUv; varying float vO; void main(){ float g = vUv.y;
        float e = 1. - smoothstep(0., .05, min(vUv.y, min(vUv.x - vUv.y * .5, 1. - vUv.x - vUv.y * .5)));
        gl_FragColor = vec4(mix(vA, vB, g), vO * (.2 + .8 * g * g) * .42 + e * vO * .16); }` }), m);
    shards.frustumCulled = false; scene.add(shards);

    // 後処理（ブルーム＋色収差＋放射ブラー）。スマホでは使わない（計算の乱れが黒い四角になって広がることがある）
    if (!S.touch || FORCE_HQ) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.06, 0.45, 0.82); composer.addPass(bloom);
    fxPass = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uVel: { value: 0 }, uPulse: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: FX_FS });
    composer.addPass(fxPass); composer.addPass(new OutputPass());
    }
  }
}

/* ------------------------------------------------------------------ world build */
function layoutFor(w, aspect, narrow) {
  const land = !isPortrait(w), pw = land ? 6.4 : 2.7, ph = land ? 3.6 : 4.8;
  if (narrow) {
    const dist = Math.max(7, (pw + 0.7) / (2 * FOV_T * aspect) * 1.06, (ph + 0.6) / (2 * FOV_T) * 1.78);
    return { pw, ph, dist, off: 0, lift: dist * FOV_T * 0.15 };
  }
  const off = land ? 1.9 : 2.6;
  const dist = Math.max(7, (off + pw / 2 + 0.95) / (FOV_T * aspect));
  return { pw, ph, dist, off, lift: 0.15 };
}

function build() {
  for (const p of panels) { stopPreview(p); p.group.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose(); }); }
  for (const g of gates) { g.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose(); }); }
  world.clear(); panels = []; gates = [];
  N = S.list.length;
  const aspect = innerWidth / innerHeight; S.narrow = aspect < 1.05;
  const lays = S.list.map(w => layoutFor(w, aspect, S.narrow));
  SP = Math.max(16, ...lays.map(l => l.dist * 1.9));

  const C = new THREE.Vector3(), T = new THREE.Vector3(), R = new THREE.Vector3();
  S.list.forEach((w, i) => {
    const k = i + 1, L = lays[i], side = S.narrow ? 0 : (k % 2 ? 1 : -1);
    prepTexture(w);
    path(k, C); tangent(k, T); R.crossVectors(T, UP).normalize();
    const group = new THREE.Group();
    group.position.copy(C).addScaledVector(T, L.dist).addScaledVector(R, side * L.off); group.position.y += L.lift;
    group.lookAt(C.x, C.y + L.lift * 0.5, C.z);
    const m = 0.22, size = new THREE.Vector2(L.pw + m * 2, L.ph + m * 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: PANEL_VS, fragmentShader: PANEL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uTex: { value: w._tex }, uTex2: { value: w._tex }, uMix: { value: 0 }, uVid: { value: 0 }, uVid2: { value: 0 }, uTexAspect2: { value: w._texAspect }, uSize: { value: size }, uAccent: { value: new THREE.Color(accentOf(w)) }, uAccent2: { value: new THREE.Color(accent2Of(w)) }, uTexAspect: { value: w._texAspect },
        uFocus: { value: 0 }, uHover: { value: 0 }, uAlpha: { value: 0 }, uTime: { value: 0 }, uVel: { value: 0 },
      },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size.x, size.y, 24, 24), mat); mesh.userData.i = i; mesh.renderOrder = 2;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: accentOf(w), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(L.pw * 2.6, L.ph * 2.6, 1); glow.position.z = -0.4; glow.renderOrder = 1;
    const ghosts = [1, 2].map(n => {
      const gm = new THREE.Mesh(new THREE.PlaneGeometry(size.x, size.y), new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: GHOST_FS,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uSize: { value: size }, uA: { value: new THREE.Color(accentOf(w)) }, uB: { value: new THREE.Color(accent2Of(w)) }, uAlpha: { value: 0 }, uTime: { value: 0 }, uK: { value: n } },
      }));
      gm.position.set(-(side || 1) * 0.42 * n, -0.3 * n, -0.7 * n); gm.renderOrder = 1; gm.userData.n = n; gm.visible = !S.lite; group.add(gm); return gm;
    });
    group.add(glow, mesh); world.add(group);
    panels.push({ w, i, k, group, mesh, glow, ghosts, side, pw: L.pw, ph: L.ph, base: group.position.clone(), baseQ: group.quaternion.clone(), focus: 0, hover: 0, video: null, vtex: null });
  });

  // ゲート（駅と駅のあいだの輪）
  for (let k = 0; k <= N; k++) {
    const g = new THREE.Group(), s = k + 0.5; path(s, C); tangent(s, T);
    g.position.copy(C); g.lookAt(C.clone().add(T));
    const gp = PALS[catOf(S.list[Math.min(k, N - 1)] || {})];   // 次に着く作品の分類の色
    const col = gp.a[k % 3];
    const col2 = gp.b[(k + 1) % 5];
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.022, 6, 180), ringMat(col, col2, 0.36));
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.012, 6, 180), ringMat(col2, col, 0.22));
    const disc = new THREE.Mesh(new THREE.RingGeometry(6.25, 9.55, 128, 1), ringMat(col, col2, 0.025));
    const dash = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: .24, blending: THREE.AdditiveBlending, depthWrite: false }));
    const pts = []; for (let j = 0; j < 72; j++) { const a = j / 72 * Math.PI * 2, r0 = 6.6, r1 = j % 6 === 0 ? 7.5 : 6.9; pts.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0); }
    dash.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const arc = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.03, 6, 60, Math.PI * 0.7), new THREE.MeshBasicMaterial({ color: col2, transparent: true, opacity: .13, blending: THREE.AdditiveBlending, depthWrite: false }));   // 白い弧をやめて分類の色に
    g.add(disc, ring, ring2, dash, arc); g.userData = { dash, arc, dir: k % 2 ? 1 : -1, mats: [ring.material, ring2.material, disc.material] }; world.add(g); gates.push(g);
  }

  path(0, C); tangent(0, T); core.position.copy(C).addScaledVector(T, S.narrow ? 17 : 14); core.position.y += 0.4;
  path(N + 1, C); tangent(N + 1, T); endRings.position.copy(C).addScaledVector(T, 12); endRings.lookAt(C);

  S.target = S.anchor = clamp(S.anchor, 0, N + 1); S.s = clamp(S.s, 0, N + 1);
  buildRail(); buildIndex(); S.focus = -1;
}

/* パネル上の無音プレビュー（mp4があるときだけ） */
function startPreview(p, main = false, defer = false) {
  // defer=true: 読み込みだけ始めて、再生は p.pending() を呼ぶまで待つ（スマホ: 指を離した時に読み込み、着いてから再生）
  // main=false: 無音ループ（preview があればそれ、無ければ本編）／ main=true: 本編を開始秒から
  // スマホは、作品の前に着いたら本編を音付きで自動再生する
  const fileSrc = p.w.source?.type === 'file' ? media(p.w.source.src) : null;
  if (TOUCH && fileSrc) main = true;
  const src = main ? fileSrc : (p.w.preview || fileSrc);
  if (!src || p.video || S.theater) return;
  p.isMain = src === fileSrc;
  const shared = TOUCH && p.isMain && mobVid;
  const v = shared ? mobVid : document.createElement('video');
  const st = p.isMain ? (p.w.startAt || 0) : 0;
  v.playsInline = true; v.crossOrigin = 'anonymous'; v.preload = 'auto'; v.loop = !p.isMain;
  v.muted = shared ? !activated() : true;
  v.onended = p.isMain ? () => { v.currentTime = st; v.play().catch(() => {}); } : null;
  v.onloadedmetadata = () => { if (st) v.currentTime = st; };
  v.src = src;
  // 最初の1コマが実際に描けるようになってから差し替える（先に差し替えると、デコード前の黒い板が一瞬見える）
  const swap = () => {
    if (p.video !== v || p.vtex) return;
    p.vtex = new THREE.VideoTexture(v); p.vtex.colorSpace = THREE.SRGBColorSpace;
    const U = p.mesh.material.uniforms, asp = (v.videoWidth / v.videoHeight) || p.w._texAspect;
    // スマホ: 動画は2枚目に入れておき、着いてから重ねる（サムネは見えたまま）。PC: そのまま差し替え
    if (TOUCH) { U.uTex2.value = p.vtex; U.uTexAspect2.value = asp; } else { U.uTex.value = p.vtex; U.uTexAspect.value = asp; }
  };
  const armed = () => {
    if (p.video !== v) return;
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => v.requestVideoFrameCallback(swap));
    const tu = () => { if (p.video !== v) return v.removeEventListener('timeupdate', tu); if (v.currentTime > st + 0.05 && v.readyState >= 2) { v.removeEventListener('timeupdate', tu); swap(); } };
    v.addEventListener('timeupdate', tu);
  };
  p.video = v;
  const go = () => v.play().then(armed).catch(e => {
    if (p.video !== v) return;
    // 音付きの再生がブラウザに止められたときだけ無音にする。読み込みの切り替えで中断されただけなら、そのままやり直す
    if (e && e.name === 'NotAllowedError') v.muted = true;
    v.play().then(armed).catch(() => {});
  });
  if (defer) { p.pending = go; try { v.load(); } catch (e) {} } else go();
}
function stopPreview(p) {
  if (!p.video) return;
  const v = p.video; p.pending = null; v.pause(); v.onended = null; v.onloadedmetadata = null;
  if (v !== mobVid) { v.removeAttribute('src'); v.load(); }
  p.video = null; p.isMain = false;
  if (p.vtex) { p.vtex.dispose(); p.vtex = null; }
}

/* スマホ: 次の作品の動画を先に読み込み始めておく（着いてすぐ再生できるように） */
let preVid = null, preAnchor = -1;
function warmNext(k) {
  const w = S.list[k - 1], src = w && w.source?.type === 'file' ? media(w.source.src) : null; if (!src) return;
  if (!preVid) { preVid = document.createElement('video'); preVid.muted = true; preVid.playsInline = true; preVid.crossOrigin = 'anonymous'; preVid.preload = 'auto'; }
  if (preVid.dataset.src === src) return; preVid.dataset.src = src; preVid.src = src + ((w.startAt || 0) > 0 ? '#t=' + w.startAt : ''); preVid.load();
}

/* ------------------------------------------------------------------ HUD */
const info = $('#info'), hero = $('#hero'), outro = $('#outro'), rail = $('#rail');
function buildRail() {
  rail.innerHTML = ''; rail.style.setProperty('--n', N + 2);
  for (let k = 0; k <= N + 1; k++) {
    const b = document.createElement('button'); b.innerHTML = '<i></i>';
    b.setAttribute('aria-label', k === 0 ? 'トップ' : k === N + 1 ? 'ABOUT' : `作品 ${k}`);
    b.addEventListener('click', () => goTo(k)); rail.appendChild(b);
  }
}
function buildIndex() {
  const grid = $('#ixGrid'); grid.innerHTML = '';
  S.list.forEach((w, i) => {
    const b = document.createElement('button'); b.className = 'ix-card'; b.dataset.o = isPortrait(w) ? 'portrait' : 'landscape'; b.dataset.n = w._n; b.style.setProperty('--i', i);
    const bgUrl = w._img ? new URL(w._img, location.href).href : poster(w).toDataURL('image/jpeg', .8);
    b.innerHTML = `<div class="ix-thumb" style="--img:url('${bgUrl}')"><span class="ix-bg"></span><span class="ix-img"></span><span class="ix-n">${pad2(i + 1)}</span>${isPortrait(w) ? '<span class="ix-o">縦</span>' : ''}</div><div class="ix-t"></div><div class="ix-s"></div>`;
    $('.ix-t', b).textContent = w.title || ''; $('.ix-s', b).textContent = w.sub || '';
    b.addEventListener('click', () => { toggleIndex(false); goTo(i + 1); });
    grid.appendChild(b);
  });
}
function setMarquee(text) {
  const el = $('#marquee'); el.innerHTML = '';
  for (let i = 0; i < 12; i++) { const s = document.createElement('span'); s.textContent = text + '  ✦'; el.appendChild(s); }
}
function setTheme(a, b) { const st = document.documentElement.style; st.setProperty('--accent', a); st.setProperty('--accent2', b); S.colA.set(a); S.colB.set(b); }
function fireShock(p) {
  if (!shock || !S.ready) return;
  shock.position.copy(p.base); shock.quaternion.copy(p.baseQ); shock.material.uniforms.uA.value.set(accentOf(p.w)); shock.material.uniforms.uB.value.set(accent2Of(p.w)); shock.userData.t = 0;
}
function setFocus(fi) {
  if (S.ready) S.pulse = 1;
  S.focus = fi; S.focusSince = performance.now();
  const type = fi === 0 ? 'hero' : fi === N + 1 ? 'outro' : 'work';
  document.body.dataset.station = type;
  hero.classList.toggle('is-on', type === 'hero' && S.ready);
  outro.classList.toggle('is-on', type === 'outro' && S.ready);
  info.classList.toggle('is-on', type === 'work' && S.ready);
  $$('button', rail).forEach((b, k) => b.classList.toggle('is-on', k === fi));
  updateStepper(true);
  stepper.classList.remove('bump'); void stepper.offsetWidth; stepper.classList.add('bump');
  if (type !== 'work') { setMarquee(type === 'hero' ? 'MIRA MUSIC — MUSIC VIDEO / AI ANIME / SHORTS' : 'THANK YOU FOR WATCHING — MIRA MUSIC'); setMood(S.filterCat || 'mv'); setTheme(PALS[S.mood].a[0], PALS[S.mood].b[3]); return; }
  const w = S.list[fi - 1], p = panels[fi - 1];
  setMood(catOf(w)); setTheme(accentOf(w), accent2Of(w)); fireShock(p);
  info.classList.toggle('flip', p.side < 0);
  info.classList.remove('is-in'); void info.offsetWidth; info.classList.add('is-in');
  $('#iNum').textContent = pad2(fi); $('#iTotal').textContent = '/ ' + pad2(N);
  $('#iCat').textContent = CATS[catOf(w)];
  $('#iOri').textContent = isPortrait(w) ? '9:16 縦型' : '16:9 横型';
  scramble($('#iTitle'), w.title || ''); $('#iSub').textContent = w.sub || ''; $('#iDesc').textContent = w.desc || '';
  $('#iYear').textContent = w.year || 2026;
  $('#iStart').textContent = fmt(w.startAt || 0);
  const playable = !!w.source && !w.placeholder;
  $('#btnPlay').disabled = !playable; $('#btnFull').disabled = !playable;
  $('#btnPlay span').textContent = playable ? 'PLAY' : 'COMING SOON'; $('#iPlayAt').textContent = playable ? '最初から' : '';
  $('#btnFull').style.display = 'none';   // PLAY が最初からの再生になったので不要
  setMarquee(`${w.title}${w.sub ? ' — ' + w.sub : ''}`);
}
/* 進む・戻る・一覧のバー */
let spKey = '';
function updateStepper(force) {
  const peek = +(stepper?.dataset.peek || 0), f = S.focus, k = clamp(f + peek, 0, N + 1);
  const label = k === 0 ? 'MIRA MUSIC' : k === N + 1 ? 'ABOUT' : (S.list[k - 1]?.title || '');
  const num = k === 0 ? 'TOP' : k === N + 1 ? 'END' : pad2(k);
  const key = num + '|' + label + '|' + peek;
  if (key === spKey && !force) return; spKey = key;
  $('#spNum').textContent = num; $('#spTotal').textContent = pad2(N);
  const t = $('#spTitle'); t.textContent = (peek > 0 ? 'NEXT  ' : peek < 0 ? 'PREV  ' : '') + label;
  t.classList.remove('is-in'); void t.offsetWidth; t.classList.add('is-in');
  $('#spPrev').disabled = f <= 0; $('#spNext').disabled = f >= N + 1;
  stepper.classList.toggle('is-peek', !!peek);
}
function goTo(k) { if (k === 'end') k = N + 1; S.anchor = S.target = clamp(Math.round(+k), 0, N + 1); }
function toggleIndex(on) {
  S.index = on; $('#index').classList.toggle('is-open', on); $('#index').setAttribute('aria-hidden', String(!on));
  document.body.classList.toggle('index-open', on);
  if (on) {
    $$('.ix-card').forEach((c, i) => c.classList.toggle('is-current', i === S.focus - 1));
    const cur = $('.ix-card.is-current'); if (cur) setTimeout(() => cur.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
  }
}

/* ------------------------------------------------------------------ theater */
let autoVid = null;   // 自動再生では同じ video を使い回す（スマホは、新しい video だと音付きの自動再生が止められるため）
let ytAPI = null, ytPlayer = null, thVideo = null, thWork = null, thIdx = -1, thTimer = 0, coverT = 0;
function loadYT() {
  if (ytAPI) return ytAPI;
  ytAPI = new Promise(res => {
    if (window.YT?.Player) return res(window.YT);
    window.onYouTubeIframeAPIReady = () => res(window.YT);
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
  });
  return ytAPI;
}
function clearStage() {
  clearInterval(thTimer);
  try { ytPlayer?.destroy(); } catch (e) {}
  ytPlayer = null;
  if (thVideo && thVideo === autoVid && S.auto) { thVideo.pause(); thVideo = null; }
  else if (thVideo) { thVideo.pause(); thVideo.removeAttribute('src'); thVideo.load(); if (thVideo === autoVid) autoVid = null; thVideo = null; }
  $('#stage').innerHTML = '';
}
const thNow = () => ytPlayer?.getCurrentTime ? ytPlayer.getCurrentTime() : thVideo ? thVideo.currentTime : 0;
function thSeek(t) {
  if (ytPlayer?.seekTo) { ytPlayer.seekTo(t, true); ytPlayer.playVideo?.(); }
  else if (thVideo) { thVideo.currentTime = t; thVideo.play().catch(() => {}); }
}
function openTheater(i, fromStart = false) {
  const w = S.list[i]; if (!w) return;
  const pv = panels[i]?.video, cont = (!fromStart && pv && panels[i].isMain && (HV.i === i || TOUCH)) ? pv.currentTime : null;
  panels.forEach(stopPreview); stopHover();
  thWork = w; thIdx = i; S.theater = true; clearStage(); document.body.classList.add('theater-open');
  const th = $('#theater'), stage = $('#stage'), st = 0;   // 全画面は必ず最初から（見どころへは HIGHLIGHT ボタンで飛ぶ）
  document.documentElement.style.setProperty('--accent', accentOf(w));
  stage.dataset.o = isPortrait(w) ? 'portrait' : 'landscape';
  $('#thNum').textContent = `${pad2(i + 1)} / ${pad2(N)}`; $('#thTitle').textContent = `${w.title || ''}${w.sub ? ' — ' + w.sub : ''}`;
  $('#thHiAt').textContent = fmt(w.startAt || 0) + '〜'; $('#thHi').style.display = (w.startAt || 0) > 0 ? '' : 'none';
  const link = w.link || (w.source?.type === 'youtube' ? `https://www.youtube.com/watch?v=${w.source.id}` : '');
  $('#thLink').style.display = link ? '' : 'none'; if (link) $('#thLink').href = link;
  $('#thLink').textContent = w.source?.type === 'youtube' ? 'YOUTUBE ↗' : 'OPEN ↗';
  $('#thPrev').disabled = i <= 0; $('#thNext').disabled = i >= N - 1;
  const playable = !!w.source && !w.placeholder;
  ['#thHi', '#thFull'].forEach(q => $(q).disabled = !playable);
  $('#thAuto').hidden = !S.auto;
  if (!playable) {
    stage.innerHTML = '<div class="th-empty">COMING SOON</div>'; if (S.auto) setTimeout(() => { if (S.auto && thIdx === i) autoNext(); }, 1200);
  } else if (w.source.type === 'youtube') {
    const holder = document.createElement('div'); stage.appendChild(holder);
    const cover = document.createElement('button'); cover.className = 'th-cover'; cover.innerHTML = '<i class="tri"></i><span>PLAY</span>';
    cover.style.backgroundImage = `linear-gradient(rgba(4,6,15,.55),rgba(4,6,15,.8)),url("${w._img || poster(w).toDataURL('image/jpeg', .8)}")`;
    cover.addEventListener('click', () => { if (cover.dataset.ended) ytPlayer?.seekTo(w.startAt || 0, true); ytPlayer?.playVideo(); cover.classList.remove('is-on'); });
    stage.appendChild(cover);
    loadYT().then(YT => {
      if (thWork !== w || !S.theater) return;
      ytPlayer = new YT.Player(holder, {
        videoId: w.source.id, width: '100%', height: '100%',
        playerVars: { autoplay: 1, start: Math.floor(st), rel: 0, playsinline: 1, modestbranding: 1 },
        events: {
          onReady: e => { tamePlayer(e.target, volOf(w)); if (st % 1) e.target.seekTo(st, true); e.target.playVideo(); },
          onApiChange: e => tamePlayer(e.target, volOf(w)),
          onStateChange: e => {
            clearTimeout(coverT);
            if (e.data === 1) { tamePlayer(e.target, volOf(w)); cover.classList.remove('is-on'); }
            else if (e.data === 0) { if (S.auto) return autoNext(); cover.dataset.ended = '1'; cover.classList.add('is-on'); }           // 終了 → おすすめの上に自前のカバー
            else if (e.data === 2) coverT = setTimeout(() => { cover.dataset.ended = ''; cover.classList.add('is-on'); }, 300);   // 一時停止 → 同上
          },
        },
      });
    });
  } else {
    thVideo = (S.auto && autoVid) || document.createElement('video'); if (S.auto) autoVid = thVideo;
    thVideo.onended = () => { if (S.auto && thVideo) autoNext(); };
    thVideo.src = media(w.source.src); thVideo.controls = true; thVideo.playsInline = true; thVideo.autoplay = true; thVideo.volume = volOf(w) / 100;
    thVideo.addEventListener('loadedmetadata', () => { thVideo.currentTime = st; thVideo.play().catch(() => {}); }, { once: true });
    stage.appendChild(thVideo);
  }
  thTimer = setInterval(() => { $('#thTime').textContent = fmt(thNow()); }, 200);
  th.classList.add('is-open'); th.setAttribute('aria-hidden', 'false');
  goTo(i + 1);
}
function closeTheater() {
  if (!S.theater) return; S.theater = false; stopAuto(); document.body.classList.remove('theater-open');
  $('#theater').classList.remove('is-open'); $('#theater').setAttribute('aria-hidden', 'true');
  setTimeout(() => { if (!S.theater) clearStage(); }, 400);
  S.focusSince = performance.now();
  if (S.focus > 0 && S.focus <= N) document.documentElement.style.setProperty('--accent', accentOf(S.list[S.focus - 1]));
}

/* 自動再生: 今の作品（最初の画面なら1曲目）から、全曲を順に全画面で流す。閉じるか AUTO を押すと止まる */
function startAuto() { S.auto = true; document.body.classList.add('auto'); openTheater(clamp(S.focus - 1, 0, N - 1), true); }
function stopAuto() { if (!S.auto) return; S.auto = false; document.body.classList.remove('auto'); $('#thAuto').hidden = true; if (autoVid && autoVid !== thVideo) { autoVid.removeAttribute('src'); autoVid.load(); } autoVid = null; }
function autoNext() { if (thIdx < N - 1) openTheater(thIdx + 1, true); else stopAuto(); }
$('#btnAuto').addEventListener('click', startAuto);
$('#thAuto').addEventListener('click', stopAuto);

/* ------------------------------------------------------------------ hover play
   手前のパネルにカーソルを当てると、その場で startAt から再生する。
   YouTube はパネルの形に合わせて変形した iframe を重ねる。mp4 はパネルの動画の音を出す。 */
const HV = { i: -1, want: -1, since: 0, player: null, w: 640, h: 360 };
const hoverStage = $('#hoverStage'), _hv = new THREE.Vector3();
const activated = () => navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
function stopHover() {
  if (HV.i < 0) return;
  const p = panels[HV.i]; if (p?.video) { p.video.muted = true; if (p.isMain && p.w.preview) stopPreview(p); }
  try { HV.player?.destroy(); } catch (e) {}
  HV.player = null; HV.i = -1; hoverStage.classList.remove('is-on'); hoverStage.innerHTML = '';
}
function startHover(i) {
  stopHover(); const p = panels[i], w = p.w; HV.i = i;
  if (w.source?.type !== 'youtube') return;            // mp4 は updateHover で音を出す
  const port = isPortrait(w); HV.w = port ? 720 : 1280; HV.h = port ? 1280 : 720;
  hoverStage.style.width = HV.w + 'px'; hoverStage.style.height = HV.h + 'px';
  const holder = document.createElement('div'); hoverStage.appendChild(holder);
  loadYT().then(YT => {
    if (HV.i !== i || S.theater) return;
    HV.player = new YT.Player(holder, {
      videoId: w.source.id, width: HV.w, height: HV.h,
      playerVars: { autoplay: 1, start: Math.floor(w.startAt || 0), controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, mute: activated() ? 0 : 1 },
      events: {
        onReady: e => { if (!activated()) e.target.mute(); tamePlayer(e.target, volOf(w, true)); e.target.playVideo(); },
        onApiChange: e => tamePlayer(e.target, volOf(w, true)),
        onStateChange: e => {
          if (HV.i !== i) return;
          if (e.data === 1) { tamePlayer(e.target, volOf(w, true)); setTimeout(() => { if (HV.i === i) hoverStage.classList.add('is-on'); }, 450); }
          if (e.data === 0) { e.target.seekTo(w.startAt || 0, true); e.target.playVideo(); }   // 終わったら頭出しに戻す（おすすめを出さない）
        },
      },
    });
  });
}
const adj3 = m => [m[4]*m[8]-m[5]*m[7], m[2]*m[7]-m[1]*m[8], m[1]*m[5]-m[2]*m[4], m[5]*m[6]-m[3]*m[8], m[0]*m[8]-m[2]*m[6], m[2]*m[3]-m[0]*m[5], m[3]*m[7]-m[4]*m[6], m[1]*m[6]-m[0]*m[7], m[0]*m[4]-m[1]*m[3]];
const mul3 = (a, b) => { const c = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[3*i+j] = a[3*i]*b[j] + a[3*i+1]*b[3+j] + a[3*i+2]*b[6+j]; return c; };
function basis3(q) { const m = [q[0], q[2], q[4], q[1], q[3], q[5], 1, 1, 1], a = adj3(m), x = q[6], y = q[7];
  const v = [a[0]*x + a[1]*y + a[2], a[3]*x + a[4]*y + a[5], a[6]*x + a[7]*y + a[8]];
  return mul3(m, [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]]); }
function updateHover(now) {
  if (TOUCH) return;      // スマホは startPreview が本編を自動再生する
  const f = S.focus - 1, p = panels[f];
  // パネルにカーソルがあるとき、または進む・戻るのバーにカーソルがあるとき（今の作品を再生し続ける）
  const aimed = (S.hover >= 0 && S.hover === f) || S.overStepper;
  const ok = !S.theater && !S.index && aimed && Math.abs(S.s - S.focus) < 0.3 && p && p.w.source && !p.w.placeholder;
  const want = ok ? f : -1;
  if (want !== HV.want) { HV.want = want; HV.since = now; }
  if (want < 0 && HV.i >= 0 && now - HV.since > 260) stopHover();
  if (want >= 0 && HV.i !== want && now - HV.since > 200) startHover(want);
  if (HV.i < 0) return;
  const P = panels[HV.i]; if (!P) return stopHover();
  if (P.w.source?.type === 'file') {
    if (!P.isMain) { stopPreview(P); startPreview(P, true); }      // ループから本編へ切り替えて音を出す
    if (P.video) { P.video.muted = !activated(); P.video.volume = volOf(P.w, true) / 100; }
  }
  if (!HV.player) return;
  P.group.updateMatrixWorld(true); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const hw = P.pw / 2, hh = P.ph / 2, q = [];
  for (const [x, y] of [[-hw, hh], [hw, hh], [-hw, -hh], [hw, -hh]]) {
    _hv.set(x, y, 0.01).applyMatrix4(P.mesh.matrixWorld).project(camera);
    if (_hv.z > 1) return; q.push((_hv.x * .5 + .5) * innerWidth, (-_hv.y * .5 + .5) * innerHeight);
  }
  const t = mul3(basis3(q), adj3(basis3([0, 0, HV.w, 0, 0, HV.h, HV.w, HV.h]))); for (let i = 0; i < 9; i++) t[i] /= t[8];
  hoverStage.style.transform = `matrix3d(${t[0]},${t[3]},0,${t[6]},${t[1]},${t[4]},0,${t[7]},0,0,1,0,${t[2]},${t[5]},0,${t[8]})`;
}

/* ------------------------------------------------------------------ ambient（PCのみ）
   再生中の動画を、画面全体にうっすら流す。動画を 64x36 の小さなキャンバスへ写し、CSSで全画面に引き伸ばしてぼかす
   （動画をもう1本デコードしないので軽い）。カーソル再生中は空間全体に、全画面のシアターではプレーヤーの後ろに出る。 */
// 「動きを減らす」設定のPCでも出す（ゆっくりした光のにじみで、画面が動くわけではないため）
const AMB_OK = !TOUCH && !S.lite && innerWidth >= 900 && matchMedia('(hover:hover) and (pointer:fine)').matches;
const ambEl = $('#ambient'), thAmbEl = $('#thAmbient');
const ambCtx = AMB_OK && ambEl ? ambEl.getContext('2d') : null, thAmbCtx = AMB_OK && thAmbEl ? thAmbEl.getContext('2d') : null;
let ambT = 0;
function ambDraw(ctx, v, now) {
  const vw = v.videoWidth, vh = v.videoHeight; if (!vw || v.readyState < 2) return;
  // ゆっくり寄ったり流れたりさせる（切り取る範囲を少しずつ動かす）。前のコマを残して重ねるので、動きがなめらかに尾を引く
  const z = 1.1 + 0.08 * Math.sin(now * 0.00025), sw = vw / z, sh = vh / z;
  const sx = (vw - sw) * (0.5 + 0.5 * Math.sin(now * 0.00017)), sy = (vh - sh) * (0.5 + 0.5 * Math.cos(now * 0.00021));
  try {
    // 動画の色（色相と鮮やかさ）だけを写し、明るさは暗い一定値のままにする。
    // 以前は動画をそのまま明るさごと重ねていたので、白っぽい場面で画面全体が白くかすんでいた
    if (!ctx._base) { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#1d2238'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx._base = 1; }
    ctx.globalCompositeOperation = 'color'; ctx.globalAlpha = 0.3;
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, ctx.canvas.width, ctx.canvas.height);
  } catch (e) {}
}
function updateAmbient(now) {
  if (!ambCtx) return;
  const P = HV.i >= 0 ? panels[HV.i] : null;
  const hv = (!S.theater && !S.index && P && P.video && P.isMain && P.vtex && !P.video.paused) ? P.video : null;
  const tv = (S.theater && thVideo && thVideo.isConnected && thVideo.readyState >= 2 && !thVideo.paused) ? thVideo : null;
  ambEl.classList.toggle('is-on', !!hv); thAmbEl.classList.toggle('is-on', !!tv);
  if (hv) {
    // パネルの上には重ねない（絵を明るくしないため）。パネルの位置に合わせて、だ円形に抜く
    P.group.updateMatrixWorld(true); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const hw = P.pw / 2, hh = P.ph / 2;
    for (const [x, y] of [[-hw, hh], [hw, hh], [-hw, -hh], [hw, -hh]]) {
      _hv.set(x, y, 0).applyMatrix4(P.mesh.matrixWorld).project(camera);
      const px = (_hv.x * .5 + .5) * innerWidth, py = (-_hv.y * .5 + .5) * innerHeight;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    const st = ambEl.style;
    st.setProperty('--cx', ((x0 + x1) / 2).toFixed(0) + 'px'); st.setProperty('--cy', ((y0 + y1) / 2).toFixed(0) + 'px');
    st.setProperty('--rx', ((x1 - x0) / 2).toFixed(0) + 'px'); st.setProperty('--ry', ((y1 - y0) / 2).toFixed(0) + 'px');
  }
  if (now - ambT < 60) return; ambT = now;
  if (hv) ambDraw(ambCtx, hv, now);
  if (tv) ambDraw(thAmbCtx, tv, now);
}

/* ------------------------------------------------------------------ input */
let wheelTimer = 0;
function snap() {
  const d = S.target - S.anchor;
  if (Math.abs(d) > 0.14) S.anchor = clamp(S.anchor + Math.sign(d) * Math.max(1, Math.round(Math.abs(d))), 0, N + 1);
  S.target = S.anchor;
}
const blocked = () => S.theater || S.index || !S.ready;
addEventListener('wheel', e => {
  if (S.index) return; e.preventDefault(); if (blocked()) return;
  const dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
  S.target = clamp(S.target + clamp(dy, -160, 160) * 0.0042, -0.2, N + 1.2);
  clearTimeout(wheelTimer); wheelTimer = setTimeout(snap, 150);
}, { passive: false });

let tStart = null;
addEventListener('touchstart', e => { if (blocked() || e.target.closest('button,a,.filters')) { tStart = null; return; } tStart = { y: e.touches[0].clientY, x: e.touches[0].clientX, t: S.target, moved: false }; }, { passive: true });
addEventListener('touchmove', e => {
  // 指を上から下へ動かすと次の作品へ（横は、右から左へで次へ）
  if (!tStart) return; const dy = e.touches[0].clientY - tStart.y, dx = tStart.x - e.touches[0].clientX;
  const d = Math.abs(dy) > Math.abs(dx) ? dy : dx; if (Math.abs(d) > 8) tStart.moved = true;
  S.target = clamp(tStart.t + d / innerHeight * 2.2, -0.2, N + 1.2);
}, { passive: true });
addEventListener('touchend', () => { if (tStart) { snap(); } tStart = null; });

addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (S.theater) closeTheater(); else if (S.index) toggleIndex(false); return; }
  if (blocked()) return;
  if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); goTo(S.anchor + 1); }
  else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); goTo(S.anchor - 1); }
  else if (e.key === 'Home') goTo(0); else if (e.key === 'End') goTo(N + 1);
  else if (e.key === 'Enter' && S.focus > 0 && S.focus <= N && !e.target.closest('button,a')) openTheater(S.focus - 1);
});

const cursor = $('#cursor');
addEventListener('pointermove', e => {
  S.mx = e.clientX / innerWidth * 2 - 1; S.my = e.clientY / innerHeight * 2 - 1;
  pointer.set(S.mx, -S.my);
  cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
  cursor.classList.toggle('is-link', !!e.target.closest('button,a'));
});
function pickAt(x, y) {
  if (!camera) return -1;
  const v = new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight * 2 - 1));
  raycaster.setFromCamera(v, camera);
  const hits = raycaster.intersectObjects(panels.filter(p => p.group.visible && p.mesh.material.uniforms.uAlpha.value > 0.3).map(p => p.mesh), false);
  return hits.length ? hits[0].object.userData.i : -1;
}
canvas.addEventListener('click', e => {
  if (blocked() || (tStart && tStart.moved)) return;
  const hit = pickAt(e.clientX, e.clientY);
  if (hit >= 0) { if (hit === S.focus - 1 && Math.abs(S.s - S.focus) < 0.45) openTheater(hit); else goTo(hit + 1); }
  else if (S.focus === 0) goTo(1);
});

document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); toggleIndex(false); goTo(g.dataset.go); } });
$('#ldEnter').addEventListener('click', () => { if (!S.ready) enter(); });
$('#btnIndex').addEventListener('click', () => toggleIndex(!S.index));
$('#spPrev').addEventListener('click', () => { if (!blocked()) goTo(S.anchor - 1); });
$('#spNext').addEventListener('click', () => { if (!blocked()) goTo(S.anchor + 1); });
$('#spList').addEventListener('click', () => toggleIndex(true));
const stepper = $('#stepper');
stepper.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') S.overStepper = true; });
stepper.addEventListener('pointerleave', () => { S.overStepper = false; });
['spPrev', 'spNext'].forEach(id => {
  const b = $('#' + id), dir = id === 'spNext' ? 1 : -1;
  b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { stepper.dataset.peek = dir; updateStepper(true); } });
  b.addEventListener('pointerleave', () => { delete stepper.dataset.peek; updateStepper(true); });
});
$('#ixClose').addEventListener('click', () => toggleIndex(false));
$('#btnPlay').addEventListener('click', () => openTheater(S.focus - 1));
$('#btnFull').addEventListener('click', () => openTheater(S.focus - 1, true));
$('#thClose').addEventListener('click', closeTheater);
$('.th-bg').addEventListener('click', closeTheater);
$('#thHi').addEventListener('click', () => thSeek(thWork?.startAt || 0));
$('#thFull').addEventListener('click', () => thSeek(0));
$('#thPrev').addEventListener('click', () => openTheater(thIdx - 1));
$('#thNext').addEventListener('click', () => openTheater(thIdx + 1));
// 分類のボタンに本数を出す。0本の分類は薄く表示する
$$('#filters .chip').forEach(c => {
  const f = c.dataset.filter; if (!CATS[f] && f !== 'all') return;
  const n = f === 'all' ? ALL.length : ALL.filter(w => catOf(w) === f).length;
  c.insertAdjacentHTML('beforeend', `<i>${n}</i>`); c.classList.toggle('is-empty', !n);
});
$('#filters').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return; const f = b.dataset.filter;
  const list = ALL.filter(w => f === 'all' || catOf(w) === f || (w.orientation || 'landscape') === f);
  if (!list.length) { toast((CATS[f] || CARD[f] || '') + ' — COMING SOON'); return; }   // まだ作品が無い分類
  $$('.chip').forEach(c => c.classList.toggle('is-on', c === b));
  S.filterCat = CATS[f] ? f : '';
  S.list = list; S.anchor = S.target = 1; if (GL_OK) build(); else { N = list.length; buildIndex(); }
  catCard(f, list.length);
});

let rzT = 0;
function resize() {
  if (!GL_OK || !camera) return;
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, S.lite ? 1 : composer ? 1.75 : 2) * S.res); renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', () => { resize(); clearTimeout(rzT); rzT = setTimeout(() => { if (GL_OK) build(); }, 250); });

/* ------------------------------------------------------------------ frame */
const camP = new THREE.Vector3(), camT = new THREE.Vector3(), look = new THREE.Vector3(), tA = new THREE.Vector3(), tB = new THREE.Vector3();
const dummy = new THREE.Object3D(), qT = new THREE.Quaternion(), eT = new THREE.Euler();
let last = performance.now(), hudT = 0; const perf = { n: 0, t0: 0, last: 0, ok: 0, done: false };
function frame(now) {
  requestAnimationFrame(frame);
  if (!S.ready && document.body.classList.contains('intro')) { last = now; return; }   // オープニング中は3Dを描かない
  const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000; last = now;
  const prev = S.s; S.s = damp(S.s, S.target, 4.2, dt); S.vel = damp(S.vel, (S.s - prev) / Math.max(dt, 1e-4), 9, dt);
  S.pmx = damp(S.pmx, S.mx, 3, dt); S.pmy = damp(S.pmy, S.my, 3, dt);
  const av = Math.abs(S.vel);

  path(S.s, camP); tangent(S.s, camT);
  camera.position.copy(camP); camera.position.y += Math.sin(t * 0.6) * 0.07;
  look.copy(camera.position).add(camT); camera.up.copy(UP); camera.lookAt(look);
  const roll = (tangent(S.s + 0.25, tA).x - tangent(S.s - 0.25, tB).x) * -0.35;
  if (!REDUCED) { camera.rotateY(-S.pmx * 0.075); camera.rotateX(-S.pmy * 0.05); camera.rotateZ(roll + S.vel * 0.02); }
  const fov = FOV + Math.min(av * 7, 16); if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

  const fi = clamp(Math.round(S.s), 0, N + 1); if (fi !== S.focus) setFocus(fi);
  // （スマホの先読みはやめた: スワイプの瞬間に動画の読み込みが走り、動きが一瞬固まるため）

  // ホバー判定
  raycaster.setFromCamera(pointer, camera);
  const hits = (S.theater || S.index) ? [] : raycaster.intersectObjects(panels.filter(p => p.mesh.material.uniforms.uAlpha.value > 0.3).map(p => p.mesh), false);
  const hv = hits.length ? hits[0].object.userData.i : -1;
  if (hv !== S.hover) { S.hover = hv; canvas.style.cursor = hv >= 0 && document.body.classList.contains('native-cur') ? 'pointer' : ''; cursor.classList.toggle('is-play', hv >= 0); $('span', cursor).textContent = hv >= 0 ? (hv === S.focus - 1 ? 'OPEN' : 'GO') : ''; }

  for (const p of panels) {
    const d = S.s - p.k, ad = Math.abs(d), u = p.mesh.material.uniforms;
    const on = (fi === p.k && ad < 0.38) ? 1 : 0;
    p.focus = damp(p.focus, on, 5, dt); p.hover = damp(p.hover, S.hover === p.i ? 1 : 0, 8, dt);
    let alpha = clamp(1.75 - ad, 0, 1); alpha *= (1 - THREE.MathUtils.smoothstep(d, 0.12, 0.4)) * THREE.MathUtils.smoothstep(S.s, 0.2, 0.8);
    u.uAlpha.value = alpha; u.uFocus.value = Math.max(p.focus, p.hover * 0.6); u.uHover.value = p.hover; u.uTime.value = t; u.uVel.value = S.vel;
    if (!p.vtex) { u.uTex.value = p.w._tex; u.uTexAspect.value = p.w._texAspect; u.uTex2.value = p.w._tex; u.uTexAspect2.value = p.w._texAspect; u.uMix.value = 0; }
    else if (TOUCH) u.uMix.value = damp(u.uMix.value, on ? 1 : 0, 9, dt);
    u.uVid.value = u.uTex.value && u.uTex.value.isVideoTexture ? 1 : 0; u.uVid2.value = u.uTex2.value && u.uTex2.value.isVideoTexture ? 1 : 0;
    p.group.visible = alpha > 0.01;
    p.glow.material.opacity = alpha * (0.07 + 0.26 * p.focus);
    for (const gm of p.ghosts) { gm.material.uniforms.uAlpha.value = alpha * (0.3 + 0.7 * p.focus); gm.material.uniforms.uTime.value = t; gm.position.z = -0.7 * gm.userData.n * (1 + Math.min(av, 2) * 1.6); }
    p.group.position.copy(p.base); p.group.position.y += Math.sin(t * 0.8 + p.i * 1.7) * 0.09;
    const sc = 0.86 + 0.14 * p.focus + 0.03 * p.hover; p.group.scale.setScalar(sc);
    eT.set(S.pmy * 0.1 * p.focus, S.pmx * 0.16 * p.focus + (1 - p.focus) * p.side * 0.22, 0); qT.setFromEuler(eT);
    p.group.quaternion.copy(p.baseQ).multiply(qT);
    // スマホ: 作品の前に着いてから0.2秒後に本編を再生（その間はサムネが見える）。PC: 着いて0.7秒後に無音ループ
    p.onSince = on ? (p.onSince || now) : 0;
    if (TOUCH) {
      // スマホ: 指を離した瞬間は「止めるだけ」。次の作品へ完全に移り終わってから（動きが止まってから）すぐ再生する
      if (!tStart && p.video && p.k !== S.anchor) stopPreview(p);
      if (!tStart && !p.video && p.k === S.anchor && ad < 0.04 && p.focus > 0.85) startPreview(p, true);
    } else {
      if (on && !p.video && now - S.focusSince > 700) startPreview(p);
      if (!on && p.video) { stopPreview(p); }
    }
  }

  if (TOUCH && !tStart && (fi === 0 || fi === N + 1) && fi === S.anchor && Math.abs(S.s - fi) < 0.38) {
    if (now - S.focusSince > 200) for (const q of panels) if (q.video) stopPreview(q);
  }
  updateHover(now); updateAmbient(now);
  S.speedK = damp(S.speedK, PALS[S.mood].speed, 1.6, dt); S.flow += dt * S.speedK;

  // 遠い輪は描かない（作品が増えるほど輪も増えるため）
  const gNear = S.lite ? 4 : 14;
  for (let gi = 0; gi < gates.length; gi++) { const g = gates[gi]; g.visible = Math.abs(gi + 0.5 - S.s) < gNear; if (!g.visible) continue; for (const m of g.userData.mats) m.uniforms.uTime.value = t * g.userData.dir; g.userData.dash.rotation.z += dt * 0.25 * g.userData.dir; g.userData.arc.rotation.z -= dt * 0.6 * g.userData.dir; g.scale.setScalar(1 + Math.sin(t * 1.3 + g.position.z) * 0.02); }

  // 光の筋
  const adv = -camP.z;
  for (let i = 0; i < streakData.length; i++) {
    const sd = streakData[i], rel = ((adv - sd.z0 + S.flow * sd.sp) % 120 + 120) % 120 - 96, z = camP.z + rel, ps = -z / SP;
    path(ps, tA); dummy.position.set(tA.x + sd.x, tA.y + sd.y + 1.8, z); dummy.scale.set(sd.w, sd.w, sd.len * (1 + av * 3.2)); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); streaks.setMatrixAt(i, dummy.matrix);
  }
  streaks.instanceMatrix.needsUpdate = true;

  const L = stars[0].userData.L, base = Math.ceil(camP.z / L) * L; stars[0].position.z = base + 40; stars[1].position.z = base - L + 40;
  grid.position.set(Math.round(camP.x / 4) * 4, -8.5, Math.round(camP.z / 4) * 4); grid.material.uniforms.uCam.value.copy(camP); grid.material.uniforms.uTime.value = t;

  core.userData.ico.rotation.set(t * 0.15, t * 0.22, 0); core.userData.ico2.rotation.set(-t * 0.08, t * 0.1, t * 0.05);
  const BN = coreBars.count;
  for (let i = 0; i < BN; i++) {
    const a = i / BN * Math.PI * 2, h = 0.25 + Math.abs(Math.sin(a * 3 + t * 2.1) * Math.sin(a * 7 - t * 1.3)) * 1.7 + Math.max(0, Math.sin(a * 11 + t * 5)) * 0.35;
    dummy.position.set(Math.cos(a) * 4.3, Math.sin(a) * 4.3, 0); dummy.rotation.set(0, 0, a - Math.PI / 2); dummy.scale.set(1, h, 1); dummy.updateMatrix(); coreBars.setMatrixAt(i, dummy.matrix);
  }
  coreBars.instanceMatrix.needsUpdate = true; coreBars.rotation.z = t * 0.05; core.quaternion.copy(camera.quaternion);
  endRings.children.forEach(c => { if (c.userData.sp) { c.rotation.x = Math.sin(t * c.userData.sp) * 0.9; c.rotation.y = t * c.userData.sp; } });

  S.pulse = damp(S.pulse, 0, 3.2, dt);
  if (nebula) { const u = nebula.material.uniforms, k = 1 - Math.exp(-1.8 * dt); nebula.position.copy(camera.position); u.uTime.value = t; u.uA.value.lerp(S.colA, k); u.uB.value.lerp(S.colB, k); }
  if (shards) {
    for (let i = 0; i < shardData.length; i++) {
      const sd = shardData[i], rel = ((adv - sd.z0 + t * sd.sp) % 120 + 120) % 120 - 100, z = camP.z + rel; path(-z / SP, tA);
      dummy.position.set(tA.x + sd.x, tA.y + sd.y + 1.8, z); dummy.rotation.set(t * sd.rx + i, t * sd.ry + i * 2, t * sd.rz); dummy.scale.setScalar(sd.sc); dummy.updateMatrix(); shards.setMatrixAt(i, dummy.matrix);
    }
    shards.instanceMatrix.needsUpdate = true;
  }
  if (shock.userData.t < 1) {
    const st = shock.userData.t = Math.min(1, shock.userData.t + dt / 1.1), e = 1 - Math.pow(1 - st, 3);
    shock.visible = true; shock.scale.setScalar(2 + e * 13); shock.material.uniforms.uOp.value = (1 - st) * (1 - st) * 0.22; shock.material.uniforms.uTime.value = t * 4;
  } else shock.visible = false;

  // 重い端末では後処理を外す
  // コマ数を実時間で2.5秒ごとに測り、足りなければ ①後処理を外す ②描く解像度を段階的に下げる（下げるだけで、上げ直しはしない）
  if (S.ready && !FORCE_HQ && !perf.done) {
    if (document.hidden || now - perf.last > 1000) { perf.n = 0; perf.t0 = now; }   // 裏に回っていた間は数えない
    else if (++perf.n && now - perf.t0 > 2500) {
      const fps = perf.n / ((now - perf.t0) / 1000); perf.n = 0; perf.t0 = now;
      if (fps >= 28) { if (++perf.ok >= 3) perf.done = true; }
      else {
        perf.ok = 0;
        if (composer) composer = null;
        else if (S.res > 0.36) S.res = Math.max(0.35, S.res * (fps < 14 ? 0.7 : 0.85));
        else perf.done = true;
        if (fps < 20) document.body.classList.add('native-cur');   // 遅い端末では、動きが遅れないブラウザ標準のカーソルにする
        resize();
      }
    }
    perf.last = now;
  }
  if (composer) {
    fxPass.uniforms.uVel.value = Math.min(av, 2.2); fxPass.uniforms.uPulse.value = S.pulse; fxPass.uniforms.uTime.value = t;
    bloom.strength = 0.06 + Math.min(av, 2) * 0.03; composer.render();
  } else renderer.render(scene, camera);

  if (now - hudT > 80) {
    hudT = now;
    $('#spBar').style.transform = `scaleX(${clamp(S.s / (N + 1), 0, 1).toFixed(4)})`;
    $('#roZ').textContent = 'Z ' + (adv).toFixed(1).padStart(6, '0'); $('#roV').textContent = 'VEL ' + av.toFixed(2);
    $('#marquee').style.transform = ''; $('#marquee').parentElement.style.transform = `skewX(${clamp(-S.vel * 9, -24, 24)}deg)`;
  }
}

/* ------------------------------------------------------------------ intro（PCのみ）
   ENTER のあと、小さなサムネが斜めに傾いた面にびっしり並び、奥から立体的に起き上がって現れる。
   そのあと斜めの波で、粒になって透けながらゆっくり消えていく（消えた所から最初の画面が見えてくる）。
   専用の小さな WebGL を重ねて描く。クリック・スクロール・キーで飛ばせる。 */
const introOK = () => GL_OK && !REDUCED && innerWidth >= 900 && matchMedia('(hover:hover) and (pointer:fine)').matches;
// 動きの考え方（アニメーションの原則）:
//  ・現れるとき … 奥から弧を描いて起き上がり、少し行き過ぎてから戻る（オーバーシュート）。縦に伸びてから落ち着く（伸び縮み）
//  ・消える前 … いったん沈んで縮む（予備動作）→ ふわっと浮いて伸びながら粒になる
//  ・全体 … 波は端から順に（タイミングのずれ）、動き出しと止まり際はゆっくり（緩急）
const INTRO_TD = '(2.9 + aWave * 2.3 + aRnd * .4)';
const INTRO_VS = `
attribute vec2 aPos; attribute float aCell, aWave, aRnd;
uniform float uTime; varying vec2 vUv; varying float vCell, vP, vD, vRnd, vAn;
float backOut(float x){ float c1 = 2.2, c3 = c1 + 1.; float y = x - 1.; return 1. + c3 * y * y * y + c1 * y * y; }
void main(){
  float x = clamp((uTime - (aWave * 1.7 + aRnd * .4)) / 1.15, 0., 1.);
  float eb = backOut(x);                                        // 行き過ぎて戻る
  float td = ${INTRO_TD};
  float an = clamp((uTime - (td - .45)) / .45, 0., 1.);         // 予備動作
  float d = clamp((uTime - td) / 1.9, 0., 1.);
  float dip = sin(an * 3.14159) * (1. - step(1., an)) ;
  float pop = sin(min(d * 3.5, 1.) * 3.14159);
  vec3 q = position;
  float sc = (.55 + .45 * eb) * (1. - .12 * dip) * (1. + .1 * pop);
  q.x *= sc * (1. - .1 * sin(x * 3.14159) * (1. - x));          // 伸び縮み（縦に伸びるぶん横は細く）
  q.y *= sc * (1. + .3 * sin(x * 3.14159) * (1. - x));
  float a = (1. - eb) * 1.35;                                   // 奥から起き上がる（行き過ぎて戻る）
  q = vec3(q.x, q.y * cos(a), q.y * sin(a));
  float rise = 1. - x; 
  q.xy += aPos + vec2(-.5, -.35) * rise * rise;                 // 弧を描いて所定の位置へ
  float dOut = 1. - (1. - d) * (1. - d);
  q.z += -(rise * rise) * 3.4 - dip * .16 + dOut * 1.0 + sin(uTime * .8 + aRnd * 6.) * .03;
  vUv = uv; vCell = aCell; vP = smoothstep(0., .45, x); vD = d; vRnd = aRnd; vAn = dip;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.); }`;
const INTRO_FS = `
uniform sampler2D uAtlas; uniform vec3 uA, uB; varying vec2 vUv; varying float vCell, vP, vD, vRnd, vAn;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  if (vP < .002) discard;
  // vCell は頂点から補間されて届くので、8 や 16 のようなきりのいい番号がごくわずかに小さくなることがある（15.99999 など）。
  // そのまま割ると画素ごとに「前の行の右端」と「正しいマス」を行き来して、砂嵐のようなタイルになる。先に整数へ丸める
  float cid = floor(vCell + .5), col = mod(cid, 8.), row = floor(cid / 8.);
  vec2 auv = vec2((col + vUv.x) / 8., 1. - (row + 1. - vUv.y) / 14.);
  vec3 c = texture2D(uAtlas, auv).rgb;
  vec2 g = floor(vUv * vec2(34., 19.));                         // 粒の大きさ
  float n = h(g + vRnd * 17.) * .75 + h(floor(vUv * vec2(6., 3.)) + vRnd) * .25;
  float th = vD * 1.12 - .04;
  if (n < th) discard;
  float edge = 1. - smoothstep(0., .14, n - th);
  vec3 acc = mix(uA, uB, vUv.x);
  c = c * (.86 + .14 * vAn) + acc * edge * vD * .5 + acc * vAn * .05;   // 消える直前にふっと明るく（視線を波へ導く）
  float b = smoothstep(0., .06, min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y)));
  c = mix(acc * .8, c, .55 + .45 * b);
  gl_FragColor = vec4(c, vP * (.9 - vD * .45));
}`;
const IPTS_VS = `
attribute vec2 aPos, aUv; attribute float aCell, aWave, aRnd, aR2;
uniform float uTime, uPx; uniform sampler2D uAtlas; uniform vec3 uA, uB;
varying vec3 vC; varying float vA;
void main(){
  float td = ${INTRO_TD};
  float t0 = td + aR2 * 1.1, age = uTime - t0, life = 1.7 + aR2 * 1.4;
  float col = mod(aCell, 8.), row = floor(aCell / 8.);
  vec3 c = texture2D(uAtlas, vec2((col + aUv.x) / 8., 1. - (row + 1. - aUv.y) / 14.)).rgb;
  vC = mix(c * .95, mix(uA, uB, aR2), .35);
  float k = clamp(age / life, 0., 1.); vA = age < 0. ? 0. : pow(1. - k, 1.6) * .55;
  float d = clamp((uTime - td) / 1.9, 0., 1.);
  vec3 q = vec3(aPos + (aUv - .5) * vec2(1., .5625), 1.0 * (1. - (1. - d) * (1. - d)));
  float a = max(age, 0.), e = 1. - exp(-a * 1.9);               // 勢いよく飛び出して、ゆっくり漂う（緩急と余韻）
  float sw = aR2 * 6.2832;
  q += vec3((.5 + .5 * cos(sw)) * e * .9 + sin(a * 1.6 + sw) * .22 * e,
            (.7 + .4 * sin(sw)) * e + .1 * a,
            (1.5 + 1.5 * aR2) * e + .12 * a);
  vec4 mv = modelViewMatrix * vec4(q, 1.);
  gl_PointSize = (1.4 + aR2 * 2.4) * (1.25 - .55 * k) * uPx * (16. / -mv.z) * (age < 0. ? 0. : 1.);
  gl_Position = projectionMatrix * mv; }`;
const IPTS_FS = `varying vec3 vC; varying float vA;
void main(){ vec2 d = gl_PointCoord - .5; float r = dot(d, d); if (r > .25) discard; gl_FragColor = vec4(vC, vA * smoothstep(.25, .0, r)); }`;

async function runIntro() {
  const W = innerWidth, H = innerHeight;
  const wrap = document.createElement('div'); wrap.id = 'intro';
  const cv = document.createElement('canvas'); wrap.appendChild(cv); document.body.appendChild(wrap);
  let r2;
  try { r2 = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true }); } catch (e) { wrap.remove(); return; }
  r2.setPixelRatio(Math.min(devicePixelRatio, 1.75)); r2.setSize(W, H, false); r2.setClearColor(0x000000, 0);

  // サムネを1枚の画像（8×14マス）にまとめる。縦型は中央を16:9に切り抜く
  const CW = 256, CH = 144, atlas = document.createElement('canvas'); atlas.width = CW * 8; atlas.height = CH * 14;
  const ag = atlas.getContext('2d'); ag.fillStyle = '#0a1230'; ag.fillRect(0, 0, atlas.width, atlas.height);
  const srcs = ALL.filter(w => w.thumb).slice(0, 112), ok = [];
  await Promise.race([Promise.all(srcs.map((w, i) => new Promise(res => {
    const im = new Image(); im.onload = () => {
      const s = Math.max(CW / im.naturalWidth, CH / im.naturalHeight), dw = im.naturalWidth * s, dh = im.naturalHeight * s;
      ag.save(); ag.beginPath(); ag.rect((i % 8) * CW, Math.floor(i / 8) * CH, CW, CH); ag.clip();
      const bias = im.naturalHeight > im.naturalWidth ? 0.3 : 0.5;   /* 縦型は中央だと服や背景だけになるので、顔のあたりを切り抜く */
      ag.drawImage(im, (i % 8) * CW + (CW - dw) / 2, Math.floor(i / 8) * CH + (CH - dh) * bias, dw, dh); ag.restore(); ok[i] = 1; res();
    }; im.onerror = res; im.src = w.thumb;
  }))), new Promise(r => setTimeout(r, 1800))]);
  const atex = new THREE.CanvasTexture(atlas); atex.colorSpace = THREE.SRGBColorSpace; atex.anisotropy = 4;
  const NC = Math.max(1, srcs.length);
  const valid = srcs.map((_, i) => i).filter(i => ok[i]);   // 時間内に読み込めたものだけ（読み込めていないマスは暗い無地になる）

  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, W / H, .1, 200);
  const board = new THREE.Group(); sc.add(board);
  board.rotation.set(-.78, .18, .5);
  const COLS = 34, ROWS = 28, PX = 1.12, PY = .6825, n = COLS * ROWS;
  const pos = new Float32Array(n * 2), cell = new Float32Array(n), wave = new Float32Array(n), rnd = new Float32Array(n);
  for (let r = 0, i = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++, i++) {
    pos[i * 2] = (c - (COLS - 1) / 2) * PX + (r % 2) * PX * .5; pos[i * 2 + 1] = (r - (ROWS - 1) / 2) * PY;
    cell[i] = valid.length ? valid[Math.floor(Math.random() * valid.length)] : Math.floor(Math.random() * NC); wave[i] = (c / (COLS - 1)) * .55 + (1 - r / (ROWS - 1)) * .45; rnd[i] = Math.random();
  }
  const uni = { uTime: { value: 0 }, uAtlas: { value: atex }, uA: { value: new THREE.Color('#7fe7ff') }, uB: { value: new THREE.Color('#ff4fa3') }, uPx: { value: r2.getPixelRatio() * H / 900 } };
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, .5625)); geo.instanceCount = n;
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 2)); geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1));
  geo.setAttribute('aWave', new THREE.InstancedBufferAttribute(wave, 1)); geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 1));
  const tiles = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: uni, vertexShader: INTRO_VS, fragmentShader: INTRO_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  tiles.frustumCulled = false; board.add(tiles);
  // 粒（1枚あたり30粒）
  const K = 30, m = n * K, pp = new Float32Array(m * 2), pu = new Float32Array(m * 2), pc = new Float32Array(m), pw = new Float32Array(m), pr = new Float32Array(m), p2 = new Float32Array(m);
  for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) {
    const j = i * K + k; pp[j * 2] = pos[i * 2]; pp[j * 2 + 1] = pos[i * 2 + 1]; pu[j * 2] = Math.random(); pu[j * 2 + 1] = Math.random();
    pc[j] = cell[i]; pw[j] = wave[i]; pr[j] = rnd[i]; p2[j] = Math.random();
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m * 3), 3));
  pg.setAttribute('aPos', new THREE.BufferAttribute(pp, 2)); pg.setAttribute('aUv', new THREE.BufferAttribute(pu, 2)); pg.setAttribute('aCell', new THREE.BufferAttribute(pc, 1));
  pg.setAttribute('aWave', new THREE.BufferAttribute(pw, 1)); pg.setAttribute('aRnd', new THREE.BufferAttribute(pr, 1)); pg.setAttribute('aR2', new THREE.BufferAttribute(p2, 1));
  const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: uni, vertexShader: IPTS_VS, fragmentShader: IPTS_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false; board.add(pts);

  return new Promise(done => {
    const END = 8.8, REVEAL = 5.6;
    let t0 = performance.now(), raf = 0, finished = false, revealed = false;
    function finish() {
      if (finished) return; finished = true; cancelAnimationFrame(raf);
      removeEventListener('wheel', skip); removeEventListener('keydown', skip); wrap.removeEventListener('click', skip);
      wrap.classList.add('is-out');
      setTimeout(() => { wrap.remove(); geo.dispose(); pg.dispose(); atex.dispose(); tiles.material.dispose(); pts.material.dispose(); r2.dispose(); }, 900);
      done();
    }
    let skipped = false;
    function skip() { if (skipped) return; skipped = true; const t = (performance.now() - t0) / 1000; if (t < REVEAL) t0 = performance.now() - REVEAL * 1000; }
    addEventListener('wheel', skip, { passive: true }); addEventListener('keydown', skip); wrap.addEventListener('click', skip);
    function step(now) {
      raf = requestAnimationFrame(step);
      const t = (now - t0) / 1000; uni.uTime.value = t;
      // カメラはゆっくり寄りながら横へ流れる
      // カメラは、ゆっくり動き出して、ゆっくり止まる。最初だけ少し引いてから寄る（予備動作）
      const kl = Math.min(1, t / END), k = kl * kl * (3 - 2 * kl), back = Math.sin(Math.min(1, t / 1.4) * Math.PI) * .5;
      cam.position.set(-1.2 + k * 2.4, -.4 + k * .6, 15.5 + back - k * 3.4); cam.lookAt(k * .8, 0, 0);
      board.rotation.z = .5 + k * .1;
      r2.render(sc, cam);
      if (!revealed && t > REVEAL) { revealed = true; wrap.classList.add('is-reveal'); enterReady(); }
      if (t > END) finish();
    }
    raf = requestAnimationFrame(step);
  });
}

/* ------------------------------------------------------------------ boot */
let entered = false;
function enterReady() {
  if (entered) return; entered = true;
  S.ready = true; document.body.classList.add('ready'); S.focus = -1;
  if (!GL_OK) { setFocus(0); toggleIndex(true); }
}
function enter() {
  if (TOUCH && !mobVid) {
    mobVid = document.createElement('video'); mobVid.playsInline = true; mobVid.crossOrigin = 'anonymous'; mobVid.preload = 'auto';
    const f = ALL.find(w => w.preview); if (f) { mobVid.src = f.preview; mobVid.muted = false; mobVid.play().then(() => mobVid.pause()).catch(() => {}); }
  }
  if (introOK()) { document.body.classList.add('intro'); $('#loader').classList.add('is-gone'); runIntro().then(() => { enterReady(); document.body.classList.remove('intro'); }); }
  else enterReady();
}
async function boot() {
  $$('[data-split]').forEach(splitChars);
  $('#aboutText').textContent = PROFILE.about || '';
  const ul = $('#aboutLinks');
  (PROFILE.links || []).forEach(l => { const li = document.createElement('li'), a = document.createElement('a'); a.className = 'btn'; a.href = l.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = l.label + ' ↗'; li.appendChild(a); ul.appendChild(li); });
  requestAnimationFrame(tickLoader);
  await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]);
  ld.goal = 0.35;
  let done = 0; const ps = ALL.map(w => prepTexture(w).then(() => { done++; ld.goal = 0.35 + 0.55 * done / ALL.length; }));
  if (GL_OK) { initScene(); resize(); build(); requestAnimationFrame(frame); }
  else { N = S.list.length; buildRail(); buildIndex(); }
  await Promise.all(ps); ld.goal = 1;
}
boot();
window.__mira = { get yt() { return ytPlayer; }, get panels() { return panels; }, get thVideo() { return thVideo; }, S, HV, enter, goTo, openTheater, closeTheater, jump: k => { S.s = S.target = S.anchor = k; } };
