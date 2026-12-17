import { describe, it, expect } from 'vitest';
import { keepVerifiedRanking } from '../src/domain/guard';

describe('guardia contra alucinaciones', () => {
  const candidates = [{ id: 'wd:Q1123493' }, { id: 'wd:Q160112' }, { id: 'wd:Q1794858' }];

  it('solo deja pasar ids presentes en los candidatos reales', () => {
    const llm = [
      { id: 'wd:Q160112', why: 'Museo top' },
      { id: 'wd:Q999999', why: 'Lugar inventado' },
      { id: 'wd:Q1794858' },
    ];
    expect(keepVerifiedRanking(candidates, llm)).toEqual([
      { id: 'wd:Q160112', why: 'Museo top' },
      { id: 'wd:Q1794858' },
    ]);
  });

  it('elimina duplicados y basura', () => {
    const llm = [{ id: 'wd:Q160112' }, { id: 'wd:Q160112' }, 'texto', null, { why: 'sin id' }, { id: 42 }];
    expect(keepVerifiedRanking(candidates, llm)).toEqual([{ id: 'wd:Q160112' }]);
  });

  it('si la salida no es un array, no devuelve nada', () => {
    expect(keepVerifiedRanking(candidates, { id: 'wd:Q160112' })).toEqual([]);
    expect(keepVerifiedRanking(candidates, 'hola')).toEqual([]);
    expect(keepVerifiedRanking(candidates, null)).toEqual([]);
  });

  it('recorta el porqué a 160 caracteres', () => {
    const long = 'x'.repeat(300);
    const out = keepVerifiedRanking(candidates, [{ id: 'wd:Q160112', why: long }]);
    expect(out[0].why?.length).toBe(160);
  });
});
