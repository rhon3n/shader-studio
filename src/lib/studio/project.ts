import { defaultParamsFor, getModule } from "./modules";
import type { BlendMode, LayerConfig, StudioProject } from "./types";

function layerId(moduleId: string) {
  const random = Math.random().toString(36).slice(2, 8);
  return `${moduleId}-${Date.now().toString(36)}-${random}`;
}

export function createDefaultProject(): StudioProject {
  return {
    version: 1,
    title: "Untitled Shader Stack",
    canvas: {
      width: 1280,
      height: 720,
      aspect: "16:9",
      previewScale: 0.65,
    },
    media: {
      kind: "none",
      name: "No media loaded",
      fit: "cover",
      focusX: 0.5,
      focusY: 0.5,
      zoom: 1,
      background: "#05070f",
      playbackRate: 1,
    },
    layers: [],
    exportSettings: {
      format: "webm",
      width: 1920,
      height: 1080,
      fps: 30,
      duration: 6,
    },
  };
}

export function createLayer(moduleId: string): LayerConfig {
  const transform = getModule(moduleId);
  if (!transform) {
    throw new Error(`Unknown transform module: ${moduleId}`);
  }

  return {
    id: layerId(moduleId),
    moduleId,
    enabled: true,
    opacity: 1,
    blendMode: "normal",
    params: defaultParamsFor(transform),
  };
}

export function addLayer(project: StudioProject, moduleId: string): StudioProject {
  return {
    ...project,
    layers: [...project.layers, createLayer(moduleId)],
  };
}

export function insertLayer(project: StudioProject, moduleId: string, index: number): StudioProject {
  const layers = [...project.layers];
  const safeIndex = Number.isFinite(index)
    ? Math.max(0, Math.min(layers.length, Math.trunc(index)))
    : layers.length;
  layers.splice(safeIndex, 0, createLayer(moduleId));
  return { ...project, layers };
}

export function updateLayer(
  project: StudioProject,
  layerIdToUpdate: string,
  patch: Partial<Omit<LayerConfig, "id" | "moduleId">> & { blendMode?: BlendMode },
): StudioProject {
  return {
    ...project,
    layers: project.layers.map((layer) => {
      if (layer.id !== layerIdToUpdate) return layer;
      return {
        ...layer,
        ...patch,
        params: patch.params ? { ...layer.params, ...patch.params } : layer.params,
      };
    }),
  };
}

export function deleteLayer(project: StudioProject, layerIdToDelete: string): StudioProject {
  return {
    ...project,
    layers: project.layers.filter((layer) => layer.id !== layerIdToDelete),
  };
}

export function moveLayer(project: StudioProject, fromIndex: number, toIndex: number): StudioProject {
  if (
    fromIndex < 0 ||
    fromIndex >= project.layers.length ||
    toIndex < 0 ||
    toIndex >= project.layers.length ||
    fromIndex === toIndex
  ) {
    return project;
  }

  const layers = [...project.layers];
  const [layer] = layers.splice(fromIndex, 1);
  layers.splice(toIndex, 0, layer);
  return { ...project, layers };
}

export function serializeProject(project: StudioProject): string {
  return JSON.stringify(projectDocument(project), null, 2);
}

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function projectDocument(project: StudioProject): JsonValue {
  return sanitizeJsonValue({
    version: project.version,
    title: project.title,
    canvas: {
      width: project.canvas.width,
      height: project.canvas.height,
      aspect: project.canvas.aspect,
      previewScale: project.canvas.previewScale,
    },
    media: {
      kind: project.media.kind,
      name: project.media.name,
      width: project.media.width,
      height: project.media.height,
      duration: project.media.duration,
      fit: project.media.fit,
      focusX: project.media.focusX,
      focusY: project.media.focusY,
      zoom: project.media.zoom,
      background: project.media.background,
      playbackRate: project.media.playbackRate,
    },
    layers: project.layers.map((layer) => ({
      id: layer.id,
      moduleId: layer.moduleId,
      enabled: layer.enabled,
      opacity: layer.opacity,
      blendMode: layer.blendMode,
      params: layer.params,
    })),
    exportSettings: {
      format: project.exportSettings.format,
      width: project.exportSettings.width,
      height: project.exportSettings.height,
      fps: project.exportSettings.fps,
      duration: project.exportSettings.duration,
    },
  }) ?? {};
}

function sanitizeJsonValue(value: unknown, ancestors = new WeakSet<object>()): JsonValue | undefined {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "object") return undefined;
  if (ancestors.has(value)) return undefined;

  ancestors.add(value);
  if (Array.isArray(value)) {
    const result = value
      .map((entry) => sanitizeJsonValue(entry, ancestors))
      .filter((entry): entry is JsonValue => entry !== undefined);
    ancestors.delete(value);
    return result;
  }

  const result: { [key: string]: JsonValue } = {};
  for (const [key, entry] of Object.entries(value)) {
    const sanitized = sanitizeJsonValue(entry, ancestors);
    if (sanitized !== undefined) result[key] = sanitized;
  }
  ancestors.delete(value);
  return result;
}

export function deserializeProject(serialized: string): StudioProject {
  const parsed = JSON.parse(serialized) as StudioProject;
  return {
    ...createDefaultProject(),
    ...parsed,
    canvas: { ...createDefaultProject().canvas, ...parsed.canvas },
    media: { ...createDefaultProject().media, ...parsed.media },
    exportSettings: { ...createDefaultProject().exportSettings, ...parsed.exportSettings },
    layers: Array.isArray(parsed.layers) ? parsed.layers : [],
  };
}
