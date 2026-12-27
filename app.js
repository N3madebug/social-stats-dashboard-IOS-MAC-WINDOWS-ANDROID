const PLATFORMS = [
  { id: 'youtube', name: 'YouTube', color: '#ff0033' },
  { id: 'tiktok', name: 'TikTok', color: '#00c9c2' },
  { id: 'instagram', name: 'Instagram', color: '#d6249f' },
];
const $ = (id) => document.getElementById(id);
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
let data = load('stats', {});
let config = load('config', {});

const el = (tag, text, parent) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
};
const fmt = (n) => n == null ? '–' : new Intl.NumberFormat(undefined, { notation: 'compact' }).format(n);

const METRICS = ['views', 'likes', 'comments'];
const TABS = [
  { id: 'home', name: 'Home', icon: '🏠' },
  { id: 'youtube', name: 'YouTube', icon: '▶️' },
  { id: 'tiktok', name: 'TikTok', icon: '🎵' },
  { id: 'instagram', name: 'Instagram', icon: '📸' },
  { id: 'settings', name: 'Settings', icon: '⚙️' },
];
let tab = 'home';

function tiles(stats, parent) {
  const list = el('dl', undefined, parent);
  for (const key of METRICS) {
    const cell = el('div', undefined, list);
    el('dt', key[0].toUpperCase() + key.slice(1), cell);
    el('dd', fmt(stats[key]), cell);
  }
}

function panel(color, title, parent) {
  const box = el('section', undefined, parent);
  if (color) box.style.setProperty('--accent', color);
  if (title) el('h2', title, box);
  return box;
}

function actionButton({ id, name }, parent) {
  const button = el('button', id === 'youtube' ? 'Refresh' : 'Enter numbers', parent);
  button.className = 'primary';
  button.onclick = () => id === 'youtube' ? refreshYouTube() : openEntry(id, name);
  if (id !== 'youtube' && config.server && config.password) {
    const sync = el('button', 'Sync', parent);
    sync.className = 'primary';
    sync.onclick = syncServer;
    button.className = '';
  }
}

function homeView(view) {
  const totals = {};
  for (const key of METRICS) {
    const known = PLATFORMS.map((p) => data[p.id]?.[key]).filter((n) => n != null);
    totals[key] = known.length ? known.reduce((a, b) => a + b, 0) : null;
  }
  const hero = panel(null, 'All platforms', view);
  hero.className = 'hero';
  tiles(totals, hero);
  for (const p of PLATFORMS) {
    const box = panel(p.color, p.name, view);
    box.id = p.id;
    tiles(data[p.id] || {}, box);
    const open = el('button', 'Details ›', box);
    open.onclick = () => show(p.id);
  }
}

function platformView(platform, view) {
  const stats = data[platform.id] || {};
  const box = panel(platform.color, stats.title || platform.name, view);
  box.id = platform.id;
  tiles(stats, box);
  if (stats.followers != null) el('p', `Followers: ${fmt(stats.followers)}`, box);
  if (stats.videos) el('p', `Totals of ${stats.videos.length} videos`, box);
  el('p', stats.updated ? `Updated ${new Date(stats.updated).toLocaleString()}` : 'No numbers yet.', box);
  actionButton(platform, box);
  if (!stats.videos?.length) return;
  const most = Math.max(1, ...stats.videos.map((v) => v.views));
  const list = panel(platform.color, 'Latest videos', view);
  for (const v of stats.videos) {
    const row = el('article', undefined, list);
    el('strong', v.title, row);
    const bar = el('progress', undefined, row);
    bar.max = most;
    bar.value = v.views;
    el('small', `${fmt(v.views)} views · ${fmt(v.likes)} likes · ${fmt(v.comments)} comments`, row);
  }
}

function render() {
  const current = TABS.find((t) => t.id === tab);
  $('heading').textContent = tab === 'home' ? 'Social Stats' : current.name;
  $('settings').hidden = tab !== 'settings';
  $('importBox').hidden = tab !== 'settings';
  const view = $('view');
  view.replaceChildren();
  view.className = tab;
  if (tab === 'home') homeView(view);
  const platform = PLATFORMS.find((p) => p.id === tab);
  if (platform) platformView(platform, view);
  $('tabs').replaceChildren(...TABS.map((t) => {
    const button = el('button');
    el('span', t.icon, button).setAttribute('aria-hidden', 'true');
    el('small', t.name, button);
    if (t.id === tab) button.setAttribute('aria-current', 'page');
    button.onclick = () => show(t.id);
    return button;
  }));
}

function show(next) {
  tab = next;
  if (tab === 'settings') {
    $('channel').value = config.channel || '';
    $('apiKey').value = config.apiKey || '';
    $('server').value = config.server || '';
    $('password').value = config.password || '';
  }
  $('status').textContent = '';
  render();
  scrollTo(0, 0);
}

async function api(path, params) {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`,
    { headers: { 'X-goog-api-key': config.apiKey } });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || `Request failed (${res.status})`);
  return body;
}

async function refreshYouTube() {
  if (!config.apiKey || !config.channel) return show('settings');
  $('status').textContent = 'Loading YouTube…';
  try {
    const who = /^UC[\w-]{22}$/.test(config.channel) ? { id: config.channel } : { forHandle: config.channel };
    const channel = (await api('channels', { part: 'snippet,contentDetails', ...who })).items?.[0];
    if (!channel) throw new Error('Channel not found');
    const uploads = await api('playlistItems', { part: 'contentDetails', maxResults: 10, playlistId: channel.contentDetails.relatedPlaylists.uploads });
    const ids = uploads.items.map((i) => i.contentDetails.videoId);
    const found = ids.length ? (await api('videos', { part: 'snippet,statistics', id: ids.join(',') })).items : [];
    const videos = found.map((v) => ({
      title: v.snippet.title,
      views: Number(v.statistics.viewCount || 0),
      likes: Number(v.statistics.likeCount || 0),
      comments: Number(v.statistics.commentCount || 0),
    }));
    const sum = (key) => videos.reduce((total, v) => total + v[key], 0);
    data.youtube = { title: channel.snippet.title, videos, views: sum('views'), likes: sum('likes'), comments: sum('comments'), updated: Date.now() };
    save('stats', data);
    $('status').textContent = '';
    render();
  } catch (error) {
    $('status').textContent = `YouTube: ${error.message}`;
  }
}

$('settings').onsubmit = (event) => {
  event.preventDefault();
  readSettings();
  $('status').textContent = 'Saved.';
  if (config.channel && config.apiKey) { show('youtube'); refreshYouTube(); }
  else if (config.server && config.password) { show('home'); syncServer(); }
};

// Import code: {"tiktok":{"followers":2,"videos":[["title",views,likes,comments]]}}
const count = (n) => Number.isFinite(n) && n >= 0 ? n : 0;
function applyStats(input) {
  const found = PLATFORMS.filter((p) => Array.isArray(input?.[p.id]?.videos));
  const next = { ...data };
  for (const { id } of found) {
    const source = input[id];
    const videos = source.videos.map(([title, views, likes, comments]) =>
      ({ title: String(title), views: count(views), likes: count(likes), comments: count(comments) }));
    const sum = (key) => videos.reduce((total, v) => total + v[key], 0);
    next[id] = { videos, views: sum('views'), likes: sum('likes'), comments: sum('comments'), followers: count(source.followers), updated: Date.now() };
    if (source.title) next[id].title = String(source.title);
  }
  data = next;
  save('stats', data);
  return found.length;
}

$('importBtn').onclick = () => {
  try {
    if (!applyStats(JSON.parse($('importText').value.trim()))) throw new Error();
    $('importText').value = '';
    show('home');
    $('status').textContent = 'Imported.';
  } catch {
    $('status').textContent = 'That code did not work. Copy the whole block and try again.';
  }
};

// Only ever send the password to an https workers.dev address.
function serverUrl(path) {
  const url = new URL(config.server);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.workers.dev')) throw new Error('Use your https://….workers.dev address');
  return url.origin + path;
}

async function askServer(path) {
  const res = await fetch(serverUrl(path), { headers: { Authorization: `Bearer ${config.password}` } });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

async function syncServer() {
  $('status').textContent = 'Syncing…';
  try {
    const body = await askServer('/stats');
    applyStats(body);
    render();
    const problems = Object.entries(body.errors || {}).map(([name, message]) => `${name}: ${message}`);
    $('status').textContent = problems.join(' · ') || 'Synced.';
  } catch (error) {
    $('status').textContent = `Server: ${error.message}`;
  }
}

function readSettings() {
  config = {
    channel: $('channel').value.trim(), apiKey: $('apiKey').value.trim(),
    server: $('server').value.trim(), password: $('password').value,
  };
  save('config', config);
}

$('connectTikTok').onclick = async () => {
  readSettings();
  if (!config.server || !config.password) { $('status').textContent = 'Enter your server address and password first.'; return; }
  try {
    location.assign((await askServer('/tiktok/start')).url);
  } catch (error) {
    $('status').textContent = `Server: ${error.message}`;
  }
};

let editing;
function openEntry(id, name) {
  editing = id;
  $('entryTitle').textContent = name;
  for (const key of ['views', 'likes', 'comments']) $(key).value = data[id]?.[key] ?? '';
  $('entry').returnValue = '';
  $('entry').showModal();
}
$('entry').onclose = () => {
  if ($('entry').returnValue !== 'save') return;
  data[editing] = { views: Number($('views').value), likes: Number($('likes').value), comments: Number($('comments').value), updated: Date.now() };
  save('stats', data);
  render();
};

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
