// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// ?presentation=sheet or ?presentation=auto presents a popup that supports it
// as a sheet, always or on small touch screens. The *-sheet projects set it.
// Its own module, since specs import some fixture modules in Node.
function presentationOption() {
  const presentation = new URLSearchParams(location.search).get("presentation")
  return presentation ? { presentation: presentation as "auto" | "sheet" } : {}
}

export { presentationOption }
