// vibe coded by @ZiggysGlizzy on X
/* Winners celebration tab: renders the last draw saved in storage as zgWinners, with per-winner Redraw. */
'use strict';

const $ = id => document.getElementById(id);
let busy = false;
let payloadCache = null;
let proofShots = {};
let proofStatus = {};

// One <li> per winner: profile link, VERIFIED / NEEDS REVIEW badge, Redraw, and action chips.
// V1.4: "Verify followage" at the end of an entry with a needs-review follow chip, plus last results.
const MULTI_NOTE = 'For multiple accounts, it cannot auto-reverify followage.';
function verifyParts(h, chips, detail, st) {
  const out = [], results = Object.entries(detail?.follows || {}).filter(([,r]) => r.manual).map(([t,r]) => `@${t}: ${r.manual}`);
  if (results.length) {const p = document.createElement('p'); p.className = 'verify-result no-export'; p.textContent = 'Verify followage — ' + results.join(' · '); out.push(p);}
  if (!chips.some(c => c.review && c.follow)) return out;
  const wrap = document.createElement('div'); wrap.className = 'verify-wrap no-export';
  const b = document.createElement('button'); b.type = 'button'; b.className = 'verify'; b.textContent = 'Verify followage';
  b.disabled = busy || !!st?.verifying; b.setAttribute('aria-label', `Verify followage for @${h}`);
  b.onclick = async () => {
    b.disabled = true;
    const res = await chrome.runtime.sendMessage({type:'VERIFY_FOLLOW', handle:h}).catch(e => ({ok:false, error:e.message}));
    $('status').textContent = res?.ok ? `Verify followage: checking @${h}…` : (res?.error || 'Verify followage failed.');
    if (!res?.ok) b.disabled = false;
  };
  const note = document.createElement('span'); note.className = 'verify-note'; note.textContent = MULTI_NOTE;
  wrap.append(b, ' ', note); out.push(wrap); return out;
}
let st = null;
function hidePreview() {
  const box = $('chipPreview');
  box.classList.add('hidden'); box.hidden = true;
}
function showPreview(chip, shot, note) {
  const box = $('chipPreview'), img = $('chipPreviewImg'), n = $('chipPreviewNote');
  if (shot) { img.src = shot; img.hidden = false; n.textContent = ''; }
  else { img.removeAttribute('src'); img.hidden = true; n.textContent = note || 'Screenshot not ready yet.'; }
  box.classList.remove('hidden'); box.hidden = false;
  const r = chip.getBoundingClientRect();
  const top = Math.min(window.innerHeight - 24, r.bottom + 8);
  let left = r.left;
  box.style.top = `${Math.max(8, top)}px`;
  box.style.left = `${Math.max(8, left)}px`;
  const br = box.getBoundingClientRect();
  if (br.right > window.innerWidth - 8) box.style.left = `${Math.max(8, window.innerWidth - br.width - 8)}px`;
  if (br.bottom > window.innerHeight - 8) box.style.top = `${Math.max(8, r.top - br.height - 8)}px`;
}
function shotFor(h, chip) {
  const kind = chip.shotKind || chip.proof;
  return proofShots[`${h}:${kind}`] || proofShots[`${h}:${chip.proof}`] || null;
}
function previewNote(h, chip) {
  const kind = chip.shotKind || chip.proof;
  const st = proofStatus[`${h}:${kind}`] || proofStatus[`${h}:${chip.proof}`];
  if (chip.ok === false) return 'No screenshot: this action was not seen. Click the chip to re-check it.';
  if (st === 'pending') return 'Screenshot is still being captured.';
  if (st === 'failed') return 'Screenshot capture failed.';
  return 'Screenshot not ready yet.';
}
function safeChipHref(href) {
  try {
    const u = new URL(String(href || ''), 'https://x.com');
    if (u.protocol !== 'https:' || !['x.com','www.x.com','mobile.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(u.hostname.toLowerCase())) return null;
    return u.href;
  } catch { return null; }
}
function postIdFromHref(href) {
  try { return String(href || '').match(/\/status\/(\d+)/)?.[1] || null; } catch { return null; }
}
function bindChipPreview(el, h, chip) {
  el.addEventListener('mouseenter', () => {
    const shot = shotFor(h, chip);
    if (shot) showPreview(el, shot);
    else showPreview(el, null, previewNote(h, chip));
  });
  el.addEventListener('mouseleave', hidePreview);
  el.addEventListener('click', e => {
    hidePreview();
    if (chip.ok === false && chip.handle && chip.proof) {
      e.preventDefault();
      $('status').textContent = `Re-checking ${chip.proof} for @${h}…`;
      chrome.runtime.sendMessage({type:'REVERIFY_CHIP', handle:chip.handle, kind:chip.proof})
        .then(res => { if (!res?.ok) $('status').textContent = res?.error || 'Re-check failed.'; })
        .catch(err => { $('status').textContent = err.message || String(err); });
      return;
    }
    if (chip.handle && chip.proof) {
      chrome.runtime.sendMessage({type:'ARM_PROOF', handle:chip.handle, kind:chip.proof, postId:postIdFromHref(chip.href)}).catch(() => {});
    }
  });
}
function winnerItem(h, chips = [], detail) {
  const li = document.createElement('li'), a = document.createElement('a');
  a.href = `https://x.com/${encodeURIComponent(h)}`; a.target = '_blank'; a.rel = 'noreferrer'; a.textContent = '@' + h;
  const verified = detail?.verdict === 'verified';
  const badge = document.createElement('span'); badge.className = 'badge ' + (verified ? 'ok' : 'review');
  badge.textContent = verified ? 'VERIFIED' : 'NEEDS REVIEW';
  const box = document.createElement('div'); box.className = 'action-chips';
  for (const c of chips) {
    const href = safeChipHref(c.href);
    const chip = document.createElement(href ? 'a' : 'span');
    chip.className = 'action ' + (c.review ? 'review' : c.ok ? 'ok' : 'no');
    chip.textContent = (c.review ? '⚠ ' : c.ok ? '✓ ' : '✗ ') + c.label;
    if (c.title) chip.title = c.title;
    if (href) {chip.href = href; chip.target = '_blank'; chip.rel = 'noreferrer';}
    if (c.ok === false && c.proof) chip.title = (c.title ? c.title + ' · ' : '') + 'Click to re-check this action';
    if (c.proof) bindChipPreview(chip, h, c);
    box.append(chip);
  }
  li.append(a, ' ', badge, box);
  return li;
}
function winnerControls(h, chips = [], detail) {
  const row = document.createElement('div'); row.className = 'winner-control-row';
  const name = document.createElement('span'); name.textContent = '@' + h;
  const rd = document.createElement('button'); rd.type = 'button'; rd.className = 'redraw'; rd.textContent = 'Redraw';
  rd.disabled = busy; rd.setAttribute('aria-label', `Redraw @${h}`);
  rd.onclick = async () => {
    rd.disabled = true;
    const res = await chrome.runtime.sendMessage({type:'REDRAW', handle:h}).catch(e => ({ok:false, error:e.message}));
    $('status').textContent = res?.ok ? `Redrawing @${h}… (live re-check running)` : (res?.error || 'Redraw failed.');
  };
  row.append(name, ' ', rd, ...verifyParts(h, chips, detail, st));
  return row;
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text || '').split(/\s+/);
  let line = '', yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { ctx.fillText(line, x, yy); line = w; yy += lineHeight; }
    else line = test;
  }
  if (line) { ctx.fillText(line, x, yy); yy += lineHeight; }
  return yy;
}

async function renderWinnerImage() {
  const payload = payloadCache;
  if (!payload?.winners?.length) throw Error('No winners to export.');
  const W = 1600, pad = 72;
  const winners = payload.winners;
  const rowH = 118;
  const H = Math.max(900, 280 + winners.length * rowH + 140);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const bg = new Image();
  bg.src = 'assets/winners-bg.jpg';
  await bg.decode().catch(() => {});
  if (bg.width) {
    const scale = Math.max(W / bg.width, H / bg.height);
    const dw = bg.width * scale, dh = bg.height * scale;
    ctx.drawImage(bg, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, 0, W, H);
  }
  const fade = ctx.createRadialGradient(W/2, H/2, 80, W/2, H/2, Math.max(W, H) * 0.7);
  fade.addColorStop(0, 'rgba(10,8,20,0.45)'); fade.addColorStop(1, 'rgba(6,4,14,0.82)');
  ctx.fillStyle = fade; ctx.fillRect(0, 0, W, H);

  const cardX = 80, cardY = 56, cardW = W - 160, cardH = H - 112;
  ctx.fillStyle = 'rgba(12,12,20,0.88)';
  roundRect(ctx, cardX, cardY, cardW, cardH, 28); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2; ctx.stroke();

  ctx.fillStyle = '#ffb020';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText("ZIGGY'S GIVEAWAY PICKER", cardX + pad, cardY + 58);
  const titleGrad = ctx.createLinearGradient(cardX + pad, 0, cardX + pad + 420, 0);
  titleGrad.addColorStop(0, '#ff2bd6'); titleGrad.addColorStop(0.5, '#7b2cff'); titleGrad.addColorStop(1, '#ffb020');
  ctx.fillStyle = titleGrad;
  ctx.font = '800 72px system-ui, sans-serif';
  ctx.fillText('Winners', cardX + pad, cardY + 140);

  let y = cardY + 200;
  winners.forEach((h, i) => {
    ctx.fillStyle = '#f5f5f7';
    ctx.font = '800 36px system-ui, sans-serif';
    ctx.fillText(`${i + 1}.  @${h}`, cardX + pad, y);
    const verified = payload.winnerDetails?.[h]?.verdict === 'verified';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillStyle = verified ? '#3ddc84' : '#ffb020';
    ctx.fillText(verified ? 'VERIFIED' : 'NEEDS REVIEW', cardX + pad + 520, y - 8);
    const chips = payload.winnerChips?.[h] || [];
    let cx = cardX + pad, cy = y + 28;
    ctx.font = '700 18px system-ui, sans-serif';
    for (const c of chips) {
      const label = (c.review ? '⚠ ' : c.ok ? '✓ ' : '✗ ') + c.label;
      const tw = ctx.measureText(label).width + 22;
      if (cx + tw > cardX + cardW - pad) { cx = cardX + pad; cy += 34; }
      ctx.fillStyle = c.review ? 'rgba(255,176,32,0.16)' : c.ok ? 'rgba(61,220,132,0.16)' : 'rgba(255,77,109,0.16)';
      roundRect(ctx, cx, cy - 20, tw, 28, 14); ctx.fill();
      ctx.strokeStyle = c.review ? '#ffb020' : c.ok ? '#3ddc84' : '#ff4d6d';
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(label, cx + 11, cy);
      cx += tw + 8;
    }
    y = Math.max(y + rowH, cy + 50);
  });

  ctx.fillStyle = '#a0a0b0';
  ctx.font = '500 20px system-ui, sans-serif';
  const ok = winners.filter(h => payload.winnerDetails?.[h]?.verdict === 'verified').length;
  const bits = [`${ok} verified · ${winners.length - ok} need review`];
  if (payload.seed != null) bits.push(`Seed used: ${payload.seed}`);
  wrapText(ctx, bits.join('  ·  '), cardX + pad, Math.min(H - 120, y + 10), cardW - pad * 2, 28);
  const urls = Array.isArray(payload.postUrls) && payload.postUrls.length ? payload.postUrls
    : (payload.postUrl ? [payload.postUrl] : []);
  if (urls.length) wrapText(ctx, urls.join('   '), cardX + pad, H - 88, cardW - pad * 2, 26);
  return canvas;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function canvasBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error('Could not make image.')), 'image/png'));
}
async function copyWinnerImage() {
  const canvas = await renderWinnerImage();
  const blob = await canvasBlob(canvas);
  await navigator.clipboard.write([new ClipboardItem({'image/png': blob})]);
  $('status').textContent = 'Winner image copied. Paste it into an X post.';
}
async function downloadWinnerImage() {
  const canvas = await renderWinnerImage();
  const blob = await canvasBlob(canvas);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ziggy-giveaway-winners.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  $('status').textContent = 'Winner image downloaded. Ready to post on X.';
}

async function loadProofs(giveawayId) {
  proofShots = {}; proofStatus = {};
  if (!giveawayId) return;
  const key = `zgProof:${giveawayId}`;
  const saved = await chrome.storage.local.get([key, 'zgProofCache']);
  const g = saved[key] || (saved.zgProofCache?.giveaways || []).find(x => x.id === giveawayId);
  proofShots = {...(g?.shots || {})};
  proofStatus = g?.shotStatus || {};
  const folderShots = await zgReadFolderShots(giveawayId).catch(() => ({}));
  proofShots = {...(folderShots || {}), ...proofShots};
}

async function load() {
  const {zgWinners:payload, zgState:stNow} = await chrome.storage.local.get(['zgWinners','zgState']);
  st = stNow; busy = !!(st?.collecting || st?.picking);
  payloadCache = payload;
  // Status stays outside the screenshot card. Finished redraw history is not shown.
  const status = String(st?.status || '');
  $('status').textContent = /^Redraw:/.test(status) ? '' : status;
  if (!payload || !Array.isArray(payload.winners) || !payload.winners.length) {
    $('empty').classList.remove('hidden');
    $('list').classList.add('hidden');
    $('winnerControls').replaceChildren();
    $('btnCopyImg').disabled = $('btnDownloadImg').disabled = true;
    return;
  }
  await loadProofs(payload.giveawayId);
  $('empty').classList.add('hidden'); $('list').classList.remove('hidden');
  $('list').replaceChildren(...payload.winners.map(h => winnerItem(h, payload.winnerChips?.[h], payload.winnerDetails?.[h])));
  $('winnerControls').replaceChildren(...payload.winners.map(h => winnerControls(h, payload.winnerChips?.[h], payload.winnerDetails?.[h])));
  const ok = payload.winners.filter(h => payload.winnerDetails?.[h]?.verdict === 'verified').length;
  const bits = [`${ok} verified · ${payload.winners.length - ok} need review`];
  if (payload.seed != null) bits.push(`Seed used: ${payload.seed}`);
  if (payload.eligibleCount != null) bits.push(`Eligible pool: ${payload.eligibleCount}`);
  $('meta').textContent = bits.join(' · ');
  const urls = Array.isArray(payload.postUrls) && payload.postUrls.length ? payload.postUrls
    : (payload.postUrl ? [payload.postUrl] : []);
  if (urls.length) $('post').textContent = urls.join('\n');
  $('btnCopyImg').disabled = $('btnDownloadImg').disabled = false;
}

const fail = err => {
  $('empty').classList.remove('hidden');
  $('empty').textContent = 'Could not load winners: ' + (err?.message || String(err));
};
$('btnCopyImg').onclick = () => copyWinnerImage().catch(e => { $('status').textContent = e.message || String(e); });
$('btnDownloadImg').onclick = () => downloadWinnerImage().catch(e => { $('status').textContent = e.message || String(e); });
window.addEventListener('scroll', hidePreview, true);
// Stay in sync with redraws/second-pass updates from the picker.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.zgWinners || changes.zgState || changes.zgProofCache || changes.zgProofIndex || Object.keys(changes).some(k => k.startsWith('zgProof:')))) load().catch(fail);
});
load().catch(fail);
