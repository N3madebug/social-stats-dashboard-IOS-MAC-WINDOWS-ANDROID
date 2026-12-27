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
  if (stats.videos) el('p', `Totals of your latest ${stats.videos.length} videos`, box);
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
  config = { channel: $('channel').value.trim(), apiKey: $('apiKey').value.trim() };
  save('config', config);
  if (!config.channel || !config.apiKey) { $('status').textContent = 'Saved.'; return; }
  show('youtube');
  refreshYouTube();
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
