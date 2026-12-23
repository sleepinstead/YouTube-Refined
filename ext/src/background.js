/** Service worker: redirects Shorts before they load, shows the paused badge and handles the keyboard shortcut. */
importScripts('core/settings.js', 'core/shorts-url.js');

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
  await chrome.action.setBadgeText({ text: settings.enabled ? '' : 'OFF' });
  await chrome.action.setTitle({ title: settings.enabled ? 'YouTube Refined' : 'YouTube Refined (paused)' });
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

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await splitLiveChat(reason).catch((error) => console.error('[youtube-refined] migration failed', error));
  await queueSync();
});

chrome.runtime.onStartup.addListener(queueSync);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && ['enabled', 'blockShorts', 'shortsLinks'].some((key) => key in changes)) queueSync();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-enabled') return;
  const { enabled } = YTC.sanitizeAll(await chrome.storage.sync.get('enabled'));
  await chrome.storage.sync.set({ enabled: !enabled });
});
