const express = require('express');
const RecommendationService = require('../services/recommendations');
const { normalizeCategory } = require('../services/categories');

const router = express.Router();
const recommendationService = new RecommendationService();

// Rate limit simple en memoria: 10 peticiones por minuto e IP (por instancia)
const rateLimitMap = new Map();
function rateLimit(req, res, next) {
    const ip = req.ip;
    const now = Date.now();
    const windowMs = 60 * 1000;
    const max = 10;

    const entry = rateLimitMap.get(ip) || { count: 0, start: now };
    if (now - entry.start > windowMs) {
        entry.count = 1;
        entry.start = now;
    } else {
        entry.count += 1;
    }
    rateLimitMap.set(ip, entry);

    if (entry.count > max) {
        return res.status(429).json({ error: 'Demasiadas solicitudes. Espera un momento.' });
    }
    next();
}

function withTimeout(promise, ms) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms)),
    ]);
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
