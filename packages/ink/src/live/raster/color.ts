import { context2d, type InkCanvasFactory } from "../surface";

/** A CSS colour as premultiplication-ready RGBA in 0..1, parsed by the platform itself. */
export function colorParser(factory: InkCanvasFactory): (color: string) => readonly [number, number, number, number] {
  const ctx = context2d(factory(1, 1));
  const memo = new Map<string, readonly [number, number, number, number]>();
  return (color) => {
    const known = memo.get(color);
    if (known !== undefined) return known;
    ctx.fillStyle = "#000";
    ctx.fillStyle = color;
    const value = String(ctx.fillStyle);
    let rgba: readonly [number, number, number, number] = [0, 0, 0, 1];
    const hex = /^#([0-9a-f]{6})$/i.exec(value);
    const fn = /^rgba?\(([^)]+)\)$/i.exec(value);
    if (hex) {
      const n = Number.parseInt(hex[1]!, 16);
      rgba = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
    } else if (fn) {
      const parts = fn[1]!.split(",").map((part) => Number.parseFloat(part));
      rgba = [(parts[0] ?? 0) / 255, (parts[1] ?? 0) / 255, (parts[2] ?? 0) / 255, parts[3] ?? 1];
    }
    if (memo.size > 256) memo.clear();
    memo.set(color, rgba);
    return rgba;
  };
}
