"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.keepVerifiedRanking = keepVerifiedRanking;
function keepVerifiedRanking(candidates, llmOutput) {
    if (!Array.isArray(llmOutput))
        return [];
    const valid = new Set(candidates.map(c => c.id));
    const seen = new Set();
    const out = [];
    for (const item of llmOutput) {
        if (!item || typeof item !== 'object')
            continue;
        const { id, why } = item;
        if (typeof id !== 'string' || !valid.has(id) || seen.has(id))
            continue;
        if (why !== undefined && typeof why !== 'string')
            continue;
        seen.add(id);
        out.push(why === undefined ? { id } : { id, why: why.slice(0, 160) });
    }
    return out;
}
