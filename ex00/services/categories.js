// Categoría canónica única para BD, catálogo, chips y filtro.
const ALIASES = {
  historia: 'historia', historico: 'historia', historica: 'historia', monumento: 'historia', patrimonio: 'historia',
  cultura: 'cultura', arquitectura: 'cultura', museo: 'cultura', arte: 'cultura',
  gastronomia: 'gastronomia', comida: 'gastronomia', restaurante: 'gastronomia', mercado: 'gastronomia',
  naturaleza: 'naturaleza', parque: 'naturaleza', playa: 'naturaleza', mirador: 'naturaleza', jardin: 'naturaleza',
  ocio: 'ocio', entretenimiento: 'ocio', vida_nocturna: 'ocio',
};

// Orden de los chips visibles en la interfaz (los valores, no las etiquetas).
const CHIPS = ['cultura', 'gastronomia', 'naturaleza', 'historia', 'ocio'];

function key(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/[\s-]+/g, '_');
}

function normalizeCategory(value) {
  return ALIASES[key(value)] ?? null;
}

function matchesCategory(placeCategory, chip) {
  if (!chip) return true;
  const normalized = normalizeCategory(placeCategory);
  return normalized !== null && normalized === normalizeCategory(chip);
}

module.exports = { normalizeCategory, matchesCategory, CHIPS };
