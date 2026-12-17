#!/usr/bin/env node
// scripts/build-catalog.mjs — construye el catálogo verificado (data/cities/*.json)
// Cada lugar tiene un objetivo explícito (artículo de Wikipedia o entidad de Wikidata).
// El script comprueba que las coordenadas reales caen a < 3 km de las de data/places.js;
// si un objetivo falla, el build termina con error (no se publica nada sin verificar).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { placesDatabase } = require('../data/places.js');
const { normalizeCategory } = require('../services/categories.js');

const OUT_DIR = path.join(__dirname, '..', 'data', 'cities');
const TODAY = new Date().toISOString().slice(0, 10);
const UA = 'TripRecommendatorCatalogBot/1.0 (https://github.com/Nol3/TripRecommendator; catalog builder)';
const MAX_KM_SANITY = 3; // las coordenadas verificadas deben caer cerca de las de la ficha original

// Claves de data/places.js → slug, nombre visible y ciudad en inglés
const CITIES = {
  'madrid':         { slug: 'madrid',        name: 'Madrid',         en: 'Madrid' },
  'barcelona':      { slug: 'barcelona',     name: 'Barcelona',      en: 'Barcelona' },
  'valencia':       { slug: 'valencia',      name: 'Valencia',       en: 'Valencia' },
  'sevilla':        { slug: 'sevilla',       name: 'Sevilla',        en: 'Seville' },
  'granada':        { slug: 'granada',       name: 'Granada',        en: 'Granada' },
  'córdoba':        { slug: 'cordoba',       name: 'Córdoba',        en: 'Córdoba' },
  'toledo':         { slug: 'toledo',        name: 'Toledo',         en: 'Toledo' },
  'bilbao':         { slug: 'bilbao',        name: 'Bilbao',         en: 'Bilbao' },
  'san sebastián':  { slug: 'san-sebastian', name: 'San Sebastián',  en: 'San Sebastián' },
  'málaga':         { slug: 'malaga',        name: 'Málaga',         en: 'Málaga' },
  'paris':          { slug: 'paris',         name: 'París',          en: 'Paris' },
  'london':         { slug: 'london',        name: 'Londres',        en: 'London' },
  'rome':           { slug: 'rome',          name: 'Roma',           en: 'Rome' },
  'tokyo':          { slug: 'tokyo',         name: 'Tokio',          en: 'Tokyo' },
  'new york':       { slug: 'new-york',      name: 'Nueva York',     en: 'New York City' },
  'amsterdam':      { slug: 'amsterdam',     name: 'Ámsterdam',      en: 'Amsterdam' },
  'lisbon':         { slug: 'lisbon',        name: 'Lisboa',         en: 'Lisbon' },
};

// Objetivo verificado por lugar: artículo exacto de Wikipedia o entidad de Wikidata.
// Se eligieron a mano tras revisar los resultados de búsqueda (ver commit de catálogo).
const TARGETS = {
  'madrid|Plaza Mayor': { lang: 'es', title: 'Plaza Mayor de Madrid' },
  'madrid|Museo del Prado': { lang: 'es', title: 'Museo del Prado' },
  'madrid|Parque del Retiro': { lang: 'es', title: 'Parque del Retiro de Madrid' },

  'barcelona|Sagrada Familia': { lang: 'es', title: 'Templo Expiatorio de la Sagrada Familia' },
  'barcelona|Park Güell': { lang: 'es', title: 'Parque Güell' },
  'barcelona|La Rambla': { lang: 'es', title: 'La Rambla' },

  'valencia|Ciudad de las Artes y las Ciencias': { lang: 'es', title: 'Ciudad de las Artes y las Ciencias' },
  'valencia|Catedral de Valencia': { lang: 'es', title: 'Catedral de Santa María (Valencia)' },
  'valencia|Playa de la Malvarrosa': { lang: 'es', title: 'Playa de la Malvarrosa' },

  'sevilla|Catedral de Sevilla': { lang: 'es', title: 'Catedral de Sevilla' },
  'sevilla|Real Alcázar': { lang: 'es', title: 'Real Alcázar de Sevilla' },
  'sevilla|Plaza de España': { lang: 'es', title: 'Plaza de España (Sevilla)' },

  'granada|Alhambra': { lang: 'es', title: 'Alhambra' },
  'granada|Albaicín': { lang: 'es', title: 'Albaicín' },
  'granada|Catedral de Granada': { lang: 'es', title: 'Catedral de Granada' },

  'córdoba|Mezquita-Catedral de Córdoba': { lang: 'es', title: 'Mezquita-catedral de Córdoba' },
  'córdoba|Barrio de la Judería': { lang: 'es', title: 'Judería de Córdoba' },
  'córdoba|Alcázar de los Reyes Cristianos': { lang: 'es', title: 'Alcázar de los Reyes Cristianos' },

  'toledo|Catedral Primada de Toledo': { lang: 'es', title: 'Catedral de Toledo' },
  'toledo|Alcázar de Toledo': { lang: 'es', title: 'Alcázar de Toledo' },
  'toledo|Barrio Judío y Sinagoga del Tránsito': { lang: 'es', title: 'Sinagoga del Tránsito' },

  'bilbao|Museo Guggenheim Bilbao': { lang: 'es', title: 'Museo Guggenheim Bilbao' },
  'bilbao|Casco Viejo de Bilbao': { lang: 'es', title: 'Casco viejo de Bilbao' },
  'bilbao|Mercado de la Ribera': { lang: 'es', title: 'Mercado de la Ribera' },

  'san sebastián|Playa de la Concha': { lang: 'es', title: 'Playa de La Concha (San Sebastián)' },
  'san sebastián|Parte Vieja': { lang: 'es', title: 'Parte Vieja' },
  'san sebastián|Monte Urgull': { lang: 'es', title: 'Monte Urgull' },

  'málaga|Alcazaba de Málaga': { lang: 'es', title: 'Alcazaba de Málaga' },
  'málaga|Museo Picasso Málaga': { lang: 'es', title: 'Museo Picasso Málaga' },
  'málaga|Centro Pompidou Málaga': { lang: 'es', title: 'Centro Pompidou de Málaga' },

  'paris|Torre Eiffel': { lang: 'es', title: 'Torre Eiffel' },
  'paris|Museo del Louvre': { lang: 'es', title: 'Museo del Louvre' },
  'paris|Notre-Dame': { lang: 'es', title: 'Catedral de Notre-Dame de París' },

  'london|Big Ben': { lang: 'es', title: 'Big Ben' },
  'london|British Museum': { lang: 'es', title: 'Museo Británico' },
  'london|Tower Bridge': { lang: 'es', title: 'Puente de la Torre' },

  'rome|Coliseo': { lang: 'es', title: 'Coliseo' },
  'rome|Vaticano': { qid: 'Q237' },
  'rome|Fontana di Trevi': { lang: 'es', title: 'Fontana di Trevi' },

  'tokyo|Templo Senso-ji': { lang: 'es', title: 'Sensō-ji' },
  'tokyo|Shibuya Crossing': { qid: 'Q21083961' },
  'tokyo|Jardines del Palacio Imperial': { qid: 'Q6631907' },

  'new york|Central Park': { lang: 'es', title: 'Central Park' },
  'new york|Estatua de la Libertad': { lang: 'es', title: 'Estatua de la Libertad' },
  'new york|MoMA': { lang: 'es', title: 'MoMA' },

  'amsterdam|Rijksmuseum': { lang: 'es', title: 'Rijksmuseum' },
  'amsterdam|Casa de Ana Frank': { lang: 'es', title: 'Casa de Ana Frank' },
  'amsterdam|Canales de Ámsterdam': { lang: 'es', title: 'Canales de Ámsterdam' },

  'lisbon|Torre de Belém': { lang: 'es', title: 'Torre de Belém' },
  'lisbon|Barrio de Alfama': { lang: 'es', title: 'Alfama' },
  'lisbon|Monasterio de los Jerónimos': { lang: 'es', title: 'Monasterio de los Jerónimos de Belém' },
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const strip = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const km = (a, b) => {
  const R = 6371, d = Math.PI / 180;
  const dLat = (b.lat - a.lat) * d, dLng = (b.lng - a.lng) * d;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

async function getJson(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'es' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await sleep(500 * (i + 1));
    }
  }
  throw lastErr;
}

async function wikipediaPage(lang, title) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', titles: title, redirects: '1',
    prop: 'coordinates|pageimages|extracts|pageprops',
    exintro: '1', explaintext: '1', piprop: 'thumbnail', pithumbsize: '800',
    ppprop: 'wikibase_item', colimit: 'max',
  });
  const data = await getJson(`https://${lang}.wikipedia.org/w/api.php?${params}`);
  const pages = Object.values(data?.query?.pages ?? {});
  if (!pages.length || pages[0].missing !== undefined) throw new Error(`Página no encontrada: ${lang}:${title}`);
  const p = pages[0];
  const c = p.coordinates?.[0];
  return {
    title: p.title,
    lat: c?.lat, lng: c?.lon,
    extract: (p.extract || '').trim(),
    thumb: p.thumbnail?.source,
    qid: p.pageprops?.wikibase_item,
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
  };
}

async function wikidataEntity(qid) {
  const params = new URLSearchParams({
    action: 'wbgetentities', ids: qid, format: 'json',
    props: 'labels|claims|sitelinks', languages: 'es|en', sitefilter: 'eswiki|enwiki',
  });
  const data = await getJson(`https://www.wikidata.org/w/api.php?${params}`);
  const e = data.entities?.[qid];
  if (!e) throw new Error(`Entidad no encontrada: ${qid}`);
  const c = e.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
  return {
    qid,
    label: e.labels?.es?.value || e.labels?.en?.value || qid,
    lat: c?.latitude, lng: c?.longitude,
    eswiki: e.sitelinks?.eswiki?.title,
    enwiki: e.sitelinks?.enwiki?.title,
  };
}

async function wikipediaSummary(lang, title) {
  try {
    const res = await fetch(
      `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      { headers: { 'User-Agent': UA, 'Accept-Language': 'es' }, signal: AbortSignal.timeout(12000) },
    );
    if (!res.ok) return null;
    const d = await res.json();
    return {
      extract: (d.extract || '').trim(),
      thumb: d.thumbnail?.source,
      url: d.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    };
  } catch {
    return null;
  }
}

function cleanExtract(extract) {
  const text = String(extract || '').replace(/\s+/g, ' ').trim();
  if (text.length < 60) return undefined;
  if (text.length <= 320) return text;
  const cut = text.slice(0, 320);
  const lastEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\u00a0'));
  return lastEnd > 120 ? cut.slice(0, lastEnd + 1) : cut.replace(/\s+\S*$/, '') + '…';
}

// ─── Estimaciones editoriales (no son datos verificados) ──────────────
function editorial(place) {
  const s = strip(place.title);
  let indoor = place.category === 'cultura' || place.category === 'gastronomia';
  let effort = 1;
  let minutes = [45, 90];
  let price = 0;

  if (/playa|parque|park|jardin|botanic|monte|retiro|concha|central park/.test(s)) { indoor = false; minutes = [45, 90]; effort = 2; price = 0; }
  if (/museo|museum|prado|louvre|moma|rijks|guggenheim|picasso|pompidou|ana frank|arte moderno/.test(s)) {
    indoor = true; effort = 2; minutes = [90, 150]; price = 1;
    if (/prado|louvre|moma|rijks|guggenheim|picasso|ana frank/.test(s)) price = 2;
  }
  if (/plaza|puente|bridge|fontana|fuente|shibuya|cruce|canal/.test(s)) { indoor = false; minutes = [20, 45]; effort = 1; price = 0; }
  if (/catedral|basilica|iglesia|templo|sinagoga|monasterio|notre/.test(s)) { indoor = true; minutes = [45, 90]; effort = 1; price = 1; }
  if (/torre|tower|mirador|alhambra|alcazar|alcazaba|castillo|coliseo|vaticano/.test(s)) {
    minutes = [60, 120]; effort = 2; price = 1; indoor = /coliseo|vaticano/.test(s);
  }
  if (/barrio|casco|parte vieja|alfama|juderia|albaicin|calles|mercado/.test(s)) { indoor = false; minutes = [60, 120]; effort = 2; price = 0; }
  if (/monte|urgull/.test(s)) { indoor = false; minutes = [60, 90]; effort = 3; price = 0; }

  return { visitMinutes: minutes, effort: Math.min(3, effort), indoor, priceTier: price };
}

async function verifyPlace(place, cityKey) {
  const target = TARGETS[`${cityKey}|${place.title}`];
  if (!target) throw new Error(`Sin objetivo de verificación: ${cityKey}|${place.title}`);

  let page = null;      // página de Wikipedia (ES preferentemente)
  let qid = target.qid || null;
  let coords = null;

  if (target.lang) {
    page = await wikipediaPage(target.lang, target.title);
    if (!qid) qid = page.qid || null;
    if (typeof page.lat === 'number') coords = { lat: page.lat, lng: page.lng };
    if (!coords && qid) {
      const wd = await wikidataEntity(qid);
      if (typeof wd.lat === 'number') coords = { lat: wd.lat, lng: wd.lng };
    }
  }

  if (target.qid) {
    const wd = await wikidataEntity(target.qid);
    coords = typeof wd.lat === 'number' ? { lat: wd.lat, lng: wd.lng } : coords;
    if (wd.eswiki) {
      const sum = await wikipediaSummary('es', wd.eswiki);
      if (sum) {
        page = {
          title: wd.eswiki, extract: sum.extract, thumb: sum.thumb, url: sum.url, qid: target.qid,
          lat: coords?.lat, lng: coords?.lng,
        };
      }
    } else if (wd.enwiki) {
      // Sin artículo en español: la página inglesa solo aporta imagen y URL (no se traduce como historia)
      const sum = await wikipediaSummary('en', wd.enwiki);
      if (sum) {
        page = { title: wd.enwiki, extract: '', thumb: sum.thumb, url: sum.url, qid: target.qid };
      }
    }
  }

  if (!coords) throw new Error(`Sin coordenadas para ${cityKey}|${place.title}`);
  const distanceKm = km(place, coords);
  if (distanceKm > MAX_KM_SANITY) {
    throw new Error(`Coordenadas sospechosas para ${cityKey}|${place.title}: ${(distanceKm).toFixed(1)} km del punto original`);
  }

  // Historia en español: si la página objetivo no era en español, intentar el artículo ES vía Wikidata
  let story = cleanExtract(page?.extract);
  if (target.lang && target.lang !== 'es' && qid) {
    try {
      const wd = await wikidataEntity(qid);
      if (wd.eswiki) {
        const sum = await wikipediaSummary('es', wd.eswiki);
        if (sum) story = cleanExtract(sum.extract);
      }
    } catch { /* sin historia en español */ }
  }

  const pageUrl = page?.url || (qid ? `https://www.wikidata.org/wiki/${qid}` : null);
  const source = page ? 'wikipedia' : 'wikidata';

  return {
    id: qid ? `wd:${qid}` : `wp:${target.lang}:${page.title}`,
    lat: coords.lat,
    lng: coords.lng,
    source,
    url: pageUrl,
    story,
    image: page?.thumb ? { url: page.thumb, credit: 'Wikimedia Commons / Wikipedia', sourceUrl: pageUrl } : undefined,
    distanceKm,
  };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const jobs = [];
  for (const [key, places] of Object.entries(placesDatabase)) {
    if (!CITIES[key]) throw new Error(`Ciudad sin metadatos en CITIES: ${key}`);
    for (const place of places) jobs.push({ key, place });
  }
  console.log(`🔎 Verificando ${jobs.length} lugares de ${Object.keys(placesDatabase).length} ciudades...`);

  const verified = await mapLimit(jobs, 3, async ({ key, place }) => {
    try {
      const v = await verifyPlace(place, key);
      return { key, place, v };
    } catch (err) {
      return { key, place, error: err.message };
    }
  });

  const cityMap = new Map();
  const unresolved = [];
  for (const { key, place, v, error } of verified) {
    const city = CITIES[key];
    if (!cityMap.has(key)) {
      cityMap.set(key, { cityId: city.slug, name: city.name, catalogVersion: TODAY, places: [] });
    }
    if (!v) {
      unresolved.push({ city: key, title: place.title, error });
      console.warn(`  ⚠️  SIN VERIFICAR: ${key} / ${place.title} — ${error}`);
      continue;
    }
    const cat = normalizeCategory(place.category) || 'cultura';
    const whyVisit = place.description.trim().replace(/\.?$/, '.');
    const est = editorial(place);
    const entry = {
      id: v.id,
      name: place.title,
      cityId: city.slug,
      category: cat,
      tier: 'iconico',
      whyVisit,
      lat: +v.lat.toFixed(6),
      lng: +v.lng.toFixed(6),
      visitMinutes: est.visitMinutes,
      effort: est.effort,
      indoor: est.indoor,
      stepFree: null,
      priceTier: est.priceTier,
      verified: { source: v.source, url: v.url, checkedAt: TODAY },
    };
    if (v.story) entry.story = v.story;
    if (v.image) entry.image = v.image;
    cityMap.get(key).places.push({ ...entry, _distanceKm: v.distanceKm });
    console.log(`  ✅ ${key} / ${place.title} → ${v.id} (${(v.distanceKm * 1000).toFixed(0)} m${v.story ? ', historia' : ''}${v.image ? ', foto' : ''})`);
  }

  for (const [key, city] of cityMap) {
    const slug = CITIES[key].slug;
    const places = city.places.map(({ _distanceKm, ...p }) => p);
    const center = {
      lat: +(places.reduce((s, p) => s + p.lat, 0) / places.length).toFixed(6),
      lng: +(places.reduce((s, p) => s + p.lng, 0) / places.length).toFixed(6),
    };
    const payload = { cityId: slug, name: city.name, center, catalogVersion: TODAY, places };
    fs.writeFileSync(path.join(OUT_DIR, `${slug}.json`), JSON.stringify(payload, null, 2) + '\n');
  }

  const slugs = Object.values(CITIES).map(c => c.slug).filter(s => fs.existsSync(path.join(OUT_DIR, `${s}.json`)));
  const indexJs = `// GENERADO por scripts/build-catalog.mjs — no editar a mano.\n` +
    `// Los require estáticos permiten que el bundler de Vercel incluya cada JSON.\n` +
    `module.exports = {\n` +
    `  version: ${JSON.stringify(TODAY)},\n` +
    `  cities: {\n` +
    slugs.map(s => `    ${JSON.stringify(s)}: require('./${s}.json')`).join(',\n') + `\n  },\n};\n`;
  fs.writeFileSync(path.join(OUT_DIR, 'index.js'), indexJs);
  fs.writeFileSync(path.join(OUT_DIR, '_unresolved.json'), JSON.stringify(unresolved, null, 2) + '\n');

  const ok = verified.filter(v => v.v);
  console.log(`\n📦 ${ok.length}/${jobs.length} verificados · ${ok.filter(v => v.v.story).length} con historia · ${ok.filter(v => v.v.image).length} con imagen · ${unresolved.length} sin verificar`);
  if (unresolved.length) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
