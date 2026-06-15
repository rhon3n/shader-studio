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
  return JSON.stringify(project, null, 2);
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
