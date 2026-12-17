// Catálogo verificado generado por scripts/build-catalog.mjs (data/cities/*.json).
const catalog = require('../data/cities');

const ALIASES = {
  cordoba: 'cordoba',
  malaga: 'malaga',
  'san sebastian': 'san-sebastian',
  donostia: 'san-sebastian',
  roma: 'rome',
  tokio: 'tokyo',
  'nueva york': 'new-york',
  nyc: 'new-york',
  lisboa: 'lisbon',
  londres: 'london',
  londre: 'london',
  porto: 'oporto',
  florence: 'florencia',
  venice: 'venecia',
  praga: 'praga',
  prague: 'praga',
  vienna: 'viena',
  athens: 'atenas',
  copenhagen: 'copenhague',
  naples: 'napoles',
  istanbul: 'estambul',
  marrakesh: 'marrakech',
  singapore: 'singapur',
  cdmx: 'ciudad-de-mexico',
  'mexico city': 'ciudad-de-mexico',
  rio: 'rio-de-janeiro',
  sydney: 'sidney',
  'sf': 'san-francisco',
};

function normalize(str) {
  return String(str ?? '')
    .toLowerCase().trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
}

const lookup = new Map();
for (const [slug, city] of Object.entries(catalog.cities)) {
  lookup.set(normalize(slug), slug);
  const byName = normalize(city.name);
  if (!lookup.has(byName)) lookup.set(byName, slug);
}
for (const [alias, slug] of Object.entries(ALIASES)) {
  if (catalog.cities[slug] && !lookup.has(normalize(alias))) lookup.set(normalize(alias), slug);
}

/** Devuelve el slug del catálogo para una consulta o null si no está cubierta. */
function resolveCity(query) {
  const q = normalize(query);
  if (!q) return null;
  if (lookup.has(q)) return lookup.get(q);
  if (q.length < 3) return null;
  for (const [key, slug] of lookup) {
    if (key.includes(q) || (q.includes(key) && key.length >= 4)) return slug;
  }
  return null;
}

function getCity(slug) {
  return catalog.cities[slug] || null;
}

function getCatalogVersion() {
  return catalog.version;
}

function listCities() {
  return Object.values(catalog.cities).map(c => ({ cityId: c.cityId, name: c.name, places: c.places.length }));
}

module.exports = { resolveCity, getCity, getCatalogVersion, listCities };
