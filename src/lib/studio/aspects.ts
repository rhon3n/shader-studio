import type { AspectPreset } from "./types";

export const aspectRatios: Record<AspectPreset, number | null> = {
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "1:1": 1,
  "4:5": 4 / 5,
  "5:4": 5 / 4,
  "3:2": 3 / 2,
  "2:3": 2 / 3,
  "21:9": 21 / 9,
  custom: null,
};

export const aspectOptions: { label: string; value: AspectPreset }[] = [
  { label: "16:9", value: "16:9" },
  { label: "9:16", value: "9:16" },
  { label: "1:1", value: "1:1" },
  { label: "4:5", value: "4:5" },
  { label: "5:4", value: "5:4" },
  { label: "3:2", value: "3:2" },
  { label: "2:3", value: "2:3" },
  { label: "21:9", value: "21:9" },
  { label: "Custom", value: "custom" },
];

export function dimensionsForAspect(aspect: AspectPreset, height: number, fallbackWidth: number) {
  const ratio = aspectRatios[aspect];
  if (!ratio) return { width: fallbackWidth, height };
  return { width: Math.round(height * ratio), height };
}

export function canvasFromMediaAspect(sourceWidth: number, sourceHeight: number, targetHeight: number) {
  const safeWidth = Math.max(1, sourceWidth);
  const safeHeight = Math.max(1, sourceHeight);
  const height = Math.max(2, Math.round(targetHeight));
  return {
    width: Math.max(2, Math.round(height * (safeWidth / safeHeight))),
    height,
    aspect: "custom" as const,
  };
}

export function scaleCanvas(dimensions: { width: number; height: number }, scale: number) {
  const safeScale = Number.isFinite(scale) ? Math.max(0.125, scale) : 1;
  return {
    width: Math.max(2, Math.round(dimensions.width * safeScale)),
    height: Math.max(2, Math.round(dimensions.height * safeScale)),
  };
}
