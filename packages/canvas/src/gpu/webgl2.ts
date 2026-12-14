import type { CanvasElement } from "../types";
import type { CanvasBackendAttempt, CanvasBackendOptions, CanvasGpuBatch } from "./types";
import type { CanvasBackendDevice, CanvasDeviceResources } from "./device";
import { IB, S, setUniforms, ZERO } from "./internal";
import { GL_FS, GL_VS } from "./shaders";

export function initWebGl2<T extends CanvasElement>(
  canvas: HTMLCanvasElement,
  resources: CanvasDeviceResources,
  attempts: CanvasBackendAttempt[],
  o: CanvasBackendOptions,
): CanvasBackendDevice<T> | undefined {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true, antialias: true, premultipliedAlpha: true,
      preserveDrawingBuffer: o.preserveDrawingBuffer ?? false,
      failIfMajorPerformanceCaveat: o.failIfMajorPerformanceCaveat ?? false,
      powerPreference: o.powerPreference ?? "high-performance",
    }) as WebGL2RenderingContext | null;
  } catch { gl = null; }
  if (!gl || gl.isContextLost()) return undefined;
  let prog: WebGLProgram | null = null, vao: WebGLVertexArrayObject | null = null, vbo: WebGLBuffer | null = null, glTex: WebGLTexture | null = null;
  let uC: WebGLUniformLocation | null = null, uV: WebGLUniformLocation | null = null, capBytes = 0, texVer = -1;
  let canonicalBatch: CanvasGpuBatch | undefined;
  let canonicalCount = 0;

  const compile = (type: number, src: string): WebGLShader | null => {
    const s = gl!.createShader(type);
    if (!s) return null;
    gl!.shaderSource(s, src); gl!.compileShader(s);
    if (gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) return s;
    gl!.deleteShader(s); return null;
  };
  const build = (restoreBytes: number): boolean => {
    const vs = compile(gl.VERTEX_SHADER, GL_VS), fs = compile(gl.FRAGMENT_SHADER, GL_FS);
    if (!vs || !fs) { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); return false; }
    const p = gl.createProgram();
    if (!p) return false;
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl.deleteProgram(p); return false; }
    prog = p; uC = gl.getUniformLocation(p, "u_c"); uV = gl.getUniformLocation(p, "u_v");
    vao = gl.createVertexArray(); vbo = gl.createBuffer(); glTex = gl.createTexture?.() ?? null;
    capBytes = Math.max(256 * IB, restoreBytes); texVer = -1;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, capBytes, gl.DYNAMIC_DRAW);
    if (restoreBytes > 0 && canonicalBatch !== undefined) gl.bufferSubData(gl.ARRAY_BUFFER, 0, canonicalBatch.data.subarray(0, canonicalCount * S));
    const specs: readonly [number, number, boolean, number][] = [
      [4, gl.FLOAT, false, 0], [4, gl.UNSIGNED_BYTE, true, 16], [4, gl.UNSIGNED_BYTE, true, 20],
      [4, gl.FLOAT, false, 24], [4, gl.FLOAT, false, 40], [4, gl.UNSIGNED_SHORT, true, 56],
    ];
    for (let i = 0; i < specs.length; i += 1) {
      const [sz, tp, norm, off] = specs[i]!;
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, sz, tp, norm, IB, off); gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    if (glTex) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    }
    gl.useProgram(p);
    const uTex = gl.getUniformLocation(p, "u_tex");
    if (uTex) gl.uniform1i(uTex, 0);
    return true;
  };
  if (!build(0)) { if (prog) gl.deleteProgram(prog); return undefined; }

  let destroyed = false, lost = false;
  const onLost = (e: Event): void => { e.preventDefault(); lost = true; o.onLost?.({ kind: "webgl2", reason: "webglcontextlost" }); };
  const onRestored = (): void => { if (destroyed) return; lost = !build(canonicalCount * IB); if (!lost) o.onRestored?.({ kind: "webgl2" }); };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  const u = new Float32Array(8), cc = resources.clearColor ?? ZERO;
  attempts.push({ kind: "webgl2", ok: true, reason: "selected" });
  return {
    info: { kind: "webgl2", attempts },
    supportsRetained: true,
    get lost() { return lost; },
    execute(plan, f) {
      if (destroyed || lost || !prog || !vao || !vbo) return { drawn: 0, overlay: false };
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const atlas = resources.atlas;
      if (atlas && glTex && atlas.version !== texVer) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, glTex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.source);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        texVer = atlas.version;
      }
      if (plan.mode === "patch" && plan.patches !== undefined) {
        for (const patch of plan.patches) gl.bufferSubData(gl.ARRAY_BUFFER, patch.slot * IB, patch.data);
      }
      setUniforms(u, f);
      gl.viewport(0, 0, Math.max(canvas.width, 1), Math.max(canvas.height, 1));
      gl.clearColor(cc[0] * cc[3], cc[1] * cc[3], cc[2] * cc[3], cc[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (plan.totalCount > 0) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(prog);
        gl.uniform4f(uC, u[0]!, u[1]!, u[2]!, u[3]!); gl.uniform4f(uV, u[4]!, u[5]!, u[6]!, u[7]!);
        gl.bindVertexArray(vao);
        if (plan.mode === "full") {
          const bytes = plan.totalCount * IB;
          if (bytes > capBytes) { capBytes = Math.max(bytes, capBytes * 2); gl.bufferData(gl.ARRAY_BUFFER, capBytes, gl.DYNAMIC_DRAW); }
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, plan.batch.data.subarray(0, plan.totalCount * S));
        }
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, plan.totalCount);
        gl.bindVertexArray(null);
      }
      canonicalBatch = plan.batch;
      canonicalCount = plan.totalCount;
      return { drawn: plan.drawn, overlay: plan.overlay };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
      if (glTex) gl.deleteTexture?.(glTex); if (vbo) gl.deleteBuffer(vbo); if (vao) gl.deleteVertexArray(vao); if (prog) gl.deleteProgram(prog);
    },
  };
}
