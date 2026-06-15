# Shader Studio V1.1: Module Depth and Motion Reliability

## Summary

V1.1 deepens the existing Shader Studio modules instead of adding new transform families. The priority is to make Liquid Shape visibly animate over images and videos, make preview/export timing deterministic, and make every exposed parameter honestly connected to visible renderer behavior.

## Goals

- Make Liquid Shape a convincing media-reactive transform for still images and short videos.
- Introduce a shared animation clock so preview, video playback, and exports use consistent time values.
- Deepen Lumen, ASCII, and Particular Drift without changing the overall V1 interface model.
- Group inspector controls by purpose while keeping generated labels and tooltips mandatory.
- Add focused tests for animation, parameter wiring, video sampling, and export determinism.

## Non-Goals

- Do not add Scanlines in V1.1.
- Do not build a keyframe timeline.
- Do not replace the compositor with a full multi-pass render graph unless needed for the Liquid fix.
- Do not make Particular Drift run full per-frame video edge detection; it remains snapshot-based.
- Do not add server-side processing or cloud uploads.

## Current Problem

Liquid Shape currently receives a changing shader time, but its visible behavior can feel static on uploaded video. The shader uses subtle UV displacement and blends heavily toward generated color, so the source video motion is easy to lose. Several Liquid parameters are exposed in the UI but are not fully wired into the shader, especially bloom and grain. This makes the module feel less responsive than its controls imply.

## Architecture

Add a small timing model that all render paths use:

- `previewTimeMs`: live editor clock based on animation frames.
- `mediaTimeSec`: current HTML video time when video media exists.
- `exportTimeMs`: deterministic frame time during image sequence/video export.
- `loopPhase`: normalized `0..1` value derived from export duration or preview loop duration.

The renderer should pass these values to shader modules through consistent uniforms:

- `u_time`: seconds, continuous for motion.
- `u_mediaTime`: seconds from the video element when available.
- `u_loop`: normalized loop phase.
- `u_frame`: integer-like frame index for deterministic grain/noise.

Preview and export should call the same render function with an explicit render-time object instead of passing a single loose `time` number.

## Liquid Shape

Liquid Shape becomes the main V1.1 focus.

Add or wire these parameters:

- `mode`: `viscous`, `ripple`, `glass`, `cellular`.
- `distortion`: strength of UV displacement over the input texture.
- `motion`: speed and amount of temporal movement in the liquid field.
- `mix`: balance between source media and generated liquid color.
- `edgePull`: optional luminance/edge-driven displacement so video structure affects the warp.
- `chromaticAberration`: small RGB channel offset after displacement.
- `bloom`: use the existing control to lift bright warped regions.
- `grain`: use the existing control for deterministic animated grain.

Default Liquid settings should visibly move on both still images and videos. When applied to video, the output should preserve enough source texture that video motion remains legible.

## Lumen

Lumen remains a generative source and can also behave as an effect layer.

Changes:

- Add `inputMix` so Lumen can overlay generated light over prior media instead of replacing it completely.
- Make existing modes more distinct in motion, contrast, and structure.
- Keep seed deterministic across preview/export.
- Add palette presets only if they can be expressed through the existing param contract.

## ASCII

ASCII should become more chain-friendly and less destructive by default.

Changes:

- Add transparent background support so ASCII glyphs can overlay shader/video layers.
- Add `invert` and luminance contrast controls.
- Add `sampleMode`: `brightness`, `hue`, `edge`.
- Reduce CPU cost by sampling from a lower-resolution working buffer when resolution is high.

## Particular Drift

Particular Drift remains snapshot-based in V1.1.

Changes:

- Add an explicit “capture snapshot” state for the current input frame.
- Show whether the particle source is live base media or a captured snapshot.
- Add trail/fade controls.
- Add deterministic particle seed lock.
- Make tooltips clear that it does not analyze every video frame in V1.1.

## Inspector UI

Group generated controls by purpose:

- Motion
- Shape / Field
- Color
- Composite
- Advanced

The module contract should either add a `group` field to `ParamDefinition` or derive group placement from a local map. Labels and tooltips remain required. Tooltips should mention whether a parameter affects preview motion, export output, media sampling, or only compositing.

## Performance

Keep V1 budget defaults:

- Maximum 4 active transform layers.
- Maximum 1 particle layer.
- Maximum 1 CPU/readback-heavy layer.

V1.1 should add warnings for:

- High ASCII resolution on large export sizes.
- Liquid edge-driven mode at high export scale.
- Video export when source video dimensions exceed export dimensions by a large factor.

## Export Behavior

Exports must use deterministic render timing:

- PNG/WebP use the current preview frame unless an export frame is explicitly selected later.
- WebM/GIF iterate fixed frame times from duration and FPS.
- Liquid grain and particle seeds must not flicker differently between repeated exports with the same settings.
- Video media should seek or sample consistently enough that exported animation matches preview expectations.

## Tests

Unit tests:

- Validate project serialization with the new timing/module params.
- Verify Liquid parameter definitions have tooltips and defaults.
- Verify Liquid renderer param mapping includes bloom, grain, distortion, motion, mix, edgePull, and chromaticAberration.
- Verify budget warnings for CPU/readback and high-cost export settings.

Playwright tests:

- Add a Liquid layer to a still image and verify two frames differ.
- Add a Liquid layer to a short video and verify preview pixels change while playing.
- Change Liquid mode/distortion/mix and verify the canvas updates.
- Add ASCII transparent overlay and verify the base layer remains visible.
- Capture a Particular Drift snapshot and verify particle output remains deterministic across repeated renders.

Export tests:

- Export small WebM/GIF outputs and assert nonzero size.
- Verify two deterministic exports with the same project settings have stable frame checksums where practical.
- Verify PNG/WebP still exports remain nonblank after module changes.

## Implementation Order

1. Add shared render-time object and update preview/export call sites.
2. Fix and deepen Liquid Shape shader and parameter wiring.
3. Add Liquid-focused tests and browser smoke checks.
4. Deepen Lumen input mixing.
5. Deepen ASCII overlay/sample behavior.
6. Add Particular Drift snapshot clarity and trail controls.
7. Add inspector grouping and tooltip refinements.
8. Re-run lint, unit tests, build, and Playwright canvas checks.

## Success Criteria

- Liquid Shape visibly animates on still images and short videos with default settings.
- Liquid controls all produce visible, documented changes.
- Preview and exported animation use the same timing model.
- Existing V1 module stack behavior remains intact.
- The app remains client-side and available over the existing Tailscale dev workflow.
