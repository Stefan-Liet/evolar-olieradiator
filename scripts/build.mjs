// Build: haalt Evolar-productdata + foto's op, rendert de scroll-frames en schrijft /dist.
// Gebruik: node scripts/build.mjs            (live, zoals op Vercel)
//          node scripts/build.mjs --mock     (lokaal testen zonder netwerk)
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { products, colors, animSources, spinSources } from './products.mjs';

const MOCK = process.argv.includes('--mock');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const CACHE = path.join(ROOT, '.cache');

// ---- Animatie-instellingen -------------------------------------------------
const FRAMES = 150;          // 5 sec @ 30 fps — binnen 90–150 uit de handleiding
const W = 1600, H = 1000;    // 1600 px breed, conform stap 3
const QUALITY = 78;

const UA = { 'user-agent': 'Mozilla/5.0 (EvolarLandingBuild; +https://vercel.com)' };

async function get(url, as = 'buffer') {
  const cacheFile = path.join(CACHE, encodeURIComponent(url));
  try { const b = await fs.readFile(cacheFile); return as === 'text' ? b.toString() : b; } catch {}
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const b = Buffer.from(await r.arrayBuffer());
      await fs.mkdir(CACHE, { recursive: true });
      await fs.writeFile(cacheFile, b);
      return as === 'text' ? b.toString() : b;
    } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 800 * (i + 1))); }
  }
}

// ---- Mock-beelden (alleen lokaal) -----------------------------------------
function mockRadiator(kind, tint = '#b9a48f') {
  const c = createCanvas(819, 819), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 819, 819);
  if (kind === 'room') { x.fillStyle = '#d9cbb8'; x.fillRect(0, 0, 819, 819); }
  const ribs = 11, rw = 34, gap = 8, w = ribs * (rw + gap), x0 = (819 - w) / 2;
  if (kind === 'knob') {
    x.fillStyle = tint; x.fillRect(150, 0, 600, 819);
    x.fillStyle = '#ddd'; x.beginPath(); x.arc(420, 420, 120, 0, 7); x.fill();
    x.fillStyle = '#c33'; x.beginPath(); x.arc(420, 230, 16, 0, 7); x.fill();
  } else {
    for (let i = 0; i < ribs; i++) { x.fillStyle = tint; x.beginPath(); x.roundRect(x0 + i * (rw + gap), 180, rw, 500, 16); x.fill(); }
    x.fillStyle = '#222'; for (const px of [x0 + 20, x0 + w - 40]) { x.beginPath(); x.arc(px, 715, 22, 0, 7); x.fill(); }
  }
  return c.encode('png');
}

// ---- Uitknippen: witte achtergrond -> transparant (flood fill vanaf de rand) ---
async function cutout(buf) {
  const img = await loadImage(buf);
  const c = createCanvas(img.width, img.height), x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, w = c.width, h = c.height;
  const bg = new Uint8Array(w * h), stack = [];
  const isBg = i => p[i * 4] > 236 && p[i * 4 + 1] > 236 && p[i * 4 + 2] > 236;
  for (let i = 0; i < w; i++) stack.push(i, (h - 1) * w + i);
  for (let j = 0; j < h; j++) stack.push(j * w, j * w + w - 1);
  while (stack.length) {
    const i = stack.pop();
    if (bg[i] || !isBg(i)) continue;
    bg[i] = 1; const xx = i % w, yy = (i / w) | 0;
    if (xx > 0) stack.push(i - 1); if (xx < w - 1) stack.push(i + 1);
    if (yy > 0) stack.push(i - w); if (yy < h - 1) stack.push(i + w);
  }
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let i = 0; i < w * h; i++) {
    if (bg[i]) { p[i * 4 + 3] = 0; continue; }
    // zachte rand: pixels die aan achtergrond grenzen half transparant
    const xx = i % w, yy = (i / w) | 0;
    if ((xx > 0 && bg[i - 1]) || (xx < w - 1 && bg[i + 1]) || (yy > 0 && bg[i - w]) || (yy < h - 1 && bg[i + w])) p[i * 4 + 3] = 140;
    if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; if (yy < minY) minY = yy; if (yy > maxY) maxY = yy;
  }
  x.putImageData(d, 0, 0);
  return { canvas: c, box: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } };
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const mix = (c1, c2, t) => `rgb(${c1.map((v, i) => Math.round(lerp(v, c2[i], t))).join(',')})`;

// ---- Hulp: seeded random (zelfde sneeuw bij elke build) --------------------
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// ---- Interieur: warme ruimte met de olieradiator ---------------------------
// p = voortgang binnen (0..1), heat = hoeveel de ribben gloeien (0..1), f = framenummer
function makeInterior(hero) {
  const c = createCanvas(W, H), x = c.getContext('2d');
  const glowLayer = createCanvas(W, H), g = glowLayer.getContext('2d');
  const B = hero.box, ph = H * 0.56, pw = B.w * ph / B.h;
  const WARM = [247, 232, 214], DEEP = [120, 78, 48];
  return (p, heat, f) => {
    const cx = W * 0.66;
    const zoom = lerp(1, 1.05, p);
    const dw = pw * zoom, dh = ph * zoom, dx = cx - dw / 2, dy = H * 0.80 - dh; // onderkant op 80%: wielen ook bij brede schermen in beeld
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    const rg = x.createRadialGradient(cx, H * .55, 60, cx, H * .55, W * .85);
    rg.addColorStop(0, mix(WARM, [255, 240, 222], .4)); rg.addColorStop(1, mix(WARM, DEEP, .38));
    x.fillStyle = rg; x.fillRect(0, 0, W, H);
    // vloer
    const fl = x.createLinearGradient(0, H * .80, 0, H);
    fl.addColorStop(0, 'rgba(150,100,62,0)'); fl.addColorStop(1, 'rgba(150,100,62,.28)');
    x.fillStyle = fl; x.fillRect(0, H * .78, W, H * .22);
    // gloed
    const gr = x.createRadialGradient(cx, dy + dh * .5, 20, cx, dy + dh * .5, lerp(380, 700, heat));
    gr.addColorStop(0, `rgba(232,135,30,${.30 + .35 * heat})`);
    gr.addColorStop(.5, `rgba(240,160,80,${.12 + .14 * heat})`);
    gr.addColorStop(1, 'rgba(240,160,80,0)');
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    // schaduw
    x.globalAlpha = .5;
    const sh = x.createRadialGradient(cx, dy + dh, 10, cx, dy + dh, dw * .62);
    sh.addColorStop(0, 'rgba(60,35,20,.6)'); sh.addColorStop(1, 'rgba(60,35,20,0)');
    x.save(); x.translate(0, dy + dh); x.scale(1, .12); x.translate(0, -(dy + dh));
    x.fillStyle = sh; x.fillRect(dx - 200, dy + dh - dw, dw + 400, dw * 2); x.restore();
    x.globalAlpha = 1;
    // product + oplichtende ribben (alleen op het toestel)
    g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
    g.drawImage(hero.canvas, B.x, B.y, B.w, B.h, dx, dy, dw, dh);
    g.globalCompositeOperation = 'source-atop';
    const sweep = lerp(dx - dw * .4, dx + dw * 1.4, p);
    const lg = g.createLinearGradient(sweep - dw * .45, 0, sweep + dw * .45, 0);
    lg.addColorStop(0, 'rgba(255,140,40,0)'); lg.addColorStop(.5, `rgba(255,140,40,${.38 * heat})`); lg.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    g.fillStyle = `rgba(255,150,60,${.06 + .12 * heat})`; g.fillRect(0, 0, W, H);
    x.drawImage(glowLayer, 0, 0);
    // warmtetrilling
    if (heat > .05) {
      x.globalCompositeOperation = 'screen';
      for (let k = 0; k < 9; k++) {
        const bx = dx + dw * (.15 + .7 * k / 8), amp = 10 + 6 * Math.sin(k);
        const lgH = x.createLinearGradient(0, dy + dh * .05, 0, dy - dh * .3);
        lgH.addColorStop(0, `rgba(255,190,120,${.32 * heat})`); lgH.addColorStop(1, 'rgba(255,190,120,0)');
        x.strokeStyle = lgH; x.lineWidth = 7; x.lineCap = 'round';
        x.beginPath();
        for (let yy = 0; yy <= 1; yy += .04) {
          const py = lerp(dy + dh * .03, dy - dh * .26 * heat, yy);
          const px = bx + Math.sin(yy * 9 + f * .22 + k) * amp * yy;
          yy === 0 ? x.moveTo(px, py) : x.lineTo(px, py);
        }
        x.stroke();
      }
      x.globalCompositeOperation = 'source-over';
    }
    return c;
  };
}

// ---- Exterieur: besneeuwde gevel met verlicht raam (in code getekend) -------
const WIN = { cx: W * 0.5, cy: H * 0.47, k: 3.3 };          // raam = frame / k  -> bij zoom k vult het raam het beeld
WIN.w = W / WIN.k; WIN.h = H / WIN.k; WIN.x = WIN.cx - WIN.w / 2; WIN.y = WIN.cy - WIN.h / 2;

function makeFacade() {
  // statische gevel (zonder raaminhoud) één keer tekenen, op 2x resolutie voor scherpte bij inzoomen
  const S = 2, c = createCanvas(W * S, H * S), x = c.getContext('2d');
  x.scale(S, S);
  const r = rng(7);
  // lucht
  const sky = x.createLinearGradient(0, 0, 0, H * .3);
  sky.addColorStop(0, '#0a1424'); sky.addColorStop(1, '#1a2f47');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  // gevel: donkere houten delen
  const fy = H * .10, gy = H * .80;
  x.fillStyle = '#151d24'; x.fillRect(0, fy, W, gy - fy);
  for (let px = 0; px < W; px += 24) {
    const v = 20 + Math.floor(r() * 14);
    x.fillStyle = `rgb(${v},${v + 8},${v + 15})`; x.fillRect(px, fy, 22, gy - fy);
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(px + 22, fy, 2, gy - fy);
  }
  // koel maanlicht van boven
  const amb = x.createLinearGradient(0, fy, 0, gy);
  amb.addColorStop(0, 'rgba(120,160,210,.18)'); amb.addColorStop(1, 'rgba(10,20,35,.35)');
  x.fillStyle = amb; x.fillRect(0, fy, W, gy - fy);
  // dakrand met sneeuw
  x.fillStyle = '#0b1118'; x.fillRect(0, fy - 18, W, 26);
  x.fillStyle = '#e8f0f8';
  x.beginPath(); x.moveTo(0, fy - 18);
  for (let px = 0; px <= W; px += 40) x.quadraticCurveTo(px + 20, fy - 34 - r() * 10, px + 40, fy - 20 - r() * 6);
  x.lineTo(W, fy - 10); x.lineTo(0, fy - 10); x.fill();
  // warme lichtval van het raam op de gevel
  const spill = x.createRadialGradient(WIN.cx, WIN.cy, WIN.w * .3, WIN.cx, WIN.cy, WIN.w * 1.4);
  spill.addColorStop(0, 'rgba(255,160,70,.32)'); spill.addColorStop(1, 'rgba(255,160,70,0)');
  x.fillStyle = spill; x.fillRect(0, fy, W, gy - fy);
  // raamkozijn
  const fw = 14;
  x.fillStyle = '#0a0f14'; x.fillRect(WIN.x - fw, WIN.y - fw, WIN.w + fw * 2, WIN.h + fw * 2);
  x.clearRect(WIN.x, WIN.y, WIN.w, WIN.h);                    // gat voor het interieur
  // sneeuw op de vensterbank
  x.fillStyle = '#dfe9f3';
  x.beginPath(); x.moveTo(WIN.x - fw - 18, WIN.y + WIN.h + fw + 2);
  x.quadraticCurveTo(WIN.cx, WIN.y + WIN.h + fw - 26, WIN.x + WIN.w + fw + 18, WIN.y + WIN.h + fw + 2);
  x.lineTo(WIN.x + WIN.w + fw + 18, WIN.y + WIN.h + fw + 12); x.lineTo(WIN.x - fw - 18, WIN.y + WIN.h + fw + 12); x.fill();
  // sneeuwgrond met golving
  const snow = x.createLinearGradient(0, gy, 0, H);
  snow.addColorStop(0, '#c9d8e8'); snow.addColorStop(1, '#8fa6bf');
  x.fillStyle = snow;
  x.beginPath(); x.moveTo(0, gy + 10);
  for (let px = 0; px <= W; px += 80) x.quadraticCurveTo(px + 40, gy - 14 - r() * 18, px + 80, gy + r() * 8);
  x.lineTo(W, H); x.lineTo(0, H); x.fill();
  // warm lichtvlak op de sneeuw
  x.save(); x.translate(WIN.cx, gy + 60); x.scale(1, .22);
  const pool = x.createRadialGradient(0, 0, 10, 0, 0, WIN.w * 1.1);
  pool.addColorStop(0, 'rgba(255,175,95,.55)'); pool.addColorStop(1, 'rgba(255,175,95,0)');
  x.fillStyle = pool; x.fillRect(-W, -H, W * 2, H * 2); x.restore();
  // dennen links en rechts
  const tree = (tx, base, hgt) => {
    for (let i = 0; i < 6; i++) {
      const y0 = base - hgt * (i / 6), wdt = hgt * .42 * (1 - i / 7);
      x.fillStyle = '#0c1a1c';
      x.beginPath(); x.moveTo(tx, y0 - hgt * .26); x.lineTo(tx - wdt, y0); x.lineTo(tx + wdt, y0); x.fill();
      x.fillStyle = 'rgba(225,236,247,.85)';
      x.beginPath(); x.moveTo(tx, y0 - hgt * .26); x.lineTo(tx - wdt * .55, y0 - hgt * .1); x.lineTo(tx + wdt * .35, y0 - hgt * .12); x.fill();
    }
  };
  tree(W * .07, gy + 30, H * .62); tree(W * .17, gy + 40, H * .44); tree(W * .93, gy + 34, H * .58); tree(W * .84, gy + 44, H * .40);
  return c;
}

function makeSnow(n = 520) {
  const r = rng(42);
  return Array.from({ length: n }, () => ({ x: r(), y: r(), z: .25 + r() * .75, ph: r() * 6.28, sp: .4 + r() * .6 }));
}

async function writeFrame(dir, i, canvas, q = QUALITY) {
  const webp = await sharp(await canvas.encode('png')).webp({ quality: q }).toBuffer();
  await fs.writeFile(path.join(dir, `${String(i).padStart(3, '0')}.webp`), webp);
  return webp.length;
}

// ---- HERO: buiten (sneeuw) -> door het raam -> binnen (warm) ----------------
async function renderFrames(src) {
  const hero = await cutout(src.hero);
  const interior = makeInterior(hero);
  const facade = makeFacade();
  const flakes = makeSnow();
  const outDir = path.join(DIST, 'frames');
  await fs.mkdir(outDir, { recursive: true });
  const c = createCanvas(W, H), x = c.getContext('2d');
  let bytes = 0;

  for (let f = 0; f < FRAMES; f++) {
    const t = f / (FRAMES - 1);
    const fly = ease(seg(t, 0.10, 0.46));                  // dolly door het raam
    const Z = Math.pow(WIN.k, fly) * lerp(1, 1.04, seg(t, 0, .1));
    const inside = seg(t, 0.46, 1);                        // voortgang binnen
    const heat = lerp(.35, 1, ease(seg(t, 0.40, 0.9)));
    const room = interior(inside, heat, f);

    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    if (fly < 1) {
      // camera: zoom rond het raammidden
      x.fillStyle = '#0a1424'; x.fillRect(0, 0, W, H);
      x.save();
      x.translate(W / 2, H / 2); x.scale(Z, Z); x.translate(-WIN.cx, -WIN.cy);
      // interieur zoals je het door het raam ziet
      x.drawImage(room, WIN.x, WIN.y, WIN.w, WIN.h);
      // glas: koude rijp in de hoeken + reflectie
      const frost = x.createRadialGradient(WIN.cx, WIN.cy, WIN.w * .35, WIN.cx, WIN.cy, WIN.w * .75);
      frost.addColorStop(0, 'rgba(220,235,250,0)'); frost.addColorStop(1, `rgba(220,235,250,${.55 * (1 - fly)})`);
      x.fillStyle = frost; x.fillRect(WIN.x, WIN.y, WIN.w, WIN.h);
      x.fillStyle = `rgba(255,255,255,${.05 * (1 - fly)})`;
      x.beginPath(); x.moveTo(WIN.x + WIN.w * .1, WIN.y); x.lineTo(WIN.x + WIN.w * .3, WIN.y); x.lineTo(WIN.x + WIN.w * .05, WIN.y + WIN.h); x.lineTo(WIN.x - WIN.w * .15, WIN.y + WIN.h); x.fill();
      x.drawImage(facade, 0, 0, W, H);
      x.restore();
      // vallende sneeuw (schermruimte), vliegt uiteen bij het inzoomen
      x.fillStyle = '#fff';
      for (const s of flakes) {
        let sy = (s.y + f * .004 * s.sp * (0.6 + s.z)) % 1.05;
        let sx = s.x + Math.sin(f * .05 + s.ph) * .006 * s.z;
        const spread = 1 + (Z - 1) * .55 * s.z;
        const px = W / 2 + (sx - .5) * W * spread, py = H / 2 + (sy - .5) * H * spread;
        const rr = (1.2 + s.z * 3.2) * (1 + (Z - 1) * .35 * s.z);
        x.globalAlpha = (.35 + .55 * s.z) * (1 - seg(fly, .75, 1));
        x.beginPath(); x.arc(px, py, rr, 0, 6.283); x.fill();
      }
      x.globalAlpha = 1;
      // koele waas links voor de kop
      const fog = x.createLinearGradient(0, 0, W * .5, 0);
      fog.addColorStop(0, `rgba(6,14,26,${.55 * (1 - fly)})`); fog.addColorStop(1, 'rgba(6,14,26,0)');
      x.fillStyle = fog; x.fillRect(0, 0, W, H);
    } else {
      x.drawImage(room, 0, 0);
    }
    bytes += await writeFrame(outDir, f + 1, c);
  }
  return { frames: FRAMES, bytes };
}

// ---- SPIN: radiator draait en wisselt van kleur -----------------------------
const SPIN_FRAMES = 96, SW = 1100, SH = 1100;
async function renderSpin(spinSrc) {
  const cuts = [];
  for (const s of spinSrc) cuts.push({ ...s, cut: await cutout(s.buf) });
  const outDir = path.join(DIST, 'spin');
  await fs.mkdir(outDir, { recursive: true });
  const c = createCanvas(SW, SH), x = c.getContext('2d');
  const layer = createCanvas(SW, SH), lx = layer.getContext('2d');
  const n = cuts.length, HOLD = 12, TURN = Math.floor((SPIN_FRAMES - n * HOLD) / (n - 1));
  // tijdlijn opbouwen: hold, turn, hold, turn, ...
  const timeline = [];
  for (let i = 0; i < n; i++) {
    for (let h = 0; h < HOLD; h++) timeline.push({ a: i, b: i, u: 0, h: h / HOLD });
    if (i < n - 1) for (let k = 0; k < TURN; k++) timeline.push({ a: i, b: i + 1, u: (k + 1) / (TURN + 1) });
  }
  while (timeline.length < SPIN_FRAMES) timeline.push({ a: n - 1, b: n - 1, u: 0 });
  const PAPER = [251, 248, 244];
  const draw = (item, sx, alpha, tilt) => {
    const B = item.cut.box, ph = SH * .74, pw = B.w * ph / B.h;
    const w = pw * sx, cx = SW / 2, base = SH * .88;
    // product op een eigen laag, zodat de schaduw tijdens het draaien alleen op het toestel valt
    lx.clearRect(0, 0, SW, SH); lx.globalCompositeOperation = 'source-over';
    lx.drawImage(item.cut.canvas, B.x, B.y, B.w, B.h, cx - w / 2, base - ph, w, ph);
    if (tilt > 0) { lx.globalCompositeOperation = 'source-atop'; lx.fillStyle = `rgba(0,0,0,${tilt})`; lx.fillRect(0, 0, SW, SH); }
    x.globalAlpha = alpha; x.drawImage(layer, 0, 0); x.globalAlpha = 1;
  };
  let bytes = 0;
  for (let f = 0; f < SPIN_FRAMES; f++) {
    const { a, b, u } = timeline[f];
    const A = cuts[a], Bc = cuts[b];
    const ce = ease(u);
    // achtergrond: papier met een vleug van de huidige kleur
    x.globalAlpha = 1; x.fillStyle = `rgb(${PAPER.join(',')})`; x.fillRect(0, 0, SW, SH);
    const tint = A.rgb.map((v, i) => Math.round(lerp(v, Bc.rgb[i], ce)));
    const rg = x.createRadialGradient(SW / 2, SH * .55, 40, SW / 2, SH * .55, SW * .55);
    rg.addColorStop(0, `rgba(${tint.join(',')},.30)`); rg.addColorStop(1, `rgba(${tint.join(',')},0)`);
    x.fillStyle = rg; x.fillRect(0, 0, SW, SH);
    // vloerschaduw
    x.save(); x.translate(SW / 2, SH * .88); x.scale(1, .1);
    const sh = x.createRadialGradient(0, 0, 10, 0, 0, SW * .36);
    sh.addColorStop(0, 'rgba(30,30,40,.45)'); sh.addColorStop(1, 'rgba(30,30,40,0)');
    x.fillStyle = sh; x.fillRect(-SW, -SH, SW * 2, SH * 2); x.restore();
    if (a === b) draw(A, 1, 1, 0);
    else if (ce < .5) { const s = 1 - ce * 2; draw(A, lerp(.12, 1, s), 1, (1 - s) * .25); }
    else { const s = (ce - .5) * 2; draw(Bc, lerp(.12, 1, s), 1, (1 - s) * .25); }
    bytes += await writeFrame(outDir, f + 1, c, 80);
  }
  return { frames: SPIN_FRAMES, bytes, order: cuts.map(c => c.color) };
}

// gemiddelde kleur van de niet-witte pixels in het midden van de productfoto
async function swatchFrom(buf) {
  const { data, info } = await sharp(buf).resize(200, 200, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 50; y < 150; y++) for (let x = 50; x < 150; x++) {
    const i = (y * info.width + x) * 3, R = data[i], G = data[i + 1], B = data[i + 2];
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    if (mn > 225 || mx < 40) continue;            // achtergrond en schaduw overslaan
    r += R; g += G; b += B; n++;
  }
  return n ? `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})` : null;
}

// ---- Hoofdflow --------------------------------------------------------------
await fs.rm(DIST, { recursive: true, force: true });
await fs.mkdir(path.join(DIST, 'img/p'), { recursive: true });
await fs.cp(path.join(ROOT, 'src'), DIST, { recursive: true });
await fs.mkdir(path.join(DIST, 'vendor'), { recursive: true });
for (const f of ['gsap.min.js', 'ScrollTrigger.min.js'])
  await fs.copyFile(path.join(ROOT, 'node_modules/gsap/dist', f), path.join(DIST, 'vendor', f));

const src = {};
for (const [k, url] of Object.entries(animSources)) {
  src[k] = MOCK ? await mockRadiator(k) : await get(url);
}
for (const k of ['room', 'wheel', 'knob', 'side']) {
  await sharp(src[k]).resize(1200).webp({ quality: 80 }).toFile(path.join(DIST, `img/${k}.webp`));
}

const swatches = {};
const out = [];
await Promise.all(products.map(async p => {
  let imgBuf;
  if (MOCK) {
    imgBuf = await mockRadiator('hero', colors.find(c => c.key === p.color).hex);
  } else {
    try {
      const html = await get(p.url, 'text');
      const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map(m => { try { return JSON.parse(m[1]); } catch { return null; } })
        .find(j => j && j['@type'] === 'Product');
      if (ld) {
        const offer = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers;
        const live = Number(offer?.price);
        if (live > 0) p.price = live;
        p.inStock = !/OutOfStock/i.test(offer?.availability || '');
        p.sku = (html.match(/EVO-OR[0-9A-Z-]+/) || [])[0];
        if (ld.image) imgBuf = await get(String(ld.image).replace(/cache\/[0-9a-f]+\//, ''));
      }
    } catch (e) { console.warn('! productdata', p.slug, e.message); }
  }
  if (!(p.was > p.price)) p.was = null;
  if (imgBuf) {
    await sharp(imgBuf).resize(820).webp({ quality: 82 }).toFile(path.join(DIST, `img/p/${p.id}.webp`));
    p.image = `img/p/${p.id}.webp`;
    if (p.mode === 'manual' && p.ribs === 11) swatches[p.color] = (await swatchFrom(imgBuf)) || undefined;
  }
  out.push(p);
}));

out.sort((a, b) => products.indexOf(products.find(p => p.id === a.id)) - products.indexOf(products.find(p => p.id === b.id)));
const missing = out.filter(p => !p.image).length;
if (missing > 6) throw new Error(`Te veel productfoto's ontbreken (${missing}) — build afgebroken`);

const anim = await renderFrames(src);
const spinIn = [];
for (const s of spinSources) {
  const p = out.find(q => q.color === s.color && q.ribs === 11 && q.mode === 'manual');
  const buf = MOCK ? await mockRadiator('hero', colors.find(c => c.key === s.color).hex) : await get(s.url);
  const hex = colors.find(c => c.key === s.color).hex;
  const rgb = swatches[s.color] ? swatches[s.color].match(/\d+/g).map(Number) : [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  spinIn.push({ color: s.color, buf, rgb });
}
const spin = await renderSpin(spinIn);
const data = {
  builtAt: new Date().toISOString(),
  frames: anim.frames,
  spin: { frames: spin.frames, order: spin.order },
  colors: colors.map(c => ({ ...c, hex: swatches[c.key] || c.hex })),
  products: out,
};
await fs.writeFile(path.join(DIST, 'data.js'), `window.EVOLAR=${JSON.stringify(data)};`);
console.log(`✓ ${out.length} producten, ${anim.frames} hero-frames (${(anim.bytes / 1e6).toFixed(1)} MB), ${spin.frames} draai-frames (${(spin.bytes / 1e6).toFixed(1)} MB)`);
