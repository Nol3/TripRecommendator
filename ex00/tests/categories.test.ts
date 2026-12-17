import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { normalizeCategory, matchesCategory, CHIPS } from '../services/categories';

const require = createRequire(import.meta.url);
const catalog = require('../data/cities/index.js');

describe('categorías canónicas', () => {
  it('normaliza los alias heredados de la BD', () => {
    expect(normalizeCategory('histórico')).toBe('historia');
    expect(normalizeCategory('historia')).toBe('historia');
    expect(normalizeCategory('arquitectura')).toBe('cultura');
    expect(normalizeCategory('Gastronomía')).toBe('gastronomia');
    expect(normalizeCategory('naturaleza')).toBe('naturaleza');
    expect(normalizeCategory('ocio')).toBe('ocio');
  });

  it('rechaza categorías desconocidas', () => {
    expect(normalizeCategory('otra')).toBeNull();
    expect(normalizeCategory('')).toBeNull();
    expect(normalizeCategory(undefined)).toBeNull();
  });

  it('el filtro por chip ya no depende de includes()', () => {
    expect(matchesCategory('histórico', 'historia')).toBe(true);
    expect(matchesCategory('arquitectura', 'cultura')).toBe(true);
    expect(matchesCategory('histórico', 'cultura')).toBe(false);
    expect(matchesCategory('cultura', 'historia')).toBe(false);
    expect(matchesCategory('historia', '')).toBe(true);
  });

  it('todos los chips declaran valores canónicos', () => {
    expect(CHIPS).toEqual(['cultura', 'gastronomia', 'naturaleza', 'historia', 'ocio']);
    for (const chip of CHIPS) expect(normalizeCategory(chip)).toBe(chip);
  });

  it('todas las fichas del catálogo usan una categoría con chip', () => {
    const cities = Object.values(catalog.cities) as Array<{ places: Array<{ category: string }> }>;
    const all = cities.flatMap(c => c.places);
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) {
      expect(CHIPS).toContain(normalizeCategory(p.category));
    }
  });
});
