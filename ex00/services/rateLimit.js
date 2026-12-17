// Rate limit en memoria por IP, reutilizable por rutas (search, plan).
// Barre entradas caducadas para que el Map no crezca sin límite en procesos largos.
function createRateLimit({ windowMs = 60 * 1000, max = 10, message = 'Demasiadas solicitudes. Espera un momento.' } = {}) {
    const hits = new Map();
    let lastSweep = Date.now();

    function sweep(now) {
        if (now - lastSweep < windowMs) return;
        lastSweep = now;
        for (const [key, entry] of hits) {
            if (now - entry.start >= windowMs) hits.delete(key);
        }
    }

    return function rateLimit(req, res, next) {
        const now = Date.now();
        sweep(now);
        const key = req.ip || req.socket?.remoteAddress || 'unknown';
        let entry = hits.get(key);
        if (!entry || now - entry.start >= windowMs) {
            entry = { count: 0, start: now };
            hits.set(key, entry);
        }
        entry.count += 1;
        if (entry.count > max) {
            res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.start + windowMs - now) / 1000))));
            return res.status(429).json({ error: message, code: 'RATE_LIMITED' });
        }
        return next();
    };
}

module.exports = { createRateLimit };
