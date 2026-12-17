const express = require('express');
const { listCities, getCatalogVersion } = require('../services/catalog');

const router = express.Router();

// Directorio del catálogo: alimenta el autocompletado y los accesos rápidos del front.
router.get('/', (req, res) => {
    const data = listCities();
    res.json({ data, meta: { version: getCatalogVersion(), count: data.length } });
});

module.exports = router;
