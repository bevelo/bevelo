export interface DemoFlags {
  readonly controlled: boolean;
  readonly frozen: boolean;
  readonly rtl: boolean;
  readonly remount: boolean;
  readonly delay: number;
  readonly motion: "gentle" | "playful" | "snappy" | undefined;
  readonly reduced: boolean;
}

export function demoFlags(): DemoFlags {
  const params = new URLSearchParams(location.search);
  return {
    controlled: params.has("controlled") || params.has("frozen") || params.has("remount"),
    frozen: params.has("frozen"),
    rtl: params.has("rtl"),
    remount: params.has("remount"),
    delay: Number(params.get("delay") ?? 0) || 0,
    motion: feelOf(params.get("motion")),
    reduced: params.has("reduced"),
  };
}

function feelOf(value: string | null): DemoFlags["motion"] {
  return value === "gentle" || value === "playful" || value === "snappy" ? value : undefined;
}
