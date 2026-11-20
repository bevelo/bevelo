// Path data interpolation: two `d` strings with the same command structure
// become one sampler that emits a `d` at any progress.
//
// The contract is deliberately narrow, because path data is a grammar, not a
// list of numbers:
//
// - Commands must match one-for-one, letter for letter, including implicit
//   repetition ("L 0 0 10 10" is two linetos). A path that needs restructuring
//   to morph — different segment counts, arcs, quadratic/cubic mixes — is
//   rejected with the index where they diverge, not silently approximated.
// - Arc commands (A/a) are rejected outright: there is no honest linear
//   interpolation of an arc's flag pair, and a morph that guesses is a morph
//   that lies. Motion's own path morphing draws the same line.
// - Relative commands interpolate their offsets directly: lerping relative
//   deltas between identically-structured paths equals lerping the absolutes,
//   so no normalisation pass is needed — and none is done, which keeps the
//   output's spelling as close to the input's as the numbers allow.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** One drawing command with its numeric parameters, in path order. */
interface PathCommand {
  readonly letter: string;
  readonly values: readonly number[];
}

/** Parameter count per command letter, arcs excluded (rejected before this is read). */
const COMMAND_ARITY: Readonly<Record<string, number>> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  Z: 0,
};

/** Numbers and command letters, in order. Exponents and signed decimals included. */
const TOKEN = /[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;

function tokenize(d: string): string[] {
  const tokens = d.match(TOKEN) ?? [];
  // Whatever the tokeniser did not claim and whitespace/commas do not explain
  // is a character this parser does not understand — reject it here rather
  // than silently dropping it mid-path.
  const leftovers = d.replace(TOKEN, "").replace(/[\s,]/g, "");
  if (leftovers !== "") {
    throw new TypeError("morphPath: cannot parse path data near " + JSON.stringify(leftovers.slice(0, 12)));
  }
  return tokens;
}

/**
 * Expands `d` into one entry per drawing command, resolving implicit
 * repetition (a letter applies until the next letter) and the moveto rule
 * (coordinate pairs after the first in an M run are linetos).
 */
function parsePath(d: string): PathCommand[] {
  const tokens = tokenize(d);
  const commands: PathCommand[] = [];
  let letter = "";
  let index = 0;
  // Coordinate pairs inside one moveto run: the first is the moveto, the rest
  // are linetos. Reset whenever a new command letter is read, so a later
  // explicit M starts a fresh subpath rather than continuing the last one.
  let movetoPairs = 0;

  const arityOf = (l: string): number => {
    const upper = l.toUpperCase();
    if (upper === "A") {
      throw new TypeError(
        "morphPath: arc commands (A/a) cannot be interpolated — resample the path to cubics first",
      );
    }
    const arity = COMMAND_ARITY[upper];
    if (arity === undefined) {
      throw new TypeError("morphPath: unsupported command " + JSON.stringify(l));
    }
    return arity;
  };

  while (index < tokens.length) {
    const token = tokens[index] as string;
    if (/^[a-zA-Z]$/.test(token)) {
      letter = token;
      movetoPairs = 0;
      index += 1;
      if (letter.toUpperCase() === "Z") {
        commands.push({ letter, values: [] });
        letter = "";
        continue;
      }
    } else if (letter === "") {
      throw new TypeError("morphPath: path data starts with a number, not a command");
    }

    const arity = arityOf(letter);
    if (arity === 0) continue;
    if (index + arity > tokens.length) {
      throw new TypeError("morphPath: command " + letter + " is missing parameters");
    }
    const values: number[] = [];
    for (let slot = 0; slot < arity; slot += 1) {
      const raw = tokens[index + slot] as string;
      if (/^[a-zA-Z]$/.test(raw)) {
        throw new TypeError("morphPath: command " + letter + " has a letter where a number belongs");
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        throw new TypeError("morphPath: command " + letter + " has a non-numeric parameter " + JSON.stringify(raw));
      }
      values.push(value);
    }
    index += arity;

    // A moveto's later coordinate pairs are linetos, per the path grammar.
    let effective = letter;
    if (letter.toUpperCase() === "M") {
      movetoPairs += 1;
      if (movetoPairs > 1) effective = letter === "M" ? "L" : "l";
    }
    commands.push({ letter: effective, values });
  }
  return commands;
}

/** A sampled path morph. `at` is pure: same progress in, same `d` out, any order. */
export interface PathMorph {
  /** Commands per path — the structure both inputs were required to share. */
  readonly commands: number;
  /** The `d` string at `progress` (0 = from, 1 = to; clamped outside). */
  at(progress: number): string;
}

/** Compact number for path data: 3 decimals, trailing zeros stripped. */
function format(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function serialize(commands: readonly PathCommand[]): string {
  let out = "";
  for (const command of commands) {
    out += command.letter;
    for (const value of command.values) out += " " + format(value);
    if (command.letter.toUpperCase() !== "Z") out += " ";
  }
  return out.trim();
}

/**
 * Interpolates two path strings that share one command structure.
 *
 * The check is exact — same letters, same arity, same count — because a morph
 * between different structures has no honest answer, and the failure belongs
 * at setup where the host can resample, not mid-animation where it renders
 * garbage. Rejected: normalising both paths to cubics (that is a different,
 * lossy operation the caller should opt into explicitly).
 */
export function morphPath(from: string, to: string): PathMorph {
  const a = parsePath(from);
  const b = parsePath(to);
  if (a.length !== b.length) {
    throw new TypeError(
      "morphPath: command count differs (" + String(a.length) + " vs " + String(b.length) + ") — the paths need the same structure",
    );
  }
  for (let index = 0; index < a.length; index += 1) {
    const ca = a[index] as PathCommand;
    const cb = b[index] as PathCommand;
    if (ca.letter !== cb.letter) {
      throw new TypeError(
        "morphPath: command " + String(index) + " differs (" + ca.letter + " vs " + cb.letter + ")",
      );
    }
    if (ca.values.length !== cb.values.length) {
      throw new TypeError(
        "morphPath: command " + ca.letter + " has " + String(ca.values.length) + " vs " + String(cb.values.length) + " parameters",
      );
    }
  }

  const flatA: number[] = [];
  const flatB: number[] = [];
  for (const command of a) flatA.push(...command.values);
  for (const command of b) flatB.push(...command.values);

  return {
    commands: a.length,
    at(progress: number): string {
      const t = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : 0;
      const merged: PathCommand[] = [];
      let cursor = 0;
      for (const command of a) {
        const values = command.values.map((_, slot) => {
          const i = cursor + slot;
          return (flatA[i] as number) + ((flatB[i] as number) - (flatA[i] as number)) * t;
        });
        cursor += command.values.length;
        merged.push({ letter: command.letter, values });
      }
      return serialize(merged);
    },
  };
}
