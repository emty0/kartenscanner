'use strict';
// Kartenscanner – Pokémon (TCGdex) + Magic (Scryfall), Preise = Cardmarket-Trend.

const $ = (s) => document.querySelector(s);
const STORE = 'cardscan.collection.v1';
const SETTINGS = 'cardscan.settings.v1';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = () => localStorage.setItem(STORE, JSON.stringify(state.collection));
const saveSettings = () => localStorage.setItem(SETTINGS, JSON.stringify(state.settings));

const state = {
  game: 'pokemon',
  view: 'scan',
  collection: load(STORE, []),
  settings: Object.assign({ pkLang: 'de', cmLang: 'de' }, load(SETTINGS, {})),
};

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const fmt = (v) => (v == null ? '–' : eur.format(v));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function setStatus(t, el = '#status') { $(el).textContent = t || ''; }
function toast(t) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = t;
  document.body.appendChild(d); setTimeout(() => d.remove(), 1600);
}

async function getJSON(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
  return r.json();
}

// ---------- Cardmarket ----------
function cmUrl(card) {
  const l = state.settings.cmLang;
  const g = card.game === 'mtg' ? 'Magic' : 'Pokemon';
  if (card.cmId) return `https://www.cardmarket.com/${l}/${g}/Products?idProduct=${card.cmId}`;
  return `https://www.cardmarket.com/${l}/${g}/Products/Search?searchString=${encodeURIComponent(card.searchName || card.name)}`;
}

// ---------- Pokémon (TCGdex) ----------
const TCG = (l) => `https://api.tcgdex.net/v2/${l}`;
const setCountCache = {};
async function pkSetCounts(l) {
  if (!setCountCache[l]) {
    const sets = await getJSON(`${TCG(l)}/sets`);
    setCountCache[l] = Object.fromEntries(sets.map((s) => [s.id, s.cardCount?.official]));
  }
  return setCountCache[l];
}
const setIdOf = (id) => id.slice(0, id.lastIndexOf('-'));
const sameNum = (a, b) => a === b || (/^\d+$/.test(a) && /^\d+$/.test(b) && parseInt(a, 10) === parseInt(b, 10));

function pkNormalize(d, lang) {
  const cm = d.pricing?.cardmarket || {};
  const official = d.set?.cardCount?.official;
  return {
    game: 'pokemon', apiId: d.id, lang,
    name: d.name, searchName: d.name,
    setName: d.set?.name || setIdOf(d.id),
    number: d.localId + (official ? '/' + official : ''),
    image: d.image ? d.image + '/low.webp' : null,
    imageHi: d.image ? d.image + '/high.webp' : null,
    price: num(cm.trend) ?? num(cm.avg),
    priceFoil: num(cm['trend-holo']) ?? num(cm['avg-holo']),
    cmId: cm.idProduct || null,
    rarity: d.rarity || '',
    setSymbol: d.set?.symbol ? d.set.symbol + '.png' : null,
    year: d.year || null,
  };
}
const setYearCache = {};
const pkSetYear = (lang, setId) => (setYearCache[setId] ??= getJSON(`${TCG(lang)}/sets/${encodeURIComponent(setId)}`)
  .then((s) => (s.releaseDate || '').slice(0, 4) || null).catch(() => null));
async function pkDetail(id, lang) {
  const d = await getJSON(`${TCG(lang)}/cards/${encodeURIComponent(id)}`);
  d.year = await pkSetYear(lang, d.set?.id || setIdOf(id));
  if (!d.image && lang !== 'en') { // viele ältere deutsche Karten haben kein Bild -> englisches Bild nehmen
    const en = await getJSON(`${TCG('en')}/cards/${encodeURIComponent(id)}`).catch(() => null);
    if (en?.image) d.image = en.image;
    if (!d.pricing?.cardmarket && en?.pricing?.cardmarket) d.pricing = en.pricing;
  }
  return pkNormalize(d, lang);
}
// TCG Pocket (Handy-Spiel) hat keine echten Karten -> ausblenden
const isPocket = (c) => /^(A\d+[a-z]?|B\d+[a-z]?|P-[AB])-/.test(c.id) || /\/tcgp\//.test(c.image || '');

// ---------- Bildvergleich ----------
// Kleines, helligkeits-normalisiertes Farbbild vom Artwork-Bereich. Ähnliche Karten = kleiner Abstand.
const ART_BOX = [0.11, 0.48, 0.09, 0.91]; // y0, y1, x0, x1 (relativ zur Karte)
function imgFeature(src, box = ART_BOX) {
  const [y0, y1, x0, x1] = box, W = 16, H = 10;
  const mid = document.createElement('canvas'); mid.width = W * 4; mid.height = H * 4;
  const gm = mid.getContext('2d'); gm.imageSmoothingQuality = 'high';
  gm.drawImage(src, src.width * x0, src.height * y0, src.width * (x1 - x0), src.height * (y1 - y0), 0, 0, mid.width, mid.height);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(mid, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, n = W * H, f = new Float32Array(n * 3);
  for (let ch = 0; ch < 3; ch++) {
    let mean = 0, sq = 0;
    for (let i = 0; i < n; i++) mean += d[i * 4 + ch];
    mean /= n;
    for (let i = 0; i < n; i++) sq += (d[i * 4 + ch] - mean) ** 2;
    const std = Math.sqrt(sq / n) || 1;
    for (let i = 0; i < n; i++) f[ch * n + i] = (d[i * 4 + ch] - mean) / std;
  }
  return f;
}
const imgDist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

async function pool(items, n, fn, onProgress) {
  let next = 0, done = 0;
  const out = new Array(items.length);
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const k = next++;
      try { out[k] = await fn(items[k]); } catch { out[k] = null; }
      onProgress?.(++done);
    }
  }));
  return out;
}

const featCache = new Map();
async function rankByImage(briefs, scan, lang) {
  // Karte liegt selten exakt im Rahmen -> Scan in mehreren Verschiebungen/Größen vergleichen, bester Wert zählt
  const [y0, y1, x0, x1] = ART_BOX, cy = (y0 + y1) / 2, cx = (x0 + x1) / 2, hh = (y1 - y0) / 2, hw = (x1 - x0) / 2;
  const targets = [];
  for (const s of [0.9, 1, 1.1]) for (const dy of [-0.04, 0, 0.04]) for (const dx of [-0.04, 0, 0.04]) {
    targets.push(imgFeature(scan, [cy + dy - hh * s, cy + dy + hh * s, cx + dx - hw * s, cx + dx + hw * s]));
  }
  const best = (f) => Math.min(...targets.map((t) => imgDist(t, f)));
  const scored = await pool(briefs, 8, async (b) => {
    let base = b.image;
    if (!base && lang !== 'en') base = (await getJSON(`${TCG('en')}/cards/${encodeURIComponent(b.id)}`).catch(() => null))?.image;
    if (!base) return { b, d: Infinity };
    let f = featCache.get(base);
    if (!f) {
      const bmp = await createImageBitmap(await (await fetch(base + '/low.webp')).blob());
      f = imgFeature(bmp); featCache.set(base, f);
    }
    return { b, d: best(f) };
  }, (done) => setStatus(`Vergleiche Bilder ${done}/${briefs.length}…`));
  return scored.filter(Boolean).sort((x, y) => x.d - y.d).map((x) => x.b);
}

async function pkSearch({ names, number, scan }) {
  const lang = state.settings.pkLang;
  let briefs = [];
  // OCR hängt oft Müll an ("Frizelblizun", "Pikachuw") -> auch gekürzte Varianten probieren
  const variants = [];
  for (const n of names) for (const v of [n, n.slice(0, -1), n.slice(0, -2), n.slice(0, Math.max(5, n.length - 3))]) {
    if (v.length >= 4 && !variants.includes(v)) variants.push(v);
  }
  let tries = 0;
  for (const n of variants) {
    if (++tries > 8) break;
    const r = (await getJSON(`${TCG(lang)}/cards?name=like:${encodeURIComponent(n)}`).catch(() => [])).filter((c) => !isPocket(c));
    if (!r.length) continue;
    if (number) {
      const hit = r.filter((c) => sameNum(c.localId, number.num));
      if (hit.length) { briefs = hit; break; }
    }
    if (!briefs.length) briefs = r;
    if (!number) break;
  }
  if (!briefs.length && number) {
    const r = await getJSON(`${TCG(lang)}/cards?localId=${encodeURIComponent(number.num)}`).catch(() => []);
    briefs = r.filter((c) => sameNum(c.localId, number.num) && !isPocket(c));
  }
  if (number?.total && briefs.length > 1) {
    const counts = await pkSetCounts(lang).catch(() => ({}));
    const tot = parseInt(number.total, 10);
    const hit = briefs.filter((c) => counts[setIdOf(c.id)] === tot);
    if (hit.length) briefs = hit;
  }
  if (scan && briefs.length > 1) {
    briefs = await rankByImage(briefs.slice(-300), scan, lang);
    briefs = briefs.slice(0, 12);
  } else {
    // neueste zuerst (grob: Liste kommt meist alt -> neu)
    briefs = briefs.slice(-12).reverse();
  }
  return Promise.all(briefs.map((b) => pkDetail(b.id, lang).catch(() => null))).then((a) => a.filter(Boolean));
}

const PK_STOP = new Set(['BASIS', 'BASIC', 'PHASE', 'STAGE', 'KP', 'HP', 'ENTWICKELT', 'EVOLVES', 'FROM', 'AUS', 'TRAINER',
  'ITEM', 'UNTERSTÜTZER', 'SUPPORTER', 'STADION', 'STADIUM', 'ENERGIE', 'ENERGY', 'POKEMON', 'POKÉMON', 'TOOL', 'WERKZEUG',
  'VMAX', 'VSTAR', 'TERA', 'LEVEL', 'LV', 'DER', 'DIE', 'DAS', 'UND', 'THE']);
function pkNames(text) {
  const words = text.replace(/[^A-Za-zÄÖÜäöüßéÉ\-' \n]/g, ' ').split(/\s+/)
    .filter((w) => w.length >= 3 && !PK_STOP.has(w.toUpperCase()));
  return [...new Set(words)].sort((a, b) => b.length - a.length).slice(0, 4);
}
function pkNumber(text) {
  const t = text.replace(/[|\\]/g, '/').replace(/[Oo](?=\d)/g, '0');
  const m = t.match(/([A-Z]{0,3}\d{1,3})\s*\/\s*([A-Z]{0,3}\d{1,3})/);
  if (m) return { num: m[1], total: m[2] };
  // OCR liest "/" oft als "7." oder ":" (z.B. "006 7.165")
  const f = t.match(/\b(\d{3})\s*(?:7?[.,:]|\s7\s)\s*(\d{2,3})\b/);
  if (f) return { num: f[1], total: f[2] };
  // Promokarten ohne Schrägstrich, z.B. "DP16", "SWSH123", "SM210", "XY95", "BW45", "HGSS18"
  const p = t.toUpperCase().match(/\b(DP|SWSH|SM|XY|BW|HGSS|NP)\s?0*(\d{1,3})\b/);
  return p ? { num: p[1] + p[2], total: null, promo: true } : null;
}

// ---------- Magic (Scryfall) ----------
const SF = 'https://api.scryfall.com';
let sfLast = 0;
async function sf(path) {
  const wait = sfLast + 110 - Date.now();
  if (wait > 0) await sleep(wait);
  sfLast = Date.now();
  return getJSON(SF + path);
}
function mtgNormalize(c) {
  const face = c.card_faces?.[0];
  const imgs = c.image_uris || face?.image_uris || {};
  const printed = c.printed_name || face?.printed_name;
  return {
    game: 'mtg', apiId: c.id, lang: c.lang,
    name: printed && c.lang !== 'en' ? `${printed} (${c.name})` : c.name,
    searchName: c.name,
    setName: c.set_name, setCode: c.set.toUpperCase(),
    number: c.collector_number,
    image: imgs.small || null, imageHi: imgs.large || imgs.normal || null,
    price: num(c.prices?.eur), priceFoil: num(c.prices?.eur_foil),
    cmId: c.cardmarket_id || null,
    rarity: c.rarity || '',
    setSymbol: `https://svgs.scryfall.io/sets/${c.set}.svg`,
    year: (c.released_at || '').slice(0, 4) || null,
  };
}
const mtgDetail = async (id) => mtgNormalize(await sf(`/cards/${encodeURIComponent(id)}`));

async function mtgPrints(name) {
  const q = encodeURIComponent(`!"${name}"`);
  const r = await sf(`/cards/search?q=${q}&unique=prints&order=released&dir=desc`).catch(() => ({ data: [] }));
  return r.data || [];
}

async function mtgSearch({ nameLine, setCode, number }) {
  let first = null;
  if (setCode && number) {
    first = await sf(`/cards/${encodeURIComponent(setCode.toLowerCase())}/${encodeURIComponent(number)}`).catch(() => null);
  }
  let name = first?.name;
  if (!name && nameLine) {
    const f = await sf(`/cards/named?fuzzy=${encodeURIComponent(nameLine)}`).catch(() => null);
    name = f?.name;
    if (!name) { // deutscher Kartenname?
      const r = await sf(`/cards/search?q=${encodeURIComponent(nameLine + ' lang:de')}&unique=cards`).catch(() => null);
      name = r?.data?.[0]?.name;
    }
  }
  if (!name) return first ? [mtgNormalize(first)] : [];
  let prints = await mtgPrints(name);
  if (first) prints = [first, ...prints.filter((p) => p.id !== first.id)];
  else if (!number) prints.sort((a, b) => (b.prices?.eur ? 1 : 0) - (a.prices?.eur ? 1 : 0)); // Drucke mit Preis zuerst
  else prints.sort((a, b) => (sameNum(b.collector_number, number) ? 1 : 0) - (sameNum(a.collector_number, number) ? 1 : 0));
  return prints.slice(0, 15).map(mtgNormalize);
}

function mtgParseBottom(text) {
  const t = text.toUpperCase();
  const set = t.match(/\b([A-Z0-9]{3,5})[^A-Z0-9\n]{0,4}(EN|DE|FR|IT|ES|JA|JP|PT|RU|KO)\b/);
  const n = t.match(/\b0*(\d{1,4})\s*(?:\/\s*\d{1,4})?\s*[CURMLSPT]?\b/);
  return { setCode: set?.[1] || null, number: n?.[1] || null };
}
// Zeile mit den meisten "echten" Wörtern = Kartenname
function mtgNameLine(text) {
  let best = '', bestScore = 0;
  for (const raw of text.split('\n')) {
    const words = raw.replace(/[^A-Za-zÄÖÜäöüß ,'’\-]/g, ' ').split(/\s+/).filter(Boolean);
    const good = words.filter((w) => w.length >= 3 && /^[A-ZÄÖÜ]/.test(w));
    const score = good.join('').length - 2 * (words.length - good.length);
    if (score > bestScore) { bestScore = score; best = words.filter((w) => w.length >= 2).join(' '); }
  }
  return best.replace(/’/g, "'").trim();
}

// ---------- Kamera + OCR ----------
const video = $('#video');
let stream = null, track = null, torchOn = false, worker = null, busy = false, lastScan = null;

async function startCamera() {
  if (stream || !navigator.mediaDevices?.getUserMedia) return;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
    });
    video.srcObject = stream;
    await video.play().catch(() => {});
    track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities?.() || {};
    $('#torchBtn').hidden = !caps.torch;
    if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  } catch (e) {
    stream = null;
    setStatus('Kamera nicht verfügbar (' + e.name + '). Nutze "Foto" oder die Suche.');
  }
}
function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null; track = null; torchOn = false;
  $('#torchBtn').classList.remove('on');
}

function grabFrame() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw) return null;
  const r = video.getBoundingClientRect(), f = $('#frame').getBoundingClientRect();
  const scale = Math.max(r.width / vw, r.height / vh); // object-fit: cover
  const ox = (r.width - vw * scale) / 2, oy = (r.height - vh * scale) / 2;
  const sx = (f.left - r.left - ox) / scale, sy = (f.top - r.top - oy) / scale;
  const sw = f.width / scale, sh = f.height / scale;
  const c = document.createElement('canvas');
  c.width = Math.round(sw); c.height = Math.round(sh);
  c.getContext('2d').drawImage(video, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

function region(src, y0, y1, x0, x1) {
  const sw = src.width * (x1 - x0), sh = src.height * (y1 - y0);
  const k = Math.min(4, 1600 / sw);
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const g = c.getContext('2d');
  g.filter = 'grayscale(1) contrast(1.5)';
  g.drawImage(src, src.width * x0, src.height * y0, sw, sh, 0, 0, c.width, c.height);
  return c;
}

async function ocr(canvas) {
  if (!worker) {
    if (!window.Tesseract) throw new Error('Texterkennung nicht geladen (offline?)');
    setStatus('Lade Texterkennung (nur beim ersten Mal, ca. 15 MB)…');
    worker = await Tesseract.createWorker(['deu', 'eng']);
  }
  return (await worker.recognize(canvas)).data.text;
}

const REGIONS = {
  pokemon: { name: [0, 0.17, 0, 0.82], bottom: [0.86, 0.99, 0, 1], extra: [[0.925, 0.995, 0, 0.42], [0.925, 0.995, 0.58, 1]] },
  mtg: { name: [0.03, 0.11, 0.04, 0.78], bottom: [0.88, 0.99, 0, 0.62] },
};

async function scanCanvas(src) {
  if (busy) return;
  busy = true; $('#scanBtn').disabled = true;
  lastScan = src;
  $('#results').innerHTML = '';
  try {
    const R = REGIONS[state.game];
    const tName = await ocr(region(src, ...R.name));
    setStatus('Lese Kartennummer…');
    let tBottom = await ocr(region(src, ...R.bottom));
    for (const r of R.extra || []) tBottom += '\n' + await ocr(region(src, ...r));
    $('#ocrBox').hidden = false;
    $('#ocrText').textContent = `Oben:\n${tName.trim()}\n\nUnten:\n${tBottom.trim()}`;
    setStatus('Suche Karte…');

    let cands, guess;
    if (state.game === 'pokemon') {
      const names = pkNames(tName), number = pkNumber(tBottom);
      guess = [names[0], number && (number.total ? `${number.num}/${number.total}` : number.num)].filter(Boolean).join(' ');
      cands = await pkSearch({ names, number, scan: src });
      // Nichts gefunden? Namen nochmal in anderen Ausschnitten lesen (Karte lag schief im Rahmen)
      for (const alt of [[0.02, 0.12, 0.04, 0.70], [0.04, 0.20, 0.06, 0.75]]) {
        if (cands.length) break;
        setStatus('Lese Namen erneut…');
        const n2 = pkNames(await ocr(region(src, ...alt)));
        if (!n2.length) continue;
        guess = [n2[0], number && (number.total ? `${number.num}/${number.total}` : number.num)].filter(Boolean).join(' ');
        cands = await pkSearch({ names: n2, number, scan: src });
      }
    } else {
      const nameLine = mtgNameLine(tName), b = mtgParseBottom(tBottom);
      guess = nameLine;
      cands = await mtgSearch({ nameLine, ...b });
    }
    $('#q').value = guess || '';
    showCandidates(cands, 'Nichts gefunden. Text oben im Suchfeld korrigieren und "Suchen" drücken.');
  } catch (e) {
    setStatus('Fehler: ' + e.message);
  } finally {
    busy = false; $('#scanBtn').disabled = false;
  }
}

// ---------- Manuelle Suche ----------
async function manualSearch(q) {
  q = q.trim();
  if (!q) return;
  $('#results').innerHTML = '';
  setStatus('Suche…');
  try {
    let cands;
    if (state.game === 'pokemon') {
      const number = pkNumber(q) || ((m) => (m ? { num: m[1], total: null } : null))(q.match(/\b(\d{1,3})\b/));
      const rest = q.replace(/[A-Z]{0,3}\d{1,3}\s*\/\s*[A-Z]{0,3}\d{1,3}/i, '').replace(/\b\d{1,3}\b/, '').trim();
      cands = await pkSearch({ names: rest ? [rest] : [], number, scan: lastScan });
    } else {
      const m = q.match(/^([a-z0-9]{3,5})\s+(\d+[a-z★]?)$/i);
      cands = m ? await mtgSearch({ setCode: m[1], number: m[2], nameLine: null }) : [];
      if (!cands.length) cands = await mtgSearch({ nameLine: q });
    }
    showCandidates(cands, 'Nichts gefunden.');
  } catch (e) {
    setStatus('Fehler: ' + e.message);
  }
}

// ---------- Trefferliste ----------
let lastCands = [];
// Set-Symbol + Set-Name + Jahr, damit man das Set auf der Karte wiedererkennt
const setLine = (c) => `<div class="setline">${c.setSymbol ? `<img class="sym${c.game === 'mtg' ? ' mtg' : ''}" src="${esc(c.setSymbol)}" alt="" onerror="this.remove()">` : ''}<span>${esc(c.setName)}${c.year ? ` (${esc(c.year)})` : ''}</span></div>`;
const thumb = (c) => (c.image ? `<a href="${esc(c.imageHi || c.image)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(c.image)}" alt=""></a>` : '<div class="noimg"></div>');
function showCandidates(cands, emptyMsg) {
  lastCands = cands;
  setStatus(cands.length ? `${cands.length} Treffer – richtige Karte antippen:` : emptyMsg);
  const foilLabel = state.game === 'mtg' ? 'Foil' : 'Holo';
  $('#results').innerHTML = cands.map((c, i) => `
    <div class="card">
      ${thumb(c)}
      <div class="info">
        <div class="name">${esc(c.name)}</div>
        ${setLine(c)}
        <div class="meta">#${esc(c.number)} ${c.rarity ? '· ' + esc(c.rarity) : ''}</div>
        <div><span class="price">${fmt(c.price)}</span>${c.priceFoil ? ` <span class="meta">· ${foilLabel} ${fmt(c.priceFoil)}</span>` : ''}</div>
        <div class="actions">
          <button class="primary" data-add="${i}">+ Normal</button>
          <button class="btn" data-add="${i}" data-foil="1">+ ${foilLabel}</button>
          <a class="btn" href="${esc(cmUrl(c))}" target="_blank" rel="noopener">Cardmarket ↗</a>
        </div>
      </div>
    </div>`).join('');
  $('#status').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('#results').addEventListener('click', (e) => {
  const b = e.target.closest('[data-add]');
  if (!b) return;
  addCard(lastCands[+b.dataset.add], !!b.dataset.foil);
});

// ---------- Sammlung ----------
const unitPrice = (it) => (it.foil ? it.priceFoil ?? it.price : it.price);

function addCard(c, foil) {
  const ex = state.collection.find((x) => x.apiId === c.apiId && x.game === c.game && !!x.foil === foil);
  if (ex) ex.qty++;
  else {
    const it = { ...c, foil, qty: 1, uid: crypto.randomUUID?.() || String(Date.now() + Math.random()), added: Date.now(), updated: Date.now() };
    it.priceAtAdd = unitPrice(it);
    state.collection.push(it);
  }
  save();
  toast(`${c.name} gespeichert`);
}

function renderCollection() {
  const fg = $('#filterGame').value, sort = $('#sortBy').value, q = $('#collQ').value.trim().toLowerCase();
  let items = state.collection.filter((x) => (fg === 'all' || x.game === fg) && (!q || (x.name + ' ' + x.setName).toLowerCase().includes(q)));
  const val = (x) => (unitPrice(x) || 0) * x.qty;
  if (sort === 'value') items.sort((a, b) => val(b) - val(a));
  else if (sort === 'name') items.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  else items.sort((a, b) => b.added - a.added);

  $('#totalVal').textContent = fmt(items.reduce((s, x) => s + val(x), 0));
  $('#totalCnt').textContent = items.reduce((s, x) => s + x.qty, 0);

  $('#coll').innerHTML = items.length ? items.map((x) => {
    const p = unitPrice(x), d = p != null && x.priceAtAdd != null ? p - x.priceAtAdd : null;
    const delta = d && Math.abs(d) >= 0.01 ? ` <span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${fmt(d)}</span>` : '';
    return `
    <div class="card">
      ${thumb(x)}
      <div class="info">
        <div class="name">${esc(x.name)}${x.foil ? `<span class="chip">${x.game === 'mtg' ? 'Foil' : 'Holo'}</span>` : ''}</div>
        ${setLine(x)}
        <div class="meta">${x.game === 'mtg' ? 'Magic' : 'Pokémon'} · #${esc(x.number)}</div>
        <div><span class="price">${fmt(p)}</span>${delta}${x.qty > 1 ? ` <span class="meta">· gesamt ${fmt((p || 0) * x.qty)}</span>` : ''}</div>
        <div class="actions">
          <span class="qty"><button class="btn" data-qty="-1" data-uid="${x.uid}">−</button>${x.qty}<button class="btn" data-qty="1" data-uid="${x.uid}">+</button></span>
          <a class="btn" href="${esc(cmUrl(x))}" target="_blank" rel="noopener">Cardmarket ↗</a>
          <button class="btn" data-del="${x.uid}">🗑</button>
        </div>
      </div>
    </div>`;
  }).join('') : '<p class="hint">Noch keine Karten. Scannen und "+ Normal" drücken.</p>';
}

$('#coll').addEventListener('click', (e) => {
  const q = e.target.closest('[data-qty]'), d = e.target.closest('[data-del]');
  if (q) {
    const it = state.collection.find((x) => x.uid === q.dataset.uid);
    it.qty = Math.max(1, it.qty + +q.dataset.qty);
  } else if (d) {
    const it = state.collection.find((x) => x.uid === d.dataset.del);
    if (!confirm(`"${it.name}" aus Sammlung löschen?`)) return;
    state.collection = state.collection.filter((x) => x !== it);
  } else return;
  save(); renderCollection();
});

async function refreshPrices() {
  const btn = $('#refreshBtn');
  btn.disabled = true;
  const items = state.collection;
  let ok = 0, fail = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    setStatus(`Aktualisiere ${i + 1}/${items.length}…`, '#collStatus');
    try {
      const n = it.game === 'mtg' ? await mtgDetail(it.apiId) : await pkDetail(it.apiId, it.lang || 'de');
      Object.assign(it, { price: n.price, priceFoil: n.priceFoil, cmId: n.cmId || it.cmId, image: n.image || it.image, imageHi: n.imageHi || it.imageHi, setSymbol: n.setSymbol || it.setSymbol, year: n.year || it.year, updated: Date.now() });
      ok++;
    } catch { fail++; }
  }
  save(); renderCollection();
  setStatus(`Preise aktualisiert: ${ok}${fail ? `, ${fail} fehlgeschlagen` : ''}.`, '#collStatus');
  btn.disabled = false;
}

// ---------- Export / Backup ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportCsv() {
  const dec = (v) => (v == null ? '' : v.toFixed(2).replace('.', ','));
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Spiel', 'Name', 'Set', 'Nummer', 'Holo/Foil', 'Anzahl', 'Preis', 'Gesamt', 'Preis beim Scan', 'Cardmarket']];
  for (const x of state.collection) {
    const p = unitPrice(x);
    rows.push([x.game === 'mtg' ? 'Magic' : 'Pokémon', x.name, x.setName, x.number, x.foil ? 'ja' : 'nein', x.qty, dec(p), dec(p != null ? p * x.qty : null), dec(x.priceAtAdd), cmUrl(x)]);
  }
  download('sammlung.csv', '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n'), 'text/csv');
}
$('#csvBtn').onclick = exportCsv;
$('#backupBtn').onclick = () => download(`kartenscanner-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(state.collection, null, 1), 'application/json');
$('#restoreIn').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data)) throw new Error('kein gültiges Backup');
    if (!confirm(`Backup mit ${data.length} Einträgen laden? Aktuelle Sammlung wird ersetzt.`)) return;
    state.collection = data; save(); toast('Backup geladen');
  } catch (err) { alert('Fehler: ' + err.message); }
  e.target.value = '';
};

// ---------- UI-Verdrahtung ----------
function setView(v) {
  state.view = v;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('on', s.id === 'view-' + v));
  $('header').hidden = v !== 'scan';
  if (v === 'scan') startCamera(); else stopCamera();
  if (v === 'coll') renderCollection();
}
document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));

document.querySelectorAll('#gameSeg button').forEach((b) => (b.onclick = () => {
  state.game = b.dataset.game;
  lastScan = null;
  document.querySelectorAll('#gameSeg button').forEach((x) => x.classList.toggle('on', x === b));
  $('#results').innerHTML = ''; setStatus(''); $('#ocrBox').hidden = true;
}));

$('#scanBtn').onclick = () => {
  const c = grabFrame();
  if (!c) { setStatus('Kamera noch nicht bereit.'); return; }
  scanCanvas(c);
};
$('#fileIn').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const bmp = await createImageBitmap(f);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0);
  e.target.value = '';
  scanCanvas(c);
};
$('#torchBtn').onclick = async () => {
  if (!track) return;
  torchOn = !torchOn;
  await track.applyConstraints({ advanced: [{ torch: torchOn }] }).catch(() => (torchOn = false));
  $('#torchBtn').classList.toggle('on', torchOn);
};
$('#searchForm').onsubmit = (e) => { e.preventDefault(); manualSearch($('#q').value); };
['#filterGame', '#sortBy'].forEach((s) => ($(s).onchange = renderCollection));
$('#collQ').oninput = renderCollection;
$('#refreshBtn').onclick = refreshPrices;

$('#pkLang').value = state.settings.pkLang;
$('#cmLang').value = state.settings.cmLang;
$('#pkLang').onchange = (e) => { state.settings.pkLang = e.target.value; saveSettings(); };
$('#cmLang').onchange = (e) => { state.settings.cmLang = e.target.value; saveSettings(); };

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCamera(); else if (state.view === 'scan') startCamera();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
setView('scan');

// Für Tests in der Konsole
window.__cardscan = { scanCanvas, pkSearch, mtgSearch, manualSearch, pkNames, pkNumber, mtgParseBottom, mtgNameLine, state };
