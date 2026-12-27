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

function render() {
  $('cards').replaceChildren(...PLATFORMS.map(({ id, name, color }) => {
    const stats = data[id] || {};
    const card = el('section');
    card.id = id;
    card.style.setProperty('--accent', color);
    el('h2', stats.title ? `${name} · ${stats.title}` : name, card);
    const list = el('dl', undefined, card);
    for (const key of ['views', 'likes', 'comments']) {
      const cell = el('div', undefined, list);
      el('dt', key[0].toUpperCase() + key.slice(1), cell);
      el('dd', fmt(stats[key]), cell);
    }
    if (stats.videos) {
      el('small', `Totals of your latest ${stats.videos.length} videos`, card);
      const ul = el('ul', undefined, card);
      for (const v of stats.videos) el('li', `${v.title}: ${fmt(v.views)} views, ${fmt(v.likes)} likes, ${fmt(v.comments)} comments`, ul);
    }
    if (stats.updated) el('small', `Updated ${new Date(stats.updated).toLocaleString()} `, el('p', undefined, card));
    const button = el('button', id === 'youtube' ? 'Refresh' : 'Enter numbers', card);
    button.onclick = () => id === 'youtube' ? refreshYouTube() : openEntry(id, name);
    return card;
  }));
}

async function api(path, params) {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`,
    { headers: { 'X-goog-api-key': config.apiKey } });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || `Request failed (${res.status})`);
  return body;
}

async function refreshYouTube() {
  if (!config.apiKey || !config.channel) return openSettings();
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

function openSettings() {
  $('channel').value = config.channel || '';
  $('apiKey').value = config.apiKey || '';
  $('settings').returnValue = '';
  $('settings').showModal();
}
$('settingsBtn').onclick = openSettings;
$('settings').onclose = () => {
  if ($('settings').returnValue !== 'save') return;
  config = { channel: $('channel').value.trim(), apiKey: $('apiKey').value.trim() };
  save('config', config);
  if (config.channel && config.apiKey) refreshYouTube();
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
