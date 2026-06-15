export interface EncodedFrame {
  data: Uint8Array;
  timestampMs: number;
  key: boolean;
}

interface MuxOptions {
  codecId: "V_VP8" | "V_VP9";
  width: number;
  height: number;
  durationMs: number;
  frames: EncodedFrame[];
}

function concat(arrays: Uint8Array[]) {
  const total = arrays.reduce((sum, array) => sum + array.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const array of arrays) {
    out.set(array, offset);
    offset += array.length;
  }
  return out;
}

function idBytes(id: number) {
  const bytes: number[] = [];
  let value = id;
  while (value > 0) {
    bytes.unshift(value & 0xff);
    value = Math.floor(value / 256);
  }
  return new Uint8Array(bytes);
}

function sizeBytes(size: number) {
  if (size < 0x7f) return new Uint8Array([0x80 | size]);
  if (size < 0x3fff) return new Uint8Array([0x40 | (size >> 8), size & 0xff]);
  if (size < 0x1fffff) return new Uint8Array([0x20 | (size >> 16), (size >> 8) & 0xff, size & 0xff]);
  if (size < 0x0fffffff) {
    return new Uint8Array([0x10 | (size >> 24), (size >> 16) & 0xff, (size >> 8) & 0xff, size & 0xff]);
  }
  const high = Math.floor(size / 0x100000000);
  return new Uint8Array([0x08 | high, (size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff]);
}

function element(id: number, payload: Uint8Array) {
  return concat([idBytes(id), sizeBytes(payload.length), payload]);
}

function uintPayload(value: number) {
  const bytes: number[] = [];
  let next = value;
  do {
    bytes.unshift(next & 0xff);
    next = Math.floor(next / 256);
  } while (next > 0);
  return new Uint8Array(bytes);
}

function stringPayload(value: string) {
  const out = new Uint8Array(value.length);
  for (let index = 0; index < value.length; index += 1) {
    out[index] = value.charCodeAt(index) & 0x7f;
  }
  return out;
}

function float64Payload(value: number) {
  const buffer = new ArrayBuffer(8);
  new DataView(buffer).setFloat64(0, value, false);
  return new Uint8Array(buffer);
}

export function muxWebM(options: MuxOptions) {
  const header = element(
    0x1a45dfa3,
    concat([
      element(0x4286, uintPayload(1)),
      element(0x42f7, uintPayload(1)),
      element(0x42f2, uintPayload(4)),
      element(0x42f3, uintPayload(8)),
      element(0x4282, stringPayload("webm")),
      element(0x4287, uintPayload(2)),
      element(0x4285, uintPayload(2)),
    ]),
  );

  const info = element(
    0x1549a966,
    concat([
      element(0x2ad7b1, uintPayload(1_000_000)),
      element(0x4489, float64Payload(options.durationMs)),
      element(0x4d80, stringPayload("shader-studio")),
      element(0x5741, stringPayload("shader-studio")),
    ]),
  );

  const tracks = element(
    0x1654ae6b,
    element(
      0xae,
      concat([
        element(0xd7, uintPayload(1)),
        element(0x73c5, uintPayload(1)),
        element(0x83, uintPayload(1)),
        element(0x9c, uintPayload(0)),
        element(0x86, stringPayload(options.codecId)),
        element(0xe0, concat([element(0xb0, uintPayload(options.width)), element(0xba, uintPayload(options.height))])),
      ]),
    ),
  );

  const clusters: Uint8Array[] = [];
  let blocks: Uint8Array[] = [];
  let clusterTimecode = 0;

  function flushCluster() {
    if (!blocks.length) return;
    clusters.push(element(0x1f43b675, concat([element(0xe7, uintPayload(clusterTimecode)), ...blocks])));
    blocks = [];
  }

  for (const frame of options.frames) {
    const timecode = Math.round(frame.timestampMs);
    if (!blocks.length) clusterTimecode = timecode;
    else if (timecode - clusterTimecode > 1000 || (frame.key && timecode !== clusterTimecode)) {
      flushCluster();
      clusterTimecode = timecode;
    }

    const relative = timecode - clusterTimecode;
    const head = new Uint8Array(4);
    head[0] = 0x81;
    head[1] = (relative >> 8) & 0xff;
    head[2] = relative & 0xff;
    head[3] = frame.key ? 0x80 : 0x00;
    blocks.push(element(0xa3, concat([head, frame.data])));
  }
  flushCluster();

  const segment = element(0x18538067, concat([info, tracks, ...clusters]));
  return concat([header, segment]);
}
