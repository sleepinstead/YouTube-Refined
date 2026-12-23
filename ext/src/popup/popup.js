/** Popup and options page. Every control with data-setting is bound to the setting of that name. */
(function () {
  const { YTC } = globalThis;
  const $ = (id) => document.getElementById(id);

  const controls = new Map([...document.querySelectorAll('[data-setting]')].map((control) => [control.dataset.setting, control]));
  const tabs = [...document.querySelectorAll('.tab')];
  const slider = $('slider');
  const VERSION = chrome.runtime.getManifest().version;

  let settings = YTC.defaults();

  /* ---------------------------------------------------------------- status */

  let statusTimer = 0;

  function setStatus(message, isError = false) {
    const status = $('status');
    status.textContent = message;
    status.dataset.state = isError ? 'error' : 'saved';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { status.dataset.state = 'idle'; }, isError ? 5000 : 1400);
  }

  /* --------------------------------------------------------------- storage */

  const TYPING_DELAY = 300;
  let pending = {};
  let writeTimer = 0;

  async function flush() {
    clearTimeout(writeTimer);
    const items = pending;
    pending = {};
    if (!Object.keys(items).length) return;
    try {
      await chrome.storage.sync.set(items);
      setStatus('Saved');
      setTimeout(refreshPage, 200);
    } catch (error) {
      setStatus(/quota_?bytes/i.test(error?.message) ? 'List too long to save' : 'Not saved', true);
      // A list that is too long stays on screen, so nothing typed is lost.
      if (!Object.values(items).some(Array.isArray)) load();
    }
  }

  /** Switches save at once. Typing and dragging wait for a pause, but never past the popup closing. */
  function save(key, value, delay = 0) {
    settings = { ...settings, [key]: YTC.sanitize(key, value) };
    pending[key] = settings[key];
    clearTimeout(writeTimer);
    if (delay) writeTimer = setTimeout(flush, delay);
    else flush();
    render(key);
  }

  addEventListener('pagehide', flush);

  /* ---------------------------------------------------------------- render */

  /** `editing` is the setting being typed in, whose text is left alone until the user moves on. */
  function render(editing) {
    for (const [key, control] of controls) {
      const value = settings[key];
      if (control.type === 'checkbox') control.checked = value;
      else if (key === editing && control === document.activeElement && control.localName !== 'select') continue;
      else control.value = Array.isArray(value) ? value.join('\n') : String(value);
    }

    slider.value = String(settings.columns);
    $('decrement').disabled = settings.columns <= YTC.SETTINGS.columns.min;
    $('increment').disabled = settings.columns >= YTC.SETTINGS.columns.max;
    $('resetColumns').hidden = settings.columns === YTC.SETTINGS.columns.initial;

    for (const group of document.querySelectorAll('[data-needs]')) group.inert = !settings[group.dataset.needs];
    $('panels').inert = !settings.enabled;
    renderBanner();
  }

  /* ---------------------------------------------------------- current page */

  /** What the content script reports for the tab behind the popup. */
  let page = { tabId: null, stale: false, columns: null, hidden: 0 };

  async function refreshPage() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !/^https?:\/\/www\.youtube\.com\//.test(tab.url)) {
      page = { tabId: null, stale: false, columns: null, hidden: 0 };
    } else {
      try {
        const report = await chrome.tabs.sendMessage(tab.id, 'ytc-status');
        page = { tabId: tab.id, stale: false, ...report };
      } catch {
        page = { tabId: tab.id, stale: tab.status === 'complete', columns: null, hidden: 0 };
      }
    }
    renderPage();
  }

  function renderPage() {
    const { columns } = page;
    const note = $('columnsNote');
    const clamped = columns && columns.effective < columns.wanted;
    note.hidden = !clamped;
    note.textContent = clamped
      ? `This window only has room for ${columns.effective} of your ${columns.wanted} columns.`
      : '';
    $('pageInfo').textContent = page.hidden
      ? `${page.hidden} hidden on this page`
      : `Version ${VERSION}`;
    renderBanner();
  }

  let notice = '';
  /** The version GitHub has, when it is newer than this one. */
  let update = null;
  let bannerAction = null;

  function renderBanner() {
    const message = notice
      || (!settings.enabled && 'Paused. YouTube looks the way it normally does.')
      || (page.stale && 'This tab was open before YouTube Refined was installed or updated.')
      || (update && `Version ${update} is available.`)
      || '';
    $('banner').hidden = !message;
    $('bannerText').textContent = message;

    const quiet = notice || !settings.enabled;
    bannerAction = (!quiet && page.stale && reloadTab) || (!quiet && update && openUpdater) || null;
    $('bannerAction').hidden = !bannerAction;
    $('bannerAction').textContent = bannerAction === openUpdater ? 'Update' : 'Reload tab';
  }

  async function reloadTab() {
    await chrome.tabs.reload(page.tabId);
    close();
  }

  async function openUpdater() {
    await chrome.tabs.create({ url: chrome.runtime.getURL('src/update/update.html') });
    if (!document.documentElement.classList.contains('in-tab')) close();
  }

  async function lookForUpdate() {
    update = settings.checkForUpdates ? await YTC.updates.checkDaily().catch(() => null) : null;
    renderBanner();
  }

  $('bannerAction').addEventListener('click', () => bannerAction?.());
  $('openUpdater').addEventListener('click', openUpdater);

  /* -------------------------------------------------------------- controls */

  for (const [key, control] of controls) {
    if (control.type === 'checkbox') {
      control.addEventListener('change', () => save(key, control.checked));
    } else if (control.localName === 'select') {
      control.addEventListener('change', () => save(key, control.value));
    } else {
      control.addEventListener('input', () => {
        // An emptied number box means the user is about to type a new number.
        if (control.type !== 'number' || control.value !== '') save(key, control.value, TYPING_DELAY);
      });
      control.addEventListener('blur', () => {
        flush();
        render();
      });
    }
  }

  slider.addEventListener('input', () => save('columns', slider.value, TYPING_DELAY));
  $('decrement').addEventListener('click', () => save('columns', settings.columns - 1, TYPING_DELAY));
  $('increment').addEventListener('click', () => save('columns', settings.columns + 1, TYPING_DELAY));
  $('resetColumns').addEventListener('click', () => save('columns', YTC.SETTINGS.columns.initial));

  /* ------------------------------------------------------------------ tabs */

  function selectTab(tab, focus) {
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute('aria-selected', String(selected));
      other.tabIndex = selected ? 0 : -1;
      $(other.getAttribute('aria-controls')).hidden = !selected;
    }
    $('panels').scrollTop = 0;
    if (focus) tab.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      const target = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      selectTab(tabs[target], true);
    });
  });

  /* ------------------------------------------------ export, import, reset */

  async function replaceAll(values, message) {
    clearTimeout(writeTimer);
    pending = {};
    try {
      await chrome.storage.sync.set(YTC.sanitizeAll(values));
      setStatus(message);
    } catch {
      setStatus('Not saved', true);
    }
    await load();
    setTimeout(refreshPage, 200);
  }

  $('export').addEventListener('click', async () => {
    await flush();
    const file = new Blob([`${JSON.stringify({ app: 'youtube-refined', version: VERSION, settings }, null, 2)}\n`], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'youtube-refined-settings.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  $('import').addEventListener('click', async () => {
    // Choosing a file can close a popup before the file is read, so importing happens in a tab.
    if (await chrome.tabs.getCurrent()) $('importFile').click();
    else chrome.tabs.create({ url: `${chrome.runtime.getURL('src/popup/popup.html')}#import` });
  });

  $('importFile').addEventListener('change', async ({ target }) => {
    const [file] = target.files;
    target.value = '';
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (backup?.app !== 'youtube-refined' || !backup.settings || typeof backup.settings !== 'object') throw new Error('not a backup');
      notice = '';
      await replaceAll(backup.settings, 'Imported');
    } catch {
      setStatus('Not a settings file', true);
    }
  });

  let resetTimer = 0;

  $('reset').addEventListener('click', async ({ currentTarget: button }) => {
    clearTimeout(resetTimer);
    const confirmed = button.dataset.armed === 'true';
    button.dataset.armed = String(!confirmed);
    button.textContent = confirmed ? 'Reset' : 'Reset everything?';
    if (confirmed) {
      await replaceAll(YTC.defaults(), 'Reset');
      return;
    }
    resetTimer = setTimeout(() => {
      button.dataset.armed = 'false';
      button.textContent = 'Reset';
    }, 4000);
  });

  /* ----------------------------------------------------------------- start */

  async function load() {
    try {
      settings = YTC.sanitizeAll(await chrome.storage.sync.get(null));
    } catch {
      setStatus('Could not load settings', true);
    }
    render();
  }

  // The keyboard shortcut, another window or another computer can change settings while this is open.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key in YTC.SETTINGS && !(key in pending)) settings = { ...settings, [key]: YTC.sanitize(key, newValue) };
    }
    render(document.activeElement?.dataset.setting);
  });

  chrome.tabs.getCurrent().then((tab) => {
    if (!tab) return;
    document.documentElement.classList.add('in-tab');
    if (location.hash === '#import') {
      notice = 'Click Import below and choose the settings file you exported.';
      renderBanner();
      $('import').focus();
    }
  });

  load().then(() => {
    refreshPage();
    lookForUpdate();
  });
})();
