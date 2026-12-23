/** Checks for updates and replaces files, against a folder kept in memory. */
import test from 'node:test';
import assert from 'node:assert/strict';
import '../ext/src/core/updates.js';
import '../ext/src/update/install.js';

const { updates, installer } = globalThis.YTC;
const bytes = (text) => new TextEncoder().encode(text);
const manifest = (version, more = {}) => JSON.stringify({ name: 'YouTube Refined', version, ...more });
const release = async (files) => new Map(await Promise.all(
  Object.entries(files).map(async ([path, text]) => [path, await installer.fingerprint(bytes(text))]),
));

/** A folder with the same methods as Chrome's. Writing `failOn` fails once. */
function folder(files, failOn) {
  const missing = () => Object.assign(new Error('missing'), { name: 'NotFoundError' });
  const at = (prefix) => ({
    async getDirectoryHandle(name, { create } = {}) {
      const path = `${prefix}${name}/`;
      if (!create && !Object.keys(files).some((file) => file.startsWith(path))) throw missing();
      return at(path);
    },
    async getFileHandle(name, { create } = {}) {
      const path = prefix + name;
      if (!create && !(path in files)) throw missing();
      let written;
      return {
        getFile: async () => new Blob([files[path]]),
        createWritable: async () => ({
          write: async (data) => { written = new TextDecoder().decode(data); },
          close: async () => {
            if (path === failOn) {
              failOn = null;
              throw new Error('disk full');
            }
            files[path] = written;
          },
        }),
      };
    },
    async removeEntry(name) {
      if (!(prefix + name in files)) throw missing();
      delete files[prefix + name];
    },
  });
  return at('');
}

const OLD = { 'manifest.json': manifest('0.0.2'), 'src/a.js': 'a', 'src/gone.js': 'gone' };
const NEW = { 'manifest.json': manifest('0.0.3'), 'src/a.js': 'a2', 'src/new/b.js': 'b' };
const download = async (_version, path) => bytes(NEW[path]);

async function update(files, { failOn, get = download, to = NEW } = {}) {
  const target = folder(files, failOn);
  const after = await release(to);
  const changes = await installer.plan(target, await release(OLD), after);
  await installer.install(target, '0.0.3', after, changes, get);
}

test('versions are compared number by number', () => {
  assert.ok(updates.isNewer('0.0.10', '0.0.9'));
  assert.ok(updates.isNewer('1.1.0', '0.0.9'));
  assert.ok(!updates.isNewer('0.0.2', '0.0.2'));
  assert.ok(!updates.isNewer('0.0.2', '0.0.2.0'));
  assert.ok(!updates.isNewer('0.0.1', '0.0.2'));
});

test('fingerprints match the ones Git makes', async () => {
  assert.equal(await installer.fingerprint(bytes('')), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  assert.equal(await installer.fingerprint(bytes('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

test('an update changes, adds and removes files, and leaves strangers alone', async () => {
  const files = { ...OLD, 'notes.txt': 'mine' };
  await update(files);
  assert.deepEqual(files, { ...NEW, 'notes.txt': 'mine' });
});

test('files the user edited are reported', async () => {
  const plan = async (files, before) => (await installer.plan(folder(files), before, await release(NEW))).edited.sort();
  assert.deepEqual(await plan({ ...OLD }, await release(OLD)), []);
  assert.deepEqual(await plan({ ...OLD, 'src/a.js': 'mine', 'src/gone.js': 'mine' }, await release(OLD)), ['src/a.js', 'src/gone.js']);
  assert.deepEqual(await plan({ ...OLD, 'src/new/b.js': 'mine' }, await release(OLD)), ['src/new/b.js']);
  assert.deepEqual(await plan({ ...OLD }, null), ['manifest.json', 'src/a.js'], 'unknown version');
});

test('a damaged download changes nothing', async () => {
  const files = { ...OLD };
  await assert.rejects(update(files, { get: async () => bytes('broken') }), /damaged/);
  assert.deepEqual(files, OLD);
});

test('a release with the wrong version inside changes nothing', async () => {
  const files = { ...OLD };
  const to = { ...NEW, 'manifest.json': manifest('0.0.9') };
  await assert.rejects(update(files, { to, get: async (_version, path) => bytes(to[path]) }), /version number/);
  assert.deepEqual(files, OLD);
});

for (const failOn of ['src/a.js', 'src/new/b.js', 'manifest.json']) {
  test(`the old version comes back when ${failOn} cannot be written`, async () => {
    const files = { ...OLD };
    await assert.rejects(update(files, { failOn }), /put back/);
    assert.deepEqual(files, OLD);
  });
}
