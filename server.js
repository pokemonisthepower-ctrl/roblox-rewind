// Roblox Player Lookup — server
// npm start  →  http://localhost:3000
// No packages needed. Needs Node.js 18 or newer.

const http = require('http');
const fs = require('fs');
const path = require('path');

/* ---------------- settings (set these as environment variables) ---------------- */
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ROBLOX_API_KEY || '';               // Open Cloud key with DataStore read access
const PLACE_ID = process.env.PLACE_ID || '80098968953859';       // your game's place ID
let UNIVERSE_ID = process.env.UNIVERSE_ID || '';                 // found automatically from PLACE_ID
const GAME_STORE = process.env.GAME_DATASTORE || 'PlayerData_v1';
// Where the Tip button goes: your game's store page (where your tip game passes are sold)
const TIP_URL = process.env.TIP_URL || `https://www.roblox.com/games/${PLACE_ID}#!/store`;
const PLAY_STORE = process.env.PLAYTIME_DATASTORE || 'PlayStats_v1';
// How your game names each player's save. {id} = their user ID.
// If not set, common patterns are tried and the one that works is remembered.
const KEY_PATTERNS = (process.env.PLAYERDATA_KEY ? [process.env.PLAYERDATA_KEY] : [])
  .concat(['{id}', 'Player_{id}', 'player_{id}', 'Player{id}', 'user_{id}', 'User_{id}', 'u_{id}', 'plr_{id}', 'Data_{id}']);

// The page can sit in public/ or next to this file.
const PAGE = fs.existsSync(path.join(__dirname, 'public', 'index.html')) ? path.join(__dirname, 'public', 'index.html') : path.join(__dirname, 'index.html');

/* ---------------- helpers ---------------- */
const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, until: Date.now() + ms });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return value;
}
async function getJson(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { accept: 'application/json', ...(opts.headers || {}) } });
  if (!r.ok) { const e = new Error(`${r.status} from ${new URL(url).host}`); e.status = r.status; throw e; }
  return r.json();
}
const safe = p => p.then(v => v, () => null); // a failed extra shouldn't break the whole lookup

/* ---------------- public Roblox profile ---------------- */
async function findUser(name) {
  const j = await getJson('https://users.roblox.com/v1/usernames/users', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usernames: [name], excludeBannedUsers: false }),
  });
  return j.data && j.data[0] ? j.data[0].id : null;
}

async function profile(id) {
  const [user, friends, followers, following, head, body, groups, badges, history] = await Promise.all([
    getJson(`https://users.roblox.com/v1/users/${id}`),
    safe(getJson(`https://friends.roblox.com/v1/users/${id}/friends/count`)),
    safe(getJson(`https://friends.roblox.com/v1/users/${id}/followers/count`)),
    safe(getJson(`https://friends.roblox.com/v1/users/${id}/followings/count`)),
    safe(getJson(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=150x150&format=Png&isCircular=false`)),
    safe(getJson(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${id}&size=420x420&format=Png&isCircular=false`)),
    safe(getJson(`https://groups.roblox.com/v2/users/${id}/groups/roles`)),
    safe(getJson(`https://badges.roblox.com/v1/users/${id}/badges?limit=10&sortOrder=Desc`)),
    safe(getJson(`https://users.roblox.com/v1/users/${id}/username-history?limit=10&sortOrder=Desc`)),
  ]);
  return {
    id: user.id, name: user.name, displayName: user.displayName,
    description: user.description || '', created: user.created,
    isBanned: !!user.isBanned, verified: !!user.hasVerifiedBadge,
    friends: friends ? friends.count : null,
    followers: followers ? followers.count : null,
    following: following ? following.count : null,
    headshot: head && head.data && head.data[0] ? head.data[0].imageUrl : null,
    avatar: body && body.data && body.data[0] ? body.data[0].imageUrl : null,
    groups: groups && groups.data ? groups.data.slice(0, 100).map(g => ({ id: g.group.id, name: g.group.name, members: g.group.memberCount, role: g.role && g.role.name, rank: g.role ? g.role.rank : 0 })) : [],
    badges: badges && badges.data ? badges.data.map(b => ({ id: b.id, name: b.name })) : [],
    pastNames: history && history.data ? history.data.map(h => h.name) : [],
  };
}

/* ---------------- your game's saved data (Open Cloud) ---------------- */
async function universeId() {
  if (UNIVERSE_ID) return UNIVERSE_ID;
  const j = await getJson(`https://apis.roblox.com/universes/v1/places/${PLACE_ID}/universe`);
  UNIVERSE_ID = String(j.universeId);
  console.log('[game] universe ID:', UNIVERSE_ID);
  return UNIVERSE_ID;
}

// Returns the saved value, or undefined if that key doesn't exist.
async function readEntry(store, key) {
  const u = await universeId();
  const headers = { 'x-api-key': API_KEY };
  // Open Cloud v2
  let r = await fetch(`https://apis.roblox.com/cloud/v2/universes/${u}/data-stores/${encodeURIComponent(store)}/entries/${encodeURIComponent(key)}`, { headers });
  if (r.ok) { const j = await r.json(); return j && 'value' in j ? j.value : j; }
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('The API key was refused. Check it has DataStore read access for this game and that your IP is allowed.'), { status: 403 });
  // Open Cloud v1 (fallback)
  r = await fetch(`https://apis.roblox.com/datastores/v1/universes/${u}/standard-datastores/datastore/entries/entry?datastoreName=${encodeURIComponent(store)}&entryKey=${encodeURIComponent(key)}`, { headers });
  if (r.ok) return r.json();
  if (r.status === 404) return undefined;
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('The API key was refused. Check it has DataStore read access for this game and that your IP is allowed.'), { status: 403 });
  throw new Error('DataStore read failed (' + r.status + ')');
}

let workingPattern = null;
async function gameData(id) {
  if (!API_KEY) return { enabled: false };
  const patterns = workingPattern ? [workingPattern, ...KEY_PATTERNS.filter(p => p !== workingPattern)] : KEY_PATTERNS;
  let stats;
  for (const p of patterns) {
    stats = await readEntry(GAME_STORE, p.replace('{id}', id));
    if (stats !== undefined) { if (workingPattern !== p) console.log('[game] save key pattern:', p); workingPattern = p; break; }
  }
  const play = await readEntry(PLAY_STORE, String(id));
  return { enabled: true, stats: stats === undefined ? null : stats, playtime: play === undefined ? null : play };
}

/* ---------------- Rewind (story) data ---------------- */
const MAX_BADGES = Number(process.env.MAX_BADGES || 1500);   // badges looked up in detail
const MAX_BADGE_IDS = Number(process.env.MAX_BADGE_IDS || 6000); // badges listed
let invPageSize = 1000; // drops to 100 if Roblox refuses bigger pages
const chunk = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

// Badge details are the same for everyone, so remember them across lookups.
const badgeInfoCache = new Map();
async function badgeInfo(bid) {
  if (badgeInfoCache.has(bid)) return badgeInfoCache.get(bid);
  let j = null;
  for (let attempt = 0; attempt < 4 && !j; attempt++) {
    try { j = await getJson(`https://badges.roblox.com/v1/badges/${bid}`); }
    catch (e) { if (e.status !== 429 && !(e.status >= 500)) return null; await new Promise(r => setTimeout(r, 800 * (attempt + 1))); }
  }
  if (!j) return null;
  const u = j.awardingUniverse || {};
  const v = { name: j.displayName || j.name, u: u.id || 0, uName: u.name || null, own: j.statistics ? j.statistics.awardedCount : null, win: j.statistics ? j.statistics.winRatePercentage : null };
  badgeInfoCache.set(bid, v);
  if (badgeInfoCache.size > 100000) badgeInfoCache.delete(badgeInfoCache.keys().next().value);
  return v;
}

// A player's badges and when they earned them, via Roblox Open Cloud (needs an API key
// with Inventory read permission, and only works when the player's inventory is public).
async function allBadges(id) {
  if (!API_KEY) return { list: [], capped: false, reason: 'nokey' };
  const items = []; let token = '';
  // Roblox lists badges oldest first, so collect the IDs (cheap), then look up the newest ones.
  while (items.length < MAX_BADGE_IDS) {
    const url = size => `https://apis.roblox.com/cloud/v2/users/${id}/inventory-items?maxPageSize=${size}&filter=${encodeURIComponent('badges=true')}${token ? '&pageToken=' + encodeURIComponent(token) : ''}`;
    let r = await fetch(url(invPageSize), { headers: { 'x-api-key': API_KEY } });
    if (r.status === 400 && invPageSize > 100 && !token) { invPageSize = 100; r = await fetch(url(invPageSize), { headers: { 'x-api-key': API_KEY } }); }
    if (r.status === 401 || r.status === 403) {
      const body = await r.text().catch(() => '');
      console.warn(`[badges] inventory ${r.status} for user ${id}: ${body.slice(0, 200)}`);
      if (items.length) break;
      return { list: [], capped: false, reason: r.status === 401 ? 'badkey' : 'private' };
    }
    if (r.status === 429) { console.warn('[badges] inventory rate limited'); break; }
    if (!r.ok) throw new Error('inventory ' + r.status);
    const j = await r.json();
    for (const it of j.inventoryItems || []) if (it.badgeDetails) items.push({ id: Number(it.badgeDetails.badgeId), at: it.addTime || null });
    token = j.nextPageToken;
    if (!token) break;
  }
  items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const capped = items.length > MAX_BADGES || !!token;
  // newest badges, plus a few of the very oldest so "first badge" and eras stay right
  const OLD = Math.min(300, Math.floor(MAX_BADGES / 5));
  const take = items.length > MAX_BADGES ? items.slice(0, MAX_BADGES - OLD).concat(items.slice(-OLD)) : items;
  await pool(take, 10, async b => { const info = await badgeInfo(b.id); if (info) Object.assign(b, info); });
  // second pass for any that failed the first time (Roblox sometimes slows us down)
  const missed = take.filter(b => !b.name);
  if (missed.length) { await new Promise(r => setTimeout(r, 1500)); await pool(missed, 4, async b => { const info = await badgeInfo(b.id); if (info) Object.assign(b, info); }); }
  const times = items.map(i => Math.floor(Date.parse(i.at) / 1000)).filter(Boolean);
  return { list: take.filter(b => b.name), capped, reason: null, times, total: items.length, totalExact: !token };
}

async function gamesInfo(uids) {
  const games = {};
  await pool(chunk(uids, 50), 3, async ids => {
    const j = await safe(getJson(`https://games.roblox.com/v1/games?universeIds=${ids.join(',')}`));
    for (const g of (j && j.data) || []) games[g.id] = { name: g.name, genre: g.genre_l1 || (g.genre && g.genre !== 'All' ? g.genre : null), playing: g.playing, visits: g.visits };
  });
  return games;
}

async function gameIcons(uids, games) {
  await pool(chunk(uids, 50), 2, async ids => {
    const j = await safe(getJson(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids.join(',')}&returnPolicy=PlaceHolder&size=150x150&format=Png&isCircular=false`));
    for (const t of (j && j.data) || []) if (games[t.targetId] && t.imageUrl) games[t.targetId].icon = t.imageUrl;
  });
}

async function universeBadgeTotal(uid) {
  let n = 0, cursor = '';
  for (let page = 0; page < 3; page++) {
    const j = await getJson(`https://badges.roblox.com/v1/universes/${uid}/badges?limit=100&sortOrder=Asc${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
    n += (j.data || []).filter(b => b.enabled !== false).length;
    if (!j.nextPageCursor) return n;
    cursor = j.nextPageCursor;
  }
  return null; // too many to count
}

let csrf = '';
async function catalogDetails(ids) {
  const body = JSON.stringify({ items: ids.map(id => ({ itemType: 'Asset', id })) });
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch('https://catalog.roblox.com/v1/catalog/items/details', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body });
    if (r.status === 403 && r.headers.get('x-csrf-token')) { csrf = r.headers.get('x-csrf-token'); continue; }
    if (!r.ok) throw new Error('catalog ' + r.status);
    return (await r.json()).data || [];
  }
  throw new Error('catalog csrf');
}

async function outfit(id) {
  const w = await getJson(`https://avatar.roblox.com/v1/users/${id}/currently-wearing`);
  const ids = (w.assetIds || []).slice(0, 60);
  if (!ids.length) return { count: 0, total: 0, items: [] };
  let items = [];
  try {
    for (const c of chunk(ids, 50)) items.push(...(await catalogDetails(c)).map(d => ({ name: d.name, price: d.lowestPrice || d.price || 0 })));
  } catch {
    items = (await pool(ids, 4, a => safe(getJson(`https://economy.roblox.com/v2/assets/${a}/details`))))
      .filter(Boolean).map(d => ({ name: d.Name, price: d.PriceInRobux || 0 }));
  }
  items.sort((a, b) => b.price - a.price);
  return { count: ids.length, total: items.reduce((s, x) => s + (x.price || 0), 0), items: items.slice(0, 8) };
}

// Everything else in their inventory: items, limiteds, game passes, private servers.
async function collection(id) {
  if (!API_KEY) return null;
  const filter = 'inventoryItemAssetTypes=*;gamePasses=true;privateServers=true';
  let token = '', pages = 0;
  const out = { items: 0, limiteds: 0, passes: 0, servers: 0, types: {}, first: null, newest: null, capped: false };
  while (pages < 5) {
    const url = size => `https://apis.roblox.com/cloud/v2/users/${id}/inventory-items?maxPageSize=${size}&filter=${encodeURIComponent(filter)}${token ? '&pageToken=' + encodeURIComponent(token) : ''}`;
    let r = await fetch(url(invPageSize), { headers: { 'x-api-key': API_KEY } });
    if (r.status === 400 && invPageSize > 100 && !token) { invPageSize = 100; r = await fetch(url(invPageSize), { headers: { 'x-api-key': API_KEY } }); }
    if (r.status === 401 || r.status === 403) return pages ? out : { private: true };
    if (!r.ok) break;
    const j = await r.json(); pages++;
    for (const it of j.inventoryItems || []) {
      if (it.gamePassDetails) out.passes++;
      else if (it.privateServerDetails) out.servers++;
      else if (it.assetDetails) {
        out.items++;
        const a = it.assetDetails;
        if (a.collectibleDetails) out.limiteds++;
        const t = (a.inventoryItemAssetType || 'OTHER').replace(/^INVENTORY_ITEM_ASSET_TYPE_/, '');
        out.types[t] = (out.types[t] || 0) + 1;
        if (it.addTime && (!out.first || it.addTime < out.first.at)) out.first = { id: a.assetId, at: it.addTime, type: t };
        if (it.addTime && (!out.newest || it.addTime > out.newest.at)) out.newest = { id: a.assetId, at: it.addTime, type: t };
      }
    }
    token = j.nextPageToken;
    if (!token) break;
  }
  out.capped = !!token;
  for (const k of ['first', 'newest']) {
    if (!out[k]) continue;
    const d = await safe(getJson(`https://economy.roblox.com/v2/assets/${out[k].id}/details`));
    if (d && d.Name) out[k].name = d.Name;
  }
  return out;
}

async function badgeIcon(bid) {
  const j = await safe(getJson(`https://thumbnails.roblox.com/v1/badges/icons?badgeIds=${bid}&size=150x150&format=Png&isCircular=false`));
  return j && j.data && j.data[0] ? j.data[0].imageUrl : null;
}

async function rewind(id) {
  const [prof, badges, fit, game, coll] = await Promise.all([
    profile(id),
    allBadges(id).catch(e => { console.warn('[badges]', e.message); return { list: [], capped: false, reason: 'error' }; }),
    outfit(id).catch(() => null),
    gameData(id).catch(e => ({ enabled: true, error: e.message })),
    collection(id).catch(e => { console.warn('[collection]', e.message); return null; }),
  ]);
  const counts = new Map();
  for (const b of badges.list) if (b.u) counts.set(b.u, (counts.get(b.u) || 0) + 1);
  const uids = [...counts.keys()];
  const games = await gamesInfo(uids);
  for (const b of badges.list) if (b.u && !games[b.u]) games[b.u] = { name: b.uName || 'A Roblox game' };
  // leave out deleted or hidden games
  const gone = n => !n || /TITLE UNAVAILABLE|Content Deleted/i.test(n);
  for (const u of Object.keys(games)) if (gone(games[u].name)) { delete games[u]; counts.delete(Number(u)); }
  badges.list = badges.list.filter(b => !b.u || games[b.u]);
  uids.splice(0, uids.length, ...counts.keys());
  const top = uids.sort((a, b) => counts.get(b) - counts.get(a));
  await gameIcons(top.slice(0, 60), games);
  // completionist check on the player's most-badged games
  await pool(top.filter(u => counts.get(u) >= 3).slice(0, 8), 3, async u => {
    const total = await safe(universeBadgeTotal(u));
    if (total) games[u].totalBadges = total;
  });
  let rarest = null;
  for (const b of badges.list) if (b.own != null && (!rarest || b.own < rarest.own)) rarest = b;
  if (rarest) rarest = { ...rarest, icon: await badgeIcon(rarest.id) };
  return {
    profile: prof,
    badges: badges.list.map(({ id, name, u, at, win, own }) => ({ id, name, u, at, win, own })),
    badgesDetailed: badges.list.length,
    badgesCapped: badges.capped,
    badgesReason: badges.reason,
    badgeTimes: badges.times || [],
    badgesTotal: badges.total || badges.list.length,
    badgesTotalExact: badges.totalExact !== false,
    games, rarest, outfit: fit, game, collection: coll,
  };
}

/* ---------------- HTTP ---------------- */
function json(res, code, data) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

// very small rate limit: 30 lookups per minute per visitor
const hits = new Map();
function limited(req) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now(), h = (hits.get(ip) || []).filter(t => now - t < 60000);
  h.push(now); hits.set(ip, h);
  return h.length > 30;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/' || p === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      return fs.createReadStream(PAGE).pipe(res);
    }
    if (p === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://${req.headers.host}/sitemap.xml\n`);
    }
    if (p === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      return res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://${req.headers.host}/</loc><changefreq>weekly</changefreq></url></urlset>\n`);
    }
    // Google Search Console ownership file (google1234abcd.html), if one is uploaded
    const gv = p.match(/^\/(google[a-z0-9]+\.html)$/);
    if (gv && fs.existsSync(path.join(__dirname, gv[1]))) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return fs.createReadStream(path.join(__dirname, gv[1])).pipe(res);
    }
    if (p === '/api/img') {
      let u; try { u = new URL(url.searchParams.get('u') || ''); } catch { return json(res, 400, { error: 'bad url' }); }
      if (u.protocol !== 'https:' || !/(^|\.)rbxcdn\.com$/.test(u.hostname)) return json(res, 400, { error: 'not allowed' });
      const r = await fetch(u.href);
      if (!r.ok) return json(res, 404, { error: 'not found' });
      res.writeHead(200, { 'content-type': r.headers.get('content-type') || 'image/png', 'cache-control': 'public, max-age=86400' });
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (p === '/api/health') return json(res, 200, { ok: true, gameData: !!API_KEY, tipUrl: TIP_URL });
    const m = p.match(/^\/api\/player\/([A-Za-z0-9_]{3,20})$/);
    if (m) {
      if (limited(req)) return json(res, 429, { error: 'Too many lookups. Wait a minute and try again.' });
      const name = m[1];
      const out = await cached('p:' + name.toLowerCase(), 60000, async () => {
        const id = await findUser(name);
        if (!id) return null;
        const [prof, game] = await Promise.all([
          profile(id),
          gameData(id).catch(e => ({ enabled: true, error: e.message })),
        ]);
        return { profile: prof, game };
      });
      if (!out) { cache.delete('p:' + name.toLowerCase()); return json(res, 404, { error: `No Roblox player called "${name}".` }); }
      return json(res, 200, out);
    }
    const w = p.match(/^\/api\/rewind\/([A-Za-z0-9_]{3,20})$/);
    if (w) {
      if (limited(req)) return json(res, 429, { error: 'Too many lookups. Wait a minute and try again.' });
      const name = w[1];
      const out = await cached('w:' + name.toLowerCase(), 10 * 60000, async () => {
        const id = await findUser(name);
        return id ? rewind(id) : null;
      });
      if (!out) { cache.delete('w:' + name.toLowerCase()); return json(res, 404, { error: `No Roblox player called "${name}".` }); }
      return json(res, 200, out);
    }
    json(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    json(res, e.status === 429 ? 429 : 502, { error: e.status === 429 ? 'Roblox is busy right now. Try again in a minute.' : 'Couldn\'t reach Roblox right now. Try again soon.' });
  }
}).listen(PORT, () => {
  console.log(`\n  Player lookup is running →  http://localhost:${PORT}`);
  console.log(API_KEY ? '  Game stats: ON (API key found)\n' : '  Game stats: OFF (set ROBLOX_API_KEY to turn on — see README)\n');
});
