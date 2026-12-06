import { describe, expect, it } from "vite-plus/test";
import type { CivilDate } from "@bevelo/date";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import type { DateFnsPort } from "../src/index";
import {
  DateFnsUnavailableError,
  createDateFormat,
  dateFnsAdapter,
} from "../src/index";

type LoaderPhase = "unloaded" | "loading" | "loaded" | "failed";

type LoaderAction =
  | { readonly type: "callFormat" }
  | { readonly type: "callParse" }
  | { readonly type: "callLoad" }
  | { readonly type: "resolveLoad" }
  | { readonly type: "rejectLoad"; readonly preserveType: boolean };

interface LoaderModelState {
  readonly phase: LoaderPhase;
  readonly openPortCalls: number;
  readonly pendingCount: number;
  readonly formatIdentity: number | null;
  readonly lastErrorKind: "none" | "wrapped" | "preserved";
}

const VALID_PORT: DateFnsPort = {
  format: (date, pattern) => `${pattern}:${date.toISOString().slice(0, 10)}`,
  parse: () => new Date(Date.UTC(2024, 2, 5)),
  isValid: (date) => !Number.isNaN(date.getTime()),
};

describe("@bevelo/date-fns state-space invariants", () => {
  it("explores dateFnsAdapter lazy loader lifecycle across unloaded, loading, loaded, and failed", () => {
    const result = exploreModel<LoaderModelState, LoaderAction>({
      initial: () => ({
        phase: "unloaded",
        openPortCalls: 0,
        pendingCount: 0,
        formatIdentity: null,
        lastErrorKind: "none",
      }),
      key: (s) => `${s.phase}|${s.openPortCalls}|${s.pendingCount}|${s.formatIdentity ?? "null"}|${s.lastErrorKind}`,
      actions: (s) => {
        if (s.phase === "loading") {
          const actions: LoaderAction[] = [
            { type: "callFormat" },
            { type: "callParse" },
            { type: "callLoad" },
            { type: "resolveLoad" },
            { type: "rejectLoad", preserveType: false },
            { type: "rejectLoad", preserveType: true },
          ];
          return actions;
        }
        return [{ type: "callFormat" }, { type: "callParse" }, { type: "callLoad" }];
      },
      step: (s, action) => {
        switch (action.type) {
          case "callFormat":
          case "callParse":
          case "callLoad": {
            if (s.phase === "loaded") {
              return s;
            }
            if (s.phase === "loading") {
              return { ...s, pendingCount: s.pendingCount + 1 };
            }
            return {
              ...s,
              phase: "loading",
              openPortCalls: s.openPortCalls + 1,
              pendingCount: 1,
            };
          }
          case "resolveLoad": {
            return {
              ...s,
              phase: "loaded",
              pendingCount: 0,
              formatIdentity: s.formatIdentity ?? s.openPortCalls,
            };
          }
          case "rejectLoad": {
            return {
              ...s,
              phase: "failed",
              pendingCount: 0,
              lastErrorKind: action.preserveType ? "preserved" : "wrapped",
            };
          }
        }
      },
      maxDepth: 6,
      maxStates: 2000,
      invariants: [
        {
          name: "loaded-is-idempotent",
          check(state, prev) {
            if (prev?.phase === "loaded") {
              if (state.phase !== "loaded") return "loaded phase regressed";
              if (state.openPortCalls !== prev.openPortCalls) {
                return "openPort called again after loaded";
              }
              if (state.formatIdentity !== prev.formatIdentity) {
                return "format identity changed after loaded";
              }
            }
            return true;
          },
        },
        {
          name: "loading-coalesces-concurrent-callers",
          check(state, prev, action) {
            if (
              prev?.phase === "loading" &&
              (action?.type === "callFormat" || action?.type === "callParse" || action?.type === "callLoad")
            ) {
              return (
                state.openPortCalls === prev.openPortCalls ||
                "concurrent call during loading triggered a second openPort"
              );
            }
            return true;
          },
        },
        {
          name: "failed-allows-recovery",
          check(state, prev, action) {
            if (
              prev?.phase === "failed" &&
              (action?.type === "callFormat" || action?.type === "callParse" || action?.type === "callLoad")
            ) {
              return (
                (state.phase === "loading" && state.openPortCalls === prev.openPortCalls + 1) ||
                "failed adapter did not allow fresh retry"
              );
            }
            return true;
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.statesExplored).toBeGreaterThan(20);
    }
  });

  it("verifies real async dateFnsAdapter coalescing, recovery, and DateFnsUnavailableError identity", async () => {
    let resolveNext!: (port: DateFnsPort) => void;
    let rejectNext!: (err: unknown) => void;
    let openCalls = 0;

    const adapter = dateFnsAdapter({
      load: () => {
        openCalls += 1;
        return new Promise<DateFnsPort>((resolve, reject) => {
          resolveNext = resolve;
          rejectNext = reject;
        });
      },
    });

    // Unloaded: load has not run yet.
    expect(openCalls).toBe(0);

    // Concurrent calls while loading coalesce to one openPort call.
    const p1 = adapter.format({ year: 2024, month: 3, day: 5 }, "yyyy-MM-dd");
    const p2 = adapter.parse("x", "yyyy-MM-dd");
    const p3 = adapter.load();
    expect(openCalls).toBe(1);

    // Reject with a plain error -> wrapped in DateFnsUnavailableError, resets loaded.
    const cause = new Error("missing peer");
    rejectNext(cause);
    const e1 = await p1.then(() => undefined, (e: unknown) => e);
    const e2 = await p2.then(() => undefined, (e: unknown) => e);
    const e3 = await p3.then(() => undefined, (e: unknown) => e);
    expect(e1).toBeInstanceOf(DateFnsUnavailableError);
    expect(e2).toBeInstanceOf(DateFnsUnavailableError);
    expect(e3).toBeInstanceOf(DateFnsUnavailableError);

    // Reject with an existing DateFnsUnavailableError -> identity preserved.
    const customErr = new DateFnsUnavailableError("already wrapped");
    const p4 = adapter.load();
    expect(openCalls).toBe(2);
    rejectNext(customErr);
    const e4 = await p4.then(() => undefined, (e: unknown) => e);
    expect(e4).toBe(customErr);

    // Subsequent retry succeeds and caches forever.
    const p5 = adapter.load();
    const p6 = adapter.format({ year: 2024, month: 3, day: 5 }, "yyyy-MM-dd");
    expect(openCalls).toBe(3);
    resolveNext(VALID_PORT);
    const [fmt, out] = await Promise.all([p5, p6]);
    expect(out).toBe("yyyy-MM-dd:2024-03-05");
    expect(await adapter.load()).toBe(fmt);
    expect(openCalls).toBe(3);
  });

  it("rejects invalid CivilDate inputs before invoking port.format and keeps valid UTC midnights exact", () => {
    forall(
      gen.record({
        year: gen.int(0, 2999),
        month: gen.int(0, 13),
        day: gen.int(0, 32),
      }),
      (candidate) => {
        let called = 0;
        let seenDate: Date | undefined;
        const fmt = createDateFormat({
          format(d) {
            called += 1;
            seenDate = d;
            return "ok";
          },
          parse: () => new Date(Number.NaN),
          isValid: () => true,
        });

        const isLeap = (candidate.year % 4 === 0 && candidate.year % 100 !== 0) || candidate.year % 400 === 0;
        const maxDay =
          candidate.month === 2
            ? isLeap
              ? 29
              : 28
            : candidate.month === 4 || candidate.month === 6 || candidate.month === 9 || candidate.month === 11
              ? 30
              : 31;
        const valid =
          candidate.month >= 1 &&
          candidate.month <= 12 &&
          candidate.day >= 1 &&
          candidate.day <= maxDay;

        const frozen = Object.freeze({ ...candidate }) as CivilDate;
        if (!valid) {
          expect(() => fmt.format(frozen, "yyyy-MM-dd")).toThrow(RangeError);
          expect(called).toBe(0);
        } else {
          expect(fmt.format(frozen, "yyyy-MM-dd")).toBe("ok");
          expect(called).toBe(1);
          expect(seenDate?.getUTCFullYear()).toBe(candidate.year);
          expect(seenDate?.getUTCMonth()).toBe(candidate.month - 1);
          expect(seenDate?.getUTCDate()).toBe(candidate.day);
          expect(seenDate?.getUTCHours()).toBe(0);
          expect(seenDate?.getUTCMinutes()).toBe(0);
          expect(seenDate?.getUTCSeconds()).toBe(0);
          expect(seenDate?.getUTCMilliseconds()).toBe(0);
        }
      },
      { runs: 200 },
    );
  });
});
