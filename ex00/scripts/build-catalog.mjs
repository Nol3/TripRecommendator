#!/usr/bin/env node
// scripts/build-catalog.mjs — construye el catálogo verificado (data/cities/*.json)
//
// · 17 ciudades originales: 3 lugares cada una con objetivo explícito (Wikipedia/Wikidata)
//   definido a mano en TARGETS, más 2 lugares de nicho descubiertos y verificados.
// · 23 ciudades nuevas: 3 lugares principales + 2 de nicho, descubiertos vía Wikidata
//   (coordenadas reales + artículo de Wikipedia en español) y enriquecidos conWikivoyage.
// · Señales locales: se extraen de los listados de Wikivoyage en español (con enlace),
//   emparejando por Wikidata QID o por nombre exacto.
// · "Conecta con": los 3 lugares del catálogo más cercanos (≤15 min andando estimados).
//
// Regla: nada entra al catálogo sin coordenadas reales, artículo verificable y fuente.
// Si una ciudad no alcanza los 5 lugares, el build termina con error.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { placesDatabase } = require('../data/places.js');
const { normalizeCategory } = require('../services/categories.js');

const OUT_DIR = process.env.CATALOG_OUT || path.join(__dirname, '..', 'data', 'cities');
const CACHE_DIR = process.env.CATALOG_CACHE_DIR || null;
const ONLY = (process.env.CATALOG_ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
const TODAY = new Date().toISOString().slice(0, 10);
const UA = 'TripRecommendatorCatalogBot/1.0 (https://github.com/Nol3/TripRecommendator; catalog builder)';
const MAX_KM_SANITY = 3;        // ficha original → coordenadas verificadas
const RADIUS_KM = 10;           // radio de búsqueda de POIs alrededor del centro
const SPARQL_LIMIT = 140;
const PLACES_PER_CITY = 5;      // 3 principales + 2 nichos

// ─── Ciudades originales (data/places.js) ─────────────────────────────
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

// ─── Ciudades nuevas (QID verificado con wbsearchentities) ────────────
const NEW_CITIES = [
  { slug: 'oporto',        name: 'Oporto',              qid: 'Q36433',  wv: 'Oporto' },
  { slug: 'florencia',     name: 'Florencia',           qid: 'Q2044',   wv: 'Florencia' },
  { slug: 'venecia',       name: 'Venecia',             qid: 'Q641',    wv: 'Venecia' },
  { slug: 'berlin',        name: 'Berlín',              qid: 'Q64',     wv: 'Berlín' },
  { slug: 'praga',         name: 'Praga',               qid: 'Q1085',   wv: 'Praga' },
  { slug: 'viena',         name: 'Viena',               qid: 'Q1741',   wv: 'Viena' },
  { slug: 'atenas',        name: 'Atenas',              qid: 'Q1524',   wv: 'Atenas' },
  { slug: 'budapest',      name: 'Budapest',            qid: 'Q1781',   wv: 'Budapest' },
  { slug: 'copenhague',    name: 'Copenhague',          qid: 'Q1748',   wv: 'Copenhague' },
  { slug: 'dublin',        name: 'Dublín',              qid: 'Q1761',   wv: 'Dublín' },
  { slug: 'napoles',       name: 'Nápoles',             qid: 'Q2634',   wv: 'Nápoles' },
  { slug: 'milan',         name: 'Milán',               qid: 'Q490',    wv: 'Milán' },
  { slug: 'estambul',      name: 'Estambul',            qid: 'Q406',    wv: 'Estambul' },
  { slug: 'marrakech',     name: 'Marrakech',           qid: 'Q101625', wv: 'Marrakech' },
  { slug: 'bangkok',       name: 'Bangkok',             qid: 'Q1861',   wv: 'Bangkok' },
  { slug: 'singapur',      name: 'Singapur',            qid: 'Q334',    wv: 'Singapur' },
  { slug: 'ciudad-de-mexico', name: 'Ciudad de México', qid: 'Q1489',   wv: 'Ciudad de México' },
  { slug: 'buenos-aires',  name: 'Buenos Aires',        qid: 'Q1486',   wv: 'Buenos Aires' },
  { slug: 'rio-de-janeiro', name: 'Río de Janeiro',     qid: 'Q8678',   wv: 'Río de Janeiro' },
  { slug: 'sidney',        name: 'Sídney',              qid: 'Q3130',   wv: 'Sídney' },
  { slug: 'san-francisco', name: 'San Francisco',       qid: 'Q62',     wv: 'San Francisco' },
  { slug: 'zaragoza',      name: 'Zaragoza',            qid: 'Q10305',  wv: 'Zaragoza' },
  { slug: 'santiago-de-compostela', name: 'Santiago de Compostela', qid: 'Q14314', wv: 'Santiago de Compostela' },
  // Ampliación (11 ciudades españolas verificadas: QID + página en Wikivoyage ES)
  { slug: 'segovia', name: 'Segovia', qid: 'Q15684', wv: 'Segovia' },
  { slug: 'salamanca', name: 'Salamanca', qid: 'Q15695', wv: 'Salamanca' },
  { slug: 'cuenca', name: 'Cuenca', qid: 'Q15098', wv: 'Cuenca' },
  { slug: 'cadiz', name: 'Cádiz', qid: 'Q15682', wv: 'Cádiz' },
  { slug: 'alicante', name: 'Alicante', qid: 'Q11959', wv: 'Alicante' },
  { slug: 'palma-de-mallorca', name: 'Palma de Mallorca', qid: 'Q8826', wv: 'Palma de Mallorca' },
  { slug: 'caceres', name: 'Cáceres', qid: 'Q15678', wv: 'Cáceres' },
  { slug: 'san-cristobal-de-la-laguna', name: 'San Cristóbal de La Laguna', qid: 'Q54898', wv: 'San Cristóbal de La Laguna' },
  { slug: 'ronda', name: 'Ronda', qid: 'Q13153', wv: 'Ronda' },
  { slug: 'tarragona', name: 'Tarragona', qid: 'Q15088', wv: 'Tarragona' },
  { slug: 'merida', name: 'Mérida', qid: 'Q14323', wv: 'Mérida (España)' },
];

// Objetivo verificado por lugar original (elegido a mano tras revisar búsquedas)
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

// Principales elegidos a mano para ciudades donde la selección automática no acertaba.
// Se enriquecen primero y el resto de huecos se rellena por relevancia (sitelinks).
const MAIN_QIDS = {
  atenas: ['Q131013', 'Q10288', 'Q421084'],
  bangkok: ['Q873769', 'Q1059910', 'Q724970'],
  budapest: ['Q648716'],
  'ciudad-de-mexico': ['Q1139081'],
  copenhague: ['Q110289', 'Q943946'],
  dublin: ['Q258464', 'Q261012'],
  estambul: ['Q170495'],
  milan: ['Q51112'],
  napoles: ['Q781219', 'Q637248'],
  'rio-de-janeiro': ['Q210722'],
  praga: ['Q193369', 'Q204871', 'Q729370'],
  'san-francisco': ['Q131354', 'Q1324280'],
  'santiago-de-compostela': ['Q205136', 'Q24023256', 'Q155443'],
  singapur: ['Q630135', 'Q3046409'],
  viena: ['Q131330', 'Q5943'],
  zaragoza: ['Q810684', 'Q1354033', 'Q2196869'],
  // Ampliación española: principales curados donde la automática fallaba
  caceres: ['Q6079690', 'Q5666264', 'Q2942653'],            // Plaza Mayor, Palacio Golfines, Concatedral
  'palma-de-mallorca': ['Q261707', 'Q1298819', 'Q3176377'], // Bellver, Catedral, Almudaina
  ronda: ['Q97633149', 'Q2004707', 'Q6058120'],             // Plaza de Toros, Puente Nuevo, Palacio Mondragón
  'san-cristobal-de-la-laguna': ['Q34562', 'Q1024943', 'Q6080385'], // Catedral, Concepción, Plaza del Adelantado
  segovia: ['Q244947', 'Q557337', 'Q1499912'],              // Acueducto, Alcázar, Catedral
};

// Nichos elegidos a mano cuando la selección automática no daba una buena joya local
const NICHE_QIDS = {
  oporto: ['Q1371109'],                 // Palacio de la Bolsa
  tokyo: ['Q746216'],                   // Parque Ueno
  'new-york': ['Q843869', 'Q11290'],    // High Line, Grand Central Terminal
  bangkok: ['Q2916351'],                // Jim Thompson House
};

// ─── Utilidades básicas ───────────────────────────────────────────────
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const strip = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const km = (a, b) => {
  const R = 6371, d = Math.PI / 180;
  const dLat = (b.lat - a.lat) * d, dLng = (b.lng - a.lng) * d;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const round6 = (n) => +Number(n).toFixed(6);
const normName = (s) => strip(s).replace(/[^a-z0-9]+/g, ' ').trim();

// ─── HTTP con caché opcional (CATALOG_CACHE_DIR) ──────────────────────
async function fetchText(url, opts = {}) {
  const key = createHash('sha1').update(url + '|' + (opts.body || '')).digest('hex');
  const file = CACHE_DIR ? path.join(CACHE_DIR, key + '.txt') : null;
  if (file && fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  const res = await fetch(url, {
    ...opts,
    headers: { 'User-Agent': UA, 'Accept-Language': 'es', ...(opts.headers || {}) },
    signal: AbortSignal.timeout(opts.timeout || 20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 100)}`);
  const text = await res.text();
  if (file) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(file, text);
  }
  return text;
}

async function getJson(url, opts = {}, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      return JSON.parse(await fetchText(url, opts));
    } catch (err) {
      lastErr = err;
      await sleep(900 * (i + 1));
    }
  }
  throw lastErr;
}

// ─── Wikidata / Wikipedia ─────────────────────────────────────────────
const labelCache = new Map();
async function wdLabels(qids) {
  const missing = [...new Set(qids)].filter(q => q && !labelCache.has(q));
  for (let i = 0; i < missing.length; i += 45) {
    const chunk = missing.slice(i, i + 45);
    const params = new URLSearchParams({
      action: 'wbgetentities', ids: chunk.join('|'), format: 'json',
      props: 'labels', languages: 'es|en',
    });
    const data = await getJson(`https://www.wikidata.org/w/api.php?${params}`);
    for (const q of chunk) {
      const e = data?.entities?.[q];
      labelCache.set(q, e?.labels?.es?.value || e?.labels?.en?.value || q);
    }
  }
  return new Map([...labelCache].filter(([q]) => qids.includes(q) || labelCache.has(q)));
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

async function wikipediaSummary(lang, title) {
  try {
    const d = await getJson(
      `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      {}, 2,
    );
    return {
      extract: (d.extract || '').trim(),
      thumb: d.thumbnail?.source,
      url: d.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    };
  } catch {
    return null;
  }
}

// ─── Wikivoyage en español: listados para localSignals ────────────────
async function wvPage(title) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', prop: 'revisions', rvprop: 'content', rvslots: 'main',
    titles: title, redirects: '1',
  });
  try {
    const d = await getJson(`https://es.wikivoyage.org/w/api.php?${params}`, {}, 2);
    const pg = Object.values(d?.query?.pages ?? {})[0];
    if (!pg || pg.missing !== undefined) return null;
    const text = pg.revisions?.[0]?.slots?.main?.['*'] || '';
    return text ? { title: pg.title, text } : null;
  } catch {
    return null;
  }
}

async function wvResolve(title) {
  const direct = await wvPage(title);
  if (direct) return direct;
  try {
    const params = new URLSearchParams({ action: 'query', format: 'json', list: 'search', srsearch: title, srlimit: '1' });
    const d = await getJson(`https://es.wikivoyage.org/w/api.php?${params}`, {}, 2);
    const hit = d?.query?.search?.[0]?.title;
    return hit ? await wvPage(hit) : null;
  } catch {
    return null;
  }
}

function cleanWiki(s) {
  let t = String(s ?? '');
  t = t.replace(/<ref[^>]*\/>/g, ' ').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, ' ');
  for (let i = 0; i < 3; i++) t = t.replace(/\{\{[^{}]*\}\}/g, ' ');
  t = t.replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1');
  t = t.replace(/\[https?:\/\/[^\s\]]+\s*([^\]]*)\]/g, '$1');
  t = t.replace(/'''?/g, '').replace(/<[^>]+>/g, ' ');
  t = t.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
  return t.replace(/\s+/g, ' ').trim().replace(/^[.:;,\-–—\s]+/, '').replace(/[.:;,\s]+$/, '');
}

// Divide el interior de una plantilla por "|" de primer nivel (respeta [[...]] y {{...}})
function splitTopLevel(inner) {
  const parts = [];
  let cur = '', link = 0, brace = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '[' && inner[i + 1] === '[') { link++; cur += '[['; i++; continue; }
    if (ch === ']' && inner[i + 1] === ']' && link > 0) { link--; cur += ']]'; i++; continue; }
    if (ch === '{' && inner[i + 1] === '{') { brace++; cur += '{{'; i++; continue; }
    if (ch === '}' && inner[i + 1] === '}' && brace > 0) { brace--; cur += '}}'; i++; continue; }
    if (ch === '|' && link === 0 && brace === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

function extractTemplates(text) {
  const out = [];
  let i = 0;
  while (i < text.length - 1) {
    const start = text.indexOf('{{', i);
    if (start === -1) break;
    let depth = 0, j = start;
    for (; j < text.length - 1; j++) {
      if (text[j] === '{' && text[j + 1] === '{') { depth++; j++; }
      else if (text[j] === '}' && text[j + 1] === '}') { depth--; j++; if (depth === 0) break; }
    }
    if (depth !== 0) break;
    out.push(text.slice(start, j + 1));
    i = j + 1;
  }
  return out;
}

const WV_LISTING_NAMES = new Set(['ver', 'see', 'hacer', 'do', 'comer', 'eat', 'beber', 'drink', 'comprar', 'buy', 'listado', 'listing']);

// Una cita debe leerse sola: si el listado empieza en minúscula, se le antepone el
// nombre del lugar («Rijksmuseum: una visita obligada…»); si es una continuación sin
// sujeto («que…», «y…»), se descarta. Así ninguna tarjeta enseña fragmentos rotos.
const SIGNAL_CONNECTOR_RE = /^(que|y|donde|cuando|mientras|tras|pero|aunque|también|además)\b/i;
function normalizeSignalText(name, desc) {
  if (!desc) return null;
  if (/^[A-ZÁÉÍÓÚÜÑ0-9¿¡«"']/.test(desc)) return desc;
  if (SIGNAL_CONNECTOR_RE.test(desc)) return null;
  return name ? `${name}: ${desc}` : null;
}

function parseWvEntries(text) {
  const byQid = new Map();
  const entries = [];
  for (const tpl of extractTemplates(text)) {
    const inner = tpl.slice(2, -2);
    const parts = splitTopLevel(inner);
    const name = (parts[0] || '').trim().toLowerCase();
    if (!WV_LISTING_NAMES.has(name)) continue;
    const fields = {};
    for (const part of parts.slice(1)) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      fields[part.slice(0, idx).trim().toLowerCase()] = part.slice(idx + 1).trim();
    }
    const qm = (fields.wikidata || '').match(/Q\d+/);
    const nm = cleanWiki(fields.nombre || fields.name || '');
    const desc = cleanWiki(fields.descripción || fields.descripcion || fields.description || fields.contenido || fields.texto || fields.content || '');
    const norm = normalizeSignalText(nm, desc);
    if (!norm || norm.length < 40) continue;
    const textDesc = norm.length > 260 ? norm.slice(0, 257).replace(/\s+\S*$/, '') + '…' : norm;
    const entry = {
      qid: qm ? qm[0] : null,
      name: nm,
      desc: textDesc,
    };
    if (entry.qid) {
      const prev = byQid.get(entry.qid);
      if (!prev || entry.desc.length > prev.length) byQid.set(entry.qid, entry.desc);
    }
    entries.push(entry);
  }
  for (const line of text.split('\n')) {
    const m = line.match(/^\*\s*'''(.+?)'''\s*(.*)$/);
    if (!m) continue;
    const name = cleanWiki(m[1]);
    const desc = cleanWiki(m[2]);
    const norm = normalizeSignalText(name, desc);
    if (!name || !norm || norm.length < 40) continue;
    entries.push({ qid: null, name, desc: norm.length > 260 ? norm.slice(0, 257).replace(/\s+\S*$/, '') + '…' : norm });
  }
  return { byQid, entries };
}

async function getWvIndex(title, name) {
  const page = await wvResolve(title || name) || (title !== name ? await wvResolve(name) : null);
  if (!page) return { title: null, url: null, byQid: new Map(), entries: [] };
  const parsed = parseWvEntries(page.text);
  return {
    title: page.title,
    url: `https://es.wikivoyage.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    ...parsed,
  };
}

const NAME_STOP = new Set(['de', 'la', 'el', 'del', 'los', 'las', 'y', 'en', 'the', 'of', 'in', 'and', 'san', 'santa']);
function nameScore(a, b) {
  const na = normName(a), nb = normName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length >= 6 && nb.length >= 6 && (na.includes(nb) || nb.includes(na))) return 0.92;
  const A = new Set(normName(a).split(' ').filter(t => t.length > 2 && !NAME_STOP.has(t)));
  const B = new Set(normName(b).split(' ').filter(t => t.length > 2 && !NAME_STOP.has(t)));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

function findWvSignal(item, wv) {
  if (wv.byQid.has(item.qid)) return { text: wv.byQid.get(item.qid), matchedBy: 'qid' };
  let best = null;
  for (const e of wv.entries) {
    if (!e.name) continue;
    const sc = nameScore(item.label, e.name);
    if (sc >= 0.8 && (!best || sc > best.sc || (sc === best.sc && e.desc.length > best.e.desc.length))) {
      best = { sc, e };
    }
  }
  return best ? { text: best.e.desc, matchedBy: 'name' } : null;
}

// ─── Contenido a partir de extractos reales ───────────────────────────
function cleanExtract(extract, maxLen = 320) {
  const text = String(extract || '').replace(/\s+/g, ' ').trim();
  if (text.length < 60) return undefined;
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen);
  const lastEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\u00a0'));
  return lastEnd > maxLen * 0.4 ? cut.slice(0, lastEnd + 1) : cut.replace(/\s+\S*$/, '') + '…';
}

function trimAtWord(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(' ')) + '…';
}

// whyVisit = primera frase del artículo (sin paréntesis de pronunciación); story = resto
function leadFromExtract(extract) {
  const text = String(extract || '').replace(/\s+/g, ' ').trim();
  if (text.length < 60) return null;
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ0-9«"'])/);
  let why = (sentences[0] || text).replace(/\s*\([^)]{3,}\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  why = trimAtWord(why, 190);
  if (why.length < 25) why = trimAtWord(text, 190);
  if (why.length < 25) return null;
  const rest = sentences.slice(1).join(' ').replace(/\s+/g, ' ').trim();
  // La historia es el resto del artículo (no se repite la primera frase); si no hay resto suficiente, no hay historia
  const story = rest.length >= 80 ? (rest.length > 320 ? trimAtWord(rest, 320) : rest) : undefined;
  return { whyVisit: why, story };
}

// ─── Estimaciones editoriales (no son datos verificados) ──────────────
function editorial(place) {
  const s = strip(place.title || place.name);
  let indoor = place.category === 'cultura' || place.category === 'gastronomia';
  let effort = 1;
  let minutes = [45, 90];
  let price = 0;

  if (/playa|playa|parque|park|jardin|garden|botanic|monte|retiro|concha|central park|beach/.test(s)) { indoor = false; minutes = [45, 90]; effort = 2; price = 0; }
  if (/museo|museum|prado|louvre|moma|rijks|guggenheim|picasso|pompidou|ana frank|arte moderno|galer|gallery|uffizi/.test(s)) {
    indoor = true; effort = 2; minutes = [90, 150]; price = 1;
    if (/prado|louvre|moma|rijks|guggenheim|picasso|ana frank|uffizi/.test(s)) price = 2;
  }
  if (/plaza|square|puente|bridge|fontana|fuente|shibuya|cruce|canal|mercado|market/.test(s)) { indoor = false; minutes = [20, 45]; effort = 1; price = 0; }
  if (/catedral|cathedral|basilica|iglesia|church|templo|temple|sinagoga|sinagogue|monaster|monasterio|convent|convento|notre|mezquita|mosque/.test(s)) { indoor = true; minutes = [45, 90]; effort = 1; price = 1; }
  if (/torre|tower|mirador|viewpoint|alhambra|alcazar|alcazaba|castillo|castle|palacio|palace|coliseo|vaticano|monument|monumento/.test(s)) {
    minutes = [60, 120]; effort = 2; price = 1; indoor = /coliseo|vaticano|palacio|palace/.test(s);
  }
  if (/barrio|casco|parte vieja|alfama|juderia|albaicin|calles|quarter/.test(s)) { indoor = false; minutes = [60, 120]; effort = 2; price = 0; }
  if (/monte|urgull|colina|hill/.test(s)) { indoor = false; minutes = [60, 90]; effort = 3; price = 0; }
  if (/teatro|theatre|opera|ópera|sala de conciertos|auditorio/.test(s)) { indoor = true; minutes = [90, 120]; effort = 1; price = 1; }

  return { visitMinutes: minutes, effort: Math.min(3, effort), indoor, priceTier: price };
}

// ─── Clasificación de POIs de Wikidata ────────────────────────────────
const SLOT_RULES = [
  { slot: 'cultura', re: /museum|museo|galer|gallery|teatro|theatre|sala de conciertos|concert hall|librer|bookstore|library|biblioteca|opera|ópera|auditorio/ },
  { slot: 'patrimonio', re: /iglesia|church|catedral|cathedral|basílica|basilica|capilla|chapel|monaster|convent|convento|abad|abbey|sinagoga|synagogue|mezquita|mosque|templo|temple|santuario|shrine|jinja|sintoíst|sintoist|\bwat\b|pagoda|estupa|stupa|monument|monumento|palacio|palace|castillo|castle|fortaleza|fort\b|torre|tower|puerta|gate|arco de triunfo|triumphal arch|arco conmemorativo|acueducto|aqueduct|ruinas|ruins|archaeolog|yacimiento|anfiteatro|amphith|coliseo|muro|\bwall\b/ },
  { slot: 'espacio', re: /parque|park|jardín|jardin|garden|playa|beach|mirador|viewpoint|plaza|square|puente|bridge|mercado|market|zoológico|zoo|acuario|aquarium/ },
];
const DENY_RE = /universidad|university|estación|station|\bmetro\b|estadio|stadium|fregues|parroquia|parish|distrito|district|\bbarrio\b|neighborhood|\bcalle\b|\bstreet\b|avenida|empresa|company|hospital|escuela|school|aeropuerto|airport|circuito|municipio|gran ciudad|^ciudad\b|equipo|club deportivo|rascacielos|skyscraper|edificio residencial|residencial|hotel|casino|resort|bolsa de valores|mercado de valores|stock exchange|compañía de teatro|theatre company|accidente|desastre|incendio|explosión|explosion|atentado|masacre|\bguerra\b|\bbatalla\b|epidemia|pandemia|protesta|manifestación|parlament|legislatur|cámara legislativa|cámara alta|cámara baja|dáil|dail|asamblea nacional|consejo de los helenos|organismo público|institución política|partido político/;
const NAT_RE = /parque|park|jardín|jardin|garden|playa|beach|mirador|viewpoint|naturaleza|nature|reserva|reserve/;
const GASTRO_RE = /mercado|market|hall gastron/;
const OCIO_RE = /zoo|acuario|aquarium|parque de atracciones|amusement/;

function slotsFor(classLabels) {
  const joined = classLabels.join(' | ');
  const slots = [];
  for (const { slot, re } of SLOT_RULES) if (re.test(joined)) slots.push(slot);
  return slots;
}
function categoryFor(it) {
  const joined = it.classLabels.join(' | ');
  if (GASTRO_RE.test(joined)) return 'gastronomia';
  if (it.slots.includes('cultura')) return 'cultura';
  if (it.slots.includes('patrimonio')) return 'historia';
  if (NAT_RE.test(joined)) return 'naturaleza';
  if (OCIO_RE.test(joined)) return 'ocio';
  return 'cultura';
}

// ─── Descubrimiento de POIs (Wikidata SPARQL alrededor del centro) ────
async function sparqlAround(lat, lng) {
  const q = `SELECT ?item ?itemLabel ?sitelinks ?coord ?eswiki (GROUP_CONCAT(DISTINCT ?class; separator=" ") AS ?classes) WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:center "Point(${lng} ${lat})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "${RADIUS_KM}" .
  }
  ?item wikibase:sitelinks ?sitelinks ; wdt:P31 ?class .
  FILTER(?sitelinks >= 3)
  OPTIONAL { ?eswiki schema:about ?item ; schema:isPartOf <https://es.wikipedia.org/> . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". ?item rdfs:label ?itemLabel. }
}
GROUP BY ?item ?itemLabel ?sitelinks ?coord ?eswiki
ORDER BY DESC(?sitelinks)
LIMIT ${SPARQL_LIMIT}`;
  const url = 'https://query.wikidata.org/sparql?' + new URLSearchParams({ query: q, format: 'json' });
  const data = await getJson(url, { headers: { Accept: 'application/sparql-results+json' }, timeout: 60000 }, 3);
  return data?.results?.bindings || [];
}

function titleFromWikiUrl(url) {
  if (!url) return null;
  try {
    const seg = url.split('/wiki/')[1];
    return seg ? decodeURIComponent(seg).replace(/_/g, ' ') : null;
  } catch {
    return null;
  }
}

async function itemByQid(qid) {
  const params = new URLSearchParams({
    action: 'wbgetentities', ids: qid, format: 'json',
    props: 'labels|claims|sitelinks', languages: 'es|en', sitefilter: 'eswiki|enwiki',
  });
  const data = await getJson(`https://www.wikidata.org/w/api.php?${params}`);
  const e = data.entities?.[qid];
  if (!e) return null;
  const c = e.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
  if (!c) return null;
  const classes = (e.claims?.P31 || []).map(cl => cl?.mainsnak?.datavalue?.value?.id).filter(Boolean);
  const labels = await wdLabels(classes);
  const it = {
    qid,
    label: e.labels?.es?.value || e.labels?.en?.value || qid,
    lat: c.latitude, lng: c.longitude, sl: 0,
    eswiki: e.sitelinks?.eswiki?.title || null,
    classes, classLabels: classes.map(x => labels.get(x) || x),
  };
  it.slots = slotsFor(it.classLabels);
  it.blocked = false;
  it.cat = categoryFor(it);
  it.distKm = 0;
  it.wv = null;
  return it;
}

async function discoverPool({ center, wvTitle, name, cityQid = null }) {
  const rows = await sparqlAround(center.lat, center.lng);
  const items = [];
  const seen = new Set();
  for (const r of rows) {
    const qid = r.item?.value?.split('/').pop();
    if (!qid || seen.has(qid)) continue;
    seen.add(qid);
    const coords = (r.coord?.value || '').replace('Point(', '').replace(')', '').split(' ');
    const lng = parseFloat(coords[0]), lat = parseFloat(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    items.push({
      qid,
      label: r.itemLabel?.value || qid,
      lat, lng,
      sl: parseInt(r.sitelinks?.value || '0', 10) || 0,
      eswiki: titleFromWikiUrl(r.eswiki?.value),
      classes: (r.classes?.value || '').split(' ').map(u => u.split('/').pop()).filter(Boolean),
    });
  }
  const labels = await wdLabels([...new Set(items.flatMap(i => i.classes))]);
  const wv = await getWvIndex(wvTitle, name);
  for (const it of items) {
    it.classLabels = it.classes.map(c => labels.get(c) || c);
    it.slots = slotsFor(it.classLabels);
    const joined = it.classLabels.join(' | ');
    it.blocked = DENY_RE.test(joined);
    it.cat = categoryFor(it);
    it.distKm = km(center, it);
    it.wv = findWvSignal(it, wv);
    it.usable = Boolean(it.eswiki)
      && it.distKm <= RADIUS_KM
      && it.qid !== cityQid
      && it.slots.length > 0
      && !it.blocked
      && it.label.length >= 4
      && !/^anexo:|^lista de/i.test(it.label);
  }
  return { items, pool: items.filter(i => i.usable).sort((a, b) => b.sl - a.sl), wv };
}

const OUTDOOR_CLASS_RE = /plaza|square|puente|bridge|parque|park|jardín|jardin|garden|playa|beach|mirador|viewpoint|\bmuro\b|\bwall\b/;

function buildEntryFromItem(it, cityId, tier, wv, sum) {
  const lead = leadFromExtract(sum.extract);
  if (!lead) return null;
  const est = editorial({ title: it.label, category: it.cat });
  const joinedClasses = it.classLabels.join(' | ');
  if (OUTDOOR_CLASS_RE.test(joinedClasses)) est.indoor = false;
  if (/plaza|square|puente|bridge/.test(joinedClasses)) { est.visitMinutes = [20, 45]; est.effort = 1; }
  const url = sum.url || `https://es.wikipedia.org/wiki/${encodeURIComponent(it.eswiki.replace(/ /g, '_'))}`;
  const entry = {
    id: `wd:${it.qid}`,
    name: it.label,
    cityId,
    category: it.cat,
    tier,
    whyVisit: lead.whyVisit,
    lat: round6(it.lat),
    lng: round6(it.lng),
    visitMinutes: est.visitMinutes,
    effort: est.effort,
    indoor: est.indoor,
    stepFree: null,
    priceTier: est.priceTier,
    verified: { source: 'wikipedia', url, checkedAt: TODAY },
  };
  if (lead.story) entry.story = lead.story;
  if (sum.thumb) entry.image = { url: sum.thumb, credit: 'Wikimedia Commons / Wikipedia', sourceUrl: url };
  if (it.wv) {
    entry.localSignals = [{
      text: it.wv.text,
      source: { source: 'wikivoyage', url: wv.url, checkedAt: TODAY },
    }];
  }
  return entry;
}

async function tryEnrich(it, cityId, tier, wv, taken) {
  if (taken.ids.has(it.qid) || taken.names.has(normName(it.label))) return null;
  const sum = await wikipediaSummary('es', it.eswiki);
  if (!sum || !sum.extract || sum.extract.length < 60) return null;
  const entry = buildEntryFromItem(it, cityId, tier, wv, sum);
  if (!entry) return null;
  taken.ids.add(it.qid);
  taken.names.add(normName(it.label));
  return entry;
}

// Elige y enriquece hasta 3 principales (uno por slot) y 2 nichos
async function pickDiscovered(pool, wv, cityId, { mainSlots = 3, nicheCount = 2, taken = { ids: new Set(), names: new Set() } }) {
  const picked = { main: [], niches: [] };
  const mainItems = [];

  for (const slot of ['cultura', 'patrimonio', 'espacio'].slice(0, mainSlots)) {
    const candidates = pool.filter(i => i.slots.includes(slot) && !mainItems.includes(i));
    for (const it of candidates) {
      const entry = await tryEnrich(it, cityId, 'popular', wv, taken);
      if (entry) { mainItems.push(it); picked.main.push({ entry, sl: it.sl }); break; }
    }
  }
  // relleno si algún slot no encontró candidato enriquecible
  for (const it of pool) {
    if (picked.main.length >= mainSlots) break;
    if (mainItems.includes(it)) continue;
    const entry = await tryEnrich(it, cityId, 'popular', wv, taken);
    if (entry) { mainItems.push(it); picked.main.push({ entry, sl: it.sl }); }
  }
  picked.main.sort((a, b) => b.sl - a.sl);
  picked.main.forEach((m, idx) => { m.entry.tier = idx < Math.min(2, picked.main.length) ? 'iconico' : 'popular'; });

  if (nicheCount > 0) {
    const inMain = new Set(mainItems.map(i => i.qid));
    // "Nicho" = menos de 35 wikis enlazadas (relativamente poco conocido a nivel global)
    const free = (i) => !inMain.has(i.qid) && !taken.ids.has(i.qid) && !taken.names.has(normName(i.label));
    const nichePick = (maxSl) => pool
      .filter(i => free(i) && i.sl >= 4 && i.sl <= maxSl)
      .sort((a, b) => (Number(Boolean(b.wv)) - Number(Boolean(a.wv))) || (b.sl - a.sl));
    let candidates = nichePick(35);
    if (candidates.length < nicheCount) candidates = nichePick(60);
    if (candidates.length < nicheCount) candidates = pool.filter(free).sort((a, b) => b.sl - a.sl);
    // Enriquecemos varios candidatos y nos quedamos con los mejores:
    // primero los que tienen señal de guía + historia, luego señal, luego historia, luego relevancia
    const enriched = [];
    for (const it of candidates) {
      if (enriched.length >= Math.max(4, nicheCount + 2)) break;
      const entry = await tryEnrich(it, cityId, 'nicho', wv, taken);
      if (entry) enriched.push({ entry, sl: it.sl, wv: Boolean(it.wv) });
    }
    const score = (n) => Number(Boolean(n.wv)) + Number(Boolean(n.entry.story));
    enriched.sort((a, b) => (score(b) - score(a)) || (Number(Boolean(b.wv)) - Number(Boolean(a.wv))) || (b.sl - a.sl));
    picked.niches = enriched.slice(0, nicheCount);
  }
  return picked;
}

// ─── Verificación de los 51 lugares originales (objetivo explícito) ───
async function verifyPlace(place, cityKey) {
  const target = TARGETS[`${cityKey}|${place.title}`];
  if (!target) throw new Error(`Sin objetivo de verificación: ${cityKey}|${place.title}`);

  let page = null;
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
        page = { title: wd.eswiki, extract: sum.extract, thumb: sum.thumb, url: sum.url, qid: target.qid };
      }
    } else if (wd.enwiki) {
      const sum = await wikipediaSummary('en', wd.enwiki);
      if (sum) page = { title: wd.enwiki, extract: '', thumb: sum.thumb, url: sum.url, qid: target.qid };
    }
  }

  if (!coords) throw new Error(`Sin coordenadas para ${cityKey}|${place.title}`);
  const distanceKm = km(place, coords);
  if (distanceKm > MAX_KM_SANITY) {
    throw new Error(`Coordenadas sospechosas para ${cityKey}|${place.title}: ${distanceKm.toFixed(1)} km del punto original`);
  }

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
  return {
    id: qid ? `wd:${qid}` : `wp:${target.lang}:${page.title}`,
    lat: coords.lat,
    lng: coords.lng,
    source: page ? 'wikipedia' : 'wikidata',
    url: pageUrl,
    story,
    image: page?.thumb ? { url: page.thumb, credit: 'Wikimedia Commons / Wikipedia', sourceUrl: pageUrl } : undefined,
    distanceKm,
  };
}

// ─── Tiempos a pie reales (Valhalla peatonal FOSSGIS), matriz precalculada ──
// Una sola petición matrix 6×6 por ciudad (centro + 5 lugares). Se ejecuta en una
// pasada secuencial con pausa para respetar el servicio público; si falla, el motor
// usa su estimación por distancia. Resultado cacheado por CATALOG_CACHE_DIR.
const VALHALLA_MATRIX = 'https://valhalla1.openstreetmap.de/sources_to_targets';
const WALK_PROVIDER = 'valhalla-pedestrian';

async function buildWalkTimes(center, places) {
  if (process.env.CATALOG_SKIP_WALKTIMES === '1') return null;
  const pts = [center, ...places.map(p => ({ lat: p.lat, lng: p.lng }))];
  const n = pts.length;
  const body = JSON.stringify({
    sources: pts.map(p => ({ lat: p.lat, lon: p.lng })),
    targets: pts.map(p => ({ lat: p.lat, lon: p.lng })),
    costing: 'pedestrian',
    units: 'kilometers',
  });
  try {
    const data = await getJson(VALHALLA_MATRIX, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      timeout: 25000,
    }, 2);
    const table = data?.sources_to_targets;
    if (!Array.isArray(table) || table.length !== n) throw new Error('matriz incompleta');
    const minutes = Array.from({ length: n }, () => Array.from({ length: n }, () => null));
    let ok = 0;
    let total = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) { minutes[i][j] = 0; continue; }
        total++;
        const sec = table[i]?.[j]?.time;
        if (typeof sec === 'number' && Number.isFinite(sec)) {
          minutes[i][j] = Math.max(1, Math.round(sec / 60));
          ok++;
        }
      }
    }
    if (!total || ok / total < 0.6) return null;
    return { provider: WALK_PROVIDER, checkedAt: TODAY, placeIds: places.map(p => p.id), minutes };
  } catch (err) {
    console.warn(`    Valhalla sin matriz: ${err.message}`);
    return null;
  }
}

// ─── "Conecta con": vecinos a ≤15 min andando (estimación) ────────────
function addConnected(places) {
  const walkMin = (a, b) => Math.max(1, Math.round((km(a, b) * 1.3 / 4.2) * 60));
  for (const p of places) {
    const conn = places
      .filter(o => o.id !== p.id)
      .map(o => ({ o, min: walkMin(p, o) }))
      .filter(x => x.min <= 15)
      .sort((a, b) => a.min - b.min)
      .slice(0, 3)
      .map(x => ({ id: x.o.id, name: x.o.name, walkMinutes: x.min }));
    if (conn.length) p.connected = conn;
  }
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

const selected = (slug) => ONLY.length === 0 || ONLY.includes(slug);

// ─── Construcción de una ciudad original (51 lugares + 2 nichos) ──────
async function buildExistingCity(key, places) {
  const city = CITIES[key];
  if (!selected(city.slug)) return null;
  const unresolved = [];
  const placesOut = [];

  const verified = await mapLimit(places, 3, async (place) => {
    try {
      return { place, v: await verifyPlace(place, key) };
    } catch (err) {
      return { place, error: err.message };
    }
  });

  for (const { place, v, error } of verified) {
    if (!v) {
      unresolved.push({ city: key, title: place.title, error });
      console.warn(`  ⚠️  SIN VERIFICAR: ${key} / ${place.title} — ${error}`);
      continue;
    }
    const cat = normalizeCategory(place.category) || 'cultura';
    const whyVisit = place.description.trim().replace(/\.?$/, '.');
    const est = editorial(place);
    const entry = {
      id: v.id, name: place.title, cityId: city.slug, category: cat, tier: 'iconico', whyVisit,
      lat: round6(v.lat), lng: round6(v.lng),
      visitMinutes: est.visitMinutes, effort: est.effort, indoor: est.indoor, stepFree: null, priceTier: est.priceTier,
      verified: { source: v.source, url: v.url, checkedAt: TODAY },
    };
    if (v.story) entry.story = v.story;
    if (v.image) entry.image = v.image;
    placesOut.push(entry);
  }

  if (placesOut.length !== places.length) {
    return { cityId: city.slug, name: city.name, center: null, places: placesOut, unresolved, problem: `${unresolved.length} lugar(es) original(es) sin verificar` };
  }

  const center = {
    lat: round6(placesOut.reduce((s, p) => s + p.lat, 0) / placesOut.length),
    lng: round6(placesOut.reduce((s, p) => s + p.lng, 0) / placesOut.length),
  };

  // Señales locales de Wikivoyage también para los lugares originales
  try {
    const { pool, wv } = await discoverPool({ center, wvTitle: city.name, name: city.name });
    if (wv.url) {
      let wvAttached = 0;
      for (const p of placesOut) {
        const qid = p.id.startsWith('wd:') ? p.id.slice(3) : null;
        const sig = findWvSignal({ qid, label: p.name }, wv);
        if (sig) {
          p.localSignals = [{ text: sig.text, source: { source: 'wikivoyage', url: wv.url, checkedAt: TODAY } }];
          wvAttached++;
        }
      }
    }
    // 2 nichos nuevos que no estén ya en la ficha curada
    const taken = {
      ids: new Set(placesOut.filter(p => p.id.startsWith('wd:')).map(p => p.id.slice(3))),
      names: new Set(placesOut.map(p => normName(p.name))),
    };
    const nicheEntries = [];
    const forcedN = NICHE_QIDS[city.slug] || [];
    if (forcedN.length && wv.url) {
      const byQid = new Map(pool.map(i => [i.qid, i]));
      for (const qid of forcedN) {
        if (nicheEntries.length >= 2) break;
        let it = byQid.get(qid) || await itemByQid(qid);
        if (!it || !it.eswiki) continue;
        if (!it.wv) it.wv = findWvSignal(it, wv);
        const entry = await tryEnrich(it, city.slug, 'nicho', wv, taken);
        if (entry) nicheEntries.push(entry);
      }
    }
    const picked = await pickDiscovered(pool, wv, city.slug, {
      mainSlots: 0, nicheCount: Math.max(0, 2 - nicheEntries.length), taken,
    });
    placesOut.push(...nicheEntries, ...picked.niches.map(n => n.entry));
  } catch (err) {
    console.warn(`  ⚠️  ${city.slug}: descubrimiento falló — ${err.message}`);
  }

  return { cityId: city.slug, name: city.name, center, places: placesOut, unresolved, problem: placesOut.length < PLACES_PER_CITY ? `solo ${placesOut.length} lugares` : null };
}

// ─── Construcción de una ciudad nueva (3 principales + 2 nichos) ──────
async function buildNewCity(spec) {
  if (!selected(spec.slug)) return null;
  try {
    const c = await wikidataEntity(spec.qid);
    if (typeof c.lat !== 'number' || typeof c.lng !== 'number') throw new Error('ciudad sin coordenadas');
    const center = { lat: round6(c.lat), lng: round6(c.lng) };
    const { pool, wv } = await discoverPool({ center, wvTitle: spec.wv || spec.name, name: spec.name, cityQid: spec.qid });
    const forced = MAIN_QIDS[spec.slug] || [];
    let mainEntries = [];
    const taken = { ids: new Set(), names: new Set() };
    if (forced.length) {
      const byQid = new Map(pool.map(i => [i.qid, i]));
      for (const qid of forced) {
        const it = byQid.get(qid) || await itemByQid(qid);
        if (!it || !it.eswiki) { console.warn(`  ⚠️  ${spec.slug}: override ${qid} sin artículo ES`); continue; }
        if (!it.wv) it.wv = findWvSignal(it, wv);
        const entry = await tryEnrich(it, spec.slug, 'popular', wv, taken);
        if (!entry) { console.warn(`  ⚠️  ${spec.slug}: override ${qid} sin extracto`); continue; }
        mainEntries.push({ entry, sl: it.sl || 1 });
      }
      // Rellenar hasta 3 principales por relevancia (sitelinks) sin repetir
      for (const it of pool) {
        if (mainEntries.length >= 3) break;
        if (taken.ids.has(it.qid) || taken.names.has(normName(it.label))) continue;
        const entry = await tryEnrich(it, spec.slug, 'popular', wv, taken);
        if (entry) mainEntries.push({ entry, sl: it.sl });
      }
      mainEntries.sort((a, b) => b.sl - a.sl);
      mainEntries.forEach((m, idx) => { m.entry.tier = idx < 2 ? 'iconico' : 'popular'; });
    }
    const nicheEntries = [];
    const forcedN = NICHE_QIDS[spec.slug] || [];
    if (forcedN.length && wv.url) {
      const byQid = new Map(pool.map(i => [i.qid, i]));
      for (const qid of forcedN) {
        if (nicheEntries.length >= 2) break;
        const it = byQid.get(qid) || await itemByQid(qid);
        if (!it || !it.eswiki) continue;
        if (!it.wv) it.wv = findWvSignal(it, wv);
        const entry = await tryEnrich(it, spec.slug, 'nicho', wv, taken);
        if (entry) nicheEntries.push(entry);
      }
    }
    const picked = await pickDiscovered(pool, wv, spec.slug, {
      mainSlots: forced.length ? 0 : 3, nicheCount: Math.max(0, 2 - nicheEntries.length), taken,
    });
    const mainOut = forced.length ? mainEntries : picked.main;
    const places = [...mainOut.map(m => m.entry), ...nicheEntries, ...picked.niches.map(n => n.entry)];
    return {
      cityId: spec.slug, name: spec.name, center, places,
      unresolved: [],
      problem: places.length < PLACES_PER_CITY ? `solo ${places.length} lugares (pool=${pool.length})` : null,
      stats: { main: mainOut.length, niches: picked.niches.length, wv: Boolean(wv.url) },
    };
  } catch (err) {
    console.warn(`  ❌ ${spec.slug}: ${err.message}`);
    return { cityId: spec.slug, name: spec.name, center: null, places: [], unresolved: [], problem: `error: ${err.message}` };
  }
}

// ─── Main ─────────────────────────────────────────────────────────────
async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];
  const unresolvedAll = [];

  // 1) Ciudades originales (primero; necesitan sus 51 verificados para el centro)
  console.log(`🔎 Verificando ${Object.keys(placesDatabase).length} ciudades originales...`);
  for (const [key, places] of Object.entries(placesDatabase)) {
    if (!CITIES[key]) throw new Error(`Ciudad sin metadatos en CITIES: ${key}`);
    const res = await buildExistingCity(key, places);
    if (!res) continue;
    results.push(res);
    unresolvedAll.push(...res.unresolved);
    const niches = res.places.filter(p => p.tier === 'nicho').length;
    console.log(`  ${res.problem ? '❌' : '✅'} ${res.cityId}: ${res.places.length} lugares (${niches} nichos)` + (res.problem ? ` — ${res.problem}` : ''));
  }

  // 2) Ciudades nuevas (concurrencia 3 para no saturar Wikidata/SPARQL)
  console.log(`🌍 Descubriendo ${NEW_CITIES.length} ciudades nuevas...`);
  const newResults = await mapLimit(NEW_CITIES, 3, async (spec) => {
    const res = await buildNewCity(spec);
    if (res) {
      const mains = res.places.filter(p => p.tier !== 'nicho').length;
      const niches = res.places.filter(p => p.tier === 'nicho').length;
      const wvCount = res.places.filter(p => p.localSignals?.length).length;
      console.log(`  ${res.problem ? '❌' : '✅'} ${res.cityId}: ${mains} principales + ${niches} nichos` + (res.problem ? ` — ${res.problem}` : ` · ${wvCount} con señal de guía`));
    }
    return res;
  });
  results.push(...newResults.filter(Boolean));

  // 3) Orden, tiempos a pie reales, "Conecta con" y escritura
  const ordered = [
    ...Object.values(CITIES).map(c => results.find(r => r.cityId === c.slug)).filter(Boolean),
    ...NEW_CITIES.map(c => results.find(r => r.cityId === c.slug)).filter(Boolean),
  ];
  if (process.env.CATALOG_SKIP_WALKTIMES !== '1') {
    let done = 0;
    const candidates = ordered.filter(c => c.places.length && c.center);
    for (const city of candidates) {
      if (city.walkTimes) { done++; continue; }
      const wt = await buildWalkTimes(city.center, city.places);
      if (wt) { city.walkTimes = wt; done++; }
      await sleep(250);
    }
    console.log(`🚶 Tiempos a pie reales: ${done}/${candidates.length} ciudades`);
  }
  let totalPlaces = 0, totalStory = 0, totalImage = 0, totalSignal = 0, totalNiche = 0, totalNicheSignal = 0, totalConnected = 0, totalWalkCities = 0;
  for (const city of ordered) {
    if (city.places.length && city.center) {
      addConnected(city.places);
      if (city.walkTimes) totalWalkCities++;
    }
    for (const p of city.places) {
      if (p.tier === 'nicho') { totalNiche++; if (p.localSignals?.length) totalNicheSignal++; }
      if (p.localSignals?.length) totalSignal++;
      if (p.story) totalStory++;
      if (p.image) totalImage++;
      if (p.connected?.length) totalConnected++;
      totalPlaces++;
    }
    if (city.places.length && city.center) {
      const payload = {
        cityId: city.cityId, name: city.name, center: city.center,
        catalogVersion: TODAY, places: city.places,
        ...(city.walkTimes ? { walkTimes: city.walkTimes } : {}),
      };
      fs.writeFileSync(path.join(OUT_DIR, `${city.cityId}.json`), JSON.stringify(payload, null, 2) + '\n');
    }
  }

  const slugs = ordered.filter(c => c.places.length && c.center).map(c => c.cityId);
  const indexJs = `// GENERADO por scripts/build-catalog.mjs — no editar a mano.\n` +
    `// Los require estáticos permiten que el bundler de Vercel incluya cada JSON.\n` +
    `module.exports = {\n` +
    `  version: ${JSON.stringify(TODAY)},\n` +
    `  cities: {\n` +
    slugs.map(s => `    ${JSON.stringify(s)}: require('./${s}.json')`).join(',\n') + `\n  },\n};\n`;
  if (!ONLY.length) {
    fs.writeFileSync(path.join(OUT_DIR, 'index.js'), indexJs);
    fs.writeFileSync(path.join(OUT_DIR, '_unresolved.json'), JSON.stringify(unresolvedAll, null, 2) + '\n');
  }

  const problems = ordered.filter(c => c.problem);
  console.log(`\n📦 ${slugs.length} ciudades · ${totalPlaces} lugares · ${totalNiche} nichos (${totalNicheSignal} con señal local) · ${totalSignal} con fuente de guía · ${totalStory} con historia · ${totalImage} con imagen · ${totalConnected} con "Conecta con" · ${totalWalkCities} con tiempos a pie reales`);
  if (problems.length) {
    console.log('❌ Ciudades incompletas:');
    for (const p of problems) console.log(`   - ${p.cityId}: ${p.problem}`);
  }
  if (unresolvedAll.length) console.log(`❌ ${unresolvedAll.length} lugares originales sin verificar`);
  if (problems.length || unresolvedAll.length) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => { console.error(err); process.exit(1); });
}

export { discoverPool, parseWvEntries, getWvIndex, findWvSignal, wikidataEntity, wikipediaSummary, sparqlAround, leadFromExtract, slotsFor, categoryFor, wdLabels };
