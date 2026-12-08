/*
 * Purple Buddy core: the little pixel creature, its moods, and the chat box.
 * Shared by the Chrome extension (web pages, new tab, pop-out window)
 * and the Windows/Mac desktop app. Each one passes in an "adapter" that knows
 * how to move the buddy and how to do things (screenshots, Claude, etc).
 */
(function () {
  if (window.PurpleBuddy) return;

  const DEFAULTS = {
    name: "Bloop",
    bodyColor: "#9b6bff",
    accentColor: "#ff8fd8",
    eyeColor: "#22123d",
    hat: "none", // none | crown | bow | cap | flower | headphones
    size: 4, // pixel scale
    speed: 40, // walk speed, px per second
    walk: true,
    sleepAfter: 90, // seconds of no attention before napping (0 = never)
    speak: false, // read replies out loud
    showOnPages: true,
    apiKey: "",
    model: "claude-opus-5-5",
    hotkey: "Alt+Shift+P",
  };

  const NAMED_COLORS = {
    purple: "#9b6bff", violet: "#8f5cff", lavender: "#c4a8ff", red: "#ff5a5a",
    pink: "#ff8fd8", orange: "#ff9a3c", yellow: "#ffd84a", green: "#5ad17a",
    mint: "#7ff0c4", blue: "#5a9bff", teal: "#3cc8c8", cyan: "#5ae0ff",
    black: "#3a3346", white: "#f2f0f7", grey: "#9a96a6", gray: "#9a96a6",
    brown: "#a8724a", gold: "#e8b93c", rainbow: "rainbow",
  };

  const JOKES = [
    "Why did the computer go to the doctor? It had a virus! 🤒",
    "I tried to catch fog yesterday. Mist.",
    "Why do programmers like dark mode? Because light attracts bugs.",
    "What do you call a sleeping dinosaur? A dino-snore. Zzz…",
    "Why was the math book sad? Too many problems.",
    "I'm reading a book about anti-gravity. I can't put it down!",
    "What did the zero say to the eight? Nice belt.",
  ];

  // ---------- color helpers ----------
  function hexToRgb(h) {
    h = h.replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex([r, g, b]) {
    return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  }
  function shade(hex, amt) {
    const c = hexToRgb(hex);
    return rgbToHex(c.map((v) => (amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  }
  function hsl(h) {
    return `hsl(${h % 360},85%,68%)`;
  }
  function cssToHex(css) {
    const c = document.createElement("canvas").getContext("2d");
    c.fillStyle = css;
    return c.fillStyle; // browsers normalise to #rrggbb
  }

  // ---------- pixel art ----------
  const GW = 32, GH = 26; // logical grid

  const BODY_ROWS = { 6: [8, 23], 7: [7, 24], 18: [7, 24], 19: [8, 23] };
  for (let y = 8; y <= 17; y++) BODY_ROWS[y] = [6, 25];

  const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];

  function drawBuddy(ctx, s, st, t) {
    const S = s.size;
    ctx.clearRect(0, 0, GW * S, GH * S);
    let body = s.bodyColor;
    if (body === "rainbow") body = cssToHex(hsl(t / 20));
    const dark = shade(body, -0.28), light = shade(body, 0.35);
    const eye = s.eyeColor, accent = s.accentColor;

    ctx.save();
    if (st.facing < 0) {
      ctx.translate(GW * S, 0);
      ctx.scale(-1, 1);
    }
    const P = (x, y, w, h, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(x * S), Math.round(y * S), Math.ceil(w * S), Math.ceil(h * S));
    };

    const face = st.face;
    const sleeping = st.mode === "sleep";
    const walking = st.mode === "walk";
    const dancing = st.mode === "dance";
    const step = Math.floor(t / 160) % 2;
    let bob = 0;
    if (walking) bob = step ? -1 : 0;
    else if (dancing) bob = Math.floor(t / 200) % 2 ? -1 : 0;
    else if (sleeping) bob = Math.sin(t / 700) > 0.3 ? 1 : 0;
    if (st.squash > 0) bob += 1;
    const by = bob; // body y offset

    // feet
    let lf = 0, rf = 0;
    if (walking) { lf = step ? -1 : 0; rf = step ? 0 : -1; }
    if (dancing) { lf = Math.floor(t / 200) % 2 ? -1 : 0; rf = lf ? 0 : -1; }
    if (st.mode === "fall" || st.mode === "drag") { lf = -1; rf = -1; }
    P(9, 19 + by, 4, 3 + lf, dark);
    P(19, 19 + by, 4, 3 + rf, dark);

    // antennae (hidden under some hats)
    const hat = s.hat;
    const wob = walking || dancing ? (step ? 1 : 0) : 0;
    if (hat !== "cap" && hat !== "crown") {
      P(10 + wob, 3 + by, 1, 3, dark);
      P(21 + wob, 3 + by, 1, 3, dark);
      P(9 + wob, 1 + by, 3, 2, accent);
      P(20 + wob, 1 + by, 3, 2, accent);
    }

    // body
    for (const [y, [x0, x1]] of Object.entries(BODY_ROWS)) {
      const yy = +y;
      P(x0, yy + by, x1 - x0 + 1, 1, yy >= 18 ? dark : body);
    }
    P(6, 16 + by, 1, 2, dark); P(25, 16 + by, 1, 2, dark);
    P(9, 7 + by, 3, 1, light); P(8, 8 + by, 1, 2, light);

    // arms
    const armUp = dancing ? Math.floor(t / 200) % 2 : st.arm;
    if (armUp === 1 || st.face === "happy" && st.mode === "talk") {
      P(3, 9 + by, 2, 2, body); P(4, 11 + by, 2, 1, body);
    } else {
      P(4, 12 + by, 2, 2, body);
    }
    if (dancing && !armUp) { P(26, 9 + by, 2, 2, body); P(26, 11 + by, 2, 1, body); }
    else P(26, 12 + by, 2, 2, body);

    // blush
    ctx.globalAlpha = 0.55;
    P(8, 14 + by, 2, 1, accent); P(22, 14 + by, 2, 1, accent);
    ctx.globalAlpha = 1;

    // eyes
    const lx = st.look.x, ly = st.look.y;
    const ex1 = 11 + lx, ex2 = 19 + lx, ey = 10 + ly + by;
    const blink = st.blink && !["happy", "love", "dizzy", "sleep"].includes(face) && !sleeping;
    const f = sleeping ? "sleep" : face;
    const openEye = (x, big) => {
      if (big) { P(x - 0.5, ey - 1, 3, 4, eye); P(x - 0.5, ey - 1, 1, 1, "#ffffff"); }
      else { P(x, ey, 2, 3, eye); P(x, ey, 1, 1, "#ffffff"); }
    };
    const lineEye = (x) => P(x - 0.5, ey + 2, 3, 1, eye);
    const happyEye = (x) => { P(x - 1, ey + 2, 1, 1, eye); P(x, ey + 1, 2, 1, eye); P(x + 2, ey + 2, 1, 1, eye); };
    const xEye = (x) => { P(x - 1, ey, 1, 1, eye); P(x + 2, ey, 1, 1, eye); P(x, ey + 1, 2, 1, eye); P(x - 1, ey + 2, 1, 1, eye); P(x + 2, ey + 2, 1, 1, eye); };
    const heartEye = (x) => {
      HEART.forEach((row, ry) => row.split("").forEach((c, rx) => {
        if (c === "1") P(x - 2.5 + rx * 0.75, ey - 1 + ry * 0.75, 0.75, 0.75, "#ff3d8b");
      }));
    };

    if (blink || f === "sleep") { lineEye(ex1); lineEye(ex2); }
    else if (f === "happy") { happyEye(ex1); happyEye(ex2); }
    else if (f === "love") { heartEye(ex1 + 0.5); heartEye(ex2 + 0.5); }
    else if (f === "dizzy") { xEye(ex1); xEye(ex2); }
    else if (f === "wink") { openEye(ex1); lineEye(ex2); }
    else if (f === "surprised") { openEye(ex1, true); openEye(ex2, true); }
    else if (f === "think") { P(ex1 + 1, ey - 1, 2, 3, eye); P(ex2 + 1, ey - 1, 2, 3, eye); P(ex1 + 1, ey - 1, 1, 1, "#fff"); P(ex2 + 1, ey - 1, 1, 1, "#fff"); }
    else { openEye(ex1); openEye(ex2); }

    // brows
    if (f === "angry") { P(10, ey - 2, 1, 1, eye); P(11, ey - 1, 2, 1, eye); P(21, ey - 2, 1, 1, eye); P(19, ey - 1, 2, 1, eye); }
    if (f === "sad") { P(10, ey - 1, 2, 1, eye); P(12, ey - 2, 1, 1, eye); P(19, ey - 2, 1, 1, eye); P(20, ey - 1, 2, 1, eye); P(ex1, ey + 3, 1, 2, "#7cc8ff"); }

    // mouth
    const my = 15 + by;
    const talking = st.mode === "talk" && Math.floor(t / 120) % 2;
    if (f === "sleep") P(15.5, my, 1, 1, eye);
    else if (f === "surprised" || talking) { P(15, my - 0.5, 2, 2, eye); }
    else if (f === "happy" || f === "love") { P(14, my, 4, 1, eye); P(14.5, my + 1, 3, 1, "#ff6b9a"); }
    else if (f === "sad" || f === "angry") { P(14, my + 1, 1, 1, eye); P(15, my, 2, 1, eye); P(17, my + 1, 1, 1, eye); }
    else if (f === "think" || f === "dizzy") { P(14.5, my, 3, 1, eye); }
    else { P(14, my, 1, 1, eye); P(15, my + 1, 2, 1, eye); P(17, my, 1, 1, eye); }

    // hats
    if (hat === "crown") {
      const g = "#ffd23f", gd = "#d9a514";
      P(11, 3 + by, 10, 3, g); P(11, 1 + by, 2, 2, g); P(15, 0 + by, 2, 3, g); P(19, 1 + by, 2, 2, g);
      P(11, 5 + by, 10, 1, gd); P(15.5, 3.5 + by, 1, 1, "#ff3d8b");
    } else if (hat === "bow") {
      P(19, 4 + by, 3, 3, accent); P(23, 4 + by, 3, 3, accent); P(22, 5 + by, 1, 1, shade(accent, -0.3));
    } else if (hat === "cap") {
      const c = accent, cd = shade(accent, -0.3);
      P(9, 3 + by, 14, 3, c); P(10, 2 + by, 12, 1, c); P(22, 5 + by, 5, 1, cd); P(15, 1 + by, 2, 1, cd);
    } else if (hat === "flower") {
      const fx = 20 + wob;
      P(fx, 0 + by, 1, 1, "#fff"); P(fx + 2, 0 + by, 1, 1, "#fff"); P(fx, 2 + by, 1, 1, "#fff"); P(fx + 2, 2 + by, 1, 1, "#fff");
      P(fx + 1, 1 + by, 1, 1, "#ffd23f");
    } else if (hat === "headphones") {
      const hp = "#3a3346";
      P(8, 4 + by, 16, 1, hp); P(7, 5 + by, 1, 3, hp); P(24, 5 + by, 1, 3, hp);
      P(5, 8 + by, 3, 4, accent); P(24, 8 + by, 3, 4, accent);
    }
    ctx.restore();
  }

  // ---------- text -> intent ----------
  function parse(raw) {
    const text = raw.trim();
    const t = text.toLowerCase().replace(/[!?.]+$/, "");
    let m;
    if (/^(help|commands|what can you do)/.test(t)) return { type: "help" };
    if (/(screenshot|screen shot|take a (pic|picture|photo)|snap( a)?( pic)?|capture( the)? screen)/.test(t)) return { type: "screenshot" };
    if (/(what'?s on (my|the) (screen|page)|what is on (my|the) (screen|page)|look at (my|the|this) (screen|page)|describe (my|the|this) (screen|page)|what do you see|explain (this|my screen|the screen)|help me with (this|my screen)|(see|check) (my|the) screen)/.test(t))
      return { type: "look", text };
    if (/^(read|read (this|it|the screen|the page|aloud|to me|out loud)|read the (screen|page) (to me|out loud|aloud))$/.test(t)) return { type: "read" };
    if (/^(stop|shh+|quiet|stop (reading|talking)|be quiet|shut up)$/.test(t)) return { type: "hush" };
    if ((m = t.match(/^(?:go to|open)\s+(.+)$/))) return { type: "open", arg: text.slice(text.length - m[1].length) };
    if ((m = t.match(/^(?:search(?: for)?|google|look up)\s+(.+)$/))) return { type: "search", arg: m[1] };
    if (/^(sleep|nap|take a nap|go to sleep|good ?night|night night|gn)$/.test(t)) return { type: "sleep" };
    if (/^(wake|wake up)$/.test(t)) return { type: "wake" };
    if (/\bdance\b/.test(t)) return { type: "dance" };
    if (/\bjump\b/.test(t)) return { type: "jump" };
    if (/(pop ?out|float|always on top|stay on top)/.test(t)) return { type: "popout" };
    if ((m = t.match(/(?:turn|be|go|change (?:your )?colou?r to|make yourself|colou?r)\s+(#[0-9a-f]{3,6}|[a-z]+)$/)) && (NAMED_COLORS[m[1]] || m[1].startsWith("#")))
      return { type: "color", arg: NAMED_COLORS[m[1]] || m[1] };
    if ((m = t.match(/^(?:wear|put on)(?: a| your)?\s+(crown|bow|cap|hat|flower|headphones)$/))) return { type: "hat", arg: m[1] === "hat" ? "cap" : m[1] };
    if (/^(take off|remove) (your |the )?(hat|crown|bow|cap|flower|headphones)/.test(t)) return { type: "hat", arg: "none" };
    if ((m = text.match(/^(?:your name is|call yourself|i(?:'ll| will) call you|be called)\s+(.+)$/i))) return { type: "rename", arg: m[1].replace(/[.!?]+$/, "").slice(0, 20) };
    if (/(what time|the time|time is it)/.test(t)) return { type: "time" };
    if (/(what day|the date|today'?s date)/.test(t)) return { type: "date" };
    if ((m = t.match(/(?:timer|remind me in|set a timer for)\s+(\d+)\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hours?)/)))
      return { type: "timer", arg: +m[1] * (m[2].startsWith("h") ? 3600 : m[2].startsWith("m") ? 60 : 1), label: text };
    if (/^(my notes|show (my )?notes|notes)$/.test(t)) return { type: "notes" };
    if (/^(clear|delete) (my )?notes$/.test(t)) return { type: "clearnotes" };
    if ((m = text.match(/^(?:note|remember|write down|save note)[:\s]+(.+)$/i))) return { type: "note", arg: m[1] };
    if (/\bjoke\b/.test(t)) return { type: "joke" };
    if (/flip a coin/.test(t)) return { type: "coin" };
    if (/roll a (die|dice)/.test(t)) return { type: "dice" };
    if (/(settings|customi[sz]e|options|change your look)/.test(t)) return { type: "settings" };
    if (/^(hide|go away|bye|goodbye|see ya)$/.test(t)) return { type: "hide" };
    if ((m = t.match(/^(?:be|look|act) (happy|sad|angry|surprised|shocked|in love|dizzy|sleepy)$/)))
      return { type: "face", arg: { shocked: "surprised", "in love": "love", sleepy: "sleep" }[m[1]] || m[1] };
    if (/^(hi|hello|hey|yo|sup|hiya|howdy)( there)?( buddy)?$/.test(t)) return { type: "hello" };
    if (/(i love you|love you|you'?re (cute|adorable|the best))/.test(t)) return { type: "love" };
    return { type: "chat", text };
  }

  // ---------- the buddy ----------
  function create(host, adapter) {
    const root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    root.innerHTML = `
      <style>
        :host, .wrap { all: initial; }
        .wrap { position: absolute; inset: 0; pointer-events: none; font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; }
        .pet { position: absolute; bottom: 0; left: 50%; transform: translateX(-50%); cursor: grab; pointer-events: auto; image-rendering: pixelated; touch-action: none; }
        .pet:active { cursor: grabbing; }
        .bubble { position: absolute; left: 50%; transform: translateX(-50%); max-width: 260px; min-width: 60px; max-height: 150px; overflow-y: auto;
          background: #fff; color: #2a1f3d; border: 3px solid var(--edge); border-radius: 14px; padding: 8px 11px; font-size: 13.5px; line-height: 1.35;
          box-shadow: 0 4px 14px rgba(40,10,80,.25); pointer-events: auto; white-space: pre-wrap; word-wrap: break-word; display: none; box-sizing: border-box; width: max-content; }
        .bubble.show { display: block; animation: pop .18s ease-out; }
        .bubble::-webkit-scrollbar { width: 6px; } .bubble::-webkit-scrollbar-thumb { background: var(--edge); border-radius: 3px; }
        .bubble .x { float: right; margin: -4px -5px 0 6px; cursor: pointer; opacity: .45; font-size: 12px; }
        .bubble .x:hover { opacity: 1; }
        .bubble a { color: var(--edge); }
        .ask { position: absolute; left: 50%; transform: translateX(-50%); width: 260px; display: none; gap: 5px; pointer-events: auto; box-sizing: border-box; }
        .ask.show { display: flex; animation: pop .15s ease-out; }
        .ask input { flex: 1; min-width: 0; border: 3px solid var(--edge); border-radius: 12px; padding: 7px 10px; font-size: 14px; outline: none; background: #fff; color: #2a1f3d; font-family: inherit; }
        .ask button { border: 0; border-radius: 12px; background: var(--edge); color: #fff; font-weight: 700; padding: 0 11px; cursor: pointer; font-size: 15px; font-family: inherit; }
        .ask button.ghost { background: #fff; color: var(--edge); border: 3px solid var(--edge); padding: 0 8px; }
        .zzz { position: absolute; pointer-events: none; color: var(--edge); font-weight: 800; font-size: 15px; animation: float 2.4s linear forwards; text-shadow: 0 1px 0 #fff; }
        .heart { position: absolute; pointer-events: none; font-size: 16px; animation: float 1.6s ease-out forwards; }
        .name { position: absolute; left: 50%; transform: translateX(-50%); font-size: 11px; font-weight: 700; color: var(--edge); background: rgba(255,255,255,.85);
          border-radius: 8px; padding: 1px 7px; pointer-events: none; opacity: 0; transition: opacity .2s; white-space: nowrap; }
        .petbox:hover .name { opacity: 1; }
        @keyframes pop { from { transform: translateX(-50%) scale(.85); opacity: 0 } to { transform: translateX(-50%) scale(1); opacity: 1 } }
        @keyframes float { from { transform: translate(0,0); opacity: 1 } to { transform: translate(14px,-46px); opacity: 0 } }
      </style>
      <div class="wrap">
        <div class="bubble"><span class="x" title="close">✕</span><span class="txt"></span></div>
        <form class="ask"><input placeholder="Tell me what to do…" maxlength="2000" autocomplete="off" /><button type="submit" title="Send">➤</button></form>
        <div class="petbox"><canvas class="pet"></canvas><div class="name"></div></div>
      </div>`;

    const $ = (q) => root.querySelector(q);
    const wrap = $(".wrap"), canvas = $(".pet"), bubble = $(".bubble"), bubbleTxt = $(".txt");
    const ask = $(".ask"), input = $(".ask input"), nameTag = $(".name");
    const ctx = canvas.getContext("2d");
    const doc = host.ownerDocument || document;
    const view = doc.defaultView || window;

    const W = 300, H = 290;
    let s = { ...DEFAULTS };
    const st = {
      mode: "idle", face: "normal", facing: 1, blink: false, arm: 0, squash: 0,
      look: { x: 0, y: 0 }, x: 0, y: 0, vy: 0, targetX: null,
    };
    let lastAttention = Date.now(), modeUntil = 0, faceUntil = 0, nextBlink = 0, nextDecision = 0;
    let bubbleTimer = null, typeTimer = null, busy = false;
    let history = [];
    let dragging = null;
    const timers = [];

    function setSize() {
      canvas.width = GW * s.size;
      canvas.height = GH * s.size;
      canvas.style.width = GW * s.size + "px";
      canvas.style.height = GH * s.size + "px";
      const petH = GH * s.size;
      bubble.style.bottom = petH + 46 + "px";
      ask.style.bottom = petH + 6 + "px";
      nameTag.style.bottom = petH + 2 + "px";
      wrap.style.setProperty("--edge", s.bodyColor === "rainbow" ? "#9b6bff" : shade(s.bodyColor, -0.25));
      nameTag.textContent = s.name;
    }

    function area() { return adapter.getArea(); }
    function groundY() { const a = area(); return a.y + a.h - H; }
    function clampX(x) { const a = area(); return Math.max(a.x - (W - GW * s.size) / 2 + 4, Math.min(a.x + a.w - W + (W - GW * s.size) / 2 - 4, x)); }
    function place() { adapter.setPos(Math.round(st.x), Math.round(st.y)); }

    // ----- moods & motion -----
    function setFace(face, ms = 2500) { st.face = face; faceUntil = ms ? performance.now() + ms : 0; }
    function setMode(mode, ms = 0) { st.mode = mode; modeUntil = ms ? performance.now() + ms : 0; }
    function attention() {
      lastAttention = Date.now();
      if (st.mode === "sleep") wake();
    }
    function sleep() {
      bubbleHide(); closeAsk();
      setMode("sleep"); st.face = "sleep"; faceUntil = 0;
    }
    function wake(quiet) {
      if (st.mode !== "sleep") return;
      setMode("idle"); setFace("surprised", 1200);
      lastAttention = Date.now();
      if (!quiet) say(["Huh?! I'm up! I'm up!", "*yawn* …hi!", "Five more minutes… okay fine 😴"][Math.floor(Math.random() * 3)], "surprised");
    }
    function jump(power = -9) {
      if (st.mode === "fall") return;
      st.vy = power; setMode("fall");
    }
    function hearts(n = 4) {
      for (let i = 0; i < n; i++) setTimeout(() => {
        const h = doc.createElement("div");
        h.className = "heart"; h.textContent = ["💜", "💖", "✨"][i % 3];
        h.style.left = W / 2 - 20 + Math.random() * 40 + "px";
        h.style.bottom = GH * s.size - 6 + "px";
        wrap.appendChild(h); setTimeout(() => h.remove(), 1700);
      }, i * 180);
    }
    let lastZ = 0;
    function zzz(now) {
      if (now - lastZ < 1300) return;
      lastZ = now;
      const z = doc.createElement("div");
      z.className = "zzz"; z.textContent = Math.random() > 0.5 ? "z" : "Z";
      z.style.left = W / 2 + 10 * s.size / 4 + 20 + "px";
      z.style.bottom = GH * s.size - 10 + "px";
      wrap.appendChild(z); setTimeout(() => z.remove(), 2500);
    }

    // ----- speech bubble -----
    function bubbleHide() { bubble.classList.remove("show"); clearTimeout(bubbleTimer); clearInterval(typeTimer); if (st.mode === "talk") setMode("idle"); }
    function say(text, face = "happy", { keep = false, speakIt = s.speak } = {}) {
      clearTimeout(bubbleTimer); clearInterval(typeTimer);
      text = String(text || "");
      bubble.classList.add("show");
      bubbleTxt.textContent = "";
      if (face) setFace(face, 0);
      if (st.mode !== "sleep" && st.mode !== "fall") setMode("talk");
      let i = 0;
      const chunk = Math.max(1, Math.round(text.length / 120));
      typeTimer = setInterval(() => {
        i += chunk;
        bubbleTxt.textContent = text.slice(0, i);
        bubble.scrollTop = bubble.scrollHeight;
        if (i >= text.length) {
          clearInterval(typeTimer);
          if (st.mode === "talk") setMode("idle");
          setFace(face || "normal", 2500);
        }
      }, 22);
      if (speakIt) speakOut(text);
      if (!keep) bubbleTimer = setTimeout(bubbleHide, Math.min(25000, 4500 + text.length * 55));
    }
    function speakOut(text) {
      if (!("speechSynthesis" in window)) return;
      speechSynthesis.cancel();
      const parts = text.replace(/[*_#`>]/g, "").match(/[^.!?\n]{1,220}[.!?\n]?/g) || [];
      parts.forEach((p) => {
        const u = new SpeechSynthesisUtterance(p);
        u.pitch = 1.5; u.rate = 1.05;
        speechSynthesis.speak(u);
      });
    }
    bubble.querySelector(".x").addEventListener("click", (e) => { e.stopPropagation(); bubbleHide(); if ("speechSynthesis" in window) speechSynthesis.cancel(); });

    // ----- chat box -----
    function openAsk() {
      attention();
      if (st.mode === "sleep") wake(true);
      ask.classList.add("show");
      bubble.style.bottom = GH * s.size + 50 + "px";
      adapter.setInteractive && adapter.setInteractive(true, "ask");
      setFace("normal", 0);
      st.look = { x: 0, y: -1 };
      setTimeout(() => input.focus(), 30);
    }
    function closeAsk() {
      ask.classList.remove("show");
      input.blur();
      adapter.setInteractive && adapter.setInteractive(false, "ask");
    }
    function toggleAsk() { ask.classList.contains("show") ? closeAsk() : openAsk(); }
    ask.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      input.value = "";
      handle(v);
    });
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") closeAsk(); });
    input.addEventListener("keyup", (e) => e.stopPropagation());
    input.addEventListener("keypress", (e) => e.stopPropagation());

    // ----- doing things -----
    async function viaAdapter(action, payload, thinkingText) {
      if (!adapter.run) return say("I can't do that here, sorry!", "sad");
      busy = true;
      setFace("think", 0);
      if (thinkingText) say(thinkingText, "think", { keep: true, speakIt: false });
      try {
        const res = await adapter.run(action, payload, { settings: s, history, buddy: api });
        busy = false;
        if (res && res.text) say(res.text, res.face || "happy", { speakIt: res.speak ?? s.speak });
        else if (thinkingText) bubbleHide();
        return res;
      } catch (err) {
        busy = false;
        say("Oops: " + (err && err.message ? err.message : err), "sad");
      }
    }

    function needKey() {
      say(`I can only answer that with my AI brain on! 🧠\nAdd a Claude API key in my settings (type "settings").`, "sad");
    }

    async function handle(text) {
      attention();
      const cmd = parse(text);
      switch (cmd.type) {
        case "help":
          return say(
            "Things I can do:\n• take a screenshot\n• what's on my screen?\n• read (reads the page out loud)\n• open youtube.com / search cats\n• timer 5 min\n• note buy milk / my notes\n• dance, jump, sleep, wake up\n• turn pink / wear a crown\n• tell me a joke\n• settings\n…or just chat with me!",
            "happy", { keep: true, speakIt: false });
        case "screenshot": closeAsk(); return viaAdapter("screenshot", null);
        case "look":
          if (!s.apiKey && adapter.needsKeyFor !== false) return needKey();
          return viaAdapter("look", { text: cmd.text }, "Let me look… 👀");
        case "read": return viaAdapter("read", null, "Reading… 📖");
        case "hush":
          if ("speechSynthesis" in window) speechSynthesis.cancel();
          return say("Okay, shh 🤫", "wink", { speakIt: false });
        case "open": return viaAdapter("open", { url: cmd.arg });
        case "search": return viaAdapter("open", { url: "https://www.google.com/search?q=" + encodeURIComponent(cmd.arg), label: cmd.arg });
        case "sleep": say("Nap time… 😴", "sleep", { speakIt: false }); return setTimeout(sleep, 1400);
        case "wake": return st.mode === "sleep" ? wake() : say("I'm already awake, silly!", "wink");
        case "dance": bubbleHide(); setMode("dance", 4500); return say("♪ ┏(・o・)┛ ♪", "happy", { speakIt: false });
        case "jump": jump(-11); return setFace("happy", 1500);
        case "popout": return viaAdapter("popout", null);
        case "color":
          await saveSetting({ bodyColor: cmd.arg });
          return say(cmd.arg === "rainbow" ? "🌈 RAINBOW MODE 🌈" : "Ooh, new look! How do I look?", "happy");
        case "hat":
          await saveSetting({ hat: cmd.arg });
          return say(cmd.arg === "none" ? "Hat off! 🫡" : `Look at my ${cmd.arg}! 😎`, "happy");
        case "rename":
          await saveSetting({ name: cmd.arg });
          return say(`${cmd.arg}! I love it. That's me now 💜`, "love");
        case "time": return say("It's " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + " ⏰", "happy");
        case "date": return say("Today is " + new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }) + " 📅", "happy");
        case "timer": {
          const secs = cmd.arg;
          const label = secs >= 60 ? Math.round(secs / 60) + " min" : secs + " sec";
          timers.push(setTimeout(() => {
            wake(true); setMode("dance", 3000);
            say(`⏰ DING DING! Your ${label} timer is done!`, "surprised", { keep: true, speakIt: true });
          }, secs * 1000));
          return say(`Timer set for ${label}! I'll yell when it's done ⏱️`, "happy");
        }
        case "note": {
          const notes = (s.notes || []).concat({ t: Date.now(), text: cmd.arg }).slice(-50);
          await saveSetting({ notes });
          return say("Got it, I'll remember that 📝", "wink");
        }
        case "notes": {
          const notes = s.notes || [];
          if (!notes.length) return say("No notes yet! Say \"note something\" to add one.", "think");
          return say("Your notes:\n" + notes.map((n, i) => `${i + 1}. ${n.text}`).join("\n"), "happy", { keep: true });
        }
        case "clearnotes": await saveSetting({ notes: [] }); return say("Notes cleared! 🧹", "happy");
        case "joke": return say(JOKES[Math.floor(Math.random() * JOKES.length)], "happy");
        case "coin": return say(Math.random() < 0.5 ? "🪙 Heads!" : "🪙 Tails!", "surprised");
        case "dice": return say("🎲 You rolled a " + (1 + Math.floor(Math.random() * 6)) + "!", "surprised");
        case "settings": closeAsk(); return viaAdapter("settings", null);
        case "hide": closeAsk(); say("Bye bye! 👋", "wink", { speakIt: false }); return setTimeout(() => viaAdapter("hide", null), 900);
        case "face": setFace(cmd.arg === "sleep" ? "sleep" : cmd.arg, 5000); return;
        case "hello": jump(-7); return say(`Hi! I'm ${s.name} 💜 Type "help" to see what I can do!`, "happy");
        case "love": hearts(6); return say("Aww, I love you too!! 💜", "love");
        case "chat":
        default:
          if (!s.apiKey) {
            return say(`Hmm, I'm not sure what "${text.slice(0, 40)}" means 🤔\nType "help" for my tricks, or add a Claude API key in settings so I can really talk!`, "think");
          }
          return viaAdapter("chat", { text }, "Hmm… 🤔");
      }
    }

    async function saveSetting(patch) {
      Object.assign(s, patch);
      setSize();
      if (adapter.saveSettings) await adapter.saveSettings(patch);
    }

    // ----- pointer: click, double click, drag -----
    let downAt = 0, moved = false, clickCount = 0, clickTimer = null;
    canvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      dragging = { sx: e.screenX, sy: e.screenY, ox: st.x, oy: st.y };
      downAt = performance.now(); moved = false;
      attention();
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.screenX - dragging.sx, dy = e.screenY - dragging.sy;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) { moved = true; setMode("drag"); setFace("surprised", 0); bubbleHide(); }
      const a = area();
      st.x = clampX(dragging.ox + dx);
      st.y = Math.max(a.y - H + GH * s.size + 10, Math.min(groundY(), dragging.oy + dy));
      st.facing = dx >= 0 ? 1 : -1;
      place();
    });
    canvas.addEventListener("pointerup", () => {
      if (!dragging) return;
      dragging = null;
      if (moved) {
        st.vy = 0; setMode("fall");
        return;
      }
      clickCount++;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => {
        if (clickCount >= 2) toggleAsk();
        else poke();
        clickCount = 0;
      }, 230);
    });
    canvas.addEventListener("contextmenu", (e) => { e.preventDefault(); toggleAsk(); });

    function poke() {
      if (st.mode === "sleep") return wake();
      const r = Math.random();
      if (r < 0.3) { jump(-8); setFace("happy", 1500); }
      else if (r < 0.5) { hearts(3); setFace("love", 1800); }
      else if (r < 0.7) setFace("surprised", 1200);
      else if (r < 0.85) setFace("wink", 1200);
      else say(["Hehe that tickles!", "Double-click me to talk!", "Boop! 💜", "Hi hi hi!"][Math.floor(Math.random() * 4)], "happy", { speakIt: false });
    }

    // hover -> interactive (desktop click-through)
    [canvas, bubble, ask].forEach((el) => {
      el.addEventListener("pointerenter", () => adapter.setInteractive && adapter.setInteractive(true, "hover"));
      el.addEventListener("pointerleave", () => !dragging && adapter.setInteractive && adapter.setInteractive(false, "hover"));
    });

    // eyes follow the mouse
    function lookAt(clientX, clientY) {
      if (st.mode === "sleep") return;
      const r = canvas.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = (clientX - cx) * st.facing;
      st.look.x = Math.abs(dx) < 30 ? 0 : dx > 0 ? 1 : -1;
      st.look.y = clientY < cy - 60 ? -1 : clientY > cy + 40 ? 1 : 0;
    }
    doc.addEventListener("mousemove", (e) => lookAt(e.clientX, e.clientY), { passive: true });

    // ----- brain loop -----
    let last = performance.now();
    function tick(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (faceUntil && now > faceUntil) { st.face = st.mode === "sleep" ? "sleep" : "normal"; faceUntil = 0; }
      if (modeUntil && now > modeUntil) { modeUntil = 0; setMode("idle"); }

      // blinking
      if (now > nextBlink) {
        st.blink = true;
        setTimeout(() => (st.blink = false), 130);
        nextBlink = now + 1800 + Math.random() * 3800;
        if (Math.random() < 0.15) setTimeout(() => { st.blink = true; setTimeout(() => (st.blink = false), 110); }, 220);
      }

      const g = groundY();
      if (st.mode === "fall") {
        st.vy += 40 * dt;
        st.y += st.vy * 60 * dt;
        if (st.y >= g) {
          const hard = st.vy > 14;
          st.y = g; st.vy = 0; st.squash = 1;
          setTimeout(() => (st.squash = 0), 140);
          setMode("idle");
          if (hard) { setFace("dizzy", 1800); setTimeout(() => say("Whoa… 💫", "dizzy", { speakIt: false }), 50); }
        }
        place();
      } else if (st.mode !== "drag" && st.y < g - 1) {
        setMode("fall");
      } else if (st.mode === "walk") {
        const dir = Math.sign(st.targetX - st.x);
        st.facing = dir || st.facing;
        st.x += dir * s.speed * dt;
        if (Math.abs(st.targetX - st.x) < 2) { st.x = st.targetX; setMode("idle"); }
        st.x = clampX(st.x);
        place();
      } else if (st.mode === "dance") {
        if (Math.floor(now / 400) % 2) st.facing = 1; else st.facing = -1;
      }

      // decisions
      const askOpen = ask.classList.contains("show");
      if (st.mode === "idle" && !busy && !askOpen && now > nextDecision) {
        nextDecision = now + 2500 + Math.random() * 5000;
        const idleFor = (Date.now() - lastAttention) / 1000;
        if (s.sleepAfter > 0 && idleFor > s.sleepAfter && !bubble.classList.contains("show")) sleep();
        else {
          const r = Math.random();
          if (s.walk && r < 0.55) {
            const a = area();
            const range = Math.min(a.w * 0.6, 500);
            st.targetX = clampX(st.x + (Math.random() - 0.5) * 2 * range);
            if (Math.abs(st.targetX - st.x) > 20) setMode("walk");
          } else if (r < 0.65) { st.facing *= -1; }
          else if (r < 0.72) { st.arm = 1; setTimeout(() => (st.arm = 0), 900); }
          else if (r < 0.76) { setFace("happy", 1200); }
        }
      }
      if (st.mode === "sleep") zzz(now);

      drawBuddy(ctx, s, st, now);
      view.requestAnimationFrame(tick);
    }

    // ----- public api -----
    const api = {
      say, speak: speakOut, sleep, wake, openAsk, closeAsk, toggleAsk, handle,
      setFace, hearts, jump,
      get settings() { return s; },
      async applySettings(patch) {
        const oldSize = s.size;
        Object.assign(s, patch);
        setSize();
        if (s.size !== oldSize) { st.y = groundY(); place(); }
      },
      lookAt,
      relayout() { st.x = clampX(st.x); st.y = Math.min(st.y, groundY()); if (st.mode !== "fall") st.y = groundY(); place(); },
      get position() { return { x: st.x, y: st.y }; },
      setHistory(h) { history = h; },
      get history() { return history; },
    };

    (async () => {
      if (adapter.loadSettings) Object.assign(s, await adapter.loadSettings());
      setSize();
      const a = area();
      const start = adapter.startX != null ? adapter.startX : a.x + a.w - W - 40;
      st.x = clampX(start);
      st.y = groundY();
      place();
      if (adapter.onSettings) adapter.onSettings((patch) => api.applySettings(patch));
      view.requestAnimationFrame(tick);
      if (adapter.greet !== false) setTimeout(() => say(`Hi! I'm ${s.name} 💜 Double-click me to talk!`, "happy", { speakIt: false }), 600);
    })();

    return api;
  }

  /** Parse "[mood] text" replies from Claude. */
  function splitMood(text) {
    const m = String(text).match(/^\s*\[(happy|sad|surprised|love|think|wink|angry|dizzy|normal)\]\s*/i);
    return m ? { face: m[1].toLowerCase(), text: text.slice(m[0].length) } : { face: "happy", text };
  }

  function systemPrompt(s, extra = "") {
    return `You are ${s.name}, a tiny, cheerful purple pixel-art buddy who lives on the user's screen. ` +
      `Your replies appear in a small speech bubble, so keep them short: 1-3 sentences unless the user asks for more detail. ` +
      `Be warm, playful and helpful; a cute emoji now and then is fine. ` +
      `Start every reply with exactly one mood tag from [happy] [sad] [surprised] [love] [think] [wink] [angry] matching how you feel, then your reply. ` +
      `Today is ${new Date().toDateString()}. ${extra}`;
  }

  window.PurpleBuddy = { create, draw: drawBuddy, GW, GH, parse, splitMood, systemPrompt, DEFAULTS, W: 300, H: 290 };
})();
