import { publishBatch, applyPhotoChanges, deletePhotos } from './photo-management.js?v=9';
import { compressImage, compressHdImage } from './image-preparation.js?v=10';
const $ = id => document.getElementById(id);
function loadingBlock(label) {
  const d = document.createElement('div'); d.className = 'loading';
  const s = document.createElement('span'); s.className = 'spinner'; d.append(s);
  if (label) { const p = document.createElement('p'); p.textContent = label; d.append(p); }
  return d;
}
let photos = [], deletingPhotos = [];
let queue = [], batchScope = null, settingsBusy = false, settingsPhotos = [], settingsScope = '';
const selected = new Set();
let settingsRequest = 0;
let uploadBusy = false;
let activeGallery = '', galleries = [];
let galleryBusy = false;
let editingScope = '', deletingScope = '';
const photoEndpoint = (scope = activeGallery) => scope ? `/galleries/${encodeURIComponent(scope)}/photos` : '/photos';
function setGallery() {
  const custom = galleries.find(g => g.slug === activeGallery);

  $('uploadTitle').textContent = custom ? `Upload to ${custom.name}` : 'Upload photos';
  $('shareGallery').hidden = !custom;
  $('batchDestination').textContent = 'Destination: ' + (custom?.name || 'Public website');
  if (custom) { $('galleryLink').href = `${window.location.origin}/${custom.slug}`; $('galleryLink').textContent = $('galleryLink').href; }
}
function galleryOptions() {
  $('galleryManager').replaceChildren(new Option('Public website', ''));
  for (const gallery of galleries) $('galleryManager').append(new Option(`${gallery.name} (${gallery.photo_count})`, gallery.slug));
  $('galleryManager').value = activeGallery;
  setGallery(); renderGalleryList();
}
// Private galleries tab: every gallery with its link, and a shortcut to manage its photos.
function renderGalleryList() {
  const list = $('galleryList'); list.replaceChildren();
  if (!galleries.length) { const empty = document.createElement('li'); empty.className = 'empty'; empty.textContent = 'No private galleries yet. Create one above.'; list.append(empty); return; }
  for (const gallery of galleries) {
    const item = document.createElement('li');
    const text = document.createElement('div');
    const name = document.createElement('p'); name.className = 'gallery-name'; name.textContent = gallery.name;
    const meta = document.createElement('p'); meta.className = 'muted'; meta.textContent = `${gallery.photo_count} photo${gallery.photo_count === 1 ? '' : 's'}`;
    const link = document.createElement('a'); link.href = `${window.location.origin}/${gallery.slug}`; link.textContent = link.href; link.target = '_blank'; link.rel = 'noopener';
    text.append(name, meta, link);
    const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'quiet'; copy.textContent = 'Copy link';
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(link.href); message('galleryStatus', 'Link copied.'); } catch { message('galleryStatus', 'Copy the link shown in the list.'); } });
    const manage = document.createElement('button'); manage.type = 'button'; manage.textContent = 'Manage photos';
    manage.addEventListener('click', () => { if (switchGallery(gallery.slug)) location.hash = 'photos'; });
    item.append(text, copy, manage); list.append(item);
  }
}
function message(id, text, state = '') { $(id).textContent = text; $(id).dataset.state = state; }
// The session lives in an HttpOnly cookie this script can't see; requests go to this site's own
// /admin/api relay, which attaches it on the server.
let signedIn = true;
function signedOut() {
  signedIn = false;
  window.removeEventListener('beforeunload', guardLeave);
  location.replace('/admin/?expired=1');
}
async function api(path, options = {}) {
  const headers = new Headers(options.headers);
  headers.set('X-Admin-Request', '1');
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  let response;
  try { response = await fetch(`/admin/api${path}`, { ...options, headers, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(path === '/hd-uploads' ? 300000 : path === '/uploads' ? 120000 : 20000) }); }
  catch { throw new Error('Could not reach the photo service. Check your connection and try again.'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) signedOut();
    const error = new Error(data.error || 'Could not complete the request. Please try again.'); error.status = response.status; throw error;
  }
  return data;
}
async function refresh() {
  const scope = activeGallery;
  $('refresh').disabled = true; message('libraryStatus', 'Loading your photographs…');
  $('photoGrid').replaceChildren(loadingBlock('Loading your photographs…'));
  try {
    const [listing, result] = await Promise.all([api('/galleries'), api(scope ? `/galleries/${encodeURIComponent(scope)}` : '/photos')]);
    if (scope !== activeGallery) return;
    const data = scope ? result.photos : result;
    if (!Array.isArray(data) || !Array.isArray(listing)) throw new Error('The photo service returned an unexpected response.');
    galleries = listing; photos = data; selected.clear(); galleryOptions(); render(); message('libraryStatus', '');
  }
  catch (error) { $('photoGrid').replaceChildren(); message('libraryStatus', error.message, 'error'); }
  finally { $('refresh').disabled = false; }
}
function render() {
  const search = $('search').value.trim().toLowerCase();
  const visible = photos.filter(p => (p.description || '').toLowerCase().includes(search));
  updateSelection(visible);
  $('photoCount').textContent = `${visible.length} of ${photos.length} photographs`;
  $('photoGrid').replaceChildren();
  if (!visible.length) { const empty = document.createElement('p'); empty.className = 'empty'; empty.textContent = photos.length ? 'No matching photos.' : 'No photos yet.'; $('photoGrid').append(empty); }
  for (const photo of visible) {
    const card = document.createElement('article'); card.className = 'photo-card';
    const selectLabel = document.createElement('label'); selectLabel.className = 'photo-select';
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = selected.has(photo.id);
    checkbox.addEventListener('change', () => { checkbox.checked ? selected.add(photo.id) : selected.delete(photo.id); render(); });
    selectLabel.append(checkbox, document.createTextNode('Select photo')); card.append(selectLabel);
    const image = document.createElement('img'); image.src = photo.url.replace('/upload/', '/upload/w_800,q_auto,f_auto/'); image.alt = photo.description || 'Photograph'; image.loading = 'lazy';
    const details = document.createElement('div'); details.className = 'photo-details';
    const caption = document.createElement('p'); caption.textContent = photo.description || 'Untitled photograph';
    const actions = document.createElement('div'); actions.className = 'photo-actions';
    const edit = document.createElement('button'); edit.className = 'quiet'; edit.textContent = 'Settings'; edit.addEventListener('click', () => openSettings([photo]));
    const remove = document.createElement('button'); remove.className = 'quiet'; remove.textContent = 'Remove'; remove.addEventListener('click', () => openDelete([photo]));
    actions.append(edit, remove); details.append(caption, actions); card.append(image, details); $('photoGrid').append(card);
  }
}
$('logoutForm').addEventListener('submit', event => {
  if (uploadBusy || settingsBusy || hdBusy || workBusy) { event.preventDefault(); return; }
  window.removeEventListener('beforeunload', guardLeave);
});
function renderQueue() {
  $('uploadQueue').replaceChildren();
  for (const item of queue) {
    const card = document.createElement('article'); card.className = 'queue-card';
    const image = document.createElement('img'); image.src = item.preview; image.alt = item.file.name; image.loading = 'lazy';
    const name = document.createElement('p'); name.className = 'queue-name'; name.textContent = item.file.name;
    const label = document.createElement('label'); label.textContent = 'Caption (optional)';
    const caption = document.createElement('textarea'); caption.rows = 2; caption.maxLength = 500; caption.value = item.caption;
    caption.disabled = uploadBusy || item.state === 'published'; caption.addEventListener('input', () => { item.caption = caption.value; }); label.append(caption);
    const status = document.createElement('p'); status.className = 'queue-status'; status.textContent = item.error || (item.state === 'queued' ? 'Ready' : item.state === 'published' ? 'Published' : item.state);
    status.dataset.state = item.state === 'failed' ? 'error' : '';
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'quiet'; remove.textContent = item.state === 'published' ? 'Dismiss' : 'Remove'; remove.disabled = uploadBusy;
    remove.addEventListener('click', () => { URL.revokeObjectURL(item.preview); queue = queue.filter(p => p !== item); if (!queue.length) batchScope = null; renderQueue(); });
    card.append(image, name, label, status, remove); $('uploadQueue').append(card);
  }
  $('uploadButton').disabled = uploadBusy || galleryBusy || !queue.some(item => item.state !== 'published');
  $('uploadButton').textContent = queue.some(item => item.state === 'failed') ? 'Retry unpublished photos' : 'Upload photos';
  $('clearQueue').disabled = uploadBusy || !queue.length;
  $('choosePhotos').disabled = uploadBusy;
}
function addFiles(files) {
  if (uploadBusy) return;
  let rejected = 0;
  for (const file of files) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size) { rejected++; continue; }
    if (queue.some(item => item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified)) continue;
    queue.push({ file, caption: '', url: '', preview: URL.createObjectURL(file), state: 'queued', error: '' });
  }
  message('status', rejected ? rejected + ' unsupported or empty files skipped. Choose JPEG, PNG or WebP photos.' : ''); renderQueue();
}
$('choosePhotos').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', () => { addFiles($('fileInput').files); $('fileInput').value = ''; });
for (const eventName of ['dragenter', 'dragover']) $('dropZone').addEventListener(eventName, event => { event.preventDefault(); $('dropZone').classList.add('drag-over'); });
$('dropZone').addEventListener('dragleave', () => $('dropZone').classList.remove('drag-over'));
$('dropZone').addEventListener('drop', event => { event.preventDefault(); $('dropZone').classList.remove('drag-over'); addFiles(event.dataTransfer.files); });
$('clearQueue').addEventListener('click', () => { queue.forEach(item => URL.revokeObjectURL(item.preview)); queue = []; batchScope = null; renderQueue(); message('status', ''); });
$('uploadForm').addEventListener('submit', async event => {
  event.preventDefault(); if (uploadBusy || galleryBusy || settingsBusy || !queue.some(item => item.state !== 'published')) return;
  batchScope ??= activeGallery;
  uploadBusy = true;
  const controls = [...$('createGalleryForm').elements, $('galleryManager'), $('logout'), $('editSelected')]; controls.forEach(el => el.disabled = true); renderQueue();
  try {
    await publishBatch(queue, {
      compress: compressImage,
      upload: async blob => { const form = new FormData(); form.append('file', blob, 'photograph.jpg'); return (await api('/uploads', { method: 'POST', body: form })).url; },
      publish: item => api(photoEndpoint(batchScope), { method: 'POST', body: JSON.stringify({ url: item.url, description: item.caption.trim() }) }),
      canContinue: () => signedIn,
      onChange: () => { renderQueue(); message('status', queue.filter(item => item.state === 'published').length + ' of ' + queue.length + ' published.'); }
    });
    const remaining = queue.filter(item => item.state !== 'published').length;
    message('status', remaining ? remaining + ' photos still need publishing. Completed photos are saved; retry the remaining photos.' : 'All ' + queue.length + ' photos published.', remaining ? 'error' : 'success');
    if (signedIn) await refresh();
  } finally { uploadBusy = false; controls.forEach(el => el.disabled = false); renderQueue(); render(); }
});
$('refresh').addEventListener('click', refresh); $('search').addEventListener('input', render);
function updateSelection(visible) {
  $('selectionCount').textContent = selected.size + ' selected';
  $('editSelected').disabled = !selected.size || uploadBusy || settingsBusy;
  $('clearSelection').disabled = !selected.size;
  $('deleteSelected').disabled = !selected.size || uploadBusy || settingsBusy;
  $('selectAll').checked = Boolean(visible.length) && visible.every(photo => selected.has(photo.id));
  $('selectAll').indeterminate = visible.some(photo => selected.has(photo.id)) && !$('selectAll').checked;
}
$('selectAll').addEventListener('change', () => {
  const search = $('search').value.trim().toLowerCase();
  photos.filter(photo => (photo.description || '').toLowerCase().includes(search)).forEach(photo => $('selectAll').checked ? selected.add(photo.id) : selected.delete(photo.id)); render();
});
$('clearSelection').addEventListener('click', () => { selected.clear(); render(); });
$('editSelected').addEventListener('click', () => openSettings(photos.filter(photo => selected.has(photo.id))));
async function openSettings(items) {
  if (uploadBusy || settingsBusy || !items.length) return;
  const request = ++settingsRequest;
  settingsPhotos = items; settingsScope = activeGallery;
  const multiple = items.length > 1;
  $('editTitle').textContent = multiple ? 'Settings for ' + items.length + ' photos' : 'Photo settings';
  $('editPreview').hidden = multiple; $('editPreview').src = items[0].url;
  $('captionToggleLabel').hidden = !multiple; $('captionToggle').checked = !multiple;
  $('editDescription').value = multiple ? '' : items[0].description || ''; $('editDescription').disabled = multiple;
  $('membershipControls').replaceChildren(); $('saveEdit').disabled = true;
  message('editStatus', 'Loading gallery memberships...'); $('editDialog').showModal();
  try {
    const memberships = await Promise.all(galleries.map(async gallery => ({ gallery, photos: (await api('/galleries/' + encodeURIComponent(gallery.slug))).photos })));
    if (!$('editDialog').open || request !== settingsRequest) return;
    for (const membership of memberships) {
      const count = items.filter(photo => membership.photos.some(p => p.url === photo.url)).length;
      const label = document.createElement('label'); label.textContent = membership.gallery.name + ' (' + count + ' of ' + items.length + ' included)';
      const control = document.createElement('select'); control.dataset.gallery = membership.gallery.slug;
      control.append(new Option('Keep current membership', 'keep'), new Option('Add to gallery', 'add'), new Option('Remove from gallery', 'remove')); label.append(control); $('membershipControls').append(label);
    }
    if (!galleries.length) $('membershipControls').textContent = 'Create a private gallery above to add photos to it.';
    message('editStatus', ''); $('saveEdit').disabled = false;
  } catch (error) { if (request === settingsRequest && $('editDialog').open) message('editStatus', error.message + ' Close settings and try again.', 'error'); }
}
$('captionToggle').addEventListener('change', () => { $('editDescription').disabled = !$('captionToggle').checked; });
$('closeEdit').addEventListener('click', () => { if (!settingsBusy) $('editDialog').close(); });
$('editDialog').addEventListener('cancel', event => { if (settingsBusy) event.preventDefault(); });
$('editForm').addEventListener('submit', async event => {
  event.preventDefault(); if (settingsBusy || uploadBusy) return;
  const memberships = [...$('membershipControls').querySelectorAll('select')].filter(control => control.value !== 'keep').map(control => ({ slug: control.dataset.gallery, action: control.value }));
  const caption = $('captionToggle').checked ? $('editDescription').value.trim() : undefined;
  if (caption === undefined && !memberships.length) { $('editDialog').close(); return; }
  settingsBusy = true;
  const controls = [...$('editForm').elements, $('galleryManager'), $('uploadButton'), $('createGalleryButton'), $('logout')]; controls.forEach(el => el.disabled = true);
  try {
    const result = await applyPhotoChanges(settingsPhotos, settingsScope, { caption, memberships }, api, (done, failed) => message('editStatus', done + ' saved, ' + failed + ' failed.'));
    if (result.failed.length) { settingsPhotos = result.failed.map(item => item.photo); message('editStatus', result.completed + ' saved. ' + result.failed.length + ' failed: ' + result.failed[0].error + ' Retry to finish the remaining photos.', 'error'); }
    else { $('editDialog').close(); await refresh(); }
  } catch (error) { message('editStatus', error.message, 'error'); }
  finally { settingsBusy = false; controls.forEach(el => el.disabled = false); $('editDescription').disabled = !$('captionToggle').checked; renderQueue(); }
});
function openDelete(items) {
  if (uploadBusy || settingsBusy || galleryBusy || !items.length) return;
  deletingPhotos = [...items]; deletingScope = activeGallery;
  const count = items.length;
  $('deleteTitle').textContent = count === 1 ? 'Delete photo?' : 'Delete ' + count + ' photos?';
  const destination = galleries.find(gallery => gallery.slug === deletingScope)?.name || 'the public website';
  $('deleteDescription').textContent = (count === 1 ? 'This photo' : 'These ' + count + ' photos') + ' will be removed from ' + destination + '. Copies in other galleries stay unchanged.';
  $('confirmDelete').textContent = count === 1 ? 'Delete photo' : 'Delete ' + count + ' photos';
  message('deleteStatus', ''); $('deleteDialog').showModal();
}
$('deleteSelected').addEventListener('click', () => openDelete(photos.filter(photo => selected.has(photo.id))));
$('cancelDelete').addEventListener('click', () => { if (!settingsBusy) $('deleteDialog').close(); });
$('deleteDialog').addEventListener('cancel', event => { if (settingsBusy) event.preventDefault(); });
$('confirmDelete').addEventListener('click', async () => {
  if (settingsBusy || uploadBusy) return;
  settingsBusy = true;
  const controls = [$('confirmDelete'), $('cancelDelete'), $('galleryManager'), $('createGalleryButton'), $('uploadButton'), $('logout'), $('refresh')];
  controls.forEach(control => control.disabled = true);
  try {
    const result = await deletePhotos(deletingPhotos, deletingScope, api, photo => {
      photos = photos.filter(item => item.id !== photo.id); selected.delete(photo.id);
    });
    render();
    if (result.failed.length) {
      deletingPhotos = result.failed.map(item => item.photo);
      $('confirmDelete').textContent = 'Retry ' + deletingPhotos.length + ' remaining';
      message('deleteStatus', result.completed + ' deleted. ' + deletingPhotos.length + ' remain: ' + result.failed[0].error, 'error');
    } else { $('deleteDialog').close(); await refresh(); }
  } finally { settingsBusy = false; controls.forEach(control => control.disabled = false); renderQueue(); render(); }
});
function switchGallery(slug) {
  if (slug === activeGallery) return true;
  if (batchScope !== null && queue.some(item => item.state !== 'published')) { $('galleryManager').value = activeGallery; message('status', 'Finish or clear the upload queue before changing galleries.', 'error'); message('galleryStatus', 'Finish or clear the upload queue on the Photos tab first.', 'error'); return false; }
  batchScope = null; selected.clear(); $('editDialog').close(); $('deleteDialog').close(); activeGallery = slug; $('galleryManager').value = slug; $('search').value = ''; photos = []; setGallery(); render(); refresh();
  return true;
}
$('galleryManager').addEventListener('change', () => switchGallery($('galleryManager').value));
$('galleryName').addEventListener('input', () => {
  const slug = $('galleryName').value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  $('galleryLinkPreview').textContent = slug ? `${window.location.origin}/${slug}-xxxxxxxx (a random code is added so the link can't be guessed)` : '';
});
$('createGalleryForm').addEventListener('submit', async event => {
  event.preventDefault(); if (uploadBusy || galleryBusy || settingsBusy) return; if (batchScope !== null && queue.some(item => item.state !== 'published')) { message('galleryStatus', 'Finish or clear the upload queue first.', 'error'); return; } galleryBusy = true; $('createGalleryButton').disabled = true; $('uploadButton').disabled = true; $('galleryManager').disabled = true; message('galleryStatus', '');
  try { const gallery = await api('/galleries', { method: 'POST', body: JSON.stringify({ name: $('galleryName').value }) }); activeGallery = gallery.slug; batchScope = null; selected.clear(); $('galleryName').value = ''; $('galleryLinkPreview').textContent = ''; $('search').value = ''; await refresh(); message('galleryStatus', 'Created.'); }
  catch (error) { message('galleryStatus', error.message, 'error'); }
  finally { galleryBusy = false; $('createGalleryButton').disabled = false; $('uploadButton').disabled = false; $('galleryManager').disabled = false; renderQueue(); }
});
$('copyGalleryLink').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('galleryLink').href); message('galleryStatus', 'Link copied.'); }
  catch { message('galleryStatus', 'Copy the link shown above.'); }
});
// HD images: one photo, capped at 25 megapixels, shown alone at its own unlisted link.
let hdBusy = false, hdImages = [], hdUploaded = null; // hdUploaded keeps a finished upload so a retry (e.g. new title) doesn't upload again
const slugFor = text => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const megabytes = bytes => (bytes / 1024 / 1024).toFixed(1) + ' MB';
async function refreshHd() {
  try { hdImages = await api('/hd'); renderHd(); }
  catch (error) { message('hdStatus', 'Could not load HD images: ' + error.message, 'error'); }
}
function renderHd() {
  $('hdList').replaceChildren();
  for (const image of hdImages) {
    const item = document.createElement('li');
    const thumb = document.createElement('img'); thumb.src = image.url.replace('/upload/', '/upload/w_800,q_auto,f_auto/'); thumb.alt = ''; thumb.loading = 'lazy';
    const text = document.createElement('div');
    const title = document.createElement('p'); title.className = 'hd-title'; title.textContent = image.title;
    const link = document.createElement('a'); link.href = `${window.location.origin}/${image.slug}`; link.textContent = link.href; link.target = '_blank'; link.rel = 'noopener';
    text.append(title, link);
    const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'quiet'; copy.textContent = 'Copy link';
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(link.href); message('hdStatus', 'Link copied.'); } catch { message('hdStatus', 'Copy the link shown in the list.'); } });
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'quiet'; remove.textContent = 'Delete';
    remove.addEventListener('click', async () => {
      if (hdBusy || !confirm(`Delete "${image.title}"? Its link will stop working.`)) return;
      hdBusy = true; remove.disabled = true;
      try { await api('/hd/' + encodeURIComponent(image.slug), { method: 'DELETE' }); message('hdStatus', 'Deleted.'); await refreshHd(); }
      catch (error) { message('hdStatus', error.message, 'error'); remove.disabled = false; }
      finally { hdBusy = false; }
    });
    item.append(thumb, text, copy, remove); $('hdList').append(item);
  }
}
$('hdTitle').addEventListener('input', () => { const slug = slugFor($('hdTitle').value); $('hdLinkPreview').textContent = slug ? `${window.location.origin}/${slug}-xxxxxxxx (a random code is added so the link can't be guessed)` : ''; });
$('hdFile').addEventListener('change', () => {
  hdUploaded = null;
  const file = $('hdFile').files[0];
  if ($('hdPreview').src) URL.revokeObjectURL($('hdPreview').src);
  $('hdPreview').hidden = !file; if (file) $('hdPreview').src = URL.createObjectURL(file);
  message('hdStatus', '');
});
$('hdForm').addEventListener('submit', async event => {
  event.preventDefault(); if (hdBusy) return;
  const file = $('hdFile').files[0], title = $('hdTitle').value.trim();
  if (!file || !title) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { message('hdStatus', 'Choose a JPEG, PNG or WebP photo.', 'error'); return; }
  hdBusy = true; const controls = [...$('hdForm').elements]; controls.forEach(el => el.disabled = true);
  try {
    if (!hdUploaded) {
      message('hdStatus', 'Preparing the HD image…');
      const blob = await compressHdImage(file);
      message('hdStatus', `Uploading ${megabytes(blob.size)}…`);
      const form = new FormData(); form.append('file', blob, 'hd-photograph.jpg');
      hdUploaded = await api('/hd-uploads', { method: 'POST', body: form });
    }
    message('hdStatus', 'Saving…');
    const image = await api('/hd', { method: 'POST', body: JSON.stringify({ title, url: hdUploaded.url }) });
    const size = hdUploaded.width ? ` (${hdUploaded.width} × ${hdUploaded.height}px, ${megabytes(hdUploaded.bytes)})` : '';
    hdUploaded = null; $('hdForm').reset(); $('hdPreview').hidden = true; $('hdLinkPreview').textContent = '';
    message('hdStatus', `Published${size}: ${window.location.origin}/${image.slug}`, 'success');
    await refreshHd();
  } catch (error) {
    message('hdStatus', error.message + (hdUploaded ? ' The photo is already uploaded, so fixing the title and retrying won\'t upload it again.' : ''), 'error');
  } finally { hdBusy = false; controls.forEach(el => el.disabled = false); }
});
// ===== My work sections: titled carousels on the /work page, images compressed like the main gallery =====
let workBusy = false, workSections = [];
async function refreshWorkSections() {
  try { workSections = await api('/work-sections'); renderWorkSections(); }
  catch (error) { message('workSectionStatus', 'Could not load work sections: ' + error.message, 'error'); }
}
async function addWorkImages(section, files, statusEl) {
  const images = [...files].filter(file => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size);
  if (!images.length || workBusy) return;
  workBusy = true; renderWorkSections();
  let done = 0, failed = 0;
  for (const file of images) {
    try {
      statusEl.textContent = `Preparing ${done + failed + 1} of ${images.length}…`; statusEl.dataset.state = '';
      const blob = await compressImage(file);
      const form = new FormData(); form.append('file', blob, 'work-image.jpg');
      const { url } = await api('/uploads', { method: 'POST', body: form });
      await api(`/work-sections/${encodeURIComponent(section.id)}/photos`, { method: 'POST', body: JSON.stringify({ url }) });
      done++;
    } catch (error) { failed++; statusEl.textContent = error.message; statusEl.dataset.state = 'error'; if (error.status === 401) break; }
  }
  workBusy = false;
  await refreshWorkSections();
  const line = document.getElementById(`workStatus-${section.id}`);
  if (line) { line.textContent = failed ? `${done} added, ${failed} failed.` : `${done} image${done === 1 ? '' : 's'} added.`; line.dataset.state = failed ? 'error' : 'success'; }
}
const LINK_TYPES = [['youtube', 'YouTube'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['twitch', 'Twitch'], ['x', 'X'], ['facebook', 'Facebook'], ['website', 'Website']];
const linkTypeName = platform => (LINK_TYPES.find(([value]) => value === platform) || [, platform])[1];
function removeChip(label, onRemove) {
  const chip = document.createElement('span'); chip.className = 'work-chip';
  const text = document.createElement('span'); text.className = 'work-chip-text'; text.textContent = label;
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'work-chip-remove'; remove.textContent = '×'; remove.setAttribute('aria-label', `Remove ${label}`); remove.disabled = workBusy;
  remove.addEventListener('click', onRemove);
  chip.append(text, remove); return chip;
}
function renderWorkSections() {
  const list = $('workSectionList'); list.replaceChildren();
  if (!workSections.length) { const empty = document.createElement('p'); empty.className = 'empty'; empty.textContent = 'No work sections yet. Add one above.'; list.append(empty); return; }
  for (const section of workSections) {
    const card = document.createElement('article'); card.className = 'work-section-card';
    const head = document.createElement('div'); head.className = 'work-section-head';
    const heading = document.createElement('div');
    const title = document.createElement('h3'); title.textContent = section.title;
    heading.append(title);
    if (section.tag) { const tag = document.createElement('p'); tag.className = 'work-section-tag'; tag.textContent = section.tag; heading.append(tag); }
    const count = document.createElement('p'); count.className = 'work-section-count';
    count.textContent = `${section.links.length} link${section.links.length === 1 ? '' : 's'} · ${section.embeds.length} embed${section.embeds.length === 1 ? '' : 's'} · ${section.photos.length} image${section.photos.length === 1 ? '' : 's'}`;
    heading.append(count); head.append(heading);
    const actions = document.createElement('div'); actions.className = 'work-section-actions';
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'quiet'; edit.textContent = 'Edit'; edit.disabled = workBusy;
    edit.addEventListener('click', () => editWorkSection(section));
    const del = document.createElement('button'); del.type = 'button'; del.className = 'quiet'; del.textContent = 'Delete section'; del.disabled = workBusy;
    del.addEventListener('click', () => deleteWorkSection(section));
    actions.append(edit, del); head.append(actions); card.append(head);

    // Links: social/profile buttons shown in the section header on the work page.
    const linksGroup = document.createElement('div'); linksGroup.className = 'work-group';
    const linksLabel = document.createElement('p'); linksLabel.className = 'work-group-label'; linksLabel.textContent = 'Links'; linksGroup.append(linksLabel);
    if (section.links.length) {
      const chips = document.createElement('div'); chips.className = 'work-chips';
      for (const link of section.links) chips.append(removeChip(link.label || linkTypeName(link.platform), () => removeWorkLink(section, link)));
      linksGroup.append(chips);
    }
    const linkForm = document.createElement('div'); linkForm.className = 'work-add-row';
    const linkType = document.createElement('select'); linkType.setAttribute('aria-label', 'Link type');
    for (const [value, name] of LINK_TYPES) linkType.append(new Option(name, value));
    const linkUrl = document.createElement('input'); linkUrl.type = 'url'; linkUrl.placeholder = 'https://…'; linkUrl.setAttribute('aria-label', 'Link URL');
    const linkLabelInput = document.createElement('input'); linkLabelInput.type = 'text'; linkLabelInput.maxLength = 40; linkLabelInput.placeholder = 'Label (optional)'; linkLabelInput.setAttribute('aria-label', 'Link label');
    const linkStatus = document.createElement('p'); linkStatus.className = 'work-add-status'; linkStatus.setAttribute('role', 'status'); linkStatus.setAttribute('aria-live', 'polite');
    const linkAdd = document.createElement('button'); linkAdd.type = 'button'; linkAdd.textContent = 'Add link'; linkAdd.disabled = workBusy;
    linkAdd.addEventListener('click', () => addWorkLink(section, { platform: linkType.value, url: linkUrl.value.trim(), label: linkLabelInput.value.trim() }, linkStatus, () => { linkUrl.value = ''; linkLabelInput.value = ''; }));
    linkForm.append(linkType, linkUrl, linkLabelInput, linkAdd); linksGroup.append(linkForm, linkStatus); card.append(linksGroup);

    // Embeds: pasted posts/videos (YouTube, Instagram, TikTok, Twitch) embedded live in a carousel.
    const embedGroup = document.createElement('div'); embedGroup.className = 'work-group';
    const embedLabel = document.createElement('p'); embedLabel.className = 'work-group-label'; embedLabel.textContent = 'Embedded posts & videos'; embedGroup.append(embedLabel);
    if (section.embeds.length) {
      const chips = document.createElement('div'); chips.className = 'work-chips';
      for (const embed of section.embeds) chips.append(removeChip(`${linkTypeName(embed.platform)} · ${embed.url.replace(/^https:\/\/(www\.)?/, '')}`, () => removeWorkEmbed(section, embed)));
      embedGroup.append(chips);
    }
    const embedForm = document.createElement('div'); embedForm.className = 'work-add-row';
    const embedUrl = document.createElement('input'); embedUrl.type = 'url'; embedUrl.placeholder = 'Paste a YouTube, Instagram, TikTok or Twitch link'; embedUrl.setAttribute('aria-label', 'Post or video link');
    const embedStatus = document.createElement('p'); embedStatus.className = 'work-add-status'; embedStatus.setAttribute('role', 'status'); embedStatus.setAttribute('aria-live', 'polite');
    const embedAdd = document.createElement('button'); embedAdd.type = 'button'; embedAdd.textContent = 'Add embed'; embedAdd.disabled = workBusy;
    embedAdd.addEventListener('click', () => addWorkEmbed(section, embedUrl.value.trim(), embedStatus, () => { embedUrl.value = ''; }));
    embedForm.append(embedUrl, embedAdd); embedGroup.append(embedForm, embedStatus); card.append(embedGroup);

    // Images: uploaded photos, compressed like the main gallery.
    const imageGroup = document.createElement('div'); imageGroup.className = 'work-group';
    const imageLabel = document.createElement('p'); imageLabel.className = 'work-group-label'; imageLabel.textContent = 'Images'; imageGroup.append(imageLabel);
    if (section.photos.length) {
      const strip = document.createElement('div'); strip.className = 'work-section-thumbs';
      for (const image of section.photos) {
        const wrap = document.createElement('div'); wrap.className = 'work-thumb';
        const img = document.createElement('img'); img.src = image.url.replace('/upload/', '/upload/w_320,q_auto,f_auto/'); img.alt = ''; img.loading = 'lazy';
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'work-thumb-remove'; remove.textContent = '×'; remove.setAttribute('aria-label', 'Remove image'); remove.disabled = workBusy;
        remove.addEventListener('click', () => removeWorkImage(section, image));
        wrap.append(img, remove); strip.append(wrap);
      }
      imageGroup.append(strip);
    }
    const add = document.createElement('div'); add.className = 'work-section-add';
    const fileInput = document.createElement('input'); fileInput.type = 'file'; fileInput.accept = 'image/jpeg,image/png,image/webp'; fileInput.multiple = true; fileInput.hidden = true;
    const status = document.createElement('p'); status.className = 'work-add-status'; status.id = `workStatus-${section.id}`; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    const choose = document.createElement('button'); choose.type = 'button'; choose.textContent = 'Add images'; choose.disabled = workBusy;
    choose.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => { addWorkImages(section, fileInput.files, status); fileInput.value = ''; });
    add.append(choose, fileInput, status); imageGroup.append(add); card.append(imageGroup);
    list.append(card);
  }
}
async function addWorkLink(section, body, statusEl, onDone) {
  if (workBusy) return;
  if (!body.url) { statusEl.textContent = 'Enter a link URL.'; statusEl.dataset.state = 'error'; return; }
  workBusy = true; statusEl.textContent = 'Adding…'; statusEl.dataset.state = ''; renderWorkSections();
  try { await api(`/work-sections/${encodeURIComponent(section.id)}/links`, { method: 'POST', body: JSON.stringify(body) }); onDone?.(); }
  catch (error) { message('workSectionStatus', error.message, 'error'); }
  finally { workBusy = false; await refreshWorkSections(); }
}
async function removeWorkLink(section, link) {
  if (workBusy) return;
  workBusy = true; renderWorkSections();
  try { await api(`/work-sections/${encodeURIComponent(section.id)}/links/${encodeURIComponent(link.id)}`, { method: 'DELETE' }); }
  catch (error) { message('workSectionStatus', error.message, 'error'); }
  finally { workBusy = false; await refreshWorkSections(); }
}
async function addWorkEmbed(section, url, statusEl, onDone) {
  if (workBusy) return;
  if (!url) { statusEl.textContent = 'Paste a link first.'; statusEl.dataset.state = 'error'; return; }
  workBusy = true; statusEl.textContent = 'Adding…'; statusEl.dataset.state = ''; renderWorkSections();
  try { await api(`/work-sections/${encodeURIComponent(section.id)}/embeds`, { method: 'POST', body: JSON.stringify({ url }) }); onDone?.(); }
  catch (error) { message('workSectionStatus', error.message, 'error'); }
  finally { workBusy = false; await refreshWorkSections(); }
}
async function removeWorkEmbed(section, embed) {
  if (workBusy) return;
  workBusy = true; renderWorkSections();
  try { await api(`/work-sections/${encodeURIComponent(section.id)}/embeds/${encodeURIComponent(embed.id)}`, { method: 'DELETE' }); }
  catch (error) { message('workSectionStatus', error.message, 'error'); }
  finally { workBusy = false; await refreshWorkSections(); }
}
async function editWorkSection(section) {
  if (workBusy) return;
  const title = prompt('Section title', section.title);
  if (title === null) return;
  const tag = prompt('Extra info (optional) — leave blank for none', section.tag || '');
  if (tag === null) return;
  workBusy = true; renderWorkSections();
  try { await api(`/work-sections/${encodeURIComponent(section.id)}`, { method: 'PATCH', body: JSON.stringify({ title, tag }) }); message('workSectionStatus', 'Saved.', 'success'); }
  catch (error) { message('workSectionStatus', error.message, 'error'); }
  finally { workBusy = false; await refreshWorkSections(); }
}
async function deleteWorkSection(section) {
  if (workBusy || !confirm(`Delete "${section.title}" and all its links, embeds and images? This can't be undone.`)) return;
  workBusy = true; renderWorkSections();
  try { await api(`/work-sections/${encodeURIComponent(section.id)}`, { method: 'DELETE' }); message('workSectionStatus', 'Section deleted.', 'success'); }
  catch (error) { message('workSectionStatus', error.message, 'error'); }
  finally { workBusy = false; await refreshWorkSections(); }
}
async function removeWorkImage(section, image) {
  if (workBusy) return;
  workBusy = true; renderWorkSections();
  try { await api(`/work-sections/${encodeURIComponent(section.id)}/photos/${encodeURIComponent(image.id)}`, { method: 'DELETE' }); }
  catch (error) { message('workSectionStatus', error.message, 'error'); }
  finally { workBusy = false; await refreshWorkSections(); }
}
$('workSectionForm').addEventListener('submit', async event => {
  event.preventDefault(); if (workBusy) return;
  const title = $('workSectionTitle').value.trim();
  if (!title) return;
  workBusy = true; const controls = [...$('workSectionForm').elements]; controls.forEach(el => el.disabled = true); message('workSectionStatus', 'Adding…');
  try {
    await api('/work-sections', { method: 'POST', body: JSON.stringify({ title, tag: $('workSectionTag').value.trim() }) });
    $('workSectionForm').reset(); message('workSectionStatus', 'Section added. Use “Add images” below to fill it.', 'success');
    await refreshWorkSections();
  } catch (error) { message('workSectionStatus', error.message, 'error'); }
  finally { workBusy = false; controls.forEach(el => el.disabled = false); }
});
// ===== Busy banner: at a glance, whether it's safe to leave or reload the page =====
const busyBanner = $('busyBanner');
function leaveState() {
  if (uploadBusy) return { cls: 'busy', spin: true, text: 'Uploading photos — keep this tab open until it finishes.' };
  if (hdBusy) return { cls: 'busy', spin: true, text: 'Uploading HD image — keep this tab open until it finishes.' };
  if (settingsBusy || workBusy || galleryBusy) return { cls: 'busy', spin: true, text: 'Saving changes — keep this tab open.' };
  if (queue.some(item => item.state !== 'published')) return { cls: 'warn', spin: false, text: 'You have photos that aren’t uploaded yet — upload or clear the queue before leaving.' };
  return null;
}
let bannerKey = 'idle', safeTimer;
function updateBanner() {
  if (!busyBanner) return;
  const state = leaveState();
  const key = state ? state.cls + '|' + state.text : 'idle';
  if (key === bannerKey) return;
  const leftBusy = bannerKey.startsWith('busy');
  bannerKey = key;
  clearTimeout(safeTimer);
  if (state) {
    busyBanner.hidden = false; busyBanner.className = 'busy-banner ' + state.cls; busyBanner.replaceChildren();
    if (state.spin) { const sp = document.createElement('span'); sp.className = 'spinner'; busyBanner.append(sp); }
    busyBanner.append(document.createTextNode(state.text));
  } else if (leftBusy) {
    // Just finished the last task: confirm it's safe, then fade the banner away.
    busyBanner.hidden = false; busyBanner.className = 'busy-banner safe'; busyBanner.textContent = '✓ All done — safe to leave or reload.';
    safeTimer = setTimeout(() => { if (bannerKey === 'idle') busyBanner.hidden = true; }, 5000);
  } else {
    busyBanner.hidden = true;
  }
}
if (busyBanner) setInterval(updateBanner, 250);
function guardLeave(event) { if (uploadBusy || settingsBusy || hdBusy || workBusy || queue.some(item => item.state !== 'published')) { event.preventDefault(); event.returnValue = ''; } }
window.addEventListener('beforeunload', guardLeave);

// ===== Security tab =====
const when = iso => { const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
const describe = action => ({ 'login ok': 'Signed in', 'login failed': 'Wrong password' }[action] || action.replace(/^POST /, 'Added · ').replace(/^PATCH /, 'Edited · ').replace(/^DELETE /, 'Removed · ').replace(/^refused /, 'Blocked · '));
const device = ua => { if (!ua) return ''; const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''; const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''; return [browser, os].filter(Boolean).join(' on ') || ua.slice(0, 40); };
async function refreshSecurity() {
  message('securityStatus', ''); $('activityRows').replaceChildren();
  const loading = document.createElement('tr'); const cell = document.createElement('td'); cell.colSpan = 4; cell.append(loadingBlock('Loading activity…')); loading.append(cell); $('activityRows').append(loading);
  try {
    const [info, session] = await Promise.all([api('/security'), api('/session')]);
    $('activeSessions').textContent = info.activeSessions;
    $('sessionEnds').textContent = session.expiresAt ? new Date(session.expiresAt).toLocaleTimeString(undefined, { timeStyle: 'short' }) : '–';
    $('activityRows').replaceChildren();
    for (const entry of info.activity) {
      const row = document.createElement('tr');
      if (entry.action === 'login failed' || entry.action.startsWith('refused')) row.className = 'flag';
      for (const text of [when(entry.at), describe(entry.action), [entry.city, entry.country].filter(Boolean).join(', ') + (entry.ip ? ` · ${entry.ip}` : ''), device(entry.user_agent)]) { const td = document.createElement('td'); td.textContent = text; row.append(td); }
      $('activityRows').append(row);
    }
    if (!info.activity.length) { const row = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 4; td.className = 'muted'; td.textContent = 'No activity yet.'; row.append(td); $('activityRows').append(row); }
  } catch (error) { $('activityRows').replaceChildren(); message('securityStatus', error.message, 'error'); }
}
$('refreshSecurity').addEventListener('click', refreshSecurity);
$('revokeAll').addEventListener('click', async () => {
  if (uploadBusy || settingsBusy || hdBusy || workBusy) { message('securityStatus', 'Wait for uploads and saves to finish first.', 'error'); return; }
  if (!confirm('Sign out every device, including this one? You will need your password to sign back in.')) return;
  $('revokeAll').disabled = true;
  try { await api('/sessions/revoke-all', { method: 'POST' }); signedOut(); }
  catch (error) { message('securityStatus', error.message, 'error'); $('revokeAll').disabled = false; }
});

// ===== Tabs: each section is its own page (#photos, #galleries, #hd, #work, #security) =====
const TABS = ['photos', 'galleries', 'hd', 'work', 'security'];
const loaded = new Set();
function showTab() {
  const tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'photos';
  for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== tab;
  for (const link of document.querySelectorAll('[data-tab]')) { if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); }
  document.title = `${document.querySelector(`[data-tab="${tab}"]`).textContent} | Admin`;
  // Load each tab's data the first time it's opened (Security refreshes every time).
  if (tab === 'hd' && !loaded.has(tab)) refreshHd();
  if (tab === 'work' && !loaded.has(tab)) refreshWorkSections();
  if (tab === 'security') refreshSecurity();
  loaded.add(tab);
  window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', showTab);
showTab();
refresh();
