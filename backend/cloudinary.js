// Uploads to Cloudinary. When the account's API key and secret are set as worker secrets
// (CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET), every upload is signed, so the upload preset can be
// switched to "Signed" in Cloudinary and nobody else can upload into the account. Without them it
// falls back to the old unsigned preset.
const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');
export async function signUpload(params, secret) {
  const text = Object.keys(params).sort().map(key => `${key}=${params[key]}`).join('&') + secret;
  return hex(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)));
}
export async function uploadToCloudinary(env, file) {
  const upload = new FormData();
  upload.set('file', file);
  const params = { upload_preset: env.CLOUDINARY_UPLOAD_PRESET };
  if (env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
    params.timestamp = String(Math.floor(Date.now() / 1000));
    upload.set('api_key', env.CLOUDINARY_API_KEY);
    upload.set('signature', await signUpload(params, env.CLOUDINARY_API_SECRET));
  }
  for (const [key, value] of Object.entries(params)) upload.set(key, value);
  return fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`, { method: 'POST', body: upload });
}
