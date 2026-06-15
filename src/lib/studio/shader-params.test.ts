import { describe, expect, it } from "vitest";
import type { LayerConfig } from "./types";
import { fragmentSourceForTests } from "./renderer";
import { colorToRgba, shaderUniformsForLayer } from "./shader-params";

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
      accent: "#123456",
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
    expect(uniforms.colorA).toEqual([0.6705882352941176, 0.803921568627451, 0.9372549019607843, 1]);
    expect(uniforms.colorB).toEqual([0.07058823529411765, 0.20392156862745098, 0.33725490196078434, 1]);
  });

  it("maps transparent shader colors with zero alpha", () => {
    const uniforms = shaderUniformsForLayer(layer("liquid-shape", {
      tint: "#abcdef",
      accent: "transparent",
    }));

    expect(uniforms.colorA).toEqual([0.6705882352941176, 0.803921568627451, 0.9372549019607843, 1]);
    expect(uniforms.colorB).toEqual([0, 0, 0, 0]);
    expect(colorToRgba("transparent")).toEqual([0, 0, 0, 0]);
  });

  it("maps Lumen speed and input mix without breaking existing modes", () => {
    const uniforms = shaderUniformsForLayer(layer("lumen", {
      mode: "glyphs",
      seed: 42,
      speed: 0.25,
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
    expect(uniforms.e).toBeCloseTo(0.25);
  });

  it("uses current Lumen module defaults for sparse layers", () => {
    const uniforms = shaderUniformsForLayer(layer("lumen", {
      colorA: "not-a-color",
    }));

    expect(uniforms.kind).toBe(0);
    expect(uniforms.mode).toBe(0);
    expect(uniforms.seed).toBe(9015);
    expect(uniforms.a).toBeCloseTo(1.12);
    expect(uniforms.b).toBeCloseTo(0.86);
    expect(uniforms.c).toBeCloseTo(0.36);
    expect(uniforms.d).toBeCloseTo(0.25);
    expect(uniforms.e).toBeCloseTo(1);
    expect(uniforms.colorA).toEqual([1, 1, 1, 1]);
    expect(uniforms.colorB).toEqual([1, 0.30980392156862746, 0.8470588235294118, 1]);
    expect(uniforms.background).toEqual([0.027450980392156862, 0.03137254901960784, 0.08627450980392157, 1]);
  });

  it("uses current Liquid Shape v1.1 defaults for sparse layers", () => {
    const uniforms = shaderUniformsForLayer(layer("liquid-shape", {
      tint: "also-not-a-color",
    }));

    expect(uniforms.kind).toBe(1);
    expect(uniforms.mode).toBe(0);
    expect(uniforms.seed).toBe(1);
    expect(uniforms.a).toBeCloseTo(0.42);
    expect(uniforms.b).toBeCloseTo(1);
    expect(uniforms.c).toBeCloseTo(1);
    expect(uniforms.d).toBeCloseTo(0.38);
    expect(uniforms.e).toBeCloseTo(0.82);
    expect(uniforms.f).toBeCloseTo(0.62);
    expect(uniforms.g).toBeCloseTo(0.22);
    expect(uniforms.h).toBeCloseTo(1.1);
    expect(uniforms.i).toBeCloseTo(0.18);
    expect(uniforms.j).toBeCloseTo(0.012);
    expect(uniforms.colorA).toEqual([1, 1, 1, 1]);
    expect(uniforms.colorB).toEqual([0.47843137254901963, 0.9882352941176471, 1, 1]);
    expect(uniforms.background).toEqual([0.0196078431372549, 0.023529411764705882, 0.058823529411764705, 1]);
  });
});

describe("renderer shader source", () => {
  it("contains v1.1 Liquid media-reactive controls", () => {
    expect(fragmentSourceForTests).toContain("liquidEdge");
    expect(fragmentSourceForTests).toContain("chromatic");
    expect(fragmentSourceForTests).toContain("grainAmount");
    expect(fragmentSourceForTests).toContain("u_loop");
    expect(fragmentSourceForTests).toContain("u_mediaTime");
    expect(fragmentSourceForTests).toContain("u_frame");
    expect(fragmentSourceForTests).toContain("vec4 u_colorB");
  });
});
