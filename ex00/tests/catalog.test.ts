import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const catalog = require('../data/cities/index.js');
const { resolveCity, getCity, listCities } = require('../services/catalog.js');

interface Place {
  id: string; name: string; cityId: string; category: string; tier: string;
  whyVisit: string; story?: string; lat: number; lng: number;
  visitMinutes: [number, number]; effort: number; indoor: boolean;
  stepFree: boolean | null; priceTier: number;
  verified: { source: string; url: string; checkedAt: string };
  image?: { url: string; credit: string; sourceUrl: string };
}

interface City { cityId: string; name: string; center: { lat: number; lng: number }; catalogVersion: string; places: Place[] }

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
  it('cubre 17 ciudades con 3 lugares cada una', () => {
    expect(cities.length).toBe(17);
    expect(all.length).toBe(51);
    expect(CATALOG_VERSION.test(catalog.version)).toBe(true);
    for (const c of cities) {
      expect(c.places.length).toBe(3);
      expect(c.places.every(p => p.cityId === c.cityId)).toBe(true);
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
      expect(['iconico', 'popular', 'nicho']).toContain(p.tier);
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
    expect(all.filter(p => p.story).length).toBeGreaterThanOrEqual(50);
    expect(all.filter(p => p.image).length).toBeGreaterThanOrEqual(51);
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

  it('no queda ningún lugar genérico inventado', () => {
    const banned = [/centro histórico$/i, /zona cultural$/i, /parque principal$/i, / — /];
    for (const p of all) {
      for (const re of banned) expect(p.name).not.toMatch(re);
      expect(p.name).not.toMatch(/\d{10,}/); // ids tipo Date.now()
    }
  });

  it('resuelve ciudad con alias y acentos, y no inventa para ciudades fuera del catálogo', () => {
    expect(resolveCity('madrid')).toBe('madrid');
    expect(resolveCity('Madrid centro')).toBe('madrid');
    expect(resolveCity('Roma')).toBe('rome');
    expect(resolveCity('Tokio')).toBe('tokyo');
    expect(resolveCity('nyc')).toBe('new-york');
    expect(resolveCity('Córdoba')).toBe('cordoba');
    expect(resolveCity('san sebastian')).toBe('san-sebastian');
    expect(resolveCity('Lisboa')).toBe('lisbon');
    expect(resolveCity('florencia')).toBeNull();
    expect(resolveCity('oporto')).toBeNull();
    expect(resolveCity('')).toBeNull();
    expect(listCities().length).toBe(17);
    expect(getCity('rome').places.length).toBe(3);
    expect(getCity('florencia')).toBeNull();
  });
});
