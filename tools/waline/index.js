import { createWalineWorker } from '@waline/worker';

const waline = createWalineWorker({
  oauthServices: [],
  adminAssetUrl: 'https://unpkg.com/@waline/admin@0.37.0/dist/admin.js'
});
const publicPosts = new Set(['/api/article', '/api/comment', '/api/token', '/api/token/2fa', '/api/db']);

export default {
  fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.pathname === '/') return Response.redirect('https://kiwihops.com/', 302);

    if (request.method === 'POST' && !publicPosts.has(url.pathname)) {
      return new Response('Registration is closed', { status: 403 });
    }

    return waline.fetch(request, env, context);
  }
};
