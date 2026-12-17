# TripRecommendator

Recomendador de lugares para viajar: busca una ciudad y descubre sitios **reales y verificados**, con el porqué de cada uno, una historia breve y la fuente.

> Proyecto original para Globant 42Málaga. Deploy: https://trip-recommendator-two.vercel.app/

## Cómo funciona

- **Catálogo verificado** (`ex00/data/cities/*.json`): **51 ciudades × 5 lugares (255 fichas)**: 3 principales (imprescindibles/populares) y 2 **joyas locales** (`tier: 'nicho'`) por ciudad. Cada ficha tiene coordenadas comprobadas, una fuente (`wikipedia` o `wikidata`) con URL y fecha de verificación, un porqué, una historia breve y una foto con crédito.
- **Tiempos a pie reales** (`walkTimes`): matriz 6×6 por ciudad precalculada con **Valhalla peatonal (FOSSGIS)** sobre calles de OpenStreetMap (una petición por ciudad, cacheada). El motor usa la matriz para el modo a pie y cae a su estimación por distancia si falta un par o la ciudad no la trae. 51/51 ciudades la incluyen (`provider: 'valhalla-pedestrian'`).
- **Perspectiva de guía local** (`localSignals`): citas breves extraídas de los listados de **Wikivoyage en español** (con enlace y fecha), enlazadas por Wikidata o por nombre exacto. 62 de las 102 joyas locales y 123 fichas en total llevan al menos una. Las citas se normalizan (nombre + fragmento) y se descartan los fragmentos sin sujeto. No se parafrasea ni se inventa: si no hay listado, no hay señal.
- **Conecta con** (`connected`): para cada lugar, hasta 3 lugares del mismo catálogo a ≤15 min a pie (estimación editorial), para encadenar paradas cercanas.
- **Fuera del catálogo**: la API intenta Nominatim + Overpass (OpenStreetMap). Solo devuelve lugares reales con id y coordenadas de OSM; si no hay resultados, responde `422` con un mensaje honesto. **Nunca** se inventan sitios ni valoraciones.
- **Motor de plan de día** (`ex00/src/domain/`): dado un lugar, tiempo, movilidad y energía, ordena las paradas y explica cada decisión (`.ts` compilado a `ex00/services/domain/`).
- **Categorías canónicas**: `cultura`, `gastronomia`, `naturaleza`, `historia`, `ocio` (los alias históricos `histórico`/`arquitectura` se normalizan con `services/categories.js`).
- **Sin dependencias de IA en el camino crítico**: no se llama a Gemini/Unsplash para recomendar ni para poner imágenes. El plan de pago/LLM solo se contemplará como narración sobre candidatos reales (ver `TODO.md`).

## Configuración local

```bash
cd ex00
npm install
npm run setup        # crea .env con SESSION_SECRET aleatorio
npm run dev          # http://localhost:3000
```

Variables de entorno (ver `ex00/env.example`):

| Variable | Obligatoria | Uso |
|---|---|---|
| `SESSION_SECRET` | Sí | Firma de la cookie de sesión |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | No | Login con GitHub OAuth (si faltan, la app funciona sin login) |
| `CALLBACK_URL` | No | URL de callback OAuth, p. ej. `https://<deploy>/api/auth/github/callback` |

En Vercel se configuran en *Project Settings → Environment Variables*. **Nunca** subas credenciales al repo.

## API

### `POST /api/search`

```json
{ "query": "madrid", "category": "historia" }
```

Respuesta correcta:

```json
{
  "data": [
    {
      "id": "wd:Q1123493",
      "name": "Plaza Mayor",
      "cityId": "madrid",
      "category": "historia",
      "tier": "iconico",
      "whyVisit": "Histórica plaza central con arquitectura barroca del siglo XVII.",
      "story": "La plaza Mayor está situada en el centro de Madrid…",
      "lat": 40.415456,
      "lng": -3.707381,
      "visitMinutes": [20, 45],
      "effort": 1,
      "indoor": false,
      "stepFree": null,
      "priceTier": 0,
      "verified": { "source": "wikipedia", "url": "https://es.wikipedia.org/wiki/Plaza_Mayor_de_Madrid", "checkedAt": "2026-12-17" },
      "image": { "url": "https://…", "credit": "Wikimedia Commons / Wikipedia", "sourceUrl": "https://…" }
    }
  ],
  "meta": { "source": "catalog", "cityId": "madrid", "cityName": "Madrid", "catalogVersion": "2026-12-17", "count": 1 }
}
```

- Códigos: `400` entrada inválida, `422` sin datos verificados para esa ciudad/categoría, `429` demasiadas peticiones, `504` tiempo agotado.
- `stepFree: null` significa **sin verificar** (no se promete accesibilidad).

### `POST /api/plan`

```json
{ "city": "madrid", "minutes": 240, "start": "10:00", "energy": "media", "rhythm": "equilibrado", "mode": "walk", "maxLegMinutes": 25, "stepFree": false, "interests": ["historia", "cultura"], "visitedIds": ["wd:Q1123493"] }
```

Devuelve `{ data: { stops: [{ place, arriveAt, leaveAt, arriveLabel, leaveLabel, travelMinutes, visitMinutes, reasons }], totalMinutes, energyLeft, warnings }, meta }`. `visitedIds` (opcional, hasta 100 ids del catálogo) excluye del plan los lugares ya visitados. Límite: 30 peticiones/min por IP. En modo `walk`, los tramos usan la matriz real `walkTimes` de la ciudad (calles OSM) si existe; si no, la estimación por distancia.

### `GET /api/cities`

Directorio del catálogo para autocompletado y accesos rápidos: `{ data: [{ cityId, name, places }], meta: { version, count } }` (51 ciudades). 12 accesos rápidos en portada y `<datalist>` con las 51.

### Interfaz

- **Plan de día**: bajo los resultados, controles progresivos de tiempo (2 h / medio día / día completo), energía (baja/media/alta) y movilidad (andando/bici/transporte/coche) conectados a `/api/plan`; en "Más ajustes", ritmo y hora de inicio. Muestra línea temporal con horas, razones por parada y botón para abrir cada lugar en el mapa. Si has iniciado sesión, excluye los lugares que ya marcaste como visitados. Cuando hay un chip de categoría activo, el plan recibe esa preferencia.
- **Plan compartible**: el estado (ciudad, tiempo, energía, movilidad, ritmo, hora, categoría) se refleja en la URL (`/?city=Oporto&minutes=480&energy=alta&mode=public...`) y se restaura al abrirla; botón *Copiar enlace*.
- **Ruta en el mapa**: *Ver ruta en mapa* dibuja una polilínea con marcadores numerados de las paradas del plan (Leaflet, sin backend).
- **Imágenes adaptativas**: `srcset` 330/500/960 px y `sizes` en las tarjetas (miniaturas permitidas por Wikimedia); `loading="lazy"` y `decoding="async"`. Contraste de texto secundario corregido a WCAG AA (axe-core: 0 infracciones).
- **E2E**: Playwright (Chromium) contra el servidor real en CI: portada, búsqueda, deep link, chips del plan, ruta en mapa, filtros, 422 honesto y mapa de lugar.
- **Accesos rápidos** de ciudades destacadas y autocompletado con las 40 ciudades del catálogo (`GET /api/cities`).

## Scripts (`ex00/`)

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor con recarga |
| `npm test` | Vitest: categorías, motor (incluye matriz real), guardia de LLM, rate limit y validación del catálogo |
| `npm run e2e` | Playwright (Chromium): flujo real buscar → plan → chips → ruta en mapa → filtros → 422 |
| `npm run lint` | ESLint sobre `public`, `services`, `routes`, `server.js` |
| `npm run build:domain` | Compila `src/domain/*.ts` → `services/domain/*.js` |
| `npm run catalog` | Reconstruye el catálogo verificado desde Wikidata/Wikipedia/Wikivoyage y los tiempos a pie Valhalla (51 ciudades; necesita red). Acepta `CATALOG_ONLY=slug,slug`, `CATALOG_OUT=dir`, `CATALOG_CACHE_DIR=dir` (caché HTTP) y `CATALOG_SKIP_WALKTIMES=1` |

Si tocas `src/domain/*.ts`, ejecuta `npm run build:domain` y commitea también `services/domain/*.js` (CI comprueba que están sincronizados).

## Estructura

```
ex00/
├── server.js, routes/{search,plan,cities,auth}.js
├── services/{catalog,categories,recommendations,geocoding,cache,rateLimit}.js
├── services/domain/            # salida compilada del motor
├── src/domain/{types,engine,guard}.ts
├── data/places.js              # semilla original de ciudades
├── data/cities/*.json          # catálogo verificado (generado)
├── scripts/build-catalog.mjs
├── public/                     # front estático
├── e2e/ + playwright.config.js # pruebas e2e
└── tests/                      # vitest
```

## Roadmap

Ver `TODO.md`. Hecho: catálogo verificado de 51 ciudades (255 fichas) con joyas locales, guía local citada, «Conecta con», planificador de día, tiempos a pie reales (Valhalla/OSM), plan compartible, ruta en mapa, imágenes `srcset` y e2e Playwright. Pendiente: accesibilidad verificada (`stepFree`), transporte público real (GTFS), sesiones persistentes y `maxDuration` en preview.
