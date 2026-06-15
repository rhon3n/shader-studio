export type TransformInputMode = "none" | "texture" | "snapshot";
export type ParamKind = "number" | "boolean" | "color" | "select" | "text";
export type ParamGroup = "motion" | "shape" | "color" | "composite" | "advanced";
export type SourceRepo =
  | "lumenshaders"
  | "liquid-shape-distortions"
  | "ascii"
  | "particular-drift"
  | "shader-studio";
export type BlendMode = "normal" | "screen" | "multiply" | "overlay" | "add";
export type AspectPreset = "16:9" | "9:16" | "1:1" | "4:5" | "5:4" | "3:2" | "2:3" | "21:9" | "custom";
export type ExportFormatId = "png" | "webp" | "webm" | "gif";
export type MediaFit = "cover" | "contain" | "stretch";

export interface ParamOption {
  label: string;
  value: string | number;
}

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

export interface RenderContext {
  width: number;
  height: number;
  previewScale: number;
}

export interface RenderTime {
  previewTimeMs: number;
  exportTimeMs: number;
  elapsedSec: number;
  mediaTimeSec: number;
  loopPhase: number;
  frame: number;
  isExport: boolean;
}

export interface RenderSnapshots {
  [layerId: string]: HTMLCanvasElement | undefined;
}

export interface TransformInstance {
  dispose(): void;
}

export interface TransformModule {
  id: string;
  label: string;
  sourceRepo: SourceRepo;
  inputMode: TransformInputMode;
  cost: 1 | 2 | 3;
  params: ParamDefinition[];
  create(ctx: RenderContext): TransformInstance;
}

export interface LayerConfig {
  id: string;
  moduleId: string;
  enabled: boolean;
  opacity: number;
  blendMode: BlendMode;
  params: Record<string, unknown>;
}

export interface MediaRef {
  kind: "none" | "image" | "video";
  name: string;
  objectUrl?: string;
  width?: number;
  height?: number;
  duration?: number;
  fit?: MediaFit;
  focusX?: number;
  focusY?: number;
  zoom?: number;
  background?: string;
  playbackRate?: number;
}

export interface CanvasSettings {
  width: number;
  height: number;
  aspect: AspectPreset;
  previewScale: number;
}

export interface ExportSettings {
  format: ExportFormatId;
  width: number;
  height: number;
  fps: 24 | 30 | 60;
  duration: number;
}

export interface StudioProject {
  version: 1;
  title: string;
  canvas: CanvasSettings;
  media: MediaRef;
  layers: LayerConfig[];
  exportSettings: ExportSettings;
}

export interface GpuCapabilities {
  hasWebGL2: boolean;
  hasFloatRenderTargets: boolean;
  maxTextureSize: number;
  maxTextureUnits: number;
}

export interface PerformanceBudget {
  activeLayers: number;
  particleLayers: number;
  cpuReadbackLayers: number;
  totalCost: number;
  recommendedPreviewScale: number;
  warnings: string[];
}

export interface ExportFormat {
  id: ExportFormatId;
  label: string;
  mime: string;
  extension: string;
  reliable: boolean;
}
