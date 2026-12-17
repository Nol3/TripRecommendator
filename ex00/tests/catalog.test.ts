import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const catalog = require('../data/cities/index.js');
const { resolveCity, getCity, listCities } = require('../services/catalog.js');

interface ConnectedPlace { id: string; name: string; walkMinutes: number }
interface LocalSignal { text: string; source: { source: string; url: string; checkedAt: string } }
interface Place {
  id: string; name: string; cityId: string; category: string; tier: string;
  whyVisit: string; story?: string; localSignals?: LocalSignal[]; connected?: ConnectedPlace[];
  lat: number; lng: number;
  visitMinutes: [number, number]; effort: number; indoor: boolean;
  stepFree: boolean | null; priceTier: number;
  verified: { source: string; url: string; checkedAt: string };
  image?: { url: string; credit: string; sourceUrl: string };
}

interface WalkTimes {
  provider: string; checkedAt: string; placeIds: string[];
  minutes: (number | null)[][];
}
interface City {
  cityId: string; name: string; center: { lat: number; lng: number };
  catalogVersion: string; places: Place[]; walkTimes?: WalkTimes;
}

const EXPECTED_CITIES = 51;
const EXPECTED_PLACES = 255;
const TIERS = ['iconico', 'popular', 'nicho'];

const cities = Object.values(catalog.cities) as City[];
const all = cities.flatMap(c => c.places);
const CHECKED_AT = /^\d{4}-\d{2}-\d{2}$/;
const SOURCES = ['wikipedia', 'wikidata', 'wikivoyage', 'osm', 'official', 'editorial'];
const CATALOG_VERSION = /^\d{4}-\d{2}-\d{2}$/;

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, d = Math.PI / 180;
  const dLat = (b.lat - a.lat) * d, dLng = (b.lng - a.lng) * d;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

describe('catálogo verificado', () => {
  it('cubre 51 ciudades con 5 lugares cada una: 3 principales y 2 joyas locales', () => {
    expect(cities.length).toBe(EXPECTED_CITIES);
    expect(all.length).toBe(EXPECTED_PLACES);
    expect(CATALOG_VERSION.test(catalog.version)).toBe(true);
    for (const c of cities) {
      expect(c.places.length).toBe(5);
      expect(c.places.every(p => p.cityId === c.cityId)).toBe(true);
      expect(c.places.filter(p => p.tier === 'nicho').length).toBe(2);
      expect(c.places.filter(p => p.tier !== 'nicho').length).toBe(3);
    }
  });

  it('los ids son únicos y verificables', () => {
    const ids = all.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^(wd:Q\d+|osm:(node|way|relation)\/\d+|wp:(es|en):.+)$/);
    }
  });

  it('cada ficha tiene porqué, categoría, visita y fuente https con fecha', () => {
    for (const p of all) {
      expect(p.name.length).toBeGreaterThan(2);
      expect(p.whyVisit.length).toBeGreaterThanOrEqual(25);
      expect(p.whyVisit.length).toBeLessThanOrEqual(220);
      expect(TIERS).toContain(p.tier);
      expect(['cultura', 'gastronomia', 'naturaleza', 'historia', 'ocio']).toContain(p.category);
      expect(p.visitMinutes[0]).toBeGreaterThanOrEqual(15);
      expect(p.visitMinutes[1]).toBeLessThanOrEqual(180);
      expect(p.visitMinutes[0]).toBeLessThanOrEqual(p.visitMinutes[1]);
      expect(p.effort).toBeGreaterThanOrEqual(1);
      expect(p.effort).toBeLessThanOrEqual(5);
      expect(typeof p.indoor).toBe('boolean');
      expect([true, false, null]).toContain(p.stepFree);
      expect(p.priceTier).toBeGreaterThanOrEqual(0);
      expect(p.priceTier).toBeLessThanOrEqual(3);

      expect(SOURCES).toContain(p.verified.source);
      expect(p.verified.url).toMatch(/^https:\/\//);
      expect(p.verified.checkedAt).toMatch(CHECKED_AT);
    }
  });

  it('las coordenadas son números finitos y caen cerca del centro de su ciudad', () => {
    for (const c of cities) {
      for (const p of c.places) {
        expect(Number.isFinite(p.lat)).toBe(true);
        expect(Number.isFinite(p.lng)).toBe(true);
        expect(Math.abs(p.lat)).toBeLessThanOrEqual(90);
        expect(Math.abs(p.lng)).toBeLessThanOrEqual(180);
        // 25 km da margen a parques/playas municipales; un error de objetivo lo superaría con creces
        expect(km(c.center, p)).toBeLessThan(25);
      }
    }
  });

  it('hay historia e imagen en prácticamente todas las fichas, con URLs https', () => {
    expect(all.filter(p => p.story).length).toBeGreaterThanOrEqual(170);
    expect(all.filter(p => p.image).length).toBeGreaterThanOrEqual(EXPECTED_PLACES - 5);
    for (const p of all) {
      if (p.story) {
        expect(p.story.length).toBeGreaterThanOrEqual(60);
        expect(p.story.length).toBeLessThanOrEqual(330);
      }
      if (p.image) {
        expect(p.image.url).toMatch(/^https:\/\//);
        expect(p.image.sourceUrl).toMatch(/^https:\/\//);
        expect(p.image.credit.length).toBeGreaterThan(0);
      }
    }
  });

  it('las joyas locales llevan perspectiva de guía local citada (Wikivoyage) y no copian el porqué', () => {
    const niches = all.filter(p => p.tier === 'nicho');
    const withSignal = all.filter(p => p.localSignals?.length);
    expect(niches.length).toBe(EXPECTED_CITIES * 2);
    expect(withSignal.length).toBeGreaterThanOrEqual(90);
    expect(niches.filter(p => p.localSignals?.length).length).toBeGreaterThanOrEqual(48);
    for (const p of withSignal) {
      for (const sig of p.localSignals!) {
        expect(sig.text.length).toBeGreaterThanOrEqual(40);
        expect(sig.text.length).toBeLessThanOrEqual(260);
        expect(sig.text).not.toBe(p.whyVisit);
        // Sin fragmentos sin sujeto: una cita empieza por mayúscula o por "Nombre: …"
        expect(sig.text).not.toMatch(/^(que|y|donde|cuando|mientras|tras|pero|aunque|también|además)\b/);
        expect(sig.text).toMatch(/^[A-ZÁÉÍÓÚÜÑ0-9¿¡«"']|^[^:]{2,}: /);
        expect(sig.source.source).toBe('wikivoyage');
        expect(sig.source.url).toMatch(/^https:\/\/es\.wikivoyage\.org\/wiki\//);
        expect(sig.source.checkedAt).toMatch(CHECKED_AT);
      }
    }
  });

  it('"Conecta con" apunta a lugares reales del mismo catálogo a ≤15 min a pie', () => {
    let withConnected = 0;
    for (const c of cities) {
      const byId = new Map(c.places.map(p => [p.id, p]));
      for (const p of c.places) {
        if (!p.connected?.length) continue;
        withConnected++;
        expect(p.connected.length).toBeLessThanOrEqual(3);
        const seen = new Set<string>();
        for (const conn of p.connected) {
          expect(conn.id).not.toBe(p.id);
          expect(byId.has(conn.id)).toBe(true);
          expect(conn.name).toBe(byId.get(conn.id)!.name);
          expect(Number.isInteger(conn.walkMinutes)).toBe(true);
          expect(conn.walkMinutes).toBeGreaterThanOrEqual(1);
          expect(conn.walkMinutes).toBeLessThanOrEqual(15);
          expect(seen.has(conn.id)).toBe(false);
          seen.add(conn.id);
        }
      }
    }
    expect(withConnected).toBeGreaterThanOrEqual(100);
  });

  it('incluye tiempos a pie reales (Valhalla) en casi todas las ciudades', () => {
    const withWalk = cities.filter(c => c.walkTimes);
    expect(withWalk.length).toBeGreaterThanOrEqual(48);
    for (const c of withWalk) {
      const wt = c.walkTimes!;
      expect(wt.provider).toBe('valhalla-pedestrian');
      expect(wt.checkedAt).toMatch(CHECKED_AT);
      expect(wt.placeIds).toEqual(c.places.map(p => p.id));
      expect(wt.minutes.length).toBe(c.places.length + 1);
      for (let i = 0; i < wt.minutes.length; i++) {
        expect(wt.minutes[i].length).toBe(c.places.length + 1);
        expect(wt.minutes[i][i]).toBe(0);
        for (let j = 0; j < wt.minutes.length; j++) {
          if (i === j) continue;
          const v = wt.minutes[i][j];
          if (v !== null) {
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(1);
            expect(v).toBeLessThanOrEqual(300);
          }
        }
      }
    }
  });

  it('no queda ningún lugar genérico inventado', () => {
    const banned = [/centro histórico$/i, /zona cultural$/i, /parque principal$/i, / — /];
    for (const p of all) {
      for (const re of banned) expect(p.name).not.toMatch(re);
      expect(p.name).not.toMatch(/\d{10,}/); // ids tipo Date.now()
    }
  });

  it('resuelve las 51 ciudades con alias ES/EN, y no inventa para zonas fuera del catálogo', () => {
    expect(resolveCity('madrid')).toBe('madrid');
    expect(resolveCity('Madrid centro')).toBe('madrid');
    expect(resolveCity('Roma')).toBe('rome');
    expect(resolveCity('Tokio')).toBe('tokyo');
    expect(resolveCity('nyc')).toBe('new-york');
    expect(resolveCity('Córdoba')).toBe('cordoba');
    expect(resolveCity('san sebastian')).toBe('san-sebastian');
    expect(resolveCity('Lisboa')).toBe('lisbon');
    expect(resolveCity('florencia')).toBe('florencia');
    expect(resolveCity('Florence')).toBe('florencia');
    expect(resolveCity('oporto')).toBe('oporto');
    expect(resolveCity('porto')).toBe('oporto');
    expect(resolveCity('Bangkok')).toBe('bangkok');
    expect(resolveCity('Sídney')).toBe('sidney');
    expect(resolveCity('sydney')).toBe('sidney');
    expect(resolveCity('Ciudad de México')).toBe('ciudad-de-mexico');
    expect(resolveCity('CDMX')).toBe('ciudad-de-mexico');
    expect(resolveCity('Viena')).toBe('viena');
    expect(resolveCity('Prague')).toBe('praga');
    expect(resolveCity('Nápoles')).toBe('napoles');
    expect(resolveCity('Santiago de Compostela')).toBe('santiago-de-compostela');
    expect(resolveCity('Segovia')).toBe('segovia');
    expect(resolveCity('Salamanca')).toBe('salamanca');
    expect(resolveCity('Cuenca')).toBe('cuenca');
    expect(resolveCity('Cádiz')).toBe('cadiz');
    expect(resolveCity('Alicante')).toBe('alicante');
    expect(resolveCity('Palma de Mallorca')).toBe('palma-de-mallorca');
    expect(resolveCity('Cáceres')).toBe('caceres');
    expect(resolveCity('San Cristóbal de La Laguna')).toBe('san-cristobal-de-la-laguna');
    expect(resolveCity('Ronda')).toBe('ronda');
    expect(resolveCity('Tarragona')).toBe('tarragona');
    expect(resolveCity('Mérida')).toBe('merida');
    expect(resolveCity('')).toBeNull();
    expect(resolveCity('xyzzy')).toBeNull();
    expect(listCities().length).toBe(EXPECTED_CITIES);
    expect(getCity('rome').places.length).toBe(5);
    expect(getCity('florencia').places.length).toBe(5);
    expect((getCity('florencia').places as Place[]).filter(p => p.tier === 'nicho').length).toBe(2);
    expect(getCity('atlantis')).toBeNull();
  });
});
