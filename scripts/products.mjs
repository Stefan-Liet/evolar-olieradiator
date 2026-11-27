// Snapshot van evolarshop.nl (27-11-2026). Prijzen worden bij elke build live ververst
// vanaf de productpagina (JSON-LD). `was` = van-prijs uit de snapshot, alleen getoond
// zolang de live prijs daaronder ligt.
export const BASE = 'https://www.evolarshop.nl';

const sizes = {
  7: { watt: 1500, was: { manual: 84.95, wifi: 94.95 }, now: { manual: 64.95, wifi: 74.95 } },
  9: { watt: 2000, was: { manual: 114.95, wifi: 124.95 }, now: { manual: 91.96, wifi: 99.96 } },
  11: { watt: 2500, was: { manual: 144.95, wifi: 154.95 }, now: { manual: 115.96, wifi: 123.96 } },
};
export const colors = [
  { key: 'mokka', label: 'Mokka', hex: '#b9a48f' },
  { key: 'taupe', label: 'Taupe', hex: '#8c7b6e' },
  { key: 'grijs', label: 'Grijs', hex: '#9a9fa3' },
  { key: 'groen', label: 'Groen', hex: '#8f9c86' },
];

export const products = [];
for (const [ribs, s] of Object.entries(sizes)) {
  for (const c of colors) {
    for (const mode of ['manual', 'wifi']) {
      const slug = `evolar-olieradiator-${ribs}-ribben-${s.watt}w-${c.key}${mode === 'wifi' ? '-wifi' : ''}`;
      products.push({
        id: `${ribs}-${c.key}-${mode}`,
        ribs: Number(ribs), watt: s.watt, color: c.key, mode, slug,
        url: `${BASE}/${slug}`,
        name: mode === 'wifi'
          ? `Evolar Slimme olieradiator met WiFi - ${ribs} ribben - ${s.watt}W - ${c.label}`
          : `Evolar Olieradiator - ${ribs} ribben - ${s.watt}W - ${c.label}`,
        price: s.now[mode], was: s.was[mode], image: null,
      });
    }
  }
}

// Bronbeelden voor de scroll-animatie (Evolar Olieradiator 11 ribben Mokka)
export const animSources = {
  knob: `${BASE}/media/catalog/product/e/v/evo-or11tau__5.png`,
  hero: `${BASE}/media/catalog/product/e/v/evo-or11tau__4.png`,
  room: `${BASE}/media/catalog/product/e/v/evo-or11tau__9.png`,
  wheel: `${BASE}/media/catalog/product/e/v/evo-or11tau__7.png`,
  side: `${BASE}/media/catalog/product/e/v/evo-or11tau__2.png`,
};

// Draai-animatie: per kleur een andere hoek (zelfde fotoshoot, 11 ribben handmatig)
export const spinSources = [
  { color: 'mokka', url: `${BASE}/media/catalog/product/e/v/evo-or11tau__4.png` },   // 3/4
  { color: 'taupe', url: `${BASE}/media/catalog/product/e/v/evo-or11mok__4_1.png` }, // zijkant
  { color: 'grijs', url: `${BASE}/media/catalog/product/e/v/evo-or11gry__2.png` },   // kopse kant
  { color: 'groen', url: `${BASE}/media/catalog/product/e/v/evo-or11grn__1.png` },   // 3/4
];
