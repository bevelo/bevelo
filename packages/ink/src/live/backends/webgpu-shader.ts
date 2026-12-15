export const SHADER = /* wgsl */ `


struct View {
  origin: vec2f, size: vec2f,
  scale: f32, variants: f32, rotation: f32, aspect: f32,
  grain: f32, useGrain: f32, verticalAtlas: f32, pad1: f32,
  color: vec4f,
  mask: vec4f,
  pad: vec4f,
};
@group(0) @binding(0) var<uniform> view: View;

fn corner(index: u32) -> vec2f {
  var quad = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  return quad[index];
}

fn toClip(world: vec2f) -> vec4f {
  let px = (world - view.origin) * view.scale;
  return vec4f(px.x / view.size.x * 2.0 - 1.0, 1.0 - px.y / view.size.y * 2.0, 0.0, 1.0);
}

struct StampOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) alpha: f32,
  @location(2) localUv: vec2f,
  @location(3) world: vec2f,
  @location(4) center: vec2f,
  @location(5) maskOffset: vec2f,
  @location(6) threshold: f32,
  @location(7) variant: f32,
  @location(8) aspect: f32,
  @location(9) uvRange: vec2f,
  @location(10) endpoint: f32,
  @location(11) endpointAcross: f32,
};

@vertex fn stampVertex(@builtin(vertex_index) vertex: u32, @location(0) shape: vec4f, @location(1) more: vec4f, @location(2) maskUv: vec4f, @location(3) aspect: f32, @location(4) endpoint: f32) -> StampOut {
  let c = corner(vertex);
  let cs = cos(more.x);
  let sn = sin(more.x);
  let local = c * shape.zw;
  let world = shape.xy + vec2f(local.x * cs - local.y * sn, local.x * sn + local.y * cs);
  var out: StampOut;
  out.position = toClip(world);
  out.uv = vec2f((c.x * 0.5 + 0.5 + more.z) / view.variants, c.y * 0.5 + 0.5);
  out.alpha = more.y;
  out.localUv = c * 0.5 + vec2f(0.5);
  out.world = world;
  out.center = shape.xy;
  out.maskOffset = maskUv.xy;
  out.uvRange = maskUv.zw;
  out.threshold = more.w;
  out.variant = more.z;
  out.aspect = max(aspect, 1e-5);
  out.endpoint = endpoint;
  out.endpointAcross = select(c.y * 0.5 + 0.5, c.x * 0.5 + 0.5, shape.z > shape.w);
  return out;
}

@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var atlasSampler: sampler;
@group(0) @binding(3) var particleMask: texture_2d<f32>;
@group(0) @binding(4) var maskSampler: sampler;

fn aspectU(u: f32, aspect: f32) -> f32 {
  let edge = 0.1875 / max(aspect, 1e-5);
  if (u < edge) { return u * aspect; }
  if (u < 1.0 - edge) { return (u - edge) * 0.625 / max(1.0 - 2.0 * edge, 1e-5) + 0.1875; }
  return 1.0 - (1.0 - u) * aspect;
}

@fragment fn stampFragment(in: StampOut) -> @location(0) vec4f {
  let localU = select(in.localUv.x, aspectU(in.localUv.x, in.aspect), in.uvRange.x < 0.0);
  let tileU = mix(max(in.uvRange.x, 0.0), in.uvRange.y, localU);
  var particleUv = vec2f((tileU + in.variant) / view.variants, in.uv.y);
  if (view.verticalAtlas > 0.5) { particleUv = vec2f(tileU, (in.uv.y + in.variant) / view.variants); }
  let particle = textureSample(atlas, atlasSampler, particleUv).a;
  let inverseMaskScale = 1.0 / max(view.mask.y, 1e-5);
  let maskCenterScale = view.mask.z * inverseMaskScale;
  let maskUv = in.center * maskCenterScale + (in.world - in.center) * inverseMaskScale + in.maskOffset - vec2f(0.5 * maskCenterScale);
  let mask = mix(1.0, textureSample(particleMask, maskSampler, maskUv).a, view.mask.x);
  let value = particle * mask;
  let x = clamp((value - in.threshold) * 100.0, 0.0, 1.0);
  let thresholded = value * (x * x * (3.0 - 2.0 * x));
  let shaped = mix(particle, thresholded, view.mask.w);
  var alpha = in.alpha;
  if (in.endpoint > 1.5) { alpha *= mix(0.5, 2.5, in.endpointAcross); }
  else if (in.endpoint > 0.5) { alpha *= mix(2.5, 0.5, in.endpointAcross); }
  return vec4f(shaped * alpha);
}

struct SweepOut {
  @builtin(position) position: vec4f,
  @location(0) world: vec2f,
  @location(1) @interpolate(flat) segment: vec4f,
  @location(2) @interpolate(flat) radii: vec2f,
  @location(3) @interpolate(flat) alpha: vec2f,
};

@vertex fn sweepVertex(@builtin(vertex_index) vertex: u32, @location(0) segment: vec4f, @location(1) radii: vec2f, @location(2) alpha: vec2f) -> SweepOut {
  let c = corner(vertex);
  let a = segment.xy;
  let b = segment.zw;
  let len = length(b - a);
  let along = select(vec2f(1.0, 0.0), (b - a) / len, len > 1e-6);
  let across = vec2f(-along.y, along.x);
  let reach = max(radii.x, radii.y) + 2.0 / view.scale;
  let base = select(b + along * reach, a - along * reach, c.x < 0.0);
  let world = base + across * reach * c.y;
  var out: SweepOut;
  out.position = toClip(world);
  out.world = world;
  out.segment = segment;
  out.radii = radii;
  out.alpha = alpha;
  return out;
}

fn nibFrame(p: vec2f) -> vec2f {
  let c = cos(view.rotation);
  let s = sin(view.rotation);
  let q = vec2f(p.x * c + p.y * s, -p.x * s + p.y * c);
  return vec2f(q.x, q.y / view.aspect);
}

@fragment fn sweepFragment(in: SweepOut) -> @location(0) vec4f {
  let a = nibFrame(in.segment.xy);
  let b = nibFrame(in.segment.zw);
  let p = nibFrame(in.world);
  let ba = b - a;
  let pa = p - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0);
  let distance = length(pa - ba * h) - mix(in.radii.x, in.radii.y, h);
  let edge = max(fwidth(distance), 1e-5);
  return vec4f(clamp(0.5 - distance / edge, 0.0, 1.0) * mix(in.alpha.x, in.alpha.y, h));
}

@vertex fn finishVertex(@builtin(vertex_index) vertex: u32) -> @builtin(position) vec4f {
  return vec4f(corner(vertex), 0.0, 1.0);
}

@group(0) @binding(1) var coverage: texture_2d<f32>;
@group(0) @binding(2) var paper: texture_2d<f32>;
@group(0) @binding(3) var paperSampler: sampler;

@fragment fn finishFragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let world = view.origin + position.xy / view.scale;
  let grain = textureSample(paper, paperSampler, world / view.grain).a;
  let coverageTexel = textureLoad(coverage, vec2i(position.xy), 0);
  let covered = max(coverageTexel.a, coverageTexel.r);
  let a = covered * mix(1.0, grain, view.useGrain) * view.color.a;
  return vec4f(view.color.rgb * a, a);
}
`;
