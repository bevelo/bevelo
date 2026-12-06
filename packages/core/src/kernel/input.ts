// Normalized input facts shared by primitives. The kernel transports an input
// as unknown; adapters own every DOM interpretation of it.
//
// Internal module: not a public subpath.

/** The reading direction a keyboard movement follows. */
export type ReadingDirection = "ltr" | "rtl";

/** Adapter-owned reading-direction probe for one opaque keyboard input. */
export type ReadingDirectionProbe = (input: unknown) => ReadingDirection;
/** The keyboard facts a primitive may read from an opaque input. */
export interface KeyInput {
  readonly key?: unknown;
  readonly defaultPrevented?: unknown;
  readonly preventDefault?: () => void;
}

/** The key of one opaque keyboard input, or undefined when it is not a key input. */
export function inputKey(input: unknown): string | undefined {
  const key = (input as KeyInput | null)?.key;
  return typeof key === "string" ? key : undefined;
}

/** Prevent the default of one opaque input when the transport provides the operation. */
export function preventInputDefault(input: unknown): void {
  (input as KeyInput | null)?.preventDefault?.();
}

/** Whether one opaque input already had its default prevented. */
export function inputDefaultPrevented(input: unknown): boolean {
  return (input as KeyInput | null)?.defaultPrevented === true;
}

/** Stop one opaque input from propagating when the transport provides the operation. */
export function stopInputPropagation(input: unknown): void {
  const stop = (input as { stopPropagation?: () => void } | null)?.stopPropagation;
  if (typeof stop === "function") {
    stop.call(input);
  }
}

/** One normalized keyboard stroke, with modifiers reduced to plain booleans. */
export interface InputKeyStroke {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/** Read one opaque input as a keyboard stroke, or undefined when it is not one. */
export function inputKeyStroke(input: unknown): InputKeyStroke | undefined {
  const raw = input as KeyInput & {
    readonly ctrlKey?: unknown;
    readonly metaKey?: unknown;
    readonly altKey?: unknown;
    readonly shiftKey?: unknown;
  };
  if (typeof raw.key !== "string") {
    return undefined;
  }
  return {
    key: raw.key,
    ctrlKey: raw.ctrlKey === true,
    metaKey: raw.metaKey === true,
    altKey: raw.altKey === true,
    shiftKey: raw.shiftKey === true,
  };
}

/** Read one keyboard modifier through the input's modifier probe when it exists. */
export function inputModifierState(input: unknown, name: string): boolean | undefined {
  const probe = (input as {
    readonly getModifierState?: (modifier: string) => unknown;
  } | null)?.getModifierState;
  if (typeof probe !== "function") {
    return undefined;
  }
  const value = probe.call(input, name);
  return typeof value === "boolean" ? value : undefined;
}

/** Read plain text carried by one clipboard input when the transport exposes it. */
export function inputClipboardText(input: unknown): string | undefined {
  const clipboard = (input as {
    readonly clipboardData?: {
      readonly getData?: (type: string) => unknown;
    } | null;
  } | null)?.clipboardData;
  if (clipboard === null || clipboard === undefined || typeof clipboard.getData !== "function") {
    return undefined;
  }
  const text = clipboard.getData("text");
  return typeof text === "string" ? text : undefined;
}

/** The pointer facts a primitive may read from an opaque pointer input. */
export interface InputPointer {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly timeStamp: number;
  readonly isPrimary: boolean | undefined;
  readonly pointerType: string | undefined;
  readonly button: number | undefined;
}

/** Read one opaque input as pointer facts, or undefined when it carries no point. */
export function inputPointer(input: unknown): InputPointer | undefined {
  const raw = input as {
    readonly pointerId?: unknown;
    readonly clientX?: unknown;
    readonly clientY?: unknown;
    readonly timeStamp?: unknown;
    readonly isPrimary?: unknown;
    readonly pointerType?: unknown;
    readonly button?: unknown;
  } | null;
  if (
    raw === null ||
    typeof raw.pointerId !== "number" ||
    typeof raw.clientX !== "number" ||
    typeof raw.clientY !== "number"
  ) {
    return undefined;
  }
  return {
    pointerId: raw.pointerId,
    clientX: raw.clientX,
    clientY: raw.clientY,
    timeStamp: typeof raw.timeStamp === "number" ? raw.timeStamp : 0,
    isPrimary: typeof raw.isPrimary === "boolean" ? raw.isPrimary : undefined,
    pointerType: typeof raw.pointerType === "string" ? raw.pointerType : undefined,
    button: typeof raw.button === "number" ? raw.button : undefined,
  };
}

/** Read the target carried by one opaque input. */
export function inputTarget(input: unknown): unknown {
  return (input as { target?: unknown } | null)?.target;
}

/** Read the string value a form-control target carries. */
export function inputValue(input: unknown): string | undefined {
  const target = inputTarget(input) as { value?: unknown } | null | undefined;
  return typeof target?.value === "string" ? target.value : undefined;
}

/** Read the caret end a text-control target carries. */
export function inputCaretEnd(input: unknown): number | undefined {
  const target = inputTarget(input) as { selectionEnd?: unknown } | null | undefined;
  return typeof target?.selectionEnd === "number" ? target.selectionEnd : undefined;
}

/** Whether the platform's command key is Meta, as on Apple devices. A server
 * renders the other platforms' spelling. */
export function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/iu.test(nav.userAgentData?.platform ?? nav.platform ?? nav.userAgent ?? "");
}
