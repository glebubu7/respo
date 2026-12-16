import { test } from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, value); },
    removeItem(key) { storage.delete(key); },
  },
};

const epg = await import('../src/catalog/epgMatch.js');

const m3u = (k, t, n) => ({ k, t, n });
const xmltv = (channelId, names, sourceId = 'source-1') => ({
  channelId, names, icon: '', sourceId,
});

test('matches exact tvg-id before names', () => {
  const result = epg.matchEpgChannels(
    [m3u('a', 'channel.one', 'Different name')],
    [xmltv('channel.one', ['XMLTV name'])],
  );
  assert.equal(result.matches.a.method, 'tvg-id');
  assert.equal(result.matches.a.channelId, 'channel.one');
});

test('matches normalised tvg-id only when unique', () => {
  const result = epg.matchEpgChannels(
    [m3u('a', 'Channel_One', 'Different name')],
    [xmltv('channel-one', ['XMLTV name'])],
  );
  assert.equal(result.matches.a.method, 'normalised-id');
});

test('matches a unique normalised display name', () => {
  const result = epg.matchEpgChannels(
    [m3u('a', '', 'Тестовый Канал HD')],
    [xmltv('xml-1', ['Тестовый канал HD'])],
  );
  assert.equal(result.matches.a.method, 'name');
});

test('does not guess when a display name is ambiguous', () => {
  const result = epg.matchEpgChannels(
    [m3u('a', '', 'News')],
    [xmltv('news-1', ['News']), xmltv('news-2', ['NEWS'])],
  );
  assert.equal(result.matches.a, undefined);
  assert.equal(result.ambiguous.a, 'name');
  assert.deepEqual(result.unmatched, []);
});

test('manual mapping takes priority over automatic matching', () => {
  const result = epg.matchEpgChannels(
    [m3u('a', 'one', 'News')],
    [xmltv('one', ['News']), xmltv('two', ['Other'])],
    { a: 'two' },
  );
  assert.equal(result.matches.a.channelId, 'two');
  assert.equal(result.matches.a.method, 'manual');
});

test('stores and removes manual mappings', () => {
  epg.resetEpgMappings();
  epg.setEpgMapping('channel-key', 'xml-channel');
  assert.equal(epg.getEpgMappings()['channel-key'], 'xml-channel');
  assert.equal(epg.removeEpgMapping('channel-key'), true);
  assert.equal(epg.removeEpgMapping('channel-key'), false);
});
