/**
 * Drives YouTube's own player. Runs in the page's world, because the player's functions
 * cannot be reached from a content script. Settings arrive through an attribute on <html>.
 */
(function () {
  const ATTRIBUTE = 'data-ytc-player';
  const QUALITIES = ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  const RETRY_DELAY = 700;
  const MAX_TRIES = 15;
  const OFF = { videoQuality: 'auto', playbackSpeed: 'default', theaterMode: false, disableAutoplay: false, hideHoverPreviews: false };

  const root = document.documentElement;
  let settings = OFF;
  /** What has already been done for the current video, so the viewer's own changes are left alone. */
  let done = { tries: 0 };
  let forcedQuality = false;
  let forcedSpeed = false;
  /** Set when the viewer switches the theater setting off, to undo it once. */
  let leaveTheater = false;
  let retryTimer = 0;

  function readSettings() {
    try {
      return { ...OFF, ...JSON.parse(root.getAttribute(ATTRIBUTE)) };
    } catch {
      return OFF;
    }
  }

  /** The wanted quality, else the next one down, else the lowest there is. */
  function pickQuality(wanted, available) {
    const offered = QUALITIES.filter((quality) => available.includes(quality));
    const ceiling = QUALITIES.indexOf(wanted);
    return offered.find((quality) => QUALITIES.indexOf(quality) >= ceiling) || offered[offered.length - 1];
  }

  /** YouTube saves a forced quality as the viewer's own preference. This puts the saved value back. */
  function setQuality(player, quality) {
    const KEY = 'yt-player-quality';
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch { /* storage blocked */ }
    player.setPlaybackQualityRange(quality, quality);
    try {
      if (saved === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, saved);
    } catch { /* storage blocked */ }
  }

  function applyQuality(player) {
    if (typeof player.setPlaybackQualityRange !== 'function') return true;
    if (settings.videoQuality === 'auto') {
      if (forcedQuality) setQuality(player, 'auto');
      forcedQuality = false;
      return true;
    }
    const quality = pickQuality(settings.videoQuality, player.getAvailableQualityLevels?.() || []);
    if (!quality) return false;
    setQuality(player, quality);
    forcedQuality = true;
    return true;
  }

  function applySpeed(player, video) {
    if (typeof player.setPlaybackRate !== 'function') return true;
    if (settings.playbackSpeed === 'default' || video.isLive) {
      if (forcedSpeed) player.setPlaybackRate(1);
      forcedSpeed = false;
      return true;
    }
    player.setPlaybackRate(Number(settings.playbackSpeed));
    forcedSpeed = true;
    return true;
  }

  /** These two press YouTube's own buttons, which ignore clicks for a moment after they appear. Both return true once it worked. */
  function applyAutoplay(player) {
    if (!settings.disableAutoplay) return true;
    const state = player.querySelector('.ytp-autonav-toggle-button');
    if (!state) return false;
    if (state.getAttribute('aria-checked') === 'false') return true;
    state.click();
    return false;
  }

  function applyTheater(player) {
    if (!settings.theaterMode && !leaveTheater) return true;
    const page = document.querySelector('ytd-watch-flexy:not([hidden])');
    const button = player.querySelector('.ytp-size-button');
    if (!page || !button) return false;
    if (page.hasAttribute('fullscreen') || page.hasAttribute('theater') === settings.theaterMode) {
      leaveTheater = false;
      return true;
    }
    button.click();
    return false;
  }

  function apply() {
    const player = document.getElementById('movie_player');
    if (!player || typeof player.getVideoData !== 'function') return;
    // Ads play in the same element, so wait for the video itself.
    if (player.classList.contains('ad-showing')) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(apply, RETRY_DELAY);
      return;
    }
    const video = player.getVideoData();
    if (!video?.video_id) return;
    if (done.id !== video.video_id) done = { id: video.video_id, tries: 0 };

    done.quality ||= applyQuality(player);
    done.speed ||= applySpeed(player, video);
    done.autoplay ||= applyAutoplay(player);
    done.theater ||= applyTheater(player);

    clearTimeout(retryTimer);
    const finished = done.quality && done.speed && done.autoplay && done.theater;
    if (!finished && done.tries < MAX_TRIES) {
      done.tries += 1;
      retryTimer = setTimeout(apply, RETRY_DELAY);
    }
  }

  function onMedia({ target }) {
    if (target?.localName !== 'video') return;
    if (target.closest('ytd-video-preview')) {
      if (settings.hideHoverPreviews) target.pause();
      return;
    }
    if (target.closest('#movie_player')) apply();
  }

  function onSettings() {
    const previous = settings;
    settings = readSettings();
    if (settings.videoQuality !== previous.videoQuality) done.quality = false;
    if (settings.playbackSpeed !== previous.playbackSpeed) done.speed = false;
    if (settings.disableAutoplay !== previous.disableAutoplay) done.autoplay = false;
    if (settings.theaterMode !== previous.theaterMode) {
      done.theater = false;
      leaveTheater = previous.theaterMode;
    }
    done.tries = 0;
    apply();
  }

  document.addEventListener('loadedmetadata', onMedia, true);
  document.addEventListener('playing', onMedia, true);
  document.addEventListener('yt-navigate-finish', () => apply());
  new MutationObserver(onSettings).observe(root, { attributes: true, attributeFilter: [ATTRIBUTE] });
  onSettings();
})();
