import { afterEach, describe, expect, it } from "vite-plus/test";
import { pushLayer } from "@bevelo/core/platform";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { ariaShortcut, createShortcuts, formatShortcut, matchesShortcut } from "../src/index";
import type { ShortcutPlatform } from "../src/index";
import { matchesChord, parseChord } from "../src/keys";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  document.body.innerHTML = "";
});

const MODIFIER_ALIASES = [
  "mod",
  "cmd",
  "command",
  "meta",
  "ctrl",
  "control",
  "alt",
  "option",
  "opt",
  "shift",
] as const;

const VALID_KEYS = [
  { token: "k", eventKey: "k" },
  { token: "p", eventKey: "P" },
  { token: "1", eventKey: "1" },
  { token: "esc", eventKey: "Escape" },
  { token: "escape", eventKey: "Escape" },
  { token: "return", eventKey: "Enter" },
  { token: "space", eventKey: " " },
  { token: "del", eventKey: "Delete" },
  { token: "up", eventKey: "ArrowUp" },
  { token: "arrowdown", eventKey: "ArrowDown" },
  { token: "pgup", eventKey: "PageUp" },
  { token: "f2", eventKey: "F2" },
  { token: ",", eventKey: "," },
] as const;

describe("@bevelo/shortcuts regression properties", () => {
  it("parseChord, ariaShortcut, formatShortcut, and matchesChord agree across modifier aliases and platforms", () => {
    forall(
      gen.record({
        mods: gen.array(gen.pick(MODIFIER_ALIASES), 0, 4),
        keyEntry: gen.pick(VALID_KEYS),
        platform: gen.pick<ShortcutPlatform>(["mac", "other"]),
      }),
      (cfg) => {
        const chordText = [...cfg.mods, cfg.keyEntry.token].join("+");
        const parsed = parseChord(chordText);
        expect(parsed).toBeDefined();
        if (parsed === undefined) return;

        const aria = ariaShortcut(chordText, cfg.platform);
        expect(aria).toBeDefined();
        if (aria === undefined) return;

        // DOM key vocabulary never contains Mac glyph characters.
        expect(/[⌘⌃⌥⇧]/.test(aria)).toBe(false);

        const formatted = formatShortcut(chordText, { platform: cfg.platform });
        expect(formatted.length).toBeGreaterThan(0);

        const ariaParts = aria.split("+");
        const expectedCtrl = ariaParts.includes("Control");
        const expectedAlt = ariaParts.includes("Alt");
        const expectedShift = ariaParts.includes("Shift");
        const expectedMeta = ariaParts.includes("Meta");

        const matchingEvent = new KeyboardEvent("keydown", {
          key: cfg.keyEntry.eventKey,
          ctrlKey: expectedCtrl,
          altKey: expectedAlt,
          shiftKey: expectedShift,
          metaKey: expectedMeta,
        });

        expect(matchesChord(matchingEvent, parsed, cfg.platform)).toBe(true);
        expect(matchesShortcut(matchingEvent, chordText, cfg.platform)).toBe(true);

        // Flipping any single modifier must break the match.
        const flippedCtrl = new KeyboardEvent("keydown", {
          key: cfg.keyEntry.eventKey,
          ctrlKey: !expectedCtrl,
          altKey: expectedAlt,
          shiftKey: expectedShift,
          metaKey: expectedMeta,
        });
        expect(matchesChord(flippedCtrl, parsed, cfg.platform)).toBe(false);

        const flippedShift = new KeyboardEvent("keydown", {
          key: cfg.keyEntry.eventKey,
          ctrlKey: expectedCtrl,
          altKey: expectedAlt,
          shiftKey: !expectedShift,
          metaKey: expectedMeta,
        });
        expect(matchesChord(flippedShift, parsed, cfg.platform)).toBe(false);
      },
      { runs: 180 },
    );
  });

  it("parseChord and ariaShortcut reject lone modifiers, empty tokens, and multi-key strings", () => {
    const invalidGen = gen.oneOf(
      gen.pick(["", "   ", "mod", "ctrl+shift", "alt+meta", "mod+", "+k", "mod++k", "k+mod", "a+b", "esc+enter"] as const),
      gen.map(gen.array(gen.pick(MODIFIER_ALIASES), 1, 3), (mods) => mods.join("+")),
    );

    forall(
      gen.record({
        chord: invalidGen,
        platform: gen.pick<ShortcutPlatform>(["mac", "other"]),
      }),
      (cfg) => {
        expect(parseChord(cfg.chord)).toBeUndefined();
        expect(ariaShortcut(cfg.chord, cfg.platform)).toBeUndefined();
        expect(formatShortcut(cfg.chord, { platform: cfg.platform })).toBe(cfg.chord);
        expect(
          matchesShortcut(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, metaKey: true }), cfg.chord, cfg.platform),
        ).toBe(false);
      },
      { runs: 100 },
    );
  });

  it("dynamic element() getter tracks mount, hidden, inert, and modal layers at dispatch time", () => {
    const stepGen = gen.pick([
      "mount",
      "unmount",
      "toggleHidden",
      "toggleInert",
      "pushModal",
      "popModal",
    ] as const);

    forall(gen.array(stepGen, 1, 14), (steps) => {
      document.body.innerHTML = "";
      const pageHost = document.createElement("div");
      const btn = document.createElement("button");
      pageHost.append(btn);
      document.body.append(pageHost);

      let mounted = false;
      let modalLayer: ReturnType<typeof pushLayer> | undefined;
      let modalEl: HTMLElement | undefined;

      const shortcuts = createShortcuts({ platform: "mac" });
      let calls = 0;
      shortcuts.register(
        "mod+k",
        () => {
          calls += 1;
        },
        {
          element: () => (mounted ? btn : undefined),
        },
      );

      try {
        for (const step of steps) {
          switch (step) {
            case "mount":
              mounted = true;
              break;
            case "unmount":
              mounted = false;
              break;
            case "toggleHidden":
              if (btn.hasAttribute("hidden")) btn.removeAttribute("hidden");
              else btn.setAttribute("hidden", "");
              break;
            case "toggleInert":
              if (pageHost.hasAttribute("inert")) pageHost.removeAttribute("inert");
              else pageHost.setAttribute("inert", "");
              break;
            case "pushModal":
              if (modalLayer === undefined) {
                modalEl = document.createElement("dialog");
                modalEl.setAttribute("aria-modal", "true");
                document.body.append(modalEl);
                modalLayer = pushLayer(modalEl, { modal: true });
              }
              break;
            case "popModal":
              if (modalLayer !== undefined) {
                modalLayer.release();
                modalLayer = undefined;
                modalEl?.remove();
                modalEl = undefined;
              }
              break;
          }

          const shouldBeActive =
            mounted &&
            !btn.hasAttribute("hidden") &&
            !pageHost.hasAttribute("inert") &&
            modalLayer === undefined;

          expect(shortcuts.list()[0]?.enabled).toBe(shouldBeActive);

          const before = calls;
          const handled = shortcuts.handle(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
          expect(handled).toBe(shouldBeActive);
          expect(calls).toBe(before + (shouldBeActive ? 1 : 0));
        }
      } finally {
        modalLayer?.release();
        shortcuts.dispose();
        document.body.innerHTML = "";
      }
    }, { runs: 80 });
  });

  it("modal layer pauses page shortcuts while element shortcuts inside the modal remain active", () => {
    forall(
      gen.record({
        pageHasElement: gen.bool(),
        modalOpen: gen.bool(),
        modalElementHidden: gen.bool(),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const pageButton = document.createElement("button");
        document.body.append(pageButton);
        const modal = document.createElement("dialog");
        modal.setAttribute("aria-modal", "true");
        const modalButton = document.createElement("button");
        if (cfg.modalElementHidden) {
          modalButton.setAttribute("hidden", "");
        }
        modal.append(modalButton);
        document.body.append(modal);

        const layer = cfg.modalOpen ? pushLayer(modal, { modal: true }) : undefined;
        const shortcuts = createShortcuts({ platform: "other" });
        let pageHits = 0;
        let modalHits = 0;

        try {
          shortcuts.register(
            "ctrl+k",
            () => {
              pageHits += 1;
            },
            cfg.pageHasElement ? { element: pageButton } : {},
          );
          shortcuts.register(
            "ctrl+j",
            () => {
              modalHits += 1;
            },
            { element: modalButton },
          );

          const pageHandled = shortcuts.handle(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
          const modalHandled = shortcuts.handle(new KeyboardEvent("keydown", { key: "j", ctrlKey: true }));

          expect(pageHandled).toBe(!cfg.modalOpen);
          expect(pageHits).toBe(cfg.modalOpen ? 0 : 1);

          expect(modalHandled).toBe(!cfg.modalElementHidden);
          expect(modalHits).toBe(cfg.modalElementHidden ? 0 : 1);
        } finally {
          layer?.release();
          shortcuts.dispose();
          document.body.innerHTML = "";
        }
      },
      { runs: 80 },
    );
  });
});

describe("historical fix regressions (property-based)", () => {
  it("860fe478: a shortcut whose element is read at dispatch fires only once that element mounts", () => {
    forall(gen.record({ mountAt: gen.int(0, 3), presses: gen.int(1, 4) }), ({ mountAt, presses }) => {
      document.body.innerHTML = "";
      let element: HTMLElement | undefined;
      const shortcuts = createShortcuts({ platform: "mac" });
      let calls = 0;
      shortcuts.register(
        "mod+k",
        () => {
          calls += 1;
        },
        { element: () => element },
      );
      try {
        for (let step = 0; step < presses; step += 1) {
          if (step === mountAt) {
            element = document.createElement("button");
            document.body.append(element);
          }
          const active = step >= mountAt;
          const handled = shortcuts.handle(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
          expect(handled).toBe(active);
          expect(calls).toBe(active ? step - mountAt + 1 : 0);
        }
      } finally {
        shortcuts.dispose();
        document.body.innerHTML = "";
      }
    }, { runs: 80 });
  });

  it("f8f8435c: aria-keyshortcuts for a chord uses DOM modifier names, with mod resolved for the platform", () => {
    forall(
      gen.record({
        mods: gen.array(gen.pick(["mod", "shift", "alt"] as const), 0, 3),
        key: gen.pick(["k", "p", "1", "f2"] as const),
        platform: gen.pick(["mac", "other"] as const),
      }),
      ({ mods, key, platform }) => {
        const unique = Array.from(new Set(mods));
        const aria = ariaShortcut([...unique, key].join("+"), platform);
        expect(aria).toBeDefined();
        const parts = aria!.split("+");
        expect(parts).toHaveLength(unique.length + 1);
        expect(parts).not.toContain("mod");
        if (unique.includes("mod")) {
          expect(parts).toContain(platform === "mac" ? "Meta" : "Control");
        }
      },
      { runs: 120 },
    );
  });

  it("3355c7da: an element shortcut is out of use under a hidden or inert ancestor, and page shortcuts pause under a modal", () => {
    forall(
      gen.record({
        depth: gen.int(0, 3),
        hiddenAt: gen.int(-1, 4),
        inertAt: gen.int(-1, 4),
        modal: gen.bool(),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const chain: HTMLElement[] = [];
        let parent: HTMLElement = document.body;
        for (let d = 0; d <= cfg.depth; d += 1) {
          const div = document.createElement("div");
          parent.append(div);
          chain.push(div);
          parent = div;
        }
        const btn = document.createElement("button");
        parent.append(btn);
        const pageButton = document.createElement("button");
        document.body.append(pageButton);
        if (cfg.hiddenAt >= 0 && cfg.hiddenAt < chain.length) chain[cfg.hiddenAt]!.setAttribute("hidden", "");
        if (cfg.inertAt >= 0 && cfg.inertAt < chain.length) chain[cfg.inertAt]!.setAttribute("inert", "");

        const modal = document.createElement("dialog");
        modal.setAttribute("aria-modal", "true");
        document.body.append(modal);
        const layer = cfg.modal ? pushLayer(modal, { modal: true }) : undefined;
        const shortcuts = createShortcuts({ platform: "other" });
        let elementHits = 0;
        let pageHits = 0;
        try {
          shortcuts.register("ctrl+j", () => {
            elementHits += 1;
          }, { element: btn });
          shortcuts.register("ctrl+k", () => {
            pageHits += 1;
          });
          const elementOk =
            !cfg.modal &&
            !(cfg.hiddenAt >= 0 && cfg.hiddenAt < chain.length) &&
            !(cfg.inertAt >= 0 && cfg.inertAt < chain.length);
          const pageOk = !cfg.modal;
          expect(shortcuts.handle(new KeyboardEvent("keydown", { key: "j", ctrlKey: true }))).toBe(elementOk);
          expect(elementHits).toBe(elementOk ? 1 : 0);
          expect(shortcuts.handle(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }))).toBe(pageOk);
          expect(pageHits).toBe(pageOk ? 1 : 0);
        } finally {
          layer?.release();
          shortcuts.dispose();
          document.body.innerHTML = "";
        }
      },
      { runs: 120 },
    );
  });
});
