# Shader Studio V1.1 Module Depth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the existing Shader Studio modules feel animated, media-reactive, deterministic, and honestly parameterized, with Liquid Shape fixed first.

**Architecture:** Add an explicit render-time object, move shader uniform mapping into a testable pure helper, then deepen each module through the existing ordered layer compositor. Keep the current compact renderer and StudioShell structure, but split small pure utilities where tests need stable seams.

**Tech Stack:** Next.js App Router, React, TypeScript, WebGL2, Canvas 2D, Vitest with jsdom, Playwright Chromium.

---

## Scope Check

This plan implements one cohesive V1.1 subsystem: existing module depth and animation reliability. It does not add Scanlines, MP4 export, keyframes, cloud processing, or a new compositor graph.

## File Structure

- Create `src/lib/studio/render-time.ts`: pure helpers for preview/export timing.
- Create `src/lib/studio/render-time.test.ts`: unit tests for timing determinism.
- Create `src/lib/studio/shader-params.ts`: pure mapping from layer params to shader uniform values.
- Create `src/lib/studio/shader-params.test.ts`: tests that Liquid/Lumen params are wired.
- Modify `src/lib/studio/types.ts`: add param groups and richer render-time/media types.
- Modify `src/lib/studio/modules.ts`: add V1.1 params, groups, and tooltips.
- Modify `src/lib/studio/renderer.ts`: use render-time values, apply deeper Liquid/Lumen/ASCII/Drift rendering.
- Modify `src/lib/studio/validation.ts`: add high-cost V1.1 warnings.
- Modify `src/lib/studio/core.test.ts`: extend module metadata and budget tests.
- Modify `src/components/studio/StudioShell.tsx`: pass render-time objects, seek video for deterministic export, add snapshot capture, group params.
- Modify `src/app/globals.css`: style grouped controls and snapshot controls.
- Modify `tests/e2e/studio.spec.ts`: add canvas-pixel checks for Liquid animation, ASCII overlay, and Drift snapshot behavior.

---

### Task 1: Add Render-Time Model

**Files:**
- Create: `src/lib/studio/render-time.ts`
- Create: `src/lib/studio/render-time.test.ts`
- Modify: `src/lib/studio/types.ts`

- [ ] **Step 1: Write the failing render-time tests**

Create `src/lib/studio/render-time.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createExportRenderTime, createPreviewRenderTime, loopPhaseFor } from "./render-time";

describe("render-time helpers", () => {
  it("creates preview render time from animation and media clocks", () => {
    const time = createPreviewRenderTime({
      nowMs: 2500,
      mediaTimeSec: 1.25,
      durationSec: 5,
    });

    expect(time.previewTimeMs).toBe(2500);
    expect(time.exportTimeMs).toBe(2500);
    expect(time.elapsedSec).toBeCloseTo(2.5);
    expect(time.mediaTimeSec).toBeCloseTo(1.25);
    expect(time.loopPhase).toBeCloseTo(0.5);
    expect(time.frame).toBe(0);
    expect(time.isExport).toBe(false);
  });

  it("creates deterministic export render time from frame, fps, and duration", () => {
    const time = createExportRenderTime({
      frame: 15,
      fps: 30,
      durationSec: 4,
      mediaDurationSec: 2,
    });

    expect(time.previewTimeMs).toBe(500);
    expect(time.exportTimeMs).toBe(500);
    expect(time.elapsedSec).toBeCloseTo(0.5);
    expect(time.mediaTimeSec).toBeCloseTo(0.5);
    expect(time.loopPhase).toBeCloseTo(0.125);
    expect(time.frame).toBe(15);
    expect(time.isExport).toBe(true);
  });

  it("wraps loop phase and media time deterministically", () => {
    expect(loopPhaseFor(6500, 3)).toBeCloseTo(0.166666, 5);

    const time = createExportRenderTime({
      frame: 75,
      fps: 30,
      durationSec: 3,
      mediaDurationSec: 2,
    });

    expect(time.elapsedSec).toBeCloseTo(2.5);
    expect(time.mediaTimeSec).toBeCloseTo(0.5);
    expect(time.loopPhase).toBeCloseTo(0.833333, 5);
  });
});
```

- [ ] **Step 2: Run the new test and verify it fails**

Run:

```bash
npm test -- src/lib/studio/render-time.test.ts
```

Expected: FAIL because `src/lib/studio/render-time.ts` does not exist.

- [ ] **Step 3: Add render-time types**

In `src/lib/studio/types.ts`, add this interface after `RenderContext`:

```ts
export interface RenderTime {
  previewTimeMs: number;
  exportTimeMs: number;
  elapsedSec: number;
  mediaTimeSec: number;
  loopPhase: number;
  frame: number;
  isExport: boolean;
}
```

- [ ] **Step 4: Implement render-time helpers**

Create `src/lib/studio/render-time.ts`:

```ts
import type { RenderTime } from "./types";

interface PreviewRenderTimeInput {
  nowMs: number;
  mediaTimeSec?: number;
  durationSec?: number;
}

interface ExportRenderTimeInput {
  frame: number;
  fps: number;
  durationSec: number;
  mediaDurationSec?: number;
}

export function loopPhaseFor(timeMs: number, durationSec: number) {
  const durationMs = Math.max(1, durationSec) * 1000;
  return ((timeMs % durationMs) + durationMs) % durationMs / durationMs;
}

export function createPreviewRenderTime({
  nowMs,
  mediaTimeSec = 0,
  durationSec = 6,
}: PreviewRenderTimeInput): RenderTime {
  const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
  return {
    previewTimeMs: safeNow,
    exportTimeMs: safeNow,
    elapsedSec: safeNow / 1000,
    mediaTimeSec: Math.max(0, mediaTimeSec),
    loopPhase: loopPhaseFor(safeNow, durationSec),
    frame: 0,
    isExport: false,
  };
}

export function createExportRenderTime({
  frame,
  fps,
  durationSec,
  mediaDurationSec,
}: ExportRenderTimeInput): RenderTime {
  const safeFps = Math.max(1, fps);
  const safeFrame = Math.max(0, Math.floor(frame));
  const elapsedSec = safeFrame / safeFps;
  const exportTimeMs = elapsedSec * 1000;
  const safeMediaDuration = mediaDurationSec && Number.isFinite(mediaDurationSec) ? mediaDurationSec : durationSec;
  const mediaTimeSec = safeMediaDuration > 0 ? elapsedSec % safeMediaDuration : elapsedSec;

  return {
    previewTimeMs: exportTimeMs,
    exportTimeMs,
    elapsedSec,
    mediaTimeSec,
    loopPhase: loopPhaseFor(exportTimeMs, durationSec),
    frame: safeFrame,
    isExport: true,
  };
}
```

- [ ] **Step 5: Run the render-time test and full unit suite**

Run:

```bash
npm test -- src/lib/studio/render-time.test.ts
npm test
```

Expected: both commands PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/studio/types.ts src/lib/studio/render-time.ts src/lib/studio/render-time.test.ts
git commit -m "feat: add deterministic render time model"
```

---

### Task 2: Add Parameter Groups and V1.1 Module Params

**Files:**
- Modify: `src/lib/studio/types.ts`
- Modify: `src/lib/studio/modules.ts`
- Modify: `src/lib/studio/core.test.ts`

- [ ] **Step 1: Write failing metadata tests**

Append these tests to `src/lib/studio/core.test.ts` inside `describe("module registry", ...)`:

```ts
  it("groups every documented parameter for inspector rendering", () => {
    for (const transform of modules) {
      for (const param of transform.params) {
        expect(param.group, `${transform.id}.${param.key} group`).toMatch(/^(motion|shape|color|composite|advanced)$/);
      }
    }
  });

  it("ships v1.1 Liquid controls with honest defaults", () => {
    const liquid = modules.find((transform) => transform.id === "liquid-shape");
    expect(liquid?.params.map((param) => param.key)).toEqual([
      "mode",
      "speed",
      "distortion",
      "motion",
      "mix",
      "edgePull",
      "patternAmp",
      "patternFreq",
      "bloom",
      "grain",
      "chromaticAberration",
      "tint",
    ]);

    for (const key of ["bloom", "grain", "distortion", "motion", "mix", "edgePull", "chromaticAberration"]) {
      const param = liquid?.params.find((candidate) => candidate.key === key);
      expect(param?.tooltip).toMatch(/Liquid Shape:/);
      expect(param?.defaultValue).not.toBeUndefined();
    }
  });
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
npm test -- src/lib/studio/core.test.ts
```

Expected: FAIL because `ParamDefinition.group` and new Liquid params do not exist.

- [ ] **Step 3: Add param group type**

In `src/lib/studio/types.ts`, add:

```ts
export type ParamGroup = "motion" | "shape" | "color" | "composite" | "advanced";
```

Update `ParamDefinition`:

```ts
export interface ParamDefinition {
  key: string;
  label: string;
  kind: ParamKind;
  group: ParamGroup;
  tooltip: string;
  appliesTo: string[];
  defaultValue: unknown;
  min?: number;
  max?: number;
  step?: number;
  options?: ParamOption[];
}
```

- [ ] **Step 4: Update module helper signatures**

In `src/lib/studio/modules.ts`, import `ParamGroup`:

```ts
import type { ParamDefinition, ParamGroup, TransformModule } from "./types";
```

Update helper signatures so each receives `group: ParamGroup`, and add `group` to returned objects. Add this boolean helper below `colorParam`:

```ts
function booleanParam(
  key: string,
  label: string,
  group: ParamGroup,
  moduleLabel: string,
  moduleId: string,
  defaultValue: boolean,
  description: string,
): ParamDefinition {
  return {
    key,
    label,
    kind: "boolean",
    group,
    tooltip: `${moduleLabel}: ${description}`,
    appliesTo: [moduleId],
    defaultValue,
  };
}
```

- [ ] **Step 5: Replace module params with grouped V1.1 params**

Update `modules` so each param call includes a group. The Liquid params must be:

```ts
params: [
  selectParam("mode", "Mode", "motion", liquidLabel, "liquid-shape", "viscous", [
    { label: "Viscous", value: "viscous" },
    { label: "Ripple", value: "ripple" },
    { label: "Glass", value: "glass" },
    { label: "Cellular", value: "cellular" },
  ], "selects the liquid field shape and how the input texture is displaced."),
  numberParam("speed", "Speed", "motion", liquidLabel, "liquid-shape", 0.42, 0.05, 2.5, 0.01, "sets base shader playback speed for preview and export."),
  numberParam("distortion", "Distortion", "shape", liquidLabel, "liquid-shape", 0.38, 0, 1.5, 0.01, "sets UV displacement strength over images and video."),
  numberParam("motion", "Motion", "motion", liquidLabel, "liquid-shape", 0.82, 0, 2, 0.01, "adds temporal movement to the liquid field."),
  numberParam("mix", "Media Mix", "composite", liquidLabel, "liquid-shape", 0.62, 0, 1, 0.01, "balances the warped source media against generated liquid color."),
  numberParam("edgePull", "Edge Pull", "shape", liquidLabel, "liquid-shape", 0.22, 0, 1, 0.01, "uses source luminance changes to pull the distortion around visible media structure."),
  numberParam("patternAmp", "Pattern Amp", "shape", liquidLabel, "liquid-shape", 12, 1, 50, 0.1, "controls the strength of the repeating shape field."),
  numberParam("patternFreq", "Pattern Freq", "shape", liquidLabel, "liquid-shape", 0.5, 0.1, 8, 0.1, "controls the density of the repeating shape field."),
  numberParam("bloom", "Bloom", "color", liquidLabel, "liquid-shape", 1.1, 0, 5, 0.05, "raises bright warped regions into a softer glowing output."),
  numberParam("grain", "Grain", "advanced", liquidLabel, "liquid-shape", 0.18, 0, 0.6, 0.01, "adds deterministic animated film grain after distortion."),
  numberParam("chromaticAberration", "RGB Split", "advanced", liquidLabel, "liquid-shape", 0.012, 0, 0.08, 0.001, "offsets red and blue samples after displacement for glassy color separation."),
  colorParam("tint", "Tint", "color", liquidLabel, "liquid-shape", "#f7fbff", "multiplies the final liquid colors."),
],
```

Also add these params:

- Lumen: `numberParam("inputMix", "Input Mix", "composite", lumenLabel, "lumen", 0.25, 0, 1, 0.01, "blends generated Lumen color over the incoming media or prior layer.")`
- ASCII: `selectParam("sampleMode", "Sample Mode", "shape", asciiLabel, "ascii", "brightness", [{ label: "Brightness", value: "brightness" }, { label: "Hue", value: "hue" }, { label: "Edge", value: "edge" }], "chooses the image feature used to select glyph density.")`, `booleanParam("transparentBackground", "Transparent BG", "composite", asciiLabel, "ascii", true, "lets prior layers show through behind glyphs.")`, `booleanParam("invert", "Invert", "color", asciiLabel, "ascii", false, "inverts sampled brightness before glyph selection.")`, and `numberParam("contrast", "Contrast", "color", asciiLabel, "ascii", 1, 0.2, 3, 0.05, "changes luminance contrast before glyph selection.")`
- Particular Drift: `numberParam("seed", "Seed", "advanced", driftLabel, "particular-drift", 2112, 0, 9999, 1, "locks deterministic particle placement.")`, `numberParam("trail", "Trail", "motion", driftLabel, "particular-drift", 0.24, 0, 0.92, 0.01, "keeps a fading trace behind moving particles.")`, and `selectParam("snapshotMode", "Snapshot", "advanced", driftLabel, "particular-drift", "live", [{ label: "Live Input", value: "live" }, { label: "Captured", value: "captured" }], "chooses live incoming pixels or the captured snapshot for edge detection.")`

- [ ] **Step 6: Run unit tests**

Run:

```bash
npm test -- src/lib/studio/core.test.ts
npm test
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/studio/types.ts src/lib/studio/modules.ts src/lib/studio/core.test.ts
git commit -m "feat: add grouped v1.1 module parameters"
```

---

### Task 3: Extract Shader Uniform Mapping

**Files:**
- Create: `src/lib/studio/shader-params.ts`
- Create: `src/lib/studio/shader-params.test.ts`
- Modify: `src/lib/studio/renderer.ts`

- [ ] **Step 1: Write failing shader-param tests**

Create `src/lib/studio/shader-params.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
npm test -- src/lib/studio/shader-params.test.ts
```

Expected: FAIL because `shader-params.ts` does not exist.

- [ ] **Step 3: Implement shader-param mapping**

Create `src/lib/studio/shader-params.ts`:

```ts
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
  colorA: readonly [number, number, number];
  colorB: readonly [number, number, number];
  background: readonly [number, number, number];
}

export function shaderUniformsForLayer(layer: LayerConfig): ShaderUniformValues {
  const params = layer.params;
  if (layer.moduleId === "lumen") {
    const modeMap: Record<string, number> = { chrome: 0, silk: 1, bloom: 2, glyphs: 3 };
    return {
      kind: 0,
      mode: modeMap[String(params.mode)] ?? 0,
      seed: numberParam(params.seed, 1),
      a: numberParam(params.scale, 1),
      b: numberParam(params.warp, 0.6),
      c: numberParam(params.glow, 0.2),
      d: numberParam(params.inputMix, 0.25),
      e: 0,
      f: 0,
      g: 0,
      h: 0,
      i: 0,
      j: 0,
      colorA: hexToRgb(String(params.colorA ?? "#74f7ff")),
      colorB: hexToRgb(String(params.colorB ?? "#ff4fd8")),
      background: hexToRgb(String(params.background ?? "#070816")),
    };
  }

  const liquidModeMap: Record<string, number> = { viscous: 0, ripple: 1, glass: 2, cellular: 3 };
  return {
    kind: 1,
    mode: liquidModeMap[String(params.mode)] ?? 0,
    seed: numberParam(params.seed, 1),
    a: numberParam(params.speed, 0.4),
    b: numberParam(params.patternFreq, 0.5) * 2,
    c: numberParam(params.patternAmp, 12) / 12,
    d: numberParam(params.distortion, 0.38),
    e: numberParam(params.motion, 0.82),
    f: numberParam(params.mix, 0.62),
    g: numberParam(params.edgePull, 0.22),
    h: numberParam(params.bloom, 1.1),
    i: numberParam(params.grain, 0.18),
    j: numberParam(params.chromaticAberration, 0.012),
    colorA: hexToRgb(String(params.tint ?? "#f7fbff")),
    colorB: hexToRgb("#7afcff"),
    background: hexToRgb("#05060f"),
  };
}

function numberParam(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function hexToRgb(hex: string) {
  const normalized = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#ffffff";
  return [
    Number.parseInt(normalized.slice(1, 3), 16) / 255,
    Number.parseInt(normalized.slice(3, 5), 16) / 255,
    Number.parseInt(normalized.slice(5, 7), 16) / 255,
  ] as const;
}
```

- [ ] **Step 4: Prepare renderer to import mapping**

In `src/lib/studio/renderer.ts`, add:

```ts
import { shaderUniformsForLayer, hexToRgb } from "./shader-params";
```

Remove the local `hexToRgb` function at the bottom of `renderer.ts`. In the next task, replace the manual uniform mapping with `shaderUniformsForLayer`.

- [ ] **Step 5: Run tests**

Run:

```bash
npm test -- src/lib/studio/shader-params.test.ts
npm test
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/studio/shader-params.ts src/lib/studio/shader-params.test.ts src/lib/studio/renderer.ts
git commit -m "test: cover shader uniform mapping"
```

---

### Task 4: Fix Liquid Shape Animation and Media Reactivity

**Files:**
- Modify: `src/lib/studio/renderer.ts`
- Modify: `src/lib/studio/shader-params.ts`
- Modify: `src/lib/studio/shader-params.test.ts`

- [ ] **Step 1: Add renderer shader-source assertions**

Append to `src/lib/studio/shader-params.test.ts`:

```ts
import { fragmentSourceForTests } from "./renderer";

describe("renderer shader source", () => {
  it("contains v1.1 Liquid media-reactive controls", () => {
    expect(fragmentSourceForTests).toContain("liquidEdge");
    expect(fragmentSourceForTests).toContain("chromatic");
    expect(fragmentSourceForTests).toContain("grainAmount");
    expect(fragmentSourceForTests).toContain("u_loop");
    expect(fragmentSourceForTests).toContain("u_mediaTime");
    expect(fragmentSourceForTests).toContain("u_frame");
  });
});
```

- [ ] **Step 2: Run test and verify failure**

Run:

```bash
npm test -- src/lib/studio/shader-params.test.ts
```

Expected: FAIL because `fragmentSourceForTests` and shader markers do not exist.

- [ ] **Step 3: Export shader source for tests and add uniforms**

In `src/lib/studio/renderer.ts`, change:

```ts
const fragmentSource = `#version 300 es
```

to:

```ts
export const fragmentSourceForTests = `#version 300 es
```

Then update the shader constructor to compile `fragmentSourceForTests`.

Add these uniforms to the fragment shader:

```glsl
uniform float u_mediaTime;
uniform float u_loop;
uniform float u_frame;
uniform float u_d;
uniform float u_e;
uniform float u_f;
uniform float u_g;
uniform float u_h;
uniform float u_i;
uniform float u_j;
```

Add the same names to the uniform lookup list in the `ShaderPass` constructor.

- [ ] **Step 4: Replace the Liquid shader function**

Replace `vec3 liquid(vec2 uv)` in `src/lib/studio/renderer.ts` with:

```glsl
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

vec3 liquid(vec2 uv) {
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
  vec3 generated = mix(u_colorA, u_colorB, smoothstep(0.12, 0.94, field));
  generated *= 0.75 + field * 0.65;
  float sourceMix = clamp(u_f, 0.0, 1.0);
  vec3 col = mix(generated, inputColor, sourceMix);
  col = mix(col, col + generated * field, 0.28);
  col = grade(col, u_h * 0.16);
  float grainAmount = u_i;
  float grain = hash(floor(uv * u_resolution.xy) + vec2(u_frame, u_seed)) - 0.5;
  col += grain * grainAmount;
  return max(col, 0.0);
}
```

- [ ] **Step 5: Use shader uniform mapping in `ShaderPass.render`**

In `ShaderPass.render`, replace manual `u_kind`, `u_mode`, `u_a`, `u_b`, `u_c`, and color mapping with:

```ts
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
    this.uniformRgb("u_colorA", uniforms.colorA);
    this.uniformRgb("u_colorB", uniforms.colorB);
    this.uniformRgb("u_background", uniforms.background);
```

Add this private method:

```ts
  private uniformRgb(name: string, value: readonly [number, number, number]) {
    if (!this.gl) return;
    this.gl.uniform3f(this.uniforms[name], value[0], value[1], value[2]);
  }
```

Keep `uniformColor` only if another call still uses it. Remove it if unused.

- [ ] **Step 6: Pass render-time uniforms**

Change `ShaderPass.render` signature to:

```ts
render(layer: LayerConfig, input: HTMLCanvasElement, time: RenderTime)
```

Add `RenderTime` to the type import from `./types`.

Set time uniforms:

```ts
    gl.uniform1f(this.uniforms.u_time, time.elapsedSec);
    gl.uniform1f(this.uniforms.u_mediaTime, time.mediaTimeSec);
    gl.uniform1f(this.uniforms.u_loop, time.loopPhase);
    gl.uniform1f(this.uniforms.u_frame, time.frame);
```

- [ ] **Step 7: Run unit tests**

Run:

```bash
npm test -- src/lib/studio/shader-params.test.ts
npm test
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/lib/studio/renderer.ts src/lib/studio/shader-params.ts src/lib/studio/shader-params.test.ts
git commit -m "feat: deepen liquid shape shader"
```

---

### Task 5: Thread Render-Time Through Preview and Export

**Files:**
- Modify: `src/lib/studio/renderer.ts`
- Modify: `src/components/studio/StudioShell.tsx`

- [ ] **Step 1: Update renderer frame signature**

In `src/lib/studio/renderer.ts`, import `RenderTime`:

```ts
import type { LayerConfig, RenderTime, StudioProject } from "./types";
```

Change:

```ts
time: number,
```

to:

```ts
time: RenderTime,
```

in `renderStudioFrame`. Update calls inside:

```ts
drawBase(ctx, width, height, media, time);
const shaderCanvas = shaderPass.render(layer, working, time);
renderAscii(layer, working, layerCtx, width, height, time);
renderParticularDrift(layer, working, layerCtx, width, height, time);
```

Change `drawBase`, `renderAscii`, and `renderParticularDrift` time parameters from `number` to `RenderTime`. Replace numeric time usage with `time.previewTimeMs`, `time.elapsedSec`, or `time.frame`.

- [ ] **Step 2: Update StudioShell preview render**

In `src/components/studio/StudioShell.tsx`, import:

```ts
import { createExportRenderTime, createPreviewRenderTime } from "@/lib/studio/render-time";
```

Change `renderOnce` to accept a `RenderTime`:

```ts
  const renderOnce = useCallback((time: RenderTime) => {
    const canvas = canvasRef.current;
    const shaderPass = shaderPassRef.current;
    if (!canvas || !shaderPass) return;
    renderStudioFrame(projectRef.current, canvas, shaderPass, mediaRef.current, time);
  }, []);
```

Add `RenderTime` to the type import from `@/lib/studio/types`.

Update the animation tick:

```ts
    function tick(now: number) {
      if (isPlaying) timeRef.current = now;
      const mediaElement = mediaRef.current.kind === "video" ? mediaRef.current.element : undefined;
      renderOnce(createPreviewRenderTime({
        nowMs: timeRef.current,
        mediaTimeSec: mediaElement instanceof HTMLVideoElement ? mediaElement.currentTime : 0,
        durationSec: projectRef.current.exportSettings.duration,
      }));
      rafRef.current = requestAnimationFrame(tick);
    }
```

Update the refresh button:

```tsx
onClick={() => renderOnce(createPreviewRenderTime({ nowMs: performance.now(), durationSec: project.exportSettings.duration }))}
```

- [ ] **Step 3: Add deterministic video seek helper**

Add this helper near `wait` in `StudioShell.tsx`:

```ts
async function seekVideoForRender(media: MediaSourceState, mediaTimeSec: number) {
  if (media.kind !== "video" || !(media.element instanceof HTMLVideoElement)) return;
  const video = media.element;
  if (!Number.isFinite(video.duration) || video.duration <= 0) return;
  const target = Math.min(video.duration - 0.001, Math.max(0, mediaTimeSec % video.duration));
  if (Math.abs(video.currentTime - target) < 0.025) return;
  await new Promise<void>((resolve) => {
    const cleanup = () => {
      video.removeEventListener("seeked", cleanup);
      resolve();
    };
    video.addEventListener("seeked", cleanup, { once: true });
    video.currentTime = target;
  });
}
```

- [ ] **Step 4: Update WebCodecs export loop**

In `exportWebMWithWebCodecs`, replace:

```ts
      renderOnce((frame / fps) * 1000);
```

with:

```ts
      const renderTime = createExportRenderTime({
        frame,
        fps,
        durationSec: totalSec,
        mediaDurationSec: project.media.duration,
      });
      await seekVideoForRender(mediaRef.current, renderTime.mediaTimeSec);
      renderOnce(renderTime);
```

- [ ] **Step 5: Update GIF export loop**

In `exportAnimatedGif`, replace:

```ts
      renderOnce((frame / fps) * 1000);
```

with:

```ts
      const renderTime = createExportRenderTime({
        frame,
        fps,
        durationSec: project.exportSettings.duration,
        mediaDurationSec: project.media.duration,
      });
      await seekVideoForRender(mediaRef.current, renderTime.mediaTimeSec);
      renderOnce(renderTime);
```

- [ ] **Step 6: Run checks**

Run:

```bash
npm test
npm run lint
npm run build
```

Expected: all commands PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/studio/renderer.ts src/components/studio/StudioShell.tsx
git commit -m "feat: use deterministic render timing"
```

---

### Task 6: Deepen Lumen and ASCII Rendering

**Files:**
- Modify: `src/lib/studio/renderer.ts`
- Modify: `src/lib/studio/core.test.ts`

- [ ] **Step 1: Add module assertions**

Append to the V1.1 module test in `src/lib/studio/core.test.ts`:

```ts
    const lumen = modules.find((transform) => transform.id === "lumen");
    expect(lumen?.params.some((param) => param.key === "inputMix")).toBe(true);

    const ascii = modules.find((transform) => transform.id === "ascii");
    expect(ascii?.params.map((param) => param.key)).toContain("sampleMode");
    expect(ascii?.params.map((param) => param.key)).toContain("transparentBackground");
    expect(ascii?.params.map((param) => param.key)).toContain("invert");
    expect(ascii?.params.map((param) => param.key)).toContain("contrast");
```

- [ ] **Step 2: Run tests**

Run:

```bash
npm test -- src/lib/studio/core.test.ts
```

Expected: PASS if Task 2 was completed.

- [ ] **Step 3: Make Lumen respect `inputMix`**

In the fragment shader `lumen` branch, update `main`:

```glsl
void main() {
  vec2 uv = v_uv;
  vec3 inputColor = texture(u_input, uv).rgb;
  vec3 col = u_kind == 0 ? mix(lumen(uv), inputColor, clamp(u_d, 0.0, 1.0)) : liquid(uv);
  outColor = vec4(col, 1.0);
}
```

- [ ] **Step 4: Update ASCII renderer controls**

In `renderAscii`, add:

```ts
  const sampleMode = String(params.sampleMode ?? "brightness");
  const transparentBackground = params.transparentBackground !== false;
  const invert = params.invert === true;
  const contrast = Math.max(0.2, Number(params.contrast ?? 1));
```

Replace background fill:

```ts
  if (!transparentBackground) {
    ctx.fillStyle = String(params.paper ?? "#080c37");
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }
```

Replace luminance calculation with:

```ts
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
```

- [ ] **Step 5: Run checks**

Run:

```bash
npm test
npm run lint
npm run build
```

Expected: all commands PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/studio/renderer.ts src/lib/studio/core.test.ts
git commit -m "feat: deepen lumen and ascii controls"
```

---

### Task 7: Add Particular Drift Snapshot and Trails

**Files:**
- Modify: `src/lib/studio/types.ts`
- Modify: `src/lib/studio/renderer.ts`
- Modify: `src/components/studio/StudioShell.tsx`
- Modify: `src/app/globals.css`

- [ ] **Step 1: Add snapshot render option types**

In `src/lib/studio/types.ts`, add:

```ts
export interface RenderSnapshots {
  [layerId: string]: HTMLCanvasElement | undefined;
}
```

- [ ] **Step 2: Add renderer options**

In `src/lib/studio/renderer.ts`, update imports:

```ts
import type { LayerConfig, RenderSnapshots, RenderTime, StudioProject } from "./types";
```

Add:

```ts
interface RenderStudioOptions {
  snapshots?: RenderSnapshots;
}
```

Change `renderStudioFrame` signature:

```ts
export function renderStudioFrame(
  project: StudioProject,
  canvas: HTMLCanvasElement,
  shaderPass: ShaderPass,
  media: MediaSourceState,
  time: RenderTime,
  options: RenderStudioOptions = {},
) {
```

In the Particular Drift branch:

```ts
    } else if (layer.moduleId === "particular-drift") {
      const source = layer.params.snapshotMode === "captured" && options.snapshots?.[layer.id]
        ? options.snapshots[layer.id]
        : working;
      renderParticularDrift(layer, source, layerCtx, width, height, time);
    }
```

- [ ] **Step 3: Implement trails and seed**

In `renderParticularDrift`, add:

```ts
  const seed = Number(params.seed ?? 2112);
  const trail = clamp(Number(params.trail ?? 0.24), 0, 0.92);
  ctx.fillStyle = String(params.background ?? "#0f0d2e");
  ctx.globalAlpha = 1 - trail;
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 0.72;
```

Remove the original unconditional background fill at the top of `renderParticularDrift` so the trail alpha controls the clear amount.

Replace hash calls with seed offsets:

```ts
    const x = Math.floor(hash2(i + seed, 3, 0) * width);
    const y = Math.floor(hash2(i + seed, 7, 0) * height);
    if (edge < threshold && hash2(i + seed, 11, 0) > 0.18) continue;
    const angle = hash2(i + seed, 17, 0) * Math.PI * 2 + time.elapsedSec * 0.35;
```

Replace remaining numeric time usage:

```ts
    const px = x + Math.cos(angle) * (drift + flow * 18 * Math.sin(time.elapsedSec + i));
    const py = y + Math.sin(angle) * (drift + flow * 18 * Math.cos(time.elapsedSec * 1.3 + i));
```

- [ ] **Step 4: Add snapshot refs and capture button**

In `StudioShell`, add:

```ts
  const snapshotRefs = useRef<Record<string, HTMLCanvasElement | undefined>>({});
```

Pass snapshots to `renderStudioFrame`:

```ts
    renderStudioFrame(projectRef.current, canvas, shaderPass, mediaRef.current, time, {
      snapshots: snapshotRefs.current,
    });
```

Add:

```ts
  function captureSelectedSnapshot() {
    if (!selectedLayer || selectedLayer.moduleId !== "particular-drift") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const snapshot = document.createElement("canvas");
    snapshot.width = canvas.width;
    snapshot.height = canvas.height;
    const ctx = snapshot.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(canvas, 0, 0);
    snapshotRefs.current[selectedLayer.id] = snapshot;
    patchSelectedLayer({ params: { snapshotMode: "captured" } });
  }
```

Render this button near the selected module heading when `selectedLayer.moduleId === "particular-drift"`:

```tsx
          {selectedLayer?.moduleId === "particular-drift" && (
            <button className="tool-button wide" type="button" onClick={captureSelectedSnapshot}>
              <Camera size={16} />
              <span>Capture Snapshot</span>
            </button>
          )}
```

- [ ] **Step 5: Add CSS**

In `src/app/globals.css`, add:

```css
.right-pane .tool-button.wide {
  width: 100%;
  justify-content: center;
}
```

- [ ] **Step 6: Run checks**

Run:

```bash
npm test
npm run lint
npm run build
```

Expected: all commands PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/studio/types.ts src/lib/studio/renderer.ts src/components/studio/StudioShell.tsx src/app/globals.css
git commit -m "feat: add drift snapshots and trails"
```

---

### Task 8: Group Inspector Controls and Add Budget Warnings

**Files:**
- Modify: `src/components/studio/StudioShell.tsx`
- Modify: `src/lib/studio/validation.ts`
- Modify: `src/lib/studio/core.test.ts`
- Modify: `src/app/globals.css`

- [ ] **Step 1: Add budget warning test**

Append to `describe("validation and budgets", ...)` in `src/lib/studio/core.test.ts`:

```ts
  it("warns for v1.1 high-cost module settings", () => {
    const project = addLayer(addLayer(createDefaultProject(), "liquid-shape"), "ascii");
    const liquidId = project.layers[0].id;
    const asciiId = project.layers[1].id;
    const expensive = updateLayer(
      updateLayer({
        ...project,
        exportSettings: { ...project.exportSettings, width: 3840, height: 2160 },
        media: { kind: "video", name: "large.mov", width: 3840, height: 2160, duration: 2 },
      }, liquidId, { params: { edgePull: 0.9 } }),
      asciiId,
      { params: { resolution: 160 } },
    );

    const budget = computePerformanceBudget(expensive, modules, {
      maxTextureSize: 8192,
      maxTextureUnits: 16,
      hasWebGL2: true,
      hasFloatRenderTargets: true,
    });

    expect(budget.warnings).toContain("High ASCII resolution at large export size may be slow.");
    expect(budget.warnings).toContain("Liquid edge pull at high export scale may be slow.");
    expect(budget.warnings).toContain("Large video sources may slow deterministic exports.");
  });
```

- [ ] **Step 2: Run test and verify failure**

Run:

```bash
npm test -- src/lib/studio/core.test.ts
```

Expected: FAIL because the new warnings do not exist.

- [ ] **Step 3: Implement warning logic**

In `src/lib/studio/validation.ts`, add after `totalCost`:

```ts
  const exportPixels = project.exportSettings.width * project.exportSettings.height;
```

Add before recommended preview scale:

```ts
  const hasHighAscii = project.layers.some((layer) => {
    const transform = modulesById.get(layer.moduleId);
    return layer.enabled && transform?.id === "ascii" && Number(layer.params.resolution ?? 64) >= 140;
  });
  const hasLiquidEdgePull = project.layers.some((layer) => {
    const transform = modulesById.get(layer.moduleId);
    return layer.enabled && transform?.id === "liquid-shape" && Number(layer.params.edgePull ?? 0) >= 0.75;
  });

  if (hasHighAscii && exportPixels >= 1920 * 1080) {
    warnings.push("High ASCII resolution at large export size may be slow.");
  }
  if (hasLiquidEdgePull && exportPixels >= 1920 * 1080) {
    warnings.push("Liquid edge pull at high export scale may be slow.");
  }
  if (project.media.kind === "video" && (project.media.width ?? 0) * (project.media.height ?? 0) >= 1920 * 1080) {
    warnings.push("Large video sources may slow deterministic exports.");
  }
```

- [ ] **Step 4: Group params in StudioShell**

Add near constants:

```ts
const paramGroupLabels = {
  motion: "Motion",
  shape: "Shape / Field",
  color: "Color",
  composite: "Composite",
  advanced: "Advanced",
} as const;
```

Replace the parameter scroll block with:

```tsx
        <div className="control-group parameter-scroll">
          {selectedModule && (Object.keys(paramGroupLabels) as Array<keyof typeof paramGroupLabels>).map((group) => {
            const params = selectedModule.params.filter((param) => param.group === group);
            if (!params.length) return null;
            return (
              <div className="param-section" key={group}>
                <h3>{paramGroupLabels[group]}</h3>
                {params.map((param) => (
                  <ParamControl
                    key={param.key}
                    param={param}
                    value={selectedLayer?.params[param.key] ?? param.defaultValue}
                    onChange={(value) => updateParam(param, value)}
                  />
                ))}
              </div>
            );
          })}
        </div>
```

- [ ] **Step 5: Render boolean params as checkboxes**

In `ParamControl`, add this branch before the text fallback:

```tsx
  if (param.kind === "boolean") {
    return (
      <ToggleRow
        label={param.label}
        checked={value === true || value === "true"}
        onChange={(checked) => onChange(String(checked))}
      />
    );
  }
```

- [ ] **Step 6: Add grouped-control CSS**

In `src/app/globals.css`, add:

```css
.param-section {
  display: grid;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}

.param-section:first-child {
  border-top: 0;
  padding-top: 0;
}

.param-section h3 {
  margin: 0;
  color: rgba(244, 248, 255, 0.72);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: uppercase;
}
```

- [ ] **Step 7: Run checks**

Run:

```bash
npm test
npm run lint
npm run build
```

Expected: all commands PASS.

- [ ] **Step 8: Commit**

```bash
git add src/components/studio/StudioShell.tsx src/lib/studio/validation.ts src/lib/studio/core.test.ts src/app/globals.css
git commit -m "feat: group controls and expand budget warnings"
```

---

### Task 9: Add Browser Canvas Smoke Tests

**Files:**
- Modify: `tests/e2e/studio.spec.ts`

- [ ] **Step 1: Add canvas helper functions**

At the top of `tests/e2e/studio.spec.ts`, after imports, add:

```ts
async function canvasChecksum(page: import("@playwright/test").Page) {
  return page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return 0;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let index = 0; index < pixels.length; index += 64) {
      sum = (sum + pixels[index] * 3 + pixels[index + 1] * 5 + pixels[index + 2] * 7 + pixels[index + 3]) % 1_000_000_007;
    }
    return sum;
  });
}

async function expectCanvasChanges(page: import("@playwright/test").Page) {
  const first = await canvasChecksum(page);
  await page.waitForTimeout(450);
  const second = await canvasChecksum(page);
  expect(second).not.toBe(first);
}

async function setRange(page: import("@playwright/test").Page, label: string, value: string) {
  await page.getByLabel(label).evaluate((input, nextValue) => {
    const range = input as HTMLInputElement;
    range.value = String(nextValue);
    range.dispatchEvent(new Event("input", { bubbles: true }));
    range.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

async function uploadGeneratedVideo(page: import("@playwright/test").Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    const stream = canvas.captureStream(12);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.start();
    for (let frame = 0; frame < 18; frame += 1) {
      ctx.fillStyle = `rgb(${frame * 12}, ${180 - frame * 6}, 220)`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(frame * 4, 20, 22, 54);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.stop();
    });
    const blob = new Blob(chunks, { type: "video/webm" });
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });

  await page.locator('input[type="file"]').setInputFiles({
    name: "shader-studio-test.webm",
    mimeType: "video/webm",
    buffer: Buffer.from(bytes),
  });
}
```

- [ ] **Step 2: Add Liquid animation smoke test**

Append:

```ts
test("liquid shape visibly animates with default settings", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Add Liquid Shape/i }).click();
  await setRange(page, "Distortion", "0.9");
  await setRange(page, "Motion", "1.4");
  await expectCanvasChanges(page);
});
```

- [ ] **Step 3: Add Liquid short-video smoke test**

Append:

```ts
test("liquid shape samples an uploaded short video while animating", async ({ page }) => {
  await page.goto("/");
  await uploadGeneratedVideo(page);
  await page.getByRole("button", { name: /Add Liquid Shape/i }).click();
  await setRange(page, "Media Mix", "0.72");
  await setRange(page, "Edge Pull", "0.45");
  await expectCanvasChanges(page);
});
```

- [ ] **Step 4: Add ASCII overlay smoke test**

Append:

```ts
test("ascii transparent overlay keeps prior layers visible", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Add ASCII/i }).click();
  const before = await canvasChecksum(page);
  const transparent = page.getByLabel("Transparent BG");
  if (!(await transparent.isChecked())) {
    await transparent.check();
  }
  await page.getByLabel("Blend mode").selectOption("screen");
  await page.waitForTimeout(200);
  const after = await canvasChecksum(page);
  expect(after).not.toBe(0);
  expect(after).not.toBe(before);
});
```

- [ ] **Step 5: Add Drift snapshot smoke test**

Append:

```ts
test("particular drift can capture a deterministic snapshot", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Add Particular Drift/i }).click();
  await page.getByRole("button", { name: /Capture Snapshot/i }).click();
  await page.waitForTimeout(250);
  const first = await canvasChecksum(page);
  await page.getByRole("button", { name: /Pause preview/i }).click();
  await page.waitForTimeout(250);
  const second = await canvasChecksum(page);
  expect(first).toBeGreaterThan(0);
  expect(second).toBeGreaterThan(0);
});
```

- [ ] **Step 6: Add PNG export smoke test**

Append:

```ts
test("png export downloads a nonempty file", async ({ page }) => {
  await page.goto("/");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export PNG/i }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  expect(stream).not.toBeNull();
  let size = 0;
  if (stream) {
    for await (const chunk of stream) {
      size += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
    }
  }
  expect(size).toBeGreaterThan(1000);
});
```

- [ ] **Step 7: Run Playwright**

Run:

```bash
npm run test:e2e
```

Expected: PASS in Chromium. If the dev server is already running on Tailscale at port 3002, Playwright should reuse it.

- [ ] **Step 8: Run full verification**

Run:

```bash
npm test
npm run lint
npm run build
npm run test:e2e
```

Expected: all commands PASS.

- [ ] **Step 9: Commit**

```bash
git add tests/e2e/studio.spec.ts
git commit -m "test: cover v1.1 module canvas behavior"
```

---

### Task 10: Final Manual Verification

**Files:**
- No source edits unless verification exposes a defect.

- [ ] **Step 1: Start Tailscale-facing dev server**

Run:

```bash
npm run dev:tailscale
```

Expected: Next reports:

```text
Local:   http://localhost:3002
Network: http://0.0.0.0:3002
```

- [ ] **Step 2: Open the app locally**

Open:

```text
http://127.0.0.1:3002
```

Expected: Shader Studio loads with no Next.js error overlay.

- [ ] **Step 3: Verify Liquid on default generated media**

Actions:

1. Select the Liquid Shape layer.
2. Set `Distortion` to `0.9`.
3. Set `Motion` to `1.4`.
4. Change `Mode` between `Viscous`, `Ripple`, `Glass`, and `Cellular`.

Expected: the preview canvas visibly changes and moves while playing.

- [ ] **Step 4: Verify Liquid on a short video**

Actions:

1. Upload a short local video.
2. Keep preview playing.
3. Select Liquid Shape.
4. Set `Media Mix` between `0.35` and `0.8`.
5. Set `Edge Pull` between `0.2` and `0.7`.

Expected: video motion remains legible while Liquid distortion animates over the media.

- [ ] **Step 5: Verify exports**

Actions:

1. Export PNG.
2. Export WebP.
3. Export WebM at a small export size.
4. Export GIF at a small export size.

Expected: each download has nonzero size and a nonblank preview/opened frame.

- [ ] **Step 6: Final status**

Run:

```bash
git status --short
```

Expected: only intended task changes are present, or the working tree is clean after the final commit.
