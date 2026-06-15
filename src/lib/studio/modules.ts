import type { ParamDefinition, ParamGroup, TransformModule } from "./types";

function noopInstance() {
  return { dispose() {} };
}

function numberParam(
  key: string,
  label: string,
  group: ParamGroup,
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
    group,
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
  group: ParamGroup,
  moduleLabel: string,
  moduleId: string,
  defaultValue: string,
  description: string,
): ParamDefinition {
  return {
    key,
    label,
    kind: "color",
    group,
    tooltip: `${moduleLabel}: ${description}`,
    appliesTo: [moduleId],
    defaultValue,
  };
}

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

function selectParam(
  key: string,
  label: string,
  group: ParamGroup,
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
    group,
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
      selectParam("mode", "Mode", "shape", lumenLabel, "lumen", "chrome", [
        { label: "Liquid Chrome", value: "chrome" },
        { label: "Silk Ribbons", value: "silk" },
        { label: "Soft Bloom", value: "bloom" },
        { label: "Data Glyphs", value: "glyphs" },
      ], "selects the source shader family used by this generative layer."),
      numberParam("seed", "Seed", "advanced", lumenLabel, "lumen", 9015, 0, 9999, 1, "changes the deterministic pattern without changing the rest of the look."),
      numberParam("scale", "Scale", "shape", lumenLabel, "lumen", 1.12, 0.5, 3, 0.01, "zooms the procedural field in or out."),
      numberParam("warp", "Warp", "shape", lumenLabel, "lumen", 0.86, 0, 2, 0.01, "bends the domain before shading, increasing liquid distortion."),
      numberParam("glow", "Glow", "color", lumenLabel, "lumen", 0.36, 0, 1, 0.01, "adds soft light around bright structures."),
      colorParam("colorA", "Color A", "color", lumenLabel, "lumen", "#74f7ff", "sets the first palette color for the shader."),
      colorParam("colorB", "Color B", "color", lumenLabel, "lumen", "#ff4fd8", "sets the second palette color for the shader."),
      colorParam("background", "Background", "color", lumenLabel, "lumen", "#070816", "sets the low-value/background color for the shader."),
      numberParam("inputMix", "Input Mix", "composite", lumenLabel, "lumen", 0.25, 0, 1, 0.01, "blends generated Lumen color over the incoming media or prior layer."),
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
      numberParam("resolution", "Resolution", "shape", asciiLabel, "ascii", 64, 16, 160, 1, "sets the number of sampled cells; higher values create finer text detail and cost more CPU."),
      numberParam("threshold", "Threshold", "shape", asciiLabel, "ascii", 0.28, 0, 1, 0.01, "controls how dark a source pixel must be before a glyph is drawn."),
      numberParam("randomness", "Randomness", "advanced", asciiLabel, "ascii", 0.18, 0, 1, 0.01, "adds character variation to break up regular bands."),
      selectParam("textMode", "Text Mode", "shape", asciiLabel, "ascii", "gradient", [
        { label: "Gradient Glyphs", value: "gradient" },
        { label: "User Text", value: "text" },
      ], "chooses whether glyphs come from a brightness gradient or repeated text."),
      selectParam("sampleMode", "Sample Mode", "shape", asciiLabel, "ascii", "brightness", [
        { label: "Brightness", value: "brightness" },
        { label: "Hue", value: "hue" },
        { label: "Edge", value: "edge" },
      ], "chooses the image feature used to select glyph density."),
      booleanParam("transparentBackground", "Transparent BG", "composite", asciiLabel, "ascii", true, "lets prior layers show through behind glyphs."),
      booleanParam("invert", "Invert", "color", asciiLabel, "ascii", false, "inverts sampled brightness before glyph selection."),
      numberParam("contrast", "Contrast", "color", asciiLabel, "ascii", 1, 0.2, 3, 0.05, "changes luminance contrast before glyph selection."),
      {
        key: "text",
        label: "Text",
        kind: "text",
        group: "shape",
        tooltip: `${asciiLabel}: repeated when Text Mode is set to User Text.`,
        appliesTo: ["ascii"],
        defaultValue: "wavesand",
      },
      colorParam("ink", "Ink", "color", asciiLabel, "ascii", "#f95ea8", "sets the glyph color."),
      colorParam("paper", "Paper", "color", asciiLabel, "ascii", "#080c37", "sets the background color behind glyphs."),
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
      numberParam("particleCount", "Particle Count", "shape", driftLabel, "particular-drift", 4800, 800, 18000, 100, "sets how many edge-seeking particles are drawn from the snapshot."),
      numberParam("particleSize", "Particle Size", "shape", driftLabel, "particular-drift", 1.2, 0.4, 4, 0.1, "sets point size for each drift particle."),
      numberParam("attraction", "Attraction", "motion", driftLabel, "particular-drift", 0.74, 0, 1.5, 0.01, "controls how closely particles hug detected edges."),
      numberParam("flow", "Flow", "motion", driftLabel, "particular-drift", 0.48, 0, 1.5, 0.01, "adds noise-based motion away from exact edge positions."),
      numberParam("edgeThreshold", "Edge Threshold", "shape", driftLabel, "particular-drift", 0.32, 0.05, 1, 0.01, "sets Sobel edge sensitivity for the input snapshot."),
      colorParam("particleColor", "Particle Color", "color", driftLabel, "particular-drift", "#dda290", "sets the particle color."),
      colorParam("background", "Background", "color", driftLabel, "particular-drift", "#0f0d2e", "sets the background behind particles."),
      numberParam("seed", "Seed", "advanced", driftLabel, "particular-drift", 2112, 0, 9999, 1, "locks deterministic particle placement."),
      numberParam("trail", "Trail", "motion", driftLabel, "particular-drift", 0.24, 0, 0.92, 0.01, "keeps a fading trace behind moving particles."),
      selectParam("snapshotMode", "Snapshot", "advanced", driftLabel, "particular-drift", "live", [
        { label: "Live Input", value: "live" },
        { label: "Captured", value: "captured" },
      ], "chooses live incoming pixels or the captured snapshot for edge detection."),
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
