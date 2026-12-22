import { createRemoteJWKSet, jwtVerify } from 'jose';
import { publish } from './publish.js';
import { listComments, moderate } from './comments.js';

const origin = 'https://admin.kiwihops.com';
let keys;

async function isAuthor(request, env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.AUTHOR_EMAIL || !env.ACCESS_ISSUER || !env.ACCESS_AUD) return false;
  keys ??= createRemoteJWKSet(new URL('/cdn-cgi/access/certs', env.ACCESS_ISSUER));
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: env.ACCESS_ISSUER, audience: env.ACCESS_AUD, algorithms: ['RS256'],
      requiredClaims: ['exp', 'email', 'sub']
    });
    return payload.email.toLowerCase() === env.AUTHOR_EMAIL.toLowerCase();
  } catch {
    return false;
  }
}

async function handle(request, env) {
  const url = new URL(request.url);
  if (!await isAuthor(request, env)) return new Response('Forbidden', { status: 403 });
  if (url.origin !== origin) return new Response('Forbidden', { status: 403 });
  const comments = url.pathname === '/api/comments';
  if (comments && request.method === 'GET') return listComments(env.WALINE, url.searchParams);
  if (comments || url.pathname === '/api/notes') {
    if (request.method !== 'POST' || request.headers.get('Origin') !== origin) return new Response(null, { status: 403 });
    if (request.headers.get('Content-Type') !== 'application/json') return new Response(null, { status: 415 });
    const size = Number(request.headers.get('Content-Length'));
    if (!size || size > (comments ? 512 : 2500000)) return new Response(null, { status: 413 });
    const input = await request.json().catch(() => null);
    if (comments) return moderate(env.WALINE, input);
    if (!env.GITHUB_TOKEN) return Response.json({ error: 'setup' }, { status: 503 });
    try {
      return await publish(input, env.GITHUB_TOKEN);
    } catch {
      return Response.json({ error: 'github' }, { status: 502 });
    }
  }
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const result = await handle(request, env).catch(() => new Response(null, { status: 503 }));
    const response = new Response(result.body, result);
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  }
};
