# TripRecommendator

Recomendador de lugares para viajar: busca una ciudad y descubre sitios **reales y verificados**, con el porqué de cada uno, una historia breve y la fuente.

> Proyecto original para Globant 42Málaga. Deploy: https://trip-recommendator-two.vercel.app/

## Cómo funciona

- **Catálogo verificado** (`ex00/data/cities/*.json`): 17 ciudades × 3 lugares (51 fichas). Cada ficha tiene coordenadas comprobadas y una fuente (`wikipedia` o `wikidata`) con URL y fecha de verificación, además de un porqué, una historia breve y una foto con crédito.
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
{ "city": "madrid", "minutes": 240, "start": "10:00", "energy": "media", "rhythm": "equilibrado", "mode": "walk", "maxLegMinutes": 25, "stepFree": false, "interests": ["historia", "cultura"] }
```

Devuelve `{ data: { stops: [{ place, arriveAt, leaveAt, arriveLabel, leaveLabel, travelMinutes, visitMinutes, reasons }], totalMinutes, energyLeft, warnings }, meta }`.

## Scripts (`ex00/`)

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor con recarga |
| `npm test` | Vitest: categorías, motor, guardia de LLM y validación del catálogo |
| `npm run lint` | ESLint sobre `public`, `services`, `routes`, `server.js` |
| `npm run build:domain` | Compila `src/domain/*.ts` → `services/domain/*.js` |
| `npm run catalog` | Reconstruye el catálogo verificado desde Wikipedia/Wikidata (necesita red) |

Si tocas `src/domain/*.ts`, ejecuta `npm run build:domain` y commitea también `services/domain/*.js` (CI comprueba que están sincronizados).

## Estructura

```
ex00/
├── server.js, routes/{search,plan,auth}.js
├── services/{catalog,categories,recommendations,geocoding,cache}.js
├── services/domain/            # salida compilada del motor
├── src/domain/{types,engine,guard}.ts
├── data/places.js              # semilla original de ciudades
├── data/cities/*.json          # catálogo verificado (generado)
├── scripts/build-catalog.mjs
├── public/                     # front estático
└── tests/                      # vitest
```

## Roadmap

Ver `TODO.md`. Lo siguiente pendiente es ampliar el catálogo (más ciudades y lugares de nicho), enriquecer las historias con señales de guías locales y conectar el front al planificador (`/api/plan`) con controles de tiempo, movilidad y energía.
