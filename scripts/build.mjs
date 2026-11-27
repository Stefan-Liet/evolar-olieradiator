// Build: haalt Evolar-productdata + foto's op, rendert de scroll-frames en schrijft /dist.
// Gebruik: node scripts/build.mjs            (live, zoals op Vercel)
//          node scripts/build.mjs --mock     (lokaal testen zonder netwerk)
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { products, colors, animSources } from './products.mjs';

const MOCK = process.argv.includes('--mock');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const CACHE = path.join(ROOT, '.cache');

// ---- Animatie-instellingen -------------------------------------------------
const FRAMES = 120;          // 4 sec @ 30 fps — ruim binnen 90–150 uit de handleiding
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

// ---- Frames renderen ------------------------------------------------------
async function renderFrames(src) {
  const knob = await loadImage(src.knob);
  const hero = await cutout(src.hero);
  const outDir = path.join(DIST, 'frames');
  await fs.mkdir(outDir, { recursive: true });
  const c = createCanvas(W, H), x = c.getContext('2d');

  // product: hoogte 86% van frame, rechts van het midden (ruimte voor kop links)
  const B = hero.box, ph = H * 0.80, s = ph / B.h, pw = B.w * s;
  const COOL = [226, 233, 239], WARM = [246, 230, 212], DEEP = [44, 70, 86];
  const glowLayer = createCanvas(W, H), g = glowLayer.getContext('2d');
  let bytes = 0;

  for (let f = 0; f < FRAMES; f++) {
    const t = f / (FRAMES - 1);
    const warm = ease(seg(t, 0.38, 0.92));       // 0 = koud, 1 = knus
    const knobOut = ease(seg(t, 0.18, 0.40));    // overgang macro -> product
    const cx = lerp(W * 0.56, W * 0.66, ease(seg(t, 0.3, 0.6)));

    // achtergrond: koel blauwgrijs -> warm crème, met diepe vignet
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    const bgc = mix(COOL, WARM, warm);
    const rg = x.createRadialGradient(cx, H * .55, 50, cx, H * .55, W * .8);
    rg.addColorStop(0, bgc); rg.addColorStop(1, mix(mix(COOL, WARM, warm).match(/\d+/g).map(Number), DEEP, .35));
    x.fillStyle = rg; x.fillRect(0, 0, W, H);

    // warmtegloed achter het toestel
    if (warm > 0) {
      const gr = x.createRadialGradient(cx, H * .52, 20, cx, H * .52, lerp(200, 620, warm));
      gr.addColorStop(0, `rgba(232,135,30,${.55 * warm})`);
      gr.addColorStop(.5, `rgba(240,160,80,${.22 * warm})`);
      gr.addColorStop(1, 'rgba(240,160,80,0)');
      x.fillStyle = gr; x.fillRect(0, 0, W, H);
    }

    // schaduw + product
    const zoom = lerp(0.94, 1.04, ease(seg(t, 0.3, 1)));
    const dw = pw * zoom, dh = ph * zoom, dx = cx - dw / 2, dy = H * 0.52 - dh / 2 + 10;
    const prodAlpha = knobOut;
    if (prodAlpha > 0) {
      x.globalAlpha = prodAlpha * .5;
      const sh = x.createRadialGradient(cx, dy + dh, 10, cx, dy + dh, dw * .6);
      sh.addColorStop(0, 'rgba(20,30,40,.55)'); sh.addColorStop(1, 'rgba(20,30,40,0)');
      x.save(); x.translate(0, dy + dh); x.scale(1, .12); x.translate(0, -(dy + dh));
      x.fillStyle = sh; x.fillRect(dx - 200, dy + dh - dw, dw + 400, dw * 2); x.restore();

      // product + gloed die alleen op het toestel valt (source-atop)
      g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      g.drawImage(hero.canvas, B.x, B.y, B.w, B.h, dx, dy, dw, dh);
      g.globalCompositeOperation = 'source-atop';
      // koude blauwe zweem verdwijnt
      g.fillStyle = `rgba(90,130,170,${.28 * (1 - warm)})`; g.fillRect(0, 0, W, H);
      // ribben lichten op: oranje band van links naar rechts
      const sweep = lerp(dx - dw * .4, dx + dw * 1.4, seg(t, 0.45, 0.85));
      const lg = g.createLinearGradient(sweep - dw * .45, 0, sweep + dw * .45, 0);
      lg.addColorStop(0, 'rgba(255,140,40,0)'); lg.addColorStop(.5, `rgba(255,140,40,${.35 * warm})`); lg.addColorStop(1, 'rgba(255,140,40,0)');
      g.fillStyle = lg; g.fillRect(0, 0, W, H);
      g.fillStyle = `rgba(255,150,60,${.16 * warm})`; g.fillRect(0, 0, W, H);
      x.globalAlpha = prodAlpha; x.drawImage(glowLayer, 0, 0);

      // warmtetrilling boven het toestel
      if (warm > .05) {
        x.globalCompositeOperation = 'screen';
        for (let k = 0; k < 9; k++) {
          const bx = dx + dw * (.15 + .7 * k / 8), amp = 10 + 6 * Math.sin(k);
          const lgH = x.createLinearGradient(0, dy + dh * .1, 0, dy - dh * .35);
          lgH.addColorStop(0, `rgba(255,190,120,${.32 * warm})`); lgH.addColorStop(1, 'rgba(255,190,120,0)');
          x.strokeStyle = lgH; x.lineWidth = 7; x.lineCap = 'round'; x.globalAlpha = 1;
          x.beginPath();
          for (let yy = 0; yy <= 1; yy += .04) {
            const py = lerp(dy + dh * .03, dy - dh * .30 * warm, yy);
            const px = bx + Math.sin(yy * 9 + f * .22 + k) * amp * yy;
            yy === 0 ? x.moveTo(px, py) : x.lineTo(px, py);
          }
          x.stroke();
        }
        x.globalCompositeOperation = 'source-over';
      }
    }

    // macro van de draaiknop (begin), schuift weg en vervaagt
    if (knobOut < 1) {
      const kz = lerp(1.55, 1.15, ease(seg(t, 0, 0.32)));
      const ks = Math.max(W / knob.width, H / knob.height) * kz;
      x.globalAlpha = 1 - knobOut;
      x.drawImage(knob, W * .66 - knob.width * ks / 2, H * .45 - knob.height * ks / 2, knob.width * ks, knob.height * ks);
      // koele kleurzweem op de macro
      x.globalCompositeOperation = 'multiply';
      x.fillStyle = 'rgb(205,220,235)'; x.fillRect(0, 0, W, H);
      x.globalCompositeOperation = 'source-over';
      // zachte koele waas links, zodat de kop leesbaar blijft
      const fog = x.createLinearGradient(0, 0, W * .62, 0);
      fog.addColorStop(0, 'rgba(226,233,239,.92)'); fog.addColorStop(.55, 'rgba(226,233,239,.55)'); fog.addColorStop(1, 'rgba(226,233,239,0)');
      x.fillStyle = fog; x.fillRect(0, 0, W, H);
    }
    x.globalAlpha = 1;

    const webp = await sharp(await c.encode('png')).webp({ quality: QUALITY }).toBuffer();
    bytes += webp.length;
    await fs.writeFile(path.join(outDir, `${String(f + 1).padStart(3, '0')}.webp`), webp);
  }
  return { frames: FRAMES, bytes };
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
const data = {
  builtAt: new Date().toISOString(),
  frames: anim.frames,
  colors: colors.map(c => ({ ...c, hex: swatches[c.key] || c.hex })),
  products: out,
};
await fs.writeFile(path.join(DIST, 'data.js'), `window.EVOLAR=${JSON.stringify(data)};`);
console.log(`✓ ${out.length} producten, ${anim.frames} frames, ${(anim.bytes / 1e6).toFixed(1)} MB frames`);
