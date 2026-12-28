// vibe coded by @ZiggysGlizzy on X
/*
 * Service worker: owns every job (collect, pick, stop) and all saved state.
 * Read-only toward X: it opens X pages in the user's own Chrome, asks content.js
 * to read handles from the rendered page, and never posts, follows, likes or DMs.
 */
'use strict';
importScripts('proof-folder.js');


const DEFAULT_FORM = {postUrl:'', requireFollow:true, followHandles:[], requireLike:true,
  requireComment:false, repostMode:'repostOrQuote',
  requireRepost:false, requireQuote:false, requireRepostOrQuote:true,
  excludeHandles:[], winnerCount:1, seedText:'', sweeps:2};
const REPOST_MODES = new Set(['off','repost','quote','repostOrQuote']);
const FOLLOW_TIMEOUT_MS = 150000;        // one winner's following check (hung checks are skipped)
const SCAN_TIMEOUT_MS = 35 * 60 * 1000;  // safety ceiling for a big likes/reposts/replies scan
const VERIFY_SCAN_TIMEOUT_MS = 3 * 60 * 1000; // live re-check of one list during Pick (must not hang for 35m)
const MAX_SECOND_PASS_ROUNDS = 12;       // live re-check rounds per draw/redraw (stops endless repicks)
const LEGACY_FORM_KEYS = ['bonusFollows','mainAccount','bonusHandles','bonusDraft'];

let state, writeQueue = Promise.resolve(), job = null, stopFlag = false;

const norm = h => String(h || '').trim().replace(/^@+/, '').toLowerCase();
const PROTO_HANDLE_KEYS = new Set(['__proto__','prototype','constructor','tostring','valueof','hasownproperty','isprototypeof','propertyisenumerable','tolocalestring']);
const valid = h => /^[a-z0-9_]{1,15}$/.test(h) && !PROTO_HANDLE_KEYS.has(h);
const delay = ms => new Promise(r => setTimeout(r, ms));
const panelUrl = () => chrome.runtime.getURL('panel.html');
const isFollowScan = mode => ['following','profileFollow','postCounts'].includes(mode);
const clone = v => JSON.parse(JSON.stringify(v));
const X_HOSTS = new Set(['x.com','www.x.com','mobile.x.com','twitter.com','www.twitter.com','mobile.twitter.com']);
const hasOwn = (obj, key) => !!obj && Object.prototype.hasOwnProperty.call(obj, key);
const emptyMap = () => Object.create(null);
const scanHandles = res => [...new Set((res?.handles || []).map(norm).filter(valid))];
function safeXHref(href) {
  try {
    const raw = String(href || '').trim();
    if (!raw) return null;
    const u = new URL(raw, 'https://x.com');
    if (u.protocol !== 'https:' || !X_HOSTS.has(u.hostname.toLowerCase())) return null;
    return u.href;
  } catch { return null; }
}
function isXPageUrl(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' && X_HOSTS.has(u.hostname.toLowerCase());
  } catch { return false; }
}

/*
 * V0.9 -> V1.0 migration of the removed "bonus point follows" feature. Non-destructive:
 * existing must-follow chips are kept as-is. A V0.9 main account that was a HARD requirement
 * (bonus on + Must follow on) stays required by becoming a chip. Bonus-only handles were never
 * required, so they are NOT turned into new requirements; they are reported back as a notice.
 */
function migrateLegacyForm(raw) {
  const f = {...(raw || {})}, notice = [];
  if (LEGACY_FORM_KEYS.some(k => k in f)) {
    const follows = [...(f.followHandles || [])].map(norm).filter(valid);
    const main = valid(norm(f.mainAccount)) ? norm(f.mainAccount) : '';
    if (f.bonusFollows && f.requireFollow !== false && main && !follows.includes(main)) follows.push(main);
    const optional = [...(f.bonusHandles || []), ...(f.bonusFollows && f.requireFollow === false ? [main] : [])]
      .map(norm).filter(valid).filter(h => !follows.includes(h));
    notice.push(...new Set(optional));
    f.followHandles = follows;
    for (const k of LEGACY_FORM_KEYS) delete f[k];
  }
  return {form:f, legacyBonusHandles:notice};
}

// Load saved state once per worker start; migrate older saved shapes.
const ready = (async () => {
  const saved = await chrome.storage.local.get('zgState');
  state = Object.assign({form:DEFAULT_FORM, eligible:[], buckets:{}, status:'Ready to collect.',
    collecting:false, picking:false, winners:[], winnerChips:{}, winnerDetails:{}, draw:null, seed:null,
    separateTab:true, ownedTabs:[], legacyBonusHandles:[]}, saved.zgState || {});
  const m = migrateLegacyForm(state.form);
  if (m.legacyBonusHandles.length) state.legacyBonusHandles = [...new Set([...(state.legacyBonusHandles||[]), ...m.legacyBonusHandles])];
  // Drop any invalid saved must-follow handle rather than failing worker start-up.
  state.form = cleanForm({...m.form, followHandles:(m.form.followHandles||[]).map(norm).filter(valid)});
  if (state.collectedForm) state.collectedForm = cleanForm(migrateLegacyForm(state.collectedForm).form);
  delete state.chips; delete state.verifyCache; // pre-V0.6 chips; V0.9 follow cache (not used by V1.0)
  // A worker/browser restart cannot resume an in-flight DOM scan safely.
  if (state.collecting || state.picking || state.ownedTabs.length) {
    for (const id of state.ownedTabs) await chrome.tabs.remove(id).catch(() => {});
    state.collecting = state.picking = false; state.ownedTabs = [];
    state.status = 'Previous operation interrupted. Saved pools retained; collect again if incomplete.';
  }
  state.verifying = null;
  await chrome.storage.local.set({zgState:state});
})();

// Serialized state writes, broadcast to any open popup/panel.
function patch(values) {
  const next = writeQueue.then(async () => {await ready; Object.assign(state, values);
    try { await chrome.storage.local.set({zgState:state}); }
    catch (e) {
      const msg = String(e && e.message || e);
      if (/quota|quota_bytes/i.test(msg)) {
        state.status = (state.status || '') + ' Chrome storage is full, so the latest progress may not have been saved.';
      } else throw e;
    }
    chrome.runtime.sendMessage({type:'PROGRESS', status:state.status}).catch(() => {});
  });
  writeQueue = next.catch(() => {}); return next;
}

// Normalize the form coming from the UI (or old saved state). Unknown legacy keys are dropped.
function cleanForm(raw) {
  const f = {...DEFAULT_FORM, ...raw};
  for (const k of LEGACY_FORM_KEYS) delete f[k];
  f.followHandles = [...new Set((f.followHandles || []).map(norm))];
  if (f.followHandles.some(h => !valid(h))) throw Error('Invalid must-follow handle.');
  const ex = Array.isArray(raw?.excludeHandles) ? raw.excludeHandles : (raw?.excludeHandle ? [raw.excludeHandle] : []);
  f.excludeHandles = [...new Set(ex.map(norm).filter(valid))];
  delete f.excludeHandle;
  f.seedText = String(raw?.seedText ?? f.seedText ?? '').trim();
  f.winnerCount = Math.max(1, Math.min(50, Number.parseInt(f.winnerCount,10) || 1));
  f.sweeps = Math.max(1, Math.min(3, Number.parseInt(f.sweeps,10) || 2)); // Collect sweeps 1–3, default 2
  // V1.8: one of Repost / Quote / Repost or Quote (or off). Migrate older saved shapes.
  // Only trust repostMode when the caller set it — DEFAULT_FORM's value must not skip migration.
  let mode = raw && Object.prototype.hasOwnProperty.call(raw, 'repostMode')
    ? String(raw.repostMode || '').trim() : '';
  if (!REPOST_MODES.has(mode)) {
    const hadSeparate = raw && ('requireRepost' in raw || 'requireQuote' in raw);
    const rr = !!(raw?.requireRepost);
    const rq = !!(raw?.requireQuote);
    if (hadSeparate) {
      // V1.7 dual switches (+ and/or) → discrete mode. "Both required" folds into combined.
      if (rr && rq) mode = 'repostOrQuote';
      else if (rr) mode = 'repost';
      else if (rq) mode = 'quote';
      else mode = 'off';
    } else if (raw && Object.prototype.hasOwnProperty.call(raw, 'requireRepostOrQuote')) {
      mode = raw.requireRepostOrQuote ? 'repostOrQuote' : 'off';
    } else {
      mode = 'repostOrQuote'; // default matches the old combined rule
    }
  }
  f.repostMode = mode;
  f.requireRepost = mode === 'repost';
  f.requireQuote = mode === 'quote';
  f.requireRepostOrQuote = mode === 'repostOrQuote';
  delete f.groupMode;
  const lines = Array.isArray(raw?.postUrls) && raw.postUrls.length
    ? raw.postUrls.map(u => String(u ?? ''))
    : [raw?.postUrl != null ? String(raw.postUrl) : (f.postUrl || '')];
  f.postUrl = lines.find(u => u.trim()) || lines[0] || '';
  if (lines.length > 1) f.postUrls = lines; else delete f.postUrls;
  return f;
}

// Accounts every winner must follow (all of them). Follow required off: none.
const hardFollows = f => f.requireFollow ? f.followHandles : [];

// Canonical https://x.com/{user}/status/{id} for a pasted x.com/twitter.com post link.
function postBase(url) {
  const u = new URL(url);
  const m = u.pathname.match(/^\/([\w]{1,15})\/status\/(\d+)\/?$/);
  if (!['x.com','www.x.com','mobile.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(u.hostname) || !m) throw Error('Enter a valid X post link.');
  return `https://x.com/${m[1]}/status/${m[2]}`;
}
const tryPostBase = url => {try {return postBase(String(url || '').trim());} catch {return null;}};
// Typed lines as saved (may include blanks). Old single postUrl loads as a one-line list.
const postLines = f => Array.isArray(f?.postUrls) && f.postUrls.length
  ? f.postUrls.map(u => String(u ?? ''))
  : [f?.postUrl != null ? String(f.postUrl) : ''];
// Valid unique canonical links; blank, duplicate and invalid lines are ignored.
function postList(f) {
  const out = [], seen = new Set();
  for (const line of postLines(f)) {
    const base = tryPostBase(line);
    if (!base) continue;
    const key = base.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); out.push(base);
  }
  return out;
}
const samePosts = (a,b) => postList(a).join('\n') === postList(b).join('\n');
const postAuthor = url => {try {return norm(new URL(postBase(url)).pathname.split('/')[1]);} catch {return '';}};

function check(token) {if (stopFlag || job !== token) throw Error('Stopped.');}

/*
 * Show the picker tab. Always a soft tab switch (tabs.update active) so scans never
 * yank Chrome windows around. focusWindow is only for an explicit user click
 * (toggle / "Open picker tab"), where bringing that tab's window forward is wanted.
 */
async function openPanel(active = true, focusWindow = false) {
  const existing = (await chrome.tabs.query({})).find(t => t.url === panelUrl());
  const tab = existing ? (active ? await chrome.tabs.update(existing.id,{active:true}) : existing)
    : await chrome.tabs.create({url:panelUrl(), active});
  if (focusWindow && tab?.windowId != null) await chrome.windows.update(tab.windowId,{focused:true}).catch(() => {});
}

/*
 * Open one X page, keep it the selected tab for the whole step (Chrome throttles
 * background tabs, which stalls scrolling), run one content.js scan, then close it.
 */
async function page(token,url,mode,options={}) {
  check(token);
  const tab = await chrome.tabs.create({url,active:false}); token.tabs.add(tab.id);
  let timer, expired = false;
  const assertActive = () => {check(token); if (expired) throw Error('X scan timed out.');};
  try {
    const scan = async () => {
      await chrome.tabs.update(tab.id,{active:true}); assertActive();
      await patch({ownedTabs:[...token.tabs]}); assertActive();
      const started = Date.now();
      while ((await chrome.tabs.get(tab.id)).status !== 'complete') {
        assertActive();
        if (Date.now()-started > 60000) throw Error('X page load timed out.');
        await delay(300);
      }
      await delay(1000); assertActive();
      try {await chrome.tabs.sendMessage(tab.id,{type:'PING'});}
      catch {
        assertActive();
        await chrome.scripting.executeScript({target:{tabId:tab.id},files:['page-hook.js'],world:'MAIN'}).catch(()=>{});
        await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']});
      }
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:['page-hook.js'],world:'MAIN'}).catch(()=>{});
      assertActive();
      // content.js acks immediately and reports the result later via PAGE_RESULT.
      const completion = new Promise((resolve,reject) => token.pending.set(tab.id,{resolve,reject}));
      completion.catch(() => {});
      const ack = await chrome.tabs.sendMessage(tab.id,{type:'COLLECT_PAGE',mode,options:{...options,jobId:token.id}});
      assertActive();
      const result = ack?.started ? await completion : ack;
      assertActive();
      if (!result?.ok) throw Error(result?.error || 'X collection failed.');
      return result;
    };
    // The outer deadline covers load, injection, ack and result, so a hung check always ends.
    const deadline = new Promise((_,reject) => {
      timer = setTimeout(() => {
        expired = true;
        chrome.tabs.sendMessage(tab.id,{type:'ABORT'}).catch(() => {});
        reject(Error(options.timeoutMs ? `timed out (${Math.round(options.timeoutMs/1000)} seconds)` : isFollowScan(mode) ? (mode==='postCounts' ? 'Reading public totals timed out (150 seconds).' : 'Following verification timed out (150 seconds).') : 'X scan exceeded the 35-minute safety timeout.'));
      }, options.timeoutMs || (isFollowScan(mode) ? FOLLOW_TIMEOUT_MS : SCAN_TIMEOUT_MS));
    });
    return await Promise.race([scan(),deadline]);
  } finally {
    expired = true; clearTimeout(timer);
    token.pending.get(tab.id)?.reject(Error('X scan finished or cancelled.'));
    token.pending.delete(tab.id);
    token.tabs.delete(tab.id); await chrome.tabs.remove(tab.id).catch(() => {});
    if (job === token) {
      await patch({ownedTabs:[...token.tabs]});
      // Companion setting OFF: softly reselect the picker between steps.
      if (!state.separateTab && !stopFlag) await openPanel();
    }
  }
}

const excluded = (form,h) => form.excludeHandles.includes(h);

// Repost/Quote mode check (one of three discrete modes). Safe on missing lists.
function repostModeOK(h, f, b) {
  const mode = f.repostMode || (f.requireRepost ? 'repost' : f.requireQuote ? 'quote' : f.requireRepostOrQuote ? 'repostOrQuote' : 'off');
  if (mode === 'off') return true;
  const reposted = new Set(b.reposted || []);
  const quoted = new Set(b.quoted || []);
  const rq = new Set([...(b.repostOrQuote || []), ...reposted, ...quoted]);
  if (mode === 'repost') return reposted.has(h);
  if (mode === 'quote') return quoted.has(h);
  return rq.has(h); // repostOrQuote
}

function pool(buckets, form) {
  const b = buckets || {};
  const sets = [];
  if (form.requireLike) sets.push(b.liked || []);
  if (form.requireComment) sets.push(b.commented || []);
  if (form.requireRepost) sets.push(b.reposted || []);
  if (form.requireQuote) sets.push(b.quoted || []);
  if (form.requireRepostOrQuote) sets.push(b.repostOrQuote || [], b.reposted || [], b.quoted || []);
  return [...new Set(sets.flat())].filter(h => valid(h) && !excluded(form,h) && engagementOK(h,form,b)).sort();
}

// AND across like / comment / the chosen repost mode.
function engagementOK(h,f,b) {
  const buckets = b || {};
  return (!f.requireLike || (buckets.liked||[]).includes(h)) &&
    (!f.requireComment || (buckets.commented||[]).includes(h)) &&
    repostModeOK(h,f,buckets) && !excluded(f,h);
}


/*
 * Winner chips. Active draw rules show their LIVE second-pass result; scraped buckets for
 * rules that were not active still show the collected green/red chip (V0.9 behavior).
 * V1.10: engagement chips link to where that person did the action. Likes open the post's
 * likes list with a highlight hash so content.js can scroll to their row.
 */
const RULE_LABELS = {like:'liked', comment:'commented', repost:'reposted', quote:'quoted', repostOrQuote:'reposted or quoted'};
const PROOF_CACHE_LIMIT = 3;
const proofHash = (kind, h) => `#zg-proof=${encodeURIComponent(`${kind}:${h}`)}`;
function listHref(base, kind, h) {
  if (!base) return null;
  if (kind === 'like') return `${base}/likes${proofHash('like', h)}`;
  if (kind === 'repost') return `${base}/retweets${proofHash('repost', h)}`;
  if (kind === 'quote') return `${base}/quotes${proofHash('quote', h)}`;
  if (kind === 'comment') return `${base}${proofHash('comment', h)}`;
  if (kind === 'repostOrQuote') return `${base}/retweets${proofHash('repostOrQuote', h)}`;
  return base;
}
function chipProof(h, kind, f, proofs) {
  const rec = hasOwn(proofs, h) ? proofs[h]?.[kind] : null;
  if (rec?.href) {
    const href = safeXHref(rec.href);
    if (href) return href.includes('#') ? href : href + (kind === 'quote' || kind === 'comment' ? '' : proofHash(kind, h));
  }
  const posts = postList(f);
  const base = rec?.post || posts[0] || tryPostBase(f.postUrl);
  if (kind === 'repostOrQuote') {
    if (hasOwn(proofs, h) && proofs[h]?.quote) return chipProof(h, 'quote', f, proofs);
    if (hasOwn(proofs, h) && proofs[h]?.repost) return chipProof(h, 'repost', f, proofs);
  }
  return listHref(base, kind === 'repostOrQuote' && (f.repostMode === 'quote' || f.requireQuote) ? 'quote' : kind, h);
}
function actionChips(h,f,b,detail,proofs) {
  const chips = [], base = (postList(f)[0] || tryPostBase(f.postUrl)), rules = detail?.rules || {};
  const add = (chip, kind) => {
    if (kind) { chip.proof = kind; chip.handle = h; chip.href = safeXHref(chip.href || chipProof(h, kind, f, proofs)); }
    chips.push(chip);
  };
  for (const [t,r] of Object.entries(detail?.follows || {})) {
    if (r.state === 'confirmed') add({label:`follows @${t} · ${r.path.replaceAll('-',' ')}`, ok:true, href:`https://x.com/${h}${proofHash('follow', h)}`, follow:t, proof:'follow', handle:h, shotKind:`follow:${t}`});
    // V1.4 Verify followage: viewer is @t and the profile clearly has no "Follows you" tag. Red, never auto-removed.
    else if (r.state === 'notFollowing') chips.push({label:`not following @${t} (no Follows you tag)`, ok:false, href:`https://x.com/${t}`, title:r.reason, follow:t});
    else chips.push({label:`needs review on following @${t}`, review:true, href:`https://x.com/${t}`, title:r.reason, follow:t});
  }
  const ruleChip = (key,url) => {
    const r = rules[key];
    const href = chipProof(h, key, f, proofs) || url;
    if (r.state === 'confirmed') add({label:`${RULE_LABELS[key]} · live`, ok:true, href}, key);
    else if (r.state === 'review') add({label:`needs review: ${RULE_LABELS[key]}`, review:true, href, title:r.reason}, key);
    else add({label:`${RULE_LABELS[key]} · not seen live`, ok:false, title:r.reason, href}, key);
  };
  if (rules.like) ruleChip('like',`${base}/likes`);
  else if (b.liked) add({label:'liked', ok:(b.liked||[]).includes(h)}, 'like');
  if (rules.repost) ruleChip('repost',`${base}/retweets`);
  else if (b.reposted) add({label:'reposted', ok:(b.reposted||[]).includes(h)}, 'repost');
  if (rules.quote) ruleChip('quote', `${base}/quotes`);
  else if (b.quoted) add({label:'quoted', ok:(b.quoted||[]).includes(h)}, 'quote');
  if (rules.repostOrQuote) ruleChip('repostOrQuote',`${base}/retweets`);
  else if (!rules.repost && !rules.quote && (b.reposted || b.quoted || b.repostOrQuote))
    add({label:'reposted or quoted', ok:[...(b.reposted||[]),...(b.quoted||[]),...(b.repostOrQuote||[])].includes(h)}, 'repostOrQuote');
  if (rules.comment) ruleChip('comment',base);
  else if (b.commented) add({label:'commented', ok:(b.commented||[]).includes(h)}, 'comment');
  return chips;
}

// Stable seeded Fisher–Yates (mulberry32) over the sorted unique handles.
function seededOrder(items, seed) {
  let a = seed >>> 0;
  const rand = () => {a = (a + 0x6d2b79f5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15),t|1); t ^= t + Math.imul(t ^ (t >>> 7),t|61);
    return ((t ^ (t >>> 14)) >>> 0)/4294967296;};
  const out = [...new Set(items)].sort();
  for (let i=out.length-1;i>0;i--) {const j=Math.floor(rand()*(i+1)); [out[i],out[j]]=[out[j],out[i]];}
  return out;
}


// Collect each enabled engagement list into its own bucket, in f.sweeps (1–3) sweeps per Collect.
// Later sweeps re-read the same enabled lists and MERGE (dedupe) into earlier buckets; nothing
// is cleared between sweeps. All sweeps use the same rule snapshot `f`. Stop/error keeps what finished.
async function collect(token,f) {
  const SWEEPS = f.sweeps;
  const posts = postList(f);
  if (!posts.length) throw Error('Enter a valid X post link.');
  const multi = posts.length > 1;
  const buckets = {}, followHints = emptyMap(), diagnostics = {};
  const postBuckets = Object.fromEntries(posts.map(u => [u, {}]));
  let sweep = 1;
  /*
   * Persistent sweep log (saved in zgState like the lists themselves; counts only, no handles).
   * Per sweep: per action raw handles read this sweep, NEW to that action's merged list, merged total;
   * repost-or-quote combined; and NEW unique people across all enabled lists (Set union delta).
   * Multiple posts: per-post entries plus a combined total (each person counted once).
   */
  const unionOf = (b=buckets) => new Set(['liked','reposted','quoted','commented'].flatMap(k => b[k] || []));
  const sweepLog = multi ? {sweeps:SWEEPS, posts:posts.map(url => ({url, entries:[]})), combined:{entries:[]}}
    : {sweeps:SWEEPS, entries:[]};
  let entry = null;
  const beginEntry = (b, list) => {
    const e = {sweep, status:'in-progress', actions:{}, rqStart:(b.repostOrQuote || []).length, unionStart:unionOf(b).size, unionNew:0, unionTotal:unionOf(b).size};
    list.push(e); return e;
  };
  const snapshotCombined = (status='complete', error) => {
    const actions = {};
    for (const [k,v] of Object.entries(buckets)) if (Array.isArray(v)) actions[k] = {raw:v.length, new:v.length, total:v.length, capped:false};
    const u = unionOf().size;
    sweepLog.combined = {entries:[{sweep:1, status, actions, rqStart:0, unionStart:0, unionNew:u, unionTotal:u, ...(error ? {error} : {})}]};
  };
  const absorb = (b,e,key,fresh,diag) => {
    const before = (b[key] || []).length;
    b[key] = [...new Set([...(b[key] || []), ...fresh])];
    if (b.reposted && b.quoted) b.repostOrQuote = [...new Set([...b.reposted,...b.quoted])];
    e.actions[key] = {raw:fresh.length, new:b[key].length-before, total:b[key].length, capped:!!diag?.capped};
    if (b.repostOrQuote && (key==='quoted' || key==='reposted'))
      e.actions.repostOrQuote = {new:b.repostOrQuote.length-e.rqStart, total:b.repostOrQuote.length};
    const u = unionOf(b).size; e.unionNew = u - e.unionStart; e.unionTotal = u;
    return before;
  };
  try {
  for (let i = 0; i < posts.length; i++) {
    const base = posts[i], local = postBuckets[base];
    const postEntries = multi ? sweepLog.posts[i].entries : sweepLog.entries;
    for (sweep = 1; sweep <= SWEEPS; sweep++) {
      entry = beginEntry(multi ? local : buckets, postEntries);
      await patch({sweepLog:clone(sweepLog)});
      const tag = multi ? `Sweep ${sweep}/${SWEEPS} · Post ${i+1}/${posts.length}` : `Sweep ${sweep}/${SWEEPS}`;
      async function scan(key,url,mode,opts={}) {
        check(token); await patch({status:`${tag} · Collecting ${mode}…`});
        const res = await page(token,url,mode,opts); check(token);
        const fresh = scanHandles(res);
        const before = multi ? (buckets[key] || []).length : 0;
        absorb(multi ? local : buckets, entry, key, fresh, res.diagnostics);
        if (multi) {
          buckets[key] = [...new Set([...(buckets[key] || []), ...fresh])];
          if (buckets.reposted && buckets.quoted) buckets.repostOrQuote = [...new Set([...buckets.reposted,...buckets.quoted])];
        }
        const added = multi ? buckets[key].length - before : entry.actions[key].new;
        const diagKey = multi ? `${key}#${sweep}#${i}` : `${key}#${sweep}`;
        Object.assign(followHints,res.followHints || {}); diagnostics[diagKey] = res.diagnostics;
        await patch({buckets:{...buckets}, eligible:pool(buckets,f), followHints:{...followHints}, diagnostics:{...diagnostics}, sweepLog:clone(sweepLog),
          status:`${tag} · ${mode}: ${buckets[key].length} total (+${added} new)${res.diagnostics?.capped ? ' (safety limit reached)' : ''}.`});
      }
      if (f.requireLike) await scan('liked',`${base}/likes`,'likes');
      if (f.requireRepost || f.requireRepostOrQuote) await scan('reposted',`${base}/retweets`,'retweets');
      if (f.requireQuote || f.requireRepostOrQuote) await scan('quoted',`${base}/quotes`,'quotes');
      if (f.requireComment) await scan('commented',base,'replies',{postId:base.split('/').pop(),includeProbableSpam:true,preferAllReplies:true});
      entry.status = 'complete'; await patch({sweepLog:clone(sweepLog)});
    }
  }
    if (multi) {snapshotCombined(); await patch({sweepLog:clone(sweepLog)});}
  } catch(err) {
    // Stop/error: the running sweep is marked interrupted; its finished scans stay listed as partial.
    if (entry && entry.status !== 'complete') {entry.status = 'interrupted'; entry.error = err.message;}
    if (multi) snapshotCombined('interrupted', err.message);
    if (!job || job === token) await patch({sweepLog:clone(sweepLog)});
    throw err;
  }
  sweep = SWEEPS;
  // Comments-only draws: best-effort follower hints. Hints never exclude anyone; Pick still verifies.
  if (f.requireFollow && f.requireComment && !f.requireLike && !f.requireRepost && !f.requireQuote && !f.requireRepostOrQuote) {
    for (const target of pool(buckets,f).length ? hardFollows(f) : []) {
      await patch({status:`Comments-only: reading @${target}'s followers (best effort)…`});
      const res = await page(token,`https://x.com/${target}/followers`,'followers',{want:pool(buckets,f),maxIdleRounds:30,maxRounds:1500});
      check(token); diagnostics[`followers:${target}`] = res.diagnostics;
      followHints[target] = scanHandles(res);
      await patch({followHints:{...followHints},diagnostics:{...diagnostics}});
    }
  }
  check(token); const eligible = pool(buckets,f);
  await patch({eligible,buckets, collectedForm:f, status:`Collection done (${SWEEPS} sweep${SWEEPS>1?'s':''} merged): ${eligible.length} unique candidates. Reading public totals for coverage…`});
  // Coverage is informational only. A failure here never discards lists or blocks Pick.
  const need = [f.requireLike && 'likes', f.requireComment && 'replies', (f.requireRepost || f.requireRepostOrQuote) && 'reposts', (f.requireQuote || f.requireRepostOrQuote) && 'quotes'].filter(Boolean);
  const readTotals = async (base, localBuckets) => {
    const r = await attempt(token,base,'postCounts',{postId:base.split('/').pop(),author:postAuthor(base),need,retries:4,retryMs:1500});
    const error = r.error ? `Could not read public totals: ${r.error}` : (!r.res?.found ? 'Original post not found on the page; public totals unavailable' : '');
    return {r, error, report:coverageReport(localBuckets,f,r.res?.found ? r.res.counts : null,error,r.res?.reasons || {}, r.res?.attempts || 0)};
  };
  let coverage;
  if (!multi) {
    await patch({status:'Reading the post’s public totals (likes, reposts, quotes, replies) for coverage…'});
    coverage = (await readTotals(posts[0], buckets)).report;
  } else {
    const parts = [];
    for (let i = 0; i < posts.length; i++) {
      await patch({status:`Reading public totals for coverage (${i+1}/${posts.length})…`});
      const read = await readTotals(posts[i], postBuckets[posts[i]]);
      parts.push({url:posts[i], counts:read.r.res?.found ? read.r.res.counts : null, error:read.error, reasons:read.r.res?.reasons || {}, attempts:read.r.res?.attempts || 0, report:read.report});
    }
    const keys = ['likes','reposts','quotes','replies','repostButton'];
    const summed = {}, reasons = {};
    for (const k of keys) {
      const got = parts.map(p => p.counts?.[k]).filter(c => c && c.value != null);
      summed[k] = got.length === parts.length && parts.length
        ? {value:got.reduce((n,c)=>n+c.value,0), approx:got.some(c=>c.approx), inferred:got.some(c=>c.inferred), source:'sum of posts'} : null;
      if (!summed[k]) reasons[k] = parts.map(p => p.reasons[k] || p.error).filter(Boolean).join('; ') || 'a post total was unavailable';
    }
    const anyErr = parts.every(p => p.error) ? parts.map(p => p.error).join('; ') : '';
    coverage = coverageReport(buckets,f,summed,anyErr,reasons,Math.max(0,...parts.map(p=>p.attempts)));
    coverage.posts = parts.map(p => ({url:p.url, ...p.report}));
  }
  await patch({eligible,buckets,collectedForm:f,coverage,collecting:false,
    status:`Collection done (${SWEEPS} sweep${SWEEPS>1?'s':''} merged): ${eligible.length} unique candidates. ${coverage.summary} Pick verifies all enabled rules.`});
}

/*
 * Coverage ESTIMATE (informational; never affects eligibility, draw or re-checks).
 * Per enabled rule: collected UNIQUE handles ÷ public ACTION total read from the original post.
 * Public totals count actions (one person can reply/quote many times; overlap across rules), so
 * these are proxies, not "% of people captured". Unreadable totals are 'unavailable', never 0.
 * counts: {likes, reposts, quotes, replies, repostButton} each {value, approx} or null.
 */
function coverageReport(buckets,f,counts,error='',reasons={},attempts=0) {
  const rows = [], len = k => (buckets[k] || []).length;
  const fmt = c => c ? `${c.approx ? '≈' : ''}${c.value.toLocaleString('en-US')}` : 'unavailable';
  const row = (rule,label,collected,total,note='',reason='') => {
    const r = {rule,label,collected,total:total||null,pct:null,flag:'',note,reason:total?'':(reason||error||'not read')};
    if (!total) r.flag = 'unavailable';
    else if (total.value === 0) r.flag = collected ? 'mismatch' : 'zero';
    else {
      r.pct = Math.round(collected / total.value * 1000) / 10;
      if (collected > total.value) r.flag = total.approx ? 'over-approx' : 'mismatch';
      else if (total.approx) r.flag = 'approx';
    }
    r.text = `${label}: ${collected} collected handles vs ${fmt(total)} public ${note || 'actions'}` +
      (r.pct != null ? ` → ${r.flag==='approx'||r.flag==='over-approx' ? '≈' : ''}${r.pct}% proxy` : '') +
      ({unavailable:' (public total unavailable — not counted as 0)', zero:' (public total 0; no %)',
        mismatch:' ⚠ more handles than the public total — counts may be stale/hidden or lists include extra rows',
        'over-approx':' ⚠ above an abbreviated public total', approx:' (public total abbreviated)'}[r.flag] || '') +
      (total?.inferred ? ' [hidden 0 inferred from an empty stat control]' : '') +
      (total?.source ? ` [source: ${total.source}]` : '') + (r.reason ? ` [why: ${r.reason}]` : '');
    rows.push(r); return r;
  };
  const c = counts || {};
  if (f.requireLike) row('like','Likes',len('liked'),c.likes,'likes',reasons.likes);
  if (f.requireRepost || f.requireQuote || f.requireRepostOrQuote) {
    if (f.requireRepost || f.requireRepostOrQuote) row('repost','Reposts (component)',len('reposted'),c.reposts,'reposts',reasons.reposts);
    if (f.requireQuote || f.requireRepostOrQuote) row('quote','Quotes (component)',len('quoted'),c.quotes,'quotes',reasons.quotes);
    // Combined only when both totals come from separately labelled Reposts and Quotes counts.
    const both = c.reposts && c.quotes ? {value:c.reposts.value + c.quotes.value, approx:c.reposts.approx || c.quotes.approx, source:'Reposts link + Quotes link'} : null;
    row('repostOrQuote','Reposts + quotes (combined)',len('repostOrQuote'),both,
      both ? 'reposts+quotes' : 'reposts+quotes (needs both labelled totals)',
      [!c.reposts && 'Reposts total missing', !c.quotes && 'Quotes total missing'].filter(Boolean).join('; '));
  }
  if (f.requireComment) row('comment','Replies',len('commented'),c.replies,'replies',reasons.replies);
  // Overall: union of collected handles (unique people captured) with NO denominator, plus an
  // action-count proxy = Σ collected handles ÷ Σ public totals over likes, reposts+quotes, replies.
  const keys = [f.requireLike && 'liked', (f.requireRepost || f.requireQuote || f.requireRepostOrQuote) && 'repostOrQuote', f.requireComment && 'commented'].filter(Boolean);
  const union = new Set(keys.flatMap(k => buckets[k] || [])).size;
  const parts = rows.filter(r => ['like','repostOrQuote','comment'].includes(r.rule));
  const ready = parts.length && parts.every(r => r.total);
  const num = parts.reduce((n,r) => n + r.collected, 0), den = ready ? parts.reduce((n,r) => n + r.total.value, 0) : 0;
  const allZero = !error && !!ready && den === 0;
  const overall = {union, actionProxyPct: ready && den > 0 ? Math.round(num/den*1000)/10 : null,
    approx: parts.some(r => r.total?.approx), complete: !!ready, allZero,
    missing: parts.filter(r => !r.total).map(r => r.label)};
  const summary = error ? `Coverage unavailable (${error}).`
    : allZero ? 'Coverage: every required public total read as 0 — no percentage.'
    : overall.actionProxyPct != null ? `Coverage action proxy ${overall.approx ? '≈' : ''}${overall.actionProxyPct}% (estimate, not % of people).`
    : `Coverage partial: public total unavailable for ${overall.missing.join(', ')}.`;
  return {state: error ? 'unavailable' : allZero ? 'zero' : ready ? 'ok' : 'partial', error, rows, overall, summary,
    repostButton: c.repostButton || null, attempts, at: Date.now()};
}

/*
 * LIVE follow check for one candidate (never cached). The post author gets the fast profile
 * "Follows you" proof, accepted ONLY when the logged-in viewer's own handle equals that author.
 * Everything still unresolved shares ONE scan of the candidate's /following list.
 * Not seen / incomplete / timed out => 'review' (never a disqualification, never "confirmed").
 */
async function verifyFollowLive(token,candidate,targets,f) {
  const follows = emptyMap(), authors = [...new Set(postList(f).map(postAuthor).filter(Boolean))];
  const status = text => patch({status:`Second pass · @${candidate}: ${text}`});
  const wanted = authors.filter(a => targets.includes(a));
  if (wanted.length) {
    await status(`checking profile “Follows you” for ${wanted.map(a=>'@'+a).join(', ')}…`);
    const p = await attempt(token,`https://x.com/${candidate}`,'profileFollow',{candidate});
    for (const author of wanted) {
      if (p.res?.followsViewer && p.res.viewerHandle === author) {
        follows[author] = {state:'confirmed', path:'follows-you'};
        await status(`@${author} confirmed via profile “Follows you”.`);
      }
    }
    const missed = wanted.filter(a => !hasOwn(follows, a));
    if (missed.length) await status(`profile did not confirm ${missed.map(a=>'@'+a).join(', ')}; checking their Following list.`);
  }
  const unresolved = targets.filter(t => !hasOwn(follows, t));
  if (unresolved.length) {
    await status(`scanning Following list for ${unresolved.map(t=>'@'+t).join(', ')}…`);
    const r = await attempt(token,`https://x.com/${candidate}/following`,'following',
      {want:unresolved,maxIdleRounds:12,maxRounds:800,progressLabel:`Second pass · @${candidate} · following list`});
    for (const t of unresolved) {
      if (scanHandles(r.res).includes(t)) follows[t] = {state:'confirmed', path:'following-list'};
      else follows[t] = {state:'review', reason: r.error ? `Following check failed: ${r.error}`
        : r.res?.diagnostics?.capped ? 'Following list hit the scan safety cap'
        : `Not seen in @${candidate}'s Following list (X lists can be incomplete)`};
    }
  }
  return follows;
}

// One page scan that reports errors instead of throwing (Stop still throws).
async function attempt(token,url,mode,options) {
  try {const res = await page(token,url,mode,options); check(token); return {res};}
  catch(e) {check(token); return {error:e.message};}
}
// A fresh list is "complete" only if it loaded rows and ended without cap/error.
const scanComplete = r => !!(r.res && !r.res.diagnostics?.capped && (r.res.diagnostics?.rowsSeen || 0) > 0);
function classify(h,scans) {
  if (scans.some(r => scanHandles(r.res).includes(h))) return {state:'confirmed'};
  if (scans.every(scanComplete)) return {state:'failed', reason:'Not seen in a fresh, completed list (removed or never did it)'};
  const why = scans.map(r => r.error || (r.res?.diagnostics?.capped ? 'scan safety cap' : (r.res ? 'list empty/unavailable' : ''))).filter(Boolean);
  return {state:'review', reason:`Live list incomplete: ${why.join('; ') || 'not seen'}`};
}

/*
 * Second pass: fresh scans of every ACTIVE draw-time rule against these provisional winners
 * (no collected lists, no cache). Like, comment, and the chosen repost mode are AND'd.
 * "Repost or Quote" is confirmed if either list shows the handle.
 * Returns per handle {verdict:'verified'|'review'|'failed', rules, follows}.
 */
async function secondPass(token,f,handles) {
  const posts = postList(f), out = emptyMap();
  for (const h of handles) out[h] = {rules:emptyMap(), follows:emptyMap()};
  const label = handles.map(h=>'@'+h).join(', ');
  const scan = async (url,mode,want,opts={}) => {
    await patch({status:`Second pass: live ${mode} check for ${want.map(h=>'@'+h).join(', ')}…`});
    return attempt(token,url,mode,{want,maxIdleRounds:8,maxRounds:120,timeoutMs:VERIFY_SCAN_TIMEOUT_MS,progressLabel:`Second pass · ${mode}`,...opts});
  };
  // A rule is met if the person did it on ANY listed post (one post = same as V1.5).
  if (f.requireLike) {
    const scans = []; let left = handles;
    for (const base of posts) {
      if (!left.length) break;
      const r = await scan(`${base}/likes`,'likes',left);
      scans.push(r); left = left.filter(h => !scanHandles(r.res).includes(h));
    }
    for (const h of handles) out[h].rules.like = classify(h,scans);
  }
  const runList = async (key, urlOf, mode, optsOf=()=>({})) => {
    const scans = []; let left = handles;
    for (const base of posts) {
      if (!left.length) break;
      const r = await scan(urlOf(base),mode,left,optsOf(base));
      scans.push(r); left = left.filter(h => !scanHandles(r.res).includes(h));
    }
    for (const h of handles) out[h].rules[key] = classify(h,scans);
  };
  if (f.requireRepost) await runList('repost', base => `${base}/retweets`, 'retweets');
  if (f.requireQuote) await runList('quote', base => `${base}/quotes`, 'quotes');
  if (f.requireRepostOrQuote) {
    const scans = []; let left = handles;
    for (const base of posts) {
      if (!left.length) break;
      const r = await scan(`${base}/retweets`,'retweets',left);
      scans.push(r);
      const still = left.filter(h => !scanHandles(r.res).includes(h));
      if (still.length) {
        const q = await scan(`${base}/quotes`,'quotes',still);
        scans.push(q); left = still.filter(h => !scanHandles(q.res).includes(h));
      } else left = [];
    }
    for (const h of handles) out[h].rules.repostOrQuote = classify(h,scans);
  }
  if (f.requireComment) await runList('comment', base => base, 'replies',
    base => ({postId:base.split('/').pop(),includeProbableSpam:true,preferAllReplies:true}));
  const targets = hardFollows(f);
  for (const h of handles) {
    const ruleStates = Object.values(out[h].rules || {});
    const failed = ruleStates.some(r => r.state === 'failed');
    if (!failed && targets.length) out[h].follows = await verifyFollowLive(token,h,targets,f);
    const rulesConfirmed = ruleStates.every(r => r.state === 'confirmed');
    const followStates = Object.values(out[h].follows||{}).map(r => r.state);
    const followsConfirmed = followStates.every(s => s === 'confirmed');
    out[h].verdict = failed ? 'failed' : (rulesConfirmed && followsConfirmed) ? 'verified' : 'review';
    out[h].repostMode = f.repostMode;
  }
  await patch({status:`Second pass finished for ${label}.`});
  return out;
}

// Next seeded candidate that passes the collected-snapshot AND rules and is unused this draw.
function nextCandidate(draw) {
  const used = new Set([...draw.slots.filter(Boolean),...draw.discarded,...draw.rejected]);
  while (draw.cursor < draw.order.length) {
    const h = draw.order[draw.cursor++];
    if (used.has(h)) continue;
    if (!engagementOK(h,draw.form,draw.buckets)) {draw.log.push({handle:h,ok:false,reason:'Collected engagement rule failed'}); continue;}
    return h;
  }
  return null;
}

// Persist the draw and publish winners/chips (picker + celebration tab read these).
async function publishDraw(draw,extra={}) {
  const winners = draw.slots.filter(Boolean), winnerChips = emptyMap(), winnerDetails = emptyMap();
  for (const h of winners) {
    winnerDetails[h] = draw.details[h];
    winnerChips[h] = actionChips(h,draw.form,draw.buckets,draw.details[h],draw.proofs);
  }
  const posts = postList(draw.form);
  const zgWinners = {winners,winnerChips,winnerDetails,seed:draw.seed,postUrl:draw.form.postUrl,
    eligibleCount:draw.order.length,at:Date.now(),giveawayId:draw.giveawayId || null};
  if (posts.length > 1) zgWinners.postUrls = posts;
  await chrome.storage.local.set({zgWinners});
  await patch({draw:clone(draw),winners,winnerChips,winnerDetails,seed:draw.seed,verificationLog:[...draw.log],...extra});
}

/* V1.10 proof screenshots: cropped shots of where each winner did the action.
 * Cached only for the last three giveaways whose winners were picked (redraws stay on the same giveaway). */
let proofRun = 0, armedProof = null;
const shotKey = (h, chip) => `${h}:${chip.shotKind || chip.proof}`;
const proofGiveawayKey = id => `zgProof:${id}`;
async function readProofIndex() {
  const saved = await chrome.storage.local.get(['zgProofIndex', 'zgProofCache']);
  let ids = Array.isArray(saved.zgProofIndex?.ids) ? saved.zgProofIndex.ids.filter(Boolean) : [];
  if (!ids.length && Array.isArray(saved.zgProofCache?.giveaways)) {
    const giveaways = saved.zgProofCache.giveaways.filter(g => g && g.id).slice(-PROOF_CACHE_LIMIT);
    const payload = {zgProofIndex:{ids:giveaways.map(g => g.id)}};
    for (const g of giveaways) payload[proofGiveawayKey(g.id)] = g;
    await chrome.storage.local.set(payload);
    await chrome.storage.local.remove('zgProofCache');
    ids = payload.zgProofIndex.ids;
  }
  return ids.slice(-PROOF_CACHE_LIMIT);
}
async function readGiveawayProofs(id) {
  if (!id) return {id, shots:{}, shotStatus:{}};
  const key = proofGiveawayKey(id);
  const saved = await chrome.storage.local.get(key);
  const rec = saved[key] && saved[key].id === id ? saved[key] : {id, shots:{}, shotStatus:{}};
  const folderShots = await zgReadFolderShots(id).catch(() => ({}));
  const shots = {...(folderShots || {}), ...(rec.shots || {})};
  return {...rec, id, shots, shotStatus: rec.shotStatus || {}};
}
async function rememberGiveaway(id, extra={}) {
  if (!id) return;
  const ids = await readProofIndex();
  const current = await readGiveawayProofs(id);
  const next = {...current, ...extra, id,
    shots:{...(current.shots || {}), ...(extra.shots || {})},
    shotStatus:{...(current.shotStatus || {}), ...(extra.shotStatus || {})}};
  const kept = ids.includes(id) ? ids : [...ids, id];
  const drop = kept.length > PROOF_CACHE_LIMIT ? kept.slice(0, kept.length - PROOF_CACHE_LIMIT) : [];
  const index = kept.slice(-PROOF_CACHE_LIMIT);
  await chrome.storage.local.set({[proofGiveawayKey(id)]: next, zgProofIndex:{ids:index}});
  if (drop.length) await chrome.storage.local.remove(drop.map(proofGiveawayKey));
  for (const [shotId, dataUrl] of Object.entries(extra.shots || {})) {
    await zgWriteFolderShot(id, shotId, dataUrl).catch(() => {});
  }
  await zgSyncProofFolders(index).catch(() => {});
}
async function setArmedProof(proof) {
  armedProof = proof;
  try { await chrome.storage.session.set({zgArmedProof: proof}); } catch {}
}
async function readArmedProof() {
  let proof = armedProof;
  if (!proof) {
    try { proof = (await chrome.storage.session.get('zgArmedProof')).zgArmedProof || null; } catch { proof = null; }
  }
  if (!proof || Date.now() - proof.at >= 120000) return null;
  armedProof = proof;
  return proof;
}
async function clearArmedProof() {
  armedProof = null;
  try { await chrome.storage.session.remove('zgArmedProof'); } catch {}
}
function armedProofMatchesUrl(proof, url) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol !== 'https:' || !X_HOSTS.has(u.hostname.toLowerCase())) return false;
    const path = u.pathname.toLowerCase();
    const handle = String(proof.handle || '').toLowerCase();
    const postId = proof.postId ? String(proof.postId) : '';
    if (proof.kind === 'follow') return path === `/${handle}` || path === `/${handle}/`;
    if (!postId || !path.includes(`/status/${postId}`)) return false;
    if (proof.kind === 'like') return /\/likes\/?$/.test(path);
    if (proof.kind === 'repost' || proof.kind === 'repostOrQuote') return /\/(retweets|quotes)\/?$/.test(path);
    if (proof.kind === 'quote') return /\/status\/\d+(\/quotes)?\/?$/.test(path);
    if (proof.kind === 'comment') return /\/status\/\d+\/?$/.test(path);
    return false;
  } catch { return false; }
}
function proofPageUrl(chip, f) {
  const href = String(safeXHref(chip.href) || '').split('#')[0];
  if (chip.proof === 'follow') return `https://x.com/${chip.handle}`;
  if (chip.proof === 'quote' && /\/status\/\d+$/.test(href) && !href.endsWith('/quotes')) return href;
  if (chip.proof === 'comment' && /\/status\/\d+$/.test(href) && href !== (postList(f)[0] || '')) return href;
  return href || listHref(postList(f)[0], chip.proof, chip.handle);
}
async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(bin)}`;
}
async function captureVisibleTabPng(windowId) {
  let last;
  for (let i = 0; i < 4; i++) {
    try { return await chrome.tabs.captureVisibleTab(windowId, {format:'png'}); }
    catch (e) {
      last = e;
      if (!/quota|MAX_CAPTURE/i.test(String(e && e.message || e))) throw e;
      await delay(600);
    }
  }
  throw last;
}
async function assertGiveawayTabVisible(tabId, windowId) {
  const live = await chrome.tabs.get(tabId);
  if (!isXPageUrl(live.url)) throw Error('Proof tab is not on X.');
  const [active] = await chrome.tabs.query({active:true, windowId});
  if (!active || active.id !== tabId) throw Error('The giveaway tab is not the visible tab.');
  if (!isXPageUrl(active.url)) throw Error('The visible tab is not the giveaway tab.');
}
async function cropShot(dataUrl, rect) {
  const res = await fetch(dataUrl);
  const bmp = await createImageBitmap(await res.blob());
  const dpr = rect?.dpr || 1;
  const sx = Math.max(0, Math.round((rect?.x || 0) * dpr));
  const sy = Math.max(0, Math.round((rect?.y || 0) * dpr));
  const sw = Math.max(1, Math.min(bmp.width - sx, Math.round((rect?.width || bmp.width) * dpr)));
  const sh = Math.max(1, Math.min(bmp.height - sy, Math.round((rect?.height || bmp.height) * dpr)));
  const maxW = 900;
  const scale = sw > maxW ? maxW / sw : 1;
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(sw * scale)), Math.max(1, Math.round(sh * scale)));
  canvas.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return blobToDataUrl(await canvas.convertToBlob({type:'image/jpeg', quality:0.72}));
}
async function captureChipShot(token, chip, f) {
  const url = proofPageUrl(chip, f);
  if (!url) return null;
  const tab = await chrome.tabs.create({url, active:true});
  token.tabs.add(tab.id);
  try {
    await patch({ownedTabs:[...token.tabs]});
    const started = Date.now();
    while ((await chrome.tabs.get(tab.id)).status !== 'complete') {
      check(token);
      if (Date.now() - started > 45000) throw Error('Proof page load timed out.');
      await delay(250);
    }
    await delay(1200); check(token);
    if (tab.windowId != null) await chrome.windows.update(tab.windowId, {focused:true}).catch(() => {});
    try { await chrome.tabs.sendMessage(tab.id, {type:'PING'}); }
    catch {
      await chrome.scripting.executeScript({target:{tabId:tab.id}, files:['page-hook.js'], world:'MAIN'}).catch(()=>{});
      await chrome.scripting.executeScript({target:{tabId:tab.id}, files:['content.js']});
    }
    const postId = String(url).match(/\/status\/(\d+)/)?.[1] || (postList(f)[0] || '').split('/').pop();
    let found;
    try {
      found = await Promise.race([
        chrome.tabs.sendMessage(tab.id, {type:'FIND_PROOF', options:{handle:chip.handle, kind:chip.proof, postId, maxRounds:80, timeoutMs:45000}}),
        delay(55000).then(() => { throw Error('Proof search timed out.'); })
      ]);
    } catch (e) {
      await chrome.tabs.sendMessage(tab.id, {type:'ABORT'}).catch(() => {});
      throw e;
    }
    if (!found?.ok || !found.found) return {href: found?.href || url, shot:null};
    await delay(200);
    // Keep the find/re-verify glow on the live page, but drop it before the hover screenshot.
    await chrome.tabs.sendMessage(tab.id, {type:'CLEAR_PROOF_HIGHLIGHT'}).catch(() => {});
    await delay(80);
    // captureVisibleTab screenshots the active tab of the window. Chrome 157 rejects it
    // unless the extension has <all_urls> or activeTab. X host access alone is not enough,
    // and activeTab only covers the tab that was active when the extension was invoked,
    // not a later giveaway tab Pick opens. The check above still limits capture to that tab.
    await chrome.tabs.update(tab.id, {active:true});
    if (tab.windowId != null) await chrome.windows.update(tab.windowId, {focused:true}).catch(() => {});
    await assertGiveawayTabVisible(tab.id, tab.windowId);
    const dataUrl = await captureVisibleTabPng(tab.windowId);
    const shot = await cropShot(dataUrl, found.rect);
    let href = safeXHref(found.href) || safeXHref(url) || url;
    if (chip.proof === 'like' || chip.proof === 'repost' || chip.proof === 'repostOrQuote' || chip.proof === 'follow')
      href = (chip.proof === 'follow' ? `https://x.com/${chip.handle}` : String(safeXHref(url) || url).split('#')[0]) + proofHash(chip.proof, chip.handle);
    href = safeXHref(href) || href;
    return {href, shot, post: postList(f)[0]};
  } finally {
    token.tabs.delete(tab.id);
    await chrome.tabs.remove(tab.id).catch(() => {});
    if (job === token) await patch({ownedTabs:[...token.tabs]});
  }
}
async function captureGiveawayProofs(token, draw) {
  const id = draw.giveawayId; if (!id) return;
  await patch({status:'Capturing proof screenshots for the winners tab…'});
  await rememberGiveaway(id, {postUrls:postList(draw.form), seed:draw.seed, at:Date.now()});
  draw.proofs = draw.proofs || {};
  const winners = draw.slots.filter(Boolean);
  // Only capture actions the winner actually did. Searching quotes for a red "quoted"
  // chip walks the original post's whole quote list and made Pick look hung at the end.
  const chipsFor = h => actionChips(h, draw.form, draw.buckets, draw.details[h], draw.proofs)
    .filter(c => c.proof && c.handle && c.ok);
  let n = 0, total = 0;
  for (const h of winners) total += chipsFor(h).length;
  const cachedGiveaway = await readGiveawayProofs(id);
  const cached = cachedGiveaway.shots || {};
  for (const h of winners) {
    check(token);
    draw.proofs[h] = draw.proofs[h] || emptyMap();
    for (const chip of chipsFor(h)) {
      check(token); n++;
      const key = shotKey(h, chip);
      if (cached[key]) { await rememberGiveaway(id, {shotStatus:{[key]:'ready'}}); continue; }
      await rememberGiveaway(id, {shotStatus:{[key]:'pending'}});
      await patch({status:`Capturing proof ${n}/${total} · @${h} · ${chip.label}…`});
      try {
        const got = await captureChipShot(token, chip, draw.form);
        if (got?.href) {
          const href = safeXHref(got.href);
          if (href) {
            const kind = chip.proof === 'repostOrQuote'
              ? (draw.buckets?.quoted || []).includes(h) && !(draw.buckets?.reposted || []).includes(h) ? 'quote' : 'repost'
              : chip.proof;
            draw.proofs[h][chip.proof] = {href, post: got.post};
            if (kind !== chip.proof) draw.proofs[h][kind] = {href, post: got.post};
          }
        }
        if (got?.shot) await rememberGiveaway(id, {shots:{[key]: got.shot}, shotStatus:{[key]:'ready'}});
        else await rememberGiveaway(id, {shotStatus:{[key]:'failed'}});
      } catch (e) {
        check(token);
        await rememberGiveaway(id, {shotStatus:{[key]:'failed'}});
        await patch({status:`Proof capture skipped for @${h} (${e.message}). Winners are unchanged.`});
      }
    }
  }
  await publishDraw(draw);
}

const reviewCount = draw => draw.slots.filter(h => h && draw.details[h]?.verdict !== 'verified').length;

/*
 * Fill empty slots: take seeded candidates, run the live second pass on the batch,
 * repick for any that fail. Bounded by the candidate list and MAX_SECOND_PASS_ROUNDS.
 */
async function fillSlots(token,draw) {
  for (let round = 1; round <= MAX_SECOND_PASS_ROUNDS; round++) {
    check(token);
    const empty = draw.slots.map((h,i) => h ? -1 : i).filter(i => i >= 0);
    if (!empty.length) return true;
    const batch = [];
    for (const i of empty) {const h = nextCandidate(draw); if (!h) break; batch.push([i,h]);}
    if (!batch.length) return false;
    await patch({status:`Second pass round ${round}: live re-checking ${batch.map(([,h])=>'@'+h).join(', ')}…`});
    const res = await secondPass(token,draw.form,batch.map(([,h]) => h)); check(token);
    for (const [i,h] of batch) {
      if (res[h].verdict === 'failed') {
        draw.rejected.push(h); draw.log.push({handle:h,ok:false,reason:'Live second pass: an active rule was not seen in a completed fresh list'});
      } else {
        draw.slots[i] = h; draw.details[h] = res[h];
        draw.log.push({handle:h,ok:true,reason:res[h].verdict === 'verified' ? 'All active rules confirmed live' : 'Provisional: needs review'});
      }
    }
    await publishDraw(draw);
  }
  return !draw.slots.some(h => !h);
}

async function pick(token,f) {
  const b = state.buckets, original = state.collectedForm;
  if (!original || !samePosts(original,f)) throw Error(postList(f).length > 1 ? 'Collect these posts first.' : 'Collect this post first.');
  const needList = form => ({
    like: !!form.requireLike,
    comment: !!form.requireComment,
    repost: !!(form.requireRepost || form.requireRepostOrQuote),
    quote: !!(form.requireQuote || form.requireRepostOrQuote),
  });
  const want = needList(f), had = needList(original);
  for (const k of Object.keys(want)) {
    if (want[k] && !had[k]) throw Error('New engagement rule enabled: collect again first.');
  }
  const candidates = pool(b,f); if (!candidates.length) throw Error('No stored candidates. Collect first.');
  const seedText = String(f.seedText ?? '').trim();
  f.seedText = seedText;
  let seed = Number(seedText);
  if (seedText === '' || !Number.isSafeInteger(seed)) seed = crypto.getRandomValues(new Uint32Array(1))[0];
  f.seedText = String(seed);
  // Draw snapshot: rules, collected lists and seeded order are frozen for later redraws.
  const draw = {form:clone(f), seed, buckets:clone(b), order:seededOrder(candidates,seed), cursor:0,
    slots:Array(f.winnerCount).fill(null), discarded:[], rejected:[], details:emptyMap(), log:[],
    giveawayId:crypto.randomUUID(), proofs:emptyMap()};
  await patch({form:f,seed,winners:[],winnerChips:{},winnerDetails:{},draw:null,verificationLog:[],status:'Picking provisional winners…'});
  await chrome.storage.local.remove('zgWinners');
  await fillSlots(token,draw);
  await finishDraw(token,draw,'Draw complete');
  const winners = draw.slots.filter(Boolean);
  if (winners.length) {
    await rememberGiveaway(draw.giveawayId, {postUrls:postList(draw.form), seed:draw.seed, at:Date.now()});
    await chrome.tabs.create({url:chrome.runtime.getURL('winners.html'),active:true});
    try { await captureGiveawayProofs(token, draw); }
    catch (e) { check(token); await patch({status:`Draw complete. Proof screenshots did not finish (${e.message}).`}); }
    await finishDraw(token, draw, 'Draw complete');
  }
}

async function finishDraw(token,draw,prefix) {
  check(token);
  const n = draw.slots.filter(Boolean).length, review = reviewCount(draw);
  await publishDraw(draw,{picking:false,status:`${prefix}: ${n}/${draw.slots.length} winners · ${n-review} verified · ${review} need review. Nothing posted to X.`});
}

// Redraw one slot under the ORIGINAL draw snapshot. Old winner stays until a replacement passes.
async function redraw(token,handle) {
  const draw = clone(state.draw), i = draw.slots.indexOf(handle);
  if (i < 0) throw Error(`@${handle} is not a current winner.`);
  if (!draw.giveawayId) draw.giveawayId = crypto.randomUUID();
  draw.proofs = draw.proofs || {};
  for (let round = 1; round <= MAX_SECOND_PASS_ROUNDS; round++) {
    check(token);
    const h = nextCandidate(draw);
    if (!h) {
      await publishDraw(draw,{picking:false,status:`Redraw: no other eligible candidate left. @${handle} kept in slot ${i+1}.`});
      return;
    }
    await patch({status:`Redraw slot ${i+1}: live re-checking @${h}…`});
    const res = await secondPass(token,draw.form,[h]); check(token);
    if (res[h].verdict === 'failed') {
      draw.rejected.push(h); draw.log.push({handle:h,ok:false,reason:'Redraw: live second pass failed'});
      await publishDraw(draw); continue;
    }
    draw.discarded.push(handle); draw.slots[i] = h; draw.details[h] = res[h]; delete draw.details[handle];
    draw.log.push({handle:h,ok:true,reason:`Redraw replaced @${handle}`});
    if (draw.proofs) delete draw.proofs[handle];
    await finishDraw(token,draw,`Redraw: @${handle} replaced by @${h}`);
    try { await captureGiveawayProofs(token, draw); }
    catch (e) { check(token); }
    await finishDraw(token,draw,`Redraw: @${handle} replaced by @${h}`);
    return;
  }
  await publishDraw(draw,{picking:false,status:`Redraw stopped after ${MAX_SECOND_PASS_ROUNDS} live checks; @${handle} kept.`});
}

/*
 * V1.5 "Verify followage" (manual, per winner). Opens the winner's own profile once and reads the
 * "Follows you" tag (case-insensitive testid or header text; "Follow back" is backup only). That badge only proves the winner follows the LOGGED-IN account, so a
 * needs-review handle is only decided when the logged-in viewer IS that handle. Never removes or
 * redraws anyone; never treats Follow/Following buttons as proof. Unsure => stays needs review.
 */
const VERIFY_TIMEOUT_MS = 60000; // 30 s of tag polling plus time for the profile page to load
const reviewFollows = d => Object.entries(d?.follows || {}).filter(([,r]) => r.state === 'review').map(([t]) => t);
function verdictOf(d) {
  if (Object.values(d.rules || {}).some(r => r.state === 'failed')) return 'failed';
  return [...Object.values(d.rules || {}), ...Object.values(d.follows || {})].every(r => r.state === 'confirmed') ? 'verified' : 'review';
}
// Pure: turn one profile read (or error) into per-handle results. Exported for tests via globalThis.
// "not following" only after a finished check found no header tag and no header "Follow back".
// A header "Follow back" without a tag stays needs review (backup evidence, not proof on its own).
function followageResults(targets, candidate, p) {
  const out = {};
  for (const t of targets) {
    const keep = why => ({state:'review', reason:why, manual:why});
    if (p.error) {out[t] = keep(/timed out/i.test(p.error) ? 'Check timed out — try again' : `Check didn't finish (${p.error})`); continue;}
    const r = p.res || {};
    if (r.notFound) {out[t] = keep('Profile not found, suspended or unavailable'); continue;}
    if (!r.viewerHandle) {out[t] = keep("Couldn't tell which X account is logged in"); continue;}
    if (r.viewerHandle !== t) {out[t] = keep(`Can't auto-check @${t}`); continue;}
    if (r.followsViewer) out[t] = {state:'confirmed', path:'follows you (manual check)', manual:`@${candidate} follows @${t}`};
    else if (r.followBackSeen) out[t] = keep("Couldn't confirm the Follows you tag — try again");
    else if (r.profileRendered) out[t] = {state:'notFollowing', reason:`No "Follows you" tag on @${candidate}'s profile`, manual:`not following @${t} (no Follows you tag)`};
    else out[t] = keep("Profile didn't finish loading — try again");
  }
  return out;
}
async function applyFollowage(seed, h, results, extraStatus) {
  if (!state.draw || state.draw.seed !== seed || !state.draw.slots.includes(h)) return; // reset/redraw happened
  const draw = clone(state.draw), d = draw.details[h];
  for (const [t,r] of Object.entries(results)) if (d.follows[t]?.state === 'review') d.follows[t] = {...r, checkedAt:Date.now()};
  d.verdict = verdictOf(d);
  draw.log.push({handle:h, ok:d.verdict !== 'failed', reason:`Verify followage: ${Object.values(results).map(r => r.manual).join('; ')}`});
  const msg = Object.values(results).map(r => r.manual).join(' · ');
  await publishDraw(draw, {status:`Verify followage for @${h}: ${msg}. ${d.verdict === 'verified' ? 'Now VERIFIED.' : 'Still needs review — your call (Redraw is available).'}${extraStatus||''} Nothing posted to X.`});
}
async function verifyFollowage(token, h) {
  const seed = state.draw.seed, targets = reviewFollows(state.draw.details[h]);
  await patch({status:`Verify followage: opening @${h}'s profile to look for the "Follows you" tag…`});
  let p;
  try {p = await attempt(token, `https://x.com/${h}`, 'profileFollow', {candidate:h, verify:true, timeoutMs:VERIFY_TIMEOUT_MS});}
  catch (e) {
    // Stopped: keep needs review, just note why.
    const res = {}; for (const t of targets) res[t] = {state:'review', reason:'Check stopped', manual:'Check stopped'};
    await applyFollowage(seed, h, res, ''); await patch({status:'Stopped. Verify followage did not finish; still needs review.'});
    throw e;
  }
  await applyFollowage(seed, h, followageResults(targets, h, p), '');
}
async function startVerify(handle) {
  if (job) throw Error('Already running. Use Stop first.');
  const h = norm(handle);
  if (!state.draw || !state.draw.slots.includes(h)) throw Error('Nothing to verify: pick winners first.');
  if (!reviewFollows(state.draw.details[h]).length) throw Error(`@${h} has no follow that needs review.`);
  await patch({picking:true, verifying:h, status:`Verify followage: checking @${h}…`});
  return launch('VERIFY', token => verifyFollowage(token,h));
}

// Cancel the job, abort content scans and close only the X tabs this job opened.
async function stop() {
  stopFlag = true; const old = job; job = null;
  if (old) {
    clearInterval(old.heartbeat);
    for (const pending of old.pending.values()) pending.reject(Error('Stopped.'));
    for (const id of old.tabs) {
      await chrome.tabs.sendMessage(id,{type:'ABORT'}).catch(() => {});
      await chrome.tabs.remove(id).catch(() => {});
    }
  }
  await patch({collecting:false,picking:false,verifying:null,ownedTabs:[],status:'Stopped. Saved completed pools and confirmed slots retained; ready.'});
}

// Reset: clear scrape results, winners, verification, draw, seed and status. Giveaway rules (form) are kept.
async function reset() {
  if (job) throw Error('Stop the running job before Reset.');
  stopFlag = false;
  await chrome.storage.local.remove('zgWinners');
  const form = clone(state.form || {});
  form.postUrl = postLines(form).map(u => u.trim()).find(Boolean) || form.postUrl || '';
  delete form.postUrls;
  // Pick writes the used seed into form.seedText so a later draw can repeat it.
  // Reset must drop that value (blank = auto) or the next Pick would reuse the old seed.
  form.seedText = '';
  await patch({form,eligible:[],buckets:{},winners:[],winnerChips:{},winnerDetails:{},draw:null,seed:null,verificationLog:[],
    diagnostics:{},followHints:{},collectedForm:null,coverage:null,sweepLog:null,ownedTabs:[],collecting:false,picking:false,verifying:null,
    status:'Reset. Collected data, winners and seed cleared; rules kept. Ready to collect.'});
}

function launch(kind,body) {
  stopFlag = false;
  const token = {id:crypto.randomUUID(),tabs:new Set(),pending:new Map()}; job = token;
  // Periodic extension API calls keep the MV3 worker alive during long DOM scans.
  token.heartbeat = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}),20000);
  const run = async () => {
    try {if (state.separateTab) await openPanel(); check(token); await body(token);}
    catch(e) {if (job===token) await patch({collecting:false,picking:false,verifying:null,status:`${e.message} Saved pools retained.`});}
    finally {clearInterval(token.heartbeat); if (job===token) {job=null; await patch({collecting:false,picking:false,verifying:null,ownedTabs:[]});}}
  };
  token.done = run(); return {ok:true};
}

async function start(kind,raw) {
  if (job) throw Error('Already running. Use Stop first.');
  const f = cleanForm(raw); if (!postList(f).length) throw Error('Enter a valid X post link.');
  if (!f.requireLike && !f.requireComment && f.repostMode === 'off') throw Error('Turn on at least one of: must like, must comment, or a Repost / Quote / Repost or Quote rule.');
  if (f.requireFollow && !f.followHandles.length) throw Error('Add at least one must-follow chip.');
  await patch({form:f,collecting:kind==='START',picking:kind==='PICK',status:'Starting…',
    ...(kind==='START' ? {eligible:[],buckets:{},winners:[],winnerChips:{},winnerDetails:{},draw:null,collectedForm:f,diagnostics:{},sweepLog:null,
      coverage:{state:'unavailable',error:'Collection did not finish; coverage not computed',rows:[],summary:'Coverage unavailable (collection did not finish).'}} : {})});
  if (kind==='START') await chrome.storage.local.remove('zgWinners');
  return launch(kind, token => kind==='START' ? collect(token,f) : pick(token,f));
}

async function startRedraw(handle) {
  if (job) throw Error('Already running. Use Stop first.');
  const h = norm(handle);
  if (!state.draw || !state.draw.slots.includes(h)) throw Error('Nothing to redraw: pick winners first.');
  await patch({picking:true,status:`Redrawing @${h}…`});
  return launch('REDRAW', token => redraw(token,h));
}

const REVERIFY_LIST = {
  like: {bucket:'liked', url: base => `${base}/likes`, mode:'likes'},
  comment: {bucket:'commented', url: base => base, mode:'replies'},
  repost: {bucket:'reposted', url: base => `${base}/retweets`, mode:'retweets'},
  quote: {bucket:'quoted', url: base => `${base}/quotes`, mode:'quotes'},
  repostOrQuote: {bucket:'repostOrQuote', url: base => `${base}/retweets`, mode:'retweets'},
};
async function reverifyChip(token, handle, kind) {
  const draw = clone(state.draw);
  if (!draw.slots.includes(handle)) throw Error(`@${handle} is not a current winner.`);
  const spec = REVERIFY_LIST[kind];
  if (!spec && kind !== 'follow') throw Error('That chip cannot be re-checked.');
  await patch({picking:true, status:`Re-checking ${kind} for @${handle}…`});
  let result;
  if (kind === 'follow') {
    const targets = Object.keys(draw.details[handle]?.follows || {});
    const follows = targets.length ? await verifyFollowLive(token, handle, targets, draw.form) : {};
    draw.details[handle].follows = {...(draw.details[handle].follows || {}), ...follows};
    result = Object.values(follows).every(r => r.state === 'confirmed') ? {state:'confirmed'} : {state:'review', reason:'Follow re-check did not confirm every account'};
  } else {
    const scans = [];
    for (const base of postList(draw.form)) {
      const opts = spec.mode === 'replies' ? {postId:base.split('/').pop(), includeProbableSpam:true, preferAllReplies:true} : {};
      const r = await attempt(token, spec.url(base), spec.mode, {want:[handle], maxIdleRounds:8, maxRounds:80, timeoutMs:VERIFY_SCAN_TIMEOUT_MS, progressLabel:`Re-check · ${kind}`, ...opts});
      scans.push(r);
      if (scanHandles(r.res).includes(handle)) break;
      if (kind === 'repostOrQuote') {
        const q = await attempt(token, `${base}/quotes`, 'quotes', {want:[handle], maxIdleRounds:8, maxRounds:80, timeoutMs:VERIFY_SCAN_TIMEOUT_MS, progressLabel:'Re-check · quotes'});
        scans.push(q);
        if (scanHandles(q.res).includes(handle)) break;
      }
    }
    result = classify(handle, scans);
    if (result.state === 'confirmed')
      draw.buckets[spec.bucket] = [...new Set([...(draw.buckets[spec.bucket] || []), handle])];
    if (draw.details[handle]?.rules?.[kind]) draw.details[handle].rules[kind] = result;
  }
  if (result.state === 'confirmed') {
    draw.details[handle].verdict = verdictOf(draw.details[handle]);
    const chips = actionChips(handle, draw.form, draw.buckets, draw.details[handle], draw.proofs);
    const chip = chips.find(c => c.proof === kind && c.ok);
    if (chip) {
      try {
        const got = await captureChipShot(token, chip, draw.form);
        if (got?.shot && draw.giveawayId) await rememberGiveaway(draw.giveawayId, {shots:{[shotKey(handle, chip)]: got.shot}, shotStatus:{[shotKey(handle, chip)]:'ready'}});
        if (got?.href) {
          const href = safeXHref(got.href);
          if (href) {
            draw.proofs = draw.proofs || emptyMap(); draw.proofs[handle] = draw.proofs[handle] || emptyMap();
            draw.proofs[handle][kind] = {href};
          }
        }
      } catch (e) { check(token); }
    }
  }
  const label = result.state === 'confirmed' ? 'confirmed' : result.state === 'failed' ? 'still not seen' : 'needs review';
  await publishDraw(draw, {picking:false, status:`Re-check ${kind} for @${handle}: ${label}. Winner kept.`});
}
async function startReverify(handle, kind) {
  if (job) throw Error('Already running. Use Stop first.');
  const h = norm(handle);
  if (!state.draw || !state.draw.slots.includes(h)) throw Error('Nothing to re-check: pick winners first.');
  return launch('REVERIFY', token => reverifyChip(token, h, String(kind || '')));
}

// Message router. Only extension pages may control jobs; X content scripts may only report scans.
chrome.runtime.onMessage.addListener((msg,sender,respond) => {
  if (sender.id !== chrome.runtime.id) return;
  const commands = ['GET_STATE','SAVE_FORM','SET_SETTINGS','OPEN_PANEL','START','STOP','PICK','REDRAW','VERIFY_FOLLOW','REVERIFY_CHIP','RESET','DISMISS_LEGACY','PAGE_PROGRESS','PAGE_RESULT','ARM_PROOF','GET_ARMED_PROOF'];
  if (!commands.includes(msg?.type)) return;
  (async () => {
    await ready;
    if (sender.tab && !String(sender.url||'').startsWith(chrome.runtime.getURL('')) && !['PAGE_PROGRESS','PAGE_RESULT','GET_ARMED_PROOF'].includes(msg.type)) throw Error('Untrusted command source.');
    if (msg.type==='GET_STATE') {await writeQueue; return {ok:true,state};}
    if (msg.type==='ARM_PROOF') {
      const handle = norm(msg.handle);
      if (!valid(handle)) throw Error('Invalid handle.');
      await setArmedProof({handle, kind:String(msg.kind||''), postId:msg.postId ? String(msg.postId) : null, at:Date.now()});
      return {ok:true};
    }
    if (msg.type==='GET_ARMED_PROOF') {
      const proof = await readArmedProof();
      const tabUrl = sender.tab?.url || sender.url || '';
      if (!proof || !armedProofMatchesUrl(proof, tabUrl)) return {ok:true, proof:null};
      await clearArmedProof();
      return {ok:true, proof};
    }
    if (msg.type==='SAVE_FORM') {if (job) throw Error('Stop before editing rules.'); await patch({form:cleanForm(msg.form)});}
    if (msg.type==='SET_SETTINGS') {await patch({separateTab:!!msg.separateTab}); if (state.separateTab) await openPanel(true,true);}
    if (msg.type==='OPEN_PANEL') await openPanel(msg.focus!==false, msg.focus!==false);
    if (msg.type==='START'||msg.type==='PICK') return start(msg.type,msg.form);
    if (msg.type==='REDRAW') return startRedraw(msg.handle);
    if (msg.type==='VERIFY_FOLLOW') return startVerify(msg.handle);
    if (msg.type==='REVERIFY_CHIP') return startReverify(msg.handle, msg.kind);
    if (msg.type==='STOP') await stop();
    if (msg.type==='RESET') await reset();
    if (msg.type==='DISMISS_LEGACY') await patch({legacyBonusHandles:[]});
    if (msg.type==='PAGE_RESULT' && job?.id===msg.jobId && job.tabs.has(sender.tab?.id)) job.pending.get(sender.tab.id)?.resolve(msg.result);
    if (msg.type==='PAGE_PROGRESS' && job?.id===msg.jobId && job.tabs.has(sender.tab?.id)) await patch({status:msg.text});
    return {ok:true};
  })().then(respond,e => respond({ok:false,error:e.message})); return true;
});

// A user-closed scan tab ends that step instead of waiting for the timeout.
chrome.tabs.onRemoved.addListener(id => {
  job?.pending.get(id)?.reject(Error('Collection tab was closed. Saved completed pools retained.'));
});

globalThis.__zgTest = {pool, repostModeOK, engagementOK, excluded, cleanForm, postBase, postList, seededOrder, followageResults, verdictOf, classify, actionChips, chipProof, listHref, PROOF_CACHE_LIMIT, valid, safeXHref, scanHandles, armedProofMatchesUrl};
