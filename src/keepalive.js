import { createServer } from 'node:http';

/**
 * Petite page web pour les hébergeurs qui endorment les applications sans visites.
 * "/" répond toujours ; "/health" répond 503 si le bot est déconnecté de Discord.
 */
export function startKeepAlive(port, isOnline) {
  const server = createServer((request, response) => {
    const online = isOnline();
    const failed = request.url.split('?')[0] === '/health' && !online;
    response.writeHead(failed ? 503 : 200, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(online ? 'Bot en ligne' : 'Bot en cours de connexion');
  });
  server.on('error', (error) => console.error('Page anti-veille :', error.message));
  server.listen(port, '0.0.0.0', () => console.log(`Page anti-veille ouverte sur le port ${server.address().port}`));
  return server;
}

/**
 * Visite sa propre adresse publique pour que l'hébergeur voie du trafic.
 * Garde le bot éveillé, mais ne peut pas le réveiller : UptimeRobot reste utile pour ça.
 */
export function startSelfPing(url, everyMs = 10 * 60_000) {
  let working = null;
  const ping = async () => {
    let problem = null;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) problem = `réponse ${response.status}`;
    } catch (error) {
      problem = error.message;
    }
    // On n'écrit que les changements, pour ne pas remplir le journal.
    if (problem) console.warn(`Anti-veille : visite de ${url} échouée (${problem})`);
    else if (!working) console.log(`Anti-veille active : ${url} visitée toutes les ${everyMs / 60_000} min`);
    working = !problem;
  };
  const first = setTimeout(ping, Math.min(60_000, everyMs)).unref();
  const timer = setInterval(ping, everyMs).unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
