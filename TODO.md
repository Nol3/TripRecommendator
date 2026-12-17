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

### Sprint 2 — contenido y catálogo ✅
- Catálogo ampliado a **40 ciudades × 5 lugares = 200 fichas** (17 originales + 23 nuevas: Oporto, Florencia, Venecia, Berlín, Praga, Viena, Atenas, Budapest, Copenhague, Dublín, Nápoles, Milán, Estambul, Marrakech, Bangkok, Singapur, Ciudad de México, Buenos Aires, Río de Janeiro, Sídney, San Francisco, Zaragoza, Santiago de Compostela)
- 3 principales + 2 joyas locales (`tier: 'nicho'`, 80 en total) por ciudad; principales elegidos con objetivos explícitos donde la selección automática no acertaba
- `localSignals`: 50 joyas locales y 102 fichas con perspectiva de guía local citada de Wikivoyage ES (enlace + fecha), ya normalizadas (nombre + fragmento; descartados los fragmentos sin sujeto); `story` en 175/200 e `image` en 200/200
- `connected[]`: "Conecta con" hasta 3 lugares del mismo catálogo a ≤15 min a pie (125 fichas lo llevan); chips clicables en el front
- Front: bloque de cita de guía local y "Conecta con" en las tarjetas; tarjeta con `data-place-id`, resalte al saltar; copy y versionado 2.2.0
- Alias ES/EN para las 40 ciudades (`porto`, `Florence`, `sydney`, `CDMX`, etc.)
- `scripts/build-catalog.mjs`: validación estricta (40 ciudades, 5 lugares por ciudad; si falta alguno el build sale con error), caché HTTP opcional (`CATALOG_CACHE_DIR`)
- Tests Vitest (36): catálogo de 40/200, nichos con señal citada, "Conecta con" válido, plan de día con joya local

### Sprint 3 — planificador en la interfaz ✅ (UI) y mejoras de auditoría
- Panel "Plan de día" bajo los resultados: tiempo (2 h / medio día / día completo), energía (baja/media/alta) y movilidad (andando/bici/transporte/coche) conectados a `/api/plan`; en "Más ajustes", ritmo y hora de inicio
- Línea temporal accesible (`aria-live`) con horas, razones por parada, aviso honesto único sobre valoraciones y botón "Ver en mapa" por parada; estado vacío/error claro
- `POST /api/plan` acepta `visitedIds` (hasta 100) y excluye los lugares ya visitados por el usuario; los chips de categoría activos pasan como `interests`
- `GET /api/cities` (40 ciudades) para autocompletado (`<datalist>`) y accesos rápidos de ciudades destacadas
- Rate limit compartido (`services/rateLimit.js`): 10/min en búsqueda y 30/min en plan, con barrido de entradas caducadas; timer del timeout de búsqueda liberado
- Cabeceras de seguridad (`nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`); caché correcta: API `no-store`, HTML `no-cache`, JS/CSS 1 h e imágenes 24 h (antes todo `no-store`, también los estáticos)
- Datos: citas de guía normalizadas (sin fragmentos rotos en minúscula); nombres de lugares capitalizados en la interfaz
- Limpieza: fuera `visit-tracker.js`, `validate.js` y dos .md heredados obsoletos; Dockerfile en Node 24
- Tests: 38 (rate limit incluido) + smoke de producción y prueba de navegador del plan

### Sprint 4 — ampliación española, tiempos reales, accesibilidad y e2e ✅
- **51 ciudades / 255 fichas**: +11 ciudades españolas verificadas (Segovia, Salamanca, Cuenca, Cádiz, Alicante, Palma de Mallorca, Cáceres, San Cristóbal de La Laguna, Ronda, Tarragona, Mérida) con principales curados y 102 nichos
- **Tiempos a pie reales** (`walkTimes`): matriz 6×6 por ciudad con Valhalla peatonal FOSSGIS en una petición/ciudad (51/51); el motor TS la usa en modo a pie y cae a la estimación si falta; `provider: valhalla-pedestrian`, fecha y `placeIds`
- **Plan compartible**: deep link `?city=…&minutes=…&energy=…&mode=…&rhythm=…&start=…&category=…`, `history.replaceState`, botón *Copiar enlace* con feedback
- **Ruta en mapa**: *Ver ruta en mapa* con polilínea y marcadores numerados por parada + popup con horario
- **Contraste WCAG AA**: `--text-muted` a `#8585ad`; axe-core sin infracciones (antes 2 nodos en portada, 12 con el plan)
- **Imágenes**: `srcset` 330/500/960 + `sizes`; URLs de 330 px ganan 960 para pantallas retina y las de 960 bajan a 500 por defecto
- **E2E Playwright** en CI (6 pruebas): portada, búsqueda, deep link/chips/ruta/Escape, filtro, 422, mapa de tarjeta
- Tests Vitest: 41 (matriz real + catálogo 51/255); lint 0/0

## 📋 Siguiente

### Próximos pasos
- Transporte público real con GTFS/OTP y pasada 2-opt para reordenar paradas
- `stepFree` verificado con fuente (hoy `null` en las 255 fichas: pedirlo devuelve plan vacío con aviso honesto)
- Señales de guía local en las ciudades sin listados en Wikivoyage ES (requiere otra fuente citada: guías municipales, prensa local)
- Caché/rate-limit compartido (Upstash) entre instancias serverless y sesiones persistentes para login fiable
- `maxDuration` en `vercel.json` validado en preview (sigue sin tocarse por el `builds` legacy)

### Deuda técnica / ideas
- Sesiones en almacén persistente (Upstash/Postgres) para que el login funcione de forma fiable en serverless
- Restaurar `maxDuration` en `vercel.json` con la config `functions` (probar en preview; `functions` no se puede combinar con el `builds` legacy actual)
- `data/places.js` queda solo como semilla del script de catálogo; se puede retirar cuando el catálogo sea la única fuente
- Búsqueda por radio ("cerca de mí") con geolocalización del navegador
- PWA / compartir viaje / cuentas con base de datos
