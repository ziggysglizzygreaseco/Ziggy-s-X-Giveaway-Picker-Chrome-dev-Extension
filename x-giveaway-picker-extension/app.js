// vibe coded by @ZiggysGlizzy on X
/*
 * Shared UI for the pinned popup (popup.html) and the picker tab (panel.html).
 * It only edits the form and sends commands; the service worker owns jobs and state.
 */
'use strict';
const $=id=>document.getElementById(id);
let state={}, chips=[], excludes=[], loaded=false, busy=false, saving=Promise.resolve(), pendingSaves=0, launching=false;
const fields={reqFollow:'checked',reqLike:'checked',reqComment:'checked',winnerCount:'value',sweeps:'value',seed:'value',followHandle:'value',excludeInput:'value'};
const mapping={reqFollow:'requireFollow',reqLike:'requireLike',reqComment:'requireComment',seed:'seedText',followHandle:'followDraft',excludeInput:'excludeDraft'};
const REPOST_MODE_IDS={off:'repostModeOff',repost:'repostModeRepost',quote:'repostModeQuote',repostOrQuote:'repostModeEither'};
function readRepostMode(){
  for(const [mode,id] of Object.entries(REPOST_MODE_IDS)) if($(id)?.checked) return mode;
  return 'repostOrQuote';
}
function paintRepostMode(mode){
  const m=REPOST_MODE_IDS[mode]?mode:'repostOrQuote';
  for(const [value,id] of Object.entries(REPOST_MODE_IDS)) if($(id)) $(id).checked=value===m;
}
const normalize=h=>h.trim().replace(/^@+/,'').toLowerCase();
const PROTO_HANDLE_KEYS=new Set(['__proto__','prototype','constructor','tostring','valueof','hasownproperty','isprototypeof','propertyisenumerable','tolocalestring']);
const validHandle=h=>/^[a-z0-9_]{1,15}$/.test(h)&&!PROTO_HANDLE_KEYS.has(h);
function safeChipHref(href){
  try{
    const u=new URL(String(href||''),'https://x.com');
    if(u.protocol!=='https:'||!['x.com','www.x.com','mobile.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(u.hostname.toLowerCase())) return null;
    return u.href;
  }catch{return null;}
}
const isPopup=!document.body.classList.contains('full-page');
// Reads {user} from https://x.com/{user}/status/{id} (twitter.com accepted too).
function postAuthor(url) {
  try {
    const u=new URL(String(url||'').trim());
    if(!['x.com','www.x.com','mobile.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(u.hostname)) return null;
    const m=u.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/);
    const h=m&&m[1].toLowerCase();
    return h&&h!=='i'&&validHandle(h)?h:null;
  } catch {return null;}
}
async function send(type,data={}) {
  const res=await chrome.runtime.sendMessage({type,...data});
  if(!res?.ok) throw Error(res?.error||'Background unavailable. Reload the extension.');
  return res;
}
function error(e) {$('status').textContent=e.message||String(e);}
// Post URL lines in the form. One line is stored as postUrl only (same as V1.5).
function readPostLines(){return [...document.querySelectorAll('#postUrlList input.post-url')].map(el=>el.value);}
function formPostLines(f){return (Array.isArray(f?.postUrls)&&f.postUrls.length)?f.postUrls.map(u=>String(u??'')):[f?.postUrl??''];}
function applyPostUrls(f){
  const lines=readPostLines();
  f.postUrl=lines.find(u=>u.trim())||lines[0]||'';
  if(lines.length>1) f.postUrls=lines; else delete f.postUrls;
}
function paintPostLines(lines){
  const box=$('postUrlList'); if(!box) return;
  const focus=document.activeElement;
  const focusIdx=[...box.querySelectorAll('input.post-url')].indexOf(focus);
  const start=focus&&focus.classList.contains('post-url')?focus.selectionStart:null;
  const end=focus&&focus.classList.contains('post-url')?focus.selectionEnd:null;
  const vals=lines.length?lines.map(u=>String(u??'')):[''];
  box.replaceChildren();
  vals.forEach((val,i)=>{
    const row=document.createElement('div'); row.className='post-row';
    const input=document.createElement('input');
    input.type='url'; input.className='post-url'; input.placeholder='https://x.com/…/status/…';
    input.autocomplete='off'; input.value=val; input.disabled=busy;
    if(i===0) input.id='postUrl';
    input.setAttribute('aria-label', vals.length>1?`Giveaway post link ${i+1}`:'Giveaway post link');
    input.addEventListener('input',()=>{autoFollowFromUrl();renderChips();void save();});
    row.append(input);
    if(vals.length>1){
      const rm=document.createElement('button'); rm.type='button'; rm.className='quiet post-remove';
      rm.textContent='×'; rm.disabled=busy; rm.setAttribute('aria-label',`Remove post link ${i+1}`);
      rm.onclick=()=>{const next=readPostLines(); next.splice(i,1); paintPostLines(next.length?next:['']); autoFollowFromUrl(); renderChips(); void save();};
      row.append(rm);
    }
    if(i===vals.length-1){
      const add=document.createElement('button'); add.type='button'; add.className='quiet post-add';
      add.textContent='+'; add.disabled=busy; add.setAttribute('aria-label','Add another post link');
      add.onclick=()=>{const next=readPostLines(); next.push(''); paintPostLines(next); const last=box.querySelector('.post-row:last-child input.post-url'); last?.focus(); void save();};
      row.append(add);
    }
    box.append(row);
  });
  if(focusIdx>=0){
    const el=box.querySelectorAll('input.post-url')[Math.min(focusIdx,vals.length-1)];
    if(el){el.focus(); if(start!=null) try{el.setSelectionRange(start,end);}catch{}}
  }
}
// Snapshot of every form field in the shape the service worker expects.
function form() {
  const f={followHandles:[...chips],excludeHandles:[...excludes]};
  for(const [id,prop] of Object.entries(fields)) f[mapping[id]||id]=$(id)[prop];
  f.repostMode = readRepostMode();
  f.requireRepost = f.repostMode === 'repost';
  f.requireQuote = f.repostMode === 'quote';
  f.requireRepostOrQuote = f.repostMode === 'repostOrQuote';
  applyPostUrls(f);
  return f;
}
// Queue a SAVE_FORM so rapid edits are written in order.
function save() {
  if(!loaded || busy) return saving;
  const f=form();pendingSaves++;
  saving=saving.catch(()=>{}).then(()=>send('SAVE_FORM',{form:f})).finally(()=>{pendingSaves--;});
  saving.catch(error); return saving;
}
// Render removable @chips into a container.
function chipList(box,list,cls,onRemove) {
  $(box).replaceChildren();
  for(const h of list) {
    const chip=document.createElement('span');chip.className='chip'+(cls?' '+cls:'');chip.append('@'+h);
    const remove=document.createElement('button');remove.type='button';remove.textContent='×';
    remove.setAttribute('aria-label',`Remove @${h}`);remove.disabled=busy;
    remove.onclick=()=>onRemove(h);
    chip.append(remove);$(box).append(chip);
  }
}
function renderSuggestions() {
  // ? suggestions: post author + every must-follow (eligibility followage) handle not yet excluded.
  const authors=readPostLines().map(postAuthor).filter(Boolean);
  const list=[...new Set([...authors,...chips])].filter(h=>!excludes.includes(h));
  $('excludeSuggest').replaceChildren();
  for(const h of list) {
    const b=document.createElement('button');b.type='button';b.className='suggest';b.disabled=busy;
    const q=document.createElement('span');q.className='q';q.textContent='?';
    b.append(q,'@'+h);
    b.title=authors.includes(h)?'Post author — click to exclude':'Must-follow account — click to exclude';
    b.setAttribute('aria-label',`Exclude @${h}?`);
    b.onclick=()=>{if(!excludes.includes(h)) excludes.push(h);renderChips();void save();};
    $('excludeSuggest').append(b);
  }
  $('excludeSuggestWrap').hidden=!list.length;
}
function renderChips() {
  chipList('chips',chips,'',h=>{chips=chips.filter(x=>x!==h);renderChips();void save();});
  chipList('excludeChips',excludes,'exclude',h=>{excludes=excludes.filter(x=>x!==h);renderChips();void save();});
  renderSuggestions();
}
// Enter-to-add: validate the typed handle and append it as a chip.
function addTo(inputId,list) {
  const raw=$(inputId).value;if(!raw.trim()) return true;
  const h=normalize(raw);
  if(!validHandle(h)) {error(Error('Handle must be 1–15 letters, digits or underscores.'));return false;}
  if(!list.includes(h)) list.push(h);
  $(inputId).value='';renderChips();void save();return true;
}
const addChip=()=>addTo('followHandle',chips);
const addExclude=()=>addTo('excludeInput',excludes);
function autoFollowFromUrl() {
  // Adds each post author as a must-follow chip; never removes anything.
  let added=false;
  for(const h of readPostLines().map(postAuthor).filter(Boolean)) {
    if(!chips.includes(h)) {chips.push(h);added=true;}
  }
  return added;
}
// Must-follow chips show only while Must follow is on. Also shows the one-time V0.9 bonus migration notice.
function syncFollowUI() {
  $('followWrap').hidden=!$('reqFollow').checked;
  const legacy=state.legacyBonusHandles||[];
  $('legacyNotice').hidden=!legacy.length;
  $('legacyText').textContent=legacy.length?`Bonus point follows was removed in V1.0. These old bonus accounts were NOT made required: ${legacy.map(h=>'@'+h).join(', ')}. Add any you want as must-follow chips.`:'';
}
// Paint the whole UI from service-worker state.
function render(s,initial=false) {
  const wasBusy=busy;state=s;busy=!!(s.collecting||s.picking);
  // Do not rewrite the active editor on each progress/storage event.
  if(initial || busy || wasBusy || !pendingSaves) {
    const f=s.form||{};
    for(const [id,prop] of Object.entries(fields)) if(f[mapping[id]||id]!=null && (initial||busy||wasBusy||document.activeElement!==$(id))) $(id)[prop]=f[mapping[id]||id];
    chips=[...(f.followHandles||[])];
    excludes=[...(f.excludeHandles||[])];
    const focusPost=document.activeElement?.classList?.contains('post-url');
    if(initial || busy || wasBusy || !focusPost) paintPostLines(formPostLines(f));
  }
  renderChips();
  syncFollowUI();
  if(initial || busy || wasBusy || document.activeElement?.name!=='repostMode') {
    paintRepostMode(s.form?.repostMode || (s.form?.requireRepostOrQuote!==false ? 'repostOrQuote' : 'off'));
  }
  for(const id of Object.keys(fields)) if($(id)) $(id).disabled=busy;
  for(const id of Object.values(REPOST_MODE_IDS)) if($(id)) $(id).disabled=busy;
  for(const el of document.querySelectorAll('#postUrlList input.post-url, #postUrlList button')) el.disabled=busy;
  $('btnCollect').disabled=busy;
  $('btnPick').disabled=busy||!(s.eligible||[]).length;
  $('btnStop').disabled=!busy;
  $('btnReset').disabled=busy;
  $('btnCopy').disabled=!(s.winners||[]).length;
  $('separateTab').checked=s.separateTab!==false;
  $('status').textContent=s.status||'Ready.';
  $('counts').textContent=`Candidates: ${(s.eligible||[]).length} · `+Object.entries(s.buckets||{}).map(([k,v])=>`${k}: ${v.length}`).join(' · ');
  renderCoverage(s);
  renderSweepLog(s);
  $('winnersSection').classList.toggle('hidden',!(s.winners||[]).length);
  $('winnersList').replaceChildren();
  for(const h of s.winners||[]) {
    const li=document.createElement('li'),a=document.createElement('a');
    a.href=`https://x.com/${encodeURIComponent(h)}`;a.textContent='@'+h;a.target='_blank';a.rel='noreferrer';
    const verified=s.winnerDetails?.[h]?.verdict==='verified';
    const badge=document.createElement('span');badge.className='badge '+(verified?'ok':'review');
    badge.textContent=verified?'VERIFIED':'NEEDS REVIEW';
    const rd=document.createElement('button');rd.type='button';rd.className='quiet redraw';rd.textContent='Redraw';
    rd.disabled=busy||!s.draw;rd.setAttribute('aria-label',`Redraw @${h}`);
    rd.onclick=()=>send('REDRAW',{handle:h}).catch(error);
    li.append(a,' ',badge,' ',rd,actionChips(s.winnerChips?.[h]),...verifyFollowage(h,s));$('winnersList').append(li);
  }
  const ws=s.winners||[], ok=ws.filter(h=>s.winnerDetails?.[h]?.verdict==='verified').length;
  const posts=formPostLines(s.draw?.form||s.form||{}).map(u=>u.trim()).filter(Boolean);
  $('seedUsed').textContent=`Seed used: ${s.seed??'—'} · ${ok} verified · ${ws.length-ok} need review`+(posts.length?`\n${posts.join('\n')}`:'');
}
// Coverage ESTIMATE after Collect: per-rule handles vs public action totals, plus union + action proxy.
function renderCoverage(s) {
  const box=$('coverage'),c=s.coverage;box.replaceChildren();
  const line=(t,cls='')=>{const p=document.createElement('p');p.className='cov '+cls;p.textContent=t;box.append(p);};
  if(s.collecting){line('Coverage estimate: shown after Collect finishes.');return;}
  if(!c) return;
  const paint=block=>{
    if(block.state==='unavailable'&&block.error) line(`Unavailable: ${block.error}. Collected lists are kept and Pick still works.`,'warn');
    for(const r of block.rows||[]) line('• '+r.text,['mismatch','over-approx'].includes(r.flag)?'warn':'');
    const o=block.overall;
    if(o){
      line(`Unique handles captured (union of enabled lists): ${o.union}. Total unique entrants is unknown.`);
      if(o.allZero) line('Overall action-count proxy: no % — every required public total was read as 0 (this is a valid result, not a missing total).');
      else line(o.actionProxyPct!=null?`Overall action-count proxy: ${o.approx?'≈':''}${o.actionProxyPct}% (Σ collected handles ÷ Σ public action totals — NOT a % of people; repeat replies/quotes and people doing several actions skew it).`
        :`Overall action-count proxy: unavailable — public total missing for ${(o.missing||[]).join(', ')||'a required rule'} (see the rows above).`);
    }
    if(block.repostButton) line(`Repost button counter: ${block.repostButton.approx?'≈':''}${block.repostButton.value} (may or may not include quotes; not used in %).`);
  };
  line('Coverage estimate (not exact; public totals count actions, not unique people)','cov-head');
  if(c.posts?.length>1){
    for(const p of c.posts){ line(`Post: ${p.url}`,'cov-head'); paint(p); }
    line('Combined (all posts; each person is counted once in collected handles; public totals are added together)','cov-head');
  }
  paint(c);
}
// Persistent per-sweep breakdown (counts only), saved in zgState so it survives closing the popup.
const ACTION_NAMES={liked:'likes',reposted:'reposts',quoted:'quotes',repostOrQuote:'repost-or-quote (combined)',commented:'replies'};
function renderSweepLog(s) {
  const box=$('sweepLog'),log=s.sweepLog;box.replaceChildren();
  if(!log||(!log.entries?.length&&!log.posts?.length)) return;
  const p=(t,cls='')=>{const e=document.createElement('p');e.className='cov '+cls;e.textContent=t;box.append(e);};
  const paintEntries=(entries,sweeps)=>{
    for(const e of entries||[]) {
      const tag=e.status==='complete'?'complete':e.status==='interrupted'?`INTERRUPTED — partial${e.error?': '+e.error:''}`:'in progress — partial';
      const acts=Object.entries(e.actions||{}).map(([k,v])=>e.sweep===1
        ? `${ACTION_NAMES[k]} ${v.total}`
        : `${ACTION_NAMES[k]} +${v.new} new (now ${v.total})`).join(' · ')||'no list finished yet';
      p(`Sweep ${e.sweep}/${sweeps} (${tag}): ${acts}`,e.status==='complete'?'':'warn');
      p(e.sweep===1?`  Unique people (union of all lists): ${e.unionTotal}`
        :`  New unique people this sweep: +${e.unionNew} (now ${e.unionTotal}). Per-list "new" counts can overlap; this line counts each person once.`);
    }
  };
  if(log.posts?.length>1){
    p(`Sweep breakdown (${log.sweeps} sweep${log.sweeps>1?'s':''} set) · ${log.posts.length} posts`,'cov-head');
    for(const post of log.posts){ p(`Post: ${post.url}`,'cov-head'); paintEntries(post.entries,log.sweeps); }
    p('Combined (all posts, each person counted once)','cov-head');
    const ce=log.combined?.entries?.[0];
    if(ce){
      const acts=Object.entries(ce.actions||{}).map(([k,v])=>`${ACTION_NAMES[k]} ${v.total}`).join(' · ')||'no list finished yet';
      p(`  ${acts} · Unique people: ${ce.unionTotal??0}`,ce.status==='complete'?'':'warn');
    }
  } else {
    p(`Sweep breakdown (${log.sweeps} sweep${log.sweeps>1?'s':''} set)`,'cov-head');
    paintEntries(log.entries,log.sweeps);
  }
}
// V1.4: "Verify followage" at the end of an entry that has a needs-review follow chip, plus the last results.
const MULTI_NOTE='For multiple accounts, it cannot auto-reverify followage.';
function verifyFollowage(h,s) {
  const out=[], follows=s.winnerDetails?.[h]?.follows||{};
  const results=Object.entries(follows).filter(([,r])=>r.manual).map(([t,r])=>`@${t}: ${r.manual}`);
  if(results.length) {const p=document.createElement('p');p.className='verify-result';p.textContent='Verify followage — '+results.join(' · ');out.push(p);}
  if(!(s.winnerChips?.[h]||[]).some(c=>c.review&&c.follow)) return out;
  const wrap=document.createElement('div');wrap.className='verify-wrap';
  const b=document.createElement('button');b.type='button';b.className='quiet verify';b.textContent='Verify followage';
  b.disabled=busy||!s.draw||!!s.verifying;b.setAttribute('aria-label',`Verify followage for @${h}`);
  if(s.verifying===h) b.title='Checking…';
  b.onclick=()=>{b.disabled=true;send('VERIFY_FOLLOW',{handle:h}).catch(e=>{b.disabled=false;error(e);});};
  const note=document.createElement('span');note.className='verify-note';note.textContent=MULTI_NOTE;
  wrap.append(b,' ',note);out.push(wrap);return out;
}
// Green/red chips for each scraped action under a winner (built in background.js).
function actionChips(list=[]) {
  const box=document.createElement('div');box.className='action-chips';
  for(const c of list) {
    const href=safeChipHref(c.href);
    const chip=document.createElement(href?'a':'span');
    chip.className='action '+(c.review?'review':c.ok?'ok':'no');
    chip.textContent=(c.review?'⚠ ':c.ok?'✓ ':'✗ ')+c.label;if(c.title) chip.title=c.title;
    if(href) {chip.href=href;chip.target='_blank';chip.rel='noreferrer';}
    box.append(chip);
  }
  return box;
}
$('followHandle').addEventListener('keydown',e=>{
  if(e.key==='Enter') {e.preventDefault();addChip();}
  if(e.key==='Backspace'&&!e.currentTarget.value&&chips.length) {e.preventDefault();chips.pop();renderChips();void save();}
});
$('excludeInput').addEventListener('keydown',e=>{
  if(e.key==='Enter') {e.preventDefault();addExclude();}
  if(e.key==='Backspace'&&!e.currentTarget.value&&excludes.length) {e.preventDefault();excludes.pop();renderChips();void save();}
});
for(const id of Object.keys(fields)) $(id).addEventListener('input',()=>{
  if(id==='reqFollow') syncFollowUI();
  if(id==='postUrl') {autoFollowFromUrl();renderChips();}
  void save();
});
for(const id of Object.values(REPOST_MODE_IDS)) $(id)?.addEventListener('change',()=>void save());
// Version from manifest.json, shown in the ⚙ menu beside the picker-tab controls.
$('version').textContent=`Version ${chrome.runtime.getManifest?.().version ?? ''}`;
$('gear').onclick=()=>{const open=$('settings').classList.toggle('hidden')===false;$('gear').setAttribute('aria-expanded',String(open));};
// Turning the companion tab on (or Open picker tab) selects that tab; the popup then closes itself.
const closePopup=()=>{if(isPopup) window.close();};
$('separateTab').onchange=()=>send('SET_SETTINGS',{separateTab:$('separateTab').checked})
  .then(()=>{if($('separateTab').checked) closePopup();}).catch(error);
$('openPanel').onclick=()=>send('OPEN_PANEL').then(closePopup).catch(error);
async function paintShotFolder() {
  const status = $('shotFolderStatus');
  const allow = $('allowShotFolder');
  if (!status) return;
  const info = await zgProofFolderStatus().catch(() => ({chosen:false, permission:'missing'}));
  if (!info.chosen) {
    status.textContent = 'Screenshots stay in Chrome until you choose a folder. The last three giveaways are kept, including redraws.';
    allow?.classList.add('hidden');
    return;
  }
  if (info.permission === 'granted') {
    status.textContent = `Screenshot folder: ${info.name}. Last three giveaways only, including redraws.`;
    allow?.classList.add('hidden');
    return;
  }
  status.textContent = `Screenshot folder ${info.name} needs permission again. Hover still uses the Chrome copy until you allow it.`;
  allow?.classList.remove('hidden');
}
$('chooseShotFolder')?.addEventListener('click', () => {
  zgChooseProofFolder().then(paintShotFolder).catch(e => {
    if ($('shotFolderStatus')) $('shotFolderStatus').textContent = e.message || String(e);
  });
});
$('allowShotFolder')?.addEventListener('click', () => {
  zgReadyProofFolder(true).then(paintShotFolder).catch(e => {
    if ($('shotFolderStatus')) $('shotFolderStatus').textContent = e.message || String(e);
  });
});
$('clearShotFolder')?.addEventListener('click', () => {
  zgClearProofFolder().then(paintShotFolder).catch(e => {
    if ($('shotFolderStatus')) $('shotFolderStatus').textContent = e.message || String(e);
  });
});
paintShotFolder().catch(() => {});
// Collect / Pick: flush pending chip text, save, then hand the job to the service worker.
async function run(type) {
  if(busy||launching)return;
  if(!addChip()||!addExclude())return;
  launching=true;
  try {await save();} catch(e) {launching=false;throw e;}
  const f=form();
  $('btnCollect').disabled=$('btnPick').disabled=true;
  try {await send(type,{form:f});const res=await send('GET_STATE');render(res.state);
    if(res.state.separateTab!==false) closePopup(); // picker tab takes over status + Stop
  }
  catch(e) {error(e);$('btnCollect').disabled=false;$('btnPick').disabled=!(state.eligible||[]).length;}
  finally {launching=false;}
}
$('btnCollect').onclick=()=>run('START').catch(error);
$('btnPick').onclick=()=>run('PICK').catch(error);
$('btnStop').onclick=()=>send('STOP').catch(error);
$('btnReset').onclick=async()=>{
  try {
    await saving; // finish any in-flight form save so it cannot write the old seed back
    await send('RESET');
    if($('seed')) $('seed').value='';
    if($('seedUsed')) $('seedUsed').textContent='';
  } catch(e) { error(e); }
};
$('legacyDismiss').onclick=()=>send('DISMISS_LEGACY').catch(error);
// Copy/export text: VERIFIED only when every active rule was confirmed live.
function reviewText(h) {
  const d=state.winnerDetails?.[h];
  if(d?.verdict==='verified') return 'VERIFIED';
  const items=[...Object.entries(d?.follows||{}).filter(([,r])=>r.state!=='confirmed').map(([t,r])=>r.state==='notFollowing'?`not following @${t} (no Follows you tag)`:`following @${t}`),
    ...Object.entries(d?.rules||{}).filter(([,r])=>r.state!=='confirmed').map(([k])=>k)];
  return `NEEDS REVIEW${items.length?': '+items.join(', '):''}`;
}
$('btnCopy').onclick=async()=>{
  try {const urls=formPostLines(state.draw?.form||state.form||{}).map(u=>u.trim()).filter(Boolean);
    const linkLines=urls.length>1?urls:[state.form?.postUrl];
    await navigator.clipboard.writeText(["Ziggy's Giveaway Picker results",...linkLines,`Seed: ${state.seed}`,
    ...(state.winners||[]).map((h,i)=>`${i+1}. @${h} — ${reviewText(h)}`)].join('\n'));$('status').textContent='Results copied. Nothing posted.';}
  catch(e){error(e);}
};
// Keep popup and picker tab in sync with saved state.
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.zgState?.newValue&&loaded)render(changes.zgState.newValue);
});
(async()=>{
  const res=await send('GET_STATE');render(res.state,true);loaded=true;
  // Popup opened with the companion setting on: make sure the picker tab exists (in the background).
  if(isPopup && res.state.separateTab!==false) await send('OPEN_PANEL',{focus:false});
})().catch(error);
