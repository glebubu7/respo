import test from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map();
storage.set('prosperlgtv.favourites.v1', JSON.stringify([{
  id: 'old|id:news.us',
  src: 'old',
  ch: {
    k: 'id:news.us',
    n: 'News',
    l: 'logo.png',
    co: ['United States'],
    s: [{ u: 'https://old.example/stream.m3u8' }],
  },
}]));

globalThis.window = {
  localStorage: {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, value); },
    removeItem(key) { storage.delete(key); },
  },
};

const data = await import('../src/userdata.js');

test('глобальное избранное сохраняется и безопасно сопоставляется', () => {
  const saved = data.favouritesOf('old', null);

  assert.equal(saved.length, 1);
  assert.equal(saved[0].t, 'news.us');
  assert.deepEqual(saved[0].s, []);
  assert.equal(data.isFavourite('another-source', {
    k: 'id:news.us', t: 'news.us', n: 'News', co: ['United States'],
  }), true);

  const live = {
    k: 'id:news.us',
    t: 'news.us',
    n: 'News HD',
    l: 'new-logo.png',
    co: ['United States'],
    s: [{ u: 'https://new.example/live.m3u8' }],
  };

  const matched = data.favouritesOf('new', new Map([[live.k, live]]));
  assert.equal(matched[0], live);
  assert.equal(matched[0].s[0].u, 'https://new.example/live.m3u8');

  data.forgetSource('old');
  assert.equal(data.favouriteCount(), 1);

  const missing = data.favouritesOf('new', new Map());
  assert.equal(missing[0].available, false);
  assert.deepEqual(missing[0].s, []);

  const returned = data.favouritesOf('new', new Map([[live.k, live]]));
  assert.equal(returned[0], live);
});

test('каналы без tvg-id не сопоставляются неоднозначно', () => {
  data.resetUserData();

  const channel = {
    k: 'u:old-url',
    t: '',
    n: 'Local TV',
    l: '',
    c: [],
    co: ['Kazakhstan'],
    la: [],
    s: [{ u: 'https://old.example/live' }],
    q: 0,
    g: false,
    p: false,
  };

  data.toggleFavourite('one', channel);
  assert.equal(data.favouriteCount(), 1);

  const makeChannel = (key) => ({
    ...channel,
    k: key,
    s: [{ u: `https://${key}.example/live` }],
  });

  const ambiguous = new Map([
    ['first', makeChannel('first')],
    ['second', makeChannel('second')],
  ]);

  const result = data.favouritesOf('two', ambiguous);
  assert.equal(result[0].available, false);
  assert.deepEqual(result[0].s, []);

  data.toggleFavourite('two', channel);
  assert.equal(data.favouriteCount(), 0);
});
