/** Decides which feed cards and shelves to hide. Marks them with an attribute, so every decision can be undone. */
(function (global) {
  const YTC = (global.YTC = global.YTC || {});

  /** refined.css hides anything carrying this attribute. The value is the setting responsible. */
  const HIDDEN = 'data-ytc-hidden';

  const WRAPPERS = 'ytd-rich-item-renderer, .ytGridShelfViewModelGridShelfItem';
  const CARDS = [
    WRAPPERS,
    'yt-lockup-view-model',
    'ytd-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-playlist-video-renderer',
    'ytd-playlist-renderer',
    'ytd-grid-playlist-renderer',
    'ytd-compact-playlist-renderer',
    'ytd-radio-renderer',
    'ytd-compact-radio-renderer',
    'ytd-reel-item-renderer',
    'ytm-shorts-lockup-view-model-v2',
    'ytm-shorts-lockup-view-model',
  ].join(', ');

  const SHELVES = [
    'ytd-rich-section-renderer',
    'ytd-rich-shelf-renderer',
    'ytd-shelf-renderer',
    'ytd-reel-shelf-renderer',
    'grid-shelf-view-model',
  ].join(', ');

  const CHIPS = 'yt-chip-cloud-chip-renderer, chip-view-model';

  /** Pages that suggest videos. Library pages and channels list what the user asked for, so they are left alone. */
  const FEED_PAGES = new Set(['home', 'subscriptions', 'trending', 'explore', 'hashtag-landing-page']);

  const text = (element) => (element?.textContent || '').replace(/\s+/g, ' ').trim();
  const has = (card, selector) => card.matches(selector) || card.querySelector(selector) !== null;

  /** 'feed', 'search', 'watch' or 'other' for the YouTube page an element sits on. */
  function pageOf(element) {
    const page = element.closest('ytd-browse, ytd-search, ytd-watch-flexy');
    if (!page) return 'other';
    if (page.localName === 'ytd-search') return 'search';
    if (page.localName === 'ytd-watch-flexy') {
      return element.closest('ytd-playlist-panel-renderer') ? 'other' : 'watch';
    }
    return FEED_PAGES.has(page.getAttribute('page-subtype')) ? 'feed' : 'other';
  }

  const cardOf = (element) => element.closest(WRAPPERS) || element.closest(CARDS);

  /* ------------------------------------------------------------ card tests */

  const POST = 'ytd-post-renderer, ytd-shared-post-renderer, ytd-backstage-post-renderer, ytd-backstage-post-thread-renderer';
  const COLLECTION = [
    'yt-collection-thumbnail-view-model',
    'ytd-playlist-renderer',
    'ytd-grid-playlist-renderer',
    'ytd-compact-playlist-renderer',
    'ytd-radio-renderer',
    'ytd-compact-radio-renderer',
    'ytd-playlist-thumbnail',
  ].join(', ');

  const isPost = (card) => has(card, POST);

  function isShort(card) {
    if (has(card, 'ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-reel-item-renderer')) return true;
    // Posts can link to a Short in their text without being one.
    return !isPost(card) && has(card, 'a[href^="/shorts/"], [overlay-style="SHORTS"]');
  }

  const isPlayable = (card) => has(card, 'ytd-mini-game-card-view-model, a[href^="/playables"]');

  /** Ordinary music videos also link to an auto-generated "RD" list, so the stacked thumbnail has to be there too. */
  function isMix(card) {
    if (has(card, 'ytd-radio-renderer, ytd-compact-radio-renderer')) return true;
    return has(card, COLLECTION) && card.querySelector('a[href*="list=RD"]') !== null;
  }

  function isPlaylist(card) {
    if (!has(card, COLLECTION) || isMix(card)) return false;
    return card.querySelector('a[href*="list="]') !== null;
  }

  function isLive(card) {
    return has(card, [
      '[overlay-style="LIVE"]',
      '.ytBadgeShapeThumbnailLive',
      '.ytBadgeShapeLive',
      '.badge-style-type-live-now',
      '.badge-style-type-live-now-alternate',
    ].join(', '));
  }

  /** Upcoming videos carry a worded badge where every other video shows its length. This holds in any language. */
  function isUpcoming(card) {
    if (has(card, '[overlay-style="UPCOMING"]')) return true;
    if (isLive(card) || has(card, COLLECTION) || isShort(card)) return false;
    const badges = [...card.querySelectorAll('yt-thumbnail-badge-view-model .ytBadgeShapeThumbnailDefault')];
    return badges.length > 0 && badges.every((badge) => text(badge) !== '' && !/\p{Nd}/u.test(text(badge)));
  }

  function isMembersOnly(card) {
    if (has(card, '.badge-style-type-members-only, .ytBadgeShapeMembership')) return true;
    // Films for sale share this badge, so its English wording is checked where possible.
    const english = /^en\b/i.test(document.documentElement.lang || 'en');
    return [...card.querySelectorAll('.ytBadgeShapeCommerce')]
      .some((badge) => !english || /^members/i.test(text(badge)));
  }

  /** How much of the video has been watched, 0 to 100, or null when it has not been started. */
  function watchedPercent(card) {
    const bar = card.querySelector([
      '.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment',
      'ytd-thumbnail-overlay-resume-playback-renderer #progress',
    ].join(', '));
    if (!bar) return null;
    const width = parseFloat(bar.style.width);
    return Number.isFinite(width) ? width : 100;
  }

  /* -------------------------------------------------------------- blocklist */

  const WORD_CHARACTER = /[\p{L}\p{N}]/u;
  /** Scripts written without spaces have no word edges to match on. */
  const UNSPACED_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

  /** Matches whole words, so "cat" does not hide "education". Returns null when there is nothing to match. */
  function wordMatcher(words) {
    if (!words.length) return null;
    const needsEdge = (character) => WORD_CHARACTER.test(character) && !UNSPACED_SCRIPT.test(character);
    const patterns = words.map((word) => {
      const characters = [...word];
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
      const before = needsEdge(characters[0]) ? '(?<![\\p{L}\\p{N}])' : '';
      const after = needsEdge(characters[characters.length - 1]) ? '(?![\\p{L}\\p{N}])' : '';
      return before + escaped + after;
    });
    return new RegExp(patterns.join('|'), 'iu');
  }

  /**
   * Accepts a display name, an @handle, a channel id or a pasted channel address.
   * Spaces and symbols are ignored, so "@LofiGirl" also matches cards that only show "Lofi Girl".
   */
  function channelKey(name) {
    const bare = name
      .trim()
      .replace(/^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/(?:channel\/|c\/|user\/)?([^/?#]+).*$/i, '$1')
      .toLowerCase();
    return bare.replace(/[^\p{L}\p{N}]/gu, '') || bare;
  }

  function safeDecode(value) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  function titleOf(card) {
    const heading = card.querySelector('#video-title, h3, .ytLockupMetadataViewModelTitle');
    return heading ? heading.getAttribute('title') || text(heading) : '';
  }

  /** Every way the card names its channel: display name and @handle. */
  function channelsOf(card) {
    const names = new Set();
    for (const link of card.querySelectorAll('a[href^="/@"], a[href^="/channel/"], a[href^="/c/"], a[href^="/user/"]')) {
      const [, first, second = ''] = safeDecode(link.getAttribute('href').split(/[?#]/)[0]).split('/');
      names.add(channelKey(first.startsWith('@') ? first : second));
      names.add(channelKey(text(link)));
    }
    const label = card.querySelector('ytd-channel-name #text, .ytContentMetadataViewModelMetadataRow .ytContentMetadataViewModelMetadataText');
    if (label) names.add(channelKey(text(label)));
    names.delete('');
    return names;
  }

  /* ----------------------------------------------------------------- rules */

  /**
   * Builds the active rules once per settings change.
   * `pages` lists where a rule applies; without it the rule applies everywhere.
   */
  function compile(settings) {
    if (!settings.enabled) return { cards: [], shelves: [], chips: false };

    const feeds = ['feed', 'watch'];
    const everywhereSuggested = ['feed', 'watch', 'search'];
    const threshold = Number(settings.startedThreshold);
    const matcher = wordMatcher(settings.blockedWords);
    const channels = new Set(settings.blockedChannels.map((entry) => channelKey(safeDecode(entry))));

    const cards = [
      settings.blockShorts && { id: 'blockShorts', test: isShort },
      settings.hidePosts && { id: 'hidePosts', pages: ['feed'], test: isPost },
      settings.hidePlayables && { id: 'hidePlayables', pages: everywhereSuggested, test: isPlayable },
      settings.hideMixes && { id: 'hideMixes', pages: everywhereSuggested, test: isMix },
      settings.hidePlaylists && { id: 'hidePlaylists', pages: feeds, test: isPlaylist },
      settings.hideLiveStreams && { id: 'hideLiveStreams', pages: feeds, test: isLive },
      settings.hideUpcoming && { id: 'hideUpcoming', pages: feeds, test: isUpcoming },
      settings.hideMembersOnly && { id: 'hideMembersOnly', pages: feeds, test: isMembersOnly },
      settings.hideStartedVideos && {
        id: 'hideStartedVideos',
        pages: feeds,
        test: (card) => (watchedPercent(card) ?? -1) >= threshold,
      },
      matcher && { id: 'blockedWords', pages: everywhereSuggested, test: (card) => matcher.test(titleOf(card)) },
      channels.size > 0 && {
        id: 'blockedChannels',
        pages: everywhereSuggested,
        test: (card) => [...channelsOf(card)].some((name) => channels.has(name)),
      },
    ].filter(Boolean);

    // YouTube gives these two sections no marker other than their English heading.
    const heading = (wanted) => (shelf) => [...shelf.querySelectorAll('h2, h3, [role="heading"], yt-section-header-view-model, #title')]
      .some((element) => text(element).toLowerCase() === wanted);
    const shelves = [
      settings.hideExploreTopics && { id: 'hideExploreTopics', test: heading('explore more topics') },
      settings.hideMemberships && { id: 'hideMemberships', test: heading('get more from memberships') },
    ].filter(Boolean);

    return { cards, shelves, chips: settings.blockShorts };
  }

  function mark(element, reason) {
    if (reason) {
      if (element.getAttribute(HIDDEN) !== reason) element.setAttribute(HIDDEN, reason);
    } else if (element.hasAttribute(HIDDEN)) {
      element.removeAttribute(HIDDEN);
    }
  }

  function judgeCard(card, rules) {
    let page;
    const rule = rules.cards.find(({ pages, test }) => {
      if (pages) {
        page ??= pageOf(card);
        if (!pages.includes(page)) return false;
      }
      return test(card);
    });
    mark(card, rule?.id);
  }

  const outerCards = (root) => [...root.querySelectorAll(CARDS)].filter((card) => cardOf(card) === card);

  /** A shelf goes when it matches by itself, or when nothing in it is left to see. */
  function judgeShelf(shelf, rules) {
    const own = rules.shelves.find(({ test }) => test(shelf));
    if (own) return mark(shelf, own.id);
    const cards = outerCards(shelf);
    const empty = cards.length > 0 && cards.every((card) => card.hasAttribute(HIDDEN));
    return mark(shelf, empty && cards[0].getAttribute(HIDDEN));
  }

  function judgeChip(chip, rules) {
    mark(chip, rules.chips && text(chip).toLowerCase() === 'shorts' && 'blockShorts');
  }

  /** Re-checks `roots`, everything inside them, and the card and shelves around them. */
  function apply(roots, rules) {
    const cards = new Set();
    const shelves = new Set();
    const chips = new Set();

    for (const root of roots) {
      if (!root.isConnected) continue;
      const card = cardOf(root);
      if (card) cards.add(card);
      else for (const inner of outerCards(root)) cards.add(inner);

      for (let shelf = root.closest(SHELVES); shelf; shelf = shelf.parentElement?.closest(SHELVES)) shelves.add(shelf);
      if (!card) for (const shelf of root.querySelectorAll(SHELVES)) shelves.add(shelf);

      const chip = root.closest(CHIPS);
      if (chip) chips.add(chip);
      else if (!card) for (const inner of root.querySelectorAll(CHIPS)) chips.add(inner);
    }

    for (const card of cards) judgeCard(card, rules);
    for (const shelf of shelves) judgeShelf(shelf, rules);
    for (const chip of chips) judgeChip(chip, rules);
  }

  /** The card, shelf or chip that a change inside `element` affects, if any. */
  const ownerOf = (element) => cardOf(element) || element.closest(CHIPS) || element.closest(SHELVES);

  const isIdle = (rules) => !rules.cards.length && !rules.shelves.length && !rules.chips;

  function clear() {
    for (const element of document.querySelectorAll(`[${HIDDEN}]`)) element.removeAttribute(HIDDEN);
  }

  /** Cards hidden on the page the user is looking at. */
  function countHidden() {
    const page = document.querySelector('ytd-page-manager > :not([hidden])') || document;
    return outerCards(page).filter((card) => card.hasAttribute(HIDDEN)).length;
  }

  YTC.filters = { compile, apply, clear, isIdle, ownerOf, countHidden, wordMatcher, channelKey };
})(globalThis);
