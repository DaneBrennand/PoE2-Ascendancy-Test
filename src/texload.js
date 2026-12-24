// Off-main-thread texture loading. THREE.TextureLoader hands an <img> to texImage2D, and Chrome decodes it there, on
// the main thread, at the first draw that samples it (~2-3 s for the ~50 2K webps, all inside the first warm-up
// render). Here every file is fetched + decoded by createImageBitmap on the browser's decoder threads while the rest
// of the load runs, and uploaded (initTexture: texture storage + mips) as soon as it is decoded - the warm-up renders
// find every texture resident. Pixels are identical: the vertical flip a TextureLoader texture gets from UNPACK_FLIP_Y
// is baked into the bitmap (imageOrientation), alpha stays straight, and linear data skips colour conversion.
//   bitmapTexture(url, { flipY, premultiply, srgb })  -> THREE.Texture (image arrives later, like TextureLoader.load)
//   texturesSettled()                                 -> resolves once every requested texture is decoded (or failed)
//   setTextureUploader(renderer)                      -> decoded textures are uploaded right away from then on
import { MOBILE } from './platform.js';
import * as THREE from 'three';
const pending = new Set(); let uploader = null; const ready = [];
export function setTextureUploader(r) { uploader = r; for (const t of ready.splice(0)) r.initTexture(t); }
export function texturesSettled() { return Promise.all([...pending]); }
export function bitmapTexture(url, o = {}) {
  const t = new THREE.Texture(); t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (typeof createImageBitmap === 'undefined') { new THREE.TextureLoader().load(url, (tl) => { t.image = tl.image; t.flipY = !!o.flipY; t.premultiplyAlpha = !!o.premultiply; t.needsUpdate = true; }); return t; }
  t.flipY = false;   // (orientation is baked into the bitmap; UNPACK_FLIP_Y does not apply to ImageBitmaps)
  const opt = { premultiplyAlpha: o.premultiply ? 'premultiply' : 'none', colorSpaceConversion: o.srgb ? 'default' : 'none' };
  if (o.flipY) opt.imageOrientation = 'flipY';
  const p = fetch(url).then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.blob(); }).then((b) => createImageBitmap(b, opt))
    // (phone build) textures over 1024 px are halved on decode: a quarter of the memory and bandwidth on a phone GPU
    .then((bmp) => (MOBILE && Math.max(bmp.width, bmp.height) > 1024 && !o.full ? createImageBitmap(bmp, { resizeWidth: bmp.width >> 1, resizeHeight: bmp.height >> 1, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then((h) => { bmp.close(); return h; }) : bmp)).then((bmp) => {
    t.image = bmp; t.needsUpdate = true;
    if (uploader) uploader.initTexture(t); else ready.push(t);
  }).catch((e) => console.warn('texture failed', url, e)).finally(() => pending.delete(p));
  pending.add(p); return t;
}
