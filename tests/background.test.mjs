/** Loads the service worker with a stand-in for Chrome and checks what it stores and shows. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = (path) => readFileSync(new URL(`../ext/src/${path}`, import.meta.url), 'utf8');

function worker({ sync = {}, local = {}, version = '0.0.2', newest = version } = {}) {
  const events = {};
  const event = (name) => ({ addListener: (listener) => { events[name] = listener; } });
  const area = (data) => ({
    get: async (keys) => Object.fromEntries((keys === null ? Object.keys(data) : [keys].flat()).filter((key) => key in data).map((key) => [key, data[key]])),
    set: async (values) => { Object.assign(data, values); },
    remove: async (key) => { delete data[key]; },
  });
  const state = { sync, local, rules: [], badge: null, opened: [], requests: 0 };
  const context = vm.createContext({
    console,
    URL,
    fetch: async () => {
      state.requests += 1;
      return { ok: true, status: 200, json: async () => ({ tag_name: `v${newest}` }) };
    },
  });
  context.chrome = {
    storage: { sync: area(sync), local: area(local), onChanged: event('changed') },
    runtime: {
      onInstalled: event('installed'),
      onStartup: event('startup'),
      getManifest: () => ({ version }),
      getURL: (path) => path,
    },
    management: { getSelf: async () => ({ installType: 'development' }) },
    tabs: { create: async ({ url }) => { state.opened.push(url); } },
    commands: { onCommand: event('command') },
    action: { setBadgeBackgroundColor: async () => {}, setBadgeText: async ({ text }) => { state.badge = text; }, setTitle: async () => {} },
    declarativeNetRequest: {
      getDynamicRules: async () => state.rules,
      updateDynamicRules: async ({ removeRuleIds, addRules }) => {
        state.rules = [...state.rules.filter(({ id }) => !removeRuleIds.includes(id)), ...addRules];
      },
    },
  };
  context.importScripts = (...paths) => paths.forEach((path) => vm.runInContext(source(path), context));
  vm.runInContext(source('background.js'), context);
  return { events, state };
}

test('updating keeps live chat hidden for people who had the whole column hidden', async () => {
  const { events, state } = worker({ sync: { hideRecommendations: true } });
  await events.installed({ reason: 'update' });
  assert.equal(state.sync.hideLiveChat, true);
});

test('that happens once, and never for a new installation', async () => {
  const { events, state } = worker({ sync: { hideRecommendations: true } });
  await events.installed({ reason: 'install' });
  await events.installed({ reason: 'update' });
  assert.equal('hideLiveChat' in state.sync, false);
});

test('Shorts rules and the badge follow the settings', async () => {
  const { events, state } = worker();
  await events.installed({ reason: 'install' });
  assert.equal(state.rules.length, 2);
  assert.equal(state.badge, '');

  await events.command('toggle-enabled');
  assert.equal(state.sync.enabled, false);
  await events.startup();
  assert.equal(state.rules.length, 0);
  assert.equal(state.badge, 'OFF');
});

test('a newer release is looked for once a day, and shown on the icon', async () => {
  const { events, state } = worker({ newest: '0.0.3' });
  await events.startup();
  await events.startup();
  assert.equal(state.requests, 1);
  await events.changed({ update: {} }, 'local');
  await events.startup();
  assert.equal(state.badge, 'NEW');
});

test('nothing is asked when looking for updates is switched off', async () => {
  const { events, state } = worker({ sync: { checkForUpdates: false }, newest: '0.0.3' });
  await events.startup();
  assert.equal(state.requests, 0);
  assert.equal(state.badge, '');
});

test('the updater page returns once after an update', async () => {
  const { events, state } = worker({ version: '0.0.3', local: { updatedFrom: '0.0.2' } });
  await events.installed({ reason: 'update' });
  await events.installed({ reason: 'update' });
  assert.deepEqual(state.opened, ['src/update/update.html#done']);
});
