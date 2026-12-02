// Recorta as margens vazias dos logos (fundo branco ou transparente) para todos ficarem
// do mesmo tamanho visual nos cartões. Uso: node scripts/normalizar-logos.mjs
// Os originais continuam na pasta Imagens/ da raiz do repositório.
import sharp from 'sharp';
sharp.cache(false);
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

for (const dir of ['src/assets/parceiros', 'src/assets/apoio']) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    const img = sharp(p);
    const meta = await img.metadata();
    const { data } = await sharp(p).ensureAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    const [r, g, b, a] = data;
    const out = await sharp(p).trim({ background: a < 10 ? { r: 0, g: 0, b: 0, alpha: 0 } : { r, g, b, alpha: 1 }, threshold: 24 }).toBuffer({ resolveWithObject: true });
    writeFileSync(p, out.data);
    console.log(f.padEnd(26), `${meta.width}x${meta.height} -> ${out.info.width}x${out.info.height}`, a < 10 ? 'transparente' : `fundo rgb(${r},${g},${b})`);
  }
}
