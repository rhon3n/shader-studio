import type { ParamDefinition, TransformModule } from "./types";

function noopInstance() {
  return { dispose() {} };
}

function numberParam(
  key: string,
  label: string,
  moduleLabel: string,
  moduleId: string,
  defaultValue: number,
  min: number,
  max: number,
  step: number,
  description: string,
): ParamDefinition {
  return {
    key,
    label,
    kind: "number",
    tooltip: `${moduleLabel}: ${description}`,
    appliesTo: [moduleId],
    defaultValue,
    min,
    max,
    step,
  };
}

function colorParam(
  key: string,
  label: string,
  moduleLabel: string,
  moduleId: string,
  defaultValue: string,
  description: string,
): ParamDefinition {
  return {
    key,
    label,
    kind: "color",
    tooltip: `${moduleLabel}: ${description}`,
    appliesTo: [moduleId],
    defaultValue,
  };
}

function selectParam(
  key: string,
  label: string,
  moduleLabel: string,
  moduleId: string,
  defaultValue: string,
  options: ParamDefinition["options"],
  description: string,
): ParamDefinition {
  return {
    key,
    label,
    kind: "select",
    tooltip: `${moduleLabel}: ${description}`,
    appliesTo: [moduleId],
    defaultValue,
    options,
  };
}

const lumenLabel = "Lumen";
const liquidLabel = "Liquid Shape";
const asciiLabel = "ASCII";
const driftLabel = "Particular Drift";

export const modules: TransformModule[] = [
  {
    id: "lumen",
    label: lumenLabel,
    sourceRepo: "lumenshaders",
    inputMode: "none",
    cost: 1,
    params: [
      selectParam("mode", "Mode", lumenLabel, "lumen", "chrome", [
        { label: "Liquid Chrome", value: "chrome" },
        { label: "Silk Ribbons", value: "silk" },
        { label: "Soft Bloom", value: "bloom" },
        { label: "Data Glyphs", value: "glyphs" },
      ], "selects the source shader family used by this generative layer."),
      numberParam("seed", "Seed", lumenLabel, "lumen", 9015, 0, 9999, 1, "changes the deterministic pattern without changing the rest of the look."),
      numberParam("scale", "Scale", lumenLabel, "lumen", 1.12, 0.5, 3, 0.01, "zooms the procedural field in or out."),
      numberParam("warp", "Warp", lumenLabel, "lumen", 0.86, 0, 2, 0.01, "bends the domain before shading, increasing liquid distortion."),
      numberParam("glow", "Glow", lumenLabel, "lumen", 0.36, 0, 1, 0.01, "adds soft light around bright structures."),
      colorParam("colorA", "Color A", lumenLabel, "lumen", "#74f7ff", "sets the first palette color for the shader."),
      colorParam("colorB", "Color B", lumenLabel, "lumen", "#ff4fd8", "sets the second palette color for the shader."),
      colorParam("background", "Background", lumenLabel, "lumen", "#070816", "sets the low-value/background color for the shader."),
    ],
    create() {
      return noopInstance();
    },
  },
  {
    id: "liquid-shape",
    label: liquidLabel,
    sourceRepo: "liquid-shape-distortions",
    inputMode: "texture",
    cost: 2,
    params: [
      numberParam("speed", "Speed", liquidLabel, "liquid-shape", 0.42, 0.05, 2.5, 0.01, "sets how fast the liquid field moves through the loop."),
      numberParam("patternAmp", "Pattern Amp", liquidLabel, "liquid-shape", 12, 1, 50, 0.1, "controls the strength of the repeating shape field."),
      numberParam("patternFreq", "Pattern Freq", liquidLabel, "liquid-shape", 0.5, 0.1, 8, 0.1, "controls the density of the repeating shape field."),
      numberParam("bloom", "Bloom", liquidLabel, "liquid-shape", 1.1, 0, 5, 0.05, "raises bright regions into a softer glowing output."),
      numberParam("grain", "Grain", liquidLabel, "liquid-shape", 0.18, 0, 0.6, 0.01, "adds animated film grain after the distortion."),
      colorParam("tint", "Tint", liquidLabel, "liquid-shape", "#f7fbff", "multiplies the final liquid colors."),
    ],
    create() {
      return noopInstance();
    },
  },
  {
    id: "ascii",
    label: asciiLabel,
    sourceRepo: "ascii",
    inputMode: "snapshot",
    cost: 2,
    params: [
      numberParam("resolution", "Resolution", asciiLabel, "ascii", 64, 16, 160, 1, "sets the number of sampled cells; higher values create finer text detail and cost more CPU."),
      numberParam("threshold", "Threshold", asciiLabel, "ascii", 0.28, 0, 1, 0.01, "controls how dark a source pixel must be before a glyph is drawn."),
      numberParam("randomness", "Randomness", asciiLabel, "ascii", 0.18, 0, 1, 0.01, "adds character variation to break up regular bands."),
      selectParam("textMode", "Text Mode", asciiLabel, "ascii", "gradient", [
        { label: "Gradient Glyphs", value: "gradient" },
        { label: "User Text", value: "text" },
      ], "chooses whether glyphs come from a brightness gradient or repeated text."),
      {
        key: "text",
        label: "Text",
        kind: "text",
        tooltip: `${asciiLabel}: repeated when Text Mode is set to User Text.`,
        appliesTo: ["ascii"],
        defaultValue: "wavesand",
      },
      colorParam("ink", "Ink", asciiLabel, "ascii", "#f95ea8", "sets the glyph color."),
      colorParam("paper", "Paper", asciiLabel, "ascii", "#080c37", "sets the background color behind glyphs."),
    ],
    create() {
      return noopInstance();
    },
  },
  {
    id: "particular-drift",
    label: driftLabel,
    sourceRepo: "particular-drift",
    inputMode: "snapshot",
    cost: 3,
    params: [
      numberParam("particleCount", "Particle Count", driftLabel, "particular-drift", 4800, 800, 18000, 100, "sets how many edge-seeking particles are drawn from the snapshot."),
      numberParam("particleSize", "Particle Size", driftLabel, "particular-drift", 1.2, 0.4, 4, 0.1, "sets point size for each drift particle."),
      numberParam("attraction", "Attraction", driftLabel, "particular-drift", 0.74, 0, 1.5, 0.01, "controls how closely particles hug detected edges."),
      numberParam("flow", "Flow", driftLabel, "particular-drift", 0.48, 0, 1.5, 0.01, "adds noise-based motion away from exact edge positions."),
      numberParam("edgeThreshold", "Edge Threshold", driftLabel, "particular-drift", 0.32, 0.05, 1, 0.01, "sets Sobel edge sensitivity for the input snapshot."),
      colorParam("particleColor", "Particle Color", driftLabel, "particular-drift", "#dda290", "sets the particle color."),
      colorParam("background", "Background", driftLabel, "particular-drift", "#0f0d2e", "sets the background behind particles."),
    ],
    create() {
      return noopInstance();
    },
  },
];

export function getModule(moduleId: string): TransformModule | undefined {
  return modules.find((transform) => transform.id === moduleId);
}

export function defaultParamsFor(transform: TransformModule): Record<string, unknown> {
  return Object.fromEntries(transform.params.map((param) => [param.key, param.defaultValue]));
}
