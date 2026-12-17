// Lugares reales fuera del catálogo: Nominatim (geocodificar) + Overpass (POIs de OSM).
// Todo lo que se devuelve tiene id OSM y coordenadas OSM. Si no hay resultados, [] —
// nunca se rellena con sitios genéricos ni ratings inventados.
const { normalizeCategory } = require('./categories');

const UA = 'TripRecommendator/1.2 (https://github.com/Nol3/TripRecommendator)';
const OVERPASS_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
];
const FETCH_TIMEOUT_MS = 4500;

async function getCoordinates(place) {
    try {
        const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({
            q: place, format: 'jsonv2', limit: '1', 'accept-language': 'es',
        });
        const res = await fetch(url, {
            headers: { 'User-Agent': UA },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`Nominatim ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data) || !data.length) return null;
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return { lat, lng, display_name: data[0].display_name };
    } catch (err) {
        console.error('Geocoding error:', err.message);
        return null;
    }
}

// Atracciones, museos, miradores y monumentos en 3 km a la redonda
function buildOverpassQuery(lat, lng) {
    const radius = 3000;
    return `[out:json][timeout:8];(node["tourism"~"attraction|museum|viewpoint|gallery"](around:${radius},${lat},${lng});node["historic"~"monument|castle|ruins|memorial"](around:${radius},${lat},${lng});way["tourism"~"attraction|museum"](around:${radius},${lat},${lng});way["historic"~"monument|castle"](around:${radius},${lat},${lng}););out center 20;`;
}

function scorePoi(el) {
    const tags = el.tags || {};
    let score = 0;
    if (tags.name) score += 10;
    if (tags.tourism) score += 5;
    if (tags.historic) score += 4;
    if (tags.wikipedia || tags.wikidata) score += 6;
    if (tags.description) score += 3;
    if (tags['name:es']) score += 2;
    return score;
}

function categoryFromTags(tags) {
    if (!tags) return 'cultura';
    if (tags.tourism === 'museum' || tags.amenity === 'arts_centre') return 'cultura';
    if (tags.tourism === 'viewpoint') return 'naturaleza';
    if (tags.historic) return 'historia';
    if (tags.leisure === 'park' || tags.leisure === 'garden' || tags.leisure === 'nature_reserve') return 'naturaleza';
    if (tags.amenity === 'theatre' || tags.amenity === 'cinema') return 'ocio';
    return 'cultura';
}

function whyFromTags(tags, name) {
    const tagText = tags['description:es'] || tags.description;
    if (tagText) return String(tagText).replace(/\s+/g, ' ').trim().slice(0, 180);
    switch (tags.tourism) {
    case 'museum': return `Museo ${name}: patrimonio local verificado en OpenStreetMap.`;
    case 'viewpoint': return `Mirador de ${name} con vistas de la zona, verificado en OpenStreetMap.`;
    case 'gallery': return `Galería de arte ${name}, verificada en OpenStreetMap.`;
    default: break;
    }
    if (tags.historic === 'castle') return `Castillo de ${name}, patrimonio histórico verificado en OpenStreetMap.`;
    if (tags.historic) return `Lugar histórico ${name}, verificado en OpenStreetMap.`;
    if (tags.leisure === 'park') return `Parque ${name}, espacio verde verificado en OpenStreetMap.`;
    return `Punto de interés ${name}, verificado en OpenStreetMap.`;
}

function editorialFromCategory(category, tags) {
    const indoor = (category === 'cultura' && tags.tourism === 'museum') || tags.tourism === 'gallery';
    switch (category) {
    case 'cultura': return { visitMinutes: [60, 120], effort: 2, indoor, priceTier: 0 };
    case 'naturaleza': return { visitMinutes: [30, 60], effort: 2, indoor: false, priceTier: 0 };
    case 'historia': return { visitMinutes: [30, 90], effort: 2, indoor: false, priceTier: 0 };
    case 'ocio': return { visitMinutes: [60, 120], effort: 1, indoor: false, priceTier: 0 };
    default: return { visitMinutes: [30, 60], effort: 1, indoor: false, priceTier: 0 };
    }
}

async function fetchOverpass(query) {
    const attempts = OVERPASS_ENDPOINTS.map(async (endpoint) => {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
            body: `data=${encodeURIComponent(query)}`,
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`Overpass ${endpoint} → ${res.status}`);
        const data = await res.json();
        if (!data || !Array.isArray(data.elements)) throw new Error(`Overpass ${endpoint} → respuesta inválida`);
        return data;
    });
    // El mirror más rápido que responda bien gana
    return Promise.any(attempts);
}

async function generatePlacesFromCoordinates(cityName, coordinates) {
    try {
        const data = await fetchOverpass(buildOverpassQuery(coordinates.lat, coordinates.lng));
        const elements = data.elements.filter(el => el.tags && el.tags.name);

        const seen = new Set();
        const sorted = elements
            .sort((a, b) => scorePoi(b) - scorePoi(a))
            .filter(el => {
                const name = el.tags.name.trim();
                if (seen.has(name)) return false;
                seen.add(name);
                return true;
            })
            .slice(0, 6);

        const today = new Date().toISOString().slice(0, 10);
        return sorted.map(el => {
            const tags = el.tags;
            const lat = el.lat ?? el.center?.lat;
            const lng = el.lon ?? el.center?.lon;
            const category = normalizeCategory(categoryFromTags(tags)) || 'cultura';
            const ed = editorialFromCategory(category, tags);
            return {
                id: `osm:${el.type}/${el.id}`,
                name: tags['name:es'] || tags.name,
                cityId: cityName.toLowerCase(),
                category,
                tier: 'popular',
                whyVisit: whyFromTags(tags, tags['name:es'] || tags.name),
                lat,
                lng,
                visitMinutes: ed.visitMinutes,
                effort: ed.effort,
                indoor: ed.indoor,
                stepFree: null,
                priceTier: ed.priceTier,
                verified: {
                    source: 'osm',
                    url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
                    checkedAt: today,
                },
            };
        }).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    } catch (err) {
        console.error('Overpass error:', err.message);
        return [];
    }
}

module.exports = { getCoordinates, generatePlacesFromCoordinates };
