import type { LayerConfig, RenderSnapshots, RenderTime, StudioProject } from "./types";
import { createDriftFeatureMap, pickDriftPoint, type DriftFlowMode } from "./drift-map";
import { mediaDrawRect } from "./media-frame";
import { shaderUniformsForLayer } from "./shader-params";

const vertexSource = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

export const fragmentSourceForTests = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_input;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_mediaTime;
uniform float u_loop;
uniform float u_frame;
uniform float u_seed;
uniform float u_mode;
uniform float u_a;
uniform float u_b;
uniform float u_c;
uniform float u_d;
uniform float u_e;
uniform float u_f;
uniform float u_g;
uniform float u_h;
uniform float u_i;
uniform float u_j;
uniform int u_kind;
uniform vec4 u_colorA;
uniform vec4 u_colorB;
uniform vec4 u_background;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32 + u_seed);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    value += amp * noise(p);
    p = mat2(1.62, 1.2, -1.2, 1.62) * p;
    amp *= 0.52;
  }
  return value;
}

vec3 grade(vec3 color, float glow) {
  color += glow * color * color;
  color = pow(max(color, 0.0), vec3(0.9));
  return color;
}

vec4 lumen(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
  float mode = floor(u_mode + 0.5);
  float t = u_time * 0.08 * max(u_e, 0.0);
  vec2 q = p * max(u_a, 0.2);
  q += vec2(fbm(q * 2.0 + t), fbm(q * 2.0 - t)) * u_b;
  float field = fbm(q * 3.0 + vec2(sin(t), cos(t)) * 1.7);
  float rings = abs(sin((length(p) * 7.0 - t * 6.0 + field * 3.0)));
  float ribbons = smoothstep(0.35, 0.95, sin(q.x * 8.0 + field * 5.0 + t * 6.0) * 0.5 + 0.5);
  float dots = smoothstep(0.88, 0.92, fract(field * 16.0 + hash(floor(q * 16.0))));
  float mask = field;
  if (mode == 1.0) mask = ribbons;
  if (mode == 2.0) mask = smoothstep(0.25, 0.9, 1.0 - length(p) + field * 0.4);
  if (mode == 3.0) mask = max(dots, smoothstep(0.72, 0.88, rings));
  vec4 col = mix(u_background, u_colorA, smoothstep(0.18, 0.86, mask));
  col = mix(col, u_colorB, smoothstep(0.55, 1.0, rings + field * 0.3));
  col.rgb = grade(col.rgb, u_c);
  return col;
}

float liquidEdge(vec2 uv) {
  float l = dot(texture(u_input, clamp(uv + vec2(-0.002, 0.0), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
  float r = dot(texture(u_input, clamp(uv + vec2(0.002, 0.0), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
  float t = dot(texture(u_input, clamp(uv + vec2(0.0, -0.002), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
  float b = dot(texture(u_input, clamp(uv + vec2(0.0, 0.002), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
  return abs(r - l) + abs(b - t);
}

vec3 chromatic(vec2 uv, vec2 warp, float amount) {
  vec2 split = normalize(warp + vec2(0.0001)) * amount;
  float r = texture(u_input, clamp(uv + warp + split, 0.0, 1.0)).r;
  float g = texture(u_input, clamp(uv + warp, 0.0, 1.0)).g;
  float b = texture(u_input, clamp(uv + warp - split, 0.0, 1.0)).b;
  return vec3(r, g, b);
}

vec4 liquid(vec2 uv) {
  vec2 aspect = vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect;
  float mode = floor(u_mode + 0.5);
  float t = (u_time * max(u_a, 0.01) + u_mediaTime * 0.33 + u_loop * 6.283185) * max(u_e, 0.0);
  float freq = max(u_b, 0.2);
  float amp = max(u_c, 0.05);
  float edge = liquidEdge(uv) * u_g;
  float baseField = fbm(p * freq + vec2(t * 0.42, -t * 0.31) + edge);
  float secondary = fbm((p + baseField) * (freq * 1.7) - vec2(t * 0.26, t * 0.21));
  float ripple = sin(length(p) * (18.0 + amp * 4.0) - t * 4.0 + baseField * 5.0);
  float cells = smoothstep(0.28, 0.82, abs(sin((p.x + secondary) * 9.0) * cos((p.y - baseField) * 11.0)));
  float glass = smoothstep(0.12, 0.88, baseField + secondary * 0.55);
  float field = baseField;
  if (mode == 1.0) field = ripple * 0.5 + 0.5;
  if (mode == 2.0) field = glass;
  if (mode == 3.0) field = cells;

  vec2 flow = vec2(
    sin((p.y + field + edge) * (9.0 + amp) + t * 1.7),
    cos((p.x - secondary - edge) * (8.0 + amp * 0.7) - t * 1.9)
  );
  flow += vec2(fbm(p * 3.0 + t), fbm(p * 3.0 - t)) - 0.5;
  vec2 warp = flow * (0.012 + u_d * 0.075) + edge * 0.018;

  vec3 inputColor = chromatic(uv, warp, u_j);
  vec4 generated = mix(u_colorA, u_colorB, smoothstep(0.12, 0.94, field));
  generated.rgb *= 0.75 + field * 0.65;
  float sourceMix = clamp(u_f, 0.0, 1.0);
  vec3 col = mix(generated.rgb, inputColor, sourceMix);
  col = mix(col, col + generated.rgb * field, 0.28);
  col = grade(col, u_h * 0.16);
  float alpha = mix(generated.a, 1.0, sourceMix);
  float grainAmount = u_i;
  float grain = hash(floor(uv * u_resolution.xy) + vec2(u_frame, u_seed)) - 0.5;
  col += grain * grainAmount;
  return vec4(max(col, 0.0), clamp(alpha, 0.0, 1.0));
}

void main() {
  vec2 uv = v_uv;
  vec4 inputColor = texture(u_input, uv);
  if (u_kind == 0) {
    vec4 generated = lumen(uv);
    float sourceMix = clamp(u_d, 0.0, 1.0);
    outColor = vec4(mix(generated.rgb, inputColor.rgb, sourceMix), mix(generated.a, inputColor.a, sourceMix));
  } else {
    outColor = liquid(uv);
  }
}`;

type Uniforms = Record<string, WebGLUniformLocation | null>;

export class ShaderPass {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly program: WebGLProgram | null = null;
  private readonly texture: WebGLTexture | null = null;
  private readonly uniforms: Uniforms = {};

  constructor(width: number, height: number) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    this.gl = this.canvas.getContext("webgl2", {
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });

    if (!this.gl) return;

    const gl = this.gl;
    const vertex = this.compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = this.compile(gl.FRAGMENT_SHADER, fragmentSourceForTests);
    const program = gl.createProgram();
    const texture = gl.createTexture();
    if (!vertex || !fragment || !program || !texture) return;

    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

    this.program = program;
    this.texture = texture;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    for (const name of [
      "u_input",
      "u_resolution",
      "u_time",
      "u_mediaTime",
      "u_loop",
      "u_frame",
      "u_seed",
      "u_mode",
      "u_a",
      "u_b",
      "u_c",
      "u_d",
      "u_e",
      "u_f",
      "u_g",
      "u_h",
      "u_i",
      "u_j",
      "u_kind",
      "u_colorA",
      "u_colorB",
      "u_background",
    ]) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }
  }

  get output() {
    return this.canvas;
  }

  resize(width: number, height: number) {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  render(layer: LayerConfig, input: HTMLCanvasElement, time: RenderTime) {
    if (!this.gl || !this.program || !this.texture) return input;

    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, input);

    gl.uniform1i(this.uniforms.u_input, 0);
    gl.uniform2f(this.uniforms.u_resolution, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uniforms.u_time, time.elapsedSec);
    gl.uniform1f(this.uniforms.u_mediaTime, time.mediaTimeSec);
    gl.uniform1f(this.uniforms.u_loop, time.loopPhase);
    gl.uniform1f(this.uniforms.u_frame, time.frame);

    const uniforms = shaderUniformsForLayer(layer);
    gl.uniform1f(this.uniforms.u_seed, uniforms.seed);
    gl.uniform1i(this.uniforms.u_kind, uniforms.kind);
    gl.uniform1f(this.uniforms.u_mode, uniforms.mode);
    gl.uniform1f(this.uniforms.u_a, uniforms.a);
    gl.uniform1f(this.uniforms.u_b, uniforms.b);
    gl.uniform1f(this.uniforms.u_c, uniforms.c);
    gl.uniform1f(this.uniforms.u_d, uniforms.d);
    gl.uniform1f(this.uniforms.u_e, uniforms.e);
    gl.uniform1f(this.uniforms.u_f, uniforms.f);
    gl.uniform1f(this.uniforms.u_g, uniforms.g);
    gl.uniform1f(this.uniforms.u_h, uniforms.h);
    gl.uniform1f(this.uniforms.u_i, uniforms.i);
    gl.uniform1f(this.uniforms.u_j, uniforms.j);
    this.uniformRgba("u_colorA", uniforms.colorA);
    this.uniformRgba("u_colorB", uniforms.colorB);
    this.uniformRgba("u_background", uniforms.background);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }

  dispose() {
    if (!this.gl) return;
    if (this.texture) this.gl.deleteTexture(this.texture);
    if (this.program) this.gl.deleteProgram(this.program);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private compile(type: number, source: string) {
    if (!this.gl) return null;
    const shader = this.gl.createShader(type);
    if (!shader) return null;
    this.gl.shaderSource(shader, source);
    this.gl.compileShader(shader);
    if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) return null;
    return shader;
  }

  private uniformRgba(name: string, value: readonly [number, number, number, number]) {
    if (!this.gl) return;
    this.gl.uniform4f(this.uniforms[name], value[0], value[1], value[2], value[3]);
  }
}

export interface MediaSourceState {
  kind: "none" | "image" | "video";
  element?: HTMLImageElement | HTMLVideoElement;
}

interface RenderStudioOptions {
  snapshots?: RenderSnapshots;
  width?: number;
  height?: number;
}

const blendModes: Partial<Record<LayerConfig["blendMode"], GlobalCompositeOperation>> = {
  normal: "source-over",
  screen: "screen",
  multiply: "multiply",
  overlay: "overlay",
  add: "lighter",
};

const driftTrailCanvases = new Map<string, HTMLCanvasElement>();

export function renderStudioFrame(
  project: StudioProject,
  canvas: HTMLCanvasElement,
  shaderPass: ShaderPass,
  media: MediaSourceState,
  time: RenderTime,
  options: RenderStudioOptions = {},
) {
  const width = Math.max(2, Math.round(options.width ?? project.canvas.width * project.canvas.previewScale));
  const height = Math.max(2, Math.round(options.height ?? project.canvas.height * project.canvas.previewScale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  pruneDriftTrailCanvases(new Set(project.layers.map((layer) => layer.id)));
  shaderPass.resize(width, height);

  const working = document.createElement("canvas");
  working.width = width;
  working.height = height;
  const ctx = required2d(working);
  drawBase(ctx, width, height, media, project.media, time);

  for (const layer of project.layers.filter((candidate) => candidate.enabled)) {
    const layerCanvas = document.createElement("canvas");
    layerCanvas.width = width;
    layerCanvas.height = height;
    const layerCtx = required2d(layerCanvas);

    if (layer.moduleId === "media-prep") {
      renderMediaPrep(layer, working, layerCtx, width, height, time);
    } else if (layer.moduleId === "lumen" || layer.moduleId === "liquid-shape") {
      const shaderCanvas = shaderPass.render(layer, working, time);
      layerCtx.drawImage(shaderCanvas, 0, 0, width, height);
    } else if (layer.moduleId === "ascii") {
      renderAscii(layer, working, layerCtx, width, height, time);
    } else if (layer.moduleId === "particular-drift") {
      const snapshot = options.snapshots?.[layer.id];
      const source = layer.params.snapshotMode === "captured" && snapshot ? snapshot : working;
      renderParticularDrift(layer, source, layerCtx, width, height, time);
    }

    ctx.save();
    ctx.globalAlpha = clamp(Number(layer.opacity), 0, 1);
    ctx.globalCompositeOperation = blendModes[layer.blendMode] ?? "source-over";
    ctx.drawImage(layerCanvas, 0, 0);
    ctx.restore();
  }

  const output = required2d(canvas);
  output.clearRect(0, 0, width, height);
  output.drawImage(working, 0, 0);
}

function renderMediaPrep(
  layer: LayerConfig,
  input: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: RenderTime,
) {
  const params = layer.params;
  const contrast = clamp(finiteNumber(params.contrast, 1.25), 0.2, 3);
  const brightness = clamp(finiteNumber(params.brightness, 1), 0.2, 2);
  const saturation = clamp(finiteNumber(params.saturation, 1.12), 0, 3);
  const hueShift = finiteNumber(params.hueShift, 0);
  const clarity = clamp(finiteNumber(params.clarity, 0.35), 0, 1);
  const grain = clamp(finiteNumber(params.grain, 0.08), 0, 0.5);
  const vignette = clamp(finiteNumber(params.vignette, 0.18), 0, 1);
  const warp = clamp(finiteNumber(params.warp, 0), 0, 1);
  const motionSpeed = clamp(finiteNumber(params.motionSpeed, 1), 0, 2);
  const prepared = document.createElement("canvas");
  prepared.width = width;
  prepared.height = height;
  const prepCtx = required2d(prepared);

  prepCtx.fillStyle = "#05070f";
  prepCtx.fillRect(0, 0, width, height);
  drawWarped(prepCtx, input, width, height, warp, time, motionSpeed);
  applyMediaPrepPixels(prepCtx, width, height, {
    brightness,
    clarity,
    contrast,
    hueShift,
    saturation,
  });

  if (grain > 0) {
    drawDeterministicGrain(prepCtx, width, height, grain, time, motionSpeed);
  }

  if (vignette > 0) {
    const radius = Math.hypot(width, height) * 0.54;
    const gradient = prepCtx.createRadialGradient(width / 2, height / 2, radius * 0.2, width / 2, height / 2, radius);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(0.62, `rgba(0,0,0,${vignette * 0.18})`);
    gradient.addColorStop(1, `rgba(0,0,0,${vignette * 0.78})`);
    prepCtx.fillStyle = gradient;
    prepCtx.fillRect(0, 0, width, height);
  }

  ctx.drawImage(prepared, 0, 0);
}

interface MediaPrepPixelParams {
  brightness: number;
  clarity: number;
  contrast: number;
  hueShift: number;
  saturation: number;
}

function applyMediaPrepPixels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: MediaPrepPixelParams,
) {
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const hueRadians = params.hueShift * (Math.PI / 180);
  const hueCos = Math.cos(hueRadians);
  const hueSin = Math.sin(hueRadians);
  const shouldRotateHue = Math.abs(params.hueShift) > 0.001;

  for (let index = 0; index < data.length; index += 4) {
    let red = data[index] / 255;
    let green = data[index + 1] / 255;
    let blue = data[index + 2] / 255;

    red = (red * params.brightness - 0.5) * params.contrast + 0.5;
    green = (green * params.brightness - 0.5) * params.contrast + 0.5;
    blue = (blue * params.brightness - 0.5) * params.contrast + 0.5;

    const luma = red * 0.299 + green * 0.587 + blue * 0.114;
    red = luma + (red - luma) * params.saturation;
    green = luma + (green - luma) * params.saturation;
    blue = luma + (blue - luma) * params.saturation;

    if (shouldRotateHue) {
      const rotated = hueRotate(red, green, blue, hueCos, hueSin);
      red = rotated[0];
      green = rotated[1];
      blue = rotated[2];
    }

    data[index] = byteFromUnit(red);
    data[index + 1] = byteFromUnit(green);
    data[index + 2] = byteFromUnit(blue);
  }

  if (params.clarity > 0) {
    applyClarity(data, width, height, params.clarity);
  }

  ctx.putImageData(image, 0, 0);
}

function hueRotate(red: number, green: number, blue: number, hueCos: number, hueSin: number) {
  return [
    red * (0.213 + hueCos * 0.787 - hueSin * 0.213)
      + green * (0.715 - hueCos * 0.715 - hueSin * 0.715)
      + blue * (0.072 - hueCos * 0.072 + hueSin * 0.928),
    red * (0.213 - hueCos * 0.213 + hueSin * 0.143)
      + green * (0.715 + hueCos * 0.285 + hueSin * 0.14)
      + blue * (0.072 - hueCos * 0.072 - hueSin * 0.283),
    red * (0.213 - hueCos * 0.213 - hueSin * 0.787)
      + green * (0.715 - hueCos * 0.715 + hueSin * 0.715)
      + blue * (0.072 + hueCos * 0.928 + hueSin * 0.072),
  ] as const;
}

function applyClarity(data: Uint8ClampedArray, width: number, height: number, clarity: number) {
  const original = new Uint8ClampedArray(data);
  const amount = clarity * 1.85;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const center = original[index + channel];
        const blur = (
          center * 4
          + colorAt(original, width, height, x - 1, y, channel)
          + colorAt(original, width, height, x + 1, y, channel)
          + colorAt(original, width, height, x, y - 1, channel)
          + colorAt(original, width, height, x, y + 1, channel)
        ) / 8;
        data[index + channel] = clampByte(center + (center - blur) * amount);
      }
    }
  }
}

function colorAt(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, channel: number) {
  const cx = clamp(Math.floor(x), 0, width - 1);
  const cy = clamp(Math.floor(y), 0, height - 1);
  return data[(cy * width + cx) * 4 + channel];
}

function drawWarped(
  ctx: CanvasRenderingContext2D,
  input: HTMLCanvasElement,
  width: number,
  height: number,
  warp: number,
  time: RenderTime,
  motionSpeed = 1,
) {
  if (warp <= 0.001) {
    ctx.drawImage(input, 0, 0, width, height);
    return;
  }

  const sliceHeight = Math.max(2, Math.round(height / 180));
  const amplitude = warp * Math.min(width, height) * 0.035;
  const phase = time.elapsedSec * 1.2 * motionSpeed;
  for (let y = 0; y < height; y += sliceHeight) {
    const wave = Math.sin(y * 0.018 + phase) + Math.sin(y * 0.041 - phase * 0.7) * 0.45;
    const shift = wave * amplitude;
    ctx.drawImage(input, 0, y, width, sliceHeight, shift, y, width, sliceHeight);
    if (shift > 0) ctx.drawImage(input, 0, y, width, sliceHeight, shift - width, y, width, sliceHeight);
    if (shift < 0) ctx.drawImage(input, 0, y, width, sliceHeight, shift + width, y, width, sliceHeight);
  }
}

function drawDeterministicGrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  grain: number,
  time: RenderTime,
  motionSpeed = 1,
) {
  const count = Math.floor(width * height * grain * 0.012);
  const frame = time.isExport ? Math.floor(time.frame * motionSpeed) : Math.floor(time.elapsedSec * 24 * motionSpeed);
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  for (let i = 0; i < count; i += 1) {
    const x = Math.floor(hash2(i + frame * 17, 5, 0) * width);
    const y = Math.floor(hash2(i + frame * 29, 9, 0) * height);
    const value = hash2(i + frame, 13, 0) > 0.5 ? 255 : 0;
    ctx.globalAlpha = grain * 0.18;
    ctx.fillStyle = `rgb(${value},${value},${value})`;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.restore();
}

function drawBase(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  media: MediaSourceState,
  mediaSettings: StudioProject["media"],
  time: RenderTime,
) {
  if (media.element) {
    ctx.fillStyle = String(mediaSettings.background ?? "#05070f");
    ctx.fillRect(0, 0, width, height);
    const sourceWidth = "videoWidth" in media.element ? media.element.videoWidth : media.element.naturalWidth;
    const sourceHeight = "videoHeight" in media.element ? media.element.videoHeight : media.element.naturalHeight;
    const rect = mediaDrawRect({
      fit: mediaSettings.fit,
      focusX: mediaSettings.focusX,
      focusY: mediaSettings.focusY,
      zoom: mediaSettings.zoom,
      sourceWidth: sourceWidth || width,
      sourceHeight: sourceHeight || height,
      targetWidth: width,
      targetHeight: height,
    });
    ctx.drawImage(media.element, rect.x, rect.y, rect.width, rect.height);
    return;
  }

  const gradient = ctx.createLinearGradient(0, 0, width, height);
  const hue = (time.previewTimeMs * 0.012) % 360;
  gradient.addColorStop(0, `hsl(${hue}, 72%, 9%)`);
  gradient.addColorStop(0.45, `hsl(${(hue + 120) % 360}, 55%, 14%)`);
  gradient.addColorStop(1, `hsl(${(hue + 260) % 360}, 70%, 10%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.globalAlpha = 0.45;
  for (let y = 0; y < height; y += 18) {
    ctx.fillStyle = `rgba(255,255,255,${0.015 + ((y / 18) % 3) * 0.01})`;
    ctx.fillRect(0, y, width, 1);
  }
  ctx.globalAlpha = 1;
}

function renderAscii(
  layer: LayerConfig,
  input: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: RenderTime,
) {
  const params = layer.params;
  const resolution = Math.max(16, Number(params.resolution ?? 64));
  const cell = Math.max(5, Math.floor(width / resolution));
  const rows = Math.ceil(height / cell);
  const cols = Math.ceil(width / cell);
  const sourceCtx = required2d(input);
  const data = sourceCtx.getImageData(0, 0, width, height).data;
  const gradient = " .-^~<>?123456789%&@";
  const text = String(params.text ?? "wavesand") || "wavesand";
  const useText = params.textMode === "text";
  const threshold = Number(params.threshold ?? 0.28);
  const randomness = Number(params.randomness ?? 0.18);
  const sampleMode = String(params.sampleMode ?? "brightness");
  const transparentBackground = params.transparentBackground !== false;
  const invert = params.invert === true;
  const contrast = Math.max(0.2, Number(params.contrast ?? 1));
  const charRate = clamp(finiteNumber(params.charRate, 1), 0, 2);
  const charClock = Math.floor(time.elapsedSec * charRate * 8);

  if (!transparentBackground) {
    ctx.fillStyle = String(params.paper ?? "#080c37");
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }
  ctx.fillStyle = String(params.ink ?? "#f95ea8");
  ctx.textBaseline = "top";
  ctx.font = `${Math.max(8, Math.round(cell * 1.25))}px "Geist Mono", "SFMono-Regular", monospace`;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = Math.min(width - 1, col * cell + Math.floor(cell / 2));
      const y = Math.min(height - 1, row * cell + Math.floor(cell / 2));
      const index = (y * width + x) * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      let luminance = (red * 0.299 + green * 0.587 + blue * 0.114) / 255;
      if (sampleMode === "hue") luminance = Math.max(red, green, blue) / 255;
      if (sampleMode === "edge") {
        luminance = edgeMagnitude(data, width, height, x, y) / 255;
      }
      luminance = (luminance - 0.5) * contrast + 0.5;
      if (invert) luminance = 1 - luminance;
      const jitter = (hash2(col, row, charClock) - 0.5) * randomness;
      const level = clamp(luminance + jitter, 0, 1);
      if (level < threshold) continue;
      const glyph = useText
        ? text[(row * cols + col) % text.length]
        : gradient[Math.min(gradient.length - 1, Math.floor(level * gradient.length))];
      ctx.fillText(glyph, col * cell, row * cell);
    }
  }
}

function renderParticularDrift(
  layer: LayerConfig,
  input: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: RenderTime,
) {
  const params = layer.params;
  const seed = finiteNumber(params.seed, 2112);
  const trail = clamp(finiteNumber(params.trail, 0.24), 0, 0.92);
  const trailCanvas = driftTrailCanvas(layer.id, width, height, time);

  if (trail > 0) {
    ctx.drawImage(trailCanvas, 0, 0, width, height);
  }

  ctx.fillStyle = String(params.background ?? "#0f0d2e");
  ctx.globalAlpha = 1 - trail;
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 0.72;

  const source = normalizedCanvas(input, width, height);
  const sourceCtx = required2d(source);
  const data = sourceCtx.getImageData(0, 0, width, height).data;
  const particleCount = Math.max(0, Math.floor(finiteNumber(params.particleCount, 12000)));
  const particleSize = finiteNumber(params.particleSize, 1);
  const threshold = clamp(finiteNumber(params.edgeThreshold, 0.18), 0, 1);
  const attraction = finiteNumber(params.attraction, 1.1);
  const flow = finiteNumber(params.flow, 0.42);
  const formStrength = finiteNumber(params.formStrength, 1.35);
  const fieldResolution = finiteNumber(params.fieldResolution, 192);
  const flowMode = driftFlowMode(String(params.flowMode ?? "hybrid"));
  const motionSpeed = clamp(finiteNumber(params.motionSpeed, 1), 0, 2);
  const motionTime = scaledRenderTime(time, motionSpeed);
  const featureMap = createDriftFeatureMap(data, width, height, {
    fieldResolution,
    mapMode: String(params.mapMode ?? "hybrid"),
    toneBands: finiteNumber(params.toneBands, 6),
    hueFocus: finiteNumber(params.hueFocus, 0.58),
  });

  ctx.fillStyle = String(params.particleColor ?? "#dda290");

  for (let i = 0; i < particleCount; i += 1) {
    const point = pickDriftPoint(featureMap, {
      index: i,
      seed,
      formStrength,
      canvasWidth: width,
      canvasHeight: height,
    });
    if (point.score < threshold && hash2(i + seed, 11, 0) > point.score) continue;

    const angle = driftFlowAngle(point.dx, point.dy, flowMode, point.x, point.y, width, height, motionTime, i);
    const score = clamp(point.score * formStrength, 0, 1);
    const drift = attraction * (4 + score * 24);
    const noiseAngle = hash2(i + seed, 17, motionTime.frame) * Math.PI * 2 + motionTime.elapsedSec * 0.35;
    const flowDistance = flow * (5 + score * 22);
    const px = point.x + Math.cos(angle) * drift + Math.cos(noiseAngle) * flowDistance * 0.35;
    const py = point.y + Math.sin(angle) * drift + Math.sin(noiseAngle) * flowDistance * 0.35;
    ctx.globalAlpha = 0.22 + score * 0.7;
    ctx.beginPath();
    ctx.arc(px, py, particleSize, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;

  const trailCtx = required2d(trailCanvas);
  trailCtx.clearRect(0, 0, width, height);
  trailCtx.drawImage(ctx.canvas, 0, 0, width, height);
}

function driftFlowMode(value: string): DriftFlowMode {
  if (value === "tangent" || value === "normal" || value === "swirl") return value;
  return "hybrid";
}

function driftFlowAngle(
  dx: number,
  dy: number,
  mode: DriftFlowMode,
  x: number,
  y: number,
  width: number,
  height: number,
  time: RenderTime,
  index: number,
) {
  const hasGradient = Math.abs(dx) + Math.abs(dy) > 0.0001;
  const normal = hasGradient ? Math.atan2(dy, dx) : hash2(index, 23, 0) * Math.PI * 2;
  const tangent = normal + Math.PI / 2;
  const centerAngle = Math.atan2(y - height / 2, x - width / 2);
  const noise = (hash2(index, 29, time.frame) - 0.5) * 0.9 + Math.sin(time.elapsedSec * 0.9 + index) * 0.25;

  if (mode === "normal") return normal + noise * 0.4;
  if (mode === "tangent") return tangent + noise * 0.35;
  if (mode === "swirl") return centerAngle + Math.PI / 2 + normal * 0.2 + noise;
  return tangent * 0.72 + normal * 0.28 + noise;
}

function driftTrailCanvas(layerId: string, width: number, height: number, time: RenderTime) {
  let canvas = driftTrailCanvases.get(layerId);
  if (!canvas) {
    canvas = document.createElement("canvas");
    driftTrailCanvases.set(layerId, canvas);
  }

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  if (time.isExport && time.frame === 0) {
    required2d(canvas).clearRect(0, 0, width, height);
  }

  return canvas;
}

function pruneDriftTrailCanvases(layerIds: Set<string>) {
  for (const layerId of driftTrailCanvases.keys()) {
    if (!layerIds.has(layerId)) {
      driftTrailCanvases.delete(layerId);
    }
  }
}

function normalizedCanvas(input: HTMLCanvasElement, width: number, height: number) {
  if (input.width === width && input.height === height) return input;

  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const scratchCtx = required2d(scratch);
  if (input.width > 0 && input.height > 0) {
    scratchCtx.drawImage(input, 0, 0, width, height);
  }
  return scratch;
}

function edgeMagnitude(data: Uint8ClampedArray, width: number, height: number, x: number, y: number) {
  const left = luminanceAt(data, width, height, x - 1, y);
  const right = luminanceAt(data, width, height, x + 1, y);
  const top = luminanceAt(data, width, height, x, y - 1);
  const bottom = luminanceAt(data, width, height, x, y + 1);
  return Math.abs(right - left) + Math.abs(bottom - top);
}

function luminanceAt(data: Uint8ClampedArray, width: number, height: number, x: number, y: number) {
  const cx = clamp(Math.floor(x), 0, width - 1);
  const cy = clamp(Math.floor(y), 0, height - 1);
  const index = (cy * width + cx) * 4;
  return data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
}

function required2d(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("2D canvas context is unavailable.");
  }
  return ctx;
}

function clamp(value: number, min: number, max: number) {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value: unknown, fallback: number) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function byteFromUnit(value: number) {
  return clampByte(clamp(value, 0, 1) * 255);
}

function clampByte(value: number) {
  return Math.round(clamp(value, 0, 255));
}

function scaledRenderTime(time: RenderTime, speed: number): RenderTime {
  return {
    ...time,
    elapsedSec: time.elapsedSec * speed,
    exportTimeMs: time.exportTimeMs * speed,
    frame: Math.floor(time.frame * speed),
    loopPhase: (time.loopPhase * speed) % 1,
    mediaTimeSec: time.mediaTimeSec * speed,
    previewTimeMs: time.previewTimeMs * speed,
  };
}

function hash2(x: number, y: number, t: number) {
  const value = Math.sin(x * 127.1 + y * 311.7 + t * 74.7) * 43758.5453;
  return value - Math.floor(value);
}
