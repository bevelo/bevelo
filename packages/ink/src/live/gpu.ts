import { INK_BRUSHES, type InkGrain, type InkStampTexture } from "../pure/brushes";
import { STAMP_VARIANTS, type InkStamp, type InkStampWalker } from "../pure/stamps";
import type { InkErasure, InkSample, InkStroke, Rect } from "../pure/types";
import { nibOf } from "./paint";
import { context2d, defaultCanvasFactory, type InkCanvas, type InkCanvasFactory } from "./surface";
import { dabAtlas, PAPER_TEXELS, paperKey, paperTexture } from "./textures";

// The WebGL2 rasteriser. It paints the same coverage the Canvas2D path paints, from the same
// samples, dabs and paper, but on the GPU:
//
// - dabs are instanced quads sampling the dab atlas, composited source-over;
// - a swept nib is a distance field evaluated per pixel. The oval nib is an affine image of a disc
//   (rotate by the nib angle, stretch the minor axis to the major), so in the nib's own frame the
//   sweep between two samples is a round cone and its distance is exact. Segments are unioned with
//   the MAX blend equation, so joints never double up;
// - one full-screen pass multiplies coverage by the paper, sampled in world coordinates, and
//   applies the colour, writing premultiplied pixels a 2D context composites directly.
//
// The coverage target only grows, in powers of two, and each raster uses a viewport into it, so
// rasterising many strokes allocates once.

const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);

const STAMP_VERTEX = `#version 300 es
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec4 a_shape;
layout(location = 2) in vec3 a_more;
uniform vec2 u_origin;
uniform float u_scale;
uniform vec2 u_size;
uniform float u_variants;
out vec2 v_uv;
out float v_alpha;
void main() {
  float c = cos(a_more.x), s = sin(a_more.x);
  vec2 local = a_corner * a_shape.zw;
  vec2 world = a_shape.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 px = (world - u_origin) * u_scale;
  gl_Position = vec4(px.x / u_size.x * 2.0 - 1.0, 1.0 - px.y / u_size.y * 2.0, 0.0, 1.0);
  v_uv = vec2((a_corner.x * 0.5 + 0.5 + a_more.z) / u_variants, a_corner.y * 0.5 + 0.5);
  v_alpha = a_more.y;
}`;

const STAMP_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_alpha;
uniform sampler2D u_atlas;
out vec4 outColor;
void main() {
  float a = texture(u_atlas, v_uv).a * v_alpha;
  outColor = vec4(a);
}`;

const SWEEP_VERTEX = `#version 300 es
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec4 a_segment;
layout(location = 2) in vec2 a_radii;
uniform vec2 u_origin;
uniform float u_scale;
uniform vec2 u_size;
out vec2 v_world;
flat out vec4 v_segment;
flat out vec2 v_radii;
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
}`;

const SWEEP_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_world;
flat in vec4 v_segment;
flat in vec2 v_radii;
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
  outColor = vec4(coverage);
}`;

const FINISH_VERTEX = `#version 300 es
layout(location = 0) in vec2 a_corner;
void main() { gl_Position = vec4(a_corner, 0.0, 1.0); }`;

const FINISH_FRAGMENT = `#version 300 es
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
  float coverage = texture(u_coverage, frag / u_capacity).a;
  vec2 world = u_origin + vec2(frag.x, u_size.y - frag.y) / u_scale;
  float paper = texture(u_paper, world / u_grain).a;
  float a = coverage * mix(1.0, paper, u_useGrain) * u_color.a;
  outColor = vec4(u_color.rgb * a, a);
}`;

/** Where a finished raster sits in the rasteriser's canvas, for `drawImage`'s source rectangle. */
export interface InkGpuRaster {
  readonly canvas: InkCanvas;
  readonly sx: number;
  readonly sy: number;
  readonly width: number;
  readonly height: number;
}

/**
 * One coverage buffer on the GPU. A renderer rasterises through one target, and each live stroke
 * keeps its own between frames, so the two never paint over each other's coverage.
 */
export interface InkGpuTarget {
  /**
   * Starts a raster of `area` (world units) at up to `scale` pixels per unit, clearing the coverage.
   * Returns the scale used, lower when the area would exceed the largest side, or 0 when the
   * context is gone.
   */
  begin(area: Rect, scale: number): number;
  /**
   * Adds coverage for samples [from, to) of `stroke`; a stamped brush takes its dabs from `walker`.
   * Provisional coverage lasts until the next `finish` only, for a live stroke's unsettled end;
   * add it after the frame's lasting coverage.
   */
  cover(stroke: Pick<InkStroke, "brush" | "nibAngle">, samples: readonly InkSample[], from: number, to: number, walker: InkStampWalker | undefined, provisional?: boolean): void;
  /** Cuts erasures out of the coverage. */
  erase(erasures: readonly InkErasure[]): void;
  /**
   * Colours the coverage through the paper into the context's output canvas. Draw from the returned
   * rectangle before any other target finishes: they share that canvas.
   */
  finish(stroke: Pick<InkStroke, "brush" | "color">): InkGpuRaster;
  /** Releases the coverage buffer. */
  dispose(): void;
}

/**
 * A GPU ink rasteriser: one WebGPU device or WebGL2 context with its shaders and textures, shared
 * by every target made from it. Browsers cap live contexts at a handful, so a page makes one and
 * shares it.
 */
export interface InkGpu {
  /** Which API paints. */
  readonly backend: "webgpu" | "webgl2";
  /** False once the context is lost; callers then paint with Canvas2D. */
  readonly available: boolean;
  /** A new coverage buffer, or undefined when the context is gone. */
  createTarget(): InkGpuTarget | undefined;
  /** Releases the context's resources. */
  dispose(): void;
}

/** Options for a GPU rasteriser. */
export interface InkGpuOptions {
  /** Makes the WebGL canvas and the texture sources. */
  readonly createCanvas?: InkCanvasFactory;
  /** The largest raster side, in pixels. */
  readonly maxSide?: number;
}

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | undefined {
  const program = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const;
  for (const [type, source] of shaders) {
    const shader = gl.createShader(type);
    if (shader === null) return undefined;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return undefined;
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : undefined;
}

/** A CSS colour as premultiplication-ready RGBA in 0..1, parsed by the platform itself. */
export function colorParser(factory: InkCanvasFactory): (color: string) => readonly [number, number, number, number] {
  const ctx = context2d(factory(1, 1));
  const memo = new Map<string, readonly [number, number, number, number]>();
  return (color) => {
    const known = memo.get(color);
    if (known !== undefined) return known;
    ctx.fillStyle = "#000";
    ctx.fillStyle = color;
    const value = String(ctx.fillStyle);
    let rgba: readonly [number, number, number, number] = [0, 0, 0, 1];
    const hex = /^#([0-9a-f]{6})$/i.exec(value);
    const fn = /^rgba?\(([^)]+)\)$/i.exec(value);
    if (hex) {
      const n = Number.parseInt(hex[1]!, 16);
      rgba = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
    } else if (fn) {
      const parts = fn[1]!.split(",").map((part) => Number.parseFloat(part));
      rgba = [(parts[0] ?? 0) / 255, (parts[1] ?? 0) / 255, (parts[2] ?? 0) / 255, parts[3] ?? 1];
    }
    if (memo.size > 256) memo.clear();
    memo.set(color, rgba);
    return rgba;
  };
}

/** A WebGL2 rasteriser, or undefined where WebGL2 or its shaders are unavailable. */
export function createInkGpu(options: InkGpuOptions = {}): InkGpu | undefined {
  const factory = options.createCanvas ?? defaultCanvasFactory;
  const maxSide = Math.max(64, options.maxSide ?? 4096);
  let canvas: InkCanvas;
  try {
    canvas = factory(1, 1);
  } catch {
    return undefined;
  }
  const gl = (canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true }) ?? null) as WebGL2RenderingContext | null;
  if (gl === null) return undefined;
  const stampProgram = compile(gl, STAMP_VERTEX, STAMP_FRAGMENT);
  const sweepProgram = compile(gl, SWEEP_VERTEX, SWEEP_FRAGMENT);
  const finishProgram = compile(gl, FINISH_VERTEX, FINISH_FRAGMENT);
  if (stampProgram === undefined || sweepProgram === undefined || finishProgram === undefined) return undefined;
  const parse = colorParser(factory);

  const uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  const uniform = (program: WebGLProgram, name: string) => {
    let table = uniforms.get(program);
    if (table === undefined) { table = new Map(); uniforms.set(program, table); }
    if (!table.has(name)) table.set(name, gl.getUniformLocation(program, name));
    return table.get(name)!;
  };

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
  const instances = gl.createBuffer();
  let scratch = new Float32Array(4096);

  const makeVao = (layout: readonly (readonly [location: number, size: number, offset: number])[], stride: number) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (const [location, size, offset] of layout) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(location, 1);
    }
    gl.bindVertexArray(null);
    return vao;
  };
  const stampVao = makeVao([[1, 4, 0], [2, 3, 4]], 7);
  const sweepVao = makeVao([[1, 4, 0], [2, 2, 4]], 6);
  const finishVao = gl.createVertexArray();
  gl.bindVertexArray(finishVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const textures = new Map<string, WebGLTexture>();
  const upload = (key: string, source: InkCanvas, repeat: boolean): WebGLTexture => {
    let texture = textures.get(key);
    if (texture !== undefined) return texture;
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (repeat) gl.generateMipmap(gl.TEXTURE_2D);
    textures.set(key, texture);
    return texture;
  };
  const atlas = (kind: InkStampTexture) => upload(`dab:${kind}`, dabAtlas(factory, kind).canvas, false);
  const paper = (grain: InkGrain | undefined) => upload(paperKey(grain), paperTexture(factory, grain), true);

  let lost = false;
  const onLost = () => { lost = true; };
  (canvas as EventTarget).addEventListener?.("webglcontextlost", onLost);
  const alive = () => !lost && !gl.isContextLost();

  const reserve = (floats: number): Float32Array => {
    if (scratch.length < floats) scratch = new Float32Array(2 ** Math.ceil(Math.log2(floats)));
    return scratch;
  };

  const drawSweep = (segments: number, data: Float32Array, rotation: number, aspect: number): void => {
    if (segments === 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, segments * 6), gl.STREAM_DRAW);
    gl.uniform1f(uniform(sweepProgram, "u_rotation"), rotation);
    gl.uniform1f(uniform(sweepProgram, "u_aspect"), Math.max(aspect, 1e-3));
    gl.bindVertexArray(sweepVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, segments);
    gl.bindVertexArray(null);
  };

  const targets = new Set<() => void>();

  const createTarget = (): InkGpuTarget | undefined => {
    if (!alive()) return undefined;
    const coverage = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    // The coverage plus this frame's provisional coverage, made on the first provisional cover.
    const scratch = gl.createTexture();
    const scratchBuffer = gl.createFramebuffer();
    let sketching = false;
    let capacityW = 0, capacityH = 0;
    let view = { x: 0, y: 0, scale: 1, width: 1, height: 1 };

    const ensureCapacity = (width: number, height: number): void => {
      if (width <= capacityW && height <= capacityH) return;
      capacityW = Math.max(capacityW, 2 ** Math.ceil(Math.log2(width)));
      capacityH = Math.max(capacityH, 2 ** Math.ceil(Math.log2(height)));
      for (const [texture, buffer] of [[coverage, framebuffer], [scratch, scratchBuffer]] as const) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, capacityW, capacityH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };

    const target = (program: WebGLProgram): void => {
      gl.useProgram(program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sketching ? scratchBuffer : framebuffer);
      gl.viewport(0, 0, view.width, view.height);
      gl.uniform2f(uniform(program, "u_origin"), view.x, view.y);
      gl.uniform1f(uniform(program, "u_scale"), view.scale);
      gl.uniform2f(uniform(program, "u_size"), view.width, view.height);
    };

    const release = () => {
      gl.deleteTexture(coverage);
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(scratch);
      gl.deleteFramebuffer(scratchBuffer);
    };
    targets.add(release);

    return {
        begin(area, scale) {
          if (!alive()) return 0;
          const fit = Math.min(scale, maxSide / Math.max(1, area.width), maxSide / Math.max(1, area.height));
          const width = Math.max(1, Math.ceil(area.width * fit));
          const height = Math.max(1, Math.ceil(area.height * fit));
          ensureCapacity(width, height);
          view = { x: area.x, y: area.y, scale: fit, width, height };
          sketching = false;
          gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
          gl.viewport(0, 0, width, height);
          gl.disable(gl.SCISSOR_TEST);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          return fit;
        },
        cover(stroke, samples, from, to, walker, provisional = false) {
          const brush = INK_BRUSHES[stroke.brush];
          const end = Math.min(to, samples.length);
          if (provisional && !sketching) {
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scratchBuffer);
            gl.disable(gl.SCISSOR_TEST);
            gl.blitFramebuffer(0, 0, view.width, view.height, 0, 0, view.width, view.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
            sketching = true;
          }
          gl.enable(gl.BLEND);
          if (brush.paint.kind === "stamped" && walker !== undefined) {
            const stamps: InkStamp[] = [];
            walker.walk(samples, end, (stamp) => stamps.push(stamp));
            if (stamps.length === 0) return;
            const data = reserve(stamps.length * 7);
            stamps.forEach((stamp, index) => {
              data.set([stamp.x, stamp.y, stamp.length / 2, stamp.width / 2, stamp.rotation, Math.min(1, stamp.alpha), stamp.variant], index * 7);
            });
            target(stampProgram);
            gl.uniform1f(uniform(stampProgram, "u_variants"), STAMP_VARIANTS);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, atlas(brush.paint.texture));
            gl.uniform1i(uniform(stampProgram, "u_atlas"), 0);
            gl.blendEquation(gl.FUNC_ADD);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.bindBuffer(gl.ARRAY_BUFFER, instances);
            gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, stamps.length * 7), gl.STREAM_DRAW);
            gl.bindVertexArray(stampVao);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, stamps.length);
            gl.bindVertexArray(null);
            return;
          }
          const nib = nibOf(brush);
          const rotation = nib.kind === "oval" ? (nib.angle === "user" ? stroke.nibAngle : nib.fixedAngle) : 0;
          const aspect = nib.kind === "oval" ? nib.aspect : 1;
          const start = Math.max(0, from);
          if (start >= end) return;
          const data = reserve((end - start) * 6);
          let count = 0;
          for (let index = start; index < end; index += 1) {
            const b = samples[index]!;
            const a = index > 0 ? samples[index - 1]! : b;
            data.set([a.x, a.y, b.x, b.y, a.width / 2, b.width / 2], count * 6);
            count += 1;
          }
          target(sweepProgram);
          gl.blendEquation(gl.MAX);
          gl.blendFunc(gl.ONE, gl.ONE);
          drawSweep(count, data, rotation, aspect);
          gl.blendEquation(gl.FUNC_ADD);
        },
        erase(erasures) {
          if (erasures.length === 0) return;
          let total = 0;
          for (const erasure of erasures) total += Math.max(1, erasure.path.length);
          const data = reserve(total * 6);
          let count = 0;
          for (const erasure of erasures) {
            const r = erasure.width / 2;
            erasure.path.forEach((point, index) => {
              const previous = erasure.path[Math.max(0, index - 1)]!;
              data.set([previous.x, previous.y, point.x, point.y, r, r], count * 6);
              count += 1;
            });
          }
          gl.enable(gl.BLEND);
          target(sweepProgram);
          gl.blendEquation(gl.FUNC_ADD);
          gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
          drawSweep(count, data, 0, 1);
        },
        finish(stroke) {
          const brush = INK_BRUSHES[stroke.brush];
          const [r, g, b, a] = parse(stroke.color);
          // The output canvas only grows; resizing it clears it, which finishing overwrites anyway.
          if (canvas.width < view.width || canvas.height < view.height) {
            canvas.width = Math.max(canvas.width, 2 ** Math.ceil(Math.log2(view.width)));
            canvas.height = Math.max(canvas.height, 2 ** Math.ceil(Math.log2(view.height)));
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.viewport(0, 0, view.width, view.height);
          gl.disable(gl.BLEND);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(finishProgram);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, sketching ? scratch : coverage);
          sketching = false;
          gl.uniform1i(uniform(finishProgram, "u_coverage"), 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, paper(brush.grain));
          gl.uniform1i(uniform(finishProgram, "u_paper"), 1);
          gl.uniform2f(uniform(finishProgram, "u_capacity"), capacityW, capacityH);
          gl.uniform2f(uniform(finishProgram, "u_size"), view.width, view.height);
          gl.uniform2f(uniform(finishProgram, "u_origin"), view.x, view.y);
          gl.uniform1f(uniform(finishProgram, "u_scale"), view.scale);
          gl.uniform1f(uniform(finishProgram, "u_grain"), (brush.grain?.scale ?? 1) * PAPER_TEXELS);
          gl.uniform1f(uniform(finishProgram, "u_useGrain"), brush.grain !== undefined && brush.grain.depth > 0 ? 1 : 0);
              gl.uniform4f(uniform(finishProgram, "u_color"), r, g, b, a);
          gl.bindVertexArray(finishVao);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          gl.bindVertexArray(null);
          gl.activeTexture(gl.TEXTURE0);
          return { canvas, sx: 0, sy: canvas.height - view.height, width: view.width, height: view.height };
        },
        dispose() {
          if (!targets.delete(release)) return;
          release();
        },
      };
  };

  return {
    backend: "webgl2",
    get available() { return alive(); },
    createTarget,
    dispose() {
      (canvas as EventTarget).removeEventListener?.("webglcontextlost", onLost);
      for (const release of targets) release();
      targets.clear();
      for (const texture of textures.values()) gl.deleteTexture(texture);
      textures.clear();
      gl.deleteBuffer(quad);
      gl.deleteBuffer(instances);
      for (const program of [stampProgram, sweepProgram, finishProgram]) gl.deleteProgram(program);
      lost = true;
    },
  };
}

const shared = new WeakMap<InkCanvasFactory, InkGpu | null>();

/**
 * The one GPU rasteriser for a canvas factory, made on first use; undefined without WebGL2. Every
 * renderer and live stroke on a page shares it instead of opening a context each.
 */
export function sharedInkGpu(factory: InkCanvasFactory = defaultCanvasFactory): InkGpu | undefined {
  let gpu = shared.get(factory);
  if (gpu === undefined || (gpu !== null && !gpu.available)) {
    gpu = createInkGpu({ createCanvas: factory }) ?? null;
    shared.set(factory, gpu);
  }
  return gpu ?? undefined;
}
