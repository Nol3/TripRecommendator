# TripRecommendator — Roadmap

## ✅ Hecho

### Sprint 0 — seguridad y honestidad de datos
- `vercel-env.json` eliminado del repo (las credenciales se rotan y se purgan del historial aparte)
- Categorías canónicas (`services/categories.js`): `histórico`→`historia`, `arquitectura`→`cultura`, `gastronomía`→`gastronomia`
- Eliminado el fallback de lugares genéricos inventados y los ratings aleatorios
- `GEMINI_MODEL` fuera del camino crítico: sin LLM no hay recomendaciones inventadas
- `POST /api/search` devuelve `{ data, meta }` y `422` honesto si no hay datos verificados
- Rate limit, timeout de petición (8 s) y Overpass en paralelo (gana el mirror más rápido)
- Front: `esc()` en todo render, scroll a resultados, estados vacíos/error claros, modal accesible, logout por POST
- `server.js` exporta la app (testeable) y solo escucha en local
- Lockfile commiteado y CI con lint + build:domain + tests

### Sprint 1 — catálogo verificado y motor
- 51 fichas de 17 ciudades verificadas contra Wikipedia/Wikidata (`data/cities/*.json`), con URL de fuente, fecha y coordenadas comprobadas (<3 km del punto original)
- Cada ficha: `whyVisit`, `story` (extracto real en español, 50/51), `image` con crédito (51/51), `visitMinutes`, `effort`, `indoor`, `stepFree: null`, `priceTier` (estimaciones editoriales)
- Script reproducible `npm run catalog` con objetivos explícitos por lugar
- Motor TS `src/domain/{types,engine,guard}.ts` compilado a `services/domain/`
- Endpoint `POST /api/plan`: lugar + tiempo + movilidad + energía → paradas con horas y razones
- Tests Vitest (34) para categorías, distancias/tiempos, costes energéticos, filtros duros, plan de día, guardia de LLM y catálogo

## 📋 Siguiente

### Sprint 2 — contenido y catálogo
- Ampliar a 30–40 ciudades y añadir lugares de nicho (`tier: 'nicho'`) con `whyVisit` + `story` + `localSignals` citadas (Wikivoyage, prensa local, guías municipales)
- Imagen para la ficha que falta (`Jardines del Palacio Imperial`: buscar foto con licencia en Wikimedia Commons)
- `connected[]`: 2–3 lugares cercanos (≤15 min andando) para "Conecta con…"
- Verificación de accesibilidad (`stepFree`) con fuente para no dejarlo en `null`
- Caché Upstash + rate limit compartido; cabeceras `Cache-Control` por tipo de recurso

### Sprint 3 — planificador en la interfaz
- Controles progresivos: tiempo (2 h / medio día / día completo), energía (baja/media/alta), movilidad (andando / transporte público / coche) conectados a `/api/plan`
- Tiempos reales con OSRM/GraphHopper y transporte público con GTFS/OTP; pasada 2-opt para reordenar paradas
- `reasons` visibles en cada parada, pausas sugeridas y "Conecta con…"
- Tests e2e con Playwright (buscar → filtrar → ver mapa → plan)

### Deuda técnica / ideas
- Sesiones en almacén persistente (Upstash/Postgres) para que el login funcione de forma fiable en serverless
- Restaurar `maxDuration` en `vercel.json` con la config `functions` (probar en preview; `functions` no se puede combinar con el `builds` legacy actual)
- `data/places.js` queda solo como semilla del script de catálogo; se puede retirar cuando el catálogo sea la única fuente
- Búsqueda por radio ("cerca de mí") con geolocalización del navegador
- PWA / compartir viaje / cuentas con base de datos
