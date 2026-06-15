import type { LayerConfig, StudioProject } from "./types";

const vertexSource = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const fragmentSource = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_input;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_seed;
uniform float u_mode;
uniform float u_a;
uniform float u_b;
uniform float u_c;
uniform int u_kind;
uniform vec3 u_colorA;
uniform vec3 u_colorB;
uniform vec3 u_background;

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

vec3 lumen(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
  float mode = floor(u_mode + 0.5);
  float t = u_time * 0.08;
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
  vec3 col = mix(u_background, u_colorA, smoothstep(0.18, 0.86, mask));
  col = mix(col, u_colorB, smoothstep(0.55, 1.0, rings + field * 0.3));
  return grade(col, u_c);
}

vec3 liquid(vec2 uv) {
  vec2 p = uv;
  float t = u_time * max(u_a, 0.01);
  float n = fbm(p * max(u_b, 0.2) + vec2(t, -t));
  vec2 warp = vec2(
    sin((p.y + n) * 16.0 + t * 2.0),
    cos((p.x - n) * 14.0 - t * 2.3)
  ) * 0.025 * max(u_c, 0.1);
  vec3 inputColor = texture(u_input, clamp(p + warp, 0.0, 1.0)).rgb;
  vec3 generated = mix(u_colorA, u_colorB, smoothstep(0.2, 0.9, n));
  float shape = smoothstep(0.35, 0.7, abs(sin((p.x + p.y + n) * 12.0)));
  vec3 col = mix(inputColor, generated, 0.5 + shape * 0.35);
  col += generated * shape * 0.35;
  return grade(col, 0.18);
}

void main() {
  vec2 uv = v_uv;
  vec3 col = u_kind == 0 ? lumen(uv) : liquid(uv);
  outColor = vec4(col, 1.0);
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
    const fragment = this.compile(gl.FRAGMENT_SHADER, fragmentSource);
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
      "u_seed",
      "u_mode",
      "u_a",
      "u_b",
      "u_c",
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

  render(layer: LayerConfig, input: HTMLCanvasElement, time: number) {
    if (!this.gl || !this.program || !this.texture) return input;

    const gl = this.gl;
    const params = layer.params;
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
    gl.uniform1f(this.uniforms.u_time, time);
    gl.uniform1f(this.uniforms.u_seed, Number(params.seed ?? 1));
    gl.uniform1f(this.uniforms.u_kind, layer.moduleId === "lumen" ? 0 : 1);

    if (layer.moduleId === "lumen") {
      const modeMap: Record<string, number> = { chrome: 0, silk: 1, bloom: 2, glyphs: 3 };
      gl.uniform1f(this.uniforms.u_mode, modeMap[String(params.mode)] ?? 0);
      gl.uniform1f(this.uniforms.u_a, Number(params.scale ?? 1));
      gl.uniform1f(this.uniforms.u_b, Number(params.warp ?? 0.6));
      gl.uniform1f(this.uniforms.u_c, Number(params.glow ?? 0.2));
      this.uniformColor("u_colorA", String(params.colorA ?? "#74f7ff"));
      this.uniformColor("u_colorB", String(params.colorB ?? "#ff4fd8"));
      this.uniformColor("u_background", String(params.background ?? "#070816"));
    } else {
      gl.uniform1f(this.uniforms.u_mode, 0);
      gl.uniform1f(this.uniforms.u_a, Number(params.speed ?? 0.4));
      gl.uniform1f(this.uniforms.u_b, Number(params.patternFreq ?? 0.5) * 2);
      gl.uniform1f(this.uniforms.u_c, Number(params.patternAmp ?? 12) / 12);
      this.uniformColor("u_colorA", String(params.tint ?? "#f7fbff"));
      this.uniformColor("u_colorB", "#7afcff");
      this.uniformColor("u_background", "#05060f");
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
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

  private uniformColor(name: string, value: string) {
    if (!this.gl) return;
    const [r, g, b] = hexToRgb(value);
    this.gl.uniform3f(this.uniforms[name], r, g, b);
  }
}

export interface MediaSourceState {
  kind: "none" | "image" | "video";
  element?: HTMLImageElement | HTMLVideoElement;
}

const blendModes: Partial<Record<LayerConfig["blendMode"], GlobalCompositeOperation>> = {
  normal: "source-over",
  screen: "screen",
  multiply: "multiply",
  overlay: "overlay",
  add: "lighter",
};

export function renderStudioFrame(
  project: StudioProject,
  canvas: HTMLCanvasElement,
  shaderPass: ShaderPass,
  media: MediaSourceState,
  time: number,
) {
  const width = Math.max(2, Math.round(project.canvas.width * project.canvas.previewScale));
  const height = Math.max(2, Math.round(project.canvas.height * project.canvas.previewScale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  shaderPass.resize(width, height);

  const working = document.createElement("canvas");
  working.width = width;
  working.height = height;
  const ctx = required2d(working);
  drawBase(ctx, width, height, media, time);

  for (const layer of project.layers.filter((candidate) => candidate.enabled)) {
    const layerCanvas = document.createElement("canvas");
    layerCanvas.width = width;
    layerCanvas.height = height;
    const layerCtx = required2d(layerCanvas);

    if (layer.moduleId === "lumen" || layer.moduleId === "liquid-shape") {
      const shaderCanvas = shaderPass.render(layer, working, time * 0.001);
      layerCtx.drawImage(shaderCanvas, 0, 0, width, height);
    } else if (layer.moduleId === "ascii") {
      renderAscii(layer, working, layerCtx, width, height, time);
    } else if (layer.moduleId === "particular-drift") {
      renderParticularDrift(layer, working, layerCtx, width, height, time);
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

function drawBase(ctx: CanvasRenderingContext2D, width: number, height: number, media: MediaSourceState, time: number) {
  if (media.element) {
    ctx.fillStyle = "#05070f";
    ctx.fillRect(0, 0, width, height);
    const sourceWidth = "videoWidth" in media.element ? media.element.videoWidth : media.element.naturalWidth;
    const sourceHeight = "videoHeight" in media.element ? media.element.videoHeight : media.element.naturalHeight;
    coverDraw(ctx, media.element, sourceWidth || width, sourceHeight || height, width, height);
    return;
  }

  const gradient = ctx.createLinearGradient(0, 0, width, height);
  const hue = (time * 0.012) % 360;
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
  time: number,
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

  ctx.fillStyle = String(params.paper ?? "#080c37");
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = String(params.ink ?? "#f95ea8");
  ctx.textBaseline = "top";
  ctx.font = `${Math.max(8, Math.round(cell * 1.25))}px "Geist Mono", "SFMono-Regular", monospace`;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = Math.min(width - 1, col * cell + Math.floor(cell / 2));
      const y = Math.min(height - 1, row * cell + Math.floor(cell / 2));
      const index = (y * width + x) * 4;
      const luminance = (data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114) / 255;
      const jitter = (hash2(col, row, time * 0.001) - 0.5) * randomness;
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
  time: number,
) {
  const params = layer.params;
  ctx.fillStyle = String(params.background ?? "#0f0d2e");
  ctx.fillRect(0, 0, width, height);

  const sourceCtx = required2d(input);
  const data = sourceCtx.getImageData(0, 0, width, height).data;
  const particleCount = Math.floor(Number(params.particleCount ?? 4800));
  const particleSize = Number(params.particleSize ?? 1.2);
  const threshold = Number(params.edgeThreshold ?? 0.32) * 255;
  const attraction = Number(params.attraction ?? 0.74);
  const flow = Number(params.flow ?? 0.48);

  ctx.fillStyle = String(params.particleColor ?? "#dda290");
  ctx.globalAlpha = 0.72;

  for (let i = 0; i < particleCount; i += 1) {
    const x = Math.floor(hash2(i, 3, 0) * width);
    const y = Math.floor(hash2(i, 7, 0) * height);
    const edge = edgeMagnitude(data, width, height, x, y);
    if (edge < threshold && hash2(i, 11, 0) > 0.18) continue;

    const angle = hash2(i, 17, 0) * Math.PI * 2 + time * 0.00035;
    const drift = (edge / 255) * attraction * 22;
    const px = x + Math.cos(angle) * (drift + flow * 18 * Math.sin(time * 0.001 + i));
    const py = y + Math.sin(angle) * (drift + flow * 18 * Math.cos(time * 0.0013 + i));
    ctx.beginPath();
    ctx.arc(px, py, particleSize, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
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

function coverDraw(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

function required2d(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("2D canvas context is unavailable.");
  }
  return ctx;
}

function hexToRgb(hex: string) {
  const normalized = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#ffffff";
  return [
    Number.parseInt(normalized.slice(1, 3), 16) / 255,
    Number.parseInt(normalized.slice(3, 5), 16) / 255,
    Number.parseInt(normalized.slice(5, 7), 16) / 255,
  ] as const;
}

function clamp(value: number, min: number, max: number) {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function hash2(x: number, y: number, t: number) {
  const value = Math.sin(x * 127.1 + y * 311.7 + t * 74.7) * 43758.5453;
  return value - Math.floor(value);
}
