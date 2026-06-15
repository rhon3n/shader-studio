import type { MediaFit } from "./types";

export interface MediaDrawRectInput {
  fit: MediaFit | string | undefined;
  focusX: number | undefined;
  focusY: number | undefined;
  zoom: number | undefined;
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
}

export interface MediaDrawRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function mediaDrawRectForTests(input: MediaDrawRectInput) {
  return mediaDrawRect(input);
}

export function mediaDrawRect(input: MediaDrawRectInput): MediaDrawRect {
  const fit = mediaFit(input.fit);
  const focusX = clamp(input.focusX ?? 0.5, 0, 1);
  const focusY = clamp(input.focusY ?? 0.5, 0, 1);
  const zoom = clamp(input.zoom ?? 1, 0.25, 4);
  const sourceWidth = Math.max(1, input.sourceWidth);
  const sourceHeight = Math.max(1, input.sourceHeight);
  const targetWidth = Math.max(1, input.targetWidth);
  const targetHeight = Math.max(1, input.targetHeight);

  if (fit === "stretch") {
    const width = targetWidth * zoom;
    const height = targetHeight * zoom;
    return roundedRect({
      x: (targetWidth - width) * focusX,
      y: (targetHeight - height) * focusY,
      width,
      height,
    });
  }

  const coverScale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const containScale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const scale = (fit === "contain" ? containScale : coverScale) * zoom;
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;

  return roundedRect({
    x: (targetWidth - width) * focusX,
    y: (targetHeight - height) * focusY,
    width,
    height,
  });
}

function mediaFit(value: MediaDrawRectInput["fit"]): MediaFit {
  if (value === "contain" || value === "stretch") return value;
  return "cover";
}

function roundedRect(rect: MediaDrawRect): MediaDrawRect {
  return {
    x: rounded(rect.x),
    y: rounded(rect.y),
    width: rounded(rect.width),
    height: rounded(rect.height),
  };
}

function rounded(value: number) {
  const next = Math.round(value * 1000) / 1000;
  return Object.is(next, -0) ? 0 : next;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
