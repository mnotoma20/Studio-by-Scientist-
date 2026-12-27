const path = require('path');
const { app, BrowserWindow, ipcMain, screen, shell, dialog } = require('electron');

// Let the mic meter / live capture start even when the click that began listening has expired
// (the live-token request can take a few seconds) - otherwise Chromium leaves the audio context
// suspended and the input looks silent on some Macs.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const fs = require('fs');
const os = require('os');
const { execFile, execSync } = require('child_process');
// Dev-only convenience (e.g. ADMIN_BASE_URL override) — no API keys live here anymore, so
// .env is never bundled into the packaged app. dotenv silently no-ops if the file is absent.
if (!app.isPackaged) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
}
const Store = require('electron-store');
const store = new Store();
let autoUpdater;
let log;

let authWindow;
let controlWindow;
let displayWindow; // backward-compat pointer to first enabled non-stage window
let displayWindows = []; // array of { window, config, screenIndex }
let screenConfigs = [];
let splashWindow;
let welcomeBackWindow;
let currentUser = null;
let currentChurch = null;

const appIcon = path.join(__dirname, '..', 'assets',
  process.platform === 'win32' ? 'logo.ico'
  : process.platform === 'darwin' ? 'logo.icns'
  : 'logo.png'
);

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 380,
    height: 420,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    center: true,
    resizable: false,
    skipTaskbar: true,
    icon: appIcon,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });
  splashWindow.loadFile(path.join(__dirname, 'screens', 'splash.html'));
  splashWindow.on('closed', () => { splashWindow = null; });
}

// Shown once between the splash screen and the main app, only on a cold start where a
// previously-remembered session was restored automatically (never on a manual sign-in —
// signin.html already shows its own "Welcome back" message before handing off). Closes
// itself (via 'welcome-back-done') after a short auto-advance or a click, then `onDone`
// opens the real app windows.
function createWelcomeBackWindow(church, onDone) {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    ipcMain.removeListener('welcome-back-done', finish);
    if (welcomeBackWindow && !welcomeBackWindow.isDestroyed()) welcomeBackWindow.close();
    onDone();
  };

  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  welcomeBackWindow = new BrowserWindow({
    width,
    height,
    frame: false,
    alwaysOnTop: true,
    center: true,
    resizable: false,
    skipTaskbar: true,
    backgroundColor: '#0a0a12',
    icon: appIcon,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });
  const name = encodeURIComponent(church?.name || '');
  welcomeBackWindow.loadFile(path.join(__dirname, 'screens', 'welcome-back.html'), { query: { name } });
  welcomeBackWindow.on('closed', () => { welcomeBackWindow = null; });

  ipcMain.once('welcome-back-done', finish);
  // Safety net in case the renderer never fires (load failure, etc.) — never block startup
  // indefinitely, but generous since this screen is meant to be dismissed by the user now
  // (View Full App button / click), not auto-advanced past.
  setTimeout(finish, 30000);
}

// Supabase will be imported dynamically when needed
let supabase;
let auth;
let setSessionPersistence;

function initializeSupabase() {
  try {
    const { supabase: sb, auth: a, setSessionPersistence: sp } = require('./supabaseConfig');
    supabase = sb;
    auth = a;
    setSessionPersistence = sp;
    console.log('✅ Supabase initialized');
  } catch (error) {
    console.error('❌ Supabase initialization error:', error);
    console.log('⚠️  Make sure to install: npm install @supabase/supabase-js');
    console.log('⚠️  And configure your Supabase credentials in supabaseConfig.js');
  }
}

// Check if user is already logged in. No longer gated on the old electron-store marker —
// supabaseConfig's storage adapter recovers a remembered session (if any) on its own, so
// this just asks Supabase whether that recovery actually produced a live user.
async function checkAuth() {
  console.log('🔍 Checking authentication...');
  if (!auth) return false;

  const result = await auth.getCurrentUser();
  if (result.success && result.user) {
    currentUser = result.user;
    currentChurch = result.church;
    console.log('✅ User authenticated (session restored):', currentUser.email);
    console.log('🏛️  Church:', currentChurch?.name);
    trackEvent('session_start', { church_name: currentChurch?.name });
    return true;
  }

  console.log('❌ No valid session found');
  return false;
}

// Desktop apps have no inbound endpoint for Stripe's webhook to push into, so plan changes
// are picked up on refresh-on-signal (app launch, window focus, this handler) rather than
// pushed live. Re-runs the same church lookup checkAuth() does, then re-sends 'user-data' so
// the renderer's window._userData.church.plan updates without a full app restart.
// macOS microphone permission: ask up front so the system prompt appears (and report status)
ipcMain.handle('mic-access', async (_e, ask) => {
  if (process.platform !== 'darwin') return 'granted';
  try {
    const { systemPreferences } = require('electron');
    let status = systemPreferences.getMediaAccessStatus('microphone');
    if (status === 'not-determined' && ask) {
      await systemPreferences.askForMediaAccess('microphone');
      status = systemPreferences.getMediaAccessStatus('microphone');
    }
    return status;
  } catch (e) { return 'unknown'; }
});
ipcMain.handle('open-mic-settings', () => {
  if (process.platform === 'darwin') shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone');
  else if (process.platform === 'win32') shell.openExternal('ms-settings:privacy-microphone');
});

ipcMain.handle('refresh-church', async () => {
  if (!auth || !currentUser) return { success: false, error: 'Not signed in' };
  try {
    const result = await auth.getCurrentUser();
    if (result.success && result.church) {
      currentChurch = result.church;
      if (controlWindow) {
        controlWindow.webContents.send('user-data', { user: currentUser, church: currentChurch });
      }
      return { success: true, church: currentChurch };
    }
    return { success: false, error: result.error || 'Could not refresh church' };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

function adminBaseUrl() {
  return process.env.ADMIN_BASE_URL || 'https://admin-neon-three-38.vercel.app';
}

// The Supabase access token for the signed-in user — sent to the admin backend as a bearer
// token so it can authenticate this app without any shared secret shipping in the bundle.
async function getAccessToken() {
  try {
    const session = auth && (await auth.getSession());
    return session?.access_token || null;
  } catch (err) {
    console.error('getAccessToken failed:', err.message);
    return null;
  }
}

// POST JSON to an admin backend route with the user's bearer token. Returns the parsed body
// plus `_status`; callers decide what a non-2xx means for them.
async function adminPost(routePath, body) {
  const token = await getAccessToken();
  if (!token) return { _status: 401, error: 'Not signed in' };
  const res = await fetch(`${adminBaseUrl()}${routePath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body || {}),
  });
  let data = {};
  try { data = await res.json(); } catch { /* non-JSON error body */ }
  return { _status: res.status, ...data };
}

// Backend AI proxies — the OpenAI / Anthropic keys live only on the admin server now.
async function aiOpenAI(payload) {
  return adminPost('/api/ai/openai', payload);
}
async function aiAnthropic(payload) {
  return adminPost('/api/ai/anthropic', payload);
}

ipcMain.handle('open-upgrade-flow', async (_event, { plan, interval }) => {
  if (!currentChurch?.id) return { success: false, error: 'Not signed in' };
  try {
    const r = await adminPost('/api/stripe/checkout', { plan, interval });
    if (r._status >= 200 && r._status < 300 && r.url) {
      await shell.openExternal(r.url);
      return { success: true };
    }
    return { success: false, error: r.error || `Checkout failed (${r._status})` };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('open-billing-portal', async () => {
  if (!currentChurch?.id) return { success: false, error: 'Not signed in' };
  try {
    const r = await adminPost('/api/stripe/portal', {});
    if (r._status >= 200 && r._status < 300 && r.url) {
      await shell.openExternal(r.url);
      return { success: true };
    }
    return { success: false, error: r.error || `Could not open billing portal (${r._status})` };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Create auth window (sign in or sign up)
function createAuthWindow(page = 'signin') {
  console.log(`🔐 Creating ${page} window...`);
  
  authWindow = new BrowserWindow({
    width: 600,
    height: 800,
    title: page === 'signin' ? 'Sign In' : 'Sign Up',
    backgroundColor: '#1a1a2e',
    show: false,
    resizable: false,
    icon: appIcon,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    }
  });

  const htmlPath = path.join(__dirname, 'screens', `${page}.html`);
  console.log('📄 Trying to load:', htmlPath);  // ← ADD THIS
  
  authWindow.loadFile(htmlPath).then(() => {  // ← ADD .then()
    console.log('✅ Auth screen loaded successfully!');
  }).catch(err => {  // ← ADD .catch()
    console.error('❌ Failed to load auth screen:', err);
    console.error('❌ Path was:', htmlPath);
  });

  authWindow.once('ready-to-show', () => {
    if (authWindow) {  // ← ADD THIS CHECK!
      authWindow.show();
    } else {
      console.error('❌ authWindow is null in ready-to-show!');
    }
  });

  authWindow.on('closed', () => {
    authWindow = null;
  });
}

function setupAutoUpdater() {
  ({ autoUpdater } = require('electron-updater'));
  log = require('electron-log');

  autoUpdater.logger = log;
  autoUpdater.logger.transports.file.level = 'info';
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (info) => {
    log.info('Update available:', info.version);
    if (controlWindow && !controlWindow.isDestroyed()) {
      controlWindow.webContents.send('update-available', info);
    }
  });

  autoUpdater.on('download-progress', (progress) => {
    if (controlWindow && !controlWindow.isDestroyed()) {
      controlWindow.webContents.send('update-progress', progress);
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    log.info('Update downloaded:', info.version);
    if (controlWindow && !controlWindow.isDestroyed()) {
      controlWindow.webContents.send('update-downloaded', info);
    }
  });

  autoUpdater.on('error', (err) => {
    log.error('Auto-updater error:', err);
  });

  autoUpdater.checkForUpdatesAndNotify().catch(err => log.warn('Update check failed:', err.message));
}

ipcMain.handle('check-for-updates', () => {
  autoUpdater.checkForUpdatesAndNotify().catch(err => log.warn('Manual update check failed:', err.message));
});

ipcMain.handle('install-update', () => {
  autoUpdater.quitAndInstall();
});

ipcMain.handle('open-external', (_event, url) => {
  shell.openExternal(url);
});

// Create main app windows
function createAppWindows() {
  console.log('🚀 Creating app windows...');
  
  // Control Window
  controlWindow = new BrowserWindow({
    width: 1400,
    height: 800,
    x: 50,
    y: 50,
    title: `Studio Control - ${currentChurch ? currentChurch.name : 'Studio by Scientist'}`,
    backgroundColor: '#1a1a2e',
    show: false,
    icon: appIcon,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    }
  });

  const controlPath = path.join(__dirname, 'control.html');
  controlWindow.loadFile(controlPath);

  controlWindow.once('ready-to-show', () => {
    controlWindow.show();

    // Send user and church data to control window
    controlWindow.webContents.send('user-data', {
      user: currentUser,
      church: currentChurch
    });

    setupAutoUpdater();
  });

  createDisplayWindows();

  // Refresh plan on window focus (upgrade in browser → alt-tab back → already unlocked),
  // debounced so rapid focus events don't spam the DB. Safety-net interval covers always-on
  // control-room setups that never lose window focus.
  let lastChurchRefresh = 0;
  const refreshChurchIfStale = async () => {
    if (Date.now() - lastChurchRefresh < 60 * 1000) return;
    lastChurchRefresh = Date.now();
    if (!auth || !currentUser) return;
    try {
      const result = await auth.getCurrentUser();
      if (result.success && result.church) {
        currentChurch = result.church;
        if (controlWindow) controlWindow.webContents.send('user-data', { user: currentUser, church: currentChurch });
      }
    } catch (err) {
      console.error('Background church refresh failed:', err.message);
    }
  };
  controlWindow.on('focus', refreshChurchIfStale);
  setInterval(refreshChurchIfStale, 10 * 60 * 1000);

  controlWindow.on('closed', () => {
    closeAllDisplayWindows();
    controlWindow = null;
  });
}

// ============================================
// MULTI-SCREEN SYSTEM
// ============================================

function getAvailableDisplays() {
  return screen.getAllDisplays().map(d => ({
    id: d.id,
    label: d.label || `Display ${d.id}`,
    bounds: d.bounds,
    isPrimary: d.bounds.x === 0 && d.bounds.y === 0
  }));
}

function getDefaultScreenConfigs() {
  return [
    { screen_index: 0, screen_name: 'Stage Monitor',      enabled: false, content_profile: 'stage',      display_id: null },
    { screen_index: 1, screen_name: 'Main Congregation',  enabled: true,  content_profile: 'clean',      display_id: null },
    { screen_index: 2, screen_name: 'Overflow',           enabled: false, content_profile: 'mirror:1',   display_id: null },
    { screen_index: 3, screen_name: 'NDI Output',         enabled: false, content_profile: 'clean',      ndi_enabled: true, ndi_name: 'Studio by Scientist' },
    { screen_index: 4, screen_name: 'Stage Display',      enabled: false, content_profile: 'confidence', display_id: null },
  ];
}

// show_timer is stored locally (per machine), not in Supabase — display/timer
// preferences belong to the physical setup, and this avoids a schema change.
function applyStoredTimers(configs) {
  const timers = store.get('screenTimers', {});
  const layouts = store.get('stageLayouts', {});
  for (const c of configs) {
    const v = timers[c.screen_index];
    c.show_timer = (v === false) ? false : true;
    c.stage_layout = layouts[c.screen_index] || 'preacher';   // pastor screen layout, per machine like the timer
  }
  return configs;
}

// ---- Pastor screen (Stage Display): the pastor's notes, a message from the media desk, the layout ----
let stageNotes = null, stageMessage = '';
ipcMain.handle('stage-init', (event) => {
  const entry = displayWindows.find((d) => d.window && !d.window.isDestroyed() && d.window.webContents === event.sender);
  return { layout: (entry && entry.config.stage_layout) || 'preacher', notes: stageNotes, message: stageMessage };
});
ipcMain.on('set-stage-layout', (_event, { screenIndex, layout }) => {
  const ok = ['preacher', 'classic', 'words', 'clock'].includes(layout) ? layout : 'preacher';
  const layouts = store.get('stageLayouts', {});
  layouts[screenIndex] = ok;
  store.set('stageLayouts', layouts);
  const config = screenConfigs.find((c) => c.screen_index === screenIndex);
  if (config) config.stage_layout = ok;
  const entry = displayWindows.find((d) => d.screenIndex === screenIndex);
  if (entry) { entry.config.stage_layout = ok; if (entry.window && !entry.window.isDestroyed()) entry.window.webContents.send('stage-layout', ok); }
});
ipcMain.on('stage-notes', (_event, notes) => {
  stageNotes = notes || null;
  broadcastToDisplays('stage-notes', stageNotes, 'confidence');
});
ipcMain.on('stage-message', (_event, text) => {
  stageMessage = String(text || '').slice(0, 140);
  broadcastToDisplays('stage-message', stageMessage, 'confidence');
});

async function loadScreenConfigs() {
  try {
    const { data } = await supabase
      .from('screen_configs')
      .select('*')
      .eq('church_id', currentChurch?.id || null)
      .order('screen_index', { ascending: true });
    if (data?.length) {
      // Merge: keep saved rows, fill in any new default screens (e.g. screen_index 4)
      const defaults = getDefaultScreenConfigs();
      screenConfigs = defaults.map(def => data.find(d => d.screen_index === def.screen_index) || def);
    } else {
      screenConfigs = getDefaultScreenConfigs();
    }
  } catch (e) {
    screenConfigs = getDefaultScreenConfigs();
  }
  applyStoredTimers(screenConfigs);
}

async function createDisplayWindows() {
  await loadScreenConfigs();
  const displays = getAvailableDisplays();
  displayWindows = [];
  displayWindow = null;

  for (const config of screenConfigs) {
    if (!config.enabled) continue;
    if (config.ndi_enabled) continue; // NDI handled separately

    let targetDisplay = displays.find(d => d.id === config.display_id);
    if (!targetDisplay) {
      // auto-assign: main congregation prefers external, stage/overflow get primary
      targetDisplay = (config.screen_index === 1 && displays.length > 1)
        ? displays.find(d => !d.isPrimary) || displays[0]
        : displays[0];
    }

    const win = new BrowserWindow({
      x: targetDisplay.bounds.x,
      y: targetDisplay.bounds.y,
      width: targetDisplay.bounds.width,
      height: targetDisplay.bounds.height,
      title: 'Studio Display',
      backgroundColor: '#000000',
      show: false,
      icon: appIcon,
      webPreferences: { nodeIntegration: true, contextIsolation: false }
    });

    const rendererFile = config.content_profile === 'confidence' ? 'stage.html' : 'display.html';
    win.loadFile(path.join(__dirname, rendererFile), {
      query: {
        profile: config.content_profile,
        screenIndex: config.screen_index.toString(),
        screenName: config.screen_name,
        chroma: config.chroma_key ? '1' : '0',
        badgePosition: config.badge_position || 'top-left'
      }
    });

    win.webContents.once('did-finish-load', async () => {
      try {
        const { data } = await supabase
          .from('church_settings')
          .select('logo_url, watermark_position, timer_position')
          .eq('church_id', currentChurch?.id || null)
          .limit(1).single();
        if (data?.logo_url) {
          win.webContents.send('show-logo-watermark', { url: data.logo_url, position: data.watermark_position || 'bottom-left' });
        }
        if (data?.timer_position) {
          win.webContents.send('set-timer-position', data.timer_position);
        }
      } catch (e) {}
      win.webContents.send('set-watermark-tier', { isFreePlan: isFreePlanChurch() });
    });

    win.on('closed', () => {
      displayWindows = displayWindows.filter(d => d.screenIndex !== config.screen_index);
      // keep backward-compat pointer current
      displayWindow = displayWindows.find(d =>
        d.config.content_profile !== 'stage' &&
        d.config.content_profile !== 'confidence' &&
        !d.config.ndi_enabled
      )?.window || null;
    });

    displayWindows.push({ window: win, config, screenIndex: config.screen_index });

    // backward compat — first enabled non-stage, non-confidence window
    if (!displayWindow && config.content_profile !== 'stage' && config.content_profile !== 'confidence') {
      displayWindow = win;
    }
  }
}

// Broadcast a message to all display windows (or just those matching a profile)
// The verse the operator can highlight words in: a single verse on the main screen. Anything else
// that takes the screen ends it. The control window shows/hides its Highlight button from this.
let hlVerse = null;
const HL_ENDERS = new Set(['show-lyrics', 'show-prayer-combined', 'show-background', 'show-video', 'show-verse-multi', 'show-pptx-slide', 'show-slide-deck-page', 'clear-display', 'show-point']);
function setHlVerse(v) {
  hlVerse = v;
  if (controlWindow && !controlWindow.isDestroyed()) controlWindow.webContents.send('onscreen-verse', v);
}

function broadcastToDisplays(channel, data, profileFilter = null) {
  if (!profileFilter && hlVerse && HL_ENDERS.has(channel)) setHlVerse(null);
  for (const { window: win, config } of displayWindows) {
    if (!win || win.isDestroyed()) continue;
    if (profileFilter && config.content_profile !== profileFilter) continue;
    win.webContents.send(channel, data);
  }
}

// Show all display windows fullscreen on their assigned physical displays
function showAllDisplayWindows() {
  for (const { window: win } of displayWindows) {
    if (!win || win.isDestroyed()) continue;
    win.show();
    win.setFullScreen(true);
    // show()/setFullScreen() both grab OS-level focus on their own, leaving the operator's
    // control window looking active but not actually focused -- the first click after Go Live
    // just reactivates the window instead of registering, which reads as "the mouse stopped
    // working." Display windows are output-only; hand focus back once each one's fullscreen
    // transition (which is animated on macOS) actually finishes, not immediately.
    win.once('enter-full-screen', () => {
      if (controlWindow && !controlWindow.isDestroyed()) controlWindow.focus();
    });
  }
}

function hideAllDisplayWindows() {
  for (const { window: win } of displayWindows) {
    if (!win || win.isDestroyed()) continue;
    win.setFullScreen(false);
    win.hide();
  }
  if (controlWindow && !controlWindow.isDestroyed()) controlWindow.focus();
}

function closeAllDisplayWindows() {
  for (const { window: win } of displayWindows) {
    if (!win || win.isDestroyed()) continue;
    win.close();
  }
  displayWindows = [];
  displayWindow = null;
}

// IPC Handlers for Authentication

// Sign Up
ipcMain.on('auth-signup', async (event, data) => {
  console.log('📝 Sign up attempt:', data.email);
  
  if (!auth) {
    event.reply('auth-signup-response', {
      success: false,
      error: 'Supabase not configured'
    });
    return;
  }

  const result = await auth.signUp(data.email, data.password, data.churchData);
  
  if (result.success) {
    currentUser = result.user;
    // DON'T save session yet - wait for OTP verification
    console.log('✅ Sign up successful! Check email for OTP.');
  }
  
  event.reply('auth-signup-response', result);
});

// Sign In
ipcMain.on('auth-signin', async (event, data) => {
  console.log('🔐 Sign in attempt:', data.email);
  
  if (!auth) {
    event.reply('auth-signin-response', {
      success: false,
      error: 'Supabase not configured. Please check supabaseConfig.js'
    });
    return;
  }

  // Must happen BEFORE signIn(): supabase-js writes the new session to storage as part of
  // that call resolving, so persistence has to already be armed for that first write to
  // land on disk — flipping it on afterward was the bug (session only ever lived in
  // memory, gone the moment the app closed). Always on now, same as signup -- a church's
  // own dedicated install has no real case for not staying signed in.
  if (setSessionPersistence) setSessionPersistence(true);

  const result = await auth.signIn(data.email, data.password);

  if (result.success) {
    currentUser = result.user;
    currentChurch = result.church;
    store.set('rememberedEmail', data.email);
    console.log('✅ Sign in successful!');
  }

  event.reply('auth-signin-response', result);
});

// Auth complete - open main app
ipcMain.on('auth-complete', () => {
  console.log('🎉 Auth complete! Opening main app...');
  
  if (authWindow) {
    authWindow.close();
    authWindow = null;
  }
  
  createAppWindows();
});

ipcMain.on('go-to-signup', () => {
  if (authWindow) {
    const htmlPath = path.join(__dirname, 'screens', 'signup.html');
    authWindow.loadFile(htmlPath);
  } else {
    createAuthWindow('signup');
  }
});

ipcMain.on('go-to-signin', () => {
  if (authWindow) {
    const htmlPath = path.join(__dirname, 'screens', 'signin.html');
    authWindow.loadFile(htmlPath);
  } else {
    createAuthWindow('signin');
  }
});

// Sign out
ipcMain.on('auth-signout', async () => {
  console.log('👋 Signing out...');
  
  if (auth) {
    await auth.signOut();
  }
  if (setSessionPersistence) setSessionPersistence(false);

  // Clear the old vestigial marker too, if still present from before this app version.
  store.delete('userSession');

  currentUser = null;
  currentChurch = null;
  
  // Close app windows
  if (controlWindow) controlWindow.close();
  closeAllDisplayWindows();
  
  // Show auth window
  createAuthWindow('signin');
});

// OTP Verification
ipcMain.on('auth-verify-otp', async (event, data) => {
  console.log('🔐 Verifying OTP for:', data.email);
  
  if (!auth) {
    event.reply('auth-verify-otp-response', {
      success: false,
      error: 'Supabase not configured'
    });
    return;
  }

  // Before verifyOTP() for the same reason as auth-signin — supabase-js persists the new
  // session as part of that call resolving. Brand-new account completing signup → keep it
  // signed in by default (there's no "remember me" checkbox on this flow).
  if (setSessionPersistence) setSessionPersistence(true);

  const result = await auth.verifyOTP(data.email, data.token, data.type);

  if (result.success) {
    currentUser = result.user;
    currentChurch = result.church;
    console.log('✅ OTP verified!');
  }

  event.reply('auth-verify-otp-response', result);
});

// Forgot password
ipcMain.on('auth-request-reset', async (event, data) => {
  const email = String((data && data.email) || '').trim();
  if (!auth || !email) { event.reply('auth-request-reset-response', { success: false, error: 'Enter your email address' }); return; }
  event.reply('auth-request-reset-response', await auth.requestPasswordReset(email));
});

ipcMain.on('auth-reset-password', async (event, data) => {
  const email = String((data && data.email) || '').trim();
  const token = String((data && data.token) || '').trim();
  const password = String((data && data.password) || '');
  if (!auth || !email || !token || password.length < 6) {
    event.reply('auth-reset-password-response', { success: false, error: 'Enter the code and a new password of at least 6 characters' });
    return;
  }
  // Never leave a session behind from this flow: signing in is a separate, deliberate step
  if (setSessionPersistence) setSessionPersistence(false);
  event.reply('auth-reset-password-response', await auth.resetPasswordWithCode(email, token, password));
});

// Resend OTP
ipcMain.on('auth-resend-otp', async (event, data) => {
  console.log('📧 Resending OTP to:', data.email);
  
  if (!auth) {
    return;
  }

  await auth.resendOTP(data.email);
});

// ============================================
// ANALYTICS TRACKING (fire-and-forget)
// ============================================

function trackEvent(event, data = {}) {
  if (!currentUser) return;
  const payload = {
    user_id: currentUser.id,
    church_id: currentChurch?.id || null,
    event,
    data,
    created_at: new Date().toISOString()
  };
  supabase.from('analytics_events').insert(payload).then(({ error }) => {
    if (error) console.warn('[analytics] track error:', error.message);
  });
}

// ============================================
// IPC Handlers for Bible Display
// ============================================
// What is on screen right now, for the phone remote's "On screen now" box
let remoteShown = null;
let remoteLive = { listening: false, following: '', recent: [] };
let remoteVideo = null;   // { name, playing, time, duration } while a video is on screen
ipcMain.on('remote-live', (_e, live) => { remoteLive = live || remoteLive; });

ipcMain.on('display-verse', (event, verseData) => {
  console.log('📺 Display verse:', verseData.ref || verseData.reference);
  const first = (verseData.verses && verseData.verses[0]) || verseData;
  remoteShown = { ref: verseData.ref || verseData.reference || first.reference || '', text: String(verseData.text || first.text || '').trim().slice(0, 240) };
  screenNow({ kind: 'verse', ref: Array.isArray(verseData.verses) ? verseData.verses.map((v) => v.reference).join(' · ') : (verseData.reference || verseData.ref || ''),
    text: Array.isArray(verseData.verses) ? verseData.verses.map((v) => v.text).join(' ') : String(verseData.text || ''), title: verseData.translation || '' });
  broadcastToDisplays('show-verse', verseData);
  setHlVerse(!Array.isArray(verseData.verses) && verseData.text ? { ref: verseData.reference || verseData.ref || '', text: String(verseData.text) } : null);
  broadcastToDisplays('item-went-live', { startedAt: Date.now() }, 'confidence');
  trackEvent('verse_displayed', { reference: verseData.reference || verseData.ref, translation: verseData.translation });
});

// Operator-positioned text box (Position & size editor): {x,y,w,h} percent of the screen, or null
// for the default centered layout.
// A schedule item's own theme (prayers), sent just before the item
ipcMain.on('set-item-theme', (_event, theme) => {
  broadcastToDisplays('set-item-theme', theme && typeof theme === 'object' ? theme : null);
});

// Words the operator highlighted in the verse on screen: [{ c: '#rrggbb', s: 'marker'|'underline'|'box' } | null] per word
ipcMain.on('verse-highlight', (_event, d) => {
  if (!hlVerse || !d || String(d.text) !== hlVerse.text || !Array.isArray(d.marks)) return;
  broadcastToDisplays('verse-highlight', { text: hlVerse.text, marks: d.marks.slice(0, 400) });
});

// Sermon points: one point of the pastor's message on screen ({ label: 'Point 2', text, title })
ipcMain.on('display-point', (_event, d) => {
  const label = String((d && d.label) || '').slice(0, 60);
  const text = String((d && d.text) || '').slice(0, 600);
  if (!text) return;
  remoteShown = { ref: label || 'Sermon point', text: text.slice(0, 240) };
  screenNow({ kind: 'point', ref: label || 'Sermon point', text, title: String((d && d.title) || '') });
  broadcastToDisplays('show-point', { label, text, title: String((d && d.title) || '').slice(0, 80), list: !!(d && d.list) });
  broadcastToDisplays('item-went-live', { startedAt: Date.now() }, 'confidence');
});
ipcMain.handle('get-sermon-points', () => store.get('sermonPoints', { title: '', notes: '', points: [], scriptures: [] }));
ipcMain.handle('set-sermon-points', (_event, v) => {
  const clean = {
    title: String((v && v.title) || '').slice(0, 80),
    notes: String((v && v.notes) || '').slice(0, 20000),
    points: (Array.isArray(v && v.points) ? v.points : [])
      .map((p) => ({ label: String((p && p.label) || '').slice(0, 60), text: String((p && p.text) || '').trim().slice(0, 300) }))
      .filter((p) => p.text).slice(0, 30),
    scriptures: (Array.isArray(v && v.scriptures) ? v.scriptures : []).map((x) => String(x).slice(0, 40)).filter(Boolean).slice(0, 20),
  };
  store.set('sermonPoints', clean);
  return clean;
});
// The pastor's notes (any shape: outline, paragraphs, a manuscript, voice-typed) -> the points to show
const SERMON_POINTS_PROMPT = 'You turn a pastor\'s sermon notes into the slides a church shows on its projector while the pastor preaches. '
  + 'Notes are often rough: typed fast on a phone or voice-typed, with typos, missing words and run-on lines. '
  + 'Rules: '
  + '1) Keep the pastor\'s order and his own wording, but fix obvious typing and dictation slips (e.g. "Domino over danger" is "Dominion over danger", "so power" is "so powerful"). Never add ideas he did not write. '
  + '2) Each point is one short slide line, at most 14 words. Tidy a run-on line into the statement he means. '
  + '3) When several lines sit under a heading or question (e.g. "What does the name cover" followed by items), each item is its own point and its "group" is that heading, written as a short title (e.g. "What the Name Covers"). A point that stands alone has group "". A heading on its own is not a point. '
  + '4) Leave out Bible references from the point text (they are shown separately) and list them in "scriptures", normalised like "Acts 4:29-30", "Mark 16:17", "1 Corinthians 14:20", "Zechariah 7:5". '
  + '5) Drop anything that is clearly not part of the sermon: personal reminders, names on their own, shopping or to-do notes, and garbled text that makes no sense. '
  + 'Return JSON: {"title": the sermon title if given or obvious from the notes, else "", "points": [{"group": "", "text": ""}], "scriptures": [""], "dropped": [lines you left out as not part of the sermon]}.';
ipcMain.handle('ai-sermon-points', async (_event, notes) => {
  const text = String(notes || '').trim().slice(0, 12000);
  if (!text) return { success: false, error: 'Paste the notes first' };
  try {
    const r = await aiOpenAI({ kind: 'chat', body: {
      model: 'gpt-4o-mini', temperature: 0.2, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: SERMON_POINTS_PROMPT }, { role: 'user', content: text }] } });
    if (r._status !== 200) return { success: false, error: (r.error && (r.error.message || r.error)) || `AI request failed (${r._status})`, upgradeRequired: !!r.upgradeRequired };
    const out = JSON.parse((r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) || '{}');
    const points = (Array.isArray(out.points) ? out.points : [])
      .map((p) => ({ label: String(p.group || p.label || '').slice(0, 60), text: String(p.text || '').trim().slice(0, 300) })).filter((p) => p.text);
    if (!points.length) return { success: false, error: 'No points found in those notes' };
    const scriptures = (Array.isArray(out.scriptures) ? out.scriptures : []).map((x) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 20);
    return { success: true, title: String(out.title || '').slice(0, 80), points, scriptures, dropped: (Array.isArray(out.dropped) ? out.dropped : []).map(String).slice(0, 10) };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

// ── Congregation Live: captions, translation and the service on people's phones ──
const congregation = require('./congregation');
async function congTranslate(text, langs) {
  const r = await aiOpenAI({ kind: 'chat', body: {
    model: 'gpt-4o-mini', temperature: 0.2, response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: 'You translate live captions of a church service, sentence by sentence, for people following on their phones. '
        + 'Translate the English text into each requested language: natural, simple and faithful; keep Bible names and book names as that language\'s Bible uses them. '
        + 'The text is speech-to-text, so quietly fix obvious transcription slips. Return only a JSON object whose keys are the language codes given.' },
      { role: 'user', content: JSON.stringify({ text, languages: Object.fromEntries(langs) }) },
    ] } });
  if (r._status !== 200) return null;
  try { return JSON.parse(r.choices[0].message.content); } catch (_) { return null; }
}
// Everything shown this service (verses and sermon points), for the after-service recap
let serviceShown = [];
function screenNow(x) {
  if (x && (x.kind === 'verse' || x.kind === 'point')) {
    const last = serviceShown[serviceShown.length - 1];
    if (!last || last.ref !== x.ref) serviceShown.push({ kind: x.kind, ref: String(x.ref || ''), text: String(x.text || '').slice(0, 600), at: Date.now() });
    if (serviceShown.length > 300) serviceShown.shift();
  }
  congregation.screen(x);
}
ipcMain.handle('get-church-name', () => (currentChurch && currentChurch.name) || '');
ipcMain.handle('service-shown', () => serviceShown.filter((x) => Date.now() - x.at < 8 * 3600 * 1000));
ipcMain.handle('service-shown-clear', () => { serviceShown = []; return true; });

// After service: the transcript, verses and points -> recap, discussion questions, devotionals, posts
ipcMain.handle('ai-service-recap', async (_event, d) => {
  const transcript = String((d && d.transcript) || '').replace(/\s+/g, ' ').trim().slice(-60000);
  const shown = (Array.isArray(d && d.shown) ? d.shown : []).slice(-60).map((x) => `${x.kind === 'point' ? 'Point' : 'Scripture'}: ${x.ref}${x.kind === 'point' ? ' - ' + x.text : ''}`).join('\n');
  if (transcript.length < 200 && !shown) return { success: false, error: 'There is not enough from this service yet. Listen in Live Mode during the sermon first.' };
  const church = (currentChurch && currentChurch.name) || 'our church';
  try {
    const r = await aiOpenAI({ kind: 'chat', body: {
      model: 'gpt-4o', temperature: 0.4, response_format: { type: 'json_object' },   // once per service: worth the better model
      messages: [
        { role: 'system', content: `You help a church media team turn this week's sermon into content for the church (${church}). Use only what the pastor actually said; keep the pastor's voice, wording and emphasis; do not invent stories or claims. `
          + 'The transcript is speech-to-text from a microphone in the room: it may also have caught side conversations, announcements and singing; ignore anything that is not the message. '
          + 'It also mishears words and Bible references (e.g. "signed 1004" for Psalm 100:4, "house of winners" for "house of Israel"), so work out each passage from the words the pastor quoted, and fix the sermon title the same way if it is garbled. '
          + 'Return JSON with: "title" (the sermon title, or a fitting one), "big_idea" (one sentence), "summary" (two short paragraphs), '
          + '"quotes" (5 short, powerful lines the pastor said, lightly cleaned up, each under 25 words), '
          + '"scriptures" (array of {"ref", "why"}: EVERY passage the pastor read, quoted or named, in the order he used them, and how he used each, one line), '
          + '"key_points" (the main points of the message in order, each one short line), '
          + '"questions" (6 small-group discussion questions about this message and its passages, from easy to deep), '
          + '"devotional" (5 days, each {"day", "title", "scripture" (a reference from the sermon), "reflection" (70-100 words, rooted in what the pastor taught that day\'s passage means, with one practical step), "prayer" (one sentence)}), '
          + '"posts" (array of {"where": "Instagram"|"Facebook"|"X", "text"}: one each, ready to post, with a few fitting hashtags on Instagram only), '
          + '"message" (a warm message from the church to send its members on WhatsApp or by text after the service, 70-110 words, with the big idea and one scripture), '
          + '"next_steps" (3 practical things to do this week).' },
        { role: 'user', content: `${d && d.title ? 'Sermon title: ' + d.title + '\n' : ''}On screen during the service:\n${shown || '(none recorded)'}\n\nTranscript:\n${transcript || '(no transcript)'}` },
      ] } });
    if (r._status !== 200) return { success: false, error: (r.error && (r.error.message || r.error)) || `AI request failed (${r._status})`, upgradeRequired: !!r.upgradeRequired };
    return { success: true, recap: JSON.parse(r.choices[0].message.content) };
  } catch (e) { return { success: false, error: e.message }; }
});
// Save the recap (text + picture cards) into a folder the person picks
ipcMain.handle('save-recap-files', async (_event, d) => {
  const { dialog } = require('electron');
  const pick = await dialog.showOpenDialog(controlWindow, { title: 'Where should the service recap go?', properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Save here' });
  if (pick.canceled || !pick.filePaths[0]) return { success: false, canceled: true };
  const safe = (t) => String(t || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Service recap';
  const dir = path.join(pick.filePaths[0], safe(d.folder));
  fs.mkdirSync(dir, { recursive: true });
  for (const f of (d.files || []).slice(0, 40)) {
    const name = safe(f.name);
    if (f.base64) fs.writeFileSync(path.join(dir, name), Buffer.from(String(f.base64), 'base64'));
    else fs.writeFileSync(path.join(dir, name), String(f.text || ''), 'utf8');
  }
  shell.openPath(dir);
  return { success: true, dir };
});

function congUrl(code) { return `${adminBaseUrl()}/live.html?c=${code}`; }
ipcMain.handle('cong-start', async () => {
  try {
    const { code } = await congregation.start({
      church: (currentChurch && currentChurch.name) || '',
      translate: congTranslate,
      onStatus: (s) => { if (controlWindow && !controlWindow.isDestroyed()) controlWindow.webContents.send('cong-status', s); },
      code: store.get('congCode') || undefined,   // same code every week, so a printed QR keeps working
    });
    store.set('congCode', code);
    const url = congUrl(code);
    const qr = await require('qrcode').toDataURL(url, { width: 300, margin: 2 });
    return { success: true, code, url, qr };
  } catch (e) { return { success: false, error: e.message }; }
});
ipcMain.handle('cong-stop', async () => { await congregation.stop(); return { success: true }; });
ipcMain.handle('cong-status', () => congregation.status());
ipcMain.on('cong-caption', (_event, text) => { congregation.caption(text); });
// Put the join QR on the projector (a picture, like the logo)
ipcMain.handle('cong-show-qr', async () => {
  const code = store.get('congCode');
  if (!code || !congregation.isOn()) return { success: false, error: 'Turn on Congregation Live first' };
  const url = congUrl(code);
  const QR = require('qrcode');
  const qrSvg = (await QR.toString(url, { type: 'svg', margin: 1, color: { dark: '#0d0b1f', light: '#ffffff' } }))
    .replace(/^[\s\S]*?<svg[^>]*viewBox="([^"]+)"[^>]*>/, '<svg x="1190" y="250" width="560" height="560" viewBox="$1">');
  const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const church = esc((currentChurch && currentChurch.name) || '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
    <defs><radialGradient id="g" cx="30%" cy="30%" r="90%"><stop offset="0" stop-color="#2a1458"/><stop offset="1" stop-color="#0a0818"/></radialGradient></defs>
    <rect width="1920" height="1080" fill="url(#g)"/>
    <rect x="1160" y="220" width="620" height="620" rx="36" fill="#ffffff"/>
    ${qrSvg}
    <text x="170" y="330" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="700" fill="#c4b5fd" letter-spacing="6">${church ? church.toUpperCase() : 'FOLLOW ALONG'}</text>
    <text x="170" y="460" font-family="Arial Black, Arial, sans-serif" font-size="96" font-weight="900" fill="#ffffff">Follow along</text>
    <text x="170" y="570" font-family="Arial Black, Arial, sans-serif" font-size="96" font-weight="900" fill="#ffffff">on your phone</text>
    <text x="170" y="680" font-family="Arial, Helvetica, sans-serif" font-size="40" fill="#d1d5db">Live captions in your language, every verse,</text>
    <text x="170" y="735" font-family="Arial, Helvetica, sans-serif" font-size="40" fill="#d1d5db">and your own notes. Scan the code with your camera.</text>
    <text x="1470" y="910" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="38" font-weight="700" fill="#ffffff" letter-spacing="8">CODE ${esc(code)}</text>
  </svg>`;
  broadcastToDisplays('show-background', 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'));
  return { success: true };
});
app.on('before-quit', () => { congregation.stop(); });

// ── Sermon notes from a file: Word, PDF, text, or a photo / scan of the notes ──
async function pdfText(pdfPath) {
  await ensurePdfRenderer();
  return new Promise((resolve, reject) => {
    ipcMain.once('pdf-texted', (_e, res) => (res && res.success ? resolve(res.text || '') : reject(new Error((res && res.error) || 'Could not read the PDF'))));
    pdfRendererWin.webContents.send('pdf-text', { pdfPath });
  });
}
// Word (.docx): keeps tables as rows ("Time | Item | Leader"), numbered lists, line breaks and text boxes.
// A Word file that is only a pasted picture of the program is read like a photo.
function docxXmlText(xml, numbering) {
  const ent = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  xml = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '')          // text boxes are stored twice
    .replace(/<w:delText[^>]*>[\s\S]*?<\/w:delText>/g, '')                   // tracked-change deletions
    .replace(/<w:instrText[^>]*>[\s\S]*?<\/w:instrText>/g, '')              // field codes (PAGE, HYPERLINK…)
    .replace(/<w:txbxContent>/g, '</w:p>').replace(/<\/w:txbxContent>/g, '<w:p>');   // text-box paragraphs become their own lines
  const counters = {};
  const para = (p) => {
    let t = p.replace(/<w:tab\/>/g, '\u0001 \u0002').replace(/<w:(br|cr)\b[^>]*\/>/g, '\n').replace(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g, '\u0001$1\u0002');
    t = (t.match(/\u0001[\s\S]*?\u0002|\n/g) || []).map((x) => x === '\n' ? '\n' : x.slice(1, -1)).join('');
    t = ent(t).replace(/[ \t]+/g, ' ').trim();
    const np = p.match(/<w:numPr>[\s\S]*?<\/w:numPr>/);
    if (np && t) {
      const id = (np[0].match(/<w:numId w:val="(\d+)"/) || [])[1]; const lvl = +((np[0].match(/<w:ilvl w:val="(\d+)"/) || [])[1] || 0);
      if (id && id !== '0') {
        const fmt = (numbering[id] && numbering[id][lvl]) || { fmt: 'decimal', start: 1 };
        const key = id + ':' + lvl; counters[key] = (counters[key] == null ? fmt.start : counters[key] + 1);
        Object.keys(counters).forEach((k) => { const [i2, l2] = k.split(':'); if (i2 === id && +l2 > lvl) delete counters[k]; });
        const n = counters[key];
        const mark = fmt.fmt === 'bullet' ? '•' : /letter/i.test(fmt.fmt) ? (String.fromCharCode(96 + ((n - 1) % 26 + 1)) + '.') : /roman/i.test(fmt.fmt) ? (['i','ii','iii','iv','v','vi','vii','viii','ix','x'][n - 1] || n) + '.' : n + '.';
        t = '  '.repeat(lvl) + mark + ' ' + t;
      }
    }
    return t;
  };
  const block = (x) => {
    const out = []; const re = /<w:tbl>([\s\S]*?)<\/w:tbl>|<w:p\b[^>]*\/>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g; let m;
    // tables first (nested ones too), then the paragraphs around them
    while ((m = re.exec(x))) {
      if (m[1] != null) {
        let inner = m[1]; let depth = (inner.match(/<w:tbl>/g) || []).length;
        while (depth > 0) { const more = x.indexOf('</w:tbl>', re.lastIndex); if (more < 0) break; inner = x.slice(m.index + 7, more); re.lastIndex = more + 8; depth = (inner.match(/<w:tbl>/g) || []).length - (inner.match(/<\/w:tbl>/g) || []).length; }
        (inner.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || []).forEach((tr) => {
          const cells = (tr.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map((tc) => block(tc).replace(/\n+/g, ' / ').trim());
          const row = cells.filter(Boolean).join(' | '); if (row) out.push(row);
        });
        out.push('');
      } else out.push(m[2] != null ? para(m[0]) : '');
    }
    return out.join('\n');
  };
  const body = (xml.match(/<w:body>([\s\S]*)<\/w:body>/) || [, xml])[1];
  return block(body).replace(/\n{3,}/g, '\n\n').trim();
}
async function docxText(buf) {
  const JSZip = require('jszip');
  let zip;
  try { zip = await JSZip.loadAsync(buf); } catch (_) { throw new Error('That Word file could not be opened. Save it again as .docx (or as a PDF) and try again.'); }
  const f = zip.file('word/document.xml');
  if (!f) throw new Error('That Word file could not be opened');
  const numbering = {};
  const nf = zip.file('word/numbering.xml');
  if (nf) {
    const nx = await nf.async('string'); const abs = {};
    (nx.match(/<w:abstractNum\b[\s\S]*?<\/w:abstractNum>/g) || []).forEach((a) => {
      const id = (a.match(/w:abstractNumId="(\d+)"/) || [])[1]; abs[id] = {};
      (a.match(/<w:lvl\b[\s\S]*?<\/w:lvl>/g) || []).forEach((l) => {
        abs[id][+((l.match(/w:ilvl="(\d+)"/) || [])[1] || 0)] = { fmt: (l.match(/<w:numFmt w:val="(\w+)"/) || [, 'decimal'])[1], start: +((l.match(/<w:start w:val="(\d+)"/) || [, 1])[1]) };
      });
    });
    (nx.match(/<w:num\b[^>]*w:numId="\d+"[^>]*>[\s\S]*?<\/w:num>/g) || []).forEach((n) => {
      const id = n.match(/w:numId="(\d+)"/)[1]; const a = (n.match(/<w:abstractNumId w:val="(\d+)"/) || [])[1]; numbering[id] = abs[a] || {};
    });
  }
  let text = docxXmlText(await f.async('string'), numbering);
  if (text.replace(/\s/g, '').length < 40) {
    // only a picture of the program pasted into Word: read the pictures
    const pics = Object.keys(zip.files).filter((k) => /^word\/media\/.+\.(png|jpe?g|gif|bmp|tiff?|webp)$/i.test(k)).slice(0, 4);
    if (pics.length) {
      const { nativeImage } = require('electron');
      const jpegs = [];
      for (const k of pics) {
        let img = nativeImage.createFromBuffer(await zip.file(k).async('nodebuffer'));
        if (img.isEmpty()) continue;
        if (img.getSize().width > 1600) img = img.resize({ width: 1600, quality: 'best' });
        jpegs.push(img.toJPEG(82).toString('base64'));
      }
      if (jpegs.length) text = ((text ? text + '\n\n' : '') + await readNotesImages(jpegs)).trim();
    }
  }
  return text;
}
// Photos and scanned pages: the AI reads them (printed or handwritten)
async function readNotesImages(jpegs) {
  const content = [{ type: 'text', text: 'These are photos or scans of a pastor\'s sermon notes. Write out all the text exactly as it is, keeping the order, headings, numbering and line breaks. Do not add anything. If something is unreadable, skip it.' }]
    .concat(jpegs.slice(0, 4).map((b64) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64, detail: 'high' } })));
  const r = await aiOpenAI({ kind: 'chat', body: { model: 'gpt-4o-mini', temperature: 0, messages: [{ role: 'user', content }] } });
  if (r._status !== 200) throw new Error((r.error && (r.error.message || r.error)) || `Could not read the picture (${r._status})`);
  return String(r.choices[0].message.content || '').trim().replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();   // no code fences around the words
}
function imageFileToJpeg(file) {
  const { nativeImage } = require('electron');
  let p = file;
  if (/\.(heic|heif)$/i.test(file)) {
    if (process.platform !== 'darwin') throw new Error('iPhone photos (.heic) can only be read on a Mac. Save it as a JPG first.');
    p = path.join(app.getPath('temp'), 'notes-' + Date.now() + '.jpg');
    require('child_process').execFileSync('sips', ['-s', 'format', 'jpeg', file, '--out', p], { stdio: 'ignore' });
  }
  let img = nativeImage.createFromPath(p);
  if (img.isEmpty()) throw new Error('That picture could not be opened');
  const { width } = img.getSize();
  if (width > 1600) img = img.resize({ width: 1600, quality: 'best' });
  return img.toJPEG(82).toString('base64');
}
async function readNotesFile(file) {
  const ext = path.extname(file).toLowerCase().slice(1);
  const name = path.basename(file);
  if (['txt', 'md', 'text'].includes(ext)) return { text: fs.readFileSync(file, 'utf8'), name };
  if (ext === 'docx') return { text: await docxText(fs.readFileSync(file)), name };
  if (ext === 'doc') throw new Error('Old .doc files can\'t be read. Open it in Word and save as .docx, or as a PDF.');
  if (ext === 'pdf') {
    const t = await pdfText(file);
    if (t.replace(/\s/g, '').length > 40) return { text: t, name };
    // a scanned PDF: read the first pages as pictures
    const { images } = await renderPdfToImages(file, 1.6);
    const { nativeImage } = require('electron');
    const jpegs = images.slice(0, 4).map((u) => nativeImage.createFromDataURL(u).toJPEG(80).toString('base64'));
    return { text: await readNotesImages(jpegs), name, read: 'scan' };
  }
  if (['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp'].includes(ext)) return { text: await readNotesImages([imageFileToJpeg(file)]), name, read: 'photo' };
  throw new Error('Studio can read Word (.docx), PDF, text files and photos of the notes.');
}
ipcMain.handle('read-sermon-notes-file', async (_event, givenPath) => {
  let file = givenPath;
  if (!file) {
    const pick = await dialog.showOpenDialog(controlWindow, {
      title: "Open the pastor's notes",
      filters: [{ name: 'Notes', extensions: ['docx', 'pdf', 'txt', 'md', 'jpg', 'jpeg', 'png', 'heic', 'webp'] }, { name: 'All files', extensions: ['*'] }],
      properties: ['openFile'],
    });
    if (pick.canceled || !pick.filePaths[0]) return { success: false, cancelled: true };
    file = pick.filePaths[0];
  }
  try {
    const r = await readNotesFile(String(file));
    const text = String(r.text || '').trim();
    if (!text) return { success: false, error: 'No words found in that file.' };
    return { success: true, text: text.slice(0, 20000), filename: r.name, read: r.read || 'file' };
  } catch (e) { return { success: false, error: e.message }; }
});

// ── Build a schedule from the order of service (a Word/PDF program, a photo of the bulletin, or pasted text) ──
ipcMain.handle('read-service-order-file', async () => {
  const pick = await dialog.showOpenDialog(controlWindow, {
    title: 'Open the order of service',
    filters: [{ name: 'Order of service', extensions: ['docx', 'pdf', 'txt', 'md', 'jpg', 'jpeg', 'png', 'heic', 'webp'] }, { name: 'All files', extensions: ['*'] }],
    properties: ['openFile'],
  });
  if (pick.canceled || !pick.filePaths[0]) return { success: false, cancelled: true };
  try {
    const r = await readNotesFile(String(pick.filePaths[0]));
    const text = String(r.text || '').trim();
    if (!text) return { success: false, error: 'No words found in that file.' };
    return { success: true, text: text.slice(0, 20000), filename: r.name, read: r.read || 'file' };
  } catch (e) { return { success: false, error: e.message }; }
});
const SERVICE_ORDER_PROMPT = 'You turn a church\'s order of service (a program, bulletin, rota or a typed list from the media team) into the items a projector operator needs, in order. '
  + 'The text may be rough: copied from WhatsApp, a scanned bulletin, or typed fast with typos. Fix obvious slips. '
  + 'Item types: '
  + '"song": one per song title (e.g. "Praise & Worship: Way Maker, Goodness of God" is TWO songs; title only, no artist; put the artist or leader in "note"). A worship segment with no song names is one "custom" item titled e.g. "Praise & Worship". '
  + '"bible": one per scripture reading or passage, with "ref" normalised like "Psalm 100:1-5", "John 3:16", "1 Corinthians 13:4-7". Bible references mentioned inside the sermon line or a prayer also become their own "bible" items placed right there. '
  + '"prayer": a prayer moment. Numbered or listed prayer points are EACH their own "prayer" item, titled "Prayer 1", "Prayer 2"…, with that point\'s words in "text"; a single prayer moment is titled like "Opening Prayer" with any written words in "text". '
  + 'When a prayer comes with a scripture, put its reference in that prayer\'s "ref" (it is shown with the prayer, not as a separate reading) and leave the quoted verse words out of "text". '
  + 'Programs often list the running order in a table and write the prayer points out further down: match them up, so "Prayer 1" in the table gets the words and scripture of Prayer 1 below, keeping the table\'s order. '
  + 'The same program is sometimes printed twice side by side (two copies on one page): list it only once. '
  + '"announcement": announcements, notices, events, birthdays; put any written details in "text" (each separate notice its own item). '
  + '"custom": any other part of the service that is worth a title slide (Welcome, Offering, Sermon with its title, Communion, Benediction, Testimony, Special number). For the sermon, "title" is the sermon\'s own title when one is given (e.g. "What is in Thanksgiving", never just "Sermon"), "text" is the preacher\'s name (e.g. "Pastor James"), and "note" is the preacher too. A worship segment that lists its songs gets no extra item of its own; put its leader in the first song\'s "note". '
  + 'Leave out things that never go on screen (sound check, ushers\' duties, rehearsal times, the media team rota). '
  + '"text" is only words meant for the screen (a prayer point, an announcement\'s details); a person\'s name never goes in "text" except the preacher on the sermon slide; leaders and ministers go in "note". '
  + 'Never invent songs, verses or words that are not in the text. Keep the start time written in the program in "time" (e.g. "10:15" or "7:10"), and its length in "minutes" as a number when a duration is written or the time range gives it (7.10 - 7.15 is 5); for a segment split into several items (songs in a worship set), put the minutes on the first one only. '
  + 'Return JSON: {"title": a short name for the service (e.g. "Sunday Service" or the theme of the day), "date": "YYYY-MM-DD" if written else "", "items": [{"type", "title", "ref", "text", "note", "time", "minutes"}]}.';
ipcMain.handle('ai-build-schedule', async (_event, raw) => {
  const text = String(raw || '').trim().slice(0, 14000);
  if (!text) return { success: false, error: 'Paste the order of service or open the file first' };
  try {
    const r = await aiOpenAI({ kind: 'chat', body: {
      model: 'gpt-4o', temperature: 0.1, response_format: { type: 'json_object' },   // once a week, worth the better model
      messages: [{ role: 'system', content: SERVICE_ORDER_PROMPT }, { role: 'user', content: text }] } });
    if (r._status !== 200) return { success: false, error: (r.error && (r.error.message || r.error)) || `AI request failed (${r._status})`, upgradeRequired: !!r.upgradeRequired };
    const out = JSON.parse((r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) || '{}');
    const TYPES = ['song', 'bible', 'prayer', 'announcement', 'custom'];
    const items = (Array.isArray(out.items) ? out.items : []).map((it) => ({
      type: TYPES.includes(it && it.type) ? it.type : 'custom',
      title: String((it && it.title) || '').trim().slice(0, 120),
      ref: String((it && it.ref) || '').trim().slice(0, 60),
      text: String((it && it.text) || '').trim().slice(0, 2000),
      note: String((it && it.note) || '').trim().slice(0, 120),
      time: String((it && it.time) || '').trim().slice(0, 12),
      minutes: Math.max(0, Math.min(240, Math.round(Number(it && it.minutes) || 0))),
    })).filter((it) => it.title || it.ref).slice(0, 60);
    if (!items.length) return { success: false, error: 'No service items found in that text' };
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(out.date || '')) ? out.date : '';
    return { success: true, title: String(out.title || '').trim().slice(0, 80), date, items };
  } catch (e) { return { success: false, error: e.message }; }
});

// ── Strong moments: no notes, the pastor's key statements become slides as he preaches ──
// The app spots the cue words ("three ways to…", "first…", "write this down", a line said twice);
// the AI decides if it really is a point to remember and words the slide in the pastor's words.
// Strong moments, second net: every ~40 s of preaching the AI reads the stretch just preached and
// picks out what belongs on screen even when no trigger phrase was said ("What is in thanksgiving",
// "The secret to being outstanding in life is understanding").
ipcMain.handle('ai-moment-scan', async (_event, d) => {
  const recent = String((d && d.recent) || '').slice(-2600);
  const shown = (Array.isArray(d && d.shown) ? d.shown : []).slice(-12).map((s) => '- ' + String(s).slice(0, 140)).join('\n');
  const list = d && d.list ? `\nA list is already on screen: "${String(d.list.heading).slice(0, 80)}" with ${(d.list.items || []).map((x) => `"${String(x).slice(0, 80)}"`).join(', ') || 'no items yet'}.` : '';
  try {
    const r = await aiOpenAI({ kind: 'chat', body: {
      model: 'gpt-4o-mini', temperature: 0.1, response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You run the projector for a church while the pastor preaches. Below is what he said in roughly the last minute (live speech-to-text, so fix obvious slips). '
          + 'Your job: every time he says something that would bless or teach the congregation, it goes on screen, so they can see it and write it down. '
          + 'That includes any teaching truth, principle, promise, revelation, instruction, warning, declaration or memorable line, however he phrases it, and any teaching heading or question he is answering ("What is in thanksgiving", "Why we praise"). '
          + 'Pick the ONE best new thing from what he just said:\n'
          + '- "list": a teaching heading or question he is answering in parts, with the parts he has given so far. The heading keeps his own words ("What is in thanksgiving", not a reworded title). Each part is one of his answers as a short statement, never a question.\n'
          + '- "statement": one teaching line ("Thanksgiving triggers a reminder in God of what remains for Him to do", "The secret to being outstanding in life is understanding").\n'
          + 'If a list is already on screen and he just gave its next part, return that list with the new part added. '
          + 'show is false only when he said nothing of teaching value: worship singing, prayer, greetings, announcements, jokes, filler ("can I get an amen"), only story details, or only things already on screen. '
          + 'Use the pastor\'s own words, cleaned into a short slide line. Never invent. '
          + 'Return JSON: {"show": true|false, "type": "list"|"statement", "heading": list title, at most 7 words, "items": the parts said so far (each at most 12 words, may be empty), "label": for a statement a 1-3 word label like "Key truth", "text": the statement, at most 16 words}' },
        { role: 'user', content: `Already on screen today:\n${shown || '(nothing yet)'}${list}\n\nThe last minute of the sermon:\n${recent}` },
      ] } });
    if (r._status !== 200) return { show: false, error: (r.error && (r.error.message || r.error)) || r._status };
    return JSON.parse(r.choices[0].message.content);
  } catch (e) { return { show: false, error: e.message }; }
});

ipcMain.handle('ai-moment', async (_event, d) => {
  const kind = ['list', 'item', 'emphasis', 'repeat'].includes(d && d.kind) ? d.kind : 'emphasis';
  const ctx = String((d && d.context) || '').slice(-1500), latest = String((d && d.latest) || '').slice(-600);
  const shape = kind === 'list'
    ? '{"show": true|false, "heading": the list as a short slide title, at most 7 words, with the number if the pastor said one (e.g. "3 Ways to Wait on God"), "item": the first item if the pastor already said it (at most 12 words), else ""}'
    : kind === 'item'
      ? '{"show": true|false, "text": this item of the list as a short slide line, at most 12 words, in the pastor\'s words}'
      : '{"show": true|false, "label": a 1-3 word label such as "Key truth" or "Remember this", "text": the statement as one clean slide line, at most 16 words, in the pastor\'s own words}';
  try {
    const r = await aiOpenAI({ kind: 'chat', body: {
      model: 'gpt-4o-mini', temperature: 0.1, response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You run the projector for a church while the pastor preaches, and you put up the lines he wants the congregation to remember. '
          + 'You are given the last few sentences (live speech-to-text, so fix obvious slips) and why they were flagged. '
          + 'Show it only if it is a real teaching point, list, key truth or memorable line the pastor is stressing. '
          + 'Do NOT show stories, jokes, announcements, prayers, greetings, questions to the audience, filler ("can I get an amen"), or a half-finished thought. When unsure, show is false. '
          + 'Never invent words the pastor did not say. Return JSON: ' + shape },
        { role: 'user', content: `Flagged because: ${kind}${d && d.heading ? ` (the list so far: "${String(d.heading).slice(0, 80)}")` : ''}\n\nRecent sermon:\n${ctx}\n\nLatest:\n${latest}` },
      ] } });
    if (r._status !== 200) return { show: false, error: (r.error && (r.error.message || r.error)) || r._status };
    return JSON.parse(r.choices[0].message.content);
  } catch (e) { return { show: false, error: e.message }; }
});

// Live Mode: the church's own phrases that run a command ("church, next one" -> next verse)
ipcMain.handle('get-pastor-phrases', () => store.get('pastorPhrases', []));
ipcMain.handle('set-pastor-phrases', (_event, list) => {
  const ok = ['next', 'prev', 'show', 'skip', 'clear', 'logo'];
  const clean = (Array.isArray(list) ? list : [])
    .map((p) => ({ phrase: String((p && p.phrase) || '').trim().slice(0, 60), action: String((p && p.action) || '') }))
    .filter((p) => p.phrase && ok.includes(p.action)).slice(0, 40);
  store.set('pastorPhrases', clean);
  return clean;
});

ipcMain.on('set-box-layout', (_event, layout) => {
  broadcastToDisplays('set-box-layout', layout || null);
});

ipcMain.on('clear-screen', () => {
  console.log('🧹 Clear display');
  remoteShown = null;
  screenNow(null);
  if (remoteVideo) { remoteVideo = null; if (controlWindow && !controlWindow.isDestroyed()) controlWindow.webContents.send('video-state', { stopped: true }); }
  broadcastToDisplays('clear-display', null);
});

ipcMain.handle('go-live', () => {
  if (displayWindows.length === 0) return { success: false, error: 'No display screens configured and enabled' };
  showAllDisplayWindows();
  return { success: true, screens: displayWindows.length };
});

ipcMain.handle('end-live', () => {
  hideAllDisplayWindows();
});

// ============================================
// SONGS HANDLERS
// ============================================

// Get all songs
ipcMain.handle('get-songs', async () => {
  try {
    const { data: songs, error } = await supabase
      .from('songs')
      .select('*')
      .eq('church_id', currentChurch?.id || null)
      .order('title', { ascending: true });

    if (error) throw error;
    return { success: true, songs: songs || [] };
  } catch (error) {
    console.error('Error getting songs:', error);
    return { success: false, error: error.message, songs: [] };
  }
});

// Save song
ipcMain.handle('save-song', async (event, song) => {
  try {
    if (song.id) {
      const { data, error } = await supabase
        .from('songs')
        .update({
          title: song.title,
          author: song.author,
          sections: song.sections,
          updated_at: new Date().toISOString()
        })
        .eq('id', song.id)
        .eq('church_id', currentChurch?.id || null)
        .select()
        .single();
      if (error) throw error;
      return { success: true, song: data };
    } else {
      const { data, error } = await supabase
        .from('songs')
        .insert([{
          title: song.title,
          author: song.author,
          sections: song.sections,
          church_id: currentChurch?.id || null
        }])
        .select()
        .single();
      if (error) throw error;
      return { success: true, song: data };
    }
  } catch (error) {
    console.error('Error saving song:', error);
    return { success: false, error: error.message };
  }
});

// Delete song
ipcMain.handle('delete-song', async (event, songId) => {
  try {
    const { error } = await supabase
      .from('songs')
      .delete()
      .eq('id', songId)
      .eq('church_id', currentChurch?.id || null);
    if (error) throw error;
    return { success: true };
  } catch (error) {
    console.error('Error deleting song:', error);
    return { success: false, error: error.message };
  }
});

// Display lyrics
ipcMain.on('display-lyrics', (event, lyricsData) => {
  remoteShown = { ref: lyricsData.title || 'Song', text: String(lyricsData.lyrics || '').trim().slice(0, 240) };
  screenNow({ kind: lyricsData.badgeType === 'prayer' ? 'prayer' : 'song', ref: lyricsData.title || '', text: String(lyricsData.lyrics || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ') });
  console.log('📺 Displaying lyrics:', lyricsData.title);
  broadcastToDisplays('show-lyrics', lyricsData);
  broadcastToDisplays('item-went-live', { startedAt: Date.now() }, 'confidence');
  trackEvent('song_displayed', { title: lyricsData.title, author: lyricsData.author });
});


// App ready
app.whenReady().then(async () => {
  console.log('✅ Electron app ready!');
  console.log('🖼️ App icon path:', appIcon);

  // Set macOS dock icon explicitly — dock.setIcon requires PNG, not .icns
  // Wrapped in try-catch so any icon error cannot prevent Supabase from initializing
  try {
    if (process.platform === 'darwin' && app.dock) {
      app.dock.setIcon(path.join(__dirname, '..', 'assets', 'logo.png'));
      console.log('✅ Dock icon set');
    }
  } catch (e) {
    console.warn('⚠️ Could not set dock icon:', e.message);
  }

  createSplashWindow();
  initializeSupabase();
  initNDI();

  const [isAuthenticated] = await Promise.all([
    checkAuth(),
    new Promise(resolve => setTimeout(resolve, 1800))
  ]);

  if (splashWindow) splashWindow.close();

  if (isAuthenticated) {
    createWelcomeBackWindow(currentChurch, createAppWindows);
  } else {
    createAuthWindow('signin');
  }
});

app.on('window-all-closed', () => {
  console.log('🛑 All windows closed');
  app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    checkAuth().then(isAuth => {
      if (isAuth) {
        createWelcomeBackWindow(currentChurch, createAppWindows);
      } else {
        createAuthWindow('signin');
      }
    });
  }
});

// ============================================
// THEMES HANDLERS (Add to main.js)
// ============================================

// Get all themes
ipcMain.handle('get-themes', async () => {
  try {
    const { data: themes, error } = await supabase
      .from('themes')
      .select('*')
      .eq('church_id', currentChurch?.id || null)
      .order('name', { ascending: true });

    if (error) throw error;
    return { success: true, themes: themes || [] };
  } catch (error) {
    console.error('Error getting themes:', error);
    return { success: false, error: error.message, themes: [] };
  }
});

// Save theme (create or update)
ipcMain.handle('save-theme', async (event, theme) => {
  try {
    if (theme.id) {
      // Update existing
      const { data, error } = await supabase
        .from('themes')
        .update({
          name: theme.name,
          type: theme.type,
          background_url: theme.background_url,
          text_color: theme.text_color,
          title_color: theme.title_color,
          font_size: theme.font_size,
          overlay_opacity: theme.overlay_opacity
        })
        .eq('id', theme.id)
        .eq('church_id', currentChurch?.id || null)
        .select()
        .single();

      if (error) throw error;
      return { success: true, theme: data };
    } else {
      // Create new
      const { data, error } = await supabase
        .from('themes')
        .insert([{
          name: theme.name,
          type: theme.type,
          background_url: theme.background_url,
          text_color: theme.text_color,
          title_color: theme.title_color,
          font_size: theme.font_size,
          overlay_opacity: theme.overlay_opacity,
          church_id: currentChurch?.id || null
        }])
        .select()
        .single();

      if (error) throw error;
      return { success: true, theme: data };
    }
  } catch (error) {
    console.error('Error saving theme:', error);
    return { success: false, error: error.message };
  }
});

// Delete theme
ipcMain.handle('delete-theme', async (event, themeId) => {
  try {
    const { error } = await supabase
      .from('themes')
      .delete()
      .eq('id', themeId)
      .eq('church_id', currentChurch?.id || null);

    if (error) throw error;
    return { success: true };
  } catch (error) {
    console.error('Error deleting theme:', error);
    return { success: false, error: error.message };
  }
});

// ─── Motion (video) theme backgrounds ────────────────────────────────────────────────────────
// Videos are too big for the cloud theme row, so the file is copied into the app's own folder and
// the theme stores a short reference ('motion:<file>') in background_url. The reference only resolves
// on the computer that holds the file; elsewhere the theme falls back to a plain dark background.
const MOTION_DIR = () => path.join(app.getPath('userData'), 'theme-videos');
const MOTION_MAX_BYTES = 80 * 1024 * 1024;

function motionRefToUrl(ref) {
  if (typeof ref !== 'string' || !ref.startsWith('motion:')) return null;
  const file = path.join(MOTION_DIR(), path.basename(ref.slice(7)));
  return fs.existsSync(file) ? require('url').pathToFileURL(file).href : null;
}

ipcMain.handle('pick-theme-video', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Choose a short looping video',
    properties: ['openFile'],
    filters: [{ name: 'Video', extensions: ['mp4', 'm4v', 'webm', 'mov'] }]
  });
  if (canceled || !filePaths[0]) return { success: false, canceled: true };
  const src = filePaths[0];
  const size = fs.statSync(src).size;
  if (size > MOTION_MAX_BYTES) {
    return { success: false, error: `That video is ${Math.round(size / 1048576)} MB. Pick one under ${MOTION_MAX_BYTES / 1048576} MB (a 10 to 30 second loop is plenty).` };
  }
  fs.mkdirSync(MOTION_DIR(), { recursive: true });
  const safe = path.basename(src).replace(/[^\w.\-]+/g, '_');
  const name = `${Date.now()}-${safe}`;
  fs.copyFileSync(src, path.join(MOTION_DIR(), name));
  const ref = `motion:${name}`;
  return { success: true, ref, url: motionRefToUrl(ref) };
});

ipcMain.handle('resolve-theme-motion', (_event, ref) => motionRefToUrl(ref));

// Apply theme to display window
ipcMain.on('apply-theme', (event, themeData) => {
  console.log('🎨 Applying theme:', themeData);
  broadcastToDisplays('apply-theme', themeData);
});

// ============================================
// BACKGROUNDS HANDLERS
// ============================================

ipcMain.handle('get-backgrounds', async () => {
  try {
    const { data, error } = await supabase
      .from('backgrounds')
      .select('*')
      .eq('church_id', currentChurch?.id || null)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return { success: true, backgrounds: data || [] };
  } catch (error) {
    console.error('Error getting backgrounds:', error);
    return { success: false, error: error.message, backgrounds: [] };
  }
});

ipcMain.handle('save-background', async (event, bg) => {
  try {
    const { data, error } = await supabase
      .from('backgrounds')
      .insert([{ ...bg, church_id: currentChurch?.id || null }])
      .select()
      .single();

    if (error) throw error;
    return { success: true, background: data };
  } catch (error) {
    console.error('Error saving background:', error);
    return { success: false, error: error.message };
  }
});

// ============================================
// PICTURE FOLDERS: the Backgrounds tab shows every picture in the folders the church turns on in
// Settings (Pictures / Desktop / Downloads / any folder they add), and keeps up as files are added.
// The pictures stay where they are; nothing is copied or uploaded unless someone makes one the logo.
// ============================================
const PICTURE_FILE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const MAX_FOLDER_PICTURES = 1500;

function pictureFolderChoices() {
  const on = store.get('pictureFolders.builtIn', {});
  return [
    { id: 'pictures', label: 'Pictures', path: app.getPath('pictures') },
    { id: 'desktop', label: 'Desktop', path: app.getPath('desktop') },
    { id: 'downloads', label: 'Downloads', path: app.getPath('downloads') },
  ].map((c) => ({ ...c, on: !!on[c.id] }));
}

function customPictureFolders() {
  return store.get('pictureFolders.custom', []).filter((p) => typeof p === 'string');
}

function activePictureFolders() {
  const builtIn = pictureFolderChoices().filter((c) => c.on).map((c) => ({ label: c.label, path: c.path }));
  const custom = customPictureFolders().map((p) => ({ label: path.basename(p), path: p }));
  const seen = new Set();
  return [...builtIn, ...custom].filter((f) => !seen.has(f.path) && seen.add(f.path));
}

// The folder itself plus one level of subfolders ("Downloads/Easter 2026"), skipping hidden
// folders and app bundles -- deep enough for how people actually file pictures, shallow enough
// that turning on Desktop doesn't walk an entire project tree.
async function scanPictureFolder(folder, out, depth = 0) {
  let entries;
  try { entries = await fs.promises.readdir(folder.path, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (out.length >= MAX_FOLDER_PICTURES) return;
    if (e.name.startsWith('.')) continue;
    const full = path.join(folder.path, e.name);
    if (e.isDirectory()) {
      if (depth < 1 && !/\.(app|photoslibrary|bundle)$/i.test(e.name) && e.name !== 'node_modules') {
        await scanPictureFolder({ label: folder.label, path: full }, out, depth + 1);
      }
    } else if (PICTURE_FILE.test(e.name)) {
      try {
        const st = await fs.promises.stat(full);
        if (st.size < 8 * 1024) continue;   // icons and thumbnails, not backgrounds
        out.push({
          path: full, name: e.name.replace(/\.[^.]+$/, ''), folder: folder.label,
          mtime: st.mtimeMs, url: require('url').pathToFileURL(full).href,
        });
      } catch {}
    }
  }
}

ipcMain.handle('picture-folders-get', () => ({
  choices: pictureFolderChoices(),
  custom: customPictureFolders().map((p) => ({ path: p, label: path.basename(p) })),
}));

ipcMain.handle('picture-folders-set', (_e, id, on) => {
  store.set(`pictureFolders.builtIn.${id}`, !!on);
  watchPictureFolders();
  return true;
});

ipcMain.handle('picture-folders-add', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(controlWindow, {
    title: 'Choose a folder of pictures',
    properties: ['openDirectory'],
  });
  if (canceled || !filePaths.length) return false;
  const custom = customPictureFolders();
  if (!custom.includes(filePaths[0])) store.set('pictureFolders.custom', [...custom, filePaths[0]]);
  watchPictureFolders();
  return true;
});

ipcMain.handle('picture-folders-remove', (_e, folderPath) => {
  store.set('pictureFolders.custom', customPictureFolders().filter((p) => p !== folderPath));
  watchPictureFolders();
  return true;
});

ipcMain.handle('picture-folders-scan', async () => {
  const pictures = [];
  for (const folder of activePictureFolders()) await scanPictureFolder(folder, pictures);
  pictures.sort((a, b) => b.mtime - a.mtime);
  return { folders: activePictureFolders().map((f) => f.label), pictures, capped: pictures.length >= MAX_FOLDER_PICTURES };
});

// Small thumbnails for the grid (a folder of 12-megapixel photos would otherwise load every
// full-size file into the window at once).
const pictureThumbCache = new Map();
ipcMain.handle('picture-thumb', async (_e, filePath) => {
  if (pictureThumbCache.has(filePath)) return pictureThumbCache.get(filePath);
  let url = null;
  try {
    const { nativeImage } = require('electron');
    let img;
    try { img = await nativeImage.createThumbnailFromPath(filePath, { width: 360, height: 220 }); }
    catch { img = nativeImage.createFromPath(filePath); if (!img.isEmpty()) img = img.resize({ width: 360 }); }
    if (img && !img.isEmpty()) url = img.toDataURL();
  } catch {}
  if (pictureThumbCache.size > 3000) pictureThumbCache.clear();
  pictureThumbCache.set(filePath, url);
  return url;
});

// "Set as logo" on a folder picture: the logo has to survive the file being moved or deleted (and
// follow the church's account), so it is saved into the backgrounds library like an upload,
// scaled to at most 1920 wide.
ipcMain.handle('picture-to-library', async (_e, filePath) => {
  try {
    const { nativeImage } = require('electron');
    let img = nativeImage.createFromPath(filePath);
    if (img.isEmpty()) throw new Error('That picture could not be read');
    if (img.getSize().width > 1920) img = img.resize({ width: 1920, quality: 'best' });
    const image_url = `data:image/jpeg;base64,${img.toJPEG(88).toString('base64')}`;
    const { data, error } = await supabase
      .from('backgrounds')
      .insert([{ name: path.basename(filePath).replace(/\.[^.]+$/, ''), image_url, is_logo: false, church_id: currentChurch?.id || null }])
      .select()
      .single();
    if (error) throw error;
    return { success: true, background: data };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// New pictures saved into a watched folder show up without pressing anything.
let pictureWatchers = [];
let pictureChangeTimer = null;
function watchPictureFolders() {
  pictureWatchers.forEach((w) => { try { w.close(); } catch {} });
  pictureWatchers = [];
  for (const folder of activePictureFolders()) {
    try {
      const w = fs.watch(folder.path, { recursive: process.platform !== 'linux' }, (_type, name) => {
        if (name && !PICTURE_FILE.test(String(name))) return;
        clearTimeout(pictureChangeTimer);
        pictureChangeTimer = setTimeout(() => {
          if (controlWindow && !controlWindow.isDestroyed()) controlWindow.webContents.send('picture-folders-changed');
        }, 1200);
      });
      w.on('error', () => {});
      pictureWatchers.push(w);
    } catch {}
  }
}
app.whenReady().then(() => setTimeout(watchPictureFolders, 3000));

ipcMain.handle('set-logo-background', async (event, bgId) => {
  try {
    const churchId = currentChurch?.id || null;
    await supabase.from('backgrounds').update({ is_logo: false }).eq('is_logo', true).eq('church_id', churchId);
    const { error } = await supabase.from('backgrounds').update({ is_logo: true }).eq('id', bgId).eq('church_id', churchId);
    if (error) throw error;
    return { success: true };
  } catch (error) {
    console.error('Error setting logo:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('delete-background', async (event, bgId) => {
  try {
    const { error } = await supabase.from('backgrounds').delete().eq('id', bgId).eq('church_id', currentChurch?.id || null);
    if (error) throw error;
    return { success: true };
  } catch (error) {
    console.error('Error deleting background:', error);
    return { success: false, error: error.message };
  }
});

// ─── SLIDE DECKS HANDLERS ───────────────────────────────────────────────────
// Library list — full rows (matches the "songs"/select('*') convention) so cards can
// render a real thumbnail of each deck's first page, not just a placeholder icon.
ipcMain.handle('get-slide-decks', async () => {
  try {
    const { data, error } = await supabase
      .from('slide_decks')
      .select('*')
      .eq('church_id', currentChurch?.id || null)
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return { success: true, decks: data || [] };
  } catch (error) {
    console.error('Error getting slide decks:', error);
    return { success: false, error: error.message, decks: [] };
  }
});

// Full row (including pages) — used to open the editor or resolve a deck for Schedule
ipcMain.handle('get-slide-deck', async (event, deckId) => {
  try {
    const { data, error } = await supabase
      .from('slide_decks')
      .select('*')
      .eq('id', deckId)
      .eq('church_id', currentChurch?.id || null)
      .single();
    if (error) throw error;
    return { success: true, deck: data };
  } catch (error) {
    console.error('Error getting slide deck:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('save-slide-deck', async (event, deck) => {
  try {
    if (deck.id) {
      const { data, error } = await supabase
        .from('slide_decks')
        .update({
          title: deck.title,
          pages: deck.pages,
          page_w: deck.page_w,
          page_h: deck.page_h,
          theme: deck.theme || 'modern',
          updated_at: new Date().toISOString()
        })
        .eq('id', deck.id)
        .eq('church_id', currentChurch?.id || null)
        .select()
        .single();
      if (error) throw error;
      return { success: true, deck: data };
    } else {
      const gate = isFeatureAllowed('slideDeckCreate');
      if (!gate.allowed) return gate;
      const { data, error } = await supabase
        .from('slide_decks')
        .insert([{
          title: deck.title,
          pages: deck.pages,
          page_w: deck.page_w || 1920,
          page_h: deck.page_h || 1080,
          theme: deck.theme || 'modern',
          church_id: currentChurch?.id || null
        }])
        .select()
        .single();
      if (error) throw error;
      return { success: true, deck: data };
    }
  } catch (error) {
    console.error('Error saving slide deck:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('delete-slide-deck', async (event, deckId) => {
  try {
    const { error } = await supabase.from('slide_decks').delete().eq('id', deckId).eq('church_id', currentChurch?.id || null);
    if (error) throw error;
    return { success: true };
  } catch (error) {
    console.error('Error deleting slide deck:', error);
    return { success: false, error: error.message };
  }
});

// Live-display a single deck page on the projector (fire-and-forget, same convention as display-pptx-slide)
ipcMain.on('display-slide-deck-page', (_event, page) => {
  console.log('🎬 Displaying slide deck page:', page?.id);
  broadcastToDisplays('show-slide-deck-page', page);
  broadcastToDisplays('item-went-live', { startedAt: Date.now() }, 'confidence');
});

ipcMain.on('start-countdown', (event, seconds) => {
  // Only show the schedule countdown on screens that have the timer enabled
  for (const { window: win, config } of displayWindows) {
    if (!win || win.isDestroyed()) continue;
    if (config.show_timer === false) continue;
    win.webContents.send('start-countdown', seconds);
  }
});

ipcMain.on('stop-countdown', () => {
  broadcastToDisplays('stop-countdown', null);
});

ipcMain.on('display-background', (event, imageUrl) => {
  console.log('🖼️ Displaying background on projector');
  broadcastToDisplays('show-background', imageUrl);
  broadcastToDisplays('item-went-live', { startedAt: Date.now() }, 'confidence');
});

ipcMain.on('display-pptx-slide', (_event, slide) => {
  broadcastToDisplays('show-pptx-slide', slide);
  broadcastToDisplays('item-went-live', { startedAt: Date.now() }, 'confidence');
  trackEvent('slide_displayed', { title: slide.text?.slice(0, 60) || 'PPTX slide' });
});

ipcMain.on('display-prayer-combined', (_event, data) => {
  console.log('🙏 Displaying prayer combined on projector');
  broadcastToDisplays('show-prayer-combined', data);
  broadcastToDisplays('item-went-live', { startedAt: Date.now() }, 'confidence');
  trackEvent('prayer_displayed', { title: data.title });
});

ipcMain.on('update-font-size', (_event, size) => {
  broadcastToDisplays('update-font-size', size);
});

ipcMain.on('update-text-stroke', (_event, px) => {
  broadcastToDisplays('update-text-stroke', px);
});

ipcMain.on('set-song-title-visibility', (_event, visible) => {
  broadcastToDisplays('set-song-title-visibility', visible);
});

// ============================================
// PLAN GATING (Free vs Pro/Studio)
// ============================================
// Main process is the real enforcement boundary — this app runs with nodeIntegration:true
// and no contextIsolation, so any renderer-side check alone would be trivially bypassable
// via devtools. Renderer-side checks elsewhere are UX polish only, never the actual gate.
const FEATURE_PLAN = {
  pptxImport: 'paid',
  slideDeckCreate: 'paid',
  liveModeAI: 'paid',
  sermonNotesAI: 'paid',
  weeklyTeachingAI: 'paid',
};

// Owner / admin override — the church owner gets every paid feature regardless of plan.
// Keyed off the churches.is_admin flag, with an email allowlist fallback so it works even
// before that flag is set in the database.
const OWNER_EMAILS = ['oghenemine2007@outlook.com'];
function isOwner() {
  if (currentChurch && currentChurch.is_admin === true) return true;
  const email = (currentUser?.email || '').toLowerCase();
  return OWNER_EMAILS.includes(email);
}

function isFeatureAllowed(featureKey) {
  if (FEATURE_PLAN[featureKey] !== 'paid') return { allowed: true };
  if (isOwner()) return { allowed: true };
  const plan = (currentChurch?.plan || 'free').toLowerCase();
  if (plan === 'pro' || plan === 'studio') return { allowed: true };
  return { success: false, allowed: false, error: 'This feature requires a Pro or Studio plan.', upgradeRequired: true, feature: featureKey };
}

// Free-tier projector watermark -- a visible (not subtle) reminder on every
// display output, same idea as Loom/Canva's free-tier watermark. Owner and
// paid churches never see it.
function isFreePlanChurch() {
  if (isOwner()) return false;
  const plan = (currentChurch?.plan || 'free').toLowerCase();
  return plan !== 'pro' && plan !== 'studio';
}

async function checkScheduleQuota() {
  if (isOwner()) return { allowed: true };
  if ((currentChurch?.plan || 'free').toLowerCase() !== 'free') return { allowed: true };
  try {
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    const { count, error } = await supabase
      .from('schedules')
      .select('id', { count: 'exact', head: true })
      .eq('church_id', currentChurch?.id || null)
      .gte('created_at', start.toISOString());
    if (error) throw error;
    if ((count || 0) >= 2) {
      return { success: false, allowed: false, error: 'Free plan is limited to 2 schedules per month. Upgrade to Pro for unlimited schedules.', upgradeRequired: true, feature: 'scheduleCreate' };
    }
    return { allowed: true };
  } catch (err) {
    console.error('Schedule quota check failed, allowing (fail-open):', err.message);
    return { allowed: true };
  }
}

// ============================================
// SCHEDULE HANDLERS
// ============================================

ipcMain.handle('get-schedules', async () => {
  try {
    const { data, error } = await supabase
      .from('schedules')
      .select('*')
      .eq('church_id', currentChurch?.id || null)
      .order('service_date', { ascending: false });
    if (error) throw error;
    return { success: true, schedules: data || [] };
  } catch (error) {
    return { success: false, error: error.message, schedules: [] };
  }
});

ipcMain.handle('create-schedule', async (event, schedule) => {
  try {
    const gate = await checkScheduleQuota();
    if (!gate.allowed) return gate;
    const { data, error } = await supabase
      .from('schedules')
      .insert([{ title: schedule.title, service_date: schedule.service_date, service_type: schedule.service_type, church_id: currentChurch?.id || null }])
      .select()
      .single();
    if (error) throw error;
    return { success: true, schedule: data };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('update-schedule', async (event, schedule) => {
  try {
    const { data, error } = await supabase
      .from('schedules')
      .update({ title: schedule.title, service_date: schedule.service_date, service_type: schedule.service_type })
      .eq('id', schedule.id)
      .eq('church_id', currentChurch?.id || null)
      .select()
      .single();
    if (error) throw error;
    return { success: true, schedule: data };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// The theme a whole service wears ({ themeId, on }), kept on this computer per schedule
const validScheduleKey = (id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
ipcMain.handle('get-service-theme', (event, scheduleId) => {
  if (!validScheduleKey(scheduleId)) return null;
  return store.get(`serviceThemes.${scheduleId}`, null);
});
ipcMain.handle('set-service-theme', (event, scheduleId, value) => {
  if (!validScheduleKey(scheduleId)) return false;
  if (value && value.themeId) store.set(`serviceThemes.${scheduleId}`, { themeId: String(value.themeId), on: value.on !== false });
  else store.delete(`serviceThemes.${scheduleId}`);
  return true;
});

ipcMain.handle('delete-schedule', async (event, scheduleId) => {
  try {
    // Confirm this church actually owns the schedule before cascading the
    // schedule_items delete -- schedule_items has no church_id of its own
    // to scope by, so an unscoped items-delete-first order could destroy
    // another church's items if scheduleId didn't belong to this church.
    const { data: owned, error: ownErr } = await supabase
      .from('schedules')
      .select('id')
      .eq('id', scheduleId)
      .eq('church_id', currentChurch?.id || null)
      .single();
    if (ownErr || !owned) throw new Error('Schedule not found');
    await supabase.from('schedule_items').delete().eq('schedule_id', scheduleId);
    const { error } = await supabase.from('schedules').delete().eq('id', scheduleId);
    if (error) throw error;
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-schedule-items', async (event, scheduleId) => {
  try {
    const { data, error } = await supabase
      .from('schedule_items')
      .select('*')
      .eq('schedule_id', scheduleId)
      .order('position', { ascending: true });
    if (error) throw error;
    return { success: true, items: data || [] };
  } catch (error) {
    return { success: false, error: error.message, items: [] };
  }
});

ipcMain.handle('save-schedule-item', async (event, item) => {
  try {
    if (item.id) {
      const { data, error } = await supabase
        .from('schedule_items')
        .update({
          title: item.title, type: item.type, content: item.content,
          timestamp_label: item.timestamp_label, notes: item.notes, position: item.position
        })
        .eq('id', item.id)
        .select()
        .single();
      if (error) throw error;
      return { success: true, item: data };
    } else {
      const { data, error } = await supabase
        .from('schedule_items')
        .insert([{
          schedule_id: item.schedule_id, title: item.title, type: item.type,
          content: item.content, timestamp_label: item.timestamp_label,
          notes: item.notes || '', position: item.position
        }])
        .select()
        .single();
      if (error) throw error;
      return { success: true, item: data };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('delete-schedule-item', async (event, itemId) => {
  try {
    const { error } = await supabase.from('schedule_items').delete().eq('id', itemId);
    if (error) throw error;
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('reorder-schedule-items', async (event, items) => {
  try {
    await Promise.all(
      items.map(item => supabase.from('schedule_items').update({ position: item.position }).eq('id', item.id))
    );
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// ============================================
// AI HANDLERS
// ============================================

// ============================================
// VIDEO PLAYBACK (local files on the projector)
// ============================================
// One screen plays with sound (the first "clean" congregation screen, else the first screen); every
// other screen plays the same file muted so mirrored/overflow rooms don't echo. That screen also
// reports playback position back, which the operator window and the phone remote display.
function videoSoundWindow() {
  // Stage/confidence screens use stage.html, which cannot play video, so they never get the sound
  const live = displayWindows.filter(({ window: w, config }) => w && !w.isDestroyed() && config.content_profile !== 'confidence');
  const pick = live.find(({ config }) => config.content_profile === 'clean' && !config.ndi_enabled) || live.find(({ config }) => config.content_profile === 'clean') || live[0];
  return pick ? pick.window : null;
}

ipcMain.handle('pick-videos', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(controlWindow, {
    title: 'Choose videos',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Videos', extensions: ['mp4', 'm4v', 'mov', 'webm'] }],
  });
  if (canceled) return [];
  return filePaths.map((p) => ({ path: p, name: path.basename(p).replace(/\.[^.]+$/, '') }));
});

// ProPresenter song import: pick .pro / .pro6 / .proBundle files and read their lyrics.
// The renderer saves each returned song through the normal save-song path.
ipcMain.handle('pick-propresenter-songs', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(controlWindow, {
    title: 'Import ProPresenter songs',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'ProPresenter songs', extensions: ['pro', 'pro6', 'pro7', 'proBundle'] }],
  });
  if (canceled || !filePaths.length) return { songs: [], errors: [], canceled: true };
  const { parseProPresenterFile } = require('./proPresenterImport');
  const songs = [], errors = [];
  for (const fp of filePaths) {
    try { songs.push(...await parseProPresenterFile(fs.readFileSync(fp), path.basename(fp))); }
    catch (e) { errors.push(`${path.basename(fp)}: ${e.message}`); }
  }
  return { songs, errors, canceled: false };
});

ipcMain.handle('display-video', (_event, { path: filePath, name, loop, volume }) => {
  if (displayWindows.length === 0) return { success: false, error: 'No display screens configured and enabled. Press Go Live first.' };
  if (!filePath || !fs.existsSync(filePath)) return { success: false, error: 'That video file was not found. It may have been moved or deleted.' };
  const sound = videoSoundWindow();
  const url = require('url').pathToFileURL(filePath).href;
  for (const { window: win } of displayWindows) {
    if (!win || win.isDestroyed()) continue;
    win.webContents.send('show-video', { url, loop: !!loop, volume: typeof volume === 'number' ? volume : 1, muted: win !== sound, reporter: win === sound });
  }
  remoteVideo = { name: name || 'Video', playing: true, time: 0, duration: 0 };
  remoteShown = { ref: '\uD83C\uDFAC ' + remoteVideo.name, text: 'Video' };
  screenNow({ kind: 'video', ref: remoteVideo.name, text: '' });
  broadcastToDisplays('item-went-live', { startedAt: Date.now() }, 'confidence');
  trackEvent('video_displayed', {});
  return { success: true };
});

// Operator/phone controls. Volume and mute only ever apply to the screen with sound.
ipcMain.on('video-control', (_event, c) => {
  const sound = videoSoundWindow();
  for (const { window: win } of displayWindows) {
    if (!win || win.isDestroyed()) continue;
    if ((c.action === 'volume' || c.action === 'mute') && win !== sound) continue;
    win.webContents.send('video-control', { ...c, audible: win === sound });
  }
});

ipcMain.on('video-state', (_event, state) => {
  if (remoteVideo && !state.error) remoteVideo = { ...remoteVideo, playing: !!state.playing && !state.ended, time: state.time, duration: state.duration };
  if (controlWindow && !controlWindow.isDestroyed()) controlWindow.webContents.send('video-state', state);
});

// ---- Phone Remote (Studio plan): phone page on the church Wi-Fi sends commands to the control window ----
const remoteRelay = require('./remoteRelay');
let remoteReqId = 0;
const remotePending = new Map();

function remoteCommand(cmd) {
  return new Promise((resolve) => {
    if (!controlWindow || controlWindow.isDestroyed()) return resolve({ success: false, error: 'Studio is not open' });
    const id = ++remoteReqId;
    const timer = setTimeout(() => { remotePending.delete(id); resolve({ success: false, error: 'Studio did not respond' }); }, 8000);
    remotePending.set(id, (result) => { clearTimeout(timer); resolve(result); });
    controlWindow.webContents.send('remote-command', { id, ...cmd });
  });
}

ipcMain.on('remote-reply', (_e, { id, result }) => {
  const done = remotePending.get(id);
  if (done) { remotePending.delete(id); done(result || { success: true }); }
});

ipcMain.handle('remote-start', async () => {
  try {
    const info = await remoteRelay.start({
      post: adminPost,
      baseUrl: adminBaseUrl(),
      onCommand: remoteCommand,
      getState: () => ({ ...(remoteShown || {}), live: remoteLive, video: remoteVideo }),
      wantHold: () => !!(remoteLive && remoteLive.phone),
    });
    return { success: true, ...info };
  } catch (e) {
    return { success: false, error: e.message, upgradeRequired: !!e.upgradeRequired };
  }
});

ipcMain.handle('remote-stop', async () => {
  await remoteRelay.stop();
  return { success: true };
});

app.on('before-quit', () => { remoteRelay.stop(); });

// Studio plan: sermon library. The admin server checks the church and plan; the app just relays.
ipcMain.handle('sermons-call', async (_event, payload) => {
  try {
    const r = await adminPost('/api/sermons', payload);
    if (r._status < 200 || r._status >= 300) {
      return { success: false, error: r.error || `Request failed (${r._status})`, upgradeRequired: !!r.upgradeRequired };
    }
    return { success: true, sermons: r.sermons, sermon: r.sermon };
  } catch (e) {
    return { success: false, error: 'Could not reach the server. Check your internet connection.' };
  }
});

// Studio plan: turn a finished service (live transcript + scriptures shown) into a recap
ipcMain.handle('generate-service-recap', async (_event, data) => {
  try {
    const plan = (currentChurch?.plan || 'free').toLowerCase();
    if (!isOwner() && plan !== 'studio') {
      return { success: false, error: 'Service recaps are part of the Studio plan.', upgradeRequired: true };
    }
    const transcript = String(data?.transcript || '').slice(-60000);
    if (transcript.trim().length < 200) {
      return { success: false, error: 'Not enough was heard yet. Start listening during the service, then generate the recap afterwards.' };
    }
    const verses = Array.isArray(data?.verses) ? data.verses.slice(0, 60) : [];
    const prompt = `You are helping a church media team. Below is an automatic transcript of a church service (it may contain recognition errors, especially names and accents) and the list of Bible verses that were shown on screen.

Write a recap a pastor's team could send to the congregation. Be faithful to the transcript, do not invent things that were not said, and keep a warm, plain tone.

Pay special attention to the questions the message raises or answers: anything shaped like \"What does this mean?\", \"What is...\", \"Why...\", \"How to...\", \"How can I...\" or \"How do we...\". For each one, put the question in questionsAnswered and list the points the speaker gave as the answer. Include 3-6 questions when the message supports it, and leave the list empty only if the speaker truly raised no questions.

Return only JSON (no markdown) with this exact shape:
{
  "title": "A short title for the message",
  "summary": "A comprehensive summary of 5-7 paragraphs (roughly 400-600 words) separated by blank lines, following the message from start to finish: the opening and context, the main argument, each major point in order with the reasoning given for it, how each scripture was used, any stories or illustrations told, and how it closed. Stay faithful to what was actually said",
  "keyPoints": ["6-8 key points, each one or two full sentences that capture the idea and the reasoning, in the order they were made"],
  "mainScriptures": ["References the message was mainly built on"],
  "questionsAnswered": [
    { "question": "A question the message raised or answered, phrased the way the speaker or a listener would ask it", "points": ["Each separate point, step or reason the message gave in answer, in order, as its own item (never combine several points into one sentence)"] }
  ],
  "illustrations": ["Any stories, examples or illustrations the speaker used, one sentence each (leave empty if there were none)"],
  "applications": ["3-5 practical things the congregation can do this week based on the message"],
  "takeHome": "One sentence the congregation can take home",
  "shareText": "A short, friendly message (under 600 characters) for the church WhatsApp or email recapping the service"
}

Scriptures shown on screen: ${verses.length ? verses.join('; ') : 'none recorded'}

Transcript:
${transcript}`;
    const aiResult = await aiOpenAI({
      kind: 'chat',
      body: {
        model: 'gpt-4o-mini',
        max_tokens: 4500,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }]
      }
    });
    if (aiResult._status !== 200) {
      if (aiResult.upgradeRequired) return { success: false, error: aiResult.error, upgradeRequired: true };
      return { success: false, error: aiResult.error?.message || aiResult.error || 'AI request failed' };
    }
    const recap = JSON.parse(aiResult.choices[0].message.content);
    return { success: true, recap };
  } catch (error) {
    console.error('Error generating service recap:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('generate-sermon-notes', async (_event, data) => {
  try {
    const gate = isFeatureAllowed('sermonNotesAI');
    if (!gate.allowed) return gate;

    const prompt = `You are a sermon preparation assistant for a Christian church. Generate comprehensive sermon notes based on the following input.

Input: ${data.input}
Type: ${data.type} (scripture reference or topic)
Style: ${data.style || 'evangelical'}

Return a JSON object with this exact structure (no markdown, just raw JSON):
{
  "title": "Sermon title",
  "scripture": "Main scripture reference",
  "scriptureText": "The actual verse text (KJV)",
  "theme": "One sentence theme",
  "points": [
    {
      "number": 1,
      "heading": "Point heading",
      "content": "2-3 sentences expanding on this point",
      "supportingVerse": "Book Chapter:Verse",
      "supportingVerseText": "The verse text (KJV)",
      "illustration": "A brief real-world illustration or story prompt"
    }
  ],
  "closingPrayer": "A 2-3 sentence closing prayer",
  "callToAction": "One sentence call to action for the congregation"
}

Generate 3-5 points. Make it practical, scripture-grounded, and suitable for a modern evangelical church service.`;

    const result = await aiAnthropic({
      model: 'claude-opus-4-5',
      max_tokens: 2000,
      messages: [{ role: 'user', content: prompt }]
    });
    if (result._status !== 200) {
      if (result.upgradeRequired) return { success: false, error: result.error, upgradeRequired: true };
      return { success: false, error: result.error?.message || result.error || 'Claude API error' };
    }

    const responseText = result.content[0].text;
    const cleaned = responseText.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    return { success: true, notes: parsed };
  } catch (error) {
    console.error('Error generating sermon notes:', error);
    return { success: false, error: error.message };
  }
});

// ── Live (streaming) transcription for Live Mode ──
// Words arrive as the pastor speaks instead of after a recorded chunk is uploaded. Installed apps
// get a short-lived token from the admin server (the OpenAI key never ships); a dev checkout with
// a local key mints one directly so the feature can be exercised without the server route.
async function getRealtimeToken() {
  const gate = isFeatureAllowed('liveModeAI');
  if (!gate.allowed) {
    const err = new Error(gate.error || 'AI features require a Pro or Studio plan.');
    err.upgradeRequired = true;
    throw err;
  }
  const devKey = !app.isPackaged && process.env.OPENAI_API_KEY;
  if (devKey) {
    const res = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devKey}` },
      body: JSON.stringify({ session: { type: 'transcription', audio: { input: { format: { type: 'audio/pcm', rate: 24000 }, transcription: { model: 'gpt-live-transcribe', languages: ['en'] } } } } })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.value) throw new Error((data.error && data.error.message) || `Realtime token request failed (${res.status})`);
    return data.value;
  }
  const r = await adminPost('/api/ai/realtime-token', {});
  if (r._status === 403 && r.upgradeRequired) {
    const err = new Error(r.error || 'AI features require a Pro or Studio plan.');
    err.upgradeRequired = true;
    throw err;
  }
  if (r._status < 200 || r._status >= 300 || !r.value) throw new Error(r.error || `Realtime token request failed (${r._status})`);
  return r.value;
}
require('./liveStream').registerLiveStreamIpc({ ipcMain, getWindow: () => controlWindow, getToken: getRealtimeToken });

ipcMain.handle('transcribe-audio', async (_event, audioBuffer) => {
  try {
    const gate = isFeatureAllowed('liveModeAI');
    if (!gate.allowed) return gate;

    const audioBase64 = Buffer.from(audioBuffer).toString('base64');
    const result = await aiOpenAI({
      kind: 'transcribe',
      audioBase64,
      mime: 'audio/webm',
      fields: {
        language: 'en',
        response_format: 'verbose_json',
        'timestamp_granularities[]': 'word',
        prompt: 'Genesis Exodus Leviticus Numbers Deuteronomy Joshua Judges Ruth Samuel Kings Chronicles Ezra Nehemiah Esther Job Psalms Proverbs Ecclesiastes Isaiah Jeremiah Lamentations Ezekiel Daniel Hosea Joel Amos Obadiah Jonah Micah Nahum Habakkuk Zephaniah Haggai Zechariah Malachi Matthew Mark Luke John Acts Romans Corinthians Galatians Ephesians Philippians Colossians Thessalonians Timothy Titus Philemon Hebrews James Peter John Jude Revelation chapter verse',
      },
    });
    if (result._status !== 200) {
      if (result.upgradeRequired) return { success: false, error: result.error, upgradeRequired: true };
      return { success: false, error: result.error?.message || result.error || 'Whisper API error' };
    }

    const hallucinations = [
      /thanks for watching[.!]?/gi, /please subscribe[.!]?/gi,
      /like and subscribe[.!]?/gi, /don'?t forget to subscribe[.!]?/gi,
      /subscribe[.!]?/gi, /see you next time[.!]?/gi,
      /bye[- ]?bye[.!]?/gi, /thank you for watching[.!]?/gi,
      /\[music\]/gi, /\[applause\]/gi, /\[laughter\]/gi
    ];
    let text = result.text;
    for (const h of hallucinations) text = text.replace(h, '').trim();
    if (!text) return { success: true, text: '', words: [] };
    // Word-level timestamps (seconds, relative to chunk start) for the operator read-along
    const words = Array.isArray(result.words)
      ? result.words.map(w => ({ word: w.word, start: w.start, end: w.end }))
      : [];
    return { success: true, text, words };
  } catch (error) {
    console.error('Whisper transcription error:', error);
    return { success: false, error: error.message };
  }
});

// Fetch verse only — renderer decides whether to display (used by Live Mode voice detection)
ipcMain.handle('ai-fetch-and-display-passive', async (_event, reference, translation) => {
  try {
    const verse = await fetchVerseInTranslation(reference, translation);
    if (!verse) return { success: false, error: 'Not found' };
    return { success: true, verse };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Public-domain translations served free by bible-api.com, no key needed.
const FREE_BIBLE_TRANSLATIONS = new Set(['kjv', 'asv', 'web', 'webbe', 'ylt', 'darby', 'bbe', 'oeb-us', 'oeb-cw']);

// Common spoken/typed names Live Mode's voice detection may hear for a translation switch,
// normalized to the codes this app actually supports (the free set above, plus esv/nlt). Loose
// enough to survive GPT's own paraphrasing ("the English Standard Version" / "english standard")
// without false-matching unrelated text, since this only ever runs on the short
// "TRANSLATION:<name>" string GPT itself already extracted, not raw transcript.
const TRANSLATION_ALIASES = {
  kjv: 'kjv', 'king james': 'kjv',
  asv: 'asv', 'american standard': 'asv',
  web: 'web', 'world english bible': 'web',
  webbe: 'webbe', 'world english bible british edition': 'webbe', 'british world english bible': 'webbe',
  ylt: 'ylt', "young's literal": 'ylt', 'youngs literal': 'ylt',
  darby: 'darby',
  bsb: 'bsb', 'berean standard': 'bsb', berean: 'bsb',
  bbe: 'bbe', 'basic english': 'bbe', 'bible in basic english': 'bbe',
  'oeb-us': 'oeb-us', 'open english bible': 'oeb-us', 'open english bible us': 'oeb-us',
  'oeb-cw': 'oeb-cw', 'open english bible commonwealth': 'oeb-cw',
  esv: 'esv', 'english standard': 'esv',
  nlt: 'nlt', 'new living': 'nlt',
  rv1909: 'rv1909', 'reina valera': 'rv1909', 'reina valera 1909': 'rv1909', spanish: 'rv1909',
  lsg: 'lsg', 'louis segond': 'lsg', french: 'lsg',
  bpm: 'bpm', portuguese: 'bpm', 'biblia portuguesa': 'bpm',
  yor: 'yor', yoruba: 'yor', 'yoruba bible': 'yor',
  ibo: 'ibo', igbo: 'ibo', 'igbo bible': 'ibo',
  hau: 'hau', hausa: 'hau', 'hausa bible': 'hau',
};

// Versions the app can't ship (copyright) but a church can import from its own files in
// Settings > Bibles. A spoken name resolves to one of these only if it has been imported.
const IMPORTABLE_ALIASES = {
  niv: 'niv', 'new international': 'niv',
  nkjv: 'nkjv', 'new king james': 'nkjv',
  amp: 'amp', amplified: 'amp', ampc: 'ampc', 'amplified classic': 'ampc',
  msg: 'msg', message: 'msg',
  tpt: 'tpt', passion: 'tpt', 'passion translation': 'tpt',
  tlb: 'tlb', 'living bible': 'tlb', living: 'tlb',
  nasb: 'nasb', 'new american standard': 'nasb',
  csb: 'csb', 'christian standard': 'csb', hcsb: 'hcsb', holman: 'hcsb', 'holman christian standard': 'hcsb',
  lsb: 'lsb', 'legacy standard': 'lsb',
  rsv: 'rsv', 'revised standard': 'rsv', nrsv: 'nrsv', 'new revised standard': 'nrsv',
  gnb: 'gnb', gnt: 'gnb', 'good news': 'gnb', 'good news bible': 'gnb', 'good news translation': 'gnb',
  cev: 'cev', 'contemporary english': 'cev',
  erv: 'erv', 'easy to read': 'erv', 'easy-to-read': 'erv',
  gw: 'gw', "god's word": 'gw', 'gods word': 'gw',
  ncv: 'ncv', 'new century': 'ncv',
  net: 'net', 'net bible': 'net', 'new english translation': 'net',
  acv: 'acv',
};

function resolveTranslationCode(heard) {
  const raw = (heard || '').trim().toLowerCase();
  const stripped = raw.replace(/\bthe\b/g, '').replace(/\bversion\b|\btranslation\b|\bbible\b/g, '').replace(/\s+/g, ' ').trim();
  for (const key of [raw, stripped]) if (TRANSLATION_ALIASES[key]) return TRANSLATION_ALIASES[key];

  // An imported Bible: by its own label/code, or a well-known name for it. "Amplified" finds an
  // imported AMPC when no plain AMP was added, "NASB" finds NASB'20.
  const imported = localBible.listImported();
  const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const direct = imported.find((b) => [squash(raw), squash(stripped)].includes(squash(b.label)) || [raw, stripped].includes(b.code));
  if (direct) return direct.code;
  const known = IMPORTABLE_ALIASES[raw] || IMPORTABLE_ALIASES[stripped];
  if (!known) return null;
  const hit = imported.find((b) => b.code === known) || imported.find((b) => b.code.startsWith(known))
    || (known === 'gnb' && imported.find((b) => b.code.startsWith('gnt')));
  return hit ? hit.code : null;
}

// Neither the ESV nor NLT API returns per-verse JSON for a whole chapter --
// both hand back one blob of text/HTML with verse numbers embedded inline,
// so every verse-boundary token (a bare number) and the text run following it
// get paired up here. `tokens` alternates [junk-before-first-number, num,
// text, num, text, ...] -- found via the first pure-digit token rather than
// assumed to start at index 0/1, since leading headings/whitespace vary.
function pairVerseNumbersAndText(tokens) {
  const startIdx = tokens.findIndex((t) => /^\d+$/.test(t.trim()));
  const verses = [];
  if (startIdx === -1) return verses;
  for (let i = startIdx; i < tokens.length - 1; i += 2) {
    const num = parseInt(tokens[i].trim(), 10);
    const text = tokens[i + 1].replace(/\s+/g, ' ').trim();
    if (!isNaN(num) && text) verses.push({ verse: num, text });
  }
  return verses;
}

// Every caller in this app builds queries in bible-api.com's own style --
// "Book Chapter", "Book Chapter:Verse", "Book Chapter:Verse-Verse" -- so
// that's the one format fetchEsvPassage/fetchNltPassage accept too; each
// converts internally to whatever its own API actually wants.
function parseBookChapterVerse(query) {
  const m = query.trim().match(/^(.*?)\s+(\d+)(?::(\d+(?:-\d+)?))?$/);
  if (!m) return { book: query.trim(), chapter: null, verseRange: null };
  return { book: m[1], chapter: parseInt(m[2], 10), verseRange: m[3] || null };
}

// ESV API (api.esv.org) -- free developer key from
// https://api.esv.org/account/create-application/, added to .env as ESV_API_KEY.
async function fetchEsvPassage(query) {
  // A local .env key only exists in a dev checkout (packaged builds exclude .env, so installed
  // apps never have one) -- everywhere else the admin server holds the key and forwards this.
  const key = process.env.ESV_API_KEY;
  let data;
  if (key) {
    const url = `https://api.esv.org/v3/passage/text/?q=${encodeURIComponent(query)}&include-verse-numbers=true&include-footnotes=false&include-headings=false&include-short-copyright=false&include-passage-references=false`;
    const res = await fetch(url, { headers: { Authorization: `Token ${key}` } });
    if (!res.ok) throw new Error(`ESV API request failed (${res.status})`);
    data = await res.json();
  } else {
    data = await adminPost('/api/bible/passage', { provider: 'esv', q: query });
    if (data._status < 200 || data._status >= 300) throw new Error(data.error || `ESV request failed (${data._status})`);
  }
  const raw = (data.passages || [])[0] || '';
  const tokens = raw.split(/\[?(\d+)\]?\s+/);
  const { book, chapter } = parseBookChapterVerse(query);
  return { reference: data.canonical || query, verses: pairVerseNumbersAndText(tokens).map((v) => ({ book_name: book, chapter, verse: v.verse, text: v.text })) };
}

// NLT API (api.nlt.to) -- free developer key from https://api.nlt.to/,
// added to .env as NLT_API_KEY. Returns an HTML fragment (no plain-text/JSON
// option); each verse number lives in a <span class="vn"> tag, used here as
// the split point before stripping the remaining markup. NLT's own ref param
// is dot-separated ("John.3.16"), so the incoming space/colon query is
// converted before the request.
// Removes a <span class="CLASS">...</span> block and everything inside it,
// correctly handling nested <span> tags (NLT footnotes nest a <span class="tn-ref">
// inside <span class="tn">) by tracking open/close depth -- a naive non-greedy
// regex would stop at the first (nested) </span> and leave footnote text behind.
function stripBalancedSpan(html, className) {
  const openTag = `<span class="${className}">`;
  let result = '';
  let i = 0;
  while (i < html.length) {
    const start = html.indexOf(openTag, i);
    if (start === -1) { result += html.slice(i); break; }
    result += html.slice(i, start);
    let depth = 1;
    let pos = start + openTag.length;
    while (depth > 0 && pos < html.length) {
      const nextOpen = html.indexOf('<span', pos);
      const nextClose = html.indexOf('</span>', pos);
      if (nextClose === -1) { pos = html.length; break; }
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        pos = nextOpen + 5;
      } else {
        depth--;
        pos = nextClose + 7;
      }
    }
    i = pos;
  }
  return result;
}

async function fetchNltPassage(query) {
  const key = process.env.NLT_API_KEY;
  const { book, chapter, verseRange } = parseBookChapterVerse(query);
  // NLT's book naming differs from bible-api.com's ("Song of Solomon") for
  // exactly one book -- confirmed by testing all 66 books against the live API.
  const nltBook = book === 'Song of Solomon' ? 'Song of Songs' : book;
  const nltRef = chapter == null ? nltBook : verseRange ? `${nltBook}.${chapter}.${verseRange}` : `${nltBook}.${chapter}`;
  // version=NLT is required -- omitting it, the API inconsistently defaults
  // some books (2 Samuel, Genesis, ...) to NTV, Tyndale's Spanish sister
  // translation, instead of English NLT. Confirmed against the live API.
  let html;
  if (key) {
    const url = `https://api.nlt.to/api/passages?ref=${encodeURIComponent(nltRef)}&version=NLT&key=${key}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`NLT API request failed (${res.status})`);
    html = await res.text();
  } else {
    // No local key (installed app) -- the admin server holds it; same version=NLT handling there.
    const r = await adminPost('/api/bible/passage', { provider: 'nlt', ref: nltRef });
    if (r._status < 200 || r._status >= 300) throw new Error(r.error || `NLT request failed (${r._status})`);
    html = r.html;
  }
  // Footnote markers/content must be removed before stripping tags, or the
  // footnote text itself (not just its wrapper tags) ends up polluting the
  // verse -- confirmed against a live response for John 3:16.
  let cleaned = html.replace(/<a class="a-tn">.*?<\/a>/g, '');
  cleaned = stripBalancedSpan(cleaned, 'tn');
  // Split on the verse-number markers themselves while they're still a distinguishable HTML
  // tag, keeping the number (capture group survives a String.split). Splitting on bare digits
  // in the flattened text instead (the previous approach) is ambiguous -- a verse that mentions
  // "40 days" would get cut there too -- and shattered every verse into one token per word
  // rather than one token per verse, since literal spaces are far more common than real
  // verse breaks. Each chunk is cleaned independently after the split.
  const cleanChunk = (s) => s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#8216;/g, "‘")
    .replace(/&#8217;/g, "’")
    .replace(/&#8220;/g, "“")
    .replace(/&#8221;/g, "”")
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = cleaned.split(/<span class="vn">(\d+)<\/span>/).map(cleanChunk);
  return { reference: query, verses: pairVerseNumbersAndText(tokens).map((v) => ({ book_name: book, chapter, verse: v.verse, text: v.text })) };
}

// Unified verse fetch for Live Mode -- always resolves to the same {reference, text, verses}
// shape regardless of which backend actually served it (free bible-api.com translation vs.
// licensed ESV/NLT), so callers (display, auto-advance, the chapter-context panel) don't need
// to know or care which translation is active.
const localBible = require('./localBible');
localBible.setUserDir(path.join(app.getPath('userData'), 'bibles'));

// Settings > Bibles: a church adds its own Bible XML files (Zefania / Beblia / OSIS-style). They're
// saved on this computer only -- see localBible.js.
ipcMain.handle('bibles-list-imported', () => localBible.listImported());
ipcMain.handle('bibles-import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(controlWindow, {
    title: 'Add Bibles from files',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Bible XML', extensions: ['xml', 'zefania', 'osis'] }],
  });
  if (canceled || !filePaths.length) return { canceled: true, added: [], skipped: [], errors: [] };
  try { return { canceled: false, ...(await localBible.importBibleFiles(filePaths)) }; }
  catch (e) { return { canceled: false, added: [], skipped: [], errors: [e.message] }; }
});
ipcMain.handle('bibles-remove', (_e, code) => localBible.removeImported(code));
ipcMain.handle('bibles-rename', (_e, code, label) => localBible.renameImported(code, label));

// Translations with somewhere to fetch from online; an imported Bible has none, so a verse it
// lacks (e.g. a partial file) goes straight to the labelled KJV fallback rather than to
// bible-api.com, which would quietly answer in KJV under the imported Bible's name.
function hasOnlineSource(trans) {
  return FREE_BIBLE_TRANSLATIONS.has(trans) || trans === 'esv' || trans === 'nlt';
}

// The bundled Bibles never need the internet (the text ships in the app), nor do ones the church
// imported. Any other translation tries its online source first and, if that fails (no Wi-Fi, bad
// key), falls back to the local KJV and says so via `fallbackTranslation`, so the operator still
// gets scripture on screen instead of an error.
async function fetchVerseInTranslation(reference, translation) {
  const trans = (translation || 'kjv').toLowerCase();
  if (localBible.has(trans)) {
    const local = localBible.lookup(reference, trans);
    if (local) return local;
  }
  if (localBible.isImported(trans) && !hasOnlineSource(trans)) {
    const local = localBible.lookup(reference, 'kjv');
    return local ? { ...local, fallbackTranslation: 'KJV' } : null;
  }
  try {
    return await fetchVerseOnline(reference, trans);
  } catch (err) {
    const local = localBible.lookup(reference, 'kjv');
    if (!local) throw err;
    return { ...local, fallbackTranslation: 'KJV' };
  }
}

async function fetchVerseOnline(reference, translation) {
  const trans = (translation || 'kjv').toLowerCase();
  if (trans === 'esv' || trans === 'nlt') {
    const fetchPassage = trans === 'esv' ? fetchEsvPassage : fetchNltPassage;
    const { reference: canonicalRef, verses } = await fetchPassage(reference);
    if (!verses.length) return null;
    return { reference: canonicalRef, text: verses.map((v) => v.text).join(' '), verses };
  }
  const safeTrans = FREE_BIBLE_TRANSLATIONS.has(trans) ? trans : 'kjv';
  const res = await fetch(`https://bible-api.com/${encodeURIComponent(reference)}?translation=${safeTrans}`);
  const data = await res.json();
  if (data.error || (!data.text && !data.verses)) return null;
  return { reference: data.reference, text: data.text, verses: data.verses };
}

// Serves the Bible tab's chapter loader (control.html loadChapter) --
// replaces its old direct bible-api.com fetch so a translation can be routed
// to whichever backend actually has it (free public-domain vs. licensed
// ESV/NLT), all normalized to the same {verses: [{book_name,chapter,verse,text}]}
// shape bible-api.com itself returns, so the renderer's mapping code didn't
// need to change per-backend. fetchEsvPassage/fetchNltPassage both accept the
// same "Book Chapter" query bible-api.com itself uses -- each converts to its
// own API's actual ref format (NLT is dot-separated) internally.
ipcMain.handle('fetch-bible-chapter', async (event, { book, chapter, translation }) => {
  if (localBible.has(translation)) {
    const own = localBible.getChapter(book, chapter, translation);
    if (own) return { success: true, verses: own };
  }
  const local = localBible.getChapter(book, chapter, 'kjv');   // offline fallback for everything else
  if (localBible.isImported(translation) && !hasOnlineSource(translation)) {
    return local ? { success: true, verses: local, fallback: 'KJV' } : { success: false, error: 'Not in this Bible' };
  }
  try {
    if (translation === 'esv' || translation === 'nlt') {
      const fetchPassage = translation === 'esv' ? fetchEsvPassage : fetchNltPassage;
      const { verses } = await fetchPassage(`${book} ${chapter}`);
      return { success: true, verses };
    }

    const trans = FREE_BIBLE_TRANSLATIONS.has(translation) ? translation : 'kjv';
    const res = await fetch(`https://bible-api.com/${encodeURIComponent(book)}+${chapter}?translation=${trans}`);
    const data = await res.json();
    if (!data.verses) throw new Error('Could not load chapter');
    return { success: true, verses: data.verses };
  } catch (error) {
    // No internet (or the source is down): the bundled KJV keeps the Bible tab usable
    if (local) return { success: true, verses: local, fallback: 'KJV' };
    return { success: false, error: error.message };
  }
});

// Serves the two single-reference search flows (prayer-linked-verse search,
// schedule Bible search) that used to fetch bible-api.com directly -- same
// ESV/NLT routing as fetch-bible-chapter, normalized to bible-api.com's own
// single-query response shape ({reference, text, verses}) so those callers'
// existing data.text / data.verses[0] handling keeps working unchanged.
ipcMain.handle('fetch-bible-passage', async (event, { query, translation }) => {
  if (localBible.has(translation)) {
    const own = localBible.lookup(query, translation);
    if (own) return { success: true, ...own };
  }
  const local = localBible.lookup(query, 'kjv');   // offline fallback for everything else
  if (localBible.isImported(translation) && !hasOnlineSource(translation)) {
    return local ? { success: true, ...local, fallback: 'KJV' } : { success: false, error: 'Not found' };
  }
  try {
    if (translation === 'esv' || translation === 'nlt') {
      const fetchPassage = translation === 'esv' ? fetchEsvPassage : fetchNltPassage;
      const { reference, verses } = await fetchPassage(query);
      if (!verses.length) return { success: false, error: 'Not found' };
      const text = verses.map((v) => v.text).join(' ');
      return { success: true, reference, text, verses };
    }

    const trans = FREE_BIBLE_TRANSLATIONS.has(translation) ? translation : 'kjv';
    const res = await fetch(`https://bible-api.com/${encodeURIComponent(query)}?translation=${trans}`);
    const data = await res.json();
    if (!data.text && !data.verses) return { success: false, error: 'Not found' };
    return { success: true, reference: data.reference, text: data.text, verses: data.verses };
  } catch (error) {
    if (local) return { success: true, ...local, fallback: 'KJV' };   // offline: bundled KJV
    return { success: false, error: error.message };
  }
});

ipcMain.handle('ai-fetch-and-display', async (event, reference) => {
  try {
    const url = `https://bible-api.com/${encodeURIComponent(reference)}?translation=kjv`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.error) return { success: false, error: data.error };

    broadcastToDisplays('show-verse', { reference: data.reference, text: data.text, translation: 'KJV' });
    trackEvent('ai_detection', { reference: data.reference });

    return { success: true, verse: data };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Semantic Bible reference detection via GPT-4o-mini
ipcMain.handle('detect-bible-reference', async (_event, data) => {
  try {
    const contextText = data.recentContext
      ? `Previous context: "${data.recentContext}"\nCurrent chunk: "${data.text}"`
      : `"${data.text}"`;

    // Everything up to the final "Transcript to analyze" line is identical on every single
    // call -- only the transcript chunk at the very end changes. Keeping that static block
    // first (instead of interpolating the transcript near the top, like this used to) lets
    // OpenAI's automatic prompt caching match the repeated prefix, cutting latency and cost on
    // every call after the first. Reordering doesn't change what the model is told, so it's not
    // a quality tradeoff -- same instructions, same examples, just the variable part moved last.
    const prompt = `You are a Bible verse detection system for a live church service. Analyze a sermon transcript chunk and identify any Bible verse being quoted, referenced, navigated to, or a request to switch Bible translation.

TRANSCRIPTION VARIATIONS TO HANDLE:
- "Nay-hum", "Nayhum", "Nahoom" = Nahum
- "Songs of Solomon", "Song of Songs", "Song of Solomon" = Song of Solomon
- "Obi-diah", "Obediah", "Obadia" = Obadiah
- "Tie-tus", "Titus" = Titus
- "Filly-pians", "Filipians", "Phillipians" = Philippians
- "Deutronomy", "Deu-teronomy" = Deuteronomy
- "Salms", "Sarms", "Psalmos" = Psalms
- "Revelations" = Revelation
- "First/Second/Third" = 1/2/3 (e.g. "First Corinthians" = 1 Corinthians)
- "chapter X verse Y", "X colon Y", "verse Y of chapter X" = Chapter:Verse format

NAVIGATION COMMANDS — if detected, return special format:
- "next verse" / "go to the next verse" → return "NAV:NEXT"
- "previous verse" / "go back" / "last verse" → return "NAV:PREV"
- "verse [number]" / "go to verse [number]" → return "NAV:VERSE:[number]"
- "chapter [number]" / "go to chapter [number]" → return "NAV:CHAPTER:[number]"

DETECTION RULES:
- Detect explicit references: "John 3:16", "Romans 8:28"
- Detect implicit quotes: "for God so loved the world", "thy faith hath made thee whole"
- Detect natural speech: "chapter three verse sixteen", "first Corinthians thirteen four"
- Only return a reference if confidence > 70%
- If multiple verses referenced, return the most prominent one

DETECTION MODE 3 — BIBLE STORY/NARRATIVE:
The preacher is retelling a Bible story in their own words. Track which specific
moment in the story is being described RIGHT NOW and return that exact verse.
Return the verse for the CURRENT MOMENT being narrated, not the start of the story.
Use STORY: prefix for all narrative detections. Confidence threshold: 80%.

OLD TESTAMENT STORIES:

Abraham & Isaac:
- "Abraham took his son Isaac up the mountain to sacrifice him" → STORY:Genesis 22:9
- "Abraham lifted the knife and the angel stopped him" → STORY:Genesis 22:12
- "God will provide a lamb, there in the bushes was a ram" → STORY:Genesis 22:13

Joseph:
- "Joseph's brothers were jealous and threw him in the pit" → STORY:Genesis 37:24
- "they sold Joseph to the Ishmaelites for twenty pieces of silver" → STORY:Genesis 37:28
- "Potiphar's wife grabbed Joseph's garment" → STORY:Genesis 39:12
- "Pharaoh had a dream about seven fat cows and seven thin cows" → STORY:Genesis 41:2
- "Joseph revealed himself to his brothers and wept" → STORY:Genesis 45:1

Moses:
- "Moses saw a burning bush that was not consumed" → STORY:Exodus 3:2
- "God told Moses to remove his sandals for holy ground" → STORY:Exodus 3:5
- "Moses stretched out his rod and the Red Sea parted" → STORY:Exodus 14:21
- "the children of Israel walked through on dry ground" → STORY:Exodus 14:22
- "Pharaoh's army was swallowed up in the sea" → STORY:Exodus 14:28
- "God gave Moses the ten commandments on Mount Sinai" → STORY:Exodus 20:1
- "Moses struck the rock and water came out" → STORY:Numbers 20:11

Joshua/Jericho:
- "the children of Israel marched around Jericho seven days" → STORY:Joshua 6:15
- "when they shouted the walls of Jericho fell flat" → STORY:Joshua 6:20
- "Rahab hid the spies and hung a scarlet thread" → STORY:Joshua 2:18

Gideon:
- "Gideon put out the fleece to test God" → STORY:Judges 6:37
- "God told Gideon the army was too big, reduced to 300" → STORY:Judges 7:7
- "Gideon's 300 men broke the pitchers and held the torches" → STORY:Judges 7:19

Samson:
- "Delilah asked Samson the secret of his strength" → STORY:Judges 16:6
- "they shaved Samson's head while he slept" → STORY:Judges 16:19
- "Samson pushed the pillars and the building collapsed" → STORY:Judges 16:30

Ruth:
- "Ruth said wherever you go I will go, your people shall be my people" → STORY:Ruth 1:16
- "Ruth gleaned in the fields of Boaz" → STORY:Ruth 2:3

Hannah:
- "Hannah wept and prayed bitterly for a child" → STORY:1 Samuel 1:10
- "Hannah made a vow if God gave her a son she would give him back" → STORY:1 Samuel 1:11
- "Eli thought Hannah was drunk but she was praying" → STORY:1 Samuel 1:13

Samuel:
- "Samuel heard a voice calling in the night and thought it was Eli" → STORY:1 Samuel 3:4
- "God told Samuel to speak for your servant hears" → STORY:1 Samuel 3:10

David & Goliath:
- "Goliath stood and challenged the armies of Israel twice a day" → STORY:1 Samuel 17:16
- "Goliath said am I a dog that you come to me with sticks" → STORY:1 Samuel 17:43
- "David said I come to you in the name of the Lord of hosts" → STORY:1 Samuel 17:45
- "David ran toward Goliath and took a stone from his bag" → STORY:1 Samuel 17:48
- "the stone sank into Goliath's forehead and he fell" → STORY:1 Samuel 17:49
- "David cut off Goliath's head with his own sword" → STORY:1 Samuel 17:51

David & Bathsheba:
- "David saw a woman bathing from the rooftop" → STORY:2 Samuel 11:2
- "David sent for Bathsheba and lay with her" → STORY:2 Samuel 11:4
- "David put Uriah at the front of the battle to die" → STORY:2 Samuel 11:15
- "Nathan told David the parable of the poor man's lamb" → STORY:2 Samuel 12:1
- "Nathan said thou art the man" → STORY:2 Samuel 12:7

Elijah:
- "Elijah challenged the prophets of Baal on Mount Carmel" → STORY:1 Kings 18:19
- "Baal's prophets cried out all day but no fire came" → STORY:1 Kings 18:26
- "Elijah repaired the altar and put water on the sacrifice" → STORY:1 Kings 18:33
- "fire fell from heaven and consumed the sacrifice and the water" → STORY:1 Kings 18:38
- "Elijah ran under the juniper tree exhausted and said it is enough" → STORY:1 Kings 19:4
- "an angel touched Elijah twice and told him to eat" → STORY:1 Kings 19:7
- "Elijah heard a still small voice" → STORY:1 Kings 19:12

Naaman:
- "Naaman was a great man but he was a leper" → STORY:2 Kings 5:1
- "the little girl told Naaman's wife about the prophet in Israel" → STORY:2 Kings 5:3
- "Elisha told Naaman to dip seven times in the Jordan" → STORY:2 Kings 5:10
- "Naaman was angry because Elisha didn't come out himself" → STORY:2 Kings 5:11
- "Naaman dipped seven times and his flesh was restored like a child" → STORY:2 Kings 5:14

Esther:
- "Esther was afraid to go before the king without being called" → STORY:Esther 4:11
- "Mordecai said who knows if you came to the kingdom for such a time as this" → STORY:Esther 4:14
- "Esther said if I perish I perish and went before the king" → STORY:Esther 4:16
- "the king held out his golden sceptre to Esther" → STORY:Esther 5:2

Job:
- "Job lost his children his wealth and his health in one day" → STORY:Job 1:13
- "Satan told God Job only serves you because you blessed him" → STORY:Job 1:9
- "Job's wife told him to curse God and die" → STORY:Job 2:9
- "Job said though he slay me yet will I trust him" → STORY:Job 13:15
- "God restored Job's fortunes double of what he had before" → STORY:Job 42:10

Daniel:
- "Shadrach Meshach and Abednego refused to bow to the golden image" → STORY:Daniel 3:12
- "they were thrown into the furnace heated seven times hotter" → STORY:Daniel 3:19
- "a fourth man appeared in the fire like the son of God" → STORY:Daniel 3:25
- "they came out of the fire without even the smell of smoke" → STORY:Daniel 3:27
- "the king made a decree that Daniel's God could not be prayed to" → STORY:Daniel 6:7
- "Daniel opened his window and prayed three times a day anyway" → STORY:Daniel 6:10
- "Daniel was thrown into the den of lions" → STORY:Daniel 6:16
- "God shut the mouths of the lions" → STORY:Daniel 6:22

Jonah:
- "God told Jonah to go to Nineveh but Jonah ran the other way" → STORY:Jonah 1:3
- "the sailors threw Jonah into the sea and the storm stopped" → STORY:Jonah 1:15
- "a great fish swallowed Jonah and he was inside three days" → STORY:Jonah 1:17
- "Jonah prayed from the belly of the fish" → STORY:Jonah 2:1
- "the fish vomited Jonah onto dry land" → STORY:Jonah 2:10
- "Nineveh repented and God spared the city" → STORY:Jonah 3:10

NEW TESTAMENT STORIES:

Birth of Jesus:
- "Mary was told by the angel Gabriel she would conceive" → STORY:Luke 1:31
- "Mary said let it be unto me according to your word" → STORY:Luke 1:38
- "there was no room for them in the inn" → STORY:Luke 2:7
- "Jesus was laid in a manger wrapped in swaddling clothes" → STORY:Luke 2:7
- "the shepherds heard the angels singing glory to God" → STORY:Luke 2:14
- "wise men followed the star to find the baby Jesus" → STORY:Matthew 2:9
- "Herod killed all the children two years and under" → STORY:Matthew 2:16

Jesus Baptism & Temptation:
- "John baptized Jesus in the Jordan and a dove descended" → STORY:Matthew 3:16
- "God said this is my beloved son in whom I am well pleased" → STORY:Matthew 3:17
- "Satan took Jesus to a high mountain and showed him all the kingdoms" → STORY:Matthew 4:8
- "Jesus said get behind me Satan thou shalt worship the Lord thy God only" → STORY:Matthew 4:10

Miracles of Jesus:
- "Jesus turned water into wine at the wedding in Cana" → STORY:John 2:9
- "Jesus fed five thousand people with five loaves and two fish" → STORY:Matthew 14:19
- "twelve baskets of fragments were left over" → STORY:Matthew 14:20
- "Peter stepped out of the boat and walked on water toward Jesus" → STORY:Matthew 14:29
- "Peter began to sink when he took his eyes off Jesus" → STORY:Matthew 14:30
- "Jesus healed ten lepers but only one came back to say thank you" → STORY:Luke 17:15
- "the one who came back was a Samaritan" → STORY:Luke 17:16
- "thy faith hath made thee whole, go thy way" → STORY:Luke 17:19
- "Jesus spit on the ground made clay and put it on the blind man's eyes" → STORY:John 9:6
- "the man was told to go wash in the pool of Siloam" → STORY:John 9:7

Lazarus:
- "Lazarus had been dead four days and Martha said Lord by now he stinketh" → STORY:John 11:39
- "Jesus wept at the tomb of Lazarus" → STORY:John 11:35
- "Jesus said I am the resurrection and the life" → STORY:John 11:25
- "Jesus cried with a loud voice Lazarus come forth" → STORY:John 11:43
- "Lazarus came out still bound with grave clothes" → STORY:John 11:44

Parables:
- "the prodigal son took his inheritance and wasted it in riotous living" → STORY:Luke 15:13
- "the prodigal son came to himself and said I will arise and go to my father" → STORY:Luke 15:18
- "when the father saw him from a great way off he ran and fell on his neck" → STORY:Luke 15:20
- "the father said bring the best robe and put a ring on his finger" → STORY:Luke 15:22
- "the good samaritan found the man beaten on the road" → STORY:Luke 10:33
- "the good samaritan poured oil and wine and took him to the inn" → STORY:Luke 10:34
- "Zacchaeus was small in stature and climbed a sycamore tree to see Jesus" → STORY:Luke 19:4
- "Jesus looked up and said Zacchaeus come down today I must stay at your house" → STORY:Luke 19:5

Woman at the Well & Woman caught in Adultery:
- "Jesus asked a Samaritan woman for water at Jacob's well" → STORY:John 4:7
- "Jesus said I will give you living water and you will never thirst again" → STORY:John 4:14
- "Jesus said go call your husband, she said I have no husband" → STORY:John 4:16
- "the Pharisees brought a woman caught in adultery to Jesus" → STORY:John 8:3
- "Jesus stooped down and wrote on the ground" → STORY:John 8:6
- "he that is without sin let him cast the first stone" → STORY:John 8:7
- "they all left one by one starting from the eldest" → STORY:John 8:9

Crucifixion & Resurrection:
- "Jesus prayed in the garden of Gethsemane sweating drops of blood" → STORY:Luke 22:44
- "Peter denied Jesus three times before the cock crowed" → STORY:Matthew 26:75
- "Pilate washed his hands and said I am innocent of this man's blood" → STORY:Matthew 27:24
- "they crucified Jesus between two thieves" → STORY:Luke 23:33
- "the thief said Lord remember me when you come into your kingdom" → STORY:Luke 23:42
- "the veil of the temple was torn from top to bottom" → STORY:Matthew 27:51
- "Mary Magdalene came to the tomb early and it was empty" → STORY:John 20:1
- "the angel said he is not here he is risen" → STORY:Matthew 28:6
- "Thomas said unless I see the nail prints I will not believe" → STORY:John 20:25
- "Jesus appeared and said reach your hand here and thrust it into my side" → STORY:John 20:27

Early Church:
- "the Holy Spirit came like a rushing mighty wind and tongues of fire" → STORY:Acts 2:2
- "they all spoke in tongues as the Spirit gave utterance" → STORY:Acts 2:4
- "Peter preached and three thousand souls were saved in one day" → STORY:Acts 2:41
- "Peter and John said silver and gold have I none but such as I have give I thee" → STORY:Acts 3:6
- "the lame man leapt up and walked and entered the temple" → STORY:Acts 3:8
- "Stephen was stoned and he saw Jesus standing at the right hand of God" → STORY:Acts 7:55
- "Saul was on his way to Damascus to persecute Christians" → STORY:Acts 9:1
- "a light from heaven blinded Saul and he fell to the ground" → STORY:Acts 9:3
- "Saul heard a voice saying why are you persecuting me" → STORY:Acts 9:4
- "Paul and Silas were beaten and put in prison with their feet in stocks" → STORY:Acts 16:23
- "at midnight Paul and Silas prayed and sang hymns" → STORY:Acts 16:25
- "suddenly there was a great earthquake and all the prison doors opened" → STORY:Acts 16:26
- "the jailer fell down trembling and said what must I do to be saved" → STORY:Acts 16:30

TRANSLATION SWITCH REQUESTS:
- If the preacher explicitly asks to hear a verse in a different Bible translation/version
  (e.g. "let's read that in the NIV", "give me the ESV", "what does the New Living Translation
  say", "switch to the Message"), return "TRANSLATION:<name as heard>" using the shortest
  common name or abbreviation (e.g. "esv", "nlt", "niv", "message", "amplified").
- Do not return this for an ordinary Scripture reading -- only when a different version is
  explicitly being requested.

Respond with ONLY one of:
- A Bible reference: "Book Chapter:Verse" (e.g. "John 3:16")
- A navigation command: "NAV:NEXT", "NAV:PREV", "NAV:VERSE:20", "NAV:CHAPTER:5"
- A narrative story: "STORY:Book Chapter:Verse" (e.g. "STORY:1 Samuel 17:45")
- A translation switch: "TRANSLATION:<name>" (e.g. "TRANSLATION:esv")
- null

Nothing else. No explanation. No punctuation after.

Transcript to analyze:
${contextText}`;

    const aiResult = await aiOpenAI({
      kind: 'chat',
      body: {
        model: 'gpt-4o-mini',
        max_tokens: 150,
        messages: [{ role: 'user', content: prompt }]
      }
    });
    if (aiResult._status !== 200) {
      if (aiResult.upgradeRequired) return { success: false, error: aiResult.error, upgradeRequired: true };
      return { success: false, error: aiResult.error?.message || aiResult.error || 'OpenAI API error' };
    }

    const rawResponse = aiResult.choices[0].message.content.trim().replace(/[.,!?;:]$/g, '');

    if (rawResponse === 'null' || !rawResponse) {
      return { success: true, reference: null };
    }

    if (rawResponse.startsWith('NAV:')) {
      return { success: true, reference: rawResponse, verse: null };
    }

    if (rawResponse.startsWith('TRANSLATION:')) {
      const heard = rawResponse.slice('TRANSLATION:'.length).trim();
      const resolved = resolveTranslationCode(heard);
      return {
        success: true,
        reference: resolved ? `TRANSLATION:${resolved}` : 'TRANSLATION:unsupported',
        verse: null,
        translationHeard: heard,
      };
    }

    const isStory = rawResponse.startsWith('STORY:');
    const cleanReference = isStory ? rawResponse.replace('STORY:', '') : rawResponse;

    const verseData = await fetchVerseInTranslation(cleanReference, data.translation);

    if (!verseData) {
      return { success: true, reference: cleanReference, verse: null, isStory };
    }

    return { success: true, reference: verseData.reference, verse: verseData, isStory };

  } catch (error) {
    console.error('Bible detection error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('ai-fetch-verse', async (_event, reference, translation) => {
  try {
    const verse = await fetchVerseInTranslation(reference, translation);
    if (!verse) return { success: false, error: 'Not found' };
    return { success: true, verse };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('send-to-display', async (_event, verseData) => {
  broadcastToDisplays('show-verse', verseData);
  return { success: true };
});

ipcMain.handle('parse-verse-reference', async (_event, reference) => {
  try {
    const match = reference.match(/^(.+?)\s+(\d+):(\d+)/);
    if (!match) return { success: false };
    return {
      success: true,
      book: match[1].trim(),
      chapter: parseInt(match[2]),
      verse: parseInt(match[3])
    };
  } catch (error) {
    return { success: false };
  }
});

// ============================================
// SETTINGS HANDLERS
// ============================================

ipcMain.handle('get-settings', async () => {
  const settings = {};
  if (currentUser) settings.email = currentUser.email;
  if (currentChurch) {
    settings.church_name = currentChurch.name;
    if (currentChurch.location) settings.location = currentChurch.location;
    if (currentChurch.size) settings.size = currentChurch.size;
  }

  try {
    const { data, error } = await supabase
      .from('church_settings')
      .select('*')
      .eq('church_id', currentChurch?.id || null)
      .limit(1)
      .single();
    if (!error && data) {
      Object.assign(settings, data);
      // auth email always wins over stored value
      if (currentUser) settings.email = currentUser.email;
    }
  } catch (e) {
    // church_settings table may not exist yet — return base user/church data
  }
  return { success: true, settings };
});

ipcMain.handle('save-settings', async (_event, updates) => {
  try {
    const churchId = currentChurch?.id || null;
    const { data: existing } = await supabase
      .from('church_settings')
      .select('id')
      .eq('church_id', churchId)
      .limit(1)
      .single();
    if (existing) {
      const { error } = await supabase
        .from('church_settings')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .eq('church_id', churchId);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('church_settings')
        .insert([{ ...updates, church_id: churchId }]);
      if (error) throw error;
    }

    // church_settings.church_name is a free-form settings field; churches.name is the
    // canonical name (what sign-in loads into currentChurch, and what the welcome-back
    // screen reads) -- keep them in sync so a rename actually takes effect everywhere.
    const newName = (updates.church_name || '').trim();
    if (newName && churchId) {
      const { error: renameError } = await supabase
        .from('churches')
        .update({ name: newName })
        .eq('id', churchId);
      if (!renameError && currentChurch) currentChurch.name = newName;
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('set-display-logo', (_event, payload) => {
  broadcastToDisplays('show-logo-watermark', payload);
});

ipcMain.handle('set-timer-position', (_event, position) => {
  broadcastToDisplays('set-timer-position', position);
});

ipcMain.handle('change-password', async (_event, newPassword) => {
  try {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// ============================================
// SCREEN CONFIG HANDLERS
// ============================================

ipcMain.handle('get-available-displays', () => {
  return getAvailableDisplays();
});

ipcMain.handle('get-screen-configs', async () => {
  // Serves the in-memory screenConfigs (loaded once at boot by loadScreenConfigs,
  // kept in sync by every save-screen-config write) rather than re-querying
  // Supabase on every tab visit -- that re-query could race a just-issued save
  // (read the row before/during its replication) and show a stale toggle state
  // even though the live display window had already reloaded with the correct,
  // newer value.
  return { success: true, configs: applyStoredTimers(screenConfigs) };
});

ipcMain.handle('save-screen-config', async (event, config) => {
  try {
    // show_timer lives in local store, not the Supabase table (avoids a schema change)
    if (config.show_timer !== undefined) {
      const timers = store.get('screenTimers', {});
      timers[config.screen_index] = config.show_timer;
      store.set('screenTimers', timers);
    }
    const { show_timer, stage_layout, ...dbConfig } = config;   // both live in the local store

    const churchId = currentChurch?.id || null;
    const { data: existing } = await supabase
      .from('screen_configs')
      .select('id')
      .eq('screen_index', dbConfig.screen_index)
      .eq('church_id', churchId)
      .single();
    if (existing) {
      await supabase.from('screen_configs').update({ ...dbConfig, updated_at: new Date().toISOString() }).eq('id', existing.id).eq('church_id', churchId);
    } else {
      await supabase.from('screen_configs').insert([{ ...dbConfig, church_id: churchId }]);
    }
    // Keep in-memory array in sync so toggle-screen / reload-screen see the latest profile
    const idx = screenConfigs.findIndex(c => c.screen_index === config.screen_index);
    if (idx !== -1) screenConfigs[idx] = { ...screenConfigs[idx], ...config };
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Close and reopen a running display window so a profile change takes effect immediately
ipcMain.on('reload-screen', async (event, { screenIndex }) => {
  const config = screenConfigs.find(c => c.screen_index === screenIndex);
  if (!config || !config.enabled) return;

  // Close existing window
  const existing = displayWindows.find(d => d.screenIndex === screenIndex);
  // Must be read before closing: with a single screen, the window being replaced is the only
  // visible one, so checking visibility after the close would always say "not live" and the
  // replacement would never be shown -- the screen vanished until End Live / Go Live again.
  const wasLive = displayWindows.some(d => d.window && !d.window.isDestroyed() && d.window.isVisible());
  if (existing && !existing.window.isDestroyed()) existing.window.close();

  // Small delay to let the closed event clean up displayWindows
  await new Promise(r => setTimeout(r, 250));

  const displays = getAvailableDisplays();
  let targetDisplay = displays.find(d => d.id === config.display_id);
  if (!targetDisplay) {
    targetDisplay = (config.screen_index === 1 && displays.length > 1)
      ? displays.find(d => !d.isPrimary) || displays[0]
      : displays[0];
  }

  const win = new BrowserWindow({
    x: targetDisplay.bounds.x, y: targetDisplay.bounds.y,
    width: targetDisplay.bounds.width, height: targetDisplay.bounds.height,
    title: 'Studio Display', backgroundColor: '#000000',
    show: false, icon: appIcon,
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });

  const rendererFile = config.content_profile === 'confidence' ? 'stage.html' : 'display.html';
  win.loadFile(path.join(__dirname, rendererFile), {
    query: {
      profile: config.content_profile,
      screenIndex: config.screen_index.toString(),
      screenName: config.screen_name,
      chroma: config.chroma_key ? '1' : '0',
      badgePosition: config.badge_position || 'top-left'
    }
  });

  win.on('closed', () => {
    displayWindows = displayWindows.filter(d => d.screenIndex !== config.screen_index);
    displayWindow = displayWindows.find(d =>
      d.config.content_profile !== 'stage' &&
      d.config.content_profile !== 'confidence' &&
      !d.config.ndi_enabled
    )?.window || null;
  });

  displayWindows.push({ window: win, config, screenIndex: config.screen_index });
  if (!displayWindow && config.content_profile !== 'stage' && config.content_profile !== 'confidence') displayWindow = win;

  // If live session is running, show immediately fullscreen
  if (wasLive) {
    win.show();
    win.setFullScreen(true);
    // See showAllDisplayWindows() -- show()/setFullScreen() grab OS focus on their own and
    // leave the operator's control window looking active but not actually focused.
    win.once('enter-full-screen', () => {
      if (controlWindow && !controlWindow.isDestroyed()) controlWindow.focus();
    });
  }
});

ipcMain.on('toggle-screen', async (event, { screenIndex, enabled }) => {
  const config = screenConfigs.find(c => c.screen_index === screenIndex);
  if (!config) return;
  config.enabled = enabled;

  if (!enabled) {
    const existing = displayWindows.find(d => d.screenIndex === screenIndex);
    if (existing && !existing.window.isDestroyed()) existing.window.close();
    return;
  }

  // Create only the single newly-enabled window (don't reload/wipe all configs)
  if (config.ndi_enabled) return;

  const displays = getAvailableDisplays();
  let targetDisplay = displays.find(d => d.id === config.display_id);
  if (!targetDisplay) {
    targetDisplay = (config.screen_index === 1 && displays.length > 1)
      ? displays.find(d => !d.isPrimary) || displays[0]
      : displays[0];
  }

  const win = new BrowserWindow({
    x: targetDisplay.bounds.x, y: targetDisplay.bounds.y,
    width: targetDisplay.bounds.width, height: targetDisplay.bounds.height,
    title: 'Studio Display', backgroundColor: '#000000',
    show: false, icon: appIcon,
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });

  const toggleRendererFile = config.content_profile === 'confidence' ? 'stage.html' : 'display.html';
  win.loadFile(path.join(__dirname, toggleRendererFile), {
    query: {
      profile: config.content_profile,
      screenIndex: config.screen_index.toString(),
      screenName: config.screen_name,
      chroma: config.chroma_key ? '1' : '0',
      badgePosition: config.badge_position || 'top-left'
    }
  });

  win.on('closed', () => {
    displayWindows = displayWindows.filter(d => d.screenIndex !== config.screen_index);
    displayWindow = displayWindows.find(d =>
      d.config.content_profile !== 'stage' &&
      d.config.content_profile !== 'confidence' &&
      !d.config.ndi_enabled
    )?.window || null;
  });

  displayWindows.push({ window: win, config, screenIndex: config.screen_index });
  if (!displayWindow && config.content_profile !== 'stage' && config.content_profile !== 'confidence') displayWindow = win;
});

ipcMain.on('reassign-screen-display', (event, { screenIndex, displayId }) => {
  const existing = displayWindows.find(d => d.screenIndex === screenIndex);
  if (!existing || existing.window.isDestroyed()) return;
  const displays = getAvailableDisplays();
  const target = displays.find(d => d.id === displayId);
  if (!target) return;
  existing.window.setFullScreen(false);
  existing.window.setBounds(target.bounds);
  existing.window.setFullScreen(true);
  // See showAllDisplayWindows() -- setFullScreen() grabs OS focus on its own and leaves the
  // operator's control window looking active but not actually focused.
  existing.window.once('enter-full-screen', () => {
    if (controlWindow && !controlWindow.isDestroyed()) controlWindow.focus();
  });
});

ipcMain.on('schedule-item-changed', (event, data) => {
  // Send next-item hint to stage, full, and confidence monitors
  for (const { window: win, config } of displayWindows) {
    if (!win || win.isDestroyed()) continue;
    if (config.content_profile === 'stage' || config.content_profile === 'full' || config.content_profile === 'confidence') {
      win.webContents.send('set-next-item', data);
    }
  }
});

// Toggle whether a screen shows the schedule countdown timer
ipcMain.on('set-screen-timer', (event, { screenIndex, showTimer }) => {
  const config = screenConfigs.find(c => c.screen_index === screenIndex);
  if (config) config.show_timer = showTimer;
  const entry = displayWindows.find(d => d.screenIndex === screenIndex);
  if (entry) {
    entry.config.show_timer = showTimer;
    // Hide the timer immediately if it was just turned off
    if (!showTimer && entry.window && !entry.window.isDestroyed()) {
      entry.window.webContents.send('stop-countdown', null);
    }
  }
});

// ============================================
// NDI HANDLERS (graceful degradation — requires NDI SDK from ndi.video)
// ============================================

let grandiose = null;
let ndiSender = null;
let ndiCaptureInterval = null;
let ndiReceiver = null;

function initNDI() {
  try {
    grandiose = require('grandiose');
    console.log('✅ NDI (grandiose) loaded successfully');
  } catch (err) {
    console.log('⚠️ NDI not available:', err.message);
    console.log('⚠️ Install NDI SDK from ndi.video, then run: npm install grandiose');
    grandiose = null;
  }
}

async function startNDIOutput(name) {
  if (!grandiose) return { success: false, error: 'NDI SDK not installed. Download free from ndi.video, then run: npm install grandiose' };
  try {
    ndiSender = await grandiose.send({ name: name || 'Studio by Scientist', clockVideo: true, clockAudio: false });
    const ndiConfig = screenConfigs.find(c => c.ndi_enabled && c.enabled);
    const targetEntry = ndiConfig
      ? displayWindows.find(d => d.screenIndex === ndiConfig.screen_index)
      : displayWindows[0];
    const targetWindow = targetEntry?.window;
    if (!targetWindow) return { success: false, error: 'No display window to capture for NDI' };
    let frameCount = 0;
    ndiCaptureInterval = setInterval(async () => {
      try {
        if (!targetWindow || targetWindow.isDestroyed()) { stopNDIOutput(); return; }
        const image = await targetWindow.webContents.capturePage();
        const size = image.getSize();
        const bgraBuffer = image.toBitmap();
        await ndiSender.video({
          xres: size.width, yres: size.height,
          frameRateN: 30000, frameRateD: 1001,
          pictureAspectRatio: size.width / size.height,
          frameFormatType: grandiose.FORMAT_TYPE_PROGRESSIVE,
          timecode: grandiose.SEND_TIMECODE_SYNTHESIZE,
          lineStrideBytes: size.width * 4,
          data: bgraBuffer
        });
        frameCount++;
        if (frameCount % 150 === 0) console.log(`📡 NDI: ${frameCount} frames sent`);
      } catch (err) {
        console.error('NDI frame error:', err.message);
      }
    }, 1000 / 30);
    console.log(`📡 NDI output started: "${name}"`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function stopNDIOutput() {
  if (ndiCaptureInterval) { clearInterval(ndiCaptureInterval); ndiCaptureInterval = null; }
  if (ndiSender) { ndiSender.destroy(); ndiSender = null; }
  console.log('📡 NDI output stopped');
}

async function findNDISources() {
  if (!grandiose) return { success: false, error: 'NDI SDK not installed', sources: [] };
  try {
    const sources = await grandiose.find({ showLocalSources: true, groups: [] });
    return { success: true, sources: sources.map(s => ({ name: s.name, urlAddress: s.urlAddress })) };
  } catch (err) {
    return { success: false, error: err.message, sources: [] };
  }
}

async function startNDIInput(sourceName) {
  if (!grandiose) return { success: false, error: 'NDI SDK not installed' };
  try {
    const sources = await grandiose.find({ showLocalSources: true });
    const source = sources.find(s => s.name === sourceName);
    if (!source) return { success: false, error: 'NDI source not found' };
    ndiReceiver = await grandiose.receive({ source, colorFormat: grandiose.COLOR_FORMAT_BGRA_RGBA });
    const pollFrames = async () => {
      if (!ndiReceiver) return;
      try {
        const frame = await ndiReceiver.video(5000);
        if (frame && controlWindow && !controlWindow.isDestroyed()) {
          const base64 = Buffer.from(frame.data).toString('base64');
          controlWindow.webContents.send('ndi-frame', { width: frame.xres, height: frame.yres, data: base64 });
        }
        setImmediate(pollFrames);
      } catch (err) {
        if (err.message !== 'Timed out') console.error('NDI receive error:', err.message);
        setImmediate(pollFrames);
      }
    };
    pollFrames();
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

ipcMain.handle('ndi-check-available', () => ({ available: !!grandiose }));
ipcMain.handle('ndi-start-output', async (event, name) => startNDIOutput(name));
ipcMain.handle('ndi-stop-output', async () => { stopNDIOutput(); return { success: true }; });
ipcMain.handle('ndi-find-sources', async () => findNDISources());
ipcMain.handle('ndi-start-input', async (event, sourceName) => startNDIInput(sourceName));

ipcMain.handle('get-shared-songs', async () => {
  try {
    const { data, error } = await supabase
      .from('shared_songs')
      .select('id, title, artist, voiced_by, language, category, lyrics, price_tier, audio_url, thumbnail_url')
      .eq('published', true)
      .order('title', { ascending: true });
    if (error) throw error;
    return { success: true, songs: data || [] };
  } catch (err) {
    return { success: false, error: err.message, songs: [] };
  }
});

// ============================================
// LIBREOFFICE → PDF → IMAGE PIPELINE (exact slide fidelity)
// ============================================

// Locate the LibreOffice "soffice" binary across platforms
function findSoffice() {
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
        'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
      ]
    : process.platform === 'darwin'
    ? [
        '/Applications/LibreOffice.app/Contents/MacOS/soffice',
        '/opt/homebrew/bin/soffice',
        '/usr/local/bin/soffice',
      ]
    : [
        '/usr/bin/soffice',
        '/usr/local/bin/soffice',
        '/opt/libreoffice/program/soffice',
        '/snap/bin/libreoffice',
      ];
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch (e) {}
  }
  // Fall back to PATH lookup
  try {
    const cmd = process.platform === 'win32' ? 'where soffice' : 'which soffice';
    const found = execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split(/\r?\n/)[0];
    if (found && fs.existsSync(found)) return found;
  } catch (e) {}
  return null;
}

// Convert a .pptx to .pdf using headless LibreOffice; returns the pdf path or null
function convertPptxToPdf(soffice, filePath, outDir) {
  return new Promise((resolve, reject) => {
    // Isolated user profile avoids "LibreOffice already running" conflicts
    // Must be a real file URL. 'file://' + a Windows path gives "file://C:\Users\..." (backslashes,
    // wrong slash count), which makes soffice misparse its own -env: args and fail with a bogus
    // "bootstrap.ini is corrupt" error even on a healthy install. pathToFileURL yields
    // "file:///C:/Users/..." on Windows and is identical to the old value on macOS/Linux.
    const profile = require('url').pathToFileURL(path.join(outDir, 'lo-profile')).href;
    execFile(
      soffice,
      ['--headless', '--norestore', `-env:UserInstallation=${profile}`,
       '--convert-to', 'pdf', '--outdir', outDir, filePath],
      { timeout: 180000 },
      (err) => {
        if (err) return reject(err);
        const pdf = path.join(outDir, path.basename(filePath, path.extname(filePath)) + '.pdf');
        resolve(fs.existsSync(pdf) ? pdf : null);
      }
    );
  });
}

// Hidden window that runs pdf.js to rasterize PDF pages to PNG data URLs
let pdfRendererWin = null;
let pdfRendererReady = null;

function ensurePdfRenderer() {
  if (pdfRendererReady) return pdfRendererReady;
  pdfRendererReady = new Promise((resolve, reject) => {
    let base = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'legacy', 'build');
    // Packaged: pdfjs is unpacked from the asar (see build.asarUnpack)
    if (app.isPackaged) base = base.replace('app.asar', 'app.asar.unpacked');
    const libUrl = 'file://' + path.join(base, 'pdf.mjs');
    const workerUrl = 'file://' + path.join(base, 'pdf.worker.mjs');
    pdfRendererWin = new BrowserWindow({
      show: false,
      // Local-only window that rasterizes PDFs; webSecurity off so pdf.js can
      // spawn its module worker from a file:// URL without origin blocking
      webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false }
    });
    pdfRendererWin.on('closed', () => { pdfRendererWin = null; pdfRendererReady = null; });
    ipcMain.once('pdf-renderer-ready', (_e, status) => {
      if (status && status.ok) resolve();
      else reject(new Error(status?.error || 'pdf renderer failed to init'));
    });
    pdfRendererWin.loadFile(path.join(__dirname, 'pdfRenderer.html'), {
      query: { lib: libUrl, worker: workerUrl }
    });
  });
  return pdfRendererReady;
}

async function renderPdfToImages(pdfPath, scale = 2.0) {
  await ensurePdfRenderer();
  return new Promise((resolve, reject) => {
    ipcMain.once('pdf-rendered', (_e, res) => {
      if (res && res.success) resolve({ images: res.images, aspect: res.aspect });
      else reject(new Error(res?.error || 'pdf render failed'));
    });
    pdfRendererWin.webContents.send('render-pdf', { pdfPath, scale });
  });
}

// Converts one .pptx file to slides (LibreOffice image path, or the raw XML
// parser as a fallback) -- factored out of the import-pptx handler so the
// live file-watcher below can re-run the exact same conversion when the
// source file changes on disk, instead of requiring a manual re-import.
// Windows only: have PowerPoint itself draw the slides (exact fonts, wrapping and layout --
// LibreOffice substitutes fonts it doesn't have, which re-wraps text, e.g. "PRAYER 1" breaking
// onto two lines). Needs desktop PowerPoint installed; anything that goes wrong returns null so
// the caller falls back to LibreOffice. A running PowerPoint is attached to, not closed.
const POWERPOINT_EXPORT_PS = `
$ErrorActionPreference = 'Stop'
$in  = $env:SBS_PPTX_IN
$out = $env:SBS_PPTX_OUT
$wasRunning = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)
$ppt = New-Object -ComObject PowerPoint.Application
$pres = $null
try {
  $pres = $ppt.Presentations.Open($in, -1, 0, 0)
  $w = [double]$pres.PageSetup.SlideWidth
  $h = [double]$pres.PageSetup.SlideHeight
  $px = 1600
  $py = [int][math]::Round($px * $h / $w)
  $pres.Export($out, 'PNG', $px, $py)
} finally {
  if ($pres) { try { $pres.Close() } catch {} }
  if (-not $wasRunning) { try { $ppt.Quit() } catch {} }
}
`;

async function convertPptxViaPowerPoint(filePath) {
  if (process.platform !== 'win32') return null;
  let tmpDir = null;
  try {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbs-ppt-com-'));
    const outDir = path.join(tmpDir, 'out');
    fs.mkdirSync(outDir);
    const ps1 = path.join(tmpDir, 'export.ps1');
    fs.writeFileSync(ps1, POWERPOINT_EXPORT_PS, 'utf8');
    await new Promise((resolve, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1],
        { timeout: 150000, windowsHide: true, env: { ...process.env, SBS_PPTX_IN: filePath, SBS_PPTX_OUT: outDir } },
        (err, _stdout, stderr) => (err ? reject(new Error((stderr || err.message).toString().trim().slice(0, 300))) : resolve())
      );
    });
    const files = fs.readdirSync(outDir)
      .map(f => ({ f, m: /^Slide(\d+)\.png$/i.exec(f) }))
      .filter(x => x.m)
      .sort((a, b) => parseInt(a.m[1], 10) - parseInt(b.m[1], 10));
    if (!files.length) return null;
    const slides = files.map((x, i) => ({
      index: i + 1,
      image: 'data:image/png;base64,' + fs.readFileSync(path.join(outDir, x.f)).toString('base64')
    }));
    // PNG header: width at byte 16, height at byte 20 (big-endian)
    const head = fs.readFileSync(path.join(outDir, files[0].f)).subarray(0, 24);
    const w = head.readUInt32BE(16), h = head.readUInt32BE(20);
    const aspect = w && h ? w / h : 16 / 9;
    return {
      success: true, mode: 'image', slides,
      filename: path.basename(filePath, path.extname(filePath)),
      slideW: Math.round(aspect * 1000), slideH: 1000
    };
  } catch (err) {
    console.error('PowerPoint export failed, falling back to LibreOffice:', err.message);
    return null;
  } finally {
    if (tmpDir) fs.rm(tmpDir, { recursive: true, force: true }, () => {});
  }
}

async function convertPptxFile(filePath) {
  const viaPowerPoint = await convertPptxViaPowerPoint(filePath);
  if (viaPowerPoint) return viaPowerPoint;

  // ── High-fidelity path: LibreOffice → PDF → PNG per slide ──
  const soffice = findSoffice();
  if (soffice) {
    let tmpDir = null;
    try {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbs-pptx-'));
      const pdf = await convertPptxToPdf(soffice, filePath, tmpDir);
      if (pdf) {
        const { images, aspect } = await renderPdfToImages(pdf, 1.5);
        if (images && images.length) {
          const slides = images.map((img, i) => ({ index: i + 1, image: img }));
          fs.rm(tmpDir, { recursive: true, force: true }, () => {});
          return {
            success: true, mode: 'image', slides,
            filename: path.basename(filePath, '.pptx'),
            slideW: Math.round(aspect * 1000), slideH: 1000
          };
        }
      }
    } catch (err) {
      console.error('LibreOffice conversion failed, falling back to parser:', err.message);
    } finally {
      if (tmpDir) fs.rm(tmpDir, { recursive: true, force: true }, () => {});
    }
  }

  // ── Fallback: parse shapes/text/images from the XML directly ──
  try {
    const JSZip = require('jszip');
    const data = fs.readFileSync(filePath);
    const zip = await JSZip.loadAsync(data);

    // Get slide dimensions from presentation.xml
    let slideW = 9144000, slideH = 6858000;
    const presFile = zip.files['ppt/presentation.xml'];
    if (presFile) {
      const presXml = await presFile.async('text');
      const szMatch = presXml.match(/p:sldSz[^/]*cx="(\d+)"[^/]*cy="(\d+)"/);
      if (szMatch) { slideW = parseInt(szMatch[1]); slideH = parseInt(szMatch[2]); }
    }

    const slideEntries = Object.keys(zip.files)
      .filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => parseInt(a.match(/(\d+)\.xml$/)[1]) - parseInt(b.match(/(\d+)\.xml$/)[1]));

    const slides = [];
    for (const slideName of slideEntries) {
      const xml = await zip.files[slideName].async('text');
      const slideNum = slideName.match(/(\d+)\.xml$/)[1];
      const relPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;

      // Load slide relationships once (maps rId -> media file) for bg + pictures
      let relXml = '';
      if (zip.files[relPath]) relXml = await zip.files[relPath].async('text');

      // Resolve an embed rId to a base64 data URL
      const resolveEmbed = async (rId) => {
        if (!relXml) return null;
        const relTarget = relXml.match(new RegExp(`Id="${rId}"[^>]+Target="([^"]+)"`));
        if (!relTarget) return null;
        const mediaPath = ('ppt/slides/' + relTarget[1]).replace(/\/[^/]+\/\.\.\//g, '/');
        if (!zip.files[mediaPath]) return null;
        const imgB64 = await zip.files[mediaPath].async('base64');
        const ext = mediaPath.split('.').pop().toLowerCase();
        return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${imgB64}`;
      };

      // Background color
      let background = '#1a1a1a';
      const bgSolid = xml.match(/<p:bg>[\s\S]*?<a:srgbClr\s+val="([A-Fa-f0-9]{6})"/);
      if (bgSolid) background = '#' + bgSolid[1];

      // Background image
      let bgImage = null;
      const bgBlip = xml.match(/<p:bg>[\s\S]*?<a:blip[^>]+r:embed="(rId\d+)"/);
      if (bgBlip) bgImage = await resolveEmbed(bgBlip[1]);

      // Extract shapes with position + styled text
      const shapes = [];
      const spMatches = xml.match(/<p:sp\b[\s\S]*?<\/p:sp>/g) || [];
      for (const spXml of spMatches) {
        const offM = spXml.match(/<a:off\s+x="(-?\d+)"\s+y="(-?\d+)"/);
        const extM = spXml.match(/<a:ext\s+cx="(\d+)"\s+cy="(\d+)"/);
        if (!offM || !extM) continue;

        const x = Math.max(0, parseInt(offM[1]) / slideW * 100);
        const y = Math.max(0, parseInt(offM[2]) / slideH * 100);
        const w = parseInt(extM[1]) / slideW * 100;
        const h = parseInt(extM[2]) / slideH * 100;

        const paragraphs = [];
        const paraMatches = spXml.match(/<a:p\b[\s\S]*?<\/a:p>/g) || [];
        for (const pXml of paraMatches) {
          const alignM = pXml.match(/<a:pPr[^>]*algn="([^"]+)"/);
          const align = alignM ? (alignM[1] === 'ctr' ? 'center' : alignM[1] === 'r' ? 'right' : 'left') : 'left';

          const runs = [];
          const runMatches = pXml.match(/<a:r\b[\s\S]*?<\/a:r>/g) || [];
          for (const rXml of runMatches) {
            const tM = rXml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/);
            if (!tM || !tM[1]) continue;
            const szM = rXml.match(/\bsz="(\d+)"/);
            const boldM = rXml.match(/<a:rPr[^>]*\bb="1"/);
            const clrM = rXml.match(/<a:srgbClr\s+val="([A-Fa-f0-9]{6})"/);
            runs.push({
              text: tM[1],
              size: szM ? parseInt(szM[1]) / 100 : 20,
              bold: !!boldM,
              color: clrM ? '#' + clrM[1] : '#ffffff'
            });
          }
          if (runs.length > 0) paragraphs.push({ align, runs });
        }
        if (paragraphs.length > 0) shapes.push({ x, y, w, h, paragraphs });
      }

      // Extract embedded pictures (<p:pic>) with position so image-based slides render
      const images = [];
      const picMatches = xml.match(/<p:pic\b[\s\S]*?<\/p:pic>/g) || [];
      for (const picXml of picMatches) {
        const embedM = picXml.match(/<a:blip[^>]+r:embed="(rId\d+)"/);
        const offM = picXml.match(/<a:off\s+x="(-?\d+)"\s+y="(-?\d+)"/);
        const extM = picXml.match(/<a:ext\s+cx="(\d+)"\s+cy="(\d+)"/);
        if (!embedM || !offM || !extM) continue;
        const src = await resolveEmbed(embedM[1]);
        if (!src) continue;
        images.push({
          x: Math.max(0, parseInt(offM[1]) / slideW * 100),
          y: Math.max(0, parseInt(offM[2]) / slideH * 100),
          w: parseInt(extM[1]) / slideW * 100,
          h: parseInt(extM[2]) / slideH * 100,
          src
        });
      }

      // Plain text fallback
      const text = shapes.flatMap(s => s.paragraphs.flatMap(p => p.runs.map(r => r.text))).join(' ').trim();
      if (shapes.length > 0 || images.length > 0 || text) {
        slides.push({ index: slides.length + 1, background, bgImage, shapes, images, text });
      }
    }

    return {
      success: true, mode: 'parsed', slides,
      filename: path.basename(filePath, '.pptx'),
      slideW, slideH,
      libreofficeMissing: !soffice
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// Watches the currently-imported .pptx for changes on disk and automatically
// re-converts + pushes fresh slides to the control window -- so fixing a
// typo in the original PowerPoint reflects in the app without a manual
// re-import, matching EasyWorship's "live dynamic updates" behavior. Only
// one file is watched at a time; importing a new one replaces the watch.
let pptxWatcher = null;
let pptxWatchDebounce = null;

function watchPptxFile(filePath) {
  if (pptxWatcher) { pptxWatcher.close(); pptxWatcher = null; }
  try {
    // Watching the file directly breaks after one save: PowerPoint/Keynote
    // (like most editors) save via write-to-temp-then-rename, not an
    // in-place write, which replaces the file's inode -- fs.watch() on the
    // original path silently stops firing after that first replace.
    // Confirmed empirically (a second atomic-replace produced no event).
    // Watching the parent directory and filtering by filename survives
    // any number of subsequent saves, since the watch isn't tied to a
    // specific inode.
    const dir = path.dirname(filePath);
    const targetName = path.basename(filePath);
    pptxWatcher = fs.watch(dir, (eventType, filename) => {
      if (filename !== targetName) return;
      // Editors fire several events per save (temp-file create + rename) --
      // debounce so we convert once, after it settles.
      clearTimeout(pptxWatchDebounce);
      pptxWatchDebounce = setTimeout(async () => {
        try {
          const result = await convertPptxFile(filePath);
          if (result.success && controlWindow && !controlWindow.isDestroyed()) {
            controlWindow.webContents.send('pptx-file-updated', result);
          }
        } catch (err) {
          console.error('Live PPTX re-convert failed:', err.message);
        }
      }, 600);
    });
  } catch (err) {
    console.error('Could not watch PPTX file for live updates:', err.message);
  }
}

ipcMain.handle('import-pptx', async () => {
  const gate = isFeatureAllowed('pptxImport');
  if (!gate.allowed) return gate;
  const dialogResult = await dialog.showOpenDialog(controlWindow, {
    title: 'Import PowerPoint File',
    filters: [{ name: 'PowerPoint', extensions: ['pptx'] }],
    properties: ['openFile']
  });
  if (dialogResult.canceled || !dialogResult.filePaths.length) return { canceled: true };

  const filePath = dialogResult.filePaths[0];
  const result = await convertPptxFile(filePath);
  if (result.success) watchPptxFile(filePath);
  return result;
});

ipcMain.handle('fetch-lyrics-gpt', async (_event, { title, artist }) => {
  console.log('[lyrics-gpt] fetching lyrics for:', title, 'by', artist);
  try {
    const data = await aiOpenAI({
      kind: 'chat',
      body: {
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'You are a lyrics assistant. When asked for song lyrics, provide the complete lyrics with section labels. Format each section with a label in square brackets like [Verse 1], [Chorus], [Bridge], [Outro]. Return ONLY the lyrics with labels — no intro text, no explanations.'
          },
          {
            role: 'user',
            content: `Provide the complete lyrics for "${title}" by ${artist}.`
          }
        ],
        max_tokens: 2000,
        temperature: 0
      }
    });
    console.log('[lyrics-gpt] proxy status:', data._status);
    if (data._status !== 200) {
      if (data.upgradeRequired) return { success: false, error: data.error, upgradeRequired: true };
      return { success: false, error: data.error?.message || data.error || 'OpenAI error' };
    }
    const lyrics = data.choices?.[0]?.message?.content?.trim() || '';
    console.log('[lyrics-gpt] got lyrics, length:', lyrics.length);
    return { success: true, lyrics };
  } catch (err) {
    console.log('[lyrics-gpt] exception:', err.message);
    return { success: false, error: err.message };
  }
});

// ─── Lower Third ───────────────────────────────────────────────────────────
ipcMain.on('show-lower-third', (_event, data) => {
  broadcastToDisplays('show-lower-third', data);
});
ipcMain.on('hide-lower-third', () => {
  broadcastToDisplays('hide-lower-third', null);
});

// ─── Monthly Teaching Document Parser ──────────────────────────────────────
ipcMain.handle('read-teaching-doc', async () => {
  const { filePaths } = await dialog.showOpenDialog({
    title: 'Open Monthly Teaching Document',
    filters: [
      { name: 'Documents', extensions: ['txt', 'docx', 'pdf'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    properties: ['openFile']
  });
  if (!filePaths || !filePaths.length) return { success: false, cancelled: true };

  const filePath = filePaths[0];
  const ext = filePath.split('.').pop().toLowerCase();

  try {
    let text = '';

    if (ext === 'txt') {
      text = fs.readFileSync(filePath, 'utf8');

    } else if (ext === 'docx') {
      // DOCX is a ZIP — extract word/document.xml via jszip
      const JSZip = require('jszip');
      const buf = fs.readFileSync(filePath);
      const zip = await JSZip.loadAsync(buf);
      const xmlFile = zip.file('word/document.xml');
      if (!xmlFile) return { success: false, error: 'Invalid DOCX file' };
      const xml = await xmlFile.async('string');
      // Strip XML tags, collapse whitespace
      text = xml
        .replace(/<w:p[ >]/g, '\n<w:p>')   // paragraph → newline
        .replace(/<[^>]+>/g, ' ')           // strip all tags
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n +/g, '\n')
        .trim();

    } else if (ext === 'pdf') {
      // Minimal PDF text extraction — grab raw text between stream markers
      const buf = fs.readFileSync(filePath);
      const raw = buf.toString('latin1');
      const matches = raw.match(/\(([^)]{2,200})\)/g) || [];
      text = matches.map(m => m.slice(1, -1).replace(/\\n/g, '\n').replace(/\\/g, '')).join(' ').replace(/\s+/g, ' ').trim();
      if (text.length < 50) return { success: false, error: 'Could not extract text from PDF. Please save as .txt or .docx instead.' };
    } else {
      return { success: false, error: 'Unsupported file type. Use .txt or .docx.' };
    }

    return { success: true, text, filename: require('path').basename(filePath) };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ─── Extract Weekly Sermon from Teaching Doc via GPT ───────────────────────
ipcMain.handle('extract-weekly-sermon', async (_event, { docText, todayDate }) => {
  const gate = isFeatureAllowed('weeklyTeachingAI');
  if (!gate.allowed) return gate;

  try {
    const data = await aiOpenAI({
      kind: 'chat',
      body: {
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: `You are a church presentation assistant. The document is a weekly teaching outline used in church services.

The structure typically looks like:
- Week header with date (e.g. "Week 2 (Sun. 17th May 2026.): Series Title – Ref")
- A section heading like "What is in the Word?" — this is the TOPIC/TITLE for that week
- Main points marked with ❖ or bullets, each with scripture references after a dash (–)
- Sub-points marked with ✓ or checkmarks, also with scriptures
- Each point may have 1-3 scripture references listed after it (e.g. "2 Pet. 1:19-21/ Luk. 1:45")

Find the section matching today's date. Return ONLY valid JSON with this exact structure:
{
  "series_title": "The full series name (e.g. Unveiling the Wonders in the Word)",
  "topic": "The section/week topic heading (e.g. What is in the Word?)",
  "week_label": "Week number and date as written in the doc",
  "intro_verse": "Introduction verse reference if present, or null",
  "pastor_name": "Pastor name if explicitly mentioned in the doc, or null",
  "points": [
    {
      "text": "The teaching point text only, no scripture",
      "scriptures": ["Primary Ref e.g. 2 Pet. 1:19-21", "Secondary Ref e.g. Luk. 1:45"],
      "is_main": true
    }
  ]
}

Rules:
- "text" = just the point text, strip the scripture references from it
- "scriptures" = array of all scripture references mentioned on that point line (split by "/" or ",")
- "is_main" = true for ❖ points, false for ✓ sub-points
- Include ALL points and sub-points — do not skip any
- Normalize scripture refs: "2 Pet. 1:19" not "2pet119"`
          },
          {
            role: 'user',
            content: `Today is ${todayDate}.\n\nDocument content:\n${docText.slice(0, 60000)}`
          }
        ],
        max_tokens: 3000,
        temperature: 0.1
      }
    });
    if (data._status !== 200) {
      if (data.upgradeRequired) return { success: false, error: data.error, upgradeRequired: true };
      return { success: false, error: data.error?.message || data.error || 'OpenAI error' };
    }
    const raw = data.choices?.[0]?.message?.content?.trim() || '';
    const jsonStr = raw.replace(/^```json?\s*/i, '').replace(/\s*```$/, '');
    const parsed = JSON.parse(jsonStr);
    return { success: true, sermon: parsed };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

console.log('🎬 Studio by Scientist starting...');