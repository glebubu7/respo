import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  XmltvParser,
  decodeXml,
  parseXmltvDate,
} from '../src/catalog/xmltv.js';

test('decodes XML entities', () => {
  assert.equal(decodeXml('A &amp; B &lt; C'), 'A & B < C');
  assert.equal(decodeXml('&#65; &#x41;'), 'A A');
});

test('parses XMLTV dates with timezone', () => {
  assert.equal(
    parseXmltvDate('20261216120000 +0500'),
    Date.UTC(2026, 11, 16, 7, 0, 0)
  );
});

test('parses channels and programmes', () => {
  const channels = [];
  const programmes = [];
  const parser = new XmltvParser({
    onChannel: (item) => channels.push(item),
    onProgramme: (item) => programmes.push(item),
  });

  parser.feed(`<?xml version="1.0"?>
  <tv>
    <channel id="news.example">
      <display-name>News &amp; Info</display-name>
      <icon src="https://example.com/logo.png"/>
    </channel>
    <programme channel="news.example"
      start="20261216120000 +0500"
      stop="20261216130000 +0500">
      <title>Daily News</title>
      <desc>Latest &amp; important news</desc>
      <category>News</category>
    </programme>
  </tv>`);

  const counts = parser.finish();

  assert.deepEqual(counts, { channels: 1, programmes: 1 });
  assert.equal(channels[0].id, 'news.example');
  assert.equal(channels[0].names[0], 'News & Info');
  assert.equal(channels[0].icon, 'https://example.com/logo.png');
  assert.equal(programmes[0].title, 'Daily News');
  assert.equal(programmes[0].description, 'Latest & important news');
  assert.deepEqual(programmes[0].categories, ['News']);
});

test('works when chunks split inside XML tags and entities', () => {
  const items = [];
  const parser = new XmltvParser({
    onChannel: (item) => items.push(item),
  });

  parser.feed('<tv><channel id="one"><display-na');
  parser.feed('me>Tom &am');
  parser.feed('p; Jerry</display-name></channel></tv>');
  parser.finish();

  assert.equal(items.length, 1);
  assert.equal(items[0].names[0], 'Tom & Jerry');
});

test('ignores programmes with invalid time ranges', () => {
  const items = [];
  const parser = new XmltvParser({
    onProgramme: (item) => items.push(item),
  });

  parser.feed(`<tv>
    <channel id="x"><display-name>Test</display-name></channel>
    <programme channel="x" start="bad" stop="bad">
      <title>Invalid</title>
    </programme>
  </tv>`);
  parser.finish();

  assert.equal(items.length, 0);
});


test('rejects mismatched XML closing tags', () => {
  const parser = new XmltvParser();
  assert.throws(
    () => parser.feed('<tv><channel id="x"></tv>'),
    /Mismatched XML closing tag/
  );
});

test('rejects missing XMLTV root', () => {
  const parser = new XmltvParser();
  assert.throws(
    () => parser.feed('<channel id="x"></channel>'),
    /root element must be tv/
  );
});

test('accepts external and internal DOCTYPE declarations without resolving entities', () => {
  const channels = [];
  const parser = new XmltvParser({
    onChannel: (item) => channels.push(item),
  });
  parser.feed('<?xml version="1.0"?>\\n<!DOCTYPE tv SYSTEM "http://example.invalid/xmltv.dtd">\\n<tv><channel id="x"><display-name>News</display-name></channel></tv>');
  assert.deepEqual(parser.finish(), { channels: 1, programmes: 0 });
  assert.equal(channels[0].names[0], 'News');

  const internal = new XmltvParser();
  internal.feed('<!DOCTYPE tv [<!ENTITY injected SYSTEM "file:///etc/passwd">]><tv><channel id="y"><display-name>&injected;</display-name></channel></tv>');
  assert.deepEqual(internal.finish(), { channels: 1, programmes: 0 });
});

test('preserves entities inside CDATA', () => {
  const channels = [];
  const parser = new XmltvParser({
    onChannel: (item) => channels.push(item),
  });
  parser.feed('<tv><channel id="x"><display-name><![CDATA[A &amp; B]]></display-name></channel></tv>');
  parser.finish();
  assert.equal(channels[0].names[0], 'A &amp; B');
});

test('handles an entity split across chunks', () => {
  const channels = [];
  const parser = new XmltvParser({
    onChannel: (item) => channels.push(item),
  });
  parser.feed('<tv><channel id="x"><display-name>A &am');
  parser.feed('p; B</display-name></channel></tv>');
  parser.finish();
  assert.equal(channels[0].names[0], 'A & B');
});


test('rejects invalid or partially matched XMLTV dates', () => {
  for (const value of [
    '20260230090000 +0000',
    '20261301090000 +0000',
    '20261201240000 +0000',
    '20261201096000 +0000',
    '20261201090000 +1460',
    '20261201090000 +1401',
    '20261201090000 +0000 trailing',
  ]) {
    assert.equal(parseXmltvDate(value), null, value);
  }
});

test('accepts leap day and the maximum supported timezone offset', () => {
  assert.equal(
    parseXmltvDate('20240229090000 +1400'),
    Date.UTC(2024, 1, 28, 19, 0, 0)
  );
});
