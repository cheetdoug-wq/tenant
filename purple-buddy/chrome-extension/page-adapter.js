/*
 * Connects the buddy to Chrome: used on web pages, on the buddy home page,
 * and in the floating pop-out window.
 */
(function () {
  if (window.PurpleBuddyPage) return;
  const PB = window.PurpleBuddy;
  const send = (msg) => chrome.runtime.sendMessage(msg);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const stamp = () => new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);

  function normalizeUrl(u) {
    u = u.trim().replace(/^["']|["']$/g, "");
    if (/^https?:\/\//i.test(u)) return u;
    if (!/\s/.test(u) && /\.[a-z]{2,}(\/|$)/i.test(u)) return "https://" + u;
    if (!/\s/.test(u)) return "https://www." + u.toLowerCase() + ".com";
    return "https://www.google.com/search?q=" + encodeURIComponent(u);
  }

  function pushHistory(history, user, assistant) {
    history.push({ role: "user", content: user }, { role: "assistant", content: assistant });
    while (history.length > 16) history.splice(0, 2);
  }

  /**
   * opts.host  - the element the buddy lives in (fixed-position, 300x290)
   * opts.win   - the window it lives in (normal page window or the pop-out window)
   * opts.mode  - "page" | "home" | "pip"
   * opts.onPopout / opts.onHide - callbacks
   */
  function makeAdapter(opts) {
    const { host, win, mode } = opts;
    let pipWindow = null;

    async function capture(format) {
      host.style.visibility = "hidden";
      await sleep(150);
      try {
        const r = await send({ type: "capture", format, anyWindow: mode !== "page" });
        if (!r || !r.ok) throw new Error(r?.error || "couldn't take the picture");
        return r.dataUrl;
      } finally {
        host.style.visibility = "";
      }
    }

    async function pageInfo() {
      if (mode === "page") return { title: document.title, url: location.href };
      const r = await send({ type: "active-page-info" });
      return r?.ok ? r : { title: "", url: "" };
    }

    async function claude(history, userContent, extraSystem, settings) {
      const r = await send({
        type: "claude",
        system: PB.systemPrompt(settings, extraSystem),
        messages: [...history, { role: "user", content: userContent }],
      });
      if (!r || !r.ok) return { text: r?.error || "Something went wrong 😵", face: "sad" };
      return PB.splitMood(r.text);
    }

    const adapter = {
      mode,
      getArea: () => ({ x: 0, y: 0, w: win.innerWidth, h: win.innerHeight }),
      setPos(x, y) { host.style.left = x + "px"; host.style.top = y + "px"; },
      loadSettings: () => chrome.storage.local.get(PB.DEFAULTS),
      saveSettings: (patch) => chrome.storage.local.set(patch),
      onSettings(cb) {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area !== "local") return;
          const patch = {};
          for (const k in changes) patch[k] = changes[k].newValue;
          cb(patch);
        });
      },

      async run(action, payload, { settings, history, buddy }) {
        switch (action) {
          case "screenshot": {
            const dataUrl = await capture("png");
            await send({ type: "download", dataUrl, filename: `Purple Buddy/screenshot-${stamp()}.png` });
            return { text: "📸 Snap! Saved in your Downloads folder (Purple Buddy).", face: "happy" };
          }
          case "look": {
            const dataUrl = await capture("jpeg");
            const info = await pageInfo();
            const content = [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: dataUrl.split(",")[1] } },
              { type: "text", text: `${payload.text}\n\n(This is a screenshot of what I'm looking at right now${info.title ? `: "${info.title}" ${info.url}` : ""}.)` },
            ];
            const out = await claude(history, content, "The user may share a screenshot of their screen; describe or help with what you see.", settings);
            pushHistory(history, payload.text + " [shared a screenshot]", out.text);
            return out;
          }
          case "read": {
            let info;
            if (mode === "page") {
              const sel = String(getSelection() || "").trim();
              const el = document.querySelector("article, main, [role=main]") || document.body;
              info = { title: document.title, selection: sel, text: (el.innerText || "").trim().slice(0, 6000) };
            } else {
              const r = await send({ type: "active-page-text" });
              if (!r || !r.ok) return { text: "Open a web page first, then ask me to read it! 📖", face: "think" };
              info = r;
            }
            const body = info.selection || info.text;
            if (!body) return { text: "I don't see any words to read here 🤔", face: "think" };
            buddy.speak(body);
            return { text: `📖 Reading ${info.selection ? "what you highlighted" : `"${(info.title || "this page").slice(0, 60)}"`} out loud…\n(Tip: highlight text first to read just that. Say "stop" to stop.)`, face: "happy", speak: false };
          }
          case "chat": {
            const out = await claude(history, payload.text, "", settings);
            pushHistory(history, payload.text, out.text);
            return out;
          }
          case "open": {
            const url = normalizeUrl(payload.url);
            await send({ type: "open-url", url });
            return { text: `Opening ${payload.label || url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40)} 🚀`, face: "happy" };
          }
          case "settings":
            await send({ type: "open-options" });
            return { text: "Opening my settings ✨", face: "happy" };
          case "hide":
            if (opts.onHide) opts.onHide();
            return null;
          case "popout":
            if (mode === "pip") return { text: "I'm already floating! 🎈", face: "wink" };
            if (!("documentPictureInPicture" in win)) return { text: "Your Chrome is too old for pop-out mode 😢 Update Chrome and try again!", face: "sad" };
            if (opts.onPopout) { await opts.onPopout(); return null; }
            return { text: "I can't pop out from here, try from my home page!", face: "think" };
        }
        return { text: "I don't know how to do that yet!", face: "think" };
      },
    };
    return adapter;
  }

  /** Make the fixed-position host element. */
  function makeHost(doc, z = 2147483646) {
    const host = doc.createElement("div");
    host.setAttribute("data-purple-buddy", "");
    Object.assign(host.style, {
      position: "fixed", left: "0px", top: "0px", width: PB.W + "px", height: PB.H + "px",
      zIndex: String(z), pointerEvents: "none", margin: "0", padding: "0", border: "0", background: "transparent",
    });
    doc.documentElement.appendChild(host);
    return host;
  }

  /**
   * Opens the always-on-top floating window (Document Picture-in-Picture) and
   * puts a buddy inside it. Works on ChromeOS, Windows and Mac Chrome.
   * The window stays open as long as the tab that opened it stays open.
   */
  async function popOut(fromWin, onClose) {
    const pip = await fromWin.documentPictureInPicture.requestWindow({ width: 330, height: 340 });
    const d = pip.document;
    d.title = "Purple Buddy";
    const style = d.createElement("style");
    style.textContent = `html,body{margin:0;height:100%;overflow:hidden;background:radial-gradient(circle at 50% 120%,#efe6ff,#d9c8ff 55%,#b89cff);font-family:system-ui,sans-serif}
      .tip{position:fixed;top:6px;left:0;right:0;text-align:center;font-size:11px;color:#5a3d99;opacity:.7}`;
    d.head.appendChild(style);
    const tip = d.createElement("div");
    tip.className = "tip";
    tip.textContent = "double-click me to talk • stays on top";
    d.body.appendChild(tip);
    const host = makeHost(d);
    const adapter = makeAdapter({ host, win: pip, mode: "pip", onHide: () => pip.close() });
    adapter.startX = 0;
    adapter.greet = false;
    const buddy = PB.create(host, adapter);
    setTimeout(() => buddy.say("Wheee, I'm floating! 🎈 I'll stay on top of everything.", "happy"), 400);
    pip.addEventListener("resize", () => buddy.relayout());
    pip.addEventListener("pagehide", () => onClose && onClose());
    return { pip, buddy };
  }

  window.PurpleBuddyPage = { makeAdapter, makeHost, popOut, normalizeUrl };
})();
