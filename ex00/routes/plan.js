const express = require('express');
const { resolveCity, getCity } = require('../services/catalog');
const { normalizeCategory } = require('../services/categories');
const { createRateLimit } = require('../services/rateLimit');
const { buildDay, formatClock } = require('../services/domain/engine');

const router = express.Router();
const planRateLimit = createRateLimit({ windowMs: 60 * 1000, max: 30 });

const ENERGY = ['baja', 'media', 'alta'];
const RHYTHM = ['tranquilo', 'equilibrado', 'intensivo'];
const MODES = ['walk', 'public', 'car', 'bike'];

function walkTimesFor(cityData) {
    const wt = cityData?.walkTimes;
    if (!wt || !Array.isArray(wt.minutes) || !Array.isArray(wt.placeIds)) return undefined;
    const orderOk = wt.placeIds.length === cityData.places.length
        && wt.placeIds.every((id, i) => cityData.places[i] && cityData.places[i].id === id);
    if (!orderOk) return undefined;
    const coords = [cityData.center, ...cityData.places.map(p => ({ lat: p.lat, lng: p.lng }))];
    return { provider: wt.provider, checkedAt: wt.checkedAt, coords, minutes: wt.minutes };
}

function parseStart(value) {
    if (typeof value !== 'string' || !/^\d{1,2}:\d{2}$/.test(value)) return null;
    const [h, m] = value.split(':').map(Number);
    if (h > 23 || m > 59) return null;
    return h * 60 + m;
}

// Plan de día determinista: lugar + tiempo + movilidad + energía
router.post('/', planRateLimit, (req, res) => {
    const {
        city, minutes = 240, start = '10:00',
        energy = 'media', rhythm = 'equilibrado',
        mode = 'walk', maxLegMinutes = 25, stepFree = false,
        interests, visitedIds,
    } = req.body ?? {};

    if (typeof city !== 'string' || !city.trim()) {
        return res.status(400).json({ error: 'city is required' });
    }
    const minutesNum = Number(minutes);
    if (!Number.isFinite(minutesNum) || minutesNum < 30 || minutesNum > 1440) {
        return res.status(400).json({ error: 'minutes debe estar entre 30 y 1440' });
    }
    const startMinutes = parseStart(start);
    if (startMinutes === null) {
        return res.status(400).json({ error: 'start debe tener formato HH:MM' });
    }
    if (!ENERGY.includes(energy)) {
        return res.status(400).json({ error: `energy debe ser: ${ENERGY.join(', ')}` });
    }
    if (!RHYTHM.includes(rhythm)) {
        return res.status(400).json({ error: `rhythm debe ser: ${RHYTHM.join(', ')}` });
    }
    if (!MODES.includes(mode)) {
        return res.status(400).json({ error: `mode debe ser: ${MODES.join(', ')}` });
    }

    const slug = resolveCity(city);
    const cityData = slug ? getCity(slug) : null;
    if (!cityData) {
        return res.status(422).json({
            error: `Sin datos verificados para "${city.trim()}".`,
            code: 'NO_VERIFIED_DATA',
        });
    }

    const leg = Number(maxLegMinutes);
    const safeLeg = Number.isFinite(leg) ? Math.max(5, Math.min(90, Math.round(leg))) : 25;
    const safeInterests = Array.isArray(interests)
        ? interests.map(normalizeCategory).filter(Boolean)
        : undefined;
    // Los lugares ya visitados (ids del catálogo) se excluyen del plan si el cliente los envía
    const safeVisited = Array.isArray(visitedIds)
        ? [...new Set(visitedIds.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 64))].slice(0, 100)
        : [];

    const plan = buildDay({
        cityId: slug,
        base: cityData.center,
        startMinutes,
        availableMinutes: Math.round(minutesNum),
        mobility: { mode, maxLegMinutes: safeLeg, stepFree: Boolean(stepFree) },
        energy: { level: energy, rhythm },
        interests: safeInterests && safeInterests.length ? safeInterests : undefined,
        visitedIds: safeVisited,
        walkTimes: walkTimesFor(cityData),
    }, cityData.places);

    res.json({
        data: {
            ...plan,
            stops: plan.stops.map(s => ({
                ...s,
                arriveLabel: formatClock(s.arriveAt),
                leaveLabel: formatClock(s.leaveAt),
            })),
        },
        meta: {
            source: 'catalog',
            cityId: slug,
            cityName: cityData.name,
            catalogVersion: cityData.catalogVersion,
        },
    });
});

module.exports = router;
