/** Replaces the files in the extension's folder with those of a release. Nothing is written until every download has been checked. */
(function (global) {
  const YTC = (global.YTC = global.YTC || {});

  /** Where the extension lives in the repository. */
  const SOURCE = 'ext/';
  const MANIFEST = 'manifest.json';

  /** The fingerprint Git gives a file, which GitHub lists for every file in a release. */
  async function fingerprint(bytes) {
    const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
    const blob = new Uint8Array(header.length + bytes.length);
    blob.set(header);
    blob.set(bytes, header.length);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', blob));
    return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  /** Every file of a release as a map from path to fingerprint. */
  async function listRelease(version) {
    const { tree, truncated } = await YTC.updates.getJson(`git/trees/v${version}?recursive=1`);
    const files = new Map(tree
      .filter(({ type, path }) => type === 'blob' && path.startsWith(SOURCE))
      .map(({ path, sha }) => [path.slice(SOURCE.length), sha]));
    if (truncated || !files.has(MANIFEST)) throw new Error('The release is incomplete.');
    return files;
  }

  async function downloadFile(version, path) {
    const address = `${SOURCE}${path}`.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(`https://raw.githubusercontent.com/${YTC.updates.REPOSITORY}/v${version}/${address}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not download ${path}.`);
    return new Uint8Array(await response.arrayBuffer());
  }

  /* ---------------------------------------------------------------- folder */

  async function locate(folder, path, create = false) {
    const parts = path.split('/');
    const name = parts.pop();
    let parent = folder;
    for (const part of parts) parent = await parent.getDirectoryHandle(part, { create });
    return { parent, name };
  }

  /** The file's bytes, or null when there is no such file. */
  async function read(folder, path) {
    try {
      const { parent, name } = await locate(folder, path);
      const file = await (await parent.getFileHandle(name)).getFile();
      return new Uint8Array(await file.arrayBuffer());
    } catch (error) {
      if (error.name === 'NotFoundError') return null;
      throw error;
    }
  }

  async function write(folder, path, bytes) {
    const { parent, name } = await locate(folder, path, true);
    const stream = await (await parent.getFileHandle(name, { create: true })).createWritable();
    await stream.write(bytes);
    await stream.close();
  }

  async function remove(folder, path) {
    const { parent, name } = await locate(folder, path);
    await parent.removeEntry(name);
  }

  /** Proves this is the folder Chrome runs the extension from, by putting a file in it and loading that file. */
  async function isOwnFolder(folder) {
    const manifest = await read(folder, MANIFEST);
    if (!manifest) return false;
    try {
      if (JSON.parse(new TextDecoder().decode(manifest)).name !== chrome.runtime.getManifest().name) return false;
    } catch {
      return false;
    }
    const secret = crypto.randomUUID();
    const probe = `update-check-${secret}.txt`;
    try {
      await write(folder, probe, new TextEncoder().encode(secret));
      return await fetch(chrome.runtime.getURL(probe)).then((response) => response.text()).catch(() => '') === secret;
    } finally {
      await remove(folder, probe).catch(() => {});
    }
  }

  /* ---------------------------------------------------------------- update */

  /**
   * Works out what has to change. `edited` lists files the user has altered, which the update would replace.
   * `before` is the running version's file list, or null when that version was never released.
   */
  async function plan(folder, before, after) {
    const writes = [];
    const removals = [];
    const edited = [];
    for (const path of new Set([...after.keys(), ...(before?.keys() ?? [])])) {
      const bytes = await read(folder, path);
      const now = bytes && await fingerprint(bytes);
      if (now === (after.get(path) ?? null)) continue;
      if (now && now !== before?.get(path)) edited.push(path);
      if (after.has(path)) writes.push(path);
      else removals.push(path);
    }
    return { writes, removals, edited };
  }

  function checkManifest(bytes, version) {
    const manifest = JSON.parse(new TextDecoder().decode(bytes));
    if (manifest.version !== version) throw new Error('The release does not match its version number.');
    const browser = /Chrom(?:e|ium)\/([\d.]+)/.exec(navigator.userAgent)?.[1];
    const needed = manifest.minimum_chrome_version;
    if (browser && needed && YTC.updates.isNewer(needed, browser)) throw new Error(`This update needs Chrome ${needed} or newer.`);
  }

  /** Downloads and checks everything first, then writes. If writing fails, the old files are put back. */
  async function install(folder, version, after, { writes, removals }, download = downloadFile) {
    const files = new Map(await Promise.all(writes.map(async (path) => {
      const bytes = await download(version, path);
      if (await fingerprint(bytes) !== after.get(path)) throw new Error(`${path} was damaged on the way. Try again.`);
      return [path, bytes];
    })));
    checkManifest(files.get(MANIFEST) ?? await read(folder, MANIFEST), version);

    // The manifest goes last, so the folder only claims to be the new version once it is.
    const order = [...files.keys()].sort((a, b) => (a === MANIFEST) - (b === MANIFEST));
    const old = new Map();
    for (const path of [...order, ...removals]) old.set(path, await read(folder, path));

    const touched = [];
    try {
      for (const path of order) {
        touched.push(path);
        await write(folder, path, files.get(path));
      }
      for (const path of removals) {
        touched.push(path);
        await remove(folder, path);
      }
    } catch (cause) {
      const failed = [];
      for (const path of touched.reverse()) {
        const bytes = old.get(path);
        await (bytes ? write(folder, path, bytes) : remove(folder, path)).catch((error) => {
          if (error.name !== 'NotFoundError') failed.push(path);
        });
      }
      throw new Error(failed.length
        ? 'The update stopped halfway and the old files could not be put back. Download the ZIP from GitHub and replace the folder.'
        : 'The files could not be written, so the old version was put back.', { cause });
    }
  }

  YTC.installer = { fingerprint, listRelease, isOwnFolder, plan, install };
})(globalThis);
