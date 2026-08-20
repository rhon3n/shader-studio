import { describe, expect, it } from "vitest";
import {
  addLayer,
  createDefaultProject,
  deleteLayer,
  deserializeProject,
  insertLayer,
  moveLayer,
  serializeProject,
  updateLayer,
} from "./project";
import { modules } from "./modules";
import { computePerformanceBudget, validateProject } from "./validation";
import { exportFormats } from "./export-formats";
import { canvasFromMediaAspect, scaleCanvas } from "./aspects";

describe("module registry", () => {
  it("ships the v1 transform modules with documented params", () => {
    expect(modules.map((transform) => transform.id)).toEqual([
      "media-prep",
      "lumen",
      "liquid-shape",
      "ascii",
      "particular-drift",
    ]);

    for (const transform of modules) {
      expect(transform.label.length).toBeGreaterThan(2);
      expect(["lumenshaders", "liquid-shape-distortions", "ascii", "particular-drift", "shader-studio"]).toContain(
        transform.sourceRepo,
      );
      expect(transform.cost).toBeGreaterThanOrEqual(1);
      expect(transform.cost).toBeLessThanOrEqual(3);
      expect(transform.params.length).toBeGreaterThan(0);

      for (const param of transform.params) {
        expect(param.label, `${transform.id}.${param.key} label`).toMatch(/\S/);
        expect(param.tooltip, `${transform.id}.${param.key} tooltip`).toContain(transform.label);
        expect(param.appliesTo, `${transform.id}.${param.key} appliesTo`).toContain(transform.id);
        expect(param.defaultValue, `${transform.id}.${param.key} default`).not.toBeUndefined();
      }
    }

  });

  it("groups every documented parameter for inspector rendering", () => {
    for (const transform of modules) {
      for (const param of transform.params) {
        expect(param.group, `${transform.id}.${param.key} group`).toMatch(/^(motion|shape|color|composite|advanced)$/);
      }
    }
  });

  it("ships v1.1 Liquid controls with honest defaults", () => {
    const mediaPrep = modules.find((transform) => transform.id === "media-prep");
    expect(mediaPrep?.params.map((param) => param.key)).toEqual([
      "motionSpeed",
      "contrast",
      "brightness",
      "saturation",
      "hueShift",
      "clarity",
      "grain",
      "vignette",
      "warp",
    ]);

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
      "accent",
    ]);

    for (const key of ["bloom", "grain", "distortion", "motion", "mix", "edgePull", "chromaticAberration"]) {
      const param = liquid?.params.find((candidate) => candidate.key === key);
      expect(param?.tooltip).toMatch(/Liquid Shape:/);
      expect(param?.defaultValue).not.toBeUndefined();
    }

    const lumen = modules.find((transform) => transform.id === "lumen");
    expect(lumen?.params.some((param) => param.key === "inputMix")).toBe(true);
    expect(lumen?.params.some((param) => param.key === "speed")).toBe(true);

    const ascii = modules.find((transform) => transform.id === "ascii");
    expect(ascii?.params.map((param) => param.key)).toContain("sampleMode");
    expect(ascii?.params.map((param) => param.key)).toContain("transparentBackground");
    expect(ascii?.params.map((param) => param.key)).toContain("invert");
    expect(ascii?.params.map((param) => param.key)).toContain("contrast");
    expect(ascii?.params.map((param) => param.key)).toContain("charRate");

    const drift = modules.find((transform) => transform.id === "particular-drift");
    expect(drift?.params.map((param) => param.key)).toEqual([
      "fieldResolution",
      "mapMode",
      "flowMode",
      "motionSpeed",
      "particleCount",
      "particleSize",
      "formStrength",
      "attraction",
      "flow",
      "edgeThreshold",
      "toneBands",
      "hueFocus",
      "particleColor",
      "background",
      "seed",
      "trail",
      "snapshotMode",
    ]);
    expect(drift?.params.find((param) => param.key === "fieldResolution")).toMatchObject({
      min: 96,
      max: 384,
    });
    expect(drift?.params.find((param) => param.key === "particleCount")?.min).toBeGreaterThanOrEqual(4000);
  });
});

describe("project document", () => {
  it("exports a parseable JSON document with typed state and no browser-only values", () => {
    const project = addLayer(createDefaultProject(), "ascii");
    const asciiId = project.layers[0].id;
    const current = updateLayer(
      {
        ...project,
        title: 'Shader "night" ✨',
        media: {
          ...project.media,
          kind: "image",
          name: 'source "α".png',
          objectUrl: "blob:http://localhost/stale-session-only-url",
        },
        exportSettings: {
          ...project.exportSettings,
          width: 1440,
          height: 900,
          duration: 7,
        },
      },
      asciiId,
      {
        params: {
          contrast: 1.75,
          invert: true,
          characters: ' .:-=+*#%@ "雪"',
          unsupported: Number.NaN,
        },
      },
    );

    const serialized = serializeProject(current);
    const parsed = JSON.parse(serialized) as Record<string, unknown>;
    const exportedMedia = parsed.media as Record<string, unknown>;
    const exportedLayer = (parsed.layers as Array<Record<string, unknown>>)[0];
    const exportedParams = exportedLayer.params as Record<string, unknown>;

    expect(parsed.title).toBe('Shader "night" ✨');
    expect(exportedMedia.name).toBe('source "α".png');
    expect(exportedMedia).not.toHaveProperty("objectUrl");
    expect(parsed.exportSettings).toMatchObject({ width: 1440, height: 900, duration: 7 });
    expect(exportedParams).toMatchObject({
      contrast: 1.75,
      invert: true,
      characters: ' .:-=+*#%@ "雪"',
    });
    expect(exportedParams).not.toHaveProperty("unsupported");
  });

  it("round-trips canvas, layers, media, and export settings as JSON", () => {
    const project = createDefaultProject();
    const framedProject = {
      ...project,
      media: {
        ...project.media,
        fit: "contain" as const,
        focusX: 0.2,
        focusY: 0.8,
        zoom: 1.6,
        background: "#101820",
      },
    };
    const withLumen = addLayer(framedProject, "lumen");
    const withAscii = addLayer(withLumen, "ascii");
    const updated = updateLayer(withAscii, withAscii.layers[1].id, {
      opacity: 0.42,
      blendMode: "screen",
      enabled: false,
    });

    const parsed = deserializeProject(serializeProject(updated));

    expect(parsed.canvas.aspect).toBe("16:9");
    expect(parsed.media).toMatchObject({
      fit: "contain",
      focusX: 0.2,
      focusY: 0.8,
      zoom: 1.6,
      background: "#101820",
    });
    expect(parsed.exportSettings.format).toBe("webm");
    expect(parsed.layers).toHaveLength(2);
    expect(parsed.layers[1]).toMatchObject({
      moduleId: "ascii",
      opacity: 0.42,
      blendMode: "screen",
      enabled: false,
    });
  });

  it("supports layer reorder, enable changes, and delete without mutating the original", () => {
    const project = addLayer(addLayer(addLayer(createDefaultProject(), "lumen"), "liquid-shape"), "ascii");
    const originalIds = project.layers.map((layer) => layer.id);
    const moved = moveLayer(project, 2, 0);
    const disabled = updateLayer(moved, moved.layers[0].id, { enabled: false });
    const deleted = deleteLayer(disabled, moved.layers[1].id);

    expect(project.layers.map((layer) => layer.id)).toEqual(originalIds);
    expect(moved.layers.map((layer) => layer.moduleId)).toEqual(["ascii", "lumen", "liquid-shape"]);
    expect(disabled.layers[0].enabled).toBe(false);
    expect(deleted.layers.map((layer) => layer.moduleId)).toEqual(["ascii", "liquid-shape"]);
  });

  it("inserts preparation layers before existing shader layers", () => {
    const project = addLayer(addLayer(createDefaultProject(), "lumen"), "liquid-shape");
    const prepared = insertLayer(project, "media-prep", 0);

    expect(project.layers.map((layer) => layer.moduleId)).toEqual(["lumen", "liquid-shape"]);
    expect(prepared.layers.map((layer) => layer.moduleId)).toEqual(["media-prep", "lumen", "liquid-shape"]);
  });
});

describe("canvas sizing", () => {
  it("matches canvas dimensions to uploaded media aspect and scales presets from that base", () => {
    expect(canvasFromMediaAspect(96, 160, 720)).toEqual({
      width: 432,
      height: 720,
      aspect: "custom",
    });

    expect(scaleCanvas({ width: 432, height: 720 }, 1.5)).toEqual({
      width: 648,
      height: 1080,
    });
  });
});

describe("validation and budgets", () => {
  it("reports missing tooltips, unknown modules, and layer budget warnings", () => {
    const project = addLayer(
      addLayer(addLayer(addLayer(addLayer(createDefaultProject(), "lumen"), "liquid-shape"), "ascii"), "particular-drift"),
      "ascii",
    );

    expect(validateProject(project, modules)).toEqual([]);

    const overBudget = computePerformanceBudget(project, modules, {
      maxTextureSize: 2048,
      maxTextureUnits: 8,
      hasWebGL2: true,
      hasFloatRenderTargets: true,
    });

    expect(overBudget.warnings).toContain("Active transform layers exceed the smooth-editor limit of 4.");
    expect(overBudget.warnings).toContain("CPU/readback layers exceed the smooth-editor limit of 1.");
  });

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

    expect(budget.warnings).toEqual([
      "High ASCII resolution at large export size may be slow.",
      "Liquid edge pull at high export scale may be slow.",
      "Large video sources may slow deterministic exports.",
    ]);
  });
});

describe("export formats", () => {
  it("defines the v1 export baseline without presenting MP4 as reliable", () => {
    expect(exportFormats.map((format) => format.id)).toEqual(["png", "webp", "webm", "gif"]);
    expect(exportFormats.every((format) => format.reliable)).toBe(true);
    expect(exportFormats.map((format) => format.mime)).toEqual([
      "image/png",
      "image/webp",
      "video/webm",
      "image/gif",
    ]);
  });
});
