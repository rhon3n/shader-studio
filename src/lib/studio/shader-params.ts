import type { LayerConfig } from "./types";

export interface ShaderUniformValues {
  kind: 0 | 1;
  mode: number;
  seed: number;
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  g: number;
  h: number;
  i: number;
  j: number;
  colorA: readonly [number, number, number, number];
  colorB: readonly [number, number, number, number];
  background: readonly [number, number, number, number];
}

export function shaderUniformsForLayer(layer: LayerConfig): ShaderUniformValues {
  const params = layer.params;
  if (layer.moduleId === "lumen") {
    const modeMap: Record<string, number> = { chrome: 0, silk: 1, bloom: 2, glyphs: 3 };
    return {
      kind: 0,
      mode: modeMap[String(params.mode)] ?? 0,
      seed: numberParam(params.seed, 9015),
      a: numberParam(params.scale, 1.12),
      b: numberParam(params.warp, 0.86),
      c: numberParam(params.glow, 0.36),
      d: numberParam(params.inputMix, 0.25),
      e: numberParam(params.speed, 1),
      f: 0,
      g: 0,
      h: 0,
      i: 0,
      j: 0,
      colorA: colorToRgba(String(params.colorA ?? "#74f7ff")),
      colorB: colorToRgba(String(params.colorB ?? "#ff4fd8")),
      background: colorToRgba(String(params.background ?? "#070816")),
    };
  }

  const liquidModeMap: Record<string, number> = { viscous: 0, ripple: 1, glass: 2, cellular: 3 };
  return {
    kind: 1,
    mode: liquidModeMap[String(params.mode)] ?? 0,
    seed: numberParam(params.seed, 1),
    a: numberParam(params.speed, 0.42),
    b: numberParam(params.patternFreq, 0.5) * 2,
    c: numberParam(params.patternAmp, 12) / 12,
    d: numberParam(params.distortion, 0.38),
    e: numberParam(params.motion, 0.82),
    f: numberParam(params.mix, 0.62),
    g: numberParam(params.edgePull, 0.22),
    h: numberParam(params.bloom, 1.1),
    i: numberParam(params.grain, 0.18),
    j: numberParam(params.chromaticAberration, 0.012),
    colorA: colorToRgba(String(params.tint ?? "#f7fbff")),
    colorB: colorToRgba(String(params.accent ?? "#7afcff")),
    background: colorToRgba("#05060f"),
  };
}

function numberParam(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function colorToRgba(color: string) {
  if (color.trim().toLowerCase() === "transparent") return [0, 0, 0, 0] as const;
  const normalized = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color) ? color : "#ffffff";
  const alpha = normalized.length === 9 ? Number.parseInt(normalized.slice(7, 9), 16) / 255 : 1;
  return [
    Number.parseInt(normalized.slice(1, 3), 16) / 255,
    Number.parseInt(normalized.slice(3, 5), 16) / 255,
    Number.parseInt(normalized.slice(5, 7), 16) / 255,
    alpha,
  ] as const;
}
