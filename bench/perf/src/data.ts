// Deterministic data for every fixture, so both sides of a comparison render the same rows.

export const ROW = 32;

export function keys(count: number, prefix = "k"): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}${i}`);
}

export function board(columns: number, cards: number): Record<string, { id: string; title: string }[]> {
  const out: Record<string, { id: string; title: string }[]> = {};
  for (let c = 0; c < columns; c += 1) {
    out[`c${c}`] = Array.from({ length: cards }, (_, i) => ({ id: `c${c}-${i}`, title: `Card ${c}.${i}` }));
  }
  return out;
}

/** Row heights between 24 and 120 px, fixed per index: what a variable-height list renders. */
export function heightOf(index: number): number {
  return 24 + ((index * 2654435761) % 97);
}

export interface Message {
  readonly id: string;
  readonly height: number;
}

/** Messages `from` to `to - 1` (negative ids are older history), each with its own height. */
export function messages(from: number, to: number): Message[] {
  return Array.from({ length: to - from }, (_, i) => ({ id: `m${from + i}`, height: heightOf(from + i + 100000) }));
}

export const int = (params: URLSearchParams, name: string, fallback: number): number => Number(params.get(name) ?? fallback);
