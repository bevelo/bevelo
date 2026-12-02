// The forms and drag tiles the sink's planned list still held, written as a
// fragment so parallel work never shares a module: the lead imports this file's
// tiles into apps/playground/src/tiles.tsx and deletes the matching planned
// entries (forms-passport, forms-ticket-name, forms-payment-method,
// forms-airlines, drag-toasts).
//
// Every demo here is a composition of primitives that already exist; no new
// primitive was added. The toast tile is @bevelo/dnd's pointer sensor plus
// @bevelo/motion's animate. The form tiles use the sink's own field pattern
// (FormField below, the same markup as tiles.tsx's TileField, plus a hint and an
// error that can be wired to the control's describedBy).
//
// Field is NOT usable here, and that is why the reference's Field wrappers were
// dropped rather than ported: Field's children are a description channel
// (a description list, not a React slot), so a kit control as a React child
// throws UnsupportedContentError from toChildren. The recorded blocker
// ("FieldLabel / FieldError parts") therefore survives in one form: this kit's
// Field needs a description-shaped host control, and the demos need React
// components, so the caption/hint/error composition is a small local helper
// instead. The multiple-Combobox blocker is stale - TokenInput is the chips
// control this kit ships. bindDrag/dragThreshold/scrubTo are not needed:
// createPointerSensor plus animate express the swipe.
//
// Styles live in ./tiles-forms.css and are scoped to .ff-* and .dg-* classes.

import { useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { formatFileSize } from "@bevelo/core";
import type { Token } from "@bevelo/core";
import { createPointerSensor, systemClock } from "@bevelo/dnd";
import type { PointerSensorState } from "@bevelo/dnd";
import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";
import type { Animation } from "@bevelo/motion";
import { Button, FileInput, Input, Radio, TokenInput } from "@bevelo/react";
import type { Tile } from "./tiles";
import "./tiles-forms.css";

/* ---------------------------------------------------------------------------
   The field the form tiles share: a caption, the control, and messages. It is
   the sink's TileField with ids, so a control that takes describedBy can point
   at the hint and the error it is showing.
   ------------------------------------------------------------------------- */

function FormField({
  id,
  label,
  hint = "",
  error = "",
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="tile-field ff-field" data-invalid={error === "" ? undefined : ""}>
      <span className="tile-label" id={id + "-label"}>
        {label}
      </span>
      {children}
      {hint === "" ? null : (
        <p className="tile-note" id={id + "-hint"}>
          {hint}
        </p>
      )}
      {error === "" ? null : (
        <p className="ff-error" id={id + "-error"} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   forms-passport: a scan dropped or browsed for.
   ------------------------------------------------------------------------- */

const PASSPORT_LIMIT = 10_000_000;

function Passport() {
  const [note, setNote] = useState("No scan yet.");
  return (
    <div className="tile-form ff-passport">
      <FormField
        id="forms-passport"
        label="Passport photo page"
        hint="JPG, PNG or PDF, up to 10 MB."
      >
        <FileInput
          label="Passport photo page"
          accept=".jpg,.jpeg,.png,.pdf,image/*"
          maxSize={PASSPORT_LIMIT}
          dropzone
          onFilesChange={(files) => {
            setNote(
              files.length === 0
                ? "No scan yet."
                : files
                    .map(
                      (file) =>
                        file.name + " · " + formatFileSize(file.size) + " · ready to send",
                    )
                    .join(", "),
            );
          }}
          onReject={(rejected) => {
            const first = rejected[0];
            if (first === undefined) return;
            setNote(
              first.file.name +
                " refused: " +
                (first.reasons.includes("file-type") ? "not a scan" : "over " + formatFileSize(PASSPORT_LIMIT)),
            );
          }}
        />
      </FormField>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   forms-ticket-name: a controlled Input under its caption, where Reset restores
   the name the ticket was saved with. The message ids are predictable because
   the field is given an explicit id, so the control's describedBy names the hint
   and the error it is actually showing.
   ------------------------------------------------------------------------- */

const SAVED_TICKET_NAME = "AMARA J NWOSU";
const TICKET_NAMES = /^[A-Za-z ]+$/;

function TicketName() {
  const [name, setName] = useState(SAVED_TICKET_NAME);
  const [status, setStatus] = useState("");

  const trimmed = name.trim();
  const error = trimmed === "" ? "Required" : TICKET_NAMES.test(trimmed) ? "" : "Letters only";
  const describedBy = "forms-ticket-name-hint" + (error === "" ? "" : " forms-ticket-name-error");

  return (
    <div className="tile-form">
      <FormField
        id="forms-ticket-name"
        label="Name on ticket"
        hint="Exactly as printed in your passport."
        error={error}
      >
        <Input
          label="Name on ticket"
          id="forms-ticket-name"
          describedBy={describedBy}
          value={name}
          autocomplete="name"
          required
          invalid={error !== ""}
          onValueChange={(value) => {
            setName(value);
            setStatus("");
          }}
        />
      </FormField>
      <div className="tile-row ff-foot">
        <Button
          label="Reset"
          onPress={() => {
            setName(SAVED_TICKET_NAME);
            setStatus("");
          }}
        />
        <Button
          label="Save"
          onPress={() => {
            setStatus(error === "" ? "Saved" : "");
          }}
        />
        <p className="tile-note" data-log>
          {status}
        </p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   forms-payment-method: a required Radio group under its caption, where
   Continue with nothing chosen flags the choice instead of submitting.
   ------------------------------------------------------------------------- */

const paymentMethods = [
  { value: "card", label: "Card", description: "Ending 4242 · charged today" },
  { value: "transfer", label: "Bank transfer", description: "Arrives in two days" },
  { value: "miles", label: "Miles", description: "24,000 miles and £18" },
];

function PaymentMethod() {
  const [method, setMethod] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [done, setDone] = useState(false);
  const missing = method === "";
  const error = attempted && missing ? "Choose how to pay" : "";
  const chosen = paymentMethods.find((item) => item.value === method);

  return (
    <div className="tile-form ff-payment">
      <FormField id="forms-payment-method" label="Pay with" error={error}>
        <Radio
          label="Pay with"
          items={paymentMethods}
          value={method}
          onValueChange={(next) => {
            setMethod(next);
            setDone(false);
          }}
        />
      </FormField>
      <div className="tile-row ff-foot">
        <Button
          label={done ? "Confirmed" : "Continue"}
          onPress={() => {
            setAttempted(true);
            setDone(!missing);
          }}
        />
        <p className="tile-note" data-log>
          {done && chosen !== undefined
            ? "Paid with " + chosen.label
            : attempted && missing
              ? "Nothing chosen"
              : ""}
        </p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   forms-airlines: TokenInput is where this kit puts a multiple-value pick with
   chips; the reference's chip-taking Combobox is the same demo, composed.
   The host owns the token list, so the four-airline cap is applied here.
   ------------------------------------------------------------------------- */

const airlineNames = [
  "Aer Lingus",
  "Air New Zealand",
  "Alaska Airlines",
  "Emirates",
  "Finnair",
  "KLM",
  "Qantas",
  "Singapore Airlines",
  "Turkish Airlines",
];

const startingAirlines: readonly Token[] = [
  { id: "finnair", label: "Finnair" },
  { id: "qantas", label: "Qantas" },
];

const AIRLINE_LIMIT = 4;

function Airlines() {
  const [tokens, setTokens] = useState<readonly Token[]>(startingAirlines);
  const [note, setNote] = useState("");

  return (
    <div className="tile-form ff-airlines">
      <div className="ff-air-head">
        <span className="tile-label">Preferred airlines</span>
        <span className="tile-note">
          {tokens.length} of {AIRLINE_LIMIT}
        </span>
      </div>
      <TokenInput
        label="Preferred airlines"
        placeholder="Type an airline"
        tokens={tokens}
        suggestions={airlineNames}
        onTokensChange={(next) => {
          if (next.length > AIRLINE_LIMIT) {
            setNote("Four is the limit");
            return;
          }
          setTokens(next);
          setNote("");
        }}
      />
      <p className="tile-note" data-log>
        {note === "" ? "Their fares show first in results." : note}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   drag-toasts: a notification stack whose cards are swiped away, built from
   the kit's two halves of a gesture — the pointer sensor for the drag and the
   motion loop for the settle — with no primitive of its own.
   ------------------------------------------------------------------------- */

type ToastTone = "info" | "success" | "warning";

interface SinkToast {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly tone: ToastTone;
}

const toastSeed: readonly SinkToast[] = [
  {
    id: "boarding",
    title: "Boarding in 20 minutes",
    description: "Gate B7 · have your passport out",
    tone: "warning",
  },
  {
    id: "bag",
    title: "Bag checked through",
    description: "Tag 0932 · Lisbon to Porto",
    tone: "success",
  },
  {
    id: "fares",
    title: "Fares dropped",
    description: "Lisbon to Porto from £24",
    tone: "info",
  },
];

/** The dismiss threshold: a third of the card, as the blurb promises. */
const DISMISS_FRACTION = 3;

function SwipeToast({
  toast,
  onDismiss,
}: {
  toast: SinkToast;
  /** byButton is true for the close button: only that path needs focus moved. */
  onDismiss: (id: string, byButton: boolean) => void;
}) {
  const card = useRef<HTMLDivElement | null>(null);
  const behind = useRef<HTMLSpanElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const offset = useRef(0);
  const width = useRef(240);
  const motion = useRef<Animation | null>(null);
  const drag = useRef<{
    state: PointerSensorState | undefined;
    pointerId: number;
    dx: number;
    moved: boolean;
  } | null>(null);

  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: 4, clock: systemClock }),
    [],
  );
  // The driver is the only thing that knows the motion preference; animate
  // takes it instead of reading matchMedia itself.
  const driver = useMemo(
    () => ({
      scheduler: createScheduler(),
      reducedMotion: () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    [],
  );

  /** Writes the drag offset to the DOM, and flips "armed" only when it crosses. */
  const paint = (value: number, live: boolean): void => {
    offset.current = value;
    if (card.current !== null) {
      card.current.style.translate = value.toFixed(1) + "px 0";
    }
    if (behind.current !== null) {
      behind.current.style.width = Math.abs(value) + 16 + "px";
      behind.current.style.visibility = value === 0 && !live ? "hidden" : "visible";
      behind.current.dataset.side = value < 0 ? "end" : "start";
    }
    const next = Math.abs(value) >= width.current / DISMISS_FRACTION;
    setArmed((current) => (current === next ? current : next));
  };

  const clear = (): void => {
    setDragging(false);
    setArmed(false);
  };

  const settle = (): void => {
    motion.current?.stop();
    const from = offset.current;
    if (from === 0) {
      clear();
      return;
    }
    motion.current = animate({
      from,
      to: 0,
      spring: { stiffness: 380, damping: 30 },
      driver,
      onUpdate: (value) => paint(value, false),
      onComplete: () => {
        paint(0, false);
        clear();
      },
    });
  };

  /** Set by the close button so its removal reports that focus needs a home. */
  const pendingFocus = useRef(false);

  const dismiss = (side: number): void => {
    if (leaving) {
      return;
    }
    motion.current?.stop();
    setLeaving(true);
    const to = (side < 0 ? -1 : 1) * (width.current + 48);
    motion.current = animate({
      from: offset.current,
      to,
      durationMs: 180,
      easing: easeOutCubic,
      driver,
      onUpdate: (value) => paint(value, true),
      onComplete: () => {
        const byButton = pendingFocus.current;
        pendingFocus.current = false;
        onDismiss(toast.id, byButton);
      },
    });
  };

  const start = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || leaving || (event.target as Element).closest("button") !== null) {
      return;
    }
    const box = event.currentTarget;
    width.current = box.offsetWidth || 240;
    motion.current?.stop();
    const at = { x: event.clientX, y: event.clientY };
    const started = sensor(undefined, {
      type: "pointerdown",
      id: toast.id,
      pointerId: event.pointerId,
      at,
    });
    drag.current = {
      state: started.state,
      pointerId: event.pointerId,
      dx: 0,
      moved: false,
    };
    setDragging(true);
    box.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    const result = sensor(current.state, {
      type: "pointermove",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    current.state = result.state;
    for (const emitted of result.emit ?? []) {
      if (emitted.type === "move") {
        current.moved = true;
        current.dx += emitted.by.x;
        paint(current.dx, true);
      }
    }
  };

  const end = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    drag.current = null;
    if (!current.moved) {
      clear();
      return;
    }
    // Past a third, letting go dismisses; short of it, the card springs home.
    if (Math.abs(offset.current) >= width.current / DISMISS_FRACTION) {
      dismiss(offset.current);
    } else {
      settle();
    }
  };

  const cancel = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (drag.current === null || drag.current.pointerId !== event.pointerId) {
      return;
    }
    drag.current = null;
    settle();
  };

  return (
    <li className="dg-toast-row" data-leaving={leaving ? "" : undefined}>
      <span ref={behind} className="dg-toast-behind" aria-hidden="true">
        <span>{armed ? "Release to dismiss" : "Dismiss"}</span>
      </span>
      <div
        ref={card}
        className="dg-toast"
        data-tone={toast.tone}
        data-dragging={dragging ? "" : undefined}
        data-armed={armed ? "" : undefined}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={cancel}
      >
        <span className="dg-toast-dot" aria-hidden="true" />
        <span className="dg-toast-text">
          <span className="dg-toast-title">{toast.title}</span>
          <span className="dg-toast-body">{toast.description}</span>
        </span>
        <button
          type="button"
          className="dg-toast-close"
          aria-label={"Dismiss " + toast.title}
          onClick={() => {
            dismiss(1);
            // The close button is the keyboard path; the swipe path must not
            // steal focus from wherever the reader was.
            pendingFocus.current = true;
          }}
        >
          ×
        </button>
      </div>
    </li>
  );
}

function Toasts() {
  const [toasts, setToasts] = useState<readonly SinkToast[]>(toastSeed);
  const list = useRef<HTMLUListElement | null>(null);
  const again = useRef<HTMLButtonElement | null>(null);

  const remove = (id: string, byButton: boolean): void => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    if (!byButton) {
      return;
    }
    // The button that had focus is leaving: give focus to the next close button,
    // or to "Show again" when the stack is empty, so the keyboard is not dropped
    // on the body.
    window.requestAnimationFrame(() => {
      const next = list.current?.querySelector<HTMLButtonElement>(".dg-toast-close");
      (next ?? again.current)?.focus();
    });
  };

  return (
    <div className="dg-toasts">
      <div className="dg-toasts-head">
        <p className="tile-label">Notifications</p>
        <p className="tile-note">8:15 · swipe a card</p>
      </div>
      <ul ref={list} className="dg-toast-list" aria-label="Notifications">
        {toasts.map((toast) => (
          <SwipeToast key={toast.id} toast={toast} onDismiss={remove} />
        ))}
        {toasts.length === 0 ? <li className="dg-toast-empty">Nothing new since 8:00</li> : null}
      </ul>
      <button
        ref={again}
        type="button"
        className="tile-trigger dg-again"
        disabled={toasts.length > 0}
        onClick={() => setToasts(toastSeed)}
      >
        Show again
      </button>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   The tiles. Titles and blurbs are the planned slot's own, so the grid reads
   the same before and after the fill.
   ------------------------------------------------------------------------- */

export const tiles: readonly Tile[] = [
  {
    id: "forms-passport",
    title: "Add your passport.",
    blurb: "Drop a scan or browse for one.",
    family: "forms",
    uses: ["FileInput", "formatFileSize"],
    Demo: Passport,
  },
  {
    id: "forms-ticket-name",
    title: "Match your passport.",
    blurb: "Reset brings back the saved name.",
    family: "forms",
    uses: ["Button", "Input"],
    Demo: TicketName,
  },
  {
    id: "forms-payment-method",
    title: "Pick how to pay.",
    blurb: "Skipping a required choice gets flagged.",
    family: "forms",
    tone: "paper",
    uses: ["Button", "Radio"],
    Demo: PaymentMethod,
  },
  {
    id: "forms-airlines",
    title: "Fly who you like.",
    blurb: "Type to add airlines as chips.",
    family: "forms",
    uses: ["TokenInput"],
    Demo: Airlines,
  },
  {
    id: "drag-toasts",
    title: "Swipe a toast away.",
    blurb: "Past a third, letting go dismisses it.",
    family: "drag",
    size: "tall",
    tone: "sky",
    uses: ["createPointerSensor", "animate"],
    Demo: Toasts,
  },
];

/**
 * The same list under a second name, because the importing module already has a
 * `tiles` registry of its own: the lead can write
 * `import { formTiles } from "./tiles-forms"` without renaming either one.
 */
export const formTiles = tiles;


