// Purple Buddy desktop app (Windows / Mac). The buddy lives in a small see-through
// window that walks along the bottom of your screen.
const {
  app, BrowserWindow, screen, ipcMain, globalShortcut, Tray, Menu, desktopCapturer, shell, nativeImage,
} = require("electron");
const path = require("path");
const fs = require("fs");
const Anthropic = require("@anthropic-ai/sdk");

const W = 300, H = 290;
const SHARED = path.join(__dirname, "shared");
const PRELOAD = path.join(__dirname, "preload.js");
const IS_LINUX = process.platform === "linux";

if (!app.requestSingleInstanceLock()) app.quit();

let pet = null, settingsWin = null, tray = null;
let settings = {};
let registeredHotkey = null;
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");

function loadSettings() {
  try { settings = JSON.parse(fs.readFileSync(settingsFile(), "utf8")); } catch { settings = {}; }
  return settings;
}
function saveSettings(patch) {
  Object.assign(settings, patch);
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  for (const w of [pet, settingsWin]) if (w && !w.isDestroyed()) w.webContents.send("settings", patch);
  if ("hotkey" in patch) registerHotkey();
}

// ---------- windows ----------
function createPet() {
  const area = screen.getPrimaryDisplay().workArea;
  pet = new BrowserWindow({
    width: W, height: H, x: area.x + area.width - W - 40, y: area.y + area.height - H,
    transparent: true, frame: false, resizable: false, movable: false, alwaysOnTop: true, skipTaskbar: true,
    hasShadow: false, fullscreenable: false, maximizable: false, minimizable: false, backgroundColor: "#00000000",
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  pet.setAlwaysOnTop(true, "screen-saver");
  pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (!IS_LINUX) pet.setIgnoreMouseEvents(true, { forward: true });
  pet.loadFile(path.join(__dirname, "pet.html"));
  pet.on("closed", () => (pet = null));
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) return settingsWin.focus();
  settingsWin = new BrowserWindow({
    width: 1000, height: 820, title: "Customize Purple Buddy", icon: path.join(__dirname, "assets", "icon.png"),
    autoHideMenuBar: true, webPreferences: { preload: PRELOAD, contextIsolation: true },
  });
  settingsWin.loadFile(path.join(SHARED, "options.html"));
  settingsWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
  settingsWin.on("closed", () => (settingsWin = null));
}

function showPet() { if (!pet) createPet(); pet.showInactive(); }
function talk() {
  showPet();
  pet.show(); pet.focus();
  pet.webContents.send("toggle-ask");
}

function registerHotkey() {
  if (registeredHotkey) globalShortcut.unregister(registeredHotkey);
  registeredHotkey = null;
  const key = settings.hotkey || "Alt+Shift+P";
  try {
    if (globalShortcut.register(key, talk)) registeredHotkey = key;
  } catch { /* bad accelerator text */ }
  if (!registeredHotkey && key !== "Alt+Shift+P" && globalShortcut.register("Alt+Shift+P", talk)) registeredHotkey = "Alt+Shift+P";
  buildTray();
}

function buildTray() {
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "assets", process.platform === "darwin" ? "tray16.png" : "tray.png")));
    tray.setToolTip("Purple Buddy");
    tray.on("click", talk);
  }
  const login = app.getLoginItemSettings().openAtLogin;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `💬 Talk  (${registeredHotkey || "no hotkey"})`, click: talk },
    { label: "😴 Nap", click: () => pet && pet.webContents.send("do", "sleep") },
    { label: "💃 Dance", click: () => pet && pet.webContents.send("do", "dance") },
    { label: "🎨 Customize…", click: openSettings },
    { type: "separator" },
    { label: "Show buddy", click: showPet },
    { label: "Hide buddy", click: () => pet && pet.hide() },
    { label: "Start when my computer starts", type: "checkbox", checked: login, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ]));
}

// ---------- screen + Claude ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function captureScreen() {
  const d = screen.getPrimaryDisplay();
  const size = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
  const wasVisible = pet && pet.isVisible();
  if (wasVisible) { pet.setOpacity(0); await sleep(150); }
  try {
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
    const src = sources.find((s) => s.display_id === String(d.id)) || sources[0];
    if (!src || src.thumbnail.isEmpty()) {
      throw new Error(process.platform === "darwin"
        ? "I need permission! Open System Settings → Privacy & Security → Screen Recording and turn on Purple Buddy."
        : "I couldn't see the screen.");
    }
    return src.thumbnail;
  } finally {
    if (wasVisible) pet.setOpacity(1);
  }
}

function normalizeUrl(u) {
  u = u.trim().replace(/^["']|["']$/g, "");
  if (/^https?:\/\//i.test(u)) return u;
  if (!/\s/.test(u) && /\.[a-z]{2,}(\/|$)/i.test(u)) return "https://" + u;
  if (!/\s/.test(u)) return "https://www." + u.toLowerCase() + ".com";
  return "https://www.google.com/search?q=" + encodeURIComponent(u);
}

async function askClaude(system, messages) {
  if (!settings.apiKey) return { error: `I need a Claude API key for that! Type "settings" to add one 🔑` };
  const client = new Anthropic({ apiKey: settings.apiKey });
  try {
    const response = await client.beta.messages.create({
      model: settings.model || "claude-opus-5-5",
      max_tokens: 2048,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system,
      messages,
    });
    if (response.stop_reason === "refusal") return { text: "[sad] Sorry, I can't help with that one." };
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    return { text: text || "[think] …I got nothing. Try asking another way?" };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return { error: "That API key didn't work 🔑 Check it in settings." };
    if (err instanceof Anthropic.RateLimitError) return { error: "Too many questions at once! Try again in a moment." };
    if (err instanceof Anthropic.APIConnectionError) return { error: "I couldn't reach the internet 📡" };
    if (err instanceof Anthropic.APIError) return { error: /credit/i.test(err.message) ? "Your Claude account is out of credits 💸" : err.message };
    return { error: String(err && err.message || err) };
  }
}

function screenshotBlock(img) {
  const s = img.getSize();
  const small = s.width > 1568 ? img.resize({ width: 1568, quality: "good" }) : img;
  return { type: "image", source: { type: "base64", media_type: "image/jpeg", data: small.toJPEG(80).toString("base64") } };
}

async function run(action, payload = {}) {
  switch (action) {
    case "screenshot": {
      const img = await captureScreen();
      const dir = path.join(app.getPath("pictures"), "Purple Buddy");
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `screenshot-${new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19)}.png`);
      fs.writeFileSync(file, img.toPNG());
      return { text: "📸 Snap! Saved in your Pictures folder (Purple Buddy).", face: "happy" };
    }
    case "look": {
      const img = await captureScreen();
      const content = [screenshotBlock(img), { type: "text", text: `${payload.text}\n\n(This is a screenshot of my screen right now.)` }];
      return askClaude(payload.system, [...(payload.history || []), { role: "user", content }]);
    }
    case "read": {
      if (!settings.apiKey) return { error: `To read your screen out loud I need a Claude API key. Type "settings" to add one 🔑` };
      const img = await captureScreen();
      const content = [screenshotBlock(img), { type: "text", text: "Read me the main text on this screen, as it would be read out loud. Skip menus, buttons and ads. Start with [happy]." }];
      const out = await askClaude(payload.system, [{ role: "user", content }]);
      return { ...out, speak: true };
    }
    case "chat":
      return askClaude(payload.system, [...(payload.history || []), { role: "user", content: payload.text }]);
    case "open": {
      const url = normalizeUrl(payload.url);
      await shell.openExternal(url);
      return { text: `Opening ${payload.label || url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40)} 🚀`, face: "happy" };
    }
    case "settings": openSettings(); return { text: "Opening my settings ✨", face: "happy" };
    case "hide": if (pet) pet.hide(); return null;
    case "popout": return { text: `I'm already on your desktop! 😄 Press ${registeredHotkey || "my hotkey"} anytime to talk.`, face: "wink" };
  }
  return { text: "I don't know how to do that yet!", face: "think" };
}

// ---------- IPC ----------
const interactiveReasons = new Set();
ipcMain.on("area", (e) => {
  const a = screen.getPrimaryDisplay().workArea;
  e.returnValue = { x: a.x, y: a.y, w: a.width, h: a.height };
});
ipcMain.on("set-pos", (_e, x, y) => {
  if (pet && !pet.isDestroyed()) pet.setBounds({ x: Math.round(x), y: Math.round(y), width: W, height: H });
});
ipcMain.on("interactive", (_e, on, reason) => {
  if (!pet || IS_LINUX) return;
  on ? interactiveReasons.add(reason) : interactiveReasons.delete(reason);
  pet.setIgnoreMouseEvents(interactiveReasons.size === 0, { forward: true });
  if (on && reason === "ask") pet.focus();
});
ipcMain.handle("load-settings", () => loadSettings());
ipcMain.handle("save-settings", (_e, patch) => saveSettings(patch));
ipcMain.handle("run", async (_e, action, payload) => {
  try { return await run(action, payload); } catch (err) { return { error: err.message || String(err) }; }
});

// ---------- start ----------
app.on("second-instance", talk);
app.whenReady().then(() => {
  if (process.platform === "darwin" && app.dock) app.dock.hide();
  loadSettings();
  createPet();
  registerHotkey();
  screen.on("display-metrics-changed", () => pet && pet.webContents.send("relayout"));
  // eyes follow the mouse anywhere on the screen
  setInterval(() => {
    if (!pet || pet.isDestroyed() || !pet.isVisible()) return;
    const p = screen.getCursorScreenPoint(), b = pet.getBounds();
    pet.webContents.send("cursor", p.x - b.x, p.y - b.y);
  }, 120);
});
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => { /* keep running in the tray */ });
