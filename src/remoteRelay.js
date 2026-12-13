// Phone Remote relay.
//
// Main path: the app and the phone both join a Supabase Realtime broadcast channel named after the
// session id (the 96-bit secret in the QR link). Button presses, their answers and what is on screen
// travel over that channel directly, so nothing hits our website per click or per second.
//
// The website is still used for: starting/stopping the session (plan check), a slow heartbeat every
// 20 s (keeps the session marked online, re-checks the plan, and lets the server refuse a leaked link
// once Studio is closed), and a fallback. If the channel cannot connect here, or a phone says it can
// not use it (it queues a 'ping' through the website), we go back to the old fast polling for a while
// so the remote keeps working either way.
const QRCode = require('qrcode');
const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('./supabaseConfig');

// Commands a phone may send over the channel. Same list the website accepts, plus the words heard by
// a phone's microphone.
const CMDS = new Set(['next', 'prev', 'blank', 'logo', 'verse', 'listen-start', 'listen-stop', 'video-toggle', 'video-restart',
  'phone-listen-start', 'phone-listen-stop', 'suggest-show', 'suggest-skip', 'live-auto', 'live-advance', 'live-text']);

const HEARTBEAT_MS = 20000;   // slow website check-in while the channel works
const FAST_MS = 700;          // old polling speed, only in fallback
const FALLBACK_FOR_MS = 90000;
const PHONE_GONE_MS = 45000;  // no phone has said hello for this long: stop sending screen updates

let timer = null;
let pushTimer = null;
let session = null;
let results = [];
let cfg = null;
let rt = null;            // { client, channel }
let rtReady = false;
let fastUntil = 0;
let phoneSeenAt = 0;
let lastSent = '';
let lastSentAt = 0;
let forcePush = false;
let queue = Promise.resolve();   // run phone commands one at a time, in order

function fast() { return !rtReady || Date.now() < fastUntil; }

async function runCommand(cmd, ref) {
  try { return (await cfg.onCommand({ cmd, ref: ref || '' })) || { success: true }; }
  catch (e) { return { success: false, error: e.message }; }
}

function pushState(force) {
  if (!rt || !rtReady || !session) return;
  if (!force && Date.now() - phoneSeenAt > PHONE_GONE_MS) return;
  let s;
  try { s = JSON.stringify(cfg.getState()); } catch (_) { return; }
  const now = Date.now();
  const changed = s !== lastSent;
  if (!force && !(changed && now - lastSentAt >= 500) && now - lastSentAt < 8000) return;
  lastSent = s; lastSentAt = now;
  rt.channel.send({ type: 'broadcast', event: 'state', payload: JSON.parse(s) }).catch(() => {});
}

function openChannel(id) {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const channel = client.channel('remote:' + id, { config: { broadcast: { self: false, ack: false } } });
  rt = { client, channel };
  channel
    .on('broadcast', { event: 'hello' }, () => {
      if (session !== id) return;
      phoneSeenAt = Date.now();
      forcePush = true;
    })
    .on('broadcast', { event: 'cmd' }, ({ payload }) => {
      if (session !== id || !payload || !CMDS.has(payload.cmd)) return;
      phoneSeenAt = Date.now();
      const ref = String(payload.ref || '').slice(0, payload.cmd === 'live-text' ? 1500 : 80);
      queue = queue.then(async () => {
        const result = await runCommand(payload.cmd, ref);
        if (session !== id) return;
        if (payload.id) channel.send({ type: 'broadcast', event: 'result', payload: { id: String(payload.id).slice(0, 40), result } }).catch(() => {});
        forcePush = true;
      });
    })
    .subscribe((status) => {
      if (session !== id) return;
      const was = rtReady;
      rtReady = status === 'SUBSCRIBED';
      if (rtReady && !was) { forcePush = true; }
      if (!rtReady && was) { clearTimeout(timer); timer = setTimeout(tick, 50); }   // drop to fast polling now
    });
}

async function closeChannel() {
  const had = rt; rt = null; rtReady = false;
  if (!had) return;
  try { await had.client.removeChannel(had.channel); } catch (_) {}
  try { had.client.realtime.disconnect(); } catch (_) {}
}

async function tick() {
  if (!session) return;
  const mine = session;
  const hold = fast() && !!(cfg.wantHold && cfg.wantHold());
  let resp;
  try {
    resp = await cfg.post('/api/remote/poll', { session: mine, state: cfg.getState(), results, hold });
  } catch (_) { resp = null; }   // brief network drop: keep trying
  if (session !== mine) return;
  if (resp && (resp._status === 404 || resp._status === 403)) { await stop(false); return; }   // ended elsewhere, or plan changed
  let ranCommands = false;
  if (resp && resp._status === 200) {
    results = [];
    for (const c of resp.commands || []) {
      // A phone reached us through the website: it can't use the live channel, so poll fast for a bit
      fastUntil = Date.now() + FALLBACK_FOR_MS;
      const result = c.cmd === 'ping' ? { success: true } : await runCommand(c.cmd, c.ref);
      results.push({ id: c.id, result });
      ranCommands = true;
    }
  }
  if (session !== mine) return;
  const wait = ranCommands ? 50 : fast() ? (hold ? 20 : FAST_MS) : HEARTBEAT_MS;
  timer = setTimeout(tick, wait);
}

async function start(options) {
  await stop();
  cfg = options;
  const r = await cfg.post('/api/remote/session', {});
  if (r._status !== 200 || !r.session) {
    const err = new Error(r.error || `Could not start the remote (${r._status})`);
    err.upgradeRequired = !!r.upgradeRequired;
    throw err;
  }
  session = r.session;
  results = [];
  fastUntil = 0; phoneSeenAt = 0; lastSent = ''; lastSentAt = 0; forcePush = false;
  try { openChannel(session); } catch (_) { rt = null; rtReady = false; }
  pushTimer = setInterval(() => { const f = forcePush; forcePush = false; pushState(f); }, 200);
  const url = `${cfg.baseUrl}/remote.html?s=${session}`;
  const qr = await QRCode.toDataURL(url, { width: 280, margin: 2 });
  tick();
  return { url, qr };
}

async function stop(tellServer = true) {
  clearTimeout(timer);
  clearInterval(pushTimer);
  const had = session;
  session = null;
  await closeChannel();
  if (had && cfg && tellServer) { try { await cfg.post('/api/remote/stop', {}); } catch (_) { /* best effort */ } }
}

module.exports = { start, stop, isRunning: () => !!session };
