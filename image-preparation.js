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
// HD images: up to 4000px on the long edge (never enlarged), high JPEG quality,
// stepping quality then size down only if needed to stay under Cloudinary's 10 MB limit.
export const HD_LONG_EDGE = 4000;
export const HD_MAX_BYTES = 9.5 * 1024 * 1024;
export async function compressHdImage(file, { decode = createImageBitmap, makeCanvas = () => document.createElement('canvas') } = {}) {
  const image = await decode(file);
  try {
    const canvas = makeCanvas();
    const context = canvas.getContext('2d');
    if (!context || !image.width || !image.height) throw new Error('Could not read this image.');
    const longEdge = Math.max(image.width, image.height);
    let edge = Math.min(HD_LONG_EDGE, longEdge);
    const minimumEdge = Math.min(edge, 2500);
    while (true) {
      const scale = Math.min(1, edge / longEdge);
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(halvedSource(image, canvas.width, makeCanvas), 0, 0, canvas.width, canvas.height);
      for (const quality of [.95, .92, .88, .84, .8]) {
        const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not compress this image.')), 'image/jpeg', quality));
        if (blob.size <= HD_MAX_BYTES) return blob;
      }
      if (edge <= minimumEdge) break;
      edge = Math.max(minimumEdge, Math.floor(edge * .9));
    }
    throw new Error('Could not compress this image to under 10 MB.');
  } finally { image.close(); }
}
