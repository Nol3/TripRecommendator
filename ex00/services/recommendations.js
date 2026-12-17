// Recomendaciones: primero catálogo verificado; fuera de él, solo lugares reales de OSM.
// No hay lugares inventados ni ratings aleatorios: si no hay fuente, no hay resultado.
const cache = require('./cache');
const { resolveCity, getCity, getCatalogVersion } = require('./catalog');
const { matchesCategory } = require('./categories');
const { getCoordinates, generatePlacesFromCoordinates } = require('./geocoding');

class RecommendationService {
    /**
     * @param {string} query ciudad o zona
     * @param {string|null} category categoría canónica (o alias)
     * @returns {Promise<{places: object[], meta: object}>}
     */
    async getRecommendations(query, category = null) {
        const trimmed = String(query ?? '').trim();
        const slug = resolveCity(trimmed);

        if (slug) {
            const city = getCity(slug);
            const key = `catalog:${slug}:${category || 'all'}`;
            let places = cache.get(key);
            if (!places) {
                places = city.places.map(p => ({ ...p }));
                cache.set(key, places);
            }
            const filtered = category
                ? places.filter(p => matchesCategory(p.category, category))
                : places;
            return {
                places: filtered,
                meta: {
                    source: 'catalog',
                    cityId: slug,
                    cityName: city.name,
                    catalogVersion: getCatalogVersion(),
                },
            };
        }

        const cacheKey = `dynamic:${trimmed.toLowerCase()}:${category || 'all'}`;
        const cached = cache.get(cacheKey);
        if (cached) {
            return { places: cached, meta: { source: 'openstreetmap', cityName: trimmed } };
        }

        const coordinates = await getCoordinates(trimmed);
        let places = coordinates
            ? await generatePlacesFromCoordinates(trimmed, coordinates)
            : [];
        if (category) places = places.filter(p => matchesCategory(p.category, category));
        if (places.length > 0) cache.set(cacheKey, places);
        return { places, meta: { source: 'openstreetmap', cityName: trimmed } };
    }
}

module.exports = RecommendationService;
