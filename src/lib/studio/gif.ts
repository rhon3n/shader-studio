function byte(value: number) {
  return value & 0xff;
}

function pushShort(out: number[], value: number) {
  out.push(byte(value), byte(value >> 8));
}

function pushString(out: number[], value: string) {
  for (let index = 0; index < value.length; index += 1) {
    out.push(value.charCodeAt(index));
  }
}

function rgb332Index(r: number, g: number, b: number) {
  return ((r >> 5) << 5) | ((g >> 5) << 2) | (b >> 6);
}

function colorTable() {
  const table: number[] = [];
  for (let index = 0; index < 256; index += 1) {
    const r = Math.round(((index >> 5) & 7) * (255 / 7));
    const g = Math.round(((index >> 2) & 7) * (255 / 7));
    const b = Math.round((index & 3) * (255 / 3));
    table.push(r, g, b);
  }
  return table;
}

function rgbaToIndices(frame: Uint8ClampedArray) {
  const indices = new Uint8Array(frame.length / 4);
  for (let source = 0, target = 0; source < frame.length; source += 4, target += 1) {
    indices[target] = rgb332Index(frame[source], frame[source + 1], frame[source + 2]);
  }
  return indices;
}

function packCodes(codes: number[], minCodeSize: number) {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  let codeSize = minCodeSize + 1;
  let nextCode = (1 << minCodeSize) + 2;

  function emit(code: number) {
    buffer |= code << bits;
    bits += codeSize;
    while (bits >= 8) {
      bytes.push(byte(buffer));
      buffer >>= 8;
      bits -= 8;
    }

    if (code === (1 << minCodeSize)) {
      codeSize = minCodeSize + 1;
      nextCode = (1 << minCodeSize) + 2;
      return;
    }

    nextCode += 1;
    if (nextCode === 1 << codeSize && codeSize < 12) {
      codeSize += 1;
    }
  }

  codes.forEach(emit);

  if (bits > 0) bytes.push(byte(buffer));
  return bytes;
}

function lzwEncode(indices: Uint8Array) {
  const minCodeSize = 8;
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const codes: number[] = [clearCode];
  const dictionary = new Map<string, number>();
  let nextCode = endCode + 1;
  let phrase = String(indices[0] ?? 0);

  for (let index = 1; index < indices.length; index += 1) {
    const current = String(indices[index]);
    const joined = `${phrase},${current}`;
    if (dictionary.has(joined)) {
      phrase = joined;
      continue;
    }

    codes.push(dictionary.get(phrase) ?? Number(phrase));
    if (nextCode < 4096) {
      dictionary.set(joined, nextCode);
      nextCode += 1;
    } else {
      codes.push(clearCode);
      dictionary.clear();
      nextCode = endCode + 1;
    }
    phrase = current;
  }

  if (phrase) codes.push(dictionary.get(phrase) ?? Number(phrase));
  codes.push(endCode);
  return packCodes(codes, minCodeSize);
}

function pushSubBlocks(out: number[], bytes: number[]) {
  for (let index = 0; index < bytes.length; index += 255) {
    const block = bytes.slice(index, index + 255);
    out.push(block.length, ...block);
  }
  out.push(0);
}

export function encodeGif(frames: Uint8ClampedArray[], width: number, height: number, fps: number) {
  const out: number[] = [];
  const delay = Math.max(2, Math.round(100 / fps));

  pushString(out, "GIF89a");
  pushShort(out, width);
  pushShort(out, height);
  out.push(0xf7, 0, 0);
  out.push(...colorTable());

  out.push(0x21, 0xff, 0x0b);
  pushString(out, "NETSCAPE2.0");
  out.push(0x03, 0x01);
  pushShort(out, 0);
  out.push(0x00);

  for (const frame of frames) {
    out.push(0x21, 0xf9, 0x04, 0x04);
    pushShort(out, delay);
    out.push(0, 0);

    out.push(0x2c);
    pushShort(out, 0);
    pushShort(out, 0);
    pushShort(out, width);
    pushShort(out, height);
    out.push(0);
    out.push(8);
    pushSubBlocks(out, lzwEncode(rgbaToIndices(frame)));
  }

  out.push(0x3b);
  return new Uint8Array(out);
}
