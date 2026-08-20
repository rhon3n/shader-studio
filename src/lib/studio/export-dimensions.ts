export const minExportDimension = 2;
export const maxExportDimension = 3840;

export interface ExportDimensions {
  width: number;
  height: number;
}

export function normalizeExportDimension(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.min(maxExportDimension, Math.max(minExportDimension, Math.round(value)));
}

export function captureAspectRatio(dimensions: ExportDimensions): number | null {
  const { width, height } = dimensions;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const ratio = width / height;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

export function resizeExportDimensions(
  current: ExportDimensions,
  changed: keyof ExportDimensions,
  rawValue: number,
  lockedRatio: number | null,
): ExportDimensions {
  const value = normalizeExportDimension(rawValue);
  if (value === null) return current;

  if (lockedRatio === null || !Number.isFinite(lockedRatio) || lockedRatio <= 0) {
    return { ...current, [changed]: value };
  }

  if (changed === "width") {
    let width = value;
    let height = Math.round(width / lockedRatio);
    if (height < minExportDimension || height > maxExportDimension) {
      height = clampExportDimension(height);
      width = clampExportDimension(Math.round(height * lockedRatio));
    }
    return { width, height };
  }

  let height = value;
  let width = Math.round(height * lockedRatio);
  if (width < minExportDimension || width > maxExportDimension) {
    width = clampExportDimension(width);
    height = clampExportDimension(Math.round(width / lockedRatio));
  }
  return { width, height };
}

function clampExportDimension(value: number) {
  return Math.min(maxExportDimension, Math.max(minExportDimension, value));
}
