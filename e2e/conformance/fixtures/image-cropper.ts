// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The image cropper every implementation renders. Labels, sizes and order
// are the contract the specs rely on, so change them here and nowhere else.
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">',
  '<rect width="200" height="150" fill="#ef4444"/>',
  '<rect x="200" width="200" height="150" fill="#22c55e"/>',
  '<rect y="150" width="200" height="150" fill="#3b82f6"/>',
  '<rect x="200" y="150" width="200" height="150" fill="#eab308"/>',
  "</svg>",
].join("")

const imageCropperFixture = {
  label: "Photo",
  alt: "Four colored squares",
  src: `data:image/svg+xml,${encodeURIComponent(svg)}`,
  handles: ["nw", "ne", "se", "sw", "e"] as const,
}

// A crop as the outputs show it, like "50,0,300,300 r90 fx".
function describeCrop(crop: {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  flipX: boolean
  flipY: boolean
}) {
  const flips = `${crop.flipX ? " fx" : ""}${crop.flipY ? " fy" : ""}`
  return `${crop.x},${crop.y},${crop.width},${crop.height} r${crop.rotation}${flips}`
}

// Options a spec can set through the URL: ?mode=frame, ?aspect=1,
// ?shape=circle, ?default=x,y,width,height, ?disabled, and ?cancel cancels
// every change.
function cropFromParam(value: string | null) {
  if (!value) {
    return undefined
  }
  const [x = 0, y = 0, width = 0, height = 0] = value.split(",").map(Number)
  return { x, y, width, height }
}

function imageCropperOptions() {
  const params = new URLSearchParams(location.search)
  const crop = cropFromParam(params.get("default"))
  return {
    mode: (params.get("mode") ?? "box") as "box" | "frame",
    shape: (params.get("shape") ?? "rectangle") as "rectangle" | "circle",
    disabled: params.has("disabled"),
    cancel: params.has("cancel"),
    ...(params.get("aspect") && { aspect: Number(params.get("aspect")) }),
    ...(crop && { defaultCrop: crop }),
  }
}

export { describeCrop, imageCropperFixture, imageCropperOptions }
