import type { InkGrain, InkMaskTexture, InkStampTexture } from "../../pure/brushes";
import { growOutput, SEGMENT_STRIDE, STAMP_STRIDE, type InkInstances } from "../instances";
import { defaultCanvasFactory, type InkCanvas } from "../surface";
import { dabAtlas, dabAtlasVertical, dabVariantCount, maskTexture, PAPER_TEXELS, paperKey, paperTexture } from "../textures";
import { colorParser } from "../raster/color";
import type { InkRasterExecutor, InkRasterView } from "../raster/commands";
import { createInkRasterTarget } from "../raster/target";
import type { InkGpu, InkGpuOptions, InkGpuTarget } from "../raster/types";
import { FINISH_FRAGMENT, FINISH_VERTEX, QUAD, STAMP_FRAGMENT, STAMP_VERTEX, SWEEP_FRAGMENT, SWEEP_VERTEX } from "./webgl2-shaders";

// The WebGL2 executor. It owns only API-specific device, texture, buffer, shader and draw state;
// coverage state, brush planning and instance packing live in the backend-neutral raster pipe.
//
// - dabs are instanced quads sampling the dab atlas;
// - a swept nib is a distance field evaluated per pixel, unioned with the MAX blend equation;
// - one full-screen pass multiplies coverage by the paper and applies the colour.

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

/** A WebGL2 rasteriser, or undefined where WebGL2 or its shaders are unavailable. */
export function createWebGl2Backend(options: InkGpuOptions = {}): InkGpu | undefined {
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
  const stampVao = makeVao([[1, 4, 0], [2, 4, 4], [3, 4, 8], [4, 1, 12], [5, 1, 13]], STAMP_STRIDE);
  const sweepVao = makeVao([[1, 4, 0], [2, 2, 4], [3, 2, 6]], 8);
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
  const mask = (kind: InkMaskTexture) => upload(`mask:${kind}`, maskTexture(factory, kind), true);
  const paper = (grain: InkGrain | undefined) => upload(paperKey(grain), paperTexture(factory, grain), true);

  let lost = false;
  const onLost = (event?: Event) => {
    event?.preventDefault?.();
    lost = true;
  };
  (canvas as EventTarget).addEventListener?.("webglcontextlost", onLost);
  const alive = () => !lost && !gl.isContextLost();

  let instanceCapacity = 0;
  const uploadInstances = (sub: Float32Array): void => {
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    if (typeof gl.bufferSubData === "function") {
      if (sub.byteLength > instanceCapacity) {
        instanceCapacity = Math.max(4096, 2 ** Math.ceil(Math.log2(sub.byteLength)));
        gl.bufferData(gl.ARRAY_BUFFER, instanceCapacity, gl.STREAM_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sub);
    } else {
      gl.bufferData(gl.ARRAY_BUFFER, sub, gl.STREAM_DRAW);
    }
  };

  const drawSweep = ({ data, count }: InkInstances, rotation: number, aspect: number): void => {
    if (count === 0) return;
    uploadInstances(data.subarray(0, count * SEGMENT_STRIDE));
    gl.uniform1f(uniform(sweepProgram, "u_rotation"), rotation);
    gl.uniform1f(uniform(sweepProgram, "u_aspect"), aspect);
    gl.bindVertexArray(sweepVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    gl.bindVertexArray(null);
  };

  const targetReleases = new Set<() => void>();

  const createTargetExecutor = (): InkRasterExecutor => {
    const coverage = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    const scratch = gl.createTexture();
    const scratchBuffer = gl.createFramebuffer();
    let allocatedW = 0, allocatedH = 0;

    const ensureCapacity = (capacityW: number, capacityH: number): void => {
      if (capacityW <= allocatedW && capacityH <= allocatedH) return;
      allocatedW = capacityW;
      allocatedH = capacityH;
      for (const [texture, buffer] of [[coverage, framebuffer], [scratch, scratchBuffer]] as const) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, allocatedW, allocatedH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };

    const bindTarget = (program: WebGLProgram, view: InkRasterView, provisional: boolean): void => {
      gl.useProgram(program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, provisional ? scratchBuffer : framebuffer);
      gl.viewport(0, 0, view.width, view.height);
      gl.uniform2f(uniform(program, "u_origin"), view.x, view.y);
      gl.uniform1f(uniform(program, "u_scale"), view.scale);
      gl.uniform2f(uniform(program, "u_size"), view.width, view.height);
    };

    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      gl.deleteTexture(coverage);
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(scratch);
      gl.deleteFramebuffer(scratchBuffer);
    };
    targetReleases.add(release);

    return {
      begin(view, capacityW, capacityH) {
        if (!alive()) return false;
        ensureCapacity(capacityW, capacityH);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.viewport(0, 0, view.width, view.height);
        gl.disable(gl.SCISSOR_TEST);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return true;
      },
      copyCoverage(view) {
        if (!alive()) return;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scratchBuffer);
        gl.disable(gl.SCISSOR_TEST);
        gl.blitFramebuffer(0, 0, view.width, view.height, 0, 0, view.width, view.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      },
      stamp(command) {
        if (!alive() || command.instances.count === 0) return;
        gl.enable(gl.BLEND);
        bindTarget(stampProgram, command.view, command.provisional);
        const layer = command.layer;
        gl.uniform1f(uniform(stampProgram, "u_variants"), dabVariantCount(layer.texture));
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, atlas(layer.texture));
        gl.uniform1i(uniform(stampProgram, "u_atlas"), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, mask(layer.mask?.texture ?? "crayonMask"));
        gl.uniform1i(uniform(stampProgram, "u_mask"), 1);
        gl.uniform1f(uniform(stampProgram, "u_maskDepth"), command.mask[0]);
        gl.uniform1f(uniform(stampProgram, "u_maskScale"), command.mask[1]);
        gl.uniform1f(uniform(stampProgram, "u_maskMovement"), command.mask[2]);
        gl.uniform1f(uniform(stampProgram, "u_useMask"), command.mask[3]);
        gl.uniform1f(uniform(stampProgram, "u_verticalAtlas"), dabAtlasVertical(layer.texture) ? 1 : 0);
        gl.blendEquation(layer.particleBlend === "max" ? gl.MAX : gl.FUNC_ADD);
        if (layer.particleBlend === "add" || layer.particleBlend === "max") gl.blendFunc(gl.ONE, gl.ONE);
        else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        // Additive/source coverage accumulates in alpha; max coverage accumulates separately in red.
        // The finish pass takes their maximum, so additions in later frames cannot darken a core
        // that an earlier frame already unioned into coverage.
        gl.colorMask(layer.particleBlend === "max", false, false, layer.particleBlend !== "max");
        uploadInstances(command.instances.data.subarray(0, command.instances.count * STAMP_STRIDE));
        gl.bindVertexArray(stampVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, command.instances.count);
        gl.bindVertexArray(null);
        gl.colorMask(true, true, true, true);
        gl.blendEquation(gl.FUNC_ADD);
        gl.activeTexture(gl.TEXTURE0);
      },
      sweep(command) {
        if (!alive() || command.instances.count === 0) return;
        gl.enable(gl.BLEND);
        bindTarget(sweepProgram, command.view, command.provisional);
        if (command.operation === "erase") {
          gl.blendEquation(gl.FUNC_ADD);
          gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
          gl.colorMask(true, true, true, true);
        } else {
          gl.blendEquation(gl.MAX);
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.colorMask(false, false, false, true);
        }
        drawSweep(command.instances, command.rotation, command.aspect);
        gl.colorMask(true, true, true, true);
        gl.blendEquation(gl.FUNC_ADD);
      },
      finish(command) {
        if (!alive()) return { canvas, sx: 0, sy: 0, width: 0, height: 0 };
        const brush = command.brush;
        const [r, g, b, a] = parse(command.color);
        growOutput(canvas, command.view.width, command.view.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, command.view.width, command.view.height);
        gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(finishProgram);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, command.source === "scratch" ? scratch : coverage);
        gl.uniform1i(uniform(finishProgram, "u_coverage"), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, paper(brush.grain));
        gl.uniform1i(uniform(finishProgram, "u_paper"), 1);
        gl.uniform2f(uniform(finishProgram, "u_capacity"), command.capacityW, command.capacityH);
        gl.uniform2f(uniform(finishProgram, "u_size"), command.view.width, command.view.height);
        gl.uniform2f(uniform(finishProgram, "u_origin"), command.view.x, command.view.y);
        gl.uniform1f(uniform(finishProgram, "u_scale"), command.view.scale);
        gl.uniform1f(uniform(finishProgram, "u_grain"), (brush.grain?.scale ?? 1) * PAPER_TEXELS);
        gl.uniform1f(uniform(finishProgram, "u_useGrain"), brush.grain !== undefined && brush.grain.depth > 0 ? 1 : 0);
        gl.uniform4f(uniform(finishProgram, "u_color"), r, g, b, a * (brush.blendAlpha ?? 1));
        gl.bindVertexArray(finishVao);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
        return { canvas, sx: 0, sy: canvas.height - command.view.height, width: command.view.width, height: command.view.height };
      },
      dispose() {
        if (!targetReleases.delete(release)) return;
        release();
      },
    };
  };

  const createTarget = (): InkGpuTarget | undefined => {
    if (!alive()) return undefined;
    return createInkRasterTarget(createTargetExecutor(), maxSide);
  };

  return {
    backend: "webgl2",
    get available() { return alive(); },
    createTarget,
    dispose() {
      (canvas as EventTarget).removeEventListener?.("webglcontextlost", onLost);
      for (const release of targetReleases) release();
      targetReleases.clear();
      for (const texture of textures.values()) gl.deleteTexture(texture);
      textures.clear();
      gl.deleteBuffer(quad);
      gl.deleteBuffer(instances);
      gl.deleteVertexArray?.(stampVao);
      gl.deleteVertexArray?.(sweepVao);
      gl.deleteVertexArray?.(finishVao);
      for (const program of [stampProgram, sweepProgram, finishProgram]) gl.deleteProgram(program);
      lost = true;
    },
  };
}
