/* =====================================================================
   Evolar olieradiator — landingspagina
   ===================================================================== */

/* ---- Instellingen scroll-animatie (pas hier aan) --------------------- */
const FRAME_COUNT = (window.EVOLAR && window.EVOLAR.frames) || 150;
const FRAME_PATH = i => `frames/${String(i).padStart(3, '0')}.webp`;
const SCROLL_LENGTH = 3.8;        // hoeveel schermhoogtes de animatie duurt
const SUBJECT_X = 0.66;           // horizontale focus van het product in het frame (0–1)
const MOBILE_BREAKPOINT = 768;

/* ---- Teksten over de animatie (pas hier aan) ------------------------- */
/* from/to = scrollvoortgang 0–1 waarbinnen de tekst zichtbaar is */
const HERO_COPY = [
  { from: 0.00, to: 0.24, tag: 'h1', dark: true, title: 'Buiten sneeuwt het.', sub: 'Binnen niet.',
    body: 'Scroll mee naar binnen, naar de zachte stralingswarmte van de Evolar olieradiator.' },
  { from: 0.47, to: 0.70, title: 'Olie die warmte', sub: 'vasthoudt.',
    body: 'Elke rib warmt op en geeft zijn warmte rustig af aan de kamer. Drie standen, één thermostaat.' },
  { from: 0.75, to: 1.01, title: 'Van kou', sub: 'naar knus.', warm: true, cta: true,
    body: 'Kies 7, 9 of 11 ribben, vier kleuren, handmatig of slim met WiFi.' },
];

/* ---- Helpers ---------------------------------------------------------- */
document.documentElement.classList.add('js');
const DATA = window.EVOLAR || { products: [], colors: [] };
const UTM = 'utm_source=landingspagina&utm_medium=referral&utm_campaign=olieradiator';
const euro = n => '€ ' + n.toFixed(2).replace('.', ',');
const withUtm = (url, content) => url + (url.includes('?') ? '&' : '?') + UTM + (content ? `&utm_content=${content}` : '');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const track = (name, props = {}) => { (window.dataLayer = window.dataLayer || []).push({ event: name, ...props }); };

const minPrice = filter => Math.min(...DATA.products.filter(filter).map(p => p.price));
const FROM_ALL = minPrice(() => true);

/* =====================================================================
   1. HERO: scroll-gestuurde canvas-animatie (GSAP + ScrollTrigger)
   ===================================================================== */
(function hero() {
  const section = document.getElementById('hero');
  const canvas = document.getElementById('heroCanvas');
  const ctx = canvas.getContext('2d');
  const copy = document.getElementById('heroCopy');
  const loader = document.getElementById('loader');
  const pct = document.getElementById('loaderPct');
  const fill = document.getElementById('heroFill');
  const hint = document.getElementById('scrollHint');

  // tekstblokken opbouwen
  const steps = HERO_COPY.map((c, i) => {
    const el = document.createElement('div');
    el.className = 'hero__step' + (c.warm ? ' is-warm' : '') + (c.dark ? ' is-dark' : '');
    const tag = c.tag || 'h2';
    el.innerHTML = `<${tag}>${c.title}<em>${c.sub}</em></${tag}><p>${c.body}</p>` +
      (c.cta ? `<div class="ctas"><a class="btn btn--orange" href="#kies" data-track="hero_cta">Kies jouw radiator <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>` +
        (isFinite(FROM_ALL) ? `<span class="from">vanaf <b>${euro(FROM_ALL)}</b></span>` : '') + `</div>` : '');
    copy.appendChild(el);
    return el;
  });

  const isStatic = reduceMotion || innerWidth < MOBILE_BREAKPOINT || !window.gsap;
  if (isStatic) { section.classList.add('is-static'); return; }

  gsap.registerPlugin(ScrollTrigger);
  const frames = new Array(FRAME_COUNT);
  let loaded = 0, current = -1;

  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.clientWidth * dpr;
    canvas.height = canvas.clientHeight * dpr;
    current = -1; render(state.frame);
  }
  function render(i) {
    i = Math.round(i);
    const img = frames[i];
    if (!img || !img.complete || i === current) return;
    current = i;
    const cw = canvas.width, ch = canvas.height;
    const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);   // cover
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    // houd het product in beeld: focus op SUBJECT_X, maar nooit buiten de rand
    // breed scherm: frame centreren (product staat rechts, tekst links);
    // smaller scherm: product richting midden schuiven
    const k = Math.min(1, Math.max(0, (cw / ch - 0.8) / 0.45));      // 0 = staand, 1 = liggend
    const target = cw * (0.5 + (SUBJECT_X - 0.5) * k);
    let x = target - w * SUBJECT_X;
    x = Math.min(0, Math.max(cw - w, x));
    ctx.drawImage(img, x, (ch - h) / 2, w, h);
  }

  const state = { frame: 0 };

  // alles vooraf laden; pas daarna wordt de animatie actief
  const preload = new Promise(resolve => {
    for (let i = 0; i < FRAME_COUNT; i++) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = img.onerror = () => {
        loaded++; pct.textContent = Math.round(loaded / FRAME_COUNT * 100) + '%';
        if (loaded === FRAME_COUNT) resolve();
      };
      img.src = FRAME_PATH(i + 1);
      frames[i] = img;
    }
  });

  preload.then(() => {
    size();
    loader.classList.add('is-done');
    addEventListener('resize', () => { size(); ScrollTrigger.refresh(); });

    const showStep = p => {
      steps.forEach((el, i) => {
        const c = HERO_COPY[i];
        const fadeIn = gsap.utils.clamp(0, 1, (p - c.from) / 0.06);
        const fadeOut = c.to > 1 ? 1 : gsap.utils.clamp(0, 1, (c.to - p) / 0.06);
        const o = i === 0 ? Math.min(1, fadeOut) : Math.min(fadeIn, fadeOut);
        el.style.opacity = o;
        el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
        el.style.transform = `translateY(calc(-50% + ${(1 - o) * (p < c.from + .1 ? 30 : -30)}px))`;
      });
      fill.style.width = (p * 100) + '%';
      hint.style.opacity = p < .03 ? 1 : 0;
      section.classList.toggle('is-night', p < 0.42);
      section.style.setProperty('--scrim', gsap.utils.clamp(0, 1, (p - 0.4) / 0.1));
    };
    showStep(0);

    gsap.to(state, {
      frame: FRAME_COUNT - 1,
      ease: 'none',
      snap: 'frame',
      onUpdate: () => render(state.frame),
      scrollTrigger: {
        trigger: section,
        start: 'top top',
        end: () => '+=' + innerHeight * SCROLL_LENGTH,
        pin: '.hero__pin',
        scrub: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: self => showStep(self.progress),
        onLeave: () => track('hero_animation_complete'),
      },
    });
    initRest();
  });
})();

/* =====================================================================
   2. CONFIGURATOR
   ===================================================================== */
const cfg = (function configurator() {
  const $ = id => document.getElementById(id);
  const form = $('cfgForm');
  const state = { ribs: 11, color: 'mokka', mode: 'wifi' };

  // swatches
  $('optColor').innerHTML = DATA.colors.map(c =>
    `<label title="${c.label}"><input type="radio" name="color" value="${c.key}" aria-label="${c.label}"><span style="--c:${c.hex}"></span></label>`).join('');

  // staat uit URL-hash (deelbaar), bijv. #kies/9-groen-wifi
  const m = location.hash.match(/(7|9|11)-(\w+)-(manual|wifi)/);
  if (m && DATA.products.some(p => p.id === `${m[1]}-${m[2]}-${m[3]}`)) Object.assign(state, { ribs: +m[1], color: m[2], mode: m[3] });

  const product = () => DATA.products.find(p => p.ribs === state.ribs && p.color === state.color && p.mode === state.mode);

  // labels met vanaf-prijs per formaat
  form.querySelectorAll('input[name=ribs]').forEach(inp => {
    const mp = minPrice(p => p.ribs === +inp.value);
    if (isFinite(mp)) inp.nextElementSibling.querySelector('small').insertAdjacentHTML('beforeend', `<br>vanaf ${euro(mp)}`);
  });

  let first = true;
  function render() {
    const p = product(); if (!p) return;
    form.querySelector(`input[name=ribs][value="${state.ribs}"]`).checked = true;
    form.querySelector(`input[name=color][value="${state.color}"]`).checked = true;
    form.querySelector(`input[name=mode][value="${state.mode}"]`).checked = true;
    const col = DATA.colors.find(c => c.key === state.color);
    $('cfgColorName').textContent = col ? col.label : '';
    $('cfgRibsBig').textContent = p.ribs;
    $('cfgName').textContent = p.name;
    $('cfgPrice').textContent = euro(p.price);
    $('cfgWas').textContent = p.was ? euro(p.was) : '';
    $('cfgSave').textContent = p.was ? `Bespaar ${euro(p.was - p.price)}` : '';
    $('cfgBadge').hidden = !p.was;
    const href = withUtm(p.url, 'configurator');
    $('cfgCta').href = href;
    const img = $('cfgImg');
    const swap = () => { img.src = p.image || ''; img.alt = p.name; img.classList.remove('is-swap'); };
    if (first) swap(); else { img.classList.add('is-swap'); setTimeout(swap, 220); }
    // buybar
    $('bbImg').src = p.image || ''; $('bbName').textContent = `${p.ribs} ribben · ${col.label} · ${p.mode === 'wifi' ? 'WiFi' : 'Handmatig'}`;
    $('bbPrice').innerHTML = euro(p.price) + (p.was ? ` <s style="font-weight:500;color:#8a939b;font-size:.8rem">${euro(p.was)}</s>` : '');
    $('bbCta').href = withUtm(p.url, 'buybar');
    if (!first) history.replaceState(null, '', `#kies/${p.id}`);
    first = false;
  }

  form.addEventListener('change', e => {
    const { name, value } = e.target;
    state[name] = name === 'ribs' ? +value : value;
    track('config_change', { field: name, value });
    render();
  });
  // preload alle varianten zodat wisselen direct gaat
  addEventListener('load', () => DATA.products.forEach(p => { if (p.image) new Image().src = p.image; }));

  document.querySelectorAll('[data-pick]').forEach(a => a.addEventListener('click', () => { state.mode = a.dataset.pick; render(); }));
  $('cfgDate').textContent = new Date(DATA.builtAt || Date.now()).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
  render();
  return { state };
})();

// vanaf-prijzen in vergelijkingstabel en slot
(function fromPrices() {
  const set = (id, v) => { const el = document.getElementById(id); if (el && isFinite(v)) el.textContent = euro(v); };
  set('fromManual', minPrice(p => p.mode === 'manual'));
  set('fromWifi', minPrice(p => p.mode === 'wifi'));
  const f = document.getElementById('finalFrom'); if (f && isFinite(FROM_ALL)) f.textContent = 'vanaf ' + euro(FROM_ALL);
})();

// uitgaande links: UTM + tracking
document.addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return;
  if (a.dataset.track) track('cta_click', { id: a.dataset.track, href: a.href, config: cfg && `${cfg.state.ribs}-${cfg.state.color}-${cfg.state.mode}` });
});
document.querySelectorAll('[data-out]').forEach(a => { a.href = withUtm(a.href, 'link'); });


/* =====================================================================
   2b. DRAAI-ANIMATIE: radiator draait en wisselt van kleur (zelfde techniek)
   ===================================================================== */
const SPIN_COUNT = (DATA.spin && DATA.spin.frames) || 96;
const SPIN_PATH = i => `spin/${String(i).padStart(3, '0')}.webp`;
const SPIN_LENGTH = 2.4;          // schermhoogtes
function initSpin() {
  const section = document.getElementById('waarom');
  const canvas = document.getElementById('spinCanvas');
  const chips = [...document.querySelectorAll('.spin__chip')];
  const order = (DATA.spin && DATA.spin.order) || ['mokka', 'taupe', 'grijs', 'groen'];
  const setColor = idx => chips.forEach(c => c.classList.toggle('is-on', c.dataset.color === order[idx]));
  chips.forEach(c => { const col = DATA.colors.find(k => k.key === c.dataset.color); if (col) c.querySelector('i').style.background = col.hex; });
  setColor(0);
  if (reduceMotion || innerWidth < MOBILE_BREAKPOINT || !window.gsap) { section.classList.add('is-static'); return; }
  const ctx = canvas.getContext('2d');
  const frames = [];
  let current = -1;
  const state = { frame: 0 };
  const render = i => {
    i = Math.round(i); const img = frames[i];
    if (!img || !img.complete || !img.naturalWidth || i === current) return;
    current = i;
    const cw = canvas.width, ch = canvas.height;
    const s = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);   // contain
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
  };
  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr;
    current = -1; render(state.frame);
  };
  let loaded = 0;
  const ready = new Promise(res => {
    for (let i = 0; i < SPIN_COUNT; i++) {
      const img = new Image(); img.decoding = 'async';
      img.onload = img.onerror = () => { if (++loaded === SPIN_COUNT) res(); };
      img.src = SPIN_PATH(i + 1); frames[i] = img;
    }
  });
  ready.then(() => { section.classList.add('is-ready'); size(); });
  addEventListener('resize', size);
  size();
  gsap.to(state, {
    frame: SPIN_COUNT - 1, ease: 'none', snap: 'frame',
    onUpdate: () => render(state.frame),
    scrollTrigger: {
      trigger: section, start: 'top top', end: () => '+=' + innerHeight * SPIN_LENGTH,
      pin: true, scrub: true, anticipatePin: 1, invalidateOnRefresh: true,
      onUpdate: self => setColor(Math.round(self.progress * (order.length - 1))),
    },
  });
}

/* =====================================================================
   3. Overige scroll-animaties
   ===================================================================== */
let restDone = false;
function initRest() {
  if (restDone) return; restDone = true;
  initSpin();
  if (!window.gsap || reduceMotion) {
    document.querySelectorAll('.reveal').forEach(el => { el.style.opacity = 1; el.style.transform = 'none'; });
    document.querySelectorAll('[data-count]').forEach(el => el.textContent = el.dataset.count);
    setApp(1); return;
  }
  gsap.registerPlugin(ScrollTrigger);

  gsap.utils.toArray('.reveal').forEach(el => gsap.to(el, {
    opacity: 1, y: 0, duration: 1, ease: 'power3.out',
    scrollTrigger: { trigger: el, start: 'top 88%' },
  }));

  document.querySelectorAll('[data-count]').forEach(el => {
    const o = { v: 0 };
    gsap.to(o, { v: +el.dataset.count, duration: 1.6, ease: 'power2.out',
      scrollTrigger: { trigger: el, start: 'top 90%' },
      onUpdate: () => el.textContent = Math.round(o.v).toLocaleString('nl-NL') });
  });

  // telefoon: temperatuur loopt op met scroll
  const app = { p: 0 };
  gsap.to(app, { p: 1, ease: 'none', onUpdate: () => setApp(app.p),
    scrollTrigger: { trigger: '.smart', start: 'top 70%', end: 'center 35%', scrub: .6 } });
  gsap.from('.phone', { y: 120, rotate: 6, ease: 'none', scrollTrigger: { trigger: '.smart', start: 'top bottom', end: 'center center', scrub: true } });

  // parallax
  gsap.to('.safe__img img', { scale: 1, ease: 'none', scrollTrigger: { trigger: '.safe', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.fromTo('.mood__img', { yPercent: -8 }, { yPercent: 8, ease: 'none', scrollTrigger: { trigger: '.mood', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.from('.final__glow', { scale: .4, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.final', start: 'top bottom', end: 'center center', scrub: true } });

  // koopbalk: zichtbaar na de hero, verborgen bij de configurator en het slot
  const bar = document.getElementById('buybar');
  const vis = { pastHero: false, inConfig: false, inFinal: false, inSpin: false };
  const upd = () => {
    const on = vis.pastHero && !vis.inConfig && !vis.inFinal && !vis.inSpin;
    bar.classList.toggle('is-on', on); bar.setAttribute('aria-hidden', !on);
    document.getElementById('bbCta').tabIndex = on ? 0 : -1;
  };
  ScrollTrigger.create({ trigger: '.usps', start: 'top 30%', onEnter: () => { vis.pastHero = true; upd(); }, onLeaveBack: () => { vis.pastHero = false; upd(); } });
  ScrollTrigger.create({ trigger: '.config__panel', start: 'top bottom', end: 'bottom top', onToggle: s => { vis.inConfig = s.isActive; upd(); } });
  ScrollTrigger.create({ trigger: '#waarom', start: 'top bottom', end: 'bottom 20%', onToggle: s => { vis.inSpin = s.isActive; upd(); } });
  ScrollTrigger.create({ trigger: '.final', start: 'top 80%', end: 'bottom top', onToggle: s => { vis.inFinal = s.isActive; upd(); } });
  ScrollTrigger.refresh();
}
function setApp(p) {
  const t = Math.round(15 + 6 * p);                 // 15 -> 21 °C doel
  document.getElementById('appTemp').textContent = t;
  document.getElementById('appArc').style.strokeDashoffset = 396 - 396 * ((t - 15) / 20);
  document.getElementById('appMode').textContent = 1 + Math.min(2, Math.floor(p * 3));
  document.getElementById('appTimer').textContent = (1 + Math.round(p * 7)) + ' u';
  document.getElementById('appRoom').textContent = Math.round(16 + 4 * p) + '°';
  document.getElementById('appBar').style.width = (p * 100) + '%';
}
// als de hero statisch is (mobiel / reduced motion) direct de rest starten
if (document.getElementById('hero').classList.contains('is-static')) initRest();
