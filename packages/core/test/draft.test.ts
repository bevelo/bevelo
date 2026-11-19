import { describe, expect, it } from "vite-plus/test";
import { atom, batch, flush } from "../src/signal";
import { createDraft } from "../src/draft";

describe("createDraft", () => {
  it("moves through begin/move and commits once on end", () => {
    const committed: number[] = [];
    const draft = createDraft<number>({ commit: (v) => committed.push(v) });

    expect(draft.current()).toBeNull();
    draft.begin(1);
    expect(draft.current()).toBe(1);
    draft.move(5);
    draft.move(9);
    expect(draft.current()).toBe(9);
    draft.end();
    expect(draft.current()).toBeNull();
    expect(committed).toEqual([9]);
  });

  it("does not commit a gesture that never moved — a tap is not an edit", () => {
    const committed: number[] = [];
    const draft = createDraft<number>({ commit: (v) => committed.push(v) });
    draft.begin(3);
    draft.end();
    expect(committed).toEqual([]);
    expect(draft.current()).toBeNull();
  });

  it("cancel drops the draft and leaves the commit path alone", () => {
    const committed: number[] = [];
    const draft = createDraft<number>({ commit: (v) => committed.push(v) });
    draft.begin(1);
    draft.move(8);
    draft.cancel();
    expect(draft.current()).toBeNull();
    expect(committed).toEqual([]);
    // move outside a gesture is a no-op, not an error.
    draft.move(4);
    expect(draft.current()).toBeNull();
  });

  it("end and cancel are idempotent", () => {
    const committed: number[] = [];
    const draft = createDraft<number>({ commit: (v) => committed.push(v) });
    draft.end();
    draft.cancel();
    draft.begin(2);
    draft.move(3);
    draft.end();
    draft.end();
    draft.cancel();
    expect(committed).toEqual([3]);
  });

  it("settle yields the draft when the host moves on mid-gesture", () => {
    const source = atom(0);
    const draft = createDraft<number>({
      commit: () => {},
      committed: () => source(),
      settle: (committed, base) => committed === base,
    });
    draft.begin(1);
    draft.move(5);
    source.set(42); // the host wrote something the draft did not produce
    flush();
    expect(draft.current()).toBeNull();
  });

  it("settle keeps drafting when the host's write agrees with the base", () => {
    const source = atom(1);
    const draft = createDraft<number>({
      commit: () => {},
      committed: () => source(),
      settle: (committed, base) => committed === base,
    });
    draft.begin(1);
    draft.move(5);
    source.set(1); // same value — nothing actually changed for the draft
    flush();
    expect(draft.current()).toBe(5);
    draft.cancel();
  });

  it("its own commit does not retrigger settle", () => {
    const source = atom(0);
    const seen: number[] = [];
    const draft = createDraft<number>({
      commit: (v) => {
        seen.push(v);
        source.set(v);
      },
      committed: () => source(),
      settle: () => false, // would cancel any draft still in flight
    });
    draft.begin(1);
    draft.move(7);
    batch(() => draft.end());
    flush();
    expect(seen).toEqual([7]);
    expect(draft.current()).toBeNull();
  });
});
