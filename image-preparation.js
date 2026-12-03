// The original stays in the browser. Only this resized JPEG is uploaded.
export async function compressImage(file, { decode = createImageBitmap, makeCanvas = () => document.createElement('canvas') } = {}) {
  const image = await decode(file);
  try {
    const canvas = makeCanvas();
    const context = canvas.getContext('2d');
    if (!context || !image.width || !image.height) throw new Error('Could not read this image.');
    let edge = Math.min(1000, Math.max(image.width, image.height));
    while (edge >= 1) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [.8, .7, .6, .5]) {
        const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not compress this image.')), 'image/jpeg', quality));
        if (blob.size <= 200 * 1024) return blob;
      }
      if (edge <= 256) break;
      edge = Math.max(256, Math.floor(edge * .8));
    }
    throw new Error('Could not compress this image to a small enough size.');
  } finally { image.close(); }
}

// Big reductions in one step alias fine detail; halve repeatedly until within 2x of the target first.
function halvedSource(image, targetWidth, makeCanvas) {
  let source = image, width = image.width, height = image.height;
  while (width / 2 >= targetWidth) {
    const step = makeCanvas();
    width = Math.round(width / 2); height = Math.round(height / 2);
    step.width = width; step.height = height;
    const context = step.getContext('2d');
    context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, width, height);
    source = step;
  }
  return source;
}
// HD images: capped at 25 megapixels in total (never enlarged), so panoramas keep their height
// instead of being limited by their long edge. High JPEG quality, stepping quality then size down
// only if needed to stay under Cloudinary's 10 MB file limit.
export const HD_MAX_PIXELS = 25_000_000; // Cloudinary free-plan megapixel limit
export const HD_MIN_PIXELS = 12_000_000;
export const HD_MAX_BYTES = 9.5 * 1024 * 1024;
export function hdSize(width, height, maxPixels = HD_MAX_PIXELS) {
  const scale = Math.min(1, Math.sqrt(maxPixels / (width * height)));
  let w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  while (w * h > maxPixels) { if (w >= h) w--; else h--; } // rounding must never go over the cap
  return { width: w, height: h };
}
export async function compressHdImage(file, { decode = createImageBitmap, makeCanvas = () => document.createElement('canvas') } = {}) {
  const image = await decode(file);
  try {
    const canvas = makeCanvas();
    const context = canvas.getContext('2d');
    if (!context || !image.width || !image.height) throw new Error('Could not read this image.');
    let pixels = Math.min(HD_MAX_PIXELS, image.width * image.height);
    const minimumPixels = Math.min(pixels, HD_MIN_PIXELS);
    while (true) {
      const size = hdSize(image.width, image.height, pixels);
      canvas.width = size.width; canvas.height = size.height;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(halvedSource(image, canvas.width, makeCanvas), 0, 0, canvas.width, canvas.height);
      for (const quality of [.95, .92, .88, .84, .8]) {
        const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not compress this image.')), 'image/jpeg', quality));
        if (blob.size <= HD_MAX_BYTES) return blob;
      }
      if (pixels <= minimumPixels) break;
      pixels = Math.max(minimumPixels, Math.floor(pixels * .81)); // about 10% less on each side
    }
    throw new Error('Could not compress this image to under 10 MB.');
  } finally { image.close(); }
}
