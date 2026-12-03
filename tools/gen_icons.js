// Generates the PWA icons with no external dependencies: a tiny PNG encoder
// (zlib is built into Node) that rasterises the brand mark — an amber diamond
// ring with a cyan core on the Retro '82 navy — at the sizes the manifest wants.
// Run with `node tools/gen_icons.js`. Output under icons/ is committed.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const OUT = path.join(__dirname, "..", "icons");

// ---- minimal PNG encoder --------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePNG(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0; // filter: none
    rgba.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

// ---- the mark -------------------------------------------------------------
const NAVY = [5, 24, 46];      // #05182e
const AMBER = [250, 169, 104]; // #faa968
const CYAN = [140, 191, 184];  // #8cbfb8

function draw(size, opts) {
  const rgba = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  const R = size * opts.ring;        // outer diamond radius (L1)
  const th = size * opts.thick;      // ring thickness
  const core = size * opts.core;     // centre dot radius
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let col = NAVY;
      const d = Math.abs(x - c) + Math.abs(y - c);
      if (d <= core) col = CYAN;
      else if (d <= R && d >= R - th) col = AMBER;
      rgba[i] = col[0]; rgba[i + 1] = col[1]; rgba[i + 2] = col[2]; rgba[i + 3] = 255;
    }
  }
  return encodePNG(size, size, rgba);
}

fs.mkdirSync(OUT, { recursive: true });
const jobs = [
  ["icon-192.png", 192, { ring: 0.34, thick: 0.055, core: 0.085 }],
  ["icon-512.png", 512, { ring: 0.34, thick: 0.055, core: 0.085 }],
  // maskable: same mark, pulled into the safe zone with full-bleed navy
  ["icon-maskable-512.png", 512, { ring: 0.26, thick: 0.045, core: 0.07 }],
];
for (const [name, size, o] of jobs) {
  fs.writeFileSync(path.join(OUT, name), draw(size, o));
  console.log("wrote icons/" + name, size + "x" + size);
}
