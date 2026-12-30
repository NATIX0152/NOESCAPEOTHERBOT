import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@libsql/client/http';
import { createStore, SCHEMA, TABLES } from './store.js';

const BATCH = 50;
/** Erreurs dues à la requête elle-même : la renvoyer ne servirait à rien. */
const PERMANENT = /^SQLITE_(CONSTRAINT|ERROR|MISMATCH)/;

/** Envoie les écritures dans l'ordre, et réessaie tant que la base est injoignable. */
export function createWriter(client, { retryMs = 1000 } = {}) {
  const queue = [];
  let running = null;

  async function drain() {
    let delay = retryMs;
    let size = BATCH;
    while (queue.length) {
      const batch = queue.slice(0, size);
      try {
        await client.batch(batch, 'write');
        queue.splice(0, batch.length);
        delay = retryMs;
        size = BATCH;
      } catch (error) {
        if (PERMANENT.test(error.code ?? '')) {
          // Le lot entier est annulé : on repasse une par une pour isoler la fautive.
          if (batch.length === 1) {
            console.error('Écriture refusée par la base externe :', error.message);
            queue.shift();
          }
          size = 1;
          continue;
        }
        console.warn(`Base externe injoignable, nouvel essai dans ${delay / 1000} s : ${error.message}`);
        await sleep(delay);
        delay = Math.min(delay * 2, 30_000);
      }
    }
    running = null;
  }

  return {
    push(statement) {
      queue.push(statement);
      running ??= drain();
    },
    /** Attend la fin des envois ; false si le délai est dépassé. */
    async flush(timeoutMs) {
      if (running) await Promise.race([running, sleep(timeoutMs)]);
      return queue.length === 0;
    },
  };
}

/**
 * Charge la base externe en mémoire puis y recopie chaque changement.
 * Les lectures restent locales : aucune attente réseau à chaque message Discord.
 */
export async function openRemoteStore({ url, authToken }) {
  const client = createClient({ url, authToken });
  await client.executeMultiple(SCHEMA);
  const results = await client.batch(TABLES.map((t) => `SELECT * FROM ${t}`), 'read');
  const rows = Object.fromEntries(
    results.map((result, i) => [
      TABLES[i],
      result.rows.map((row) => Object.fromEntries(result.columns.map((column) => [column, row[column]]))),
    ]),
  );
  const remote = createWriter(client);
  return { store: createStore(':memory:', { rows, onWrite: remote.push }), remote };
}
