import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodePng, encodePng } from "./png.ts";

// A hand-built PNG with every row filter, so the decoder's unfiltering is checked against known pixels.
function crc32(bytes: Buffer): number {
  let c = ~0;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Encodes RGB rows, row y with filter y % 5. */
function filteredPng(width: number, rows: number[][]): Buffer {
  const bpp = 3;
  const raw: number[] = [];
  rows.forEach((row, y) => {
    const filter = y % 5;
    raw.push(filter);
    const up = rows[y - 1] ?? new Array(row.length).fill(0);
    row.forEach((x, i) => {
      const a = i >= bpp ? (row[i - bpp] ?? 0) : 0;
      const b = up[i] ?? 0;
      const c = i >= bpp ? (up[i - bpp] ?? 0) : 0;
      const predictor = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter] ?? 0;
      raw.push((x - predictor) & 0xff);
    });
  });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(rows.length, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.from(raw))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("decodePng", () => {
  it("undoes all five row filters of an RGB image", () => {
    const rows = Array.from({ length: 6 }, (_, y) =>
      Array.from({ length: 4 * 3 }, (_, i) => (y * 37 + i * 53 + ((i * y) % 7) * 29) & 0xff),
    );
    const image = decodePng(filteredPng(4, rows));
    expect([image.width, image.height]).toEqual([4, 6]);
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 4; x++) {
        const at = (y * 4 + x) * 4;
        expect([...image.data.subarray(at, at + 4)]).toEqual([
          rows[y]?.[x * 3],
          rows[y]?.[x * 3 + 1],
          rows[y]?.[x * 3 + 2],
          255,
        ]);
      }
  });

  it("round-trips its own RGBA encoding", () => {
    const data = new Uint8Array(3 * 2 * 4).map((_, i) => (i * 41) & 0xff);
    const image = decodePng(encodePng({ width: 3, height: 2, data }));
    expect([...image.data]).toEqual([...data]);
  });

  it("refuses what it does not read", () => {
    expect(() => decodePng(Buffer.from("not a png"))).toThrow(/PNG/);
  });
});
