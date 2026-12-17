// src/domain/guard.ts — la salida del LLM solo puede ordenar candidatos reales
export interface RankedItem { id: string; why?: string }

export function keepVerifiedRanking(candidates: { id: string }[], llmOutput: unknown): RankedItem[] {
  if (!Array.isArray(llmOutput)) return [];
  const valid = new Set(candidates.map(c => c.id));
  const seen = new Set<string>();
  const out: RankedItem[] = [];
  for (const item of llmOutput) {
    if (!item || typeof item !== 'object') continue;
    const { id, why } = item as { id?: unknown; why?: unknown };
    if (typeof id !== 'string' || !valid.has(id) || seen.has(id)) continue;
    if (why !== undefined && typeof why !== 'string') continue;
    seen.add(id);
    out.push(why === undefined ? { id } : { id, why: why.slice(0, 160) });
  }
  return out;
}
