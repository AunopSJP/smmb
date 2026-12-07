// ตัดภาพบริเวณที่ต้องการดู: node visual/crop.mjs in.png out.png x y w h [scale]
import { PNG } from 'pngjs'; import { readFileSync, writeFileSync } from 'node:fs';
const [i, o, x, y, w, h, sc = 4] = process.argv.slice(2); const [X, Y, W, H, S] = [x, y, w, h, sc].map(Number);
const A = PNG.sync.read(readFileSync(i)); const B = new PNG({ width: W * S, height: H * S });
for (let yy = 0; yy < H * S; yy++) for (let xx = 0; xx < W * S; xx++) { const s = ((Y + (yy / S | 0)) * A.width + X + (xx / S | 0)) * 4, d = (yy * B.width + xx) * 4; for (let k = 0; k < 4; k++) B.data[d + k] = A.data[s + k]; }
writeFileSync(o, PNG.sync.write(B));
