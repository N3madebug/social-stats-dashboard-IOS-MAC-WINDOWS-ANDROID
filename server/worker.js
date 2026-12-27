// Cloudflare Worker that reads your Instagram and TikTok numbers for the Social Stats app.
// Secrets (Settings -> Variables and Secrets): APP_PASSWORD, IG_TOKEN, TT_CLIENT_KEY, TT_CLIENT_SECRET
// KV namespace binding: STORE
// Optional variable: ALLOWED_ORIGIN (where your copy of the app is hosted)
const DEFAULT_ORIGIN = 'https://n3madebug.github.io';
const IG = 'https://graph.instagram.com';
const TT = 'https://open.tiktokapis.com/v2';
const WEEK = 7 * 24 * 3600 * 1000;

async function getJson(url, init) {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  const error = body.error_description || body.error?.message || (typeof body.error === 'string' ? body.error : '');
  if (!res.ok || error) throw new Error(error || `Request failed (${res.status})`);
  return body;
}

// Long-lived Instagram tokens last 60 days, so renew the stored one every week.
async function instagramToken(env) {
  const saved = JSON.parse((await env.STORE.get('instagram')) || 'null');
  const current = saved?.source === env.IG_TOKEN ? saved : { source: env.IG_TOKEN, token: env.IG_TOKEN, at: 0 };
  if (Date.now() - current.at > WEEK) {
    try {
      const fresh = await getJson(`${IG}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(current.token)}`);
      current.token = fresh.access_token;
      current.at = Date.now();
      await env.STORE.put('instagram', JSON.stringify(current));
    } catch {
      // A token under a day old cannot be renewed yet. Keep using it.
    }
  }
  return current.token;
}

async function instagram(env) {
  const headers = { Authorization: `Bearer ${await instagramToken(env)}` };
  const me = await getJson(`${IG}/me?fields=username,followers_count`, { headers });
  const media = await getJson(`${IG}/me/media?fields=id,caption,like_count,comments_count&limit=10`, { headers });
  const videos = await Promise.all(media.data.map(async (post) => {
    let views = 0;
    try {
      const insights = await getJson(`${IG}/${post.id}/insights?metric=views`, { headers });
      views = insights.data?.[0]?.values?.[0]?.value ?? 0;
    } catch {
      // Some post types have no view count.
    }
    return [(post.caption || 'Post').slice(0, 60), views, post.like_count || 0, post.comments_count || 0];
  }));
  return { followers: me.followers_count || 0, videos };
}

async function tiktokTokens(env, params) {
  const tokens = await getJson(`${TT}/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: env.TT_CLIENT_KEY, client_secret: env.TT_CLIENT_SECRET, ...params }),
  });
  if (!tokens.access_token) throw new Error('TikTok did not return a token');
  await env.STORE.put('tiktok', tokens.refresh_token);
  return tokens.access_token;
}

async function tiktok(env) {
  const refresh = await env.STORE.get('tiktok');
  if (!refresh) throw new Error('Not connected yet. Use Connect TikTok in Settings.');
  const token = await tiktokTokens(env, { grant_type: 'refresh_token', refresh_token: refresh });
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  // TikTok answers { error: { code: 'ok' } } on success.
  const call = async (path, init) => {
    const res = await fetch(`${TT}${path}`, init);
    const body = await res.json();
    if (body.error?.code !== 'ok') throw new Error(body.error?.message || 'TikTok request failed');
    return body.data;
  };
  const user = await call('/user/info/?fields=follower_count', { headers });
  const list = await call('/video/list/?fields=title,video_description,view_count,like_count,comment_count',
    { method: 'POST', headers, body: JSON.stringify({ max_count: 20 }) });
  return {
    followers: user.user.follower_count || 0,
    videos: list.videos.map((v) => [(v.title || v.video_description || 'Video').slice(0, 60), v.view_count || 0, v.like_count || 0, v.comment_count || 0]),
  };
}

const digest = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
async function authorized(request, env) {
  if (!env.APP_PASSWORD) return false;
  const [a, b] = await Promise.all([digest(request.headers.get('Authorization') || ''), digest(`Bearer ${env.APP_PASSWORD}`)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const redirectUri = `${url.origin}/tiktok/callback`;
    const headers = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || DEFAULT_ORIGIN,
      'Access-Control-Allow-Headers': 'Authorization',
      'Cache-Control': 'no-store',
    };
    const reply = (body, status = 200) => Response.json(body, { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    // TikTok sends the browser here after you approve. The one-time state proves you started it.
    if (url.pathname === '/tiktok/callback') {
      const state = url.searchParams.get('state');
      if (!state || state !== (await env.STORE.get('state'))) return new Response('Link expired. Start again from the app.', { status: 400 });
      await env.STORE.delete('state');
      try {
        await tiktokTokens(env, { grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: redirectUri });
      } catch (error) {
        return new Response(`TikTok: ${error.message}`, { status: 400 });
      }
      return new Response('TikTok is connected. Go back to the app and tap Sync.');
    }

    if (!(await authorized(request, env))) return reply({ error: 'Wrong password' }, 401);

    if (url.pathname === '/tiktok/start') {
      const state = crypto.randomUUID();
      await env.STORE.put('state', state, { expirationTtl: 600 });
      const query = new URLSearchParams({ client_key: env.TT_CLIENT_KEY, scope: 'user.info.basic,user.info.stats,video.list', response_type: 'code', redirect_uri: redirectUri, state });
      return reply({ url: `https://www.tiktok.com/v2/auth/authorize/?${query}` });
    }

    if (url.pathname === '/stats') {
      const out = { errors: {} };
      const sources = [['instagram', env.IG_TOKEN && instagram], ['tiktok', env.TT_CLIENT_KEY && tiktok]];
      await Promise.all(sources.filter(([, read]) => read).map(async ([name, read]) => {
        try { out[name] = await read(env); } catch (error) { out.errors[name] = error.message; }
      }));
      return reply(out);
    }
    return reply({ error: 'Not found' }, 404);
  },
};
