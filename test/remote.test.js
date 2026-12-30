import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWriter, openRemoteStore } from '../src/remote.js';

test('envoi : ordre gardé, coupure réessayée, requête invalide isolée', async () => {
  const saved = [];
  let failures = 2;
  const client = {
    async batch(statements) {
      if (failures-- > 0) throw new Error('réseau');
      if (statements.includes('invalide')) throw Object.assign(new Error('non'), { code: 'SQLITE_CONSTRAINT' });
      saved.push(...statements);
    },
  };
  const writer = createWriter(client, { retryMs: 1 });
  for (const s of [1, 2, 'invalide', 3]) writer.push(s);
  assert.equal(await writer.flush(2000), true);
  assert.deepEqual(saved, [1, 2, 3]);
  writer.push(4);
  assert.equal(await writer.flush(2000), true);
  assert.deepEqual(saved, [1, 2, 3, 4]);
});

test('envoi : flush signale une base toujours injoignable', async () => {
  let down = true;
  const batch = async () => { if (down) throw new Error('réseau'); };
  const writer = createWriter({ batch }, { retryMs: 50 });
  writer.push(1);
  assert.equal(await writer.flush(20), false);
  down = false;
  assert.equal(await writer.flush(2000), true);
});

// Test avec un vrai serveur : TEST_LIBSQL_URL=http://127.0.0.1:8080 npm test
test('les données survivent à un redémarrage', { skip: !process.env.TEST_LIBSQL_URL }, async () => {
  const url = process.env.TEST_LIBSQL_URL;
  const g = `g${Date.now()}`;
  const first = await openRemoteStore({ url });
  const s = first.store;
  s.setLogChannel(g, 'logs');
  s.setFilter(g, 'spam', false);
  s.addWord(g, 'mot');
  s.addSpoiler(g, 'fin');
  s.setSetting(g, 'salon:stats', '123456789012345678');
  s.setLock(g, { SendMessages: null });
  s.addTicket(`t${g}`, g, 'u', 'achat');
  s.addPoints(g, 'u', 2);
  s.addPoints(g, 'u', 3);
  const { id } = s.addWarning(g, 'u', 'm', 'raison "é" 👻');
  s.addWarning(g, 'u', 'm', 'gardé');
  s.removeWarning(g, id);
  assert.equal(await first.remote.flush(5000), true);

  const { store } = await openRemoteStore({ url });
  for (const read of [
    (x) => x.getConfig(g), (x) => x.getSpoilers(g), (x) => x.getSetting(g, 'salon:stats'), (x) => x.getLock(g),
    (x) => x.getUserTicket(g, 'u'), (x) => x.topPoints(g), (x) => x.getWarnings(g, 'u'),
  ]) assert.deepEqual(read(store), read(s));
  assert.equal(store.topPoints(g)[0].points, 5);
  assert.equal(store.getWarnings(g, 'u').length, 1);
  assert.equal(store.addWarning(g, 'u', 'm', 'x').count, 2);
});
