/** The updater page: finds the newest release, asks for the extension's folder once and replaces its files. */
(function () {
  const { updates, installer } = globalThis.YTC;
  const $ = (id) => document.getElementById(id);
  const button = $('action');

  /** Shows one message and, when there is something to do, one button. */
  function show(message, detail = '', label = '', action = null) {
    $('message').textContent = message;
    $('detail').textContent = detail;
    button.hidden = !label;
    button.textContent = label;
    button.onclick = action && (() => attempt(action));
  }

  async function attempt(action) {
    button.disabled = true;
    try {
      await action();
    } catch (error) {
      // Closing the folder picker is a choice, not a failure.
      if (error.name !== 'AbortError') {
        console.error('[youtube-refined] update failed', error);
        const offline = error instanceof TypeError;
        show('The update didn’t work', offline ? 'GitHub could not be reached. Check your connection.' : error.message, 'Try again', start);
      }
    } finally {
      button.disabled = false;
    }
  }

  /* --------------------------------------------------- remembered folder */

  /** Folder permissions cannot go in chrome.storage, only in IndexedDB. */
  function store(mode, use) {
    return new Promise((resolve, reject) => {
      const opening = indexedDB.open('updater', 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore('folder');
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const database = opening.result;
        try {
          const transaction = database.transaction('folder', mode);
          const request = use(transaction.objectStore('folder'));
          transaction.oncomplete = () => resolve(request.result);
          transaction.onabort = () => reject(transaction.error);
        } catch (error) {
          reject(error);
        } finally {
          // Takes effect once the transaction above has finished.
          database.close();
        }
      };
    });
  }

  const remembered = () => store('readonly', (folder) => folder.get('own')).catch(() => undefined);
  const remember = (folder) => store('readwrite', (all) => all.put(folder, 'own')).catch(() => {});
  const forget = () => store('readwrite', (all) => all.delete('own')).catch(() => {});

  /* ---------------------------------------------------------------- steps */

  async function start() {
    show('Asking GitHub for the newest version…');
    if (!(await updates.isSupported())) {
      show('Chrome keeps this copy up to date', 'There is nothing to do here.');
      return;
    }
    const version = await updates.check();
    if (!version) {
      show('You have the newest version', `Version ${updates.current()}`, 'Check again', start);
      return;
    }
    $('notes').href = `https://github.com/${updates.REPOSITORY}/releases/tag/v${version}`;
    $('notes').hidden = false;
    offer(version, await remembered());
  }

  function offer(version, folder) {
    const title = `Version ${version} is available`;
    if (folder) {
      show(title, `You have ${updates.current()}. Your settings are kept.`, 'Update', () => update(version, folder));
    } else {
      show(
        title,
        'Choose the folder you loaded YouTube Refined from, the one containing manifest.json. Chrome will ask to let this page edit it. You only choose it once.',
        'Choose folder and update',
        async () => update(version, await showDirectoryPicker({ id: 'extension', mode: 'readwrite' })),
      );
    }
  }

  async function update(version, folder) {
    if (await folder.requestPermission({ mode: 'readwrite' }) !== 'granted') {
      show('Chrome needs your permission', 'The update has to replace files in the extension’s folder.', 'Try again', () => update(version, folder));
      return;
    }
    show('Checking the folder…');
    if (!(await installer.isOwnFolder(folder).catch(() => false))) {
      await forget();
      offer(version, null);
      $('message').textContent = 'That isn’t the folder Chrome is using';
      return;
    }
    await remember(folder);

    const [before, after] = await Promise.all([
      installer.listRelease(updates.current()).catch(() => null),
      installer.listRelease(version),
    ]);
    const changes = await installer.plan(folder, before, after);
    const proceed = () => replace(version, folder, after, changes);
    if (!changes.edited.length) return proceed();

    const shown = changes.edited.slice(0, 5).join(', ');
    const more = changes.edited.length > 5 ? ` and ${changes.edited.length - 5} more` : '';
    show(
      'Some files don’t match the released version',
      `If you changed them yourself, save a copy first. The update replaces ${shown}${more}.`,
      'Replace them and update',
      proceed,
    );
  }

  async function replace(version, folder, after, changes) {
    show(`Installing version ${version}…`, 'Keep this page open.');
    await installer.install(folder, version, after, changes);
    // The service worker of the new version sees this and reopens the page to say it worked.
    await chrome.storage.local.set({ updatedFrom: updates.current() });
    chrome.runtime.reload();
  }

  if (location.hash === '#done') {
    show(`Updated to version ${updates.current()}`, 'Reload any YouTube tabs that were already open.');
  } else {
    attempt(start);
  }
})();
