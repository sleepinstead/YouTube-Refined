/** Finds out whether GitHub has a newer release. Shared by the popup, the updater page and the service worker. */
(function (global) {
  const YTC = (global.YTC = global.YTC || {});

  const REPOSITORY = 'sleepinstead/YouTube-Refined';
  const API = `https://api.github.com/repos/${REPOSITORY}`;
  const DAY = 24 * 60 * 60 * 1000;

  const current = () => chrome.runtime.getManifest().version;

  /** Compares versions number by number, so 0.0.10 is newer than 0.0.9. */
  function isNewer(version, than) {
    const [a, b] = [version, than].map((text) => text.split('.').map(Number));
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      const difference = (a[i] || 0) - (b[i] || 0);
      if (difference) return difference > 0;
    }
    return false;
  }

  async function getJson(path) {
    const response = await fetch(`${API}/${path}`, { headers: { Accept: 'application/vnd.github+json' } });
    if (response.status === 403 || response.status === 429) throw new Error('GitHub is busy. Try again in an hour.');
    if (!response.ok) throw new Error(`GitHub answered with error ${response.status}.`);
    return response.json();
  }

  /** Only a copy loaded from a folder can update itself. Chrome updates every other kind. */
  const isSupported = async () => (await chrome.management.getSelf()).installType === 'development';

  /** The newer version last heard of, or null. */
  async function available() {
    const { update } = await chrome.storage.local.get('update');
    return update && isNewer(update.version, current()) ? update.version : null;
  }

  /** Asks GitHub and remembers the answer. */
  async function check() {
    const version = String((await getJson('releases/latest')).tag_name).replace(/^v/, '');
    if (!/^\d+(\.\d+){0,3}$/.test(version)) throw new Error('The newest release has no usable version number.');
    await chrome.storage.local.set({ update: { version, checkedAt: Date.now() } });
    return available();
  }

  /** The same, at most once a day and without complaining when offline. */
  async function checkDaily() {
    if (!(await isSupported())) return null;
    const { update } = await chrome.storage.local.get('update');
    const age = Date.now() - (update?.checkedAt ?? 0);
    if (age >= 0 && age < DAY) return available();
    return check().catch(available);
  }

  YTC.updates = { REPOSITORY, current, isNewer, getJson, isSupported, available, check, checkDaily };
})(globalThis);
