/** Every setting, its default and its validation. Shared by the popup, content script and service worker. */
(function (global) {
  const YTC = (global.YTC = global.YTC || {});

  const toggle = (initial) => ({
    initial,
    sanitize: (value) => (typeof value === 'boolean' ? value : initial),
  });

  const choice = (initial, options) => ({
    initial,
    options,
    sanitize: (value) => (options.includes(String(value)) ? String(value) : initial),
  });

  const count = (initial, min, max) => ({
    initial,
    min,
    max,
    sanitize(value) {
      const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : initial;
    },
  });

  const MAX_ENTRY_LENGTH = 100;

  /** One entry per line. Blank lines and repeats are dropped; the user's order is kept. */
  const list = () => ({
    initial: [],
    sanitize(value) {
      const lines = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\r?\n/) : [];
      const seen = new Set();
      const result = [];
      for (const line of lines) {
        if (typeof line !== 'string') continue;
        const entry = line.replace(/\s+/g, ' ').trim().slice(0, MAX_ENTRY_LENGTH);
        const key = entry.toLowerCase();
        if (!entry || seen.has(key)) continue;
        seen.add(key);
        result.push(entry);
      }
      return result;
    },
  });

  YTC.SETTINGS = {
    enabled: toggle(true),

    // Feed
    blockShorts: toggle(true),
    shortsLinks: choice('home', ['home', 'player']),
    hideHomeFeed: toggle(false),
    hideFilterChips: toggle(false),
    hideExploreTopics: toggle(false),
    hideMemberships: toggle(false),
    hidePosts: toggle(false),
    hidePlayables: toggle(false),
    hideHoverPreviews: toggle(false),
    hideMixes: toggle(false),
    hidePlaylists: toggle(false),
    hideLiveStreams: toggle(false),
    hideUpcoming: toggle(false),
    hideMembersOnly: toggle(false),
    hideStartedVideos: toggle(false),
    startedThreshold: choice('0', ['0', '25', '50', '90']),

    // Watch
    videoQuality: choice('auto', ['auto', 'highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny']),
    playbackSpeed: choice('default', ['default', '0.75', '1', '1.25', '1.5', '1.75', '2']),
    theaterMode: toggle(false),
    disableAutoplay: toggle(false),
    hideComments: toggle(false),
    hideRecommendations: toggle(false),
    hideLiveChat: toggle(false),
    hideEndScreen: toggle(false),
    hideAmbientMode: toggle(false),
    hideInfoCards: toggle(false),

    // Blocklist
    blockedWords: list(),
    blockedChannels: list(),

    // Navbar
    showNavbarSettings: toggle(false),
    hideCreateButton: toggle(false),
    hideVoiceSearch: toggle(false),
    hideNotifications: toggle(false),
    hideCountryCode: toggle(false),

    // Layout
    gridColumnsEnabled: toggle(true),
    columns: count(4, 1, 10),
    hideSidebar: toggle(false),

    // Updates
    checkForUpdates: toggle(true),
  };

  YTC.defaults = () => Object.fromEntries(
    Object.entries(YTC.SETTINGS).map(([key, { initial }]) => [key, Array.isArray(initial) ? [...initial] : initial]),
  );

  YTC.sanitize = (key, value) => YTC.SETTINGS[key].sanitize(value);

  /** Returns a complete, valid settings object. Unknown keys are dropped, missing ones get defaults. */
  YTC.sanitizeAll = (values) => {
    const source = values && typeof values === 'object' ? values : {};
    return Object.fromEntries(
      Object.entries(YTC.SETTINGS).map(([key, setting]) => [key, setting.sanitize(source[key])]),
    );
  };

  /** Below this card width thumbnails stop being recognisable, so columns are clamped to fit. */
  YTC.MIN_CARD_WIDTH = 150;

  YTC.effectiveColumns = (desired, availableWidth) => {
    const columns = YTC.sanitize('columns', desired);
    const width = Number(availableWidth);
    if (!Number.isFinite(width) || width <= 0) return columns;
    return Math.max(1, Math.min(columns, Math.floor(width / YTC.MIN_CARD_WIDTH)));
  };
})(globalThis);
