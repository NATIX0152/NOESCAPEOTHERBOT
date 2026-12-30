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
