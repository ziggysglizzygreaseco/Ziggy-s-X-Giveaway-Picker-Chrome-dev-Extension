// vibe coded by @ZiggysGlizzy on X
/*
 * Content script on x.com / twitter.com pages. Reads handles from the rendered page and
 * scrolls the list. Only navigational controls (All replies / Show probable spam)
 * are ever clicked; never like, repost, follow or any other engagement button.
 */
(() => {
'use strict';
if (globalThis.__zgReader) return; globalThis.__zgReader = true;
globalThis.__zgExpandRe = /^(show (probable|probably) spam|show additional replies|show more replies|view hidden replies|show hidden replies|show replies|show this thread|show more threads?|show \d+ more replies|show \d+ replies|view replies|\d+\s*replies?|show more)$/i;
let aborted = false;
// Handles and "more pages?" hints forwarded by page-hook.js (no tokens).
const HOOK_HANDLE_MAX = 20000, HOOK_AUTHOR_MAX = 20000;
const hook = {handles:new Set(), tweetAuthors:[], moreAvailable:false, hasMoreThreads:false, rateLimited:false, kinds:new Set()};
let hookListening = false;
const hookHandle = h => {
  const n = String(h || '').trim().replace(/^@+/, '').toLowerCase();
  return /^[a-z0-9_]{1,15}$/.test(n) ? n : null;
};
function setHookListening(on) {
  hookListening = !!on;
  try { window.postMessage({source:'zg-hook-ctl', active:hookListening}, location.origin); } catch {}
}
window.addEventListener('message', ev => {
  if (ev.source !== window || ev.origin !== location.origin) return;
  const m = ev.data;
  if (!m || m.source !== 'zg-page-hook' || !hookListening) return;
  if (m.rateLimited) hook.rateLimited = true;
  // Overwrite (do not sticky-OR): a later GraphQL page without "more" must be able to clear these,
  // or second-pass verification never reaches the idle stop and looks hung.
  if ('moreAvailable' in m) hook.moreAvailable = !!m.moreAvailable;
  if ('hasMoreThreads' in m) hook.hasMoreThreads = !!m.hasMoreThreads;
  if (m.kind) hook.kinds.add(m.kind);
  if (Array.isArray(m.handles)) {
    const n = Math.min(m.handles.length, 2000);
    for (let i = 0; i < n && hook.handles.size < HOOK_HANDLE_MAX; i++) {
      const h = hookHandle(m.handles[i]);
      if (h) hook.handles.add(h);
    }
  }
  if (Array.isArray(m.tweetAuthors)) {
    const n = Math.min(m.tweetAuthors.length, 2000);
    for (let i = 0; i < n && hook.tweetAuthors.length < HOOK_AUTHOR_MAX; i++) {
      const t = m.tweetAuthors[i] || {};
      const h = hookHandle(t.h);
      if (!h) continue;
      hook.tweetAuthors.push({id:String(t.id || ''), h, inReplyTo:t.inReplyTo || null, conversationId:t.conversationId || null});
    }
  }
});
function hookHandles(mode, postId) {
  if (['likes','retweets','following','followers'].includes(mode)) return [...hook.handles];
  if (mode === 'quotes') {
    const fromTweets = hook.tweetAuthors.filter(t => !postId || t.id !== String(postId)).map(t => t.h);
    return [...new Set([...fromTweets, ...hook.handles])];
  }
  if (mode === 'replies') {
    return [...new Set(hook.tweetAuthors.filter(t => !postId || t.id !== String(postId)).map(t => t.h))];
  }
  return [];
}
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const text = el => (el.innerText || el.textContent || '').replace(/\s+/g,' ').trim().toLowerCase();
const visible = el => !!(el.getClientRects().length) && !el.closest('[aria-hidden="true"]');
function check() {if(aborted) throw Error('Stopped.');}
async function wait(ms) {for(let n=0;n<ms;n+=100) {check();await sleep(Math.min(100,ms-n));}check();}
function handle(a) {
  try {const u=new URL(a.getAttribute('href'),location.origin);
    if(!['x.com','www.x.com','mobile.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(u.hostname)) return null;
    const m=u.pathname.match(/^\/([a-z0-9_]{1,15})\/?$/i);
    const skip=['home','explore','search','settings','i','messages','notifications','compose','login','signup','tos','privacy','jobs','about'];
    return m && !skip.includes(m[1].toLowerCase()) ? m[1].toLowerCase():null;
  } catch {return null;}
}
function primary() {return document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main') || document.body;}
// User lists may render in a modal; use a dialog only if it really holds user rows
// (an unrelated X sheet/banner dialog must not hijack reading or scrolling).
function listDialog() {return [...document.querySelectorAll('[role="dialog"]')].find(d=>d.querySelector('[data-testid="UserCell"]')) || null;}
function listRoot(mode) {return (['likes','retweets','following','followers'].includes(mode) && listDialog()) || primary();}
function readRows(mode,postId) {
  const root=listRoot(mode), entries=[];
  if(['quotes','replies'].includes(mode)) {
    for(const article of root.querySelectorAll('article[data-testid="tweet"]')) {
      // Only the outer tweet author, not a quoted tweet's author, mentions or sidebar accounts.
      const user=[...article.querySelectorAll('[data-testid="User-Name"]')].find(el=>!el.closest('[data-testid="quoteTweet"]'));
      if(!user) continue;
      const stamp=[...article.querySelectorAll('a[href*="/status/"]')].find(a=>a.querySelector('time'));
      if(mode==='replies' && stamp?.getAttribute('href')?.includes(`/status/${postId}`)) continue;
      const h=[...user.querySelectorAll('a[href]')].map(handle).find(Boolean);
      if(h) entries.push({h,row:article});
    }
  } else {
    for(const row of root.querySelectorAll('[data-testid="UserCell"]')) {
      // The first profile link is the account represented by this cell, not its bio mentions.
      const h=[...row.querySelectorAll('a[href]')].map(handle).find(Boolean);
      if(h) entries.push({h,row});
    }
  }
  return entries;
}
async function allReplies(diag) {
  const root=primary();
  const control=[...root.querySelectorAll('button,[role="button"],[role="tab"]')]
    .filter(visible).find(el=>/^(most )?relevant( replies)?$/.test(text(el)) || /^(top|top replies)$/.test(text(el)));
  if(control) {check();control.click();await wait(400);}
  const choices=[...document.querySelectorAll('[role="menuitem"],[role="option"],[role="tab"],button,[role="button"]')];
  const all=choices.filter(visible).find(el=>{
    const t=text(el), al=(el.getAttribute('aria-label')||'').toLowerCase();
    return t==='all replies' || t==='latest' || t==='latest replies' ||
      /^(all replies|alle antworten|todas las respuestas|toutes les r[ée]ponses)$/.test(t) ||
      /all replies/.test(al) ||
      (t==='all' && !!el.closest('[role="menu"],[role="listbox"]'));
  });
  if(all) {check();all.click();diag.allRepliesClicked=true;await wait(500);}
}
// V1.7: expand hidden / nested replies. "Show replies" often sits inside a tweet card,
// so those controls are clicked on purpose. Like, repost, follow and share are never clicked.
const EXPAND_RE = /^(show (probable|probably) spam|show additional replies|show more replies|view hidden replies|show hidden replies|show replies|show this thread|show more threads?|show \d+ more replies|show \d+ replies|view replies|\d+\s*replies?|show more)$/i;
const ENGAGE_TESTID = /like|unlike|retweet|unretweet|repost|share|bookmark|follow|subscribe|dm|send|caret|moremenu/i;
function isEngagementControl(el) {
  const id=(el.getAttribute('data-testid')||'').toLowerCase();
  if (ENGAGE_TESTID.test(id)) return true;
  const t=text(el), al=(el.getAttribute('aria-label')||'').toLowerCase();
  if (/^(like|liked|repost|reposted|quote|quote tweet|bookmark|bookmarked|follow|following|follow back|subscribe|share)$/.test(t)) return true;
  if (/\b(like|repost|retweet|follow|bookmark|share)\b/.test(al) && !EXPAND_RE.test(t) && !/replies|reply|thread|spam/.test(al)) return true;
  return false;
}
function expandLabel(el) {
  const t=text(el), al=(el.getAttribute('aria-label')||'').trim();
  return t || al.toLowerCase();
}
function expandAnchorSafe(target) {
  const anchor = target?.closest?.('a[href]') || (target?.matches?.('a[href]') ? target : null);
  if (!anchor) return true;
  try {
    const href = String(anchor.getAttribute('href') || '').trim();
    if (!href || href === '#' || href.startsWith('#')) return true;
    const u = new URL(href, location.origin);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    if (!['x.com','www.x.com','mobile.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(host)) return false;
    const here = new URL(location.href);
    return u.pathname === here.pathname;
  } catch { return false; }
}
function expandHidden(diag,clicked) {
  const root=primary();
  const controls=[...root.querySelectorAll('button,[role="button"],a[href],span,[role="link"]')].filter(visible);
  let count=0;
  for(const el of controls) {
    if(el.closest('[data-testid="sidebarColumn"],header,nav,[data-testid="DMDrawer"]')) continue;
    if(el.closest('[data-testid="tweetText"],[data-testid="card.wrapper"]')) continue;
    if(isEngagementControl(el)) continue;
    const label=expandLabel(el);
    if(!EXPAND_RE.test(label)) continue;
    // Bare "Show more" is used in sidebars and bios; only accept it near a tweet / conversation.
    if(/^show more$/i.test(label) && !el.closest('article[data-testid="tweet"],[aria-label*="eplies" i],[aria-label*="onversation" i],main')) continue;
    const target=el.closest('button,[role="button"],a[href]') || el;
    if(clicked.has(target) || isEngagementControl(target) || !expandAnchorSafe(target)) continue;
    check();target.click();clicked.add(target);count++;diag.spamClicks++;
    diag.spamControlFound=true;diag.expandClicks=(diag.expandClicks||0)+1;
  }
  return count;
}
function pageHealth() {
  const root=primary();
  const bodyText=text(root).slice(0,4000);
  const rate=/rate limit|too many requests|please wait a moment|you.?re going too fast/i.test(bodyText);
  const error=/something went wrong|try again later|this page (isn.?t|is not) available/i.test(bodyText);
  const retry=[...root.querySelectorAll('button,[role="button"]')].filter(visible)
    .find(el=>/^(retry|try again)$/i.test(text(el)));
  const spinner=!!root.querySelector('[role="progressbar"],[aria-busy="true"]');
  return {rate, error, retry, spinner};
}
function stallRecover(sc) {
  const top=sc.scrollTop;
  sc.scrollBy({top:-Math.max(200, Math.round(sc.clientHeight*0.4)), behavior:'instant'});
  sc.scrollBy({top:Math.max(400, Math.round(sc.clientHeight*0.9)), behavior:'instant'});
  if (Math.abs(sc.scrollTop-top)<8) sc.scrollTo({top:sc.scrollHeight, behavior:'instant'});
}
// Kept name: older collect calls spam(); it now expands nested replies too.
function spam(diag,clicked) {return expandHidden(diag,clicked);}
// The element that actually scrolls the list: the modal's scroll box, else the page itself.
function scroller() {
  const dialog=listDialog();
  if(dialog) {
    const box=[...dialog.querySelectorAll('div,section')].find(el=>el.scrollHeight>el.clientHeight+100 && el.clientHeight>100 && /auto|scroll/.test(getComputedStyle(el).overflowY));
    if(box) return box;
  }
  return document.scrollingElement || document.documentElement;
}
// Advance one screen and nudge the last row into view so X's virtualized list loads more.
function scrollOnce(sc,rows) {
  sc.scrollBy({top:Math.max(400,Math.min(800,sc.clientHeight*.8)),behavior:'instant'});
  rows.at(-1)?.row.scrollIntoView({block:'end',behavior:'instant'});
}
// Collection: 3s bottom settle plus a height-independent row-growth backup.
// Spinner/virtualization height changes never reset the no-new-accounts counter.
// Verification scans (opts.want) do not use these collection-only stops.
const BOTTOM_SETTLE_MS = 3000;   // at the bottom with no new rows for this long = list finished
const NO_GROWTH_ROUNDS = 8;      // backup: this many scrolls in a row with no new accounts = finished
const isAtBottom = sc => sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 8;
/*
 * Scroll-and-read loop. Ends when every wanted handle is found (verification early stop),
 * after maxIdle rounds with no growth or movement, or at the round cap. Collection scans
 * also end once the bottom is reached and no new rows arrive for BOTTOM_SETTLE_MS, or after
 * NO_GROWTH_ROUNDS scrolls with no new accounts. At least one real scroll always happens
 * first, so a list is never judged from its top rows alone.
 */
function resetHook() {
  hook.handles.clear();
  hook.tweetAuthors.length = 0;
  hook.moreAvailable = false;
  hook.hasMoreThreads = false;
  hook.rateLimited = false;
  hook.kinds.clear();
}
async function collect(mode,opts) {
  resetHook();
  setHookListening(true);
  try {
  const all=new Set(), seen=new Set(), hints={}, clicked=new Set();
  const want=opts.want ? new Set(opts.want):null;
  const diag={spamClicks:0,spamControlFound:false,allRepliesClicked:false,capped:false,endReason:'idle',rounds:0,scrolls:0};
  if(mode==='replies' && opts.preferAllReplies) await allReplies(diag);
  // Give X up to ~10 s to render the first rows before counting idle rounds.
  for(let n=0;n<20 && !readRows(mode,opts.postId).length;n++) await wait(500);
  let idle=0,last='',round=0,lastSeen=0,noGrowth=0,bottomSince=0,recovers=0,rateWaits=0,lastGrowthAt=Date.now();
  const REPLIES_END_MS=15000; // replies: 15 s with no new names = finish with what we have
  const max=opts.maxRounds||1800, maxIdle=opts.maxIdleRounds||18;
  const absorbHook=()=>{
    for(const h of hookHandles(mode,opts.postId)) {
      const handleName = hookHandle(h);
      if (!handleName) continue;
      seen.add(handleName);
      if(!want || want.has(handleName)) all.add(handleName);
    }
    if(hook.rateLimited) diag.rateLimited=true;
    if(hook.moreAvailable) diag.moreAvailable=true;
    if(hook.hasMoreThreads) diag.hasMoreThreads=true;
  };
  // Clear stale GraphQL "more pages?" hints and nudge the list once more.
  const clearMoreAndNudge = async (sc) => {
    recovers++; diag.stallRecovers=recovers;
    hook.moreAvailable=false; hook.hasMoreThreads=false;
    stallRecover(sc); await wait(1500);
  };
  for(;round<max;round++) {
    check();let clicks=0;
    if(mode==='replies' && opts.preferAllReplies && !diag.allRepliesClicked && round<6) await allReplies(diag);
    if(mode==='replies' && opts.includeProbableSpam) clicks=expandHidden(diag,clicked);
    else if(mode==='replies') clicks=expandHidden(diag,clicked);
    if(clicks) {await wait(900);
      diag.spamExpansionObserved = diag.spamExpansionObserved || [...clicked]
        .some(el=>!el.isConnected || !visible(el) || !text(el).includes('spam'));
    }
    const health=pageHealth();
    if((health.rate || hook.rateLimited) && rateWaits<5) {
      rateWaits++; hook.rateLimited=false; diag.rateLimited=true; diag.rateWaits=rateWaits;
      const pause=Math.min(90000, 8000 * rateWaits);
      if(health.retry && !clicked.has(health.retry)) {check();health.retry.click();clicked.add(health.retry);}
      chrome.runtime.sendMessage({type:'PAGE_PROGRESS',jobId:opts.jobId,
        text:`${opts.progressLabel || `Reading ${mode}`}: X asked us to wait (rate limit). Pausing ${Math.round(pause/1000)}s, then continuing…`}).catch(()=>{});
      await wait(pause);
      lastGrowthAt=Date.now(); // a rate-limit pause never counts toward the end-of-comments limit
      continue;
    }
    if(health.error && health.retry && !clicked.has(health.retry)) {
      check();health.retry.click();clicked.add(health.retry);diag.retries=(diag.retries||0)+1;await wait(1500);
    }
    const rows=readRows(mode,opts.postId);
    for(const {h,row} of rows) {
      seen.add(h);
      if(!want || want.has(h)) all.add(h);
      // 'Follows you' is relative to the logged-in account only. NEVER treat a Follow/Following
      // button (the viewer's outbound relationship) as proof of following a required handle.
      if(/\bfollows you\b/i.test(text(row))) hints[h]={followsViewer:true};
    }
    absorbHook();
    diag.rounds=round+1;
    const scrolled=diag.scrolls>0;
    if(scrolled && want?.size && [...want].every(h=>all.has(h))) {diag.endReason='targets-found';break;}
    const sc=scroller();
    const signature=`${seen.size}:${sc.scrollHeight}:${Math.round(sc.scrollTop)}:${all.size}`;
    // A stuck aria-busy/spinner must not block idle forever (common late in Pick's live re-check).
    const spinnerBlocksIdle = health.spinner && idle < maxIdle * 2;
    idle=signature===last && !clicks && !spinnerBlocksIdle ? idle+1:0;last=signature;
    if(round%3===0) chrome.runtime.sendMessage({type:'PAGE_PROGRESS',jobId:opts.jobId,
      text:`${opts.progressLabel || `Reading ${mode}`}: ${want ? `${all.size}/${want.size} required found · ${seen.size} rows` : `${all.size} accounts`} · round ${round+1}${mode==='replies' ? ` · reply/spam expands ${diag.spamClicks||0}`:''}${diag.rateLimited?' · waited for a rate limit':''}`}).catch(()=>{});
    const more=hook.moreAvailable || hook.hasMoreThreads;
    // Idle stop: GraphQL "more" hints can linger after the visible list is done. Nudge a couple of
    // times, then finish — otherwise Pick's second pass never ends (the V1.7 hang).
    if(scrolled && idle>=maxIdle) {
      if(more && recovers<3) {
        await clearMoreAndNudge(sc); idle=0; noGrowth=0; continue;
      }
      diag.endReason='idle'; break;
    }
    // Finish promptly when the list stops growing (collection AND live verification).
    let bottom=false;
    const grew=seen.size>lastSeen || all.size>lastSeen || clicks>0;
    lastSeen=Math.max(seen.size, all.size);
    bottom=isAtBottom(sc);
    noGrowth=grew || health.spinner ? 0 : noGrowth+1;
    if(grew) lastGrowthAt=Date.now();
    diag.noGrowthRounds=noGrowth;
    if(!want) {
      if(mode==='replies' && scrolled && Date.now()-lastGrowthAt>=REPLIES_END_MS) {diag.endReason='replies-no-new-names-15s';break;}
      bottomSince=grew || !bottom ? 0 : (bottomSince || Date.now());
      if(scrolled && !more && bottomSince && Date.now()-bottomSince>=BOTTOM_SETTLE_MS) {diag.endReason='bottom-reached';break;}
    } else {
      bottomSince=0;
    }
    if(scrolled && noGrowth>=NO_GROWTH_ROUNDS) {
      if(more && recovers<4) {
        await clearMoreAndNudge(sc); noGrowth=Math.max(0,NO_GROWTH_ROUNDS-4); continue;
      }
      diag.endReason=more ? 'no-new-rows-after-retries' : 'no-new-rows'; break;
    }
    scrollOnce(sc,rows);diag.scrolls++;
    await wait(bottom ? 500 : 1000); // poll faster while settling at the bottom
  }
  if(round>=max) {diag.capped=true;diag.endReason='safety-cap';}
  diag.rowsSeen=seen.size; // 0 rows = list empty/unavailable (V1.0 second pass treats as inconclusive)
  return {ok:true,handles:[...all],followHints:hints,diagnostics:diag};
  } finally { setHookListening(false); }
}
// Header "Follows you" only. Timeline/bio text and plain Follow/Following buttons are never proof.
// Testid match is case-insensitive (X uses userFollowIndicator). Text beside the handle also counts.
const NOT_HEADER='article,[data-testid="UserCell"],[data-testid="UserDescription"]';
const inHeader=el=>el && !el.closest(NOT_HEADER);
function followBadge(root) {
  return [...root.querySelectorAll('[data-testid]')].find(el=>
    (el.getAttribute('data-testid')||'').toLowerCase()==='userfollowindicator' && inHeader(el) && visible(el) &&
    /\bfollows you\b/i.test(text(el)));
}
function headerFollowsYou(root) {
  const name=root.querySelector('[data-testid="UserName"]');
  return !!(name && inHeader(name) && visible(name) && /\bfollows you\b/i.test(text(name)));
}
// "Follow back" in the profile header is supporting evidence only — it never confirms on its own.
function headerFollowBack(root) {
  return [...root.querySelectorAll('button,[role="button"]')].some(el=>
    inHeader(el) && visible(el) && (/\bfollow back\b/.test(text(el)) || /\bfollow back\b/i.test(el.getAttribute('aria-label')||'')));
}
async function profileFollow(opts) {
  const rounds=opts.verify?60:20; // verify: keep looking ~30 s; automatic pass stays ~10 s
  let followBack=false;
  for(let n=0;n<rounds;n++) {
    check();
    const root=primary();
    const name=root.querySelector('[data-testid="UserName"]');
    const viewer=document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
    const candidate=location.pathname.match(/^\/([a-z0-9_]{1,15})\/?$/i)?.[1].toLowerCase();
    const onPage=candidate===opts.candidate && !!name;
    const pill=onPage && !!(followBadge(root) || headerFollowsYou(root));
    followBack=onPage && headerFollowBack(root);
    if(pill && viewer) return {ok:true,handles:[],followsViewer:true,viewerHandle:handle(viewer),profileRendered:true,followBackSeen:followBack};
    await wait(500);
  }
  const viewer=document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
  const candidate=location.pathname.match(/^\/([a-z0-9_]{1,15})\/?$/i)?.[1].toLowerCase();
  const profileRendered=candidate===opts.candidate && !!primary().querySelector('[data-testid="UserName"]');
  const notFound=!profileRendered && !!primary().querySelector('[data-testid="emptyState"],[data-testid="error-detail"]');
  return {ok:true,handles:[],followsViewer:false,viewerHandle:viewer?handle(viewer):null,profileRendered,notFound,followBackSeen:followBack};
}
// ---- Public totals on the ORIGINAL post (coverage estimate only; never affects the draw) ----
// Language-independent first: data-testid controls and /status/{id}/retweets|quotes hrefs.
// Numbers: non-Latin digits, locale grouping/decimals, bounded abbreviation list.
// No number = unavailable (never 0) unless a recognized empty stat control proves a hidden zero.
const DIGIT_ZEROS=[0x30,0x660,0x6F0,0x7C0,0x966,0x9E6,0xA66,0xAE6,0xB66,0xBE6,0xC66,0xCE6,0xD66,0xE50,0xED0,0xF20,0x1040,0x17E0,0x1810,0xFF10];
function latinDigits(s) {
  return String(s||'').replace(/\p{Nd}/gu,ch=>{const cp=ch.codePointAt(0);
    const z=DIGIT_ZEROS.find(z=>cp>=z&&cp<z+10);return z==null?ch:String(cp-z);});
}
// Bounded abbreviation suffixes (en, es/pt, de, fr, it, nl, ru, ja/zh, ko, tr, id).
const SUFFIX={k:1e3,m:1e6,b:1e9,mil:1e3,'mi':1e6,'mio':1e6,'mrd':1e9,'md':1e9,'mln':1e6,'mld':1e9,'tsd':1e3,'rb':1e3,'jt':1e6,
  'тыс':1e3,'млн':1e6,'млрд':1e9,'万':1e4,'萬':1e4,'億':1e8,'亿':1e8,'千':1e3,'천':1e3,'만':1e4,'억':1e8,'bin':1e3,'mn':1e6};
const SEP='[.,\\u00a0\\u202f\\u2009 \'’٬٫]';
const NUM_RE=new RegExp(`(\\d(?:${SEP}?\\d)*)\\s*(${Object.keys(SUFFIX).sort((a,b)=>b.length-a.length).map(s=>s.replace('.','\\.')).join('|')})?(?![\\p{L}\\d])`,'iu');
function localeSeps() {
  try {const lang=document.documentElement.lang||navigator.language||'en';
    const parts=new Intl.NumberFormat(lang).formatToParts(12345.6);
    return {group:parts.find(p=>p.type==='group')?.value||',',decimal:parts.find(p=>p.type==='decimal')?.value||'.'};}
  catch {return {group:',',decimal:'.'};}
}
/*
 * Parse the first count in a string. Returns {value, approx} or {ambiguous:true} or null.
 * - Abbreviated (K/M/mil/万…): the last separator with 1–2 trailing digits is the decimal; approx.
 * - Plain: separators must split into 3-digit groups (1,234 / 1.234 / 1 234 / 1 234) => exact.
 *   Anything else (e.g. "1,5" with no suffix) is ambiguous: not a whole count => unavailable.
 */
function parseCount(str) {
  const m=latinDigits(str).match(NUM_RE);
  if(!m) return null;
  const token=m[1], suffix=(m[2]||'').toLowerCase(), mult=suffix?SUFFIX[suffix]:1;
  const seps=token.match(new RegExp(SEP,'g'))||[];
  if(!seps.length) return {value:Number(token)*mult,approx:mult>1};
  const groups=token.split(new RegExp(SEP));
  if(mult>1) {
    const last=groups.at(-1);
    if(last.length<=2) {const int=groups.slice(0,-1).join('');return {value:Math.round(Number(`${int}.${last}`)*mult),approx:true};}
    if(groups.slice(1).every(g=>g.length===3)) return {value:Number(groups.join(''))*mult,approx:true};
    return {ambiguous:true};
  }
  const {decimal}=localeSeps();
  if(groups.slice(1).every(g=>g.length===3) && groups[0].length<=3 && new Set(seps).size===1) return {value:Number(groups.join('')),approx:false,
    note: seps[0]===decimal ? 'grouping (counts are whole numbers)' : ''};
  return {ambiguous:true};
}
// Bounded localized words for the stats-group label fallback (language-independent paths come first).
const WORDS={
  likes:'likes?|me gusta|curtidas?|gefällt mir|j[’\']aime|mi piace|vind ik leuk|beğeni|いいね|喜欢|喜歡|좋아요|отметк[аи]? «нравится»|suka',
  reposts:'reposts?|retweets?|reposts?|reenvíos|reposts|republicaciones|repostagens|retweets|reposts|リポスト|转帖|轉發|재게시|репост(?:а|ов)?',
  replies:'repl(?:y|ies)|respuestas?|respostas?|antworten|réponses?|risposte|antwoorden|yanıt|返信|回复|回覆|답글|ответ(?:а|ов)?|balasan'};
function labelled(str,word) {
  const s=latinDigits(String(str||''));
  const re=new RegExp(`(\\d(?:${SEP}?\\d)*(?:\\s*[\\p{L}]{1,4}\\.?)?)\\s+(?:${word})(?![\\p{L}])`,'iu');
  const m=s.match(re);return m?parseCount(m[1]):null;
}
const CONTAINERS='article[data-testid="tweet"],article,[role="article"],[data-testid="tweet"]';
const STATUS_PATH=/^\/([a-z0-9_]{1,15}|i\/web|i)\/status\/(\d+)(?:\/(?:video|photo)\/\d+|\/analytics)?\/?$/i;
const isNested=(el,container)=>{const own=el.closest(CONTAINERS);return (own&&own!==container) || !!el.closest('[data-testid="quoteTweet"]');};
const inOwn=(container,sel)=>[...container.querySelectorAll(sel)].filter(el=>!isNested(el,container));
/*
 * Original post container: the outermost post container whose OWN (not nested/quoted) timestamp
 * or permalink points at /status/{id} (also /i/status/{id} and /video/1 or /photo/1 forms used by
 * media/video layouts). Author must match, unless exactly one container matches the status ID
 * (renamed account). Searches the main column first, then any open media/video viewer dialog.
 */
function originalArticle(postId,author) {
  const roots=[primary(),...document.querySelectorAll('[role="dialog"]')];
  const hits=[];
  for(const root of roots) for(const c of root.querySelectorAll(CONTAINERS)) {
    if(hits.some(h=>h.c===c) || c.closest('[data-testid="quoteTweet"]')) continue;
    const parent=c.parentElement?.closest(CONTAINERS); if(parent && parent!==c) continue; // nested inside another post
    for(const a of inOwn(c,'a[href*="/status/"]')) {
      let u;try {u=new URL(a.getAttribute('href'),location.origin);} catch {continue;}
      const m=u.pathname.match(STATUS_PATH);
      if(!m||m[2]!==String(postId)) continue;
      const strong=!!a.querySelector('time'); const who=m[1].toLowerCase();
      hits.push({c,strong,authorOk:!author||who===author,generic:who==='i'||who==='i/web'});
      break;
    }
  }
  const ok=hits.filter(h=>h.authorOk||h.generic);
  const pick=(ok.find(h=>h.strong)||ok[0]);
  if(pick) return pick.c;
  return hits.length===1 ? hits[0].c : null;   // renamed author: accept only a unique match
}
// One stat control (reply/like) counted language-independently.
function controlCount(container,ids,name) {
  const el=ids.map(id=>inOwn(container,`[data-testid="${id}"]`)[0]).find(Boolean);
  if(!el) return {value:null,reason:`${name} control not found`};
  const t=parseCount(text(el));
  if(t&&!t.ambiguous) return {...t,source:`${name} control text`};
  const a=parseCount(el.getAttribute('aria-label')||'');
  if(a&&!a.ambiguous) return {...a,source:`${name} control label`};
  if(t?.ambiguous||a?.ambiguous) return {value:null,reason:`${name} count could not be parsed safely`};
  // Hidden zero only from known markup: rendered control, its count slot present but empty, label has no digits.
  const slot=el.querySelector('[data-testid="app-text-transition-container"]');
  const label=el.getAttribute('aria-label');
  if(slot && !text(slot) && label!=null && !/\p{Nd}/u.test(label) && el.getClientRects().length)
    return {value:0,approx:false,inferred:true,source:`${name} control empty (hidden 0, inferred)`};
  return {value:null,reason:`${name} count not shown (unknown, not assumed 0)`};
}
// Reposts / Quotes from the post's OWN labelled detail links (href-based, any language). No hidden-zero guess.
function linkCount(container,postId,suffix,name) {
  const a=inOwn(container,'a[href]').find(a=>{try {return new URL(a.getAttribute('href'),location.origin).pathname.toLowerCase().replace(/\/$/,'').endsWith(`/status/${postId}/${suffix}`);} catch {return false;}});
  if(!a) return {value:null,reason:`${name} link not shown on the post`};
  const n=parseCount(text(a)) || parseCount(a.getAttribute('aria-label')||'');
  if(n&&!n.ambiguous) return {...n,source:`${name} link`};
  return {value:null,reason:n?.ambiguous?`${name} count could not be parsed safely`:`${name} link shows no number (unknown)`};
}
function readCounts(container,postId) {
  const group=inOwn(container,'[role="group"][aria-label]').map(g=>g.getAttribute('aria-label')).join(' ');
  const withGroup=(r,word,name)=>{ if(r.value!=null && !r.inferred) return r;
    const g=labelled(group,word); if(g&&!g.ambiguous) return {...g,source:`${name} in stats label`};
    return r; };
  const likes=withGroup(controlCount(container,['like','unlike'],'like'),WORDS.likes,'likes');
  const replies=withGroup(controlCount(container,['reply'],'reply'),WORDS.replies,'replies');
  const reposts=linkCount(container,postId,'retweets','Reposts');
  const quotes=linkCount(container,postId,'quotes','Quotes');
  const rb=controlCount(container,['retweet','unretweet'],'repost');
  const rbg=rb.value!=null&&!rb.inferred?rb:(()=>{const g=labelled(group,WORDS.reposts);return g&&!g.ambiguous?{...g,source:'reposts in stats label'}:null;})();
  return {likes,replies,reposts,quotes,repostButton:rbg};
}
// Better reading: an explicit number beats an inferred zero beats unknown.
const rank=r=>r?.value==null?0:r.inferred?1:2;
/*
 * Find the original post, then read totals; re-read up to opts.retries times (opts.retryMs apart)
 * for late hydration, keeping the best value found per total. Inferred zeros are only kept after
 * the last attempt still shows the empty control. Cancel-safe via wait()/check().
 */
async function postCounts(opts) {
  let article=null;
  for(let n=0;n<20 && !article;n++) {check();article=originalArticle(opts.postId,opts.author);if(!article) await wait(500);}
  if(!article) return {ok:true,found:false,handles:[],counts:null};
  const retries=opts.retries??4, gap=opts.retryMs??1500, keys=['likes','replies','reposts','quotes','repostButton'];
  let best={}, attempts=0;
  for(let i=0;i<=retries;i++) {
    check(); attempts++;
    const c=originalArticle(opts.postId,opts.author) || article; article=c;
    const now=readCounts(c,opts.postId);
    for(const k of keys) if(rank(now[k])>rank(best[k]) || (!best[k]&&now[k])) best[k]=now[k];
    const need=(opts.need||keys).filter(k=>k!=='repostButton');
    if(need.every(k=>rank(best[k])===2)) break;
    if(i<retries) await wait(gap);
  }
  const counts={}, reasons={};
  for(const k of keys) {
    const r=best[k];
    if(r?.value!=null) counts[k]={value:r.value,approx:!!r.approx,inferred:!!r.inferred,source:r.source};
    else {counts[k]=null; if(r?.reason) reasons[k]=r.reason;}
  }
  return {ok:true,found:true,handles:[],counts,reasons,attempts};
}
async function scan(mode,opts) {
  if(mode==='postCounts') return postCounts(opts);
  if(mode==='profileFollow') return profileFollow(opts);
  return collect(mode,opts);
}

/* V1.10: find where a winner did an action, highlight it, and report a crop box for screenshots.
 * Never clicks like/repost/follow. Hash #zg-proof=kind:handle is used when a chip is opened. */
const PROOF_HIGHLIGHT = 'zg-proof-highlight';
function ensureProofStyle() {
  if (document.getElementById('zg-proof-style')) return;
  const s = document.createElement('style');
  s.id = 'zg-proof-style';
  s.textContent = `.${PROOF_HIGHLIGHT}{outline:3px solid #ff2bd6 !important;outline-offset:3px;box-shadow:0 0 0 8px rgba(255,43,214,.35) !important;background:rgba(255,43,214,.12) !important;border-radius:12px;}`;
  document.documentElement.appendChild(s);
}
function highlightProof(el) {
  ensureProofStyle();
  document.querySelectorAll('.' + PROOF_HIGHLIGHT).forEach(n => n.classList.remove(PROOF_HIGHLIGHT));
  el.classList.add(PROOF_HIGHLIGHT);
}
function clearProofHighlight() {
  document.querySelectorAll('.' + PROOF_HIGHLIGHT).forEach(n => n.classList.remove(PROOF_HIGHLIGHT));
}
function tweetHref(article, handle) {
  const stamp = [...(article.querySelectorAll('a[href*="/status/"]'))].find(a => a.querySelector('time'));
  if (!stamp) return null;
  try {
    const u = new URL(stamp.getAttribute('href'), location.origin);
    const m = u.pathname.match(/^\/([a-z0-9_]{1,15})\/status\/(\d+)/i);
    if (!m) return null;
    return `https://x.com/${(handle || m[1]).toLowerCase()}/status/${m[2]}`;
  } catch { return null; }
}
function proofRect(el) {
  const r = el.getBoundingClientRect();
  const pad = 8;
  const x = Math.max(0, r.left - pad), y = Math.max(0, r.top - pad);
  const right = Math.min(window.innerWidth, r.right + pad), bottom = Math.min(window.innerHeight, r.bottom + pad);
  return {x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y),
    dpr: window.devicePixelRatio || 1, vw: window.innerWidth, vh: window.innerHeight};
}
function parseProofHash() {
  const raw = decodeURIComponent(String(location.hash || '').replace(/^#/, ''));
  const m = raw.match(/^zg-proof=(like|repost|quote|comment|repostOrQuote|follow):([a-z0-9_]{1,15})$/i);
  return m ? {kind: m[1], handle: m[2].toLowerCase()} : null;
}
function listModeFor(kind) {
  if (kind === 'like') return 'likes';
  if (kind === 'repost' || kind === 'repostOrQuote') return 'retweets';
  if (kind === 'quote') return 'quotes';
  if (kind === 'comment') return 'replies';
  return null;
}
async function findProof(opts) {
  aborted = false;
  resetHook();
  setHookListening(true);
  try {
  const handle = String(opts.handle || '').toLowerCase();
  const kind = String(opts.kind || '');
  if (!/^[a-z0-9_]{1,15}$/.test(handle)) return {ok:false, error:'Invalid handle.'};
  for (let n = 0; n < 24; n++) { check(); if (primary().querySelector('article, [data-testid="UserCell"], [data-testid="UserName"]')) break; await wait(400); }
  let el = null, href = location.href.split('#')[0];
  if (kind === 'follow') {
    const root = primary();
    el = root.querySelector('[data-testid="UserName"]') || root.querySelector('[data-testid="primaryColumn"]') || root;
    href = `https://x.com/${handle}`;
  } else {
    const mode = listModeFor(kind);
    const postId = opts.postId || location.pathname.match(/\/status\/(\d+)/)?.[1];
    if (mode === 'replies' && opts.preferAllReplies !== false) await allReplies({spamClicks:0});
    const clicked = new Set();
    const started = Date.now();
    const budget = opts.timeoutMs || 45000;
    const seen = new Set();
    let idle = 0, recovers = 0;
    // Same hang-fix idea as Collect/Pick: lingering GraphQL "more" hints must not keep
    // a quotes/likes proof search scrolling after the visible list has stopped adding names.
    // Count unique handles, not scrollHeight, because X virtualized lists keep changing height.
    for (let round = 0; round < (opts.maxRounds || 80); round++) {
      check();
      if (Date.now() - started > budget) break;
      if (mode === 'replies') expandHidden({spamClicks:0}, clicked);
      const rows = readRows(mode, postId);
      const hit = rows.find(r => r.h === handle);
      if (hit) { el = hit.row; break; }
      let grew = false;
      for (const r of rows) if (r.h && !seen.has(r.h)) { seen.add(r.h); grew = true; }
      idle = grew ? 0 : idle + 1;
      const sc = scroller();
      if (round > 2 && idle >= 6) {
        if ((hook.moreAvailable || hook.hasMoreThreads) && recovers < 3) {
          recovers++; hook.moreAvailable = false; hook.hasMoreThreads = false;
          stallRecover(sc); await wait(800); idle = 0; continue;
        }
        break;
      }
      if (round > 2 && isAtBottom(sc) && !hook.moreAvailable && idle >= 2) break;
      scrollOnce(sc, rows);
      await wait(650);
    }
    if (el && (kind === 'quote' || kind === 'comment')) href = tweetHref(el, handle) || href;
    else if (kind === 'like') href = `${href.split('?')[0].replace(/\/$/, '')}`.replace(/\/likes$/, '') + '/likes';
    else if (kind === 'repost' || kind === 'repostOrQuote') href = href.replace(/\/(likes|quotes)$/, '') + (href.includes('/retweets') ? '' : '/retweets');
  }
  if (!el) return {ok:true, found:false, href, handle, kind};
  el.scrollIntoView({block:'center', behavior:'instant'});
  await wait(350);
  highlightProof(el);
  await wait(150);
  return {ok:true, found:true, href, handle, kind, rect: proofRect(el)};
  } finally { setHookListening(false); }
}
function pageMatchesProof(spec) {
  const kind = spec?.kind;
  const p = location.pathname.toLowerCase();
  const postId = spec?.postId ? String(spec.postId) : '';
  const handle = String(spec?.handle || '').toLowerCase();
  if (kind === 'like') return postId ? p.includes(`/status/${postId}/likes`) : /\/status\/\d+\/likes\/?$/.test(p);
  if (kind === 'repost' || kind === 'repostOrQuote') return postId ? (p.includes(`/status/${postId}/retweets`) || p.includes(`/status/${postId}/quotes`)) : /\/status\/\d+\/(retweets|quotes)\/?$/.test(p);
  if (kind === 'quote') return postId ? (p.includes(`/status/${postId}`) && (/\/status\/\d+\/?$/.test(p) || /\/quotes\/?$/.test(p))) : /\/status\/\d+(\/quotes)?\/?$/.test(p);
  if (kind === 'comment') return postId ? new RegExp(`/status/${postId}/?$`).test(p) : /\/status\/\d+\/?$/.test(p);
  if (kind === 'follow') return handle ? (p === `/${handle}` || p === `/${handle}/`) : /^\/[a-z0-9_]{1,15}\/?$/.test(p);
  return false;
}
async function maybeHighlightFromPage() {
  const fromHash = parseProofHash();
  let armed = null;
  try { armed = (await chrome.runtime.sendMessage({type:'GET_ARMED_PROOF'}))?.proof || null; } catch {}
  const spec = fromHash || (armed && pageMatchesProof(armed) ? armed : null);
  if (!spec?.handle || !spec?.kind) return;
  try { await findProof({handle: spec.handle, kind: spec.kind, postId: spec.postId, maxRounds: 80, timeoutMs: 45000}); } catch { setHookListening(false); }
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.id!==chrome.runtime.id) return;
  if(msg?.type==='PING') {reply({ok:true});return;}
  if(msg?.type==='ABORT') {aborted=true;reply({ok:true});return;}
  if(msg?.type==='FIND_PROOF') {
    findProof(msg.options||{}).then(reply, e => reply({ok:false, error:e.message}));
    return true;
  }
  if(msg?.type==='CLEAR_PROOF_HIGHLIGHT') {clearProofHighlight(); reply({ok:true}); return;}
  if(msg?.type==='COLLECT_PAGE') {aborted=false;
    reply({ok:true,started:true});
    const finish = result => chrome.runtime.sendMessage({type:'PAGE_RESULT',jobId:msg.options?.jobId,result}).catch(()=>{});
    (async()=>{await wait(1200);return scan(msg.mode,msg.options||{});})()
      .then(finish,e=>finish({ok:false,error:e.message}));
  }
});
maybeHighlightFromPage();
window.addEventListener('hashchange', () => { maybeHighlightFromPage(); });
})();
