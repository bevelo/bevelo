// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// A token input's value as plain data: text and atomic tokens in reading
// order, offsets where a token counts as one, and the edits by range the
// editor applies. Pure, so the round trip and every edit rule are unit tested.
//
// Internal module: not a public subpath.

import type { SegmentToken, TokenSegment, TokenSegments } from "./token-segments-logic";

/** A range of offsets, `start <= end`. A token spans one offset. */
export interface TokenTextRange {
  readonly start: number;
  readonly end: number;
}

/** Why a token input's value changed. */
export type TokenValueChangeReason =
  | "input-change"
  | "paste"
  | "drop"
  | "cut"
  | "insert"
  | "update"
  | "remove"
  | "clear"
  | "undo"
  | "redo";

/** What every change reports next to the value. */
export interface TokenValueChangeDetails {
  readonly reason: TokenValueChangeReason;
  /** The tokens the change took out of the value. */
  readonly removed: readonly SegmentToken[];
}

/** What one Backspace or Delete next to a token does: remove it, select it first, or turn it back into its text. */
export type TokenDeletion = "whole" | "select" | "revert";

/** A token reads as this character in offset text, so offsets and trigger matching line up. */
export const TOKEN_VALUE_CHAR = "￼";

const isToken = (segment: TokenSegment | undefined): segment is SegmentToken =>
  typeof segment === "object" && segment !== null;

const segmentLength = (segment: TokenSegment): number => (isToken(segment) ? 1 : segment.length);

/**
 * Merges neighbouring text, drops empty text and gives every token a unique
 * id. A token keeps its id unless an earlier token holds it; a token without
 * one, or with a repeated one, gets one derived from its type and value.
 */
export function normalizeTokenValue(value: TokenSegments): TokenSegments {
  const used = new Set<string>();
  const kept = new Set<string>();
  for (const segment of value) {
    if (isToken(segment) && segment.id !== undefined && !kept.has(segment.id)) kept.add(segment.id);
  }
  const fresh = (token: SegmentToken): string => {
    const base = `${token.type}-${token.value}`;
    let candidate = base;
    for (let suffix = 2; used.has(candidate) || kept.has(candidate); suffix += 1) candidate = `${base}-${suffix}`;
    return candidate;
  };
  const out: TokenSegment[] = [];
  for (const segment of value) {
    if (isToken(segment)) {
      const id = segment.id !== undefined && !used.has(segment.id) ? segment.id : fresh(segment);
      used.add(id);
      out.push(id === segment.id ? segment : { ...segment, id });
      continue;
    }
    if (segment === "") continue;
    const last = out.length - 1;
    if (typeof out[last] === "string") out[last] = (out[last] as string) + segment;
    else out.push(segment);
  }
  return out;
}

/** How many offsets a value spans. */
export function tokenValueLength(value: TokenSegments): number {
  let length = 0;
  for (const segment of value) length += segmentLength(segment);
  return length;
}

/** The value as text with each token as {@link TOKEN_VALUE_CHAR}. */
export function tokenValueText(value: TokenSegments): string {
  return value.map((segment) => (isToken(segment) ? TOKEN_VALUE_CHAR : segment)).join("");
}

/** The part of a value between two offsets. */
export function sliceTokenValue(value: TokenSegments, start: number, end = Infinity): TokenSegment[] {
  const out: TokenSegment[] = [];
  let at = 0;
  for (const segment of value) {
    const length = segmentLength(segment);
    const from = Math.max(start - at, 0);
    const to = Math.min(end - at, length);
    if (from < to) out.push(isToken(segment) ? segment : segment.slice(from, to));
    at += length;
    if (at >= end) break;
  }
  return out;
}

/** Replaces a range with `content`. A token is one offset, so a range never splits one. */
export function replaceTokenValue(
  value: TokenSegments,
  range: TokenTextRange,
  content: TokenSegments,
): TokenSegments {
  return normalizeTokenValue([...sliceTokenValue(value, 0, range.start), ...content, ...sliceTokenValue(value, range.end)]);
}

/** The token at an offset, if one sits there. */
export function tokenValueAt(value: TokenSegments, offset: number): SegmentToken | undefined {
  if (offset < 0) return undefined;
  const segment = sliceTokenValue(value, offset, offset + 1)[0];
  return isToken(segment) ? segment : undefined;
}

/** Where a token sits, or -1. */
export function tokenValueOffsetOf(value: TokenSegments, id: string): number {
  let at = 0;
  for (const segment of value) {
    if (isToken(segment) && segment.id === id) return at;
    at += segmentLength(segment);
  }
  return -1;
}

/** Whether two values hold the same text and the same tokens. */
export function sameTokenValue(a: TokenSegments, b: TokenSegments): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((segment, index) => {
    const other = b[index];
    if (!isToken(segment) || !isToken(other)) return segment === other;
    return (
      segment.id === other.id &&
      segment.type === other.type &&
      segment.value === other.value &&
      segment.label === other.label &&
      segment.status === other.status &&
      segment.data === other.data
    );
  });
}

/**
 * Where a word deletion from `offset` stops: past spaces, then past the word.
 * A token is a word of its own, so the deletion stops at it, or takes just it
 * when it is next.
 */
export function tokenValueWordBoundary(value: TokenSegments, offset: number, direction: -1 | 1): number {
  const text = tokenValueText(value);
  const charAt = (index: number): string | undefined => text[direction < 0 ? index - 1 : index];
  const inside = (index: number): boolean => (direction < 0 ? index > 0 : index < text.length);
  let at = offset;
  if (charAt(at) === TOKEN_VALUE_CHAR) return at + direction;
  while (inside(at) && /\s/u.test(charAt(at)!) && charAt(at) !== "\n") at += direction;
  if (charAt(at) === TOKEN_VALUE_CHAR && at !== offset) return at;
  while (inside(at) && !/\s/u.test(charAt(at)!) && charAt(at) !== TOKEN_VALUE_CHAR) at += direction;
  return at === offset && inside(at) ? at + direction : at;
}

/** Where the line around `offset` starts or ends; at a line's edge, the newline beyond it. */
export function tokenValueLineBoundary(value: TokenSegments, offset: number, direction: -1 | 1): number {
  const text = tokenValueText(value);
  if (direction < 0) {
    const start = text.lastIndexOf("\n", offset - 1) + 1;
    return start === offset && offset > 0 ? offset - 1 : start;
  }
  const end = text.indexOf("\n", offset);
  return end === -1 ? text.length : end === offset ? offset + 1 : end;
}

/**
 * Where a deletion of the given input type from `at` ends: a character (both
 * halves of a surrogate pair), a word or a line away, kept inside the value.
 */
export function tokenValueDeletionEnd(
  inputType: string,
  value: TokenSegments,
  at: number,
  direction: -1 | 1,
): number {
  let target: number;
  if (inputType.includes("Word")) target = tokenValueWordBoundary(value, at, direction);
  else if (inputType.includes("Line")) target = tokenValueLineBoundary(value, at, direction);
  else {
    const code = tokenValueText(value).charCodeAt(direction < 0 ? at - 1 : at);
    const surrogate = direction < 0 ? code >= 0xdc00 && code <= 0xdfff : code >= 0xd800 && code <= 0xdbff;
    target = at + direction * (surrogate ? 2 : 1);
  }
  return Math.max(0, Math.min(target, tokenValueLength(value)));
}

/** The ids of the tokens a range covers. */
export function tokenValueIdsIn(value: TokenSegments, range: TokenTextRange | null): readonly string[] {
  if (range === null || range.start === range.end) return [];
  const ids: string[] = [];
  let at = 0;
  for (const segment of value) {
    if (isToken(segment) && at >= range.start && at < range.end && segment.id !== undefined) ids.push(segment.id);
    at += segmentLength(segment);
  }
  return ids;
}

/** The token with an id no token in `value` holds: its own when free, else one derived from its type and value. */
export function withFreshTokenId(value: TokenSegments, token: SegmentToken): SegmentToken {
  const used = new Set<string>();
  for (const segment of value) if (isToken(segment) && segment.id !== undefined) used.add(segment.id);
  if (token.id !== undefined && !used.has(token.id)) return token;
  const base = `${token.type}-${token.value}`;
  let id = base;
  for (let suffix = 2; used.has(id); suffix += 1) id = `${base}-${suffix}`;
  return { ...token, id };
}
