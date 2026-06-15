import { describe, expect, it } from "vitest";
import type { LayerConfig } from "./types";
import { shaderUniformsForLayer } from "./shader-params";

function layer(moduleId: string, params: Record<string, unknown>): LayerConfig {
  return {
    id: `${moduleId}-test`,
    moduleId,
    enabled: true,
    opacity: 1,
    blendMode: "normal",
    params,
  };
}

describe("shader uniform mapping", () => {
  it("maps Liquid Shape v1.1 params into uniform slots", () => {
    const uniforms = shaderUniformsForLayer(layer("liquid-shape", {
      mode: "glass",
      seed: 9,
      speed: 1.2,
      patternFreq: 1.7,
      patternAmp: 24,
      distortion: 0.8,
      motion: 1.4,
      mix: 0.33,
      edgePull: 0.44,
      bloom: 2.2,
      grain: 0.12,
      chromaticAberration: 0.02,
      tint: "#abcdef",
    }));

    expect(uniforms.kind).toBe(1);
    expect(uniforms.mode).toBe(2);
    expect(uniforms.a).toBeCloseTo(1.2);
    expect(uniforms.b).toBeCloseTo(3.4);
    expect(uniforms.c).toBeCloseTo(2);
    expect(uniforms.d).toBeCloseTo(0.8);
    expect(uniforms.e).toBeCloseTo(1.4);
    expect(uniforms.f).toBeCloseTo(0.33);
    expect(uniforms.g).toBeCloseTo(0.44);
    expect(uniforms.h).toBeCloseTo(2.2);
    expect(uniforms.i).toBeCloseTo(0.12);
    expect(uniforms.j).toBeCloseTo(0.02);
    expect(uniforms.colorA).toEqual([0.6705882352941176, 0.803921568627451, 0.9372549019607843]);
  });

  it("maps Lumen input mix without breaking existing modes", () => {
    const uniforms = shaderUniformsForLayer(layer("lumen", {
      mode: "glyphs",
      seed: 42,
      scale: 1.5,
      warp: 0.9,
      glow: 0.4,
      inputMix: 0.7,
      colorA: "#112233",
      colorB: "#445566",
      background: "#010203",
    }));

    expect(uniforms.kind).toBe(0);
    expect(uniforms.mode).toBe(3);
    expect(uniforms.a).toBeCloseTo(1.5);
    expect(uniforms.b).toBeCloseTo(0.9);
    expect(uniforms.c).toBeCloseTo(0.4);
    expect(uniforms.d).toBeCloseTo(0.7);
  });
});
