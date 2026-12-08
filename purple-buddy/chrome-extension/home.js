// The buddy home page (Chrome's new tab page).
(async function () {
  const PB = window.PurpleBuddy, PP = window.PurpleBuddyPage;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);

  // clock + greeting
  async function tick() {
    const now = new Date();
    $("clock").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const h = now.getHours();
    const { name } = await chrome.storage.local.get({ name: PB.DEFAULTS.name });
    $("hello").textContent = `${h < 5 ? "Up late?" : h < 12 ? "Good morning!" : h < 18 ? "Good afternoon!" : "Good evening!"} ${name} says hi 💜`;
  }
  tick(); setInterval(tick, 10000);

  // search box
  $("search").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("q").value.trim();
    if (q) location.href = PP.normalizeUrl(q);
  });

  // buddy
  let pip = null;
  const host = PP.makeHost(document, 10);
  const adapter = PP.makeAdapter({
    host, win: window, mode: "home",
    onHide: () => { host.style.display = "none"; setTimeout(() => (host.style.display = ""), 8000); },
    onPopout: popout,
  });
  adapter.greet = !params.has("welcome");
  adapter.startX = innerWidth / 2 - PB.W / 2;
  const buddy = PB.create(host, adapter);
  addEventListener("resize", () => buddy.relayout());

  async function popout() {
    if (pip) return;
    if (!("documentPictureInPicture" in window)) return buddy.say("Your Chrome is too old for floating mode 😢", "sad");
    pip = await PP.popOut(window, () => { pip = null; host.style.display = ""; buddy.say("I'm back! 👋", "happy"); });
    host.style.display = "none";
  }

  $("talk").onclick = () => (pip ? pip.buddy.openAsk() : buddy.openAsk());
  $("popout").onclick = popout;
  $("settings").onclick = () => chrome.runtime.openOptionsPage();

  if (params.has("welcome")) {
    $("welcome").hidden = false;
    $("gotit").onclick = () => { $("welcome").hidden = true; buddy.say("Yay! Double-click me anytime 💜", "love"); };
  }
  if (params.has("talk")) setTimeout(() => buddy.openAsk(), 500);

  const me = await chrome.tabs.getCurrent();
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "toggle-ask" && (!msg.tabId || msg.tabId === me?.id)) (pip ? pip.buddy : buddy).toggleAsk();
  });
})();
