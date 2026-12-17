import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import {
  haversineKm, travelMinutes, energyCost, visitMinutes,
  isFeasible, scorePlace, buildDay, formatClock,
} from '../src/domain/engine';
import type { Place, TripContext } from '../src/domain/types';

const require = createRequire(import.meta.url);
const catalog = require('../data/cities/index.js');
const madrid = catalog.cities.madrid;

const places = madrid.places as Place[];
const base = madrid.center as { lat: number; lng: number };

function ctx(over: Partial<TripContext> = {}): TripContext {
  return {
    cityId: 'madrid',
    base,
    startMinutes: 600,
    availableMinutes: 240,
    mobility: { mode: 'walk', maxLegMinutes: 30, stepFree: false },
    energy: { level: 'media', rhythm: 'equilibrado' },
    ...over,
  };
}

function place(over: Partial<Place> = {}): Place {
  return {
    id: 'test:1', name: 'Sitio de prueba', cityId: 'madrid', category: 'cultura', tier: 'popular',
    whyVisit: 'Porque sí, para una prueba del motor de itinerario.', lat: 40.4168, lng: -3.7038,
    visitMinutes: [60, 60], effort: 2, indoor: true, stepFree: true, priceTier: 0,
    verified: { source: 'osm', url: 'https://www.openstreetmap.org/', checkedAt: '2026-12-17' },
    ...over,
  };
}

describe('distancias y tiempos', () => {
  it('haversine da distancias realistas', () => {
    const sol = { lat: 40.4168, lng: -3.7038 };
    const plaza = { lat: 40.4155, lng: -3.7074 };
    const km = haversineKm(sol, plaza);
    expect(km).toBeGreaterThan(0.25);
    expect(km).toBeLessThan(0.45);
  });

  it('a pie aplica rodeo y redondea', () => {
    const sol = { lat: 40.4168, lng: -3.7038 };
    const plaza = { lat: 40.4155, lng: -3.7074 };
    expect(travelMinutes(sol, plaza, 'walk')).toBe(6);
    expect(travelMinutes(sol, plaza, 'bike')).toBeLessThan(travelMinutes(sol, plaza, 'walk'));
  });

  it('un desplazamiento mínimo nunca tarda 0 minutos', () => {
    expect(travelMinutes({ lat: 40.4168, lng: -3.7038 }, { lat: 40.4168, lng: -3.7038 }, 'walk')).toBe(1);
  });
});

describe('coste energético', () => {
  it('interior cuesta menos que exterior (a igual esfuerzo y minutos)', () => {
    const inside = place({ indoor: true });
    const outside = place({ indoor: false });
    expect(energyCost(inside)).toBeLessThan(energyCost(outside));
  });

  it('más esfuerzo y más minutos cuestan más', () => {
    expect(energyCost(place({ effort: 5 }))).toBeGreaterThan(energyCost(place({ effort: 1 })));
    expect(energyCost(place({ visitMinutes: [120, 120] }))).toBeGreaterThan(energyCost(place({ visitMinutes: [30, 30] })));
  });

  it('visitMinutes usa el punto medio del rango', () => {
    expect(visitMinutes(place({ visitMinutes: [20, 40] }))).toBe(30);
  });
});

describe('filtros duros', () => {
  it('quien marca sin escalones no recibe lugares sin verificar (null)', () => {
    const p = place({ stepFree: null });
    const c = ctx({ mobility: { mode: 'walk', maxLegMinutes: 30, stepFree: true } });
    expect(isFeasible(p, c, base, 240, 10)).toBe(false);
    expect(isFeasible(place({ stepFree: true }), c, base, 240, 10)).toBe(true);
  });

  it('excluye lugares ya visitados', () => {
    const p = place({ id: 'wd:Q1123493' });
    expect(isFeasible(p, ctx({ visitedIds: ['wd:Q1123493'] }), base, 240, 10)).toBe(false);
  });

  it('excluye si no cabe el trayecto o la visita o falta energía', () => {
    const far = place({ lat: 40.55, lng: -3.7038 });
    expect(isFeasible(far, ctx(), base, 240, 10)).toBe(false);
    expect(isFeasible(place(), ctx(), base, 30, 10)).toBe(false);
    expect(isFeasible(place(), ctx(), base, 240, 0.1)).toBe(false);
  });
});

describe('puntuación', () => {
  it('normaliza a 0–100 y explica cada recomendación', () => {
    const s = scorePlace(place(), ctx({ interests: ['cultura'] }), base, 600, 240, []);
    expect(s.score).toBeGreaterThan(0);
    expect(s.score).toBeLessThanOrEqual(100);
    expect(s.reasons.length).toBeGreaterThanOrEqual(3);
    expect(s.reasons.join(' ')).toContain('Sin valoración verificada');
  });

  it('un interés afín puntúa más alto que uno que no encaja', () => {
    const p = place({ category: 'cultura' });
    const afin = scorePlace(p, ctx({ interests: ['cultura'] }), base, 600, 240, []).score;
    const noAfin = scorePlace(p, ctx({ interests: ['naturaleza'] }), base, 600, 240, []).score;
    expect(afin).toBeGreaterThan(noAfin);
  });
});

describe('plan de día con Madrid real', () => {
  it('medio día (240 min): imprescindibles y una joya local cercana, sin pasarse del tiempo', () => {
    const plan = buildDay(ctx(), places);
    expect(plan.stops.map(s => s.place.name)).toEqual(['Plaza Mayor', 'Puerta del Sol', 'Museo del Prado']);
    expect(plan.stops[0].reasons.join(' ')).toContain('punto de partida');
    expect(plan.stops[1].reasons.join(' ')).toContain('parada anterior');
    expect(plan.stops[1].place.tier).toBe('nicho');
    expect(plan.stops[1].reasons.join(' ')).toContain('Joya local');
    expect(plan.totalMinutes).toBeLessThanOrEqual(240);
    expect(plan.energyLeft).toBeGreaterThan(0);
    for (const stop of plan.stops) {
      expect(stop.leaveAt).toBeGreaterThan(stop.arriveAt);
      expect(stop.travelMinutes).toBeGreaterThan(0);
      expect(stop.reasons.length).toBeGreaterThan(0);
    }
  });

  it('dos horas con energía baja: plan corto y válido', () => {
    const plan = buildDay(ctx({
      availableMinutes: 120, startMinutes: 660,
      mobility: { mode: 'walk', maxLegMinutes: 20, stepFree: false },
      energy: { level: 'baja', rhythm: 'tranquilo' },
    }), places);
    expect(plan.stops.length).toBeGreaterThanOrEqual(1);
    expect(plan.totalMinutes).toBeLessThanOrEqual(120);
  });

  it('si se pide sin escalones y no hay dato verificado, no se promete accesibilidad', () => {
    const plan = buildDay(ctx({
      availableMinutes: 120,
      mobility: { mode: 'walk', maxLegMinutes: 20, stepFree: true },
    }), places);
    // Las 200 fichas tienen stepFree: null (sin verificar) hasta tener una fuente de accesibilidad
    expect(plan.stops).toEqual([]);
    expect(plan.warnings[0]).toContain('No hay ningún lugar verificado');
  });

  it('día completo con energía alta: al menos 3 paradas y sin repetir', () => {
    const plan = buildDay(ctx({
      availableMinutes: 480, startMinutes: 570,
      energy: { level: 'alta', rhythm: 'equilibrado' },
      interests: ['historia', 'cultura', 'naturaleza'],
    }), places);
    expect(plan.stops.length).toBeGreaterThanOrEqual(3);
    const ids = plan.stops.map(s => s.place.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (let i = 1; i < plan.stops.length; i++) {
      expect(plan.stops[i].arriveAt).toBeGreaterThan(plan.stops[i - 1].leaveAt);
    }
  });

  it('usa la matriz real a pie cuando el contexto trae walkTimes y cae a la estimación si falta', () => {
    const center = { lat: 40.4168, lng: -3.7038 };
    const plaza = { lat: 40.415456, lng: -3.707381 };
    const prado = { lat: 40.413702, lng: -3.693978 };
    const matrix: (number | null)[][] = [
      [0, 42, 7],
      [42, 0, 99],
      [7, 99, 0],
    ];
    const walkTimes = {
      provider: 'test', checkedAt: '2026-12-17',
      coords: [center, plaza, prado], minutes: matrix,
    };
    const p1 = place({ id: 't:plaza', name: 'Plaza de prueba', lat: plaza.lat, lng: plaza.lng, visitMinutes: [10, 10] });
    const p2 = place({ id: 't:prado', name: 'Prado de prueba', lat: prado.lat, lng: prado.lng, visitMinutes: [10, 10] });
    const c = ctx({
      base: center, walkTimes, availableMinutes: 200,
      mobility: { mode: 'walk', maxLegMinutes: 120, stepFree: false },
    });
    // La función pura sin matriz sigue estimando por distancia
    expect(travelMinutes(center, plaza, 'walk')).toBeGreaterThan(1);
    expect(travelMinutes(center, plaza, 'walk')).toBeLessThan(20);
    const plan = buildDay(c, [p1, p2]);
    // Elige primero el más cercano (Prado, 7 min desde el centro) y luego Plaza (99 min desde Prado)
    expect(plan.stops.map(s => s.travelMinutes)).toEqual([7, 99]);
    // Y un tramo de 99 min no es factible con máximo de 50
    expect(isFeasible(p2, { ...c, mobility: { mode: 'walk', maxLegMinutes: 50, stepFree: false } }, plaza, 200, 10,
      (from, to) => (from.lat === plaza.lat && to.lat === prado.lat ? 99 : null))).toBe(false);
  });

  it('con la matriz real de Madrid el plan sigue siendo válido y respeta la matriz', () => {
    const raw = (madrid as unknown as { walkTimes: { provider: string; checkedAt: string; minutes: number[][] } }).walkTimes;
    const realCtx = ctx({
      walkTimes: {
        provider: raw.provider, checkedAt: raw.checkedAt,
        coords: [base, ...places.map(p => ({ lat: p.lat, lng: p.lng }))],
        minutes: raw.minutes,
      },
    });
    const plan = buildDay(realCtx, places);
    expect(plan.stops.length).toBeGreaterThanOrEqual(2);
    const first = plan.stops[0];
    const idx = places.findIndex(p => p.id === first.place.id) + 1;
    expect(first.travelMinutes).toBe(raw.minutes[0][idx]);
    for (const stop of plan.stops) {
      expect(stop.leaveAt).toBeGreaterThan(stop.arriveAt);
      expect(stop.arriveAt + stop.visitMinutes).toBe(stop.leaveAt);
    }
  });

  it('es determinista', () => {
    expect(buildDay(ctx(), places)).toEqual(buildDay(ctx(), places));
  });

  it('devuelve aviso honesto si no cabe nada', () => {
    const plan = buildDay(ctx({ availableMinutes: 30 }), [place({ lat: 40.6, lng: -3.5 })]);
    expect(plan.stops).toEqual([]);
    expect(plan.warnings[0]).toContain('No hay ningún lugar verificado');
  });

  it('formatea la hora como HH:MM', () => {
    expect(formatClock(600)).toBe('10:00');
    expect(formatClock(605)).toBe('10:05');
    expect(formatClock(24 * 60)).toBe('00:00');
  });
});
