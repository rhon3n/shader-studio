export type DriftMapMode = "hybrid" | "edge" | "contrast" | "tone" | "hue";
export type DriftFlowMode = "hybrid" | "tangent" | "normal" | "swirl";

export interface DriftFeatureMapOptions {
  fieldResolution: number;
  mapMode: string;
  toneBands: number;
  hueFocus: number;
}

export interface DriftPickInput {
  index: number;
  seed: number;
  formStrength: number;
  canvasWidth: number;
  canvasHeight: number;
}

export interface DriftFeature {
  score: number;
  dx: number;
  dy: number;
  luminance: number;
  hue: number;
  saturation: number;
}

export interface DriftPoint extends DriftFeature {
  x: number;
  y: number;
}

export interface DriftFeatureMap {
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  totalScore: number;
  cumulative: Float32Array;
  features: Float32Array;
  sample(x: number, y: number): DriftFeature;
}

const featureStride = 6;

export function createDriftFeatureMapForTests(
  data: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  options: DriftFeatureMapOptions,
) {
  return createDriftFeatureMap(data, sourceWidth, sourceHeight, options);
}

export function pickDriftPointForTests(map: DriftFeatureMap, input: DriftPickInput) {
  return pickDriftPoint(map, input);
}

export function createDriftFeatureMap(
  data: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  options: DriftFeatureMapOptions,
): DriftFeatureMap {
  const mapWidth = clamp(Math.round(options.fieldResolution), 8, Math.max(8, sourceWidth));
  const mapHeight = clamp(Math.round(mapWidth * (sourceHeight / Math.max(1, sourceWidth))), 8, Math.max(8, sourceHeight));
  const mode = driftMapMode(options.mapMode);
  const toneBands = clamp(Math.round(options.toneBands), 2, 16);
  const hueFocus = wrap01(options.hueFocus);
  const features = new Float32Array(mapWidth * mapHeight * featureStride);
  const cumulative = new Float32Array(mapWidth * mapHeight);
  let totalScore = 0;

  for (let y = 0; y < mapHeight; y += 1) {
    for (let x = 0; x < mapWidth; x += 1) {
      const sourceX = Math.round((x / Math.max(1, mapWidth - 1)) * (sourceWidth - 1));
      const sourceY = Math.round((y / Math.max(1, mapHeight - 1)) * (sourceHeight - 1));
      const sample = featureAt(data, sourceWidth, sourceHeight, sourceX, sourceY, mode, toneBands, hueFocus);
      const featureIndex = (y * mapWidth + x) * featureStride;
      features[featureIndex] = sample.score;
      features[featureIndex + 1] = sample.dx;
      features[featureIndex + 2] = sample.dy;
      features[featureIndex + 3] = sample.luminance;
      features[featureIndex + 4] = sample.hue;
      features[featureIndex + 5] = sample.saturation;
      totalScore += Math.max(0.0001, sample.score * sample.score);
      cumulative[y * mapWidth + x] = totalScore;
    }
  }

  return {
    width: mapWidth,
    height: mapHeight,
    sourceWidth,
    sourceHeight,
    totalScore,
    cumulative,
    features,
    sample(x, y) {
      const cx = clamp(Math.round(x), 0, mapWidth - 1);
      const cy = clamp(Math.round(y), 0, mapHeight - 1);
      return featureFromIndex(features, cy * mapWidth + cx);
    },
  };
}

export function pickDriftPoint(map: DriftFeatureMap, input: DriftPickInput): DriftPoint {
  const target = hash2(input.index + input.seed, 19, 0) * map.totalScore;
  let low = 0;
  let high = map.cumulative.length - 1;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (map.cumulative[mid] < target) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  const cellX = low % map.width;
  const cellY = Math.floor(low / map.width);
  const feature = featureFromIndex(map.features, low);
  const cellWidth = input.canvasWidth / map.width;
  const cellHeight = input.canvasHeight / map.height;
  const lock = clamp(input.formStrength, 0.2, 3);
  const jitterScale = 1 / lock;
  const jitterX = (hash2(input.index + input.seed, 31, 0) - 0.5) * cellWidth * jitterScale;
  const jitterY = (hash2(input.index + input.seed, 37, 0) - 0.5) * cellHeight * jitterScale;

  return {
    ...feature,
    x: clamp((cellX + 0.5) * cellWidth + jitterX, 0, input.canvasWidth - 1),
    y: clamp((cellY + 0.5) * cellHeight + jitterY, 0, input.canvasHeight - 1),
  };
}

function featureAt(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  mode: DriftMapMode,
  toneBands: number,
  hueFocus: number,
): DriftFeature {
  const center = pixelAt(data, width, height, x, y);
  const left = luminanceAt(data, width, height, x - 1, y);
  const right = luminanceAt(data, width, height, x + 1, y);
  const top = luminanceAt(data, width, height, x, y - 1);
  const bottom = luminanceAt(data, width, height, x, y + 1);
  const dx = right - left;
  const dy = bottom - top;
  const edge = clamp(Math.hypot(dx, dy) * 1.8, 0, 1);
  const contrast = clamp((Math.abs(center.luminance - left) + Math.abs(center.luminance - right) + Math.abs(center.luminance - top) + Math.abs(center.luminance - bottom)) * 0.72, 0, 1);
  const tone = Math.pow(Math.abs(Math.sin(center.luminance * toneBands * Math.PI)), 1.8);
  const hueDistance = Math.min(Math.abs(center.hue - hueFocus), 1 - Math.abs(center.hue - hueFocus));
  const hue = clamp(center.saturation * (1 - hueDistance * 2) + edge * center.saturation * 0.35, 0, 1);
  let score = edge;

  if (mode === "contrast") score = contrast;
  if (mode === "tone") score = tone;
  if (mode === "hue") score = hue;
  if (mode === "hybrid") {
    score = clamp(edge * 0.7 + contrast * 0.25 + tone * 0.25 + hue * 0.18, 0, 1);
  }

  return {
    score,
    dx,
    dy,
    luminance: center.luminance,
    hue: center.hue,
    saturation: center.saturation,
  };
}

function featureFromIndex(features: Float32Array, index: number): DriftFeature {
  const offset = index * featureStride;
  return {
    score: features[offset],
    dx: features[offset + 1],
    dy: features[offset + 2],
    luminance: features[offset + 3],
    hue: features[offset + 4],
    saturation: features[offset + 5],
  };
}

function pixelAt(data: Uint8ClampedArray, width: number, height: number, x: number, y: number) {
  const cx = clamp(Math.floor(x), 0, width - 1);
  const cy = clamp(Math.floor(y), 0, height - 1);
  const index = (cy * width + cx) * 4;
  const red = data[index] / 255;
  const green = data[index + 1] / 255;
  const blue = data[index + 2] / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === red) hue = ((green - blue) / delta + (green < blue ? 6 : 0)) / 6;
    if (max === green) hue = ((blue - red) / delta + 2) / 6;
    if (max === blue) hue = ((red - green) / delta + 4) / 6;
  }

  return {
    luminance: red * 0.299 + green * 0.587 + blue * 0.114,
    hue: wrap01(hue),
    saturation: max === 0 ? 0 : delta / max,
  };
}

function luminanceAt(data: Uint8ClampedArray, width: number, height: number, x: number, y: number) {
  return pixelAt(data, width, height, x, y).luminance;
}

function driftMapMode(value: string): DriftMapMode {
  if (value === "edge" || value === "contrast" || value === "tone" || value === "hue") return value;
  return "hybrid";
}

function wrap01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return ((value % 1) + 1) % 1;
}

function clamp(value: number, min: number, max: number) {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function hash2(x: number, y: number, t: number) {
  const value = Math.sin(x * 127.1 + y * 311.7 + t * 74.7) * 43758.5453;
  return value - Math.floor(value);
}
