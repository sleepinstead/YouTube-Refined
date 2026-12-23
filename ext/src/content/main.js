/** Applies the user's settings to the page and keeps them applied while YouTube changes underneath. */
(function () {
  const { YTC } = globalThis;
  const root = document.documentElement;

  /** Settings that work through the page's player, handled by page/player.js. */
  const PLAYER_KEYS = ['videoQuality', 'playbackSpeed', 'theaterMode', 'disableAutoplay', 'hideHoverPreviews'];
  /** Settings that change how much room the player has. */
  const PLAYER_SPACE_KEYS = ['enabled', 'hideRecommendations', 'hideLiveChat', 'hideSidebar'];

  let settings = null;
  let rules = null;
  let columns = null;
  let observing = false;
  let frame = 0;
  let queue = new Set();

  /* --------------------------------------------------------------- filters */

  function flush() {
    frame = 0;
    const changed = queue;
    queue = new Set();
    YTC.filters.apply(changed, rules);
  }

  function enqueue(element) {
    queue.add(element);
    // Runs before the next paint, so filtered cards never flash on screen.
    if (!frame) frame = requestAnimationFrame(flush);
  }

  const mutations = new MutationObserver((records) => {
    for (const { type, target, addedNodes } of records) {
      if (type === 'attributes') {
        enqueue(target);
        continue;
      }
      const owner = target.nodeType === Node.ELEMENT_NODE && YTC.filters.ownerOf(target);
      if (owner) {
        enqueue(owner);
        continue;
      }
      for (const node of addedNodes) if (node.nodeType === Node.ELEMENT_NODE) enqueue(node);
    }
  });

  function refilter() {
    if (YTC.filters.isIdle(rules)) {
      mutations.disconnect();
      observing = false;
      cancelAnimationFrame(frame);
      frame = 0;
      queue.clear();
      YTC.filters.clear();
      return;
    }
    if (!observing) {
      // YouTube reuses cards for different videos, so changed links matter as much as new elements.
      mutations.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href', 'overlay-style', 'page-subtype'],
      });
      observing = true;
    }
    if (document.body) YTC.filters.apply([document.body], rules);
  }

  /* ------------------------------------------------------------------ grid */

  const sizes = new ResizeObserver(() => layoutGrid());

  function layoutGrid() {
    if (settings?.enabled && settings.gridColumnsEnabled) {
      columns = YTC.grid.apply(settings.columns);
    } else {
      columns = null;
      YTC.grid.reset();
    }
  }

  function observeGrid() {
    sizes.disconnect();
    sizes.observe(root);
    const grid = YTC.grid.visibleGrid();
    if (grid) sizes.observe(grid);
  }

  /* ---------------------------------------------------------------- player */

  /** The player only measures itself again when the window reports a resize. */
  const refitPlayer = () => window.dispatchEvent(new Event('resize'));
  const playerSize = new ResizeObserver(refitPlayer);

  /** With suggestions hidden, the player's room changes whenever a transcript or playlist opens beside it. */
  function observePlayer() {
    playerSize.disconnect();
    if (!settings.enabled || !settings.hideRecommendations) return;
    const player = document.getElementById('movie_player');
    if (player) playerSize.observe(player);
  }

  /* ---------------------------------------------------------------- shorts */

  const shortsReplacement = (href) => (settings?.enabled && settings.blockShorts
    ? YTC.shortsReplacement(href, settings.shortsLinks)
    : null);

  function leaveShorts() {
    const replacement = shortsReplacement(location.href);
    if (replacement) location.replace(replacement);
  }

  function onClick(event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.composedPath().find((node) => node.localName === 'a');
    const href = anchor?.getAttribute('href');
    const replacement = href && shortsReplacement(href);
    if (!replacement) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (replacement !== location.href) location.assign(replacement);
  }

  /* -------------------------------------------------------------- settings */

  function setAttribute(name, value) {
    if (value) root.setAttribute(name, value);
    else root.removeAttribute(name);
  }

  function applySettings(next) {
    const previous = settings;
    settings = next;
    rules = YTC.filters.compile(settings);

    const active = settings.enabled ? Object.keys(settings).filter((key) => settings[key] === true) : [];
    setAttribute('data-ytc', active.join(' '));
    setAttribute('data-ytc-player', settings.enabled
      && JSON.stringify(Object.fromEntries(PLAYER_KEYS.map((key) => [key, settings[key]]))));

    refresh();
    if (previous && PLAYER_SPACE_KEYS.some((key) => previous[key] !== settings[key])) requestAnimationFrame(refitPlayer);
  }

  /** Runs after every settings change and every time YouTube moves to another page. */
  function refresh() {
    if (!settings) return;
    leaveShorts();
    refilter();
    layoutGrid();
    observeGrid();
    observePlayer();
    YTC.navbar.sync(settings.enabled && settings.showNavbarSettings);
  }

  document.addEventListener('click', onClick, true);
  window.addEventListener('popstate', leaveShorts);
  document.addEventListener('yt-navigate-finish', refresh);
  document.addEventListener('yt-page-data-updated', refresh);
  document.addEventListener('DOMContentLoaded', refresh);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !settings) return;
    const next = { ...settings };
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key in YTC.SETTINGS) next[key] = YTC.sanitize(key, newValue);
    }
    applySettings(next);
  });

  /** The popup asks for this to show what the settings do on the current page. */
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message !== 'ytc-status') return;
    reply({ columns, hidden: YTC.filters.countHidden() });
  });

  chrome.storage.sync.get(null).then(
    (stored) => applySettings(YTC.sanitizeAll(stored)),
    () => applySettings(YTC.defaults()),
  );
})();
