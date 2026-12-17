// src/domain/types.ts — contrato del catálogo y del motor (sin dependencias)

export type Category = 'cultura' | 'gastronomia' | 'naturaleza' | 'historia' | 'ocio' | 'arquitectura';
export type Tier = 'iconico' | 'popular' | 'nicho';
export type MobilityMode = 'walk' | 'public' | 'car' | 'bike';
export type EnergyLevel = 'baja' | 'media' | 'alta';
export type Rhythm = 'tranquilo' | 'equilibrado' | 'intensivo';
export type Slot = 'manana' | 'tarde' | 'noche';
export type SourceKind = 'wikidata' | 'wikipedia' | 'wikivoyage' | 'osm' | 'official' | 'editorial';

export interface LatLng { lat: number; lng: number }

export interface SourceRef {
  source: SourceKind;
  url: string;
  checkedAt: string; // ISO date (YYYY-MM-DD)
}

export interface ConnectedPlace {
  id: string;
  name: string;
  walkMinutes: number; // estimación editorial a pie desde este lugar
}

export interface WalkTimes {
  provider: string;             // p. ej. 'valhalla-pedestrian' (matriz precalculada)
  checkedAt: string;            // ISO date (YYYY-MM-DD)
  coords: LatLng[];             // índice 0 = centro de la ciudad; 1..n = lugares
  minutes: (number | null)[][]; // minutos a pie; null = sin dato (se usa la estimación)
}

export interface LocalSignal {
  text: string;      // parafraseo o cita breve, nunca inventada
  source: SourceRef;
}

export interface Place extends LatLng {
  id: string;                 // "wd:Q1123493" | "osm:node/123"
  name: string;
  cityId: string;
  category: Category;
  tier: Tier;
  whyVisit: string;           // obligatorio: por qué merece la pena
  story?: string;             // anécdota o contexto real; solo con fuente
  localSignals?: LocalSignal[];
  connected?: ConnectedPlace[]; // lugares del mismo catálogo a poca distancia a pie
  visitMinutes: [number, number]; // estimación editorial
  effort: 1 | 2 | 3 | 4 | 5;      // estimación editorial (1 = paseo, 5 = muy exigente)
  indoor: boolean;
  stepFree: boolean | null;   // null = sin verificar (no se promete accesibilidad)
  priceTier: 0 | 1 | 2 | 3;
  openingHours?: string;      // OSM opening_hours; ausente = sin verificar
  bestSlots?: Slot[];
  verified: SourceRef;        // existencia + coordenadas comprobadas
  image?: { url: string; credit: string; sourceUrl: string };
  rating?: { value: number; count: number; source: 'google' | 'tripadvisor' | 'internal' };
}

export interface CatalogCity {
  cityId: string;
  name: string;
  center: LatLng;
  catalogVersion: string;
  places: Place[];
}

export interface TripContext {
  cityId: string;
  base: LatLng;
  startMinutes: number;       // minutos desde medianoche (600 = 10:00)
  availableMinutes: number;   // 240 = medio día
  mobility: { mode: MobilityMode; maxLegMinutes: number; stepFree: boolean };
  energy: { level: EnergyLevel; rhythm: Rhythm };
  interests?: Category[];
  visitedIds?: string[];
  walkTimes?: WalkTimes;         // matriz real de tiempos a pie (opcional)
}

export interface ScheduledStop {
  place: Place;
  arriveAt: number;           // minutos desde medianoche
  leaveAt: number;
  travelMinutes: number;
  visitMinutes: number;
  reasons: string[];
}

export interface DayPlan {
  stops: ScheduledStop[];
  totalMinutes: number;
  energyLeft: number;
  warnings: string[];
}
