export const SHADER = /* wgsl */ `


struct View {
  origin: vec2f, size: vec2f,
  scale: f32, variants: f32, rotation: f32, aspect: f32,
  grain: f32, useGrain: f32, pad0: f32, pad1: f32,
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
};

@vertex fn stampVertex(@builtin(vertex_index) vertex: u32, @location(0) shape: vec4f, @location(1) more: vec4f, @location(2) maskUv: vec4f) -> StampOut {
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
  out.aspect = max(shape.z, shape.w) / max(min(shape.z, shape.w), 1e-5);
  return out;
}

@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var atlasSampler: sampler;
@group(0) @binding(3) var particleMask: texture_2d<f32>;
@group(0) @binding(4) var maskSampler: sampler;

fn aspectU(u: f32, aspect: f32) -> f32 {
  let edge = 0.1875 / max(aspect, 1.0);
  if (u < edge) { return u * aspect; }
  if (u < 1.0 - edge) { return (u - edge) * 0.625 / max(1.0 - 2.0 * edge, 1e-5) + 0.1875; }
  return 1.0 - (1.0 - u) * aspect;
}

@fragment fn stampFragment(in: StampOut) -> @location(0) vec4f {
  let localU = select(in.localUv.x, aspectU(in.localUv.x, in.aspect), in.uvRange.x < 0.0);
  let tileU = mix(max(in.uvRange.x, 0.0), in.uvRange.y, localU);
  let particleUv = vec2f((tileU + in.variant) / view.variants, in.uv.y);
  let particle = textureSample(atlas, atlasSampler, particleUv).a;
  let maskUv = (in.center + (in.world - in.center) * view.mask.z) / max(view.mask.y, 1e-5) + in.maskOffset;
  let uvA = vec2f(maskUv.x * 0.62 - maskUv.y * 0.26, maskUv.x * 0.26 + maskUv.y * 0.62) + vec2f(0.13, 0.29);
  let uvB = vec2f(maskUv.x * 0.79 + maskUv.y * 0.45, -maskUv.x * 0.45 + maskUv.y * 0.79) + vec2f(0.61, 0.17);
  let m1 = textureSample(particleMask, maskSampler, maskUv).a;
  let ma = textureSample(particleMask, maskSampler, uvA).a;
  let mb = textureSample(particleMask, maskSampler, uvB).a;
  let mixM = ma * 0.44 + mb * 0.56;
  let antiTiled = clamp((mix(mixM, ma * mb, 0.50) - 0.11) / 0.68, 0.0, 1.0);
  let mask = mix(1.0, select(m1, antiTiled, view.mask.z > 0.5), view.mask.x);
  let value = particle * mask;
  let x = clamp((value - in.threshold) * 100.0, 0.0, 1.0);
  let thresholded = value * (x * x * (3.0 - 2.0 * x));
  let shaped = mix(particle, thresholded, view.mask.w);
  return vec4f(shaped * in.alpha);
}

struct SweepOut {
  @builtin(position) position: vec4f,
  @location(0) world: vec2f,
  @location(1) @interpolate(flat) segment: vec4f,
  @location(2) @interpolate(flat) radii: vec2f,
};

@vertex fn sweepVertex(@builtin(vertex_index) vertex: u32, @location(0) segment: vec4f, @location(1) radii: vec2f) -> SweepOut {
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
  return vec4f(clamp(0.5 - distance / edge, 0.0, 1.0));
}

@vertex fn finishVertex(@builtin(vertex_index) vertex: u32) -> @builtin(position) vec4f {
  return vec4f(corner(vertex), 0.0, 1.0);
}

@group(0) @binding(1) var coverage: texture_2d<f32>;
@group(0) @binding(2) var paper: texture_2d<f32>;
@group(0) @binding(3) var paperSampler: sampler;

@fragment fn finishFragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let world = view.origin + position.xy / view.scale;
  let uv1 = world / view.grain;
  let coverageTexel = textureLoad(coverage, vec2i(position.xy), 0);
  let covered = max(coverageTexel.a, coverageTexel.r);
  let grain = textureSample(paper, paperSampler, uv1).a;
  let a = covered * mix(1.0, grain, view.useGrain) * view.color.a;
  return vec4f(view.color.rgb * a, a);
}
`;
