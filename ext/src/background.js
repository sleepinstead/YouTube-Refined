/** Service worker: redirects Shorts before they load, shows the badge, looks for updates and handles the keyboard shortcut. */
importScripts('core/settings.js', 'core/shorts-url.js', 'core/updates.js');

const { YTC } = globalThis;
let queue = Promise.resolve();

async function sync() {
  const settings = YTC.sanitizeAll(await chrome.storage.sync.get(null));

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((rule) => rule.id),
    addRules: settings.enabled && settings.blockShorts ? YTC.shortsRules(settings.shortsLinks) : [],
  });

  await chrome.action.setBadgeBackgroundColor({ color: '#6b6b6b' });
  const update = settings.checkForUpdates && await YTC.updates.available();
  const [text, title] = (!settings.enabled && ['OFF', 'YouTube Refined (paused)'])
    || (update && ['NEW', `YouTube Refined (version ${update} is available)`])
    || ['', 'YouTube Refined'];
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title });
}

/** One at a time, so quick changes cannot finish out of order. */
function queueSync() {
  queue = queue.then(sync).catch((error) => console.error('[youtube-refined] sync failed', error));
  return queue;
}

/**
 * One switch used to hide both the suggested videos and the live chat. Runs once per installation,
 * and goes by a stored marker because version numbers have been restarted.
 */
async function splitLiveChat(reason) {
  const { liveChatSplit } = await chrome.storage.local.get('liveChatSplit');
  if (liveChatSplit) return;
  const stored = await chrome.storage.sync.get(['hideRecommendations', 'hideLiveChat']);
  if (reason === 'update' && stored.hideRecommendations === true && stored.hideLiveChat === undefined) {
    await chrome.storage.sync.set({ hideLiveChat: true });
  }
  await chrome.storage.local.remove('gridHint');
  await chrome.storage.local.set({ liveChatSplit: true });
}

/** The updater page closes when the extension restarts, so it is opened again to say that it worked. */
async function confirmUpdate() {
  const { updatedFrom } = await chrome.storage.local.get('updatedFrom');
  if (!updatedFrom) return;
  await chrome.storage.local.remove('updatedFrom');
  if (updatedFrom !== YTC.updates.current()) await chrome.tabs.create({ url: chrome.runtime.getURL('src/update/update.html#done') });
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await splitLiveChat(reason).catch((error) => console.error('[youtube-refined] migration failed', error));
  await queueSync();
  await confirmUpdate();
});

chrome.runtime.onStartup.addListener(async () => {
  await queueSync();
  const { checkForUpdates } = YTC.sanitizeAll(await chrome.storage.sync.get('checkForUpdates'));
  if (checkForUpdates) await YTC.updates.checkDaily();
});

chrome.storage.onChanged.addListener((changes, area) => {
  const watched = area === 'sync' ? ['enabled', 'blockShorts', 'shortsLinks', 'checkForUpdates'] : ['update'];
  if (watched.some((key) => key in changes)) queueSync();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-enabled') return;
  const { enabled } = YTC.sanitizeAll(await chrome.storage.sync.get('enabled'));
  await chrome.storage.sync.set({ enabled: !enabled });
});
