// The conformance suite, run against the memory adapter.
//
// This file is the gate for the port: an adapter that passes it is swappable with this one.
// It is deliberately thin — the suite is the work, this is the wiring — and it exists so a
// change to the memory adapter that breaks the contract fails here rather than inside a
// canvas test that happens to depend on the same behaviour.

import { memoryDocument } from "../src/memory";
import type { MemoryDocument, MemoryElement } from "../src/memory";
import { runCanvasConformance, runCanvasEditableConformance } from "./conformance";
import type { CanvasApi, CanvasEditableApi } from "./conformance";

const api: CanvasApi = {
  empty: () => memoryDocument<MemoryElement>(),

  deferred: () => {
    const document = memoryDocument<MemoryElement>({ deferred: true });
    return { document, flush: () => document.flush() };
  },

  // Seeding reports `add` by design — an element appearing is a change. A test that wants
  // a quiet starting state seeds before it subscribes, which is what every case in the
  // suite does, so `report` only decides whether the adapter's own insert runs.
  seed: (document, element, report) => {
    const memory = document as MemoryDocument<MemoryElement>;
    memory.insert(element);
    if (!report) {
      // Deliver the `add` now rather than later, so a test that seeds a deferred document
      // does not see it arrive in the middle of its own writes.
      if ("flush" in memory) memory.flush();
    }
  },

  remove: (document, id) => {
    (document as MemoryDocument<MemoryElement>).delete(id);
  },
};

runCanvasConformance(api);

// The writable half of the port. The memory adapter is the one editable implementation this
// package has, so it is the one this mounts; the read-only cases above are unchanged.
const editable: CanvasEditableApi = {
  empty: () => memoryDocument<MemoryElement>(),
  withElements: (elements) => memoryDocument<MemoryElement>({ elements }),
};

runCanvasEditableConformance(editable);
