# Evolar olieradiator — landingspagina

Scroll-geanimeerde landingspagina voor de Evolar olieradiatoren (7, 9 en 11 ribben, vier kleuren, handmatig of slim met WiFi).

## Productanimatie

De hero gebruikt de "Apple scroll"-techniek: een reeks genummerde frames die je met scrollen afspeelt.

- **Frames:** `scripts/build.mjs` haalt bij elke build de productfoto's van evolarshop.nl op. Het script knipt het toestel uit en rendert 120 frames (1600 px, WebP q78, ±2 MB in totaal). Het verhaal: macro van de draaiknop in koel licht → de olieradiator komt in beeld → de ribben lichten op en er stijgt warmte op.
- **Afspelen:** `src/app.js` tekent de frames op een `<canvas>`. Alle frames worden vooraf geladen (met laadscherm). ScrollTrigger pint de sectie vast, met `scrub: true` en in beide richtingen.
- **Mobiel (< 768 px) of "minder beweging":** geen gepinde animatie, één statisch frame.
- **Instellingen:** `FRAME_COUNT`, `FRAME_PATH` en de teksten (`HERO_COPY`) staan bovenin `src/app.js`.

## Data

Prijzen (JSON-LD), voorraad, productfoto's en kleurstalen worden bij elke build live van de productpagina's gelezen. De van-prijs wordt alleen getoond als de live prijs lager is.

## Ontwikkelen

```bash
npm install
npm run mock      # lokale build met nepbeelden (zonder netwerk)
npm run build     # echte build (haalt data van evolarshop.nl)
npm run preview
```

Deploy: elke push naar `main` bouwt automatisch op Vercel.
