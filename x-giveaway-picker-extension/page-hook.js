// vibe coded by @ZiggysGlizzy on X
/*
 * Runs in the X page itself (not the extension's isolated world). It only watches
 * responses X already makes while a list loads, then forwards handles and "more pages?"
 * hints to content.js. It never reads, stores or sends cookies, tokens or keys.
 */
(() => {
  'use strict';
  if (globalThis.__zgPageHook) return;
  globalThis.__zgPageHook = true;

  const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
  let scanActive = false;
  window.addEventListener('message', ev => {
    if (ev.source !== window || ev.origin !== window.location.origin) return;
    const m = ev.data;
    if (!m || m.source !== 'zg-hook-ctl') return;
    scanActive = !!m.active;
  });
  const emit = payload => {
    try { window.postMessage({source:'zg-page-hook', ...payload}, window.location.origin); } catch {}
  };

  function endpointKind(url) {
    const u = String(url || '');
    if (/Favoriters|Likers/i.test(u)) return 'likes';
    if (/Retweeters/i.test(u)) return 'retweets';
    if (/Quote/i.test(u)) return 'quotes';
    if (/TweetDetail|ConversationTimeline|SearchTimeline|TweetResultByRestId/i.test(u)) return 'replies';
    if (/Following/i.test(u) && !/Followers/i.test(u)) return 'following';
    if (/Followers/i.test(u)) return 'followers';
    return 'other';
  }

  function extract(data, url) {
    const kind = endpointKind(url);
    const handles = new Set();
    const tweetAuthors = [];
    let bottomCursor = null, hasMoreThreads = false, newItems = 0;
    const errors = [];

    const takeUser = obj => {
      if (!obj || typeof obj !== 'object') return;
      const legacy = obj.legacy || obj;
      const sn = legacy.screen_name || legacy.screenName || obj.screen_name || obj.screenName;
      if (typeof sn === 'string' && HANDLE.test(sn)) handles.add(sn.toLowerCase());
    };

    const takeTweet = obj => {
      if (!obj || typeof obj !== 'object') return;
      const tweet = obj.legacy && (obj.core || obj.core_user || obj.author) ? obj : (obj.tweet ? obj.tweet : null);
      const node = tweet && tweet.legacy ? tweet : obj;
      const legacy = node.legacy || {};
      const id = String(legacy.id_str || node.rest_id || node.id_str || '');
      const user = node.core?.user_results?.result
        || node.core?.userResults?.result
        || node.author?.user_results?.result
        || node.author?.userResults?.result;
      const sn = user?.legacy?.screen_name || user?.legacy?.screenName;
      if (id && typeof sn === 'string' && HANDLE.test(sn)) {
        tweetAuthors.push({
          id,
          h: sn.toLowerCase(),
          inReplyTo: legacy.in_reply_to_status_id_str || null,
          conversationId: legacy.conversation_id_str || null
        });
        handles.add(sn.toLowerCase());
        newItems++;
      } else if (user) takeUser(user);
    };

    const quoteKeys = new Set(['quoted_status','quoted_status_result','quotedStatus','quoted_tweet','quoteTweet']);
    const walk = (obj, inQuote) => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) { obj.forEach(v => walk(v, inQuote)); return; }
      if (typeof obj.message === 'string' && /rate.?limit|too many requests/i.test(obj.message)) errors.push(obj.message);
      if (obj.name === 'RateLimitError' || obj.code === 88 || obj.status === 429) errors.push(String(obj.name || obj.code || '429'));
      const ctype = obj.cursorType || obj.cursor_type;
      if (ctype === 'Bottom' && obj.value) bottomCursor = String(obj.value);
      if (ctype === 'ShowMoreThreads' || ctype === 'ShowMoreThreadsPrompt' || ctype === 'ShowMore') hasMoreThreads = true;
      if (obj.__typename === 'TimelineTimelineCursor' && /bottom/i.test(obj.cursorType || '')) bottomCursor = obj.value || bottomCursor;

      const isUser = obj.__typename === 'User' || obj.legacy?.screen_name || obj.legacy?.screenName;
      const isTweet = obj.__typename === 'Tweet' || obj.__typename === 'TweetWithVisibilityResults' || (obj.legacy && (obj.legacy.full_text != null || obj.legacy.in_reply_to_status_id_str !== undefined) && (obj.core || obj.rest_id));

      if (isTweet && !inQuote) takeTweet(obj.tweet || obj);
      else if (isUser && (kind === 'likes' || kind === 'retweets' || kind === 'following' || kind === 'followers')) {
        takeUser(obj);
        newItems++;
      }

      const ur = obj.user_results?.result || obj.userResults?.result;
      if (ur && (kind === 'likes' || kind === 'retweets' || kind === 'following' || kind === 'followers')) {
        takeUser(ur);
        newItems++;
      }

      for (const [k,v] of Object.entries(obj)) {
        if (k === 'legacy' || k === 'core') continue;
        if (v && typeof v === 'object') walk(v, inQuote || quoteKeys.has(k));
      }
    };

    walk(data, '');
    if (kind === 'likes' || kind === 'retweets' || kind === 'following' || kind === 'followers') {
      // user-list pages: handles are the list members
    }
    return {
      kind,
      handles: [...handles],
      tweetAuthors,
      hasBottomCursor: !!bottomCursor,
      hasMoreThreads,
      moreAvailable: !!(bottomCursor && (newItems > 0 || hasMoreThreads)) || hasMoreThreads,
      rateLimited: errors.some(e => /rate|429|88/i.test(e)),
      newItems
    };
  }

  function fromResponse(url, data, httpStatus) {
    const got = extract(data, url);
    if (httpStatus === 429) got.rateLimited = true;
    if (got.handles.length || got.tweetAuthors.length || got.hasBottomCursor || got.hasMoreThreads || got.rateLimited) emit(got);
  }

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = async function(...args) {
      const res = await origFetch.apply(this, args);
      try {
        const req = args[0];
        const url = typeof req === 'string' ? req : (req && req.url) || '';
        if (!scanActive) {
          /* idle X tabs: do not clone or parse API bodies */
        } else if (/\/i\/api\/|graphql/i.test(url)) {
          if (endpointKind(url) === 'other' && res.status !== 429) {
            /* skip unrelated timelines, notifications, and messages */
          } else {
            const copy = res.clone();
            const status = res.status;
            copy.text().then(text => {
              if (!text) return;
              try { fromResponse(url, JSON.parse(text), status); } catch {}
            }).catch(() => {});
          }
        } else if (res.status === 429) emit({kind:'other', handles:[], tweetAuthors:[], rateLimited:true, moreAvailable:false, hasBottomCursor:false, hasMoreThreads:false, newItems:0});
      } catch {}
      return res;
    };
  }

  const OrigXHR = window.XMLHttpRequest;
  if (OrigXHR) {
    const open = OrigXHR.prototype.open;
    const send = OrigXHR.prototype.send;
    OrigXHR.prototype.open = function(method, url, ...rest) {
      this.__zgUrl = url;
      return open.call(this, method, url, ...rest);
    };
    OrigXHR.prototype.send = function(...rest) {
      this.addEventListener('load', function() {
        try {
          if (!scanActive) return;
          const url = String(this.__zgUrl || '');
          if (/\/i\/api\/|graphql/i.test(url) && this.responseText) {
            if (endpointKind(url) === 'other' && this.status !== 429) return;
            fromResponse(url, JSON.parse(this.responseText), this.status);
          } else if (this.status === 429) {
            emit({kind:'other', handles:[], tweetAuthors:[], rateLimited:true, moreAvailable:false, hasBottomCursor:false, hasMoreThreads:false, newItems:0});
          }
        } catch {}
      });
      return send.apply(this, rest);
    };
  }

  // Used only by the extension's own tests when this file is loaded in Node/browser without X.
  globalThis.__zgExtractGraphql = extract;
})();
