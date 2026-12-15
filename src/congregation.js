// Congregation Live: people in the pews scan a QR code and follow the service on their own phone.
// What they get: live captions of what the pastor is saying (in their language), what is on the
// screen right now, and every verse and sermon point of the service to save and take notes on.
//
// It runs on a Supabase Realtime broadcast channel named after a short code ('live:<code>'), the
// same way the phone remote does. Nothing is stored on a server. Phones say hello (with the
// language they want) every ~20 s; the app answers with the current state, and translates captions
// only into the languages someone is actually reading.
const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('./supabaseConfig');

const LANGS = {
  es: 'Spanish', fr: 'French', pt: 'Portuguese', yo: 'Yoruba', ig: 'Igbo', ha: 'Hausa', sw: 'Swahili', zh: 'Chinese (Simplified)',
  vi: 'Vietnamese', ko: 'Korean', ar: 'Arabic', hi: 'Hindi', tl: 'Tagalog', ru: 'Russian', ht: 'Haitian Creole', am: 'Amharic', de: 'German',
};
const VIEWER_GONE_MS = 50000;
const MAX_LANGS = 4;          // translation cost grows with languages, not with people

let st = null;   // { code, client, channel, ready, church, viewers: Map(id -> { lang, at }), screen, shown: [], captions: [], seq, translate, onStatus }

function code6() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (const b of require('crypto').randomBytes(6)) s += A[b % A.length];
  return s;
}

function send(event, payload) {
  if (!st || !st.ready) return;
  st.channel.send({ type: 'broadcast', event, payload }).catch(() => {});
}

function activeLangs() {
  if (!st) return [];
  const now = Date.now();
  const count = {};
  for (const [id, v] of st.viewers) {
    if (now - v.at > VIEWER_GONE_MS) { st.viewers.delete(id); continue; }
    if (v.lang && v.lang !== 'en' && LANGS[v.lang]) count[v.lang] = (count[v.lang] || 0) + 1;
  }
  return Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, MAX_LANGS);
}

function status() {
  if (!st) return { on: false };
  const langs = activeLangs();
  return { on: true, code: st.code, ready: st.ready, viewers: st.viewers.size, langs: langs.map((l) => LANGS[l]) };
}
function report() { if (st && st.onStatus) st.onStatus(status()); }

function snapshot() {
  return { church: st.church, screen: st.screen, shown: st.shown.slice(-60), captions: st.captions.slice(-25), langs: LANGS };
}

async function start({ church, translate, onStatus, code }) {
  await stop();
  st = { code: code || code6(), client: null, channel: null, ready: false, church: church || '', viewers: new Map(), screen: null, shown: [], captions: [], seq: 0, translate, onStatus };
  const me = st;
  me.client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  me.channel = me.client.channel('live:' + me.code, { config: { broadcast: { self: false, ack: false } } });
  me.channel
    .on('broadcast', { event: 'hello' }, ({ payload }) => {
      if (st !== me || !payload || typeof payload.id !== 'string') return;
      const isNew = !me.viewers.has(payload.id);
      const before = new Set(activeLangs());
      const lang = String(payload.lang || 'en').slice(0, 5);
      me.viewers.set(payload.id.slice(0, 40), { lang, at: Date.now() });
      if (isNew || payload.want) send('state', snapshot());
      // someone switched to a language nobody was reading: catch up the last few captions in it
      if (lang !== 'en' && LANGS[lang] && !before.has(lang) && activeLangs().includes(lang)) backfill(me, lang);
      report();
    })
    .on('broadcast', { event: 'bye' }, ({ payload }) => {
      if (st !== me || !payload) return;
      me.viewers.delete(String(payload.id));
      report();
    })
    .subscribe((s) => {
      if (st !== me) return;
      me.ready = s === 'SUBSCRIBED';
      if (me.ready) send('state', snapshot());
      report();
    });
  st.tick = setInterval(report, 10000);
  report();
  return { code: st.code };
}

async function stop() {
  const had = st; st = null;
  if (!had) return;
  clearInterval(had.tick);
  try { had.channel.send({ type: 'broadcast', event: 'ended', payload: {} }); } catch (_) {}
  try { await had.client.removeChannel(had.channel); } catch (_) {}
  try { had.client.realtime.disconnect(); } catch (_) {}
  if (had.onStatus) had.onStatus({ on: false });
}

// What is on the main screen now: { kind: 'verse'|'point'|'song'|'video', ref, text, title } or null
function screen(s) {
  if (!st) return;
  const next = s ? { kind: s.kind, ref: String(s.ref || '').slice(0, 80), text: String(s.text || '').slice(0, 1200), title: String(s.title || '').slice(0, 80), at: Date.now() } : null;
  if (next && st.screen && next.kind === st.screen.kind && next.ref === st.screen.ref && next.text === st.screen.text) return;
  st.screen = next;
  // verses and sermon points are kept for people to save; songs and videos are only "now"
  if (next && (next.kind === 'verse' || next.kind === 'point')) {
    const last = st.shown[st.shown.length - 1];
    if (!last || last.ref !== next.ref || last.text !== next.text) st.shown.push(next);
  }
  send('screen', next);
}

async function backfill(me, lang) {
  for (const c of me.captions.slice(-4)) {
    if (st !== me || c.tr[lang] || !me.translate) continue;
    try {
      const tr = await me.translate(c.en, [[lang, LANGS[lang]]]);
      if (st !== me || !tr || typeof tr[lang] !== 'string') continue;
      c.tr[lang] = tr[lang].trim().slice(0, 900);
      send('tr', { id: c.id, tr: { [lang]: c.tr[lang] } });
    } catch (_) {}
  }
}

// A finished sentence of what the pastor said (English). Sent at once; translations follow.
async function caption(text) {
  if (!st) return;
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  if (t.length < 2) return;
  const c = { id: ++st.seq, en: t, tr: {} };
  st.captions.push(c);
  if (st.captions.length > 80) st.captions.splice(0, st.captions.length - 80);
  send('caption', { id: c.id, en: t });
  const langs = activeLangs();
  if (!langs.length || !st.translate) return;
  const me = st;
  try {
    const tr = await me.translate(t, langs.map((l) => [l, LANGS[l]]));
    if (st !== me || !tr) return;
    for (const l of langs) if (typeof tr[l] === 'string' && tr[l].trim()) c.tr[l] = tr[l].trim().slice(0, 900);
    if (Object.keys(c.tr).length) send('tr', { id: c.id, tr: c.tr });
  } catch (_) { /* captions still arrive in English */ }
}

module.exports = { start, stop, screen, caption, status, LANGS, isOn: () => !!st };
