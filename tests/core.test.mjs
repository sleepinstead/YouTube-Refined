/** Settings, Shorts addresses and packaging. Run every test with: node --test tests/*.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import '../ext/src/core/settings.js';
import '../ext/src/core/shorts-url.js';
import '../ext/src/core/filters.js';

const { YTC } = globalThis;
const ext = new URL('../ext/', import.meta.url);
const read = (path) => readFileSync(new URL(path, ext), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

test('damaged or foreign values fall back to defaults', () => {
  assert.deepEqual(YTC.sanitizeAll(null), YTC.defaults());
  assert.deepEqual(YTC.sanitizeAll({ blockShorts: 'yes', columns: 'x', videoQuality: '9k', unknown: 1 }), YTC.defaults());
  assert.equal(YTC.sanitize('columns', 99), 10);
  assert.equal(YTC.sanitize('columns', '0'), 1);
  assert.equal(YTC.sanitize('blockShorts', false), false);
});

test('lists drop blank lines and repeats', () => {
  assert.deepEqual(YTC.sanitize('blockedWords', ' one \n\nONE\ntwo  words\n'), ['one', 'two words']);
  assert.deepEqual(YTC.sanitize('blockedWords', [1, null, 'ok']), ['ok']);
});

test('defaults cannot be changed by accident', () => {
  YTC.defaults().blockedWords.push('x');
  assert.deepEqual(YTC.defaults().blockedWords, []);
});

test('columns shrink to fit the window', () => {
  assert.equal(YTC.effectiveColumns(10, 600), 4);
  assert.equal(YTC.effectiveColumns(4, 50), 1);
  assert.equal(YTC.effectiveColumns(4, 0), 4);
});

const HOME = 'https://www.youtube.com/';
const SHORTS = [
  // address, with "home", with "player"
  ['https://www.youtube.com/shorts/aqz-KE-bpKQ', HOME, `${HOME}watch?v=aqz-KE-bpKQ`],
  ['https://youtube.com/shorts/aqz-KE-bpKQ?feature=share', HOME, `${HOME}watch?v=aqz-KE-bpKQ`],
  ['https://m.youtube.com/shorts/aqz-KE-bpKQ/', HOME, `${HOME}watch?v=aqz-KE-bpKQ`],
  ['https://www.youtube.com/shorts/', HOME, HOME],
  ['https://www.youtube.com/shorts', HOME, HOME],
  ['https://www.youtube.com/@name/shorts', `${HOME}@name`, `${HOME}@name`],
  ['https://www.youtube.com/channel/UC123/shorts?x=1', `${HOME}channel/UC123`, `${HOME}channel/UC123`],
  ['https://www.youtube.com/hashtag/shorts', null, null],
  ['https://www.youtube.com/watch?v=shorts', null, null],
  ['https://www.youtube.com/@shorts', null, null],
  ['https://www.instagram.com/reel/abc/', null, null],
  ['https://studio.youtube.com/shorts/abc', null, null],
];

for (const [address, home, player] of SHORTS) {
  test(`Shorts address: ${address}`, () => {
    assert.equal(YTC.shortsReplacement(address, 'home'), home);
    assert.equal(YTC.shortsReplacement(address, 'player'), player);
    // The network rules have to agree with the page script.
    for (const [mode, expected] of [['home', home], ['player', player]]) {
      const [rule] = YTC.shortsRules(mode)
        .filter(({ condition }) => new RegExp(condition.regexFilter).test(address))
        .sort((a, b) => b.priority - a.priority);
      const { url, regexSubstitution } = rule?.action.redirect ?? {};
      const match = rule && new RegExp(rule.condition.regexFilter).exec(address);
      assert.equal(url ?? regexSubstitution?.replace('\\1', match[1]) ?? null, expected);
    }
  });
}

test('relative links and nonsense are handled', () => {
  assert.equal(YTC.shortsReplacement('/shorts/abc', 'home'), HOME);
  assert.equal(YTC.shortsReplacement('javascript:void(0)', 'home'), null);
  assert.equal(YTC.shortsReplacement('http://[', 'home'), null);
});

test('blocked words match whole words in any script', () => {
  const matches = (word, title) => YTC.filters.wordMatcher([word]).test(title);
  assert.ok(matches('cat', 'My CAT is loud'));
  assert.ok(matches('cat', 'cat!'));
  assert.ok(!matches('cat', 'Free education'));
  assert.ok(matches('c++', 'Learn C++ today'));
  assert.ok(matches('top 10', 'TOP  10 moments'));
  assert.ok(matches('猫', 'かわいい猫の動画'));
  assert.ok(matches('кот', 'Мой кот спит'));
  assert.ok(!matches('кот', 'который час'));
  assert.equal(YTC.filters.wordMatcher([]), null);
});

test('channels match by name, handle or address', () => {
  const { channelKey } = YTC.filters;
  assert.equal(channelKey('@LofiGirl'), channelKey('Lofi Girl'));
  assert.equal(channelKey('https://www.youtube.com/@LofiGirl/videos'), channelKey('@lofigirl'));
  assert.equal(channelKey('youtube.com/channel/UC_a-b'), channelKey('UC_a-b'));
  assert.notEqual(channelKey('🎵'), '');
});

test('every file the manifest names is there', () => {
  const files = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    manifest.options_ui.page,
    ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap(({ js = [], css = [] }) => [...js, ...css]),
  ];
  for (const file of files) assert.ok(existsSync(new URL(file, ext)), file);
});

test('every setting has one control, and every control a setting', () => {
  const html = read('src/popup/popup.html');
  const controls = [...html.matchAll(/data-setting="(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual([...controls].sort(), Object.keys(YTC.SETTINGS).sort());
  for (const [, needed] of html.matchAll(/data-needs="(\w+)"/g)) assert.ok(needed in YTC.SETTINGS, needed);
});

test('dropdowns offer exactly the values a setting accepts', () => {
  const html = read('src/popup/popup.html');
  for (const [key, { options }] of Object.entries(YTC.SETTINGS)) {
    if (!options) continue;
    const select = new RegExp(`<select id="${key}"[^]*?</select>`).exec(html)[0];
    assert.deepEqual([...select.matchAll(/value="([^"]+)"/g)].map((match) => match[1]), options, key);
  }
});

test('every style switch in refined.css is a real setting', () => {
  for (const [, key] of read('src/content/refined.css').matchAll(/data-ytc~="(\w+)"/g)) assert.ok(key in YTC.SETTINGS, key);
});
