// The segmented date field's model: the locale's segments, the ISO text at each
// granularity, and the keyboard reducer every adapter wires to its inputs.

import { describe, expect, it } from "vite-plus/test";
import {
  dateSegmentKey,
  dateSegmentList,
  dateSegmentsInvalid,
  dateSegmentsIso,
  EMPTY_DATE_SEGMENTS,
  EMPTY_SEGMENT_BUFFER,
  parseDateSegments,
} from "../src/primitives/date-segments";
import { parseTimeText, timeValueText } from "../src/primitives/time-input-logic";

describe("date segments", () => {
  it("lists the locale's segments filled from the value", () => {
    const values = parseDateSegments("2026-11-02T14:30");
    const segments = dateSegmentList(values, { locale: "en-US", granularity: "minute", hour12: true });
    expect(segments.filter((s) => s.editable).map((s) => `${s.type}=${s.text}`)).toEqual([
      "month=11",
      "day=02",
      "year=2026",
      "hour=02",
      "minute=30",
      "dayPeriod=PM",
    ]);
    expect(dateSegmentsIso(values, "minute")).toBe("2026-11-02T14:30");
    expect(dateSegmentsIso(values, "day")).toBe("2026-11-02");
    expect(dateSegmentsIso(EMPTY_DATE_SEGMENTS, "day")).toBeNull();
  });

  it("types digits, advances when full, steps and clears", () => {
    const first = dateSegmentKey(EMPTY_DATE_SEGMENTS, "month", "1", EMPTY_SEGMENT_BUFFER, false)!;
    expect(first).toMatchObject({ move: 0, changed: true, buffer: { type: "month", text: "1" } });
    const second = dateSegmentKey(first.values, "month", "0", first.buffer, false)!;
    expect(second.values.month).toBe(10);
    expect(second.move).toBe(1);
    const five = dateSegmentKey(EMPTY_DATE_SEGMENTS, "month", "5", EMPTY_SEGMENT_BUFFER, false)!;
    expect(five).toMatchObject({ move: 1, values: { month: 5 } });
    const up = dateSegmentKey(parseDateSegments("2026-12-31"), "month", "ArrowUp", EMPTY_SEGMENT_BUFFER, false)!;
    expect(up.values.month).toBe(1);
    const cleared = dateSegmentKey(parseDateSegments("2026-12-31"), "day", "Backspace", EMPTY_SEGMENT_BUFFER, false)!;
    expect(cleared.values.day).toBeNull();
    expect(dateSegmentKey(EMPTY_DATE_SEGMENTS, "day", "ArrowLeft", EMPTY_SEGMENT_BUFFER, false)?.move).toBe(-1);
    expect(dateSegmentKey(EMPTY_DATE_SEGMENTS, "day", "Tab", EMPTY_SEGMENT_BUFFER, false)).toBeUndefined();
  });

  it("flags out-of-bounds and unavailable days", () => {
    expect(dateSegmentsInvalid("2026-11-01", { min: "2026-11-02" })).toBe(true);
    expect(dateSegmentsInvalid("2026-11-01", { unavailable: { weekday: [0] } })).toBe(true);
    expect(dateSegmentsInvalid("2026-11-02", { unavailable: (iso) => iso === "2026-11-03" })).toBe(false);
  });

  it("reads and writes time text", () => {
    expect(parseTimeText("9:05")).toEqual({ hour: 9, minute: 5 });
    expect(parseTimeText("nope")).toBeUndefined();
    expect(timeValueText({ hour: 9, minute: 5 }, true)).toBe("09:05:00");
    expect(timeValueText(undefined)).toBe("");
  });
});
