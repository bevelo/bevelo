// WebGL2 rendering binding for ink paint plans.
// @experimental — may change in any minor release.

import { inkBrush } from "../pure/brushes";
import { planInkStroke, sampleInkAtDistance } from "../pure/layout";
import { lineEndPolygons } from "../pure/line-ends";
import { generateInkTextures } from "../pure/texture";
import type { InkBrushDefinition, InkBrushId, InkPaintPlan, InkPolygon, InkStroke } from "../pure/types";

/** Affine transform from world units into device pixels: `[a,b,c,d,e,f]`. */
export type InkAffineTransform = readonly [number, number, number, number, number, number];

/** Options for the WebGL2 ink renderer. */
export interface InkWebGLRendererOptions {
  readonly seed?: number;
}

type Point = { readonly x: number; readonly y: number };
type TextureKey = `${string}:${number}:${boolean}`;

const IDENTITY: InkAffineTransform = [1, 0, 0, 1, 0, 0];
const VERTEX_SHADER = `#version 300 es
layout(location=0) in vec2 a_position;
layout(location=1) in vec2 a_texcoord;
layout(location=2) in float a_opacity;
uniform mat3 u_transform;
uniform vec2 u_resolution;
out vec2 v_texcoord;
out float v_opacity;
void main() {
  vec3 pixel = u_transform * vec3(a_position, 1.0);
  vec2 clip = (pixel.xy / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_texcoord = a_texcoord;
  v_opacity = a_opacity;
}
`;
const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
uniform vec4 u_color;
uniform sampler2D u_texture;
uniform int u_textured;
uniform int u_role;
in vec2 v_texcoord;
in float v_opacity;
out vec4 outColor;
void main() {
  float alpha = 1.0;
  if (u_textured == 1) {
    alpha = texture(u_texture, v_texcoord).r;
    if (u_role == 1) alpha *= smoothstep(0.0, 0.35, v_texcoord.x) * 0.28 + smoothstep(0.0, 0.08, v_texcoord.x) * 0.72;
    if (u_role == 2) alpha *= (1.0 - smoothstep(0.65, 1.0, v_texcoord.x)) * 0.28 + (1.0 - smoothstep(0.92, 1.0, v_texcoord.x)) * 0.72;
  }
  float outAlpha = u_color.a * alpha * v_opacity;
  outColor = vec4(u_color.rgb * outAlpha, outAlpha);
}
`;

function signedArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function insideTriangle(point: Point, a: Point, b: Point, c: Point): boolean {
  const ab = cross(a, b, point);
  const bc = cross(b, c, point);
  const ca = cross(c, a, point);
  return ab >= 0 && bc >= 0 && ca >= 0;
}

function fanTriangles(points: readonly Point[]): number[] {
  const result: number[] = [];
  for (let i = 1; i + 1 < points.length; i += 1) result.push(0, i, i + 1);
  return result;
}

/** Ear-clipping triangulation for the simple polygons emitted by ink geometry. */
export function triangulateInkPolygon(points: readonly Point[]): readonly number[] {
  if (points.length < 3) return [];
  const oriented = signedArea(points) >= 0 ? [...points] : [...points].reverse();
  const indices = oriented.map((_, index) => index);
  const triangles: number[] = [];
  let guard = 0;
  while (indices.length > 3 && guard < points.length * points.length) {
    let clipped = false;
    for (let i = 0; i < indices.length; i += 1) {
      const previousIndex = indices[(i - 1 + indices.length) % indices.length]!;
      const currentIndex = indices[i]!;
      const nextIndex = indices[(i + 1) % indices.length]!;
      const previous = oriented[previousIndex]!;
      const current = oriented[currentIndex]!;
      const next = oriented[nextIndex]!;
      if (cross(previous, current, next) <= 1e-10) continue;
      let contains = false;
      for (const otherIndex of indices) {
        if (otherIndex === previousIndex || otherIndex === currentIndex || otherIndex === nextIndex) continue;
        if (insideTriangle(oriented[otherIndex]!, previous, current, next)) {
          contains = true;
          break;
        }
      }
      if (contains) continue;
      triangles.push(previousIndex, currentIndex, nextIndex);
      indices.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) return fanTriangles(points);
    guard += 1;
  }
  if (indices.length === 3) triangles.push(indices[0]!, indices[1]!, indices[2]!);
  if (signedArea(points) < 0) {
    const reverseMap = new Map(oriented.map((_, index) => [index, points.length - 1 - index]));
    return triangles.map((index) => reverseMap.get(index) ?? index);
  }
  return triangles;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (shader === null) throw new Error("Unable to allocate a WebGL shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) ?? "unknown shader compile error";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function parseHexColor(value: string): [number, number, number, number] | undefined {
  const hex = value.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{3,8}$/.test(hex)) return undefined;
  if (hex.length === 3 || hex.length === 4) {
    const r = parseInt(hex[0]! + hex[0]!, 16);
    const g = parseInt(hex[1]! + hex[1]!, 16);
    const b = parseInt(hex[2]! + hex[2]!, 16);
    const a = hex.length === 4 ? parseInt(hex[3]! + hex[3]!, 16) : 255;
    return [r / 255, g / 255, b / 255, a / 255];
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : 255;
    return [r / 255, g / 255, b / 255, a / 255];
  }
  return undefined;
}

function parseRgbColor(value: string): [number, number, number, number] | undefined {
  const match = /^rgba?\(([^)]+)\)$/i.exec(value.trim());
  if (match === null) return undefined;
  const parts = match[1]!.split(",").map((part) => part.trim());
  if (parts.length < 3) return undefined;
  const channel = (part: string): number => part.endsWith("%") ? parseFloat(part) * 2.55 : parseFloat(part);
  return [
    Math.min(255, Math.max(0, channel(parts[0]!))) / 255,
    Math.min(255, Math.max(0, channel(parts[1]!))) / 255,
    Math.min(255, Math.max(0, channel(parts[2]!))) / 255,
    parts[3] === undefined ? 1 : Math.min(1, Math.max(0, parseFloat(parts[3]))),
  ];
}

/** Resolve a practical subset of CSS colors into linear shader uniforms. */
export function parseInkColor(value: string): readonly [number, number, number, number] {
  const direct = parseHexColor(value) ?? parseRgbColor(value);
  if (direct !== undefined) return direct;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (context !== null) {
      context.fillStyle = "#000000";
      context.fillStyle = value;
      const normalized = context.fillStyle;
      const parsed = parseHexColor(normalized) ?? parseRgbColor(normalized);
      if (parsed !== undefined) return parsed;
    }
  }
  const named: Record<string, [number, number, number, number]> = {
    black: [0, 0, 0, 1],
    white: [1, 1, 1, 1],
    red: [1, 0, 0, 1],
    green: [0, 0.5019607843137255, 0, 1],
    blue: [0, 0, 1, 1],
    transparent: [0, 0, 0, 0],
  };
  return named[value.trim().toLowerCase()] ?? [0, 0, 0, 1];
}

function dedupePolygonPoints(input: readonly Point[]): Point[] {
  const output: Point[] = [];
  for (const point of input) {
    const previous = output[output.length - 1];
    if (previous === undefined || Math.hypot(point.x - previous.x, point.y - previous.y) > 1e-8) output.push(point);
  }
  while (output.length > 1) {
    const first = output[0]!;
    const last = output[output.length - 1]!;
    if (Math.hypot(first.x - last.x, first.y - last.y) > 1e-8) break;
    output.pop();
  }
  return output;
}

function pushTriangle(vertices: number[], a: Point, b: Point, c: Point, opacity: number): void {
  vertices.push(a.x, a.y, 0, 0, opacity, b.x, b.y, 0, 0, opacity, c.x, c.y, 0, 0, opacity);
}

function appendPolygon(vertices: number[], polygon: InkPolygon, transform?: { x: number; y: number; angle: number }): void {
  const cos = transform === undefined ? 1 : Math.cos(transform.angle);
  const sin = transform === undefined ? 0 : Math.sin(transform.angle);
  const points = polygon.points.map((point) => {
    if (transform === undefined) return point;
    return {
      x: transform.x + point.x * cos - point.y * sin,
      y: transform.y + point.x * sin + point.y * cos,
    };
  });
  const deduped = dedupePolygonPoints(points);
  const triangles = triangulateInkPolygon(deduped);
  for (let i = 0; i + 2 < triangles.length; i += 3) {
    pushTriangle(vertices, deduped[triangles[i]!]!, deduped[triangles[i + 1]!]!, deduped[triangles[i + 2]!]!, polygon.opacity);
  }
}

/** GPU ink renderer. The host owns canvas sizing, camera transforms and frame scheduling. */
export class InkWebGLRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly seed: number;
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly textures = new Map<TextureKey, WebGLTexture>();
  private readonly uniformTransform: WebGLUniformLocation;
  private readonly uniformResolution: WebGLUniformLocation;
  private readonly uniformColor: WebGLUniformLocation;
  private readonly uniformTextured: WebGLUniformLocation;
  private readonly uniformRole: WebGLUniformLocation;

  constructor(gl: WebGL2RenderingContext, options: InkWebGLRendererOptions = {}) {
    this.gl = gl;
    this.seed = options.seed ?? 1;
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (program === null) throw new Error("Unable to allocate a WebGL program");
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) ?? "unknown shader link error";
      gl.deleteProgram(program);
      throw new Error(message);
    }
    this.program = program;
    const buffer = gl.createBuffer();
    if (buffer === null) throw new Error("Unable to allocate a WebGL vertex buffer");
    this.buffer = buffer;
    const requiredUniform = (name: string): WebGLUniformLocation => {
      const location = gl.getUniformLocation(program, name);
      if (location === null) throw new Error(`Missing WebGL uniform ${name}`);
      return location;
    };
    this.uniformTransform = requiredUniform("u_transform");
    this.uniformResolution = requiredUniform("u_resolution");
    this.uniformColor = requiredUniform("u_color");
    this.uniformTextured = requiredUniform("u_textured");
    this.uniformRole = requiredUniform("u_role");
  }

  /** Drop cached GPU texture tiles. */
  clear(): void {
    for (const texture of this.textures.values()) this.gl.deleteTexture(texture);
    this.textures.clear();
  }

  /** Render a complete stroke. `transform` maps world coordinates into device pixels. */
  render(stroke: InkStroke, brush?: InkBrushDefinition, transform: InkAffineTransform = IDENTITY): InkPaintPlan {
    const definition = brush ?? inkBrush(stroke.brush);
    const plan = planInkStroke(stroke, definition);
    this.renderPlan(plan, transform);
    return plan;
  }

  /** Render a precomputed paint plan. */
  renderPlan(plan: InkPaintPlan, transform: InkAffineTransform = IDENTITY): void {
    const gl = this.gl;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 8);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
    gl.uniformMatrix3fv(this.uniformTransform, false, [
      transform[0], transform[1], 0,
      transform[2], transform[3], 0,
      transform[4], transform[5], 1,
    ]);
    gl.uniform2f(this.uniformResolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);

    const color = parseInkColor(plan.color);
    const fillVertices: number[] = [];
    for (const polygon of plan.polygons) appendPolygon(fillVertices, { ...polygon, opacity: polygon.opacity * plan.opacity });
    if (fillVertices.length > 0) this.draw(fillVertices, color, false, 0, null);

    const textureGroups = new Map<string, { vertices: number[]; texture: WebGLTexture; role: number }>();
    for (const stamp of plan.stamps) {
      const texture = this.texture(plan.brush, stamp.variant, stamp.small);
      const role = stamp.role === "start" ? 1 : stamp.role === "end" ? 2 : 0;
      const key = `${stamp.variant}:${stamp.small}:${role}`;
      let group = textureGroups.get(key);
      if (group === undefined) {
        group = { vertices: [], texture, role };
        textureGroups.set(key, group);
      }
      const sliceTarget = Math.max(3, stamp.width * 0.45);
      const sliceCount = Math.min(32, Math.max(1, Math.ceil(stamp.length / sliceTarget)));
      const textureSpan = Math.max(0.0001, stamp.textureEnd - stamp.textureStart);
      for (let slice = 0; slice < sliceCount; slice += 1) {
        const t0 = slice / sliceCount;
        const t1 = (slice + 1) / sliceCount;
        const d0 = stamp.startDistance + (stamp.endDistance - stamp.startDistance) * t0;
        const d1 = stamp.startDistance + (stamp.endDistance - stamp.startDistance) * t1;
        const p0 = plan.samples.length > 1 ? sampleInkAtDistance(plan.samples, d0) : undefined;
        const p1 = plan.samples.length > 1 ? sampleInkAtDistance(plan.samples, d1) : undefined;
        const x0 = p0?.x ?? stamp.x - Math.cos(stamp.angle) * stamp.length * (0.5 - t0);
        const y0 = p0?.y ?? stamp.y - Math.sin(stamp.angle) * stamp.length * (0.5 - t0);
        const x1 = p1?.x ?? stamp.x + Math.cos(stamp.angle) * stamp.length * (t1 - 0.5);
        const y1 = p1?.y ?? stamp.y + Math.sin(stamp.angle) * stamp.length * (t1 - 0.5);
        const dx = x1 - x0;
        const dy = y1 - y0;
        const length = Math.max(0.5, Math.hypot(dx, dy)) + 0.15;
        const angle = Math.hypot(dx, dy) < 1e-9 ? stamp.angle : Math.atan2(dy, dx);
        const width = p0 !== undefined && p1 !== undefined ? Math.max(0.5, p0.radius + p1.radius) : stamp.width;
        const ux = Math.cos(angle) * length / 2;
        const uy = Math.sin(angle) * length / 2;
        const nx = -Math.sin(angle) * width / 2;
        const ny = Math.cos(angle) * width / 2;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        const u0 = stamp.textureStart + textureSpan * t0;
        const u1 = stamp.textureStart + textureSpan * t1;
        const opacity = stamp.opacity * plan.opacity;
        const a = { x: cx - ux - nx, y: cy - uy - ny };
        const b = { x: cx + ux - nx, y: cy + uy - ny };
        const c = { x: cx + ux + nx, y: cy + uy + ny };
        const d = { x: cx - ux + nx, y: cy - uy + ny };
        const coords = [a, b, c, a, c, d];
        const tex = [
          [u0, 0], [u1, 0], [u1, 1],
          [u0, 0], [u1, 1], [u0, 1],
        ];
        for (let i = 0; i < 6; i += 1) {
          const point = coords[i]!;
          const uv = tex[i]!;
          group.vertices.push(point.x, point.y, uv[0]!, uv[1]!, opacity);
        }
      }
    }
    for (const group of textureGroups.values()) this.draw(group.vertices, color, true, group.role, group.texture);

    const endVertices: number[] = [];
    for (const end of plan.lineEnds) {
      for (const polygon of lineEndPolygons(end.kind, end.width)) {
        appendPolygon(endVertices, { points: polygon, opacity: plan.opacity }, end);
      }
    }
    if (endVertices.length > 0) this.draw(endVertices, color, false, 0, null);
  }

  private draw(vertices: number[], color: readonly [number, number, number, number], textured: boolean, role: number, texture: WebGLTexture | null): void {
    const gl = this.gl;
    gl.uniform4f(this.uniformColor, color[0], color[1], color[2], color[3]);
    gl.uniform1i(this.uniformTextured, textured ? 1 : 0);
    gl.uniform1i(this.uniformRole, role);
    if (textured && texture !== null) gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 5);
  }

  private texture(brush: InkBrushDefinition, variant: number, small: boolean): WebGLTexture {
    const key: TextureKey = `${brush.id}:${variant}:${small}`;
    const cached = this.textures.get(key);
    if (cached !== undefined) return cached;
    const set = generateInkTextures(brush, this.seed);
    const tiles = small ? set.smallTiles : set.tiles;
    const tile = tiles[variant % Math.max(1, tiles.length)];
    if (tile === undefined) throw new Error(`Brush ${brush.id} has no texture tiles`);
    const gl = this.gl;
    const texture = gl.createTexture();
    if (texture === null) throw new Error("Unable to allocate a WebGL texture");
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, tile.width, tile.height, 0, gl.RED, gl.UNSIGNED_BYTE, tile.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(key, texture);
    return texture;
  }
}

/** Create a WebGL2 renderer from a canvas, or throw when WebGL2 is unavailable. */
export function createInkWebGLRenderer(canvas: HTMLCanvasElement | OffscreenCanvas, options: InkWebGLRendererOptions = {}): InkWebGLRenderer {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (gl === null) throw new Error("WebGL2 is unavailable");
  return new InkWebGLRenderer(gl as WebGL2RenderingContext, options);
}

/** Render a stroke by brush id without supplying a custom definition. */
export function renderInkBrushWebGL(
  renderer: InkWebGLRenderer,
  brush: InkBrushId,
  stroke: Omit<InkStroke, "brush">,
  transform?: InkAffineTransform,
): InkPaintPlan {
  return renderer.render({ ...stroke, brush }, inkBrush(brush), transform);
}
