"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Download,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aspectOptions, canvasFromMediaAspect, dimensionsForAspect, scaleCanvas } from "@/lib/studio/aspects";
import {
  captureAspectRatio,
  maxExportDimension,
  minExportDimension,
  normalizeExportDimension,
  resizeExportDimensions,
} from "@/lib/studio/export-dimensions";
import { exportFormats } from "@/lib/studio/export-formats";
import { createLoopFramePlan, isAnimatedExportFormat, pickMediaRecorderMime } from "@/lib/studio/export-video";
import { encodeGif } from "@/lib/studio/gif";
import { probeGpuCapabilities } from "@/lib/studio/gpu";
import { modules } from "@/lib/studio/modules";
import {
  addLayer,
  createDefaultProject,
  deleteLayer,
  insertLayer,
  moveLayer,
  serializeProject,
  updateLayer,
} from "@/lib/studio/project";
import { createExportRenderTime, createPreviewRenderTime } from "@/lib/studio/render-time";
import { renderStudioFrame, ShaderPass, type MediaSourceState } from "@/lib/studio/renderer";
import type {
  AspectPreset,
  BlendMode,
  ExportFormatId,
  GpuCapabilities,
  LayerConfig,
  MediaFit,
  ParamDefinition,
  ParamGroup,
  RenderTime,
  StudioProject,
} from "@/lib/studio/types";
import { computePerformanceBudget } from "@/lib/studio/validation";
import { muxWebM, type EncodedFrame } from "@/lib/studio/webm";

const blendModes: { label: string; value: BlendMode }[] = [
  { label: "Normal", value: "normal" },
  { label: "Screen", value: "screen" },
  { label: "Multiply", value: "multiply" },
  { label: "Overlay", value: "overlay" },
  { label: "Add", value: "add" },
];

const paramGroupLabels = {
  motion: "Motion",
  shape: "Shape / Field",
  color: "Color",
  composite: "Composite",
  advanced: "Advanced",
} as const satisfies Record<ParamGroup, string>;

const fallbackGpu: GpuCapabilities = {
  hasWebGL2: false,
  hasFloatRenderTargets: false,
  maxTextureSize: 0,
  maxTextureUnits: 0,
};

const videoSeekTimeoutMs = 1200;
const canvasScaleOptions = [
  { label: "0.5x", value: "0.5" },
  { label: "1x", value: "1" },
  { label: "1.5x", value: "1.5" },
  { label: "2x", value: "2" },
  { label: "Custom", value: "custom" },
];

interface ExportRenderTarget {
  canvas: HTMLCanvasElement;
  shaderPass: ShaderPass;
  width: number;
  height: number;
}

interface DeterministicVideoState {
  video: HTMLVideoElement | null;
  currentTime: number | undefined;
}

function seededProject() {
  return addLayer(addLayer(createDefaultProject(), "lumen"), "liquid-shape");
}

const upstreamModuleIds = new Set(["media-prep"]);

export function StudioShell() {
  const [project, setProject] = useState<StudioProject>(seededProject);
  const [selectedLayerId, setSelectedLayerId] = useState<string>(() => seededProject().layers[0]?.id ?? "");
  const [gpu, setGpu] = useState<GpuCapabilities>(fallbackGpu);
  const [exportStatus, setExportStatus] = useState("idle");
  const [isExporting, setIsExporting] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [canvasScale, setCanvasScale] = useState("1");
  const [canvasScaleBase, setCanvasScaleBase] = useState(() => ({
    width: seededProject().canvas.width,
    height: seededProject().canvas.height,
  }));
  const [exportAspectRatio, setExportAspectRatio] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const shaderPassRef = useRef<ShaderPass | null>(null);
  const projectRef = useRef(project);
  const mediaRef = useRef<MediaSourceState>({ kind: "none" });
  const snapshotRefs = useRef<Record<string, HTMLCanvasElement | undefined>>({});
  const rafRef = useRef<number | null>(null);
  const timeRef = useRef(0);
  const isPlayingRef = useRef(isPlaying);
  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const layerIds = new Set(project.layers.map((layer) => layer.id));
    for (const layerId of Object.keys(snapshotRefs.current)) {
      if (!layerIds.has(layerId)) {
        delete snapshotRefs.current[layerId];
      }
    }
  }, [project.layers]);

  useEffect(() => {
    syncVideoPlayback(mediaRef.current, isPlaying, project.media.playbackRate);
  }, [isPlaying, project.media.kind, project.media.name, project.media.objectUrl, project.media.playbackRate]);

  useEffect(() => {
    const capabilityFrame = requestAnimationFrame(() => setGpu(probeGpuCapabilities()));
    const shaderPass = new ShaderPass(project.canvas.width, project.canvas.height);
    shaderPassRef.current = shaderPass;
    return () => {
      cancelAnimationFrame(capabilityFrame);
      shaderPass.dispose();
      if (shaderPassRef.current === shaderPass) shaderPassRef.current = null;
    };
  }, [project.canvas.height, project.canvas.width]);

  useEffect(() => () => exportAbortRef.current?.abort(), []);

  const renderOnce = useCallback((time: RenderTime) => {
    const canvas = canvasRef.current;
    const shaderPass = shaderPassRef.current;
    if (!canvas || !shaderPass) return;
    renderStudioFrame(projectRef.current, canvas, shaderPass, mediaRef.current, time, {
      snapshots: snapshotRefs.current,
    });
  }, []);

  useEffect(() => {
    function tick(now: number) {
      if (isPlaying) timeRef.current = now;
      const mediaElement = mediaRef.current.kind === "video" ? mediaRef.current.element : undefined;
      renderOnce(createPreviewRenderTime({
        nowMs: timeRef.current,
        mediaTimeSec: mediaElement instanceof HTMLVideoElement ? mediaElement.currentTime : 0,
        durationSec: projectRef.current.exportSettings.duration,
      }));
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, renderOnce]);

  const selectedLayer = project.layers.find((layer) => layer.id === selectedLayerId) ?? project.layers[0];
  const selectedModule = modules.find((transform) => transform.id === selectedLayer?.moduleId);
  const budget = useMemo(() => computePerformanceBudget(project, modules, gpu), [gpu, project]);

  function handleAddLayer(moduleId: string) {
    setProject((current) => {
      const insertIndex = defaultInsertIndexForModule(moduleId, current.layers);
      const next = insertIndex === current.layers.length
        ? addLayer(current, moduleId)
        : insertLayer(current, moduleId, insertIndex);
      setSelectedLayerId(next.layers[insertIndex]?.id ?? next.layers[next.layers.length - 1]?.id ?? "");
      return next;
    });
  }

  function handleDeleteLayer() {
    if (!selectedLayer) return;
    setProject((current) => {
      const next = deleteLayer(current, selectedLayer.id);
      setSelectedLayerId(next.layers[0]?.id ?? "");
      return next;
    });
  }

  function handleMoveLayer(direction: -1 | 1) {
    if (!selectedLayer) return;
    setProject((current) => {
      const from = current.layers.findIndex((layer) => layer.id === selectedLayer.id);
      const to = from + direction;
      return moveLayer(current, from, to);
    });
  }

  function patchSelectedLayer(patch: Partial<Omit<LayerConfig, "id" | "moduleId">>) {
    if (!selectedLayer) return;
    setProject((current) => updateLayer(current, selectedLayer.id, patch));
  }

  function patchMedia(patch: Partial<StudioProject["media"]>) {
    setProject((current) => ({
      ...current,
      media: { ...current.media, ...patch },
    }));
  }

  function captureSelectedSnapshot() {
    if (!selectedLayer || selectedLayer.moduleId !== "particular-drift") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const snapshot = document.createElement("canvas");
    snapshot.width = canvas.width;
    snapshot.height = canvas.height;
    const ctx = snapshot.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(canvas, 0, 0);
    snapshotRefs.current[selectedLayer.id] = snapshot;
    patchSelectedLayer({ params: { snapshotMode: "captured" } });
  }

  function updateParam(param: ParamDefinition, value: string) {
    if (!selectedLayer) return;
    let nextValue: unknown = value;
    if (param.kind === "number") nextValue = Number(value);
    if (param.kind === "boolean") nextValue = value === "true";
    patchSelectedLayer({ params: { [param.key]: nextValue } });
  }

  async function handleMediaFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);

    if (file.type.startsWith("image/")) {
      const image = new Image();
      image.onload = () => {
        const canvasDimensions = canvasFromMediaAspect(image.naturalWidth, image.naturalHeight, projectRef.current.canvas.height);
        mediaRef.current = { kind: "image", element: image };
        setCanvasScale("1");
        setCanvasScaleBase({ width: canvasDimensions.width, height: canvasDimensions.height });
        setProject((current) => ({
          ...current,
          canvas: {
            ...current.canvas,
            ...canvasDimensions,
          },
          media: {
            ...current.media,
            kind: "image",
            name: file.name,
            objectUrl,
            width: image.naturalWidth,
            height: image.naturalHeight,
          },
          exportSettings: {
            ...current.exportSettings,
            width: canvasDimensions.width,
            height: canvasDimensions.height,
          },
        }));
      };
      image.src = objectUrl;
      return;
    }

    if (file.type.startsWith("video/")) {
      const video = document.createElement("video");
      video.src = objectUrl;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.onloadedmetadata = () => {
        const canvasDimensions = canvasFromMediaAspect(video.videoWidth, video.videoHeight, projectRef.current.canvas.height);
        mediaRef.current = { kind: "video", element: video };
        video.playbackRate = safeMediaPlaybackRate(projectRef.current.media.playbackRate);
        setCanvasScale("1");
        setCanvasScaleBase({ width: canvasDimensions.width, height: canvasDimensions.height });
        setProject((current) => ({
          ...current,
          canvas: {
            ...current.canvas,
            ...canvasDimensions,
          },
          media: {
            ...current.media,
            kind: "video",
            name: file.name,
            objectUrl,
            width: video.videoWidth,
            height: video.videoHeight,
            duration: video.duration,
          },
          exportSettings: {
            ...current.exportSettings,
            width: canvasDimensions.width,
            height: canvasDimensions.height,
          },
        }));
        if (isPlayingRef.current) {
          void video.play().catch(() => undefined);
        } else {
          video.pause();
        }
      };
    }
  }

  function handleAspectChange(aspect: AspectPreset) {
    setProject((current) => {
      const dimensions = dimensionsForAspect(aspect, current.canvas.height, current.canvas.width);
      setCanvasScale("custom");
      setCanvasScaleBase(dimensions);
      return {
        ...current,
        canvas: { ...current.canvas, ...dimensions, aspect },
      };
    });
  }

  function handleCanvasSize(key: "width" | "height", value: number) {
    setCanvasScale("custom");
    setProject((current) => ({
      ...current,
      canvas: {
        ...current.canvas,
        [key]: value,
        aspect: "custom",
      },
    }));
  }

  function handleCanvasScale(value: string) {
    setCanvasScale(value);
    if (value === "custom") return;
    const scale = Number(value);
    const dimensions = scaleCanvas(canvasScaleBase, scale);
    setProject((current) => ({
      ...current,
      canvas: {
        ...current.canvas,
        ...dimensions,
        aspect: "custom",
      },
    }));
  }

  function handleExportSize(key: "width" | "height", value: number) {
    setProject((current) => {
      const dimensions = resizeExportDimensions(
        current.exportSettings,
        key,
        value,
        exportAspectRatio,
      );
      return {
        ...current,
        exportSettings: { ...current.exportSettings, ...dimensions },
      };
    });
  }

  function toggleExportAspectLock() {
    if (exportAspectRatio !== null) {
      setExportAspectRatio(null);
      return;
    }
    setExportAspectRatio(captureAspectRatio(projectRef.current.exportSettings));
  }

  function handleMediaPlaybackRate(playbackRate: number) {
    const safeRate = safeMediaPlaybackRate(playbackRate);
    const video = videoElementFromMedia(mediaRef.current);
    if (video) {
      video.playbackRate = safeRate > 0 ? safeRate : 1;
      if (safeRate === 0) video.pause();
    }
    patchMedia({ playbackRate: safeRate });
  }

  function createExportTarget(exportProject: StudioProject): ExportRenderTarget {
    const width = safeExportDimension(exportProject.exportSettings.width);
    const height = safeExportDimension(exportProject.exportSettings.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return {
      canvas,
      shaderPass: new ShaderPass(width, height),
      width,
      height,
    };
  }

  async function renderExportFrame(
    target: ExportRenderTarget,
    exportProject: StudioProject,
    frame: number,
    fps: number,
    durationSec = Math.max(1, exportProject.exportSettings.duration),
  ) {
    const renderTime = createExportRenderTime({
      frame,
      fps,
      durationSec,
      mediaDurationSec: exportProject.media.duration,
      mediaPlaybackRate: exportProject.media.playbackRate,
    });
    await seekVideoForRender(mediaRef.current, renderTime.mediaTimeSec);
    renderStudioFrame(exportProject, target.canvas, target.shaderPass, mediaRef.current, renderTime, {
      snapshots: snapshotRefs.current,
      width: target.width,
      height: target.height,
    });
  }

  function pauseForDeterministicRender(): DeterministicVideoState {
    const video = videoElementFromMedia(mediaRef.current);
    const currentTime = video && Number.isFinite(video.currentTime) ? video.currentTime : undefined;
    video?.pause();
    return { video, currentTime };
  }

  async function exportImage(format: "png" | "webp") {
    const formatInfo = exportFormats.find((candidate) => candidate.id === format);
    if (!formatInfo) return;

    const exportProject = projectRef.current;
    const target = createExportTarget(exportProject);
    const videoState = pauseForDeterministicRender();
    setExportStatus(`rendering ${formatInfo.label}`);

    try {
      await renderExportFrame(target, exportProject, 0, exportProject.exportSettings.fps);
      const blob = await new Promise<Blob | null>((resolve) => target.canvas.toBlob(resolve, formatInfo.mime, 0.94));
      if (!blob) {
        setExportStatus(`${formatInfo.label.toLowerCase()} failed`);
        return;
      }
      download(blob, `shader-studio.${formatInfo.extension}`);
    } finally {
      restoreVideoAfterDeterministicRender(mediaRef.current, videoState.video, isPlayingRef.current, videoState.currentTime);
      target.shaderPass.dispose();
    }

    setExportStatus("idle");
  }

  async function exportWebM() {
    if (exportAbortRef.current) return;
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);
    const exportProject = projectRef.current;
    const target = createExportTarget(exportProject);

    try {
      const exported = canUseWebCodecs()
        ? await exportWebMWithWebCodecs(target, exportProject, controller.signal)
        : await exportWebMWithRecorder(target, exportProject, controller.signal);
      if (exported) setExportStatus("WebM downloaded");
    } catch (error) {
      setExportStatus(
        controller.signal.aborted
          ? "WebM export cancelled"
          : `WebM export failed: ${errorMessage(error)}`,
      );
    } finally {
      target.shaderPass.dispose();
      if (exportAbortRef.current === controller) exportAbortRef.current = null;
      setIsExporting(false);
    }
  }

  async function exportWebMWithRecorder(
    target: ExportRenderTarget,
    exportProject: StudioProject,
    signal: AbortSignal,
  ) {
    if (typeof MediaRecorder === "undefined") {
      setExportStatus("WebM unavailable: this browser cannot record canvas video");
      return false;
    }

    const mimeType = typeof MediaRecorder.isTypeSupported === "function"
      ? pickMediaRecorderMime(MediaRecorder.isTypeSupported.bind(MediaRecorder))
      : "video/webm";
    if (!mimeType) {
      setExportStatus("WebM unavailable: this browser has no supported WebM codec");
      return false;
    }

    const fps = exportProject.exportSettings.fps;
    const totalSec = Math.max(1, exportProject.exportSettings.duration);
    const framePlan = createLoopFramePlan(totalSec, fps);
    const chunks: BlobPart[] = [];
    const stream = target.canvas.captureStream(0);
    const track = stream.getVideoTracks()[0] as (CanvasCaptureMediaStreamTrack | undefined);
    if (!track) {
      setExportStatus("WebM unavailable: canvas capture is not supported");
      return false;
    }
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType });
    } catch (error) {
      track.stop();
      setExportStatus(`WebM unavailable: ${errorMessage(error)}`);
      return false;
    }

    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };

    const videoState = pauseForDeterministicRender();
    try {
      recorder.start();
      for (const planned of framePlan) {
        throwIfAborted(signal);
        setExportStatus(`Recording WebM ${exportPercent(planned.frame, framePlan.length)}%`);
        await renderExportFrame(target, exportProject, planned.frame, fps, totalSec);
        track.requestFrame();
        await waitForExportFrame(Math.max(1, 1000 / fps), signal);
      }
    } finally {
      await stopMediaRecorder(recorder);
      track.stop();
      restoreVideoAfterDeterministicRender(mediaRef.current, videoState.video, isPlayingRef.current, videoState.currentTime);
    }

    if (!chunks.length) {
      throw new Error("The browser returned an empty recording");
    }

    download(new Blob(chunks, { type: mimeType }), "shader-studio.webm");
    return true;
  }

  async function exportWebMWithWebCodecs(
    target: ExportRenderTarget,
    exportProject: StudioProject,
    signal: AbortSignal,
  ) {
    const codecs = getWebCodecs();
    if (!codecs) return false;

    const fps = exportProject.exportSettings.fps;
    const totalSec = Math.max(1, exportProject.exportSettings.duration);
    const framePlan = createLoopFramePlan(totalSec, fps);
    const picked = await pickEncoderConfig(target.width, target.height, fps);
    if (!picked) {
      return await exportWebMWithRecorder(target, exportProject, signal);
    }

    const encodedFrames: EncodedFrame[] = [];
    let encodeError: Error | undefined;
    const encoder = new codecs.VideoEncoder({
      output(chunk) {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        encodedFrames.push({
          data,
          timestampMs: chunk.timestamp / 1000,
          key: chunk.type === "key",
        });
      },
      error(error) {
        encodeError = error;
      },
    });

    encoder.configure(picked.config);
    const videoState = pauseForDeterministicRender();

    try {
      for (const planned of framePlan) {
        throwIfAborted(signal);
        if (encodeError) throw encodeError;
        setExportStatus(`Encoding WebM ${exportPercent(planned.frame, framePlan.length)}%`);
        await renderExportFrame(target, exportProject, planned.frame, fps, totalSec);
        const videoFrame = new codecs.VideoFrame(target.canvas, {
          timestamp: planned.timestampUs,
          duration: Math.round(1_000_000 / fps),
        });
        encoder.encode(videoFrame, { keyFrame: planned.frame % (fps * 2) === 0 });
        videoFrame.close();
        while (encoder.encodeQueueSize > 2) await wait(2);
        if (planned.frame % 8 === 7) await wait(0);
      }

      await encoder.flush();
      if (encodeError) throw encodeError;
    } finally {
      encoder.close();
      restoreVideoAfterDeterministicRender(mediaRef.current, videoState.video, isPlayingRef.current, videoState.currentTime);
    }

    if (!encodedFrames.length) throw new Error("The video encoder returned no frames");

    const webm = muxWebM({
      codecId: picked.codecId,
      width: target.width,
      height: target.height,
      durationMs: totalSec * 1000,
      frames: encodedFrames,
    });
    download(new Blob([webm], { type: "video/webm" }), "shader-studio.webm");
    return true;
  }

  async function exportAnimatedGif() {
    const exportProject = projectRef.current;
    const target = createExportTarget(exportProject);
    try {
      setExportStatus("encoding gif");
      const ctx = target.canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        setExportStatus("GIF failed: 2D canvas is unavailable");
        return;
      }
      const fps = Math.min(12, exportProject.exportSettings.fps);
      const durationSec = Math.max(1, exportProject.exportSettings.duration);
      const frames = Math.min(72, Math.max(2, Math.round(durationSec * fps)));
      const captured: Uint8ClampedArray[] = [];
      const videoState = pauseForDeterministicRender();

      try {
        for (let frame = 0; frame < frames; frame += 1) {
          await renderExportFrame(target, exportProject, frame, fps, durationSec);
          captured.push(new Uint8ClampedArray(ctx.getImageData(0, 0, target.width, target.height).data));
          await wait(0);
        }
      } finally {
        restoreVideoAfterDeterministicRender(mediaRef.current, videoState.video, isPlayingRef.current, videoState.currentTime);
      }

      const gif = encodeGif(captured, target.width, target.height, fps);
      download(new Blob([gif], { type: "image/gif" }), "shader-studio.gif");
      setExportStatus("idle");
    } finally {
      target.shaderPass.dispose();
    }
  }

  function exportProjectJson() {
    const serialized = serializeProject(projectRef.current);
    download(new Blob([serialized], { type: "application/json" }), "shader-studio.json");
    setExportStatus("json exported");
    window.setTimeout(() => setExportStatus("idle"), 1200);
  }

  function randomizeSelected() {
    if (!selectedLayer || !selectedModule) return;
    const params = Object.fromEntries(
      selectedModule.params.map((param) => {
        if (param.kind === "number") {
          const min = param.min ?? 0;
          const max = param.max ?? 1;
          const step = param.step ?? 0.01;
          return [param.key, Math.round((min + Math.random() * (max - min)) / step) * step];
        }
        if (param.kind === "select" && param.options?.length) {
          return [param.key, param.options[Math.floor(Math.random() * param.options.length)].value];
        }
        return [param.key, selectedLayer.params[param.key]];
      }),
    );
    patchSelectedLayer({ params });
  }

  return (
    <main className="studio-shell">
      <section className="studio-pane left-pane" aria-label="Media and layers">
        <div className="brand-block">
          <h1>Shader Studio</h1>
          <span>V1</span>
        </div>

        <div className="tool-row">
          <input
            ref={fileInputRef}
            className="sr-only"
            type="file"
            accept="image/*,video/*"
            onChange={handleMediaFile}
          />
          <button className="tool-button wide" type="button" onClick={() => fileInputRef.current?.click()}>
            <Upload size={16} />
            <span>Media</span>
          </button>
          <button className="tool-button" type="button" onClick={() => setIsPlaying((value) => !value)} aria-label={isPlaying ? "Pause preview" : "Play preview"}>
            {isPlaying ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        <dl className="media-meta">
          <div>
            <dt>Source</dt>
            <dd>{project.media.name}</dd>
          </div>
          <div>
            <dt>GPU</dt>
            <dd>{gpu.hasWebGL2 ? `${gpu.maxTextureSize}px / ${gpu.maxTextureUnits} tex` : "WebGL2 unavailable"}</dd>
          </div>
        </dl>

        <div className="control-group media-controls">
          <label className="control-row" htmlFor="media-fit" title="Media: chooses how uploaded media is placed into the canvas before any layer receives it.">
            <span>Media fit</span>
            <select
              id="media-fit"
              aria-label="Media fit"
              value={project.media.fit ?? "cover"}
              onChange={(event) => patchMedia({ fit: event.target.value as MediaFit })}
            >
              <option value="cover">Cover</option>
              <option value="contain">Contain</option>
              <option value="stretch">Stretch</option>
            </select>
          </label>
          <RangeRow
            id="media-focus-x"
            label="Focus X"
            value={Number(project.media.focusX ?? 0.5)}
            min={0}
            max={1}
            step={0.01}
            title="Media: shifts the fitted source horizontally before the layer stack samples it."
            onChange={(focusX) => patchMedia({ focusX })}
          />
          <RangeRow
            id="media-focus-y"
            label="Focus Y"
            value={Number(project.media.focusY ?? 0.5)}
            min={0}
            max={1}
            step={0.01}
            title="Media: shifts the fitted source vertically before the layer stack samples it."
            onChange={(focusY) => patchMedia({ focusY })}
          />
          <RangeRow
            id="media-zoom"
            label="Media zoom"
            value={Number(project.media.zoom ?? 1)}
            min={0.25}
            max={4}
            step={0.01}
            title="Media: scales uploaded media before it enters the layer stack."
            onChange={(zoom) => patchMedia({ zoom })}
          />
          <RangeRow
            id="media-playback-rate"
            label="Video speed"
            value={Number(project.media.playbackRate ?? 1)}
            min={0}
            max={2}
            step={0.01}
            title="Media: scales uploaded video playback and deterministic export sampling; set to 0 to hold the current video frame."
            onChange={handleMediaPlaybackRate}
          />
        </div>

        <div className="module-grid" aria-label="Add transform">
          {modules.map((transform) => (
            <button
              key={transform.id}
              className="module-button"
              type="button"
              onClick={() => handleAddLayer(transform.id)}
              aria-label={`Add ${transform.label}`}
              title={`${transform.label} from ${transform.sourceRepo}`}
            >
              <Plus size={14} />
              <span>{transform.label}</span>
            </button>
          ))}
        </div>

        <div className="layer-tools">
          <button className="icon-button" type="button" aria-label="Move selected layer up" onClick={() => handleMoveLayer(-1)}>
            <ArrowUp size={16} />
          </button>
          <button className="icon-button" type="button" aria-label="Move selected layer down" onClick={() => handleMoveLayer(1)}>
            <ArrowDown size={16} />
          </button>
          <button className="icon-button danger" type="button" aria-label="Delete selected layer" onClick={handleDeleteLayer}>
            <Trash2 size={16} />
          </button>
        </div>

        <div className="layer-list">
          {project.layers.map((layer, index) => {
            const transform = modules.find((candidate) => candidate.id === layer.moduleId);
            const flowLabel = layerFlowLabel(index, project.layers.length);
            return (
              <button
                key={layer.id}
                type="button"
                className={`layer-row ${layer.id === selectedLayer?.id ? "selected" : ""}`}
                onClick={() => setSelectedLayerId(layer.id)}
                title={layerFlowTitle(index, project.layers.length)}
              >
                <span className="layer-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="layer-name">{transform?.label ?? layer.moduleId}</span>
                <span className="layer-mode">{layer.blendMode}</span>
                <span className="layer-flow">{flowLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="preview-pane" aria-label="Live preview">
        <div className="preview-toolbar">
          <div>
            <span className="metric">{project.canvas.width}x{project.canvas.height}</span>
            <span className="metric">scale {project.canvas.previewScale.toFixed(2)}</span>
            <span className="metric">cost {budget.totalCost}</span>
          </div>
          <button className="icon-button" type="button" onClick={() => renderOnce(createPreviewRenderTime({ nowMs: performance.now(), durationSec: project.exportSettings.duration }))} aria-label="Refresh preview">
            <RefreshCw size={16} />
          </button>
        </div>
        <div className="canvas-stage">
          <canvas ref={canvasRef} aria-label="Shader Studio preview canvas" />
        </div>
        <div className="warning-strip" aria-live="polite">
          {budget.warnings.length ? (
            budget.warnings.slice(0, 3).map((warning) => (
              <span key={warning}>
                <AlertTriangle size={14} />
                {warning}
              </span>
            ))
          ) : (
            <span>preview nominal</span>
          )}
        </div>
      </section>

      <section className="studio-pane right-pane" aria-label="Parameters and export">
        <div className="section-head">
          <h2>{selectedModule?.label ?? "Layer"}</h2>
          <button className="icon-button" type="button" onClick={randomizeSelected} aria-label="Randomize selected layer">
            <RefreshCw size={16} />
          </button>
        </div>

        {selectedLayer?.moduleId === "particular-drift" && (
          <button className="tool-button wide" type="button" onClick={captureSelectedSnapshot}>
            <Camera size={16} />
            <span>Capture Snapshot</span>
          </button>
        )}

        {selectedLayer && (
          <div className="control-group">
            <ToggleRow
              label="Enabled"
              checked={selectedLayer.enabled}
              onChange={(enabled) => patchSelectedLayer({ enabled })}
            />
            <RangeRow
              id="layer-opacity"
              label="Opacity"
              value={selectedLayer.opacity}
              min={0}
              max={1}
              step={0.01}
              title="Layer: changes how strongly this layer composites into the stack."
              onChange={(opacity) => patchSelectedLayer({ opacity })}
            />
            <label className="control-row" htmlFor="blend-mode" title="Layer: changes how this layer mathematically combines with the previous output.">
              <span>Blend mode</span>
              <select
                id="blend-mode"
                aria-label="Blend mode"
                value={selectedLayer.blendMode}
                onChange={(event) => patchSelectedLayer({ blendMode: event.target.value as BlendMode })}
              >
                {blendModes.map((mode) => (
                  <option key={mode.value} value={mode.value}>{mode.label}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="control-group parameter-scroll">
          {selectedModule && (Object.keys(paramGroupLabels) as Array<keyof typeof paramGroupLabels>).map((group) => {
            const params = selectedModule.params.filter((param) => param.group === group);
            if (!params.length) return null;
            return (
              <div className="param-section" key={group}>
                <h3>{paramGroupLabels[group]}</h3>
                {params.map((param) => (
                  <ParamControl
                    key={param.key}
                    param={param}
                    value={selectedLayer?.params[param.key] ?? param.defaultValue}
                    onChange={(value) => updateParam(param, value)}
                  />
                ))}
              </div>
            );
          })}
        </div>

        <div className="control-group">
          <label className="control-row" htmlFor="aspect-preset" title="Canvas: changes the preview aspect ratio.">
            <span>Aspect</span>
            <select
              id="aspect-preset"
              value={project.canvas.aspect}
              onChange={(event) => handleAspectChange(event.target.value as AspectPreset)}
            >
              {aspectOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <NumberRow label="Canvas W" value={project.canvas.width} min={256} max={3840} step={2} onChange={(value) => handleCanvasSize("width", value)} />
          <NumberRow label="Canvas H" value={project.canvas.height} min={256} max={3840} step={2} onChange={(value) => handleCanvasSize("height", value)} />
          <label className="control-row" htmlFor="canvas-scale" title="Canvas: scales the current media-matched canvas dimensions for preview composition. Export size stays independent.">
            <span>Canvas scale</span>
            <select
              id="canvas-scale"
              aria-label="Canvas scale"
              value={canvasScale}
              onChange={(event) => handleCanvasScale(event.target.value)}
            >
              {canvasScaleOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <RangeRow
            id="preview-scale"
            label="Preview scale"
            value={project.canvas.previewScale}
            min={0.25}
            max={1}
            step={0.05}
            title="Canvas: lowers live preview resolution while preserving export dimensions."
            onChange={(previewScale) => setProject((current) => ({ ...current, canvas: { ...current.canvas, previewScale } }))}
          />
        </div>

        <div className="control-group">
          <label className="control-row" htmlFor="export-format" title="Export: sets the next file format. MP4 is intentionally not listed as a reliable v1 target.">
            <span>Format</span>
            <select
              id="export-format"
              value={project.exportSettings.format}
              onChange={(event) => setProject((current) => ({
                ...current,
                exportSettings: { ...current.exportSettings, format: event.target.value as ExportFormatId },
              }))}
            >
              {exportFormats.map((format) => (
                <option key={format.id} value={format.id}>{format.label}</option>
              ))}
            </select>
          </label>
          <div className="export-size-head">
            <span>Dimensions</span>
            <button
              className={`aspect-lock-button ${exportAspectRatio !== null ? "locked" : ""}`}
              type="button"
              aria-label={exportAspectRatio !== null ? "Unlock export aspect ratio" : "Lock export aspect ratio"}
              aria-pressed={exportAspectRatio !== null}
              title={exportAspectRatio !== null
                ? "Export aspect ratio locked. Width and height resize proportionally."
                : "Export aspect ratio unlocked. Width and height can be edited independently."}
              onClick={toggleExportAspectLock}
            >
              {exportAspectRatio !== null ? <Lock size={14} /> : <LockOpen size={14} />}
              <span>{exportAspectRatio !== null ? "Locked" : "Unlocked"}</span>
            </button>
          </div>
          <NumberRow label="Export W" value={project.exportSettings.width} min={minExportDimension} max={maxExportDimension} step={1} onChange={(value) => handleExportSize("width", value)} />
          <NumberRow label="Export H" value={project.exportSettings.height} min={minExportDimension} max={maxExportDimension} step={1} onChange={(value) => handleExportSize("height", value)} />
          {isAnimatedExportFormat(project.exportSettings.format) ? (
            <>
              <NumberRow label="Loop seconds" value={project.exportSettings.duration} min={1} max={20} step={1} onChange={(value) => setProject((current) => ({ ...current, exportSettings: { ...current.exportSettings, duration: value } }))} />
              <label className="control-row" htmlFor="export-fps" title="Export: frames per second for animated output.">
                <span>Frame rate</span>
                <select
                  id="export-fps"
                  value={project.exportSettings.fps}
                  onChange={(event) => setProject((current) => ({
                    ...current,
                    exportSettings: { ...current.exportSettings, fps: Number(event.target.value) as 24 | 30 | 60 },
                  }))}
                >
                  <option value={24}>24 fps</option>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </label>
            </>
          ) : null}
        </div>

        <div className="export-grid">
          <button className="tool-button" type="button" disabled={isExporting} onClick={() => exportImage("png")} aria-label="Export PNG">
            <Camera size={16} />
            <span>PNG</span>
          </button>
          <button className="tool-button" type="button" disabled={isExporting} onClick={() => exportImage("webp")} aria-label="Export WebP">
            <ImageIcon size={16} />
            <span>WebP</span>
          </button>
          <button className="tool-button" type="button" disabled={isExporting} onClick={exportWebM} aria-label="Export WebM">
            <Film size={16} />
            <span>WebM</span>
          </button>
          <button className="tool-button" type="button" disabled={isExporting} onClick={exportAnimatedGif} aria-label="Export GIF">
            <Download size={16} />
            <span>GIF</span>
          </button>
          <button className="tool-button wide" type="button" onClick={exportProjectJson} aria-label="Export project JSON">
            <Download size={16} />
            <span>JSON</span>
          </button>
          {isExporting ? (
            <button className="tool-button wide" type="button" onClick={() => exportAbortRef.current?.abort()} aria-label="Cancel video export">
              <span>Cancel video export</span>
            </button>
          ) : null}
        </div>
        <div className="status-line" role="status" aria-live="polite">{exportStatus}</div>
      </section>
    </main>
  );
}

function ParamControl({
  param,
  value,
  onChange,
}: {
  param: ParamDefinition;
  value: unknown;
  onChange: (value: string) => void;
}) {
  const id = `param-${param.key}`;
  if (param.kind === "number") {
    return (
      <RangeRow
        id={id}
        label={param.label}
        value={Number(value)}
        min={param.min ?? 0}
        max={param.max ?? 1}
        step={param.step ?? 0.01}
        title={param.tooltip}
        onChange={(next) => onChange(String(next))}
      />
    );
  }

  if (param.kind === "color") {
    const isTransparent = String(value).toLowerCase() === "transparent";
    return (
      <>
        <label className="control-row" htmlFor={id} title={param.tooltip}>
          <span>{param.label}</span>
          <input
            id={id}
            type="color"
            value={colorInputValue(value, param.defaultValue)}
            disabled={isTransparent}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
        <ToggleRow
          id={`${id}-transparent`}
          label={`${param.label} transparent`}
          checked={isTransparent}
          title={`${param.tooltip} Select transparent to make this shader color contribute zero alpha.`}
          onChange={(checked) => onChange(checked ? "transparent" : String(param.defaultValue))}
        />
      </>
    );
  }

  if (param.kind === "select") {
    return (
      <label className="control-row" htmlFor={id} title={param.tooltip}>
        <span>{param.label}</span>
        <select id={id} value={String(value)} onChange={(event) => onChange(event.target.value)}>
          {param.options?.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
    );
  }

  if (param.kind === "boolean") {
    return (
      <ToggleRow
        id={id}
        label={param.label}
        checked={value === true || value === "true"}
        title={param.tooltip}
        onChange={(checked) => onChange(String(checked))}
      />
    );
  }

  return (
    <label className="control-row" htmlFor={id} title={param.tooltip}>
      <span>{param.label}</span>
      <input id={id} type="text" value={String(value)} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function ToggleRow({
  id,
  label,
  checked,
  title,
  onChange,
}: {
  id?: string;
  label: string;
  checked: boolean;
  title?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="control-row" htmlFor={id} title={title}>
      <span>{label}</span>
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function RangeRow({
  id,
  label,
  value,
  min,
  max,
  step,
  title,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  title: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="control-row stacked" htmlFor={id} title={title}>
      <span>
        {label}
        <b>{Number(value).toFixed(step >= 1 ? 0 : 2)}</b>
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={Number(value)}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function NumberRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const id = `number-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <label className="control-row" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function download(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function waitForExportFrame(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timeout);
      reject(new DOMException("Video export cancelled", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function stopMediaRecorder(recorder: MediaRecorder) {
  if (recorder.state === "inactive") return Promise.resolve();
  return new Promise<void>((resolve) => {
    const finish = () => resolve();
    recorder.addEventListener("stop", finish, { once: true });
    recorder.addEventListener("error", finish, { once: true });
    recorder.stop();
  });
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Video export cancelled", "AbortError");
}

function exportPercent(frame: number, frameCount: number) {
  return Math.round(((frame + 1) / frameCount) * 100);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown browser error";
}

function safeExportDimension(value: number) {
  return normalizeExportDimension(value) ?? minExportDimension;
}

function safeMediaPlaybackRate(value: unknown) {
  const rate = Number(value);
  return Number.isFinite(rate) ? Math.max(0, Math.min(2, rate)) : 1;
}

function colorInputValue(value: unknown, fallback: unknown) {
  const candidate = String(value);
  if (/^#[0-9a-f]{6}$/i.test(candidate)) return candidate;
  const fallbackCandidate = String(fallback);
  if (/^#[0-9a-f]{6}$/i.test(fallbackCandidate)) return fallbackCandidate;
  return "#000000";
}

function layerFlowLabel(index: number, layerCount: number) {
  if (index === 0) return "media -> layer";
  if (index === layerCount - 1) return "prev -> output";
  return "prev -> next";
}

function layerFlowTitle(index: number, layerCount: number) {
  if (index === 0 && layerCount === 1) return "This layer receives the uploaded media or generated base and sends its result to final output.";
  if (index === 0) return "This layer receives the uploaded media or generated base and sends its result to the next layer.";
  if (index === layerCount - 1) return "This layer receives the previous layer output and sends its result to final output.";
  return "This layer receives the previous layer output and sends its result to the next layer.";
}

function defaultInsertIndexForModule(moduleId: string, layers: LayerConfig[]) {
  if (!upstreamModuleIds.has(moduleId)) return layers.length;
  const firstEffectIndex = layers.findIndex((layer) => !upstreamModuleIds.has(layer.moduleId));
  return firstEffectIndex === -1 ? layers.length : firstEffectIndex;
}

function videoElementFromMedia(media: MediaSourceState) {
  return media.kind === "video" && media.element instanceof HTMLVideoElement ? media.element : null;
}

function syncVideoPlayback(media: MediaSourceState, isPlaying: boolean, playbackRate?: number) {
  const video = videoElementFromMedia(media);
  if (!video) return;
  const safeRate = safeMediaPlaybackRate(playbackRate);
  video.playbackRate = safeRate > 0 ? safeRate : 1;
  if (safeRate === 0) {
    video.pause();
    return;
  }
  if (isPlaying) {
    void video.play().catch(() => undefined);
  } else {
    video.pause();
  }
}

function restoreVideoAfterDeterministicRender(
  currentMedia: MediaSourceState,
  exportVideo: HTMLVideoElement | null,
  shouldResume: boolean,
  previousTime?: number,
) {
  if (!exportVideo || videoElementFromMedia(currentMedia) !== exportVideo) return;
  if (previousTime !== undefined && Number.isFinite(previousTime)) {
    try {
      const maxTime = Number.isFinite(exportVideo.duration) && exportVideo.duration > 0
        ? Math.max(0, exportVideo.duration - 0.001)
        : previousTime;
      exportVideo.currentTime = Math.min(Math.max(0, previousTime), maxTime);
    } catch {
      // Best effort: preview playback should recover even when browsers reject a seek.
    }
  }
  if (shouldResume) {
    void exportVideo.play().catch(() => undefined);
  }
}

async function seekVideoForRender(media: MediaSourceState, mediaTimeSec: number): Promise<boolean> {
  const video = videoElementFromMedia(media);
  if (!video) return false;
  if (!Number.isFinite(video.duration) || video.duration <= 0) return false;
  const target = Math.min(video.duration - 0.001, Math.max(0, mediaTimeSec % video.duration));
  if (Math.abs(video.currentTime - target) < 0.025) return true;

  return await new Promise<boolean>((resolve) => {
    let settled = false;
    let timeout: number | undefined;
    const controller = new AbortController();
    const finish = (didSeek: boolean) => {
      if (settled) return;
      settled = true;
      if (timeout !== undefined) window.clearTimeout(timeout);
      controller.abort();
      resolve(didSeek);
    };
    const onSeeked = () => finish(true);
    const onError = () => finish(false);

    try {
      timeout = window.setTimeout(() => finish(false), videoSeekTimeoutMs);
      video.addEventListener("seeked", onSeeked, { once: true, signal: controller.signal });
      video.addEventListener("error", onError, { once: true, signal: controller.signal });
      video.addEventListener("abort", onError, { once: true, signal: controller.signal });
      video.currentTime = target;
    } catch {
      finish(false);
    }
  });
}

type VideoEncoderConfigLike = {
  codec: string;
  width: number;
  height: number;
  bitrate: number;
  framerate: number;
};

type EncodedVideoChunkLike = {
  byteLength: number;
  timestamp: number;
  type: "key" | "delta";
  copyTo(destination: Uint8Array): void;
};

type VideoEncoderLike = {
  encodeQueueSize: number;
  configure(config: VideoEncoderConfigLike): void;
  encode(frame: VideoFrameLike, options?: { keyFrame?: boolean }): void;
  flush(): Promise<void>;
  close(): void;
};

type VideoFrameLike = {
  close(): void;
};

type WebCodecsRuntime = {
  VideoEncoder: {
    new (init: {
      output: (chunk: EncodedVideoChunkLike) => void;
      error: (error: Error) => void;
    }): VideoEncoderLike;
    isConfigSupported(config: VideoEncoderConfigLike): Promise<{ supported: boolean }>;
  };
  VideoFrame: new (
    source: HTMLCanvasElement,
    init: { timestamp: number; duration: number },
  ) => VideoFrameLike;
};

function canUseWebCodecs() {
  return Boolean(getWebCodecs());
}

function getWebCodecs(): WebCodecsRuntime | null {
  const candidate = window as unknown as Partial<WebCodecsRuntime>;
  if (!candidate.VideoEncoder || !candidate.VideoFrame) return null;
  return candidate as WebCodecsRuntime;
}

async function pickEncoderConfig(width: number, height: number, fps: number) {
  const codecs = getWebCodecs();
  if (!codecs) return null;
  const candidates: { codec: string; codecId: "V_VP8" | "V_VP9" }[] = [
    { codec: "vp09.00.10.08", codecId: "V_VP9" },
    { codec: "vp8", codecId: "V_VP8" },
  ];

  for (const candidate of candidates) {
    const config = {
      codec: candidate.codec,
      width,
      height,
      bitrate: bitrateFor(width, height, fps),
      framerate: fps,
    };
    try {
      const support = await codecs.VideoEncoder.isConfigSupported(config);
      if (support.supported) return { config, codecId: candidate.codecId };
    } catch {
      // Try the next candidate.
    }
  }

  return null;
}

function bitrateFor(width: number, height: number, fps: number) {
  const pixels = width * height;
  const base = pixels >= 1920 * 1080 ? 9_000_000 : pixels >= 1280 * 720 ? 6_000_000 : 3_500_000;
  return fps >= 60 ? Math.round(base * 1.4) : base;
}
