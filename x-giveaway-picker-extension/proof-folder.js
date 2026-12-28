// User-chosen screenshot folder. The picker runs on an extension page.
// The handle is kept in IndexedDB so the service worker can write later shots.
'use strict';

const ZG_PROOF_DB = 'zgProofFolder';
const ZG_PROOF_STORE = 'handles';
const ZG_PROOF_HANDLE_KEY = 'root';

function zgOpenProofDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(ZG_PROOF_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(ZG_PROOF_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function zgIdbProof(mode, op) {
  const db = await zgOpenProofDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(ZG_PROOF_STORE, mode);
      const req = op(tx.objectStore(ZG_PROOF_STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}
const zgLoadProofFolder = () => zgIdbProof('readonly', store => store.get(ZG_PROOF_HANDLE_KEY)).then(v => v || null);
const zgSaveProofFolder = handle => zgIdbProof('readwrite', store => store.put(handle, ZG_PROOF_HANDLE_KEY));
const zgClearProofFolder = () => zgIdbProof('readwrite', store => store.delete(ZG_PROOF_HANDLE_KEY));

function zgSafeGiveawayId(id) {
  const s = String(id || '');
  return /^[a-z0-9-]{8,80}$/i.test(s) ? s : null;
}
function zgShotFileName(key) {
  // Keep the original shot key, including colons, in a Windows-safe file name.
  return encodeURIComponent(String(key || 'shot')).slice(0, 120) + '.jpg';
}
function zgShotKeyFromFile(name) {
  try { return decodeURIComponent(String(name || '').replace(/\.jpg$/i, '')); }
  catch { return String(name || '').replace(/\.jpg$/i, ''); }
}

async function zgProofFolderPermission(handle, request) {
  if (!handle) return 'missing';
  const opts = {mode: 'readwrite'};
  try {
    const current = await handle.queryPermission(opts);
    if (current === 'granted' || !request) return current;
    return await handle.requestPermission(opts);
  } catch {
    return 'prompt';
  }
}

async function zgProofFolderStatus() {
  const handle = await zgLoadProofFolder().catch(() => null);
  if (!handle) return {chosen: false, name: '', permission: 'missing'};
  const permission = await zgProofFolderPermission(handle, false);
  return {chosen: true, name: handle.name || 'chosen folder', permission};
}

async function zgReadyProofFolder(request) {
  const handle = await zgLoadProofFolder().catch(() => null);
  if (!handle) return null;
  const permission = await zgProofFolderPermission(handle, !!request);
  return permission === 'granted' ? handle : null;
}

async function zgDataUrlToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return await res.blob();
}
async function zgBlobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(bin)}`;
}

async function zgWriteFolderShot(giveawayId, key, dataUrl) {
  const id = zgSafeGiveawayId(giveawayId);
  if (!id || !dataUrl) return false;
  const root = await zgReadyProofFolder(false);
  if (!root) return false;
  const dir = await root.getDirectoryHandle(id, {create: true});
  const file = await dir.getFileHandle(zgShotFileName(key), {create: true});
  const writer = await file.createWritable();
  await writer.write(await zgDataUrlToBlob(dataUrl));
  await writer.close();
  return true;
}

async function zgReadFolderShots(giveawayId) {
  const id = zgSafeGiveawayId(giveawayId);
  const shots = {};
  if (!id) return shots;
  const root = await zgReadyProofFolder(false);
  if (!root) return shots;
  let dir;
  try { dir = await root.getDirectoryHandle(id); }
  catch { return shots; }
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'file' || !/\.jpg$/i.test(name)) continue;
    const file = await handle.getFile();
    shots[zgShotKeyFromFile(name)] = await zgBlobToDataUrl(file);
  }
  return shots;
}

async function zgSyncProofFolders(keepIds) {
  const root = await zgReadyProofFolder(false);
  if (!root) return;
  const keep = new Set((keepIds || []).map(zgSafeGiveawayId).filter(Boolean));
  const drop = [];
  for await (const [name, handle] of root.entries()) {
    if (handle.kind === 'directory' && zgSafeGiveawayId(name) && !keep.has(name)) drop.push(name);
  }
  for (const name of drop) await root.removeEntry(name, {recursive: true}).catch(() => {});
  const index = await root.getFileHandle('index.json', {create: true});
  const writer = await index.createWritable();
  await writer.write(JSON.stringify({ids: [...keep]}));
  await writer.close();
}

async function zgChooseProofFolder() {
  if (typeof showDirectoryPicker !== 'function') throw Error('This Chrome cannot choose a folder.');
  const handle = await showDirectoryPicker({mode: 'readwrite'});
  const permission = await zgProofFolderPermission(handle, true);
  if (permission !== 'granted') throw Error('Chrome did not allow writing to that folder.');
  await zgSaveProofFolder(handle);
  return handle.name || 'chosen folder';
}
