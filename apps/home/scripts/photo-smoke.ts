// Runs lib/photos inside the built image (apps/home/scripts/image-smoke.sh
// copies this file and lib/photos/index.ts, as photos.ts, into one directory
// of the container): it links the image's own sharp, with its native libvips
// binaries, next to photos.ts, then re-encodes a tiny fixture, a 3 x 2 JPEG
// with EXIF orientation 6 and a GPS directory, and checks the result is a
// 256 x 256 WebP with no metadata. Prints one line on success; throws
// otherwise. `bun --bun --no-install <dir>/photo-smoke.ts`.
import {mkdirSync, symlinkSync} from 'node:fs';
import path from 'node:path';

/** The standalone server's directory in the image. */
const APP = '/app/apps/home';

/**
 * The sharp the image holds. Until a route imports lib/photos (#307) it is
 * there as Next's own dependency; Next then also links it under
 * `.next/node_modules`. Either way it is the one sharp of bun.lock.
 */
function imageSharp(): string {
  const next = path.dirname(Bun.resolveSync('next/package.json', APP));
  return path.dirname(Bun.resolveSync('sharp/package.json', next));
}

async function main() {
  const here = import.meta.dir;
  mkdirSync(path.join(here, 'node_modules'), {recursive: true});
  symlinkSync(imageSharp(), path.join(here, 'node_modules', 'sharp'));

  const {default: sharp} = await import('sharp');
  const photos = await import(path.join(here, 'photos.ts'));

  const fixture = await sharp({
    create: {width: 3, height: 2, channels: 3, background: '#c00'},
  })
    .withMetadata({orientation: 6})
    .withExifMerge({IFD3: {GPSLatitudeRef: 'N', GPSLatitude: '1/1 0/1 0/1'}})
    .jpeg()
    .toBuffer();
  const photo: Uint8Array = await photos.encodePhoto(fixture);
  const meta = await sharp(photo).metadata();
  const problems = [
    meta.format !== 'webp' && `format ${meta.format}`,
    (meta.width !== 256 || meta.height !== 256) &&
      `size ${meta.width} x ${meta.height}`,
    meta.exif && 'EXIF kept',
    meta.icc && 'ICC profile kept',
    meta.xmp && 'XMP kept',
  ].filter(Boolean);
  if (problems.length > 0)
    throw new Error(`photo smoke failed: ${problems.join(', ')}`);
  console.log(
    `photo ok: sharp ${sharp.versions.sharp}, libvips ${sharp.versions.vips}, 256 x 256 WebP without metadata`,
  );
}

await main();
