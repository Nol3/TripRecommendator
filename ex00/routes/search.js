const express = require('express');
const RecommendationService = require('../services/recommendations');
const { normalizeCategory } = require('../services/categories');
const { createRateLimit } = require('../services/rateLimit');

const router = express.Router();
const recommendationService = new RecommendationService();
const rateLimit = createRateLimit({ windowMs: 60 * 1000, max: 10 });

function withTimeout(promise, ms) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

router.post('/', rateLimit, async (req, res) => {
    const { query, category } = req.body ?? {};

    if (typeof query !== 'string' || query.trim().length === 0) {
        return res.status(400).json({ error: 'Escribe un destino para buscar.' });
    }
    const sanitizedQuery = query.trim().slice(0, 200);

    let normalizedCategory = null;
    if (category !== undefined && category !== null && category !== '') {
        normalizedCategory = normalizeCategory(category);
        if (!normalizedCategory) {
            return res.status(400).json({ error: 'Categoría no válida.' });
        }
    }

    try {
        const result = await withTimeout(
            recommendationService.getRecommendations(sanitizedQuery, normalizedCategory),
            8000
        );

        if (!result.places || result.places.length === 0) {
            return res.status(422).json({
                error: `Todavía no tenemos datos verificados para "${sanitizedQuery}"${normalizedCategory ? ' en esa categoría' : ''}. Prueba con otra ciudad del catálogo.`,
                code: 'NO_VERIFIED_DATA',
                meta: result.meta,
            });
        }

        res.json({
            data: result.places,
            meta: { ...result.meta, count: result.places.length },
        });
    } catch (error) {
        console.error('Search error:', error.message);
        if (error.message.includes('Timeout')) {
            return res.status(504).json({ error: 'La búsqueda tardó demasiado. Inténtalo de nuevo.' });
        }
        res.status(500).json({ error: 'Error al procesar la búsqueda' });
    }
});

module.exports = router;
