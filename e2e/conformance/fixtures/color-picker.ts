// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The color picker every implementation renders. Labels, values and order
// are the contract the specs rely on, so change them here and nowhere else.
const colorPickerFixture = {
  label: "Brand color",
  name: "color",
  inputLabel: "Color value",
  swatches: ["#ef4444", "#22c55e", "oklch(0.7 0.2 250)"],
}

// Options a spec can set through the URL: ?default=<color> starts with it,
// ?disabled, ?readonly, ?cancel cancels every change, ?space=hsv|hsl|oklch picks
// the space, ?gamut=srgb|p3|false the gamut, ?x= and ?y= name the area's
// channels, ?vertical runs the hue track vertically, and ?alphaThumb puts the
// slider thumb (not the alpha thumb) on the alpha track.
function colorPickerOptions() {
  const params = new URLSearchParams(location.search)
  const gamut = params.get("gamut")
  const space = params.get("space")
  return {
    defaultValue: params.get("default") ?? "#3b82f6",
    disabled: params.has("disabled"),
    readOnly: params.has("readonly"),
    cancel: params.has("cancel"),
    space: (space === "hsl" || space === "oklch" || space === "hsv" ? space : undefined) as
      | "hsv"
      | "hsl"
      | "oklch"
      | undefined,
    gamut: (gamut === "p3" || gamut === "srgb" ? gamut : gamut === "false" ? false : undefined) as
      | "srgb"
      | "p3"
      | false
      | undefined,
    x: (params.get("x") ?? undefined) as string | undefined,
    y: (params.get("y") ?? undefined) as string | undefined,
    vertical: params.has("vertical"),
    alphaThumb: params.has("alphaThumb"),
  }
}

export { colorPickerFixture, colorPickerOptions }
