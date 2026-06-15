import type { ExportFormat } from "./types";

export const exportFormats: ExportFormat[] = [
  {
    id: "png",
    label: "PNG",
    mime: "image/png",
    extension: "png",
    reliable: true,
  },
  {
    id: "webp",
    label: "WebP",
    mime: "image/webp",
    extension: "webp",
    reliable: true,
  },
  {
    id: "webm",
    label: "WebM",
    mime: "video/webm",
    extension: "webm",
    reliable: true,
  },
  {
    id: "gif",
    label: "GIF",
    mime: "image/gif",
    extension: "gif",
    reliable: true,
  },
];
