// Puts the buddy on regular web pages.
(async function () {
  if (window.top !== window || window.__purpleBuddyLoaded) return;
  window.__purpleBuddyLoaded = true;
  const PB = window.PurpleBuddy, PP = window.PurpleBuddyPage;

  let host = null, buddy = null, pip = null;

  function mount(greet) {
    if (buddy) { host.style.display = ""; return buddy; }
    host = PP.makeHost(document);
    const adapter = PP.makeAdapter({
      host, win: window, mode: "page",
      onHide: unmount,
      onPopout: async () => {
        pip = await PP.popOut(window, () => { pip = null; if (host) host.style.display = ""; });
        host.style.display = "none";
      },
    });
    adapter.greet = !!greet;
    buddy = PB.create(host, adapter);
    return buddy;
  }
  function unmount() {
    if (host) host.remove();
    host = null; buddy = null;
  }

  const { showOnPages } = await chrome.storage.local.get({ showOnPages: true });
  if (showOnPages) mount(false);

  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local" || !c.showOnPages) return;
    if (c.showOnPages.newValue) mount(false);
    else if (!pip) unmount();
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== "toggle-ask") return;
    if (pip) return pip.buddy.toggleAsk();
    mount(false).toggleAsk();
  });

  addEventListener("resize", () => buddy && buddy.relayout());
  document.addEventListener("fullscreenchange", () => {
    if (host) host.style.visibility = document.fullscreenElement ? "hidden" : "";
  });
})();
