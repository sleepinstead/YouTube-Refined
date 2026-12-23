/** Recognises Shorts addresses and decides where they should lead. Shared by the content script and service worker. */
(function (global) {
  const YTC = (global.YTC = global.YTC || {});

  const HOME_URL = 'https://www.youtube.com/';
  const YOUTUBE_HOST = /^(?:www\.|m\.)?youtube\.com$/i;
  const VIDEO_PATH = /^\/shorts\/([\w-]+)\/?$/;
  const CHANNEL_TAB_PATH = /^\/((?:@|channel\/|c\/|user\/)[^/]+)\/shorts\/?$/i;
  const SHORTS_PATH = /^\/(?:shorts|reel)(?:\/|$)/i;

  /** Address to open instead of a Shorts page, or null when the address is not a Shorts page. */
  function shortsReplacement(href, mode) {
    let url;
    try {
      url = new URL(href, HOME_URL);
    } catch {
      return null;
    }
    if (!YOUTUBE_HOST.test(url.hostname)) return null;

    const tab = CHANNEL_TAB_PATH.exec(url.pathname);
    if (tab) return `${HOME_URL}${tab[1]}`;
    if (!SHORTS_PATH.test(url.pathname)) return null;

    const video = mode === 'player' && VIDEO_PATH.exec(url.pathname);
    return video ? `${HOME_URL}watch?v=${video[1]}` : HOME_URL;
  }

  /**
   * The same decisions as declarativeNetRequest rules, so Shorts pages never start loading.
   * Chrome rejects patterns over 2 KB once compiled, and counted repeats such as {11} go past that.
   */
  function shortsRules(mode) {
    const rule = (id, priority, regexFilter, redirect) => ({
      id,
      priority,
      action: { type: 'redirect', redirect },
      condition: { regexFilter, resourceTypes: ['main_frame'] },
    });
    const host = '^https?://(?:www\\.|m\\.)?youtube\\.com';

    const rules = [
      rule(1, 1, `${host}/(?:shorts|reel)(?:[/?#]|$)`, { url: HOME_URL }),
      rule(2, 2, `${host}/((?:@|channel/|c/|user/)[^/?#]+)/shorts/?(?:[?#].*)?$`, { regexSubstitution: `${HOME_URL}\\1` }),
    ];
    if (mode === 'player') {
      rules.push(rule(3, 3, `${host}/shorts/([\\w-]+)/?(?:[?#].*)?$`, { regexSubstitution: `${HOME_URL}watch?v=\\1` }));
    }
    return rules;
  }

  YTC.shortsReplacement = shortsReplacement;
  YTC.shortsRules = shortsRules;
})(globalThis);
