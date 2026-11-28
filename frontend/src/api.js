// All requests go to same-origin (Vite proxies /api → Node.js :4000)
const API = '';

// ── Video Info ─────────────────────────────────────────────
export async function fetchInfo(url) {
  const r = await fetch(`${API}/api/info`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return r.json();
}

// ── Video Transcript ───────────────────────────────────────
export async function fetchTranscript(url, lang = '') {
  const r = await fetch(`${API}/api/transcript`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, lang }),
  });
  return r.json();
}

// ── Downloads ──────────────────────────────────────────────
export async function startDownload(url, mode, quality) {
  let reqBody = {};
  if (typeof url === 'object' && url !== null) {
    reqBody = url;
  } else {
    reqBody = { url, mode, quality };
  }
  const r = await fetch(`${API}/api/download`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody),
  });
  return r.json();
}

export async function pollStatus(taskId) {
  const r = await fetch(`${API}/api/status/${taskId}?t=${Date.now()}`);
  return r.json();
}

// ── Folder ─────────────────────────────────────────────────
export async function getFolder() {
  const r = await fetch(`${API}/api/folder`);
  return r.json();
}

export async function saveFolder(folder) {
  const r = await fetch(`${API}/api/folder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder }),
  });
  return r.json();
}

export async function browseFolder() {
  const r = await fetch(`${API}/api/browse_folder`, { method: 'POST' });
  return r.json();
}

// ── DB History ────────────────────────────────────────────
export async function getDbHistory() {
  const r = await fetch(`${API}/api/history`);
  const d = await r.json();
  return d.history || [];
}

export async function clearDbHistory() {
  await fetch(`${API}/api/history`, { method: 'DELETE' });
}

// ── File Stream Download ─────────────────────────────────
export function getFileUrl(taskId) {
  return `${API}/api/file/${taskId}`;
}
