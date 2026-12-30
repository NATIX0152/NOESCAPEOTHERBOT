import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatDuration, parseDuration } from '../src/duration.js';
import { findBannedWord, hasInvite, normalize, SpamTracker } from '../src/filters.js';
import { createStore } from '../src/store.js';

test('durées', () => {
  assert.equal(parseDuration('10m'), 600_000);
  assert.equal(parseDuration('1h 30M'), 5_400_000);
  assert.equal(parseDuration('2j'), parseDuration('2d'));
  for (const bad of ['', '10', 'abc', '0m', '-5m', '5x']) assert.equal(parseDuration(bad), null);
  assert.equal(formatDuration(5_400_000), '1h 30m');
});

test('invitations', () => {
  assert.ok(hasInvite('viens https://discord.gg/abc123'));
  assert.ok(hasInvite('DISCORD.COM/invite/abc'));
  assert.ok(!hasInvite('https://discord.com/channels/1/2'));
});

test('mots interdits : mot entier, accents et caractères spéciaux', () => {
  const words = ['idiot', 'c++', normalize('Gros Mot')];
  assert.equal(findBannedWord('quel IDIÔT !', words), 'idiot');
  assert.equal(findBannedWord('un gros mot ici', words), 'gros mot');
  assert.equal(findBannedWord("j'aime le c++.", words), 'c++');
  assert.equal(findBannedWord('idiotie', words), null);
  assert.equal(findBannedWord('rien', []), null);
});

test('spam : seuil, fenêtre et nettoyage', () => {
  const t = new SpamTracker({ limit: 3, windowMs: 1000 });
  assert.equal(t.add('a', 1, 0), null);
  assert.equal(t.add('a', 2, 100), null);
  assert.equal(t.add('b', 9, 100), null);
  assert.deepEqual(t.add('a', 3, 200), [1, 2, 3]);
  t.add('a', 4, 300);
  t.add('a', 5, 400);
  assert.equal(t.add('a', 6, 2000), null);
  t.prune(9000);
  assert.equal(t.recent.size, 0);
});

test('base : réglages et avertissements séparés par serveur', () => {
  const s = createStore(':memory:');
  assert.deepEqual(s.getConfig('g').filters, { spam: true, invites: true, words: true });
  s.setFilter('g', 'spam', false);
  s.setLogChannel('g', 'c');
  assert.equal(s.getConfig('g').filters.spam, false);
  assert.equal(s.getConfig('g').logChannelId, 'c');
  assert.equal(s.getConfig('autre').filters.spam, true);
  assert.throws(() => s.setFilter('g', 'guild_id', true));
  assert.ok(s.addWord('g', 'x'));
  assert.ok(!s.addWord('g', 'x'));
  const { id } = s.addWarning('g', 'u', 'm', 'r');
  assert.equal(s.addWarning('g', 'u', 'm', 'r').count, 2);
  assert.ok(!s.removeWarning('autre', id));
  assert.ok(s.removeWarning('g', id));
  assert.equal(s.getWarnings('g', 'u').length, 1);
  assert.ok(s.removeWarning('g', 2));
  assert.equal(s.addWarning('g', 'u', 'm', 'r').id, 3);
});
