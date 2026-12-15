export const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);

export const STAMP_VERTEX = `#version 300 es
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec4 a_shape;
layout(location = 2) in vec4 a_more;
layout(location = 3) in vec4 a_maskOffset;
layout(location = 4) in float a_aspectRatio;
layout(location = 5) in float a_endpoint;
uniform vec2 u_origin;
uniform float u_scale;
uniform vec2 u_size;
uniform float u_variants;
out vec2 v_uv;
out vec2 v_local;
out vec2 v_world;
out vec2 v_center;
out vec2 v_maskOffset;
out vec2 v_uvRange;
out float v_alpha;
out float v_threshold;
out float v_variant;
out float v_aspect;
out float v_endpoint;
out float v_endpointAcross;
void main() {
  float c = cos(a_more.x), s = sin(a_more.x);
  vec2 local = a_corner * a_shape.zw;
  vec2 world = a_shape.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 px = (world - u_origin) * u_scale;
  gl_Position = vec4(px.x / u_size.x * 2.0 - 1.0, 1.0 - px.y / u_size.y * 2.0, 0.0, 1.0);
  v_uv = vec2((a_corner.x * 0.5 + 0.5 + a_more.z) / u_variants, a_corner.y * 0.5 + 0.5);
  v_local = a_corner * 0.5 + 0.5;
  v_world = world;
  v_center = a_shape.xy;
  v_maskOffset = a_maskOffset.xy;
  v_uvRange = a_maskOffset.zw;
  v_alpha = a_more.y;
  v_threshold = a_more.w;
  v_variant = a_more.z;
  v_aspect = max(a_aspectRatio, 1e-5);
  v_endpoint = a_endpoint;
  v_endpointAcross = a_shape.z > a_shape.w ? a_corner.x * 0.5 + 0.5 : a_corner.y * 0.5 + 0.5;
}`;

export const STAMP_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_local;
in vec2 v_world;
in vec2 v_center;
in vec2 v_maskOffset;
in vec2 v_uvRange;
in float v_alpha;
in float v_threshold;
in float v_variant;
in float v_aspect;
in float v_endpoint;
in float v_endpointAcross;
uniform sampler2D u_atlas;
uniform sampler2D u_mask;
uniform float u_variants;
uniform float u_maskDepth;
uniform float u_maskScale;
uniform float u_maskMovement;
uniform float u_useMask;
uniform float u_verticalAtlas;
out vec4 outColor;
float aspectU(float u, float aspect) {
  float edge = 0.1875 / max(aspect, 1e-5);
  if (u < edge) return u * aspect;
  if (u < 1.0 - edge) return (u - edge) * 0.625 / max(1.0 - 2.0 * edge, 1e-5) + 0.1875;
  return 1.0 - (1.0 - u) * aspect;
}
void main() {
  float localU = v_uvRange.x < 0.0 ? aspectU(v_local.x, v_aspect) : v_local.x;
  float tileU = mix(max(v_uvRange.x, 0.0), v_uvRange.y, localU);
  vec2 particleUv = u_verticalAtlas > 0.5 ? vec2(tileU, (v_uv.y + v_variant) / u_variants) : vec2((tileU + v_variant) / u_variants, v_uv.y);
  float particle = texture(u_atlas, particleUv).a;
  float inverseMaskScale = 1.0 / max(u_maskScale, 1e-5);
  float maskCenterScale = u_maskMovement * inverseMaskScale;
  vec2 maskUv = v_center * maskCenterScale + (v_world - v_center) * inverseMaskScale + v_maskOffset - vec2(0.5 * maskCenterScale);
  float mask = mix(1.0, texture(u_mask, maskUv).a, u_maskDepth);
  float value = particle * mask;
  float x = clamp((value - v_threshold) * 100.0, 0.0, 1.0);
  float thresholded = value * (x * x * (3.0 - 2.0 * x));
  float shaped = mix(particle, thresholded, u_useMask);
  float alpha = v_alpha;
  if (v_endpoint > 1.5) alpha *= mix(0.5, 2.5, v_endpointAcross);
  else if (v_endpoint > 0.5) alpha *= mix(2.5, 0.5, v_endpointAcross);
  outColor = vec4(shaped * alpha);
}`;

export const SWEEP_VERTEX = `#version 300 es
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec4 a_segment;
layout(location = 2) in vec2 a_radii;
layout(location = 3) in vec2 a_alpha;
uniform vec2 u_origin;
uniform float u_scale;
uniform vec2 u_size;
out vec2 v_world;
flat out vec4 v_segment;
flat out vec2 v_radii;
flat out vec2 v_alpha;
void main() {
  vec2 a = a_segment.xy, b = a_segment.zw;
  vec2 d = b - a;
  float len = length(d);
  vec2 along = len > 1e-6 ? d / len : vec2(1.0, 0.0);
  vec2 across = vec2(-along.y, along.x);
  float reach = max(a_radii.x, a_radii.y) + 2.0 / u_scale;
  vec2 base = a_corner.x < 0.0 ? a - along * reach : b + along * reach;
  vec2 world = base + across * reach * a_corner.y;
  vec2 px = (world - u_origin) * u_scale;
  gl_Position = vec4(px.x / u_size.x * 2.0 - 1.0, 1.0 - px.y / u_size.y * 2.0, 0.0, 1.0);
  v_world = world;
  v_segment = a_segment;
  v_radii = a_radii;
  v_alpha = a_alpha;
}`;

export const SWEEP_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_world;
flat in vec4 v_segment;
flat in vec2 v_radii;
flat in vec2 v_alpha;
uniform float u_rotation;
uniform float u_aspect;
out vec4 outColor;
vec2 nibFrame(vec2 p) {
  float c = cos(u_rotation), s = sin(u_rotation);
  vec2 q = vec2(p.x * c + p.y * s, -p.x * s + p.y * c);
  return vec2(q.x, q.y / u_aspect);
}
void main() {
  vec2 a = nibFrame(v_segment.xy);
  vec2 b = nibFrame(v_segment.zw);
  vec2 p = nibFrame(v_world);
  vec2 ba = b - a, pa = p - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0);
  float distance = length(pa - ba * h) - mix(v_radii.x, v_radii.y, h);
  float edge = max(fwidth(distance), 1e-5);
  float coverage = clamp(0.5 - distance / edge, 0.0, 1.0);
  outColor = vec4(coverage * mix(v_alpha.x, v_alpha.y, h));
}`;

export const FINISH_VERTEX = `#version 300 es
layout(location = 0) in vec2 a_corner;
void main() { gl_Position = vec4(a_corner, 0.0, 1.0); }`;

export const FINISH_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_coverage;
uniform sampler2D u_paper;
uniform vec2 u_capacity;
uniform vec2 u_size;
uniform vec2 u_origin;
uniform float u_scale;
uniform float u_grain;
uniform float u_useGrain;
uniform vec4 u_color;
out vec4 outColor;
void main() {
  vec2 frag = gl_FragCoord.xy;
  vec4 coverageTexel = texture(u_coverage, frag / u_capacity);
  float coverage = max(coverageTexel.a, coverageTexel.r);
  vec2 world = u_origin + vec2(frag.x, u_size.y - frag.y) / u_scale;
  float paper = texture(u_paper, world / u_grain).a;
  float a = coverage * mix(1.0, paper, u_useGrain) * u_color.a;
  outColor = vec4(u_color.rgb * a, a);
}`;
