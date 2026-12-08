// Purple Buddy background worker: keyboard shortcut, screenshots, downloads, and the Claude API.
// (Plain fetch is used here because Chrome extensions load files directly, with no bundler for the SDK.)

const API_URL = "https://api.anthropic.com/v1/messages";

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

async function talk() {
  const tab = await activeTab();
  if (!tab) return;
  const url = tab.url || "";
  if (url.startsWith(chrome.runtime.getURL(""))) {
    return chrome.runtime.sendMessage({ type: "toggle-ask", tabId: tab.id }).catch(() => {});
  }
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "toggle-ask" });
  } catch {
    // Page was open before the extension was installed, or it's a page we can't touch.
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["buddy.js", "page-adapter.js", "content.js"] });
      setTimeout(() => chrome.tabs.sendMessage(tab.id, { type: "toggle-ask" }).catch(() => {}), 300);
    } catch {
      // chrome:// pages, the Web Store, etc. -> open the buddy home page instead
      chrome.tabs.create({ url: chrome.runtime.getURL("home.html?talk=1") });
    }
  }
}

chrome.commands.onCommand.addListener((cmd) => { if (cmd === "talk") talk(); });
chrome.action.onClicked.addListener(() => talk());

chrome.runtime.onInstalled.addListener((d) => {
  if (d.reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("home.html?welcome=1") });
});

async function callClaude({ system, messages, maxTokens = 2048 }) {
  const { apiKey, model } = await chrome.storage.local.get({ apiKey: "", model: "claude-opus-5-5" });
  if (!apiKey) return { ok: false, error: "No API key yet. Add one in settings!" };
  let res;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "server-side-fallback-2026-07-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: model || "claude-opus-5-5",
        max_tokens: maxTokens,
        system,
        messages,
        output_config: { effort: "low" },
        fallbacks: "default",
      }),
    });
  } catch (e) {
    return { ok: false, error: "I couldn't reach the internet 📡" };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || res.statusText;
    if (res.status === 401) return { ok: false, error: "That API key didn't work 🔑 Check it in settings." };
    if (res.status === 429) return { ok: false, error: "Too many questions at once! Try again in a moment." };
    if (res.status === 400 && /credit/i.test(msg)) return { ok: false, error: "Your Claude account is out of credits 💸" };
    return { ok: false, error: msg };
  }
  if (data.stop_reason === "refusal") return { ok: true, text: "[sad] Sorry, I can't help with that one." };
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  return { ok: true, text: text || "[think] …I got nothing. Try asking another way?" };
}

async function pageText(tabId) {
  const [r] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const sel = String(getSelection() || "").trim();
      const el = document.querySelector("article, main, [role=main]") || document.body;
      return { title: document.title, url: location.href, selection: sel, text: (el.innerText || "").trim().slice(0, 6000) };
    },
  });
  return r?.result;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    try {
      switch (msg.type) {
        case "capture": {
          const windowId = sender.tab && !msg.anyWindow ? sender.tab.windowId : (await activeTab())?.windowId;
          const dataUrl = await chrome.tabs.captureVisibleTab(windowId ?? null, msg.format === "jpeg" ? { format: "jpeg", quality: 80 } : { format: "png" });
          return reply({ ok: true, dataUrl });
        }
        case "download": {
          await chrome.downloads.download({ url: msg.dataUrl, filename: msg.filename, saveAs: false });
          return reply({ ok: true });
        }
        case "claude": return reply(await callClaude(msg));
        case "open-url": {
          await chrome.tabs.create({ url: msg.url });
          return reply({ ok: true });
        }
        case "open-options": {
          await chrome.runtime.openOptionsPage();
          return reply({ ok: true });
        }
        case "active-page-text": {
          const tab = await activeTab();
          if (!tab || /^(chrome|chrome-extension|edge|about):/.test(tab.url || "")) return reply({ ok: false });
          return reply({ ok: true, ...(await pageText(tab.id)) });
        }
        case "active-page-info": {
          const tab = await activeTab();
          return reply({ ok: true, title: tab?.title, url: tab?.url });
        }
        default: return reply({ ok: false, error: "unknown" });
      }
    } catch (e) {
      reply({ ok: false, error: e?.message || String(e) });
    }
  })();
  return true; // async reply
});
