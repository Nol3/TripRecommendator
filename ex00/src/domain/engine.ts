// src/domain/engine.ts — motor determinista: lugar + tiempo + movilidad + energía
import type {
  Place, TripContext, DayPlan, ScheduledStop, LatLng,
  MobilityMode, EnergyLevel, Rhythm, Slot,
} from './types';

const SPEED_KMH: Record<MobilityMode, number> = { walk: 4.2, bike: 14, public: 18, car: 26 };
const DETOUR: Record<MobilityMode, number> = { walk: 1.3, bike: 1.35, public: 1.45, car: 1.4 };
const OVERHEAD_MIN: Record<MobilityMode, number> = { walk: 0, bike: 3, public: 8, car: 5 };
const MODE_LABEL: Record<MobilityMode, string> = {
  walk: 'andando', bike: 'en bici', public: 'en transporte público', car: 'en coche',
};

const ENERGY_BUDGET: Record<EnergyLevel, number> = { baja: 4, media: 7, alta: 10 };
const MAX_STOPS: Record<Rhythm, number> = { tranquilo: 3, equilibrado: 5, intensivo: 7 };
// Coste energético extra según esfuerzo 1..5 (cuestas, escaleras, caminatas largas)
const EFFORT_COST = [0, 0.4, 0.65, 0.9, 1.2, 1.6] as const;
const SLOT_LABEL: Record<Slot, string> = { manana: 'mañana', tarde: 'tarde', noche: 'noche' };
const MIN_SCORE = 35;
const DEG = Math.PI / 180;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export type WalkLookup = (from: LatLng, to: LatLng) => number | null;

// Índice de la matriz real de tiempos a pie por coordenadas (6 decimales)
function walkLookup(ctx: TripContext): WalkLookup | undefined {
  const wt = ctx.walkTimes;
  if (!wt || !wt.coords?.length || !wt.minutes?.length) return undefined;
  const key = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const index = new Map<string, number>();
  wt.coords.forEach((c, i) => { index.set(key(c), i); });
  return (from, to) => {
    const i = index.get(key(from));
    const j = index.get(key(to));
    if (i === undefined || j === undefined || i === j) return null;
    const value = wt.minutes[i]?.[j];
    return typeof value === 'number' && value > 0 ? value : null;
  };
}

export function travelMinutes(
  from: LatLng, to: LatLng, mode: MobilityMode, getWalk?: WalkLookup,
): number {
  // A pie con matriz real (calles OSM) si existe el par; si no, estimación por distancia
  if (mode === 'walk' && getWalk) {
    const real = getWalk(from, to);
    if (real !== null) return Math.max(1, Math.round(real));
  }
  const km = haversineKm(from, to) * DETOUR[mode];
  return Math.max(1, Math.round((km / SPEED_KMH[mode]) * 60 + OVERHEAD_MIN[mode]));
}

export function visitMinutes(p: Place): number {
  return Math.round((p.visitMinutes[0] + p.visitMinutes[1]) / 2);
}

export function energyCost(p: Place, minutes = visitMinutes(p)): number {
  const base = (minutes / 60) * 1.1;
  return round1((p.indoor ? base * 0.8 : base) + EFFORT_COST[p.effort]);
}

export function slotAt(clockMinutes: number): Slot {
  if (clockMinutes < 13 * 60) return 'manana';
  if (clockMinutes < 18 * 60) return 'tarde';
  return 'noche';
}

function quality(p: Place): number {
  if (!p.rating) return 0.55; // sin dato real: prior neutral, nunca rating inventado
  const { value, count } = p.rating;
  const bayes = (value * count + 3.9 * 25) / (count + 25);
  return clamp((bayes - 3.5) / 1.5, 0, 1);
}

function affinity(p: Place, ctx: TripContext): number {
  if (!ctx.interests?.length) return 0.5;
  return ctx.interests.includes(p.category) ? 1 : 0.2;
}

// Primero los imprescindibles; el nicho entra como guinda desde la 3.ª parada
function tierFit(p: Place, chosen: Place[]): number {
  const needNiche = chosen.length >= 2 && !chosen.some(c => c.tier === 'nicho');
  if (p.tier === 'nicho') return needNiche ? 1 : 0.65;
  if (p.tier === 'iconico') return chosen.filter(c => c.tier === 'iconico').length >= 2 ? 0.45 : 0.9;
  return 0.75;
}

function slotFit(p: Place, slot: Slot): number {
  if (!p.bestSlots?.length) return 0.7;
  return p.bestSlots.includes(slot) ? 1 : 0.6;
}

// Filtros duros: nada entra al plan si incumple movilidad, tiempo, energía o preferencias
export function isFeasible(
  p: Place, ctx: TripContext, from: LatLng, minutesLeft: number, energyLeft: number, getWalk?: WalkLookup,
): boolean {
  if (ctx.visitedIds?.includes(p.id)) return false;
  // Quien pide accesibilidad solo ve lugares confirmados como sin escalones
  if (ctx.mobility.stepFree && p.stepFree !== true) return false;
  const travel = travelMinutes(from, p, ctx.mobility.mode, getWalk);
  if (travel > ctx.mobility.maxLegMinutes) return false;
  const vmin = visitMinutes(p);
  if (travel + vmin > minutesLeft) return false;
  return energyCost(p, vmin) <= energyLeft;
}

export interface ScoreResult { score: number; reasons: string[] }

export function scorePlace(
  p: Place, ctx: TripContext, from: LatLng, clock: number, minutesLeft: number, chosen: Place[],
  getWalk?: WalkLookup,
): ScoreResult {
  const vmin = visitMinutes(p);
  const travel = travelMinutes(from, p, ctx.mobility.mode, getWalk);
  const slot = slotAt(clock + travel);
  const utility = 0.35 * affinity(p, ctx) + 0.25 * quality(p)
    + 0.20 * tierFit(p, chosen) + 0.20 * slotFit(p, slot);
  const budget = ENERGY_BUDGET[ctx.energy.level];
  const timePressure = clamp((travel + vmin) / Math.max(minutesLeft, 1), 0, 1);
  const score = 100 * (utility - 0.20 * timePressure - 0.12 * (energyCost(p, vmin) / budget));

  const reasons = [
    `A ${travel} min ${MODE_LABEL[ctx.mobility.mode]} ${chosen.length === 0 ? 'desde tu punto de partida' : 'de tu parada anterior'}`,
    `${vmin} min de visita · esfuerzo ${p.effort}/5`,
    p.bestSlots?.includes(slot) ? `Mejor franja: ${SLOT_LABEL[slot]}` : `Encaja en la franja de ${SLOT_LABEL[slot]}`,
  ];
  if (p.tier === 'nicho') reasons.push('Joya local: fuera del circuito masivo');
  reasons.push(p.rating
    ? `Valoración ${p.rating.value} (${p.rating.count} opiniones, ${p.rating.source})`
    : 'Sin valoración verificada: no se ha inventado ninguna');
  return { score: round1(score), reasons };
}

export function buildDay(ctx: TripContext, places: Place[]): DayPlan {
  let clock = ctx.startMinutes;
  let minutesLeft = ctx.availableMinutes;
  let energyLeft = ENERGY_BUDGET[ctx.energy.level];
  let cursor: LatLng = ctx.base;
  const chosen: Place[] = [];
  const stops: ScheduledStop[] = [];
  const warnings: string[] = [];
  const getWalk = walkLookup(ctx);

  while (stops.length < MAX_STOPS[ctx.energy.rhythm]) {
    const pool = places.filter(p => !chosen.includes(p)
      && isFeasible(p, ctx, cursor, minutesLeft, energyLeft, getWalk));
    if (pool.length === 0) break;

    let best: { p: Place; s: ScoreResult } | null = null;
    for (const p of pool) {
      const s = scorePlace(p, ctx, cursor, clock, minutesLeft, chosen, getWalk);
      if (!best || s.score > best.s.score) best = { p, s };
    }
    if (!best || best.s.score < MIN_SCORE) break;

    const p = best.p;
    const travel = travelMinutes(cursor, p, ctx.mobility.mode, getWalk);
    const vmin = visitMinutes(p);
    const arriveAt = clock + travel;
    stops.push({
      place: p, arriveAt, leaveAt: arriveAt + vmin,
      travelMinutes: travel, visitMinutes: vmin, reasons: best.s.reasons,
    });
    chosen.push(p);
    clock = arriveAt + vmin;
    minutesLeft -= travel + vmin;
    energyLeft -= energyCost(p, vmin);
    cursor = { lat: p.lat, lng: p.lng };
  }

  if (stops.length > 0 && energyLeft < 1 && minutesLeft >= 45) {
    warnings.push('Energía baja: queda tiempo pero conviene una pausa (café, parque o mirador) antes de otra visita.');
  }
  if (stops.length === 0) {
    warnings.push('No hay ningún lugar verificado que encaje con este tiempo, movilidad y energía.');
  }
  return {
    stops,
    totalMinutes: ctx.availableMinutes - minutesLeft,
    energyLeft: round1(energyLeft),
    warnings,
  };
}

export function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
