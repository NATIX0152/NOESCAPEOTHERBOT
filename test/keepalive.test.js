import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { startKeepAlive, startSelfPing } from '../src/keepalive.js';

test('anti-veille : /health suit la connexion à Discord', async (t) => {
  let online = false;
  const server = startKeepAlive(0, () => online);
  t.after(() => server.close());
  await once(server, 'listening');
  const status = async (path, method) => (await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method })).status;
  assert.equal(await status('/'), 200);
  assert.equal(await status('/health'), 503);
  online = true;
  assert.equal(await status('/health'), 200);
  assert.equal(await status('/health', 'HEAD'), 200);
});

test('anti-veille : le bot se visite régulièrement', async (t) => {
  const server = startKeepAlive(0, () => true);
  t.after(() => server.close());
  await once(server, 'listening');
  const stop = startSelfPing(`http://127.0.0.1:${server.address().port}`, 20);
  t.after(stop);
  await once(server, 'request');
  await once(server, 'request');
});
