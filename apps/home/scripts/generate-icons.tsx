// Regenerates app/apple-icon.png (180x180) and app/favicon.ico (16, 32 and 48
// px) from the same plain mark as app/icon.svg: a lowercase "m" in near-white
// on a near-black rounded square, in the font bundled with next/og. The Apple
// icon has square corners, because iOS rounds it itself.
//
// Usage, from the repository root: bun --bun run apps/home/scripts/generate-icons.tsx
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';

import {ImageResponse} from 'next/og';

const app = join(import.meta.dir, '..', 'app');

// Renders the mark at `px` pixels square, with corners rounded by `radius`
// (a fraction of `px`), and returns the PNG bytes.
async function render(px: number, radius: number): Promise<Buffer> {
  const response = new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0a0a0a',
        color: '#fafafa',
        borderRadius: px * radius,
        fontSize: px * 0.75,
        fontWeight: 600,
        paddingBottom: px * 0.06,
      }}
    >
      m
    </div>,
    {width: px, height: px},
  );
  return Buffer.from(await response.arrayBuffer());
}

// Wraps PNG images in an ICO container (PNG-in-ICO, one directory entry each).
function ico(images: Array<{px: number; png: Buffer}>): Buffer {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({px, png}, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(px, at);
    head.writeUInt8(px, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map(({png}) => png)]);
}

async function main() {
  writeFileSync(join(app, 'apple-icon.png'), await render(180, 0));
  const images = await Promise.all(
    [16, 32, 48].map(async px => ({px, png: await render(px, 0.22)})),
  );
  writeFileSync(join(app, 'favicon.ico'), ico(images));
}

await main();
