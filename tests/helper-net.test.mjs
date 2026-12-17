import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { fetchEpg } = require('../services/helper/net.js');

async function withServer(handler, run) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    await run('http://127.0.0.1:' + address.port);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function download(url, options) {
  return new Promise((resolve, reject) => {
    let text = '';
    fetchEpg(url, options || {}, (chunk, resume) => {
      text += chunk;
      resume();
    }, (error) => {
      if (error) reject(error);
      else resolve(text);
    });
  });
}

test('decompresses gzip when its signature is split across network chunks', async () => {
  const xml = '<tv><channel id="news"><display-name>Новости</display-name></channel></tv>';
  const compressed = zlib.gzipSync(Buffer.from(xml, 'utf8'));

  await withServer((req, res) => {
    res.write(compressed.subarray(0, 1));
    setTimeout(() => {
      res.end(compressed.subarray(1));
    }, 20);
  }, async (url) => {
    const result = await download(url, { chunkChars: 7 });
    assert.equal(result, xml);
  });
});

test('reports an error for a truncated gzip response', async () => {
  const compressed = zlib.gzipSync(Buffer.from('<tv></tv>', 'utf8'));
  const truncated = compressed.subarray(0, compressed.length - 5);

  await withServer((req, res) => {
    res.end(truncated);
  }, async (url) => {
    await assert.rejects(download(url), (error) => {
      assert.equal(error.code, 'network');
      return true;
    });
  });
});

test('enforces the decompressed EPG size limit', async () => {
  const xml = '<tv>' + 'x'.repeat(4096) + '</tv>';

  await withServer((req, res) => {
    res.end(xml);
  }, async (url) => {
    await assert.rejects(download(url, { maxBytes: 128 }), (error) => {
      assert.equal(error.code, 'too-big');
      return true;
    });
  });
});

test('reports unsuccessful HTTP responses', async () => {
  await withServer((req, res) => {
    res.statusCode = 503;
    res.end('unavailable');
  }, async (url) => {
    await assert.rejects(download(url), (error) => {
      assert.equal(error.code, 'http');
      assert.equal(error.status, 503);
      return true;
    });
  });
});
