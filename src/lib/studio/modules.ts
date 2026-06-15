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
const mediaPrepLabel = "Media Prep";

export const modules: TransformModule[] = [
  {
    id: "media-prep",
    label: mediaPrepLabel,
    sourceRepo: "shader-studio",
    inputMode: "texture",
    cost: 1,
    params: [
      numberParam("motionSpeed", "Motion Speed", "motion", mediaPrepLabel, "media-prep", 1, 0, 2, 0.01, "scales animated warp and grain timing; set to 0 to freeze Media Prep motion."),
      numberParam("contrast", "Contrast", "color", mediaPrepLabel, "media-prep", 1.25, 0.2, 3, 0.01, "increases or softens source contrast before later modules sample the media."),
      numberParam("brightness", "Brightness", "color", mediaPrepLabel, "media-prep", 1, 0.2, 2, 0.01, "raises or lowers source brightness before the next layer receives it."),
      numberParam("saturation", "Saturation", "color", mediaPrepLabel, "media-prep", 1.12, 0, 3, 0.01, "changes source color intensity for hue- and tone-driven transforms."),
      numberParam("hueShift", "Hue Shift", "color", mediaPrepLabel, "media-prep", 0, -180, 180, 1, "rotates source hue in degrees before succeeding modules read it."),
      numberParam("clarity", "Clarity", "shape", mediaPrepLabel, "media-prep", 0.35, 0, 1, 0.01, "adds local micro-contrast so edge and form modules receive crisper structure."),
      numberParam("grain", "Grain", "advanced", mediaPrepLabel, "media-prep", 0.08, 0, 0.5, 0.01, "adds deterministic grain that later modules can pick up as texture."),
      numberParam("vignette", "Vignette", "color", mediaPrepLabel, "media-prep", 0.18, 0, 1, 0.01, "darkens the outer frame to steer attention toward the center."),
      numberParam("warp", "Warp", "motion", mediaPrepLabel, "media-prep", 0, 0, 1, 0.01, "adds a light sine displacement before the layer output feeds the next module."),
    ],
    create() {
      return noopInstance();
    },
  },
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
      numberParam("speed", "Speed", "motion", lumenLabel, "lumen", 1, 0, 2, 0.01, "scales Lumen shader time; set to 0 to freeze the procedural animation."),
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
      colorParam("accent", "Accent", "color", liquidLabel, "liquid-shape", "#7afcff", "sets the generated liquid accent color that previously appeared as fixed cyan."),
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
      numberParam("charRate", "Char Rate", "motion", asciiLabel, "ascii", 1, 0, 2, 0.01, "sets how quickly random glyph variation changes; set to 0 to freeze character jitter."),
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
      numberParam("fieldResolution", "Field Detail", "shape", driftLabel, "particular-drift", 192, 96, 384, 16, "sets internal form-map resolution from medium-high to extreme detail; no low-resolution mode is used."),
      selectParam("mapMode", "Map Mode", "shape", driftLabel, "particular-drift", "hybrid", [
        { label: "Hybrid Form", value: "hybrid" },
        { label: "Edge", value: "edge" },
        { label: "Contrast", value: "contrast" },
        { label: "Tone", value: "tone" },
        { label: "Hue", value: "hue" },
      ], "chooses which media values from previous layers create the particle form map."),
      selectParam("flowMode", "Flow Mode", "motion", driftLabel, "particular-drift", "hybrid", [
        { label: "Hybrid", value: "hybrid" },
        { label: "Tangent", value: "tangent" },
        { label: "Normal", value: "normal" },
        { label: "Swirl", value: "swirl" },
      ], "chooses how particles move around mapped forms from previous layers."),
      numberParam("motionSpeed", "Motion Speed", "motion", driftLabel, "particular-drift", 1, 0, 2, 0.01, "scales particle drift animation timing; set to 0 to hold the mapped form still."),
      numberParam("particleCount", "Particle Count", "shape", driftLabel, "particular-drift", 12000, 4000, 36000, 250, "sets how many form-seeking particles are drawn from the mapped media."),
      numberParam("particleSize", "Particle Size", "shape", driftLabel, "particular-drift", 1, 0.25, 3, 0.05, "sets point size for each mapped particle."),
      numberParam("formStrength", "Form Strength", "shape", driftLabel, "particular-drift", 1.35, 0.2, 3, 0.01, "increases how strongly particles lock to visible forms instead of random space."),
      numberParam("attraction", "Attraction", "motion", driftLabel, "particular-drift", 1.1, 0, 2, 0.01, "controls how far particles are pulled by mapped gradients."),
      numberParam("flow", "Flow", "motion", driftLabel, "particular-drift", 0.42, 0, 1.5, 0.01, "adds media-guided motion along, across, or around mapped forms."),
      numberParam("edgeThreshold", "Feature Threshold", "shape", driftLabel, "particular-drift", 0.18, 0, 1, 0.01, "sets the minimum mapped feature strength needed before particles are drawn."),
      numberParam("toneBands", "Tone Bands", "shape", driftLabel, "particular-drift", 6, 2, 12, 1, "sets how many luminance contour bands are used by Tone and Hybrid Form mapping."),
      numberParam("hueFocus", "Hue Focus", "color", driftLabel, "particular-drift", 0.58, 0, 1, 0.01, "selects the hue region emphasized by Hue mapping."),
      colorParam("particleColor", "Particle Color", "color", driftLabel, "particular-drift", "#dda290", "sets the particle color."),
      colorParam("background", "Background", "color", driftLabel, "particular-drift", "#0f0d2e", "sets the background behind particles."),
      numberParam("seed", "Seed", "advanced", driftLabel, "particular-drift", 2112, 0, 9999, 1, "locks deterministic particle placement."),
      numberParam("trail", "Trail", "motion", driftLabel, "particular-drift", 0.24, 0, 0.92, 0.01, "keeps a fading trace behind moving particles."),
      selectParam("snapshotMode", "Snapshot", "advanced", driftLabel, "particular-drift", "live", [
        { label: "Live Input", value: "live" },
        { label: "Captured", value: "captured" },
      ], "chooses live pixels from previous layers or the captured preview snapshot for form mapping."),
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
