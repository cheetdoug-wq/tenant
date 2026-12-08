// Settings page. Works in the Chrome extension (chrome.storage) and the desktop app (window.buddyBridge).
(async function () {
  const PB = window.PurpleBuddy;
  const bridge = window.buddyBridge;
  if (bridge) document.body.classList.add("desktop");

  const store = bridge
    ? { get: () => bridge.loadSettings(), set: (p) => bridge.saveSettings(p) }
    : { get: () => chrome.storage.local.get(PB.DEFAULTS), set: (p) => chrome.storage.local.set(p) };

  const $ = (id) => document.getElementById(id);
  let s = { ...PB.DEFAULTS, ...(await store.get()) };

  const SWATCHES = ["#9b6bff", "#c4a8ff", "#ff8fd8", "#ff5a5a", "#ff9a3c", "#ffd84a", "#5ad17a", "#3cc8c8", "#5a9bff", "#3a3346"];
  SWATCHES.forEach((c) => {
    const b = document.createElement("button");
    b.style.background = c; b.title = c;
    b.onclick = () => { $("bodyColor").value = c; $("rainbow").checked = false; save({ bodyColor: c }); };
    $("bodySwatches").appendChild(b);
  });

  // fill the form
  for (const k of ["name", "accentColor", "eyeColor", "hat", "size", "speed", "apiKey", "model", "hotkey"]) $(k).value = s[k];
  $("sleepAfter").value = String(s.sleepAfter);
  $("bodyColor").value = s.bodyColor === "rainbow" ? "#9b6bff" : s.bodyColor;
  $("rainbow").checked = s.bodyColor === "rainbow";
  for (const k of ["walk", "speak", "showOnPages"]) $(k).checked = !!s[k];

  let savedTimer;
  let preview;
  async function save(patch) {
    Object.assign(s, patch);
    await store.set(patch);
    if (preview) preview.applySettings(patch);
    $("saved").classList.add("show");
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => $("saved").classList.remove("show"), 900);
  }

  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on("name", "change", () => save({ name: $("name").value.trim() || "Bloop" }));
  on("bodyColor", "input", () => { $("rainbow").checked = false; save({ bodyColor: $("bodyColor").value }); });
  on("rainbow", "change", () => save({ bodyColor: $("rainbow").checked ? "rainbow" : $("bodyColor").value }));
  on("accentColor", "input", () => save({ accentColor: $("accentColor").value }));
  on("eyeColor", "input", () => save({ eyeColor: $("eyeColor").value }));
  on("hat", "change", () => save({ hat: $("hat").value }));
  on("size", "input", () => save({ size: +$("size").value }));
  on("speed", "input", () => save({ speed: +$("speed").value }));
  on("sleepAfter", "change", () => save({ sleepAfter: +$("sleepAfter").value }));
  on("walk", "change", () => save({ walk: $("walk").checked }));
  on("speak", "change", () => save({ speak: $("speak").checked }));
  on("showOnPages", "change", () => save({ showOnPages: $("showOnPages").checked }));
  on("apiKey", "change", () => save({ apiKey: $("apiKey").value.trim() }));
  on("model", "change", () => save({ model: $("model").value }));
  on("hotkey", "change", () => save({ hotkey: $("hotkey").value.trim() }));
  const sc = $("shortcuts");
  if (sc) sc.onclick = (e) => { e.preventDefault(); if (window.chrome && chrome.tabs) chrome.tabs.create({ url: "chrome://extensions/shortcuts" }); };

  // live preview buddy (plays locally; its own commands don't do real actions)
  const box = $("preview");
  const host = document.createElement("div");
  Object.assign(host.style, { position: "absolute", width: PB.W + "px", height: PB.H + "px", pointerEvents: "none" });
  box.appendChild(host);
  preview = PB.create(host, {
    getArea: () => ({ x: 0, y: 0, w: box.clientWidth, h: box.clientHeight }),
    setPos: (x, y) => { host.style.left = x + "px"; host.style.top = y + "px"; },
    loadSettings: async () => ({ ...s, sleepAfter: 0 }),
    greet: false,
    startX: 20,
    run: async () => ({ text: "I'm just the preview! Try that on a real page 😄", face: "wink" }),
  });
  setTimeout(() => preview.say(`Hi, I'm ${s.name}!`, "happy", { speakIt: false }), 500);
  addEventListener("resize", () => preview.relayout());
})();
