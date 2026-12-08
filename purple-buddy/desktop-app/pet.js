// Desktop adapter: the buddy's window moves around the screen.
(function () {
  const PB = window.PurpleBuddy, br = window.buddyBridge;
  let area = br.getArea();
  let pos = { x: 0, y: 0 };

  function pushHistory(history, user, assistant) {
    history.push({ role: "user", content: user }, { role: "assistant", content: assistant });
    while (history.length > 16) history.splice(0, 2);
  }

  const buddy = PB.create(document.getElementById("host"), {
    mode: "desktop",
    getArea: () => area,
    setPos: (x, y) => { pos = { x, y }; br.setPos(x, y); },
    setInteractive: (on, reason) => br.setInteractive(on, reason),
    loadSettings: async () => ({ ...PB.DEFAULTS, ...(await br.loadSettings()) }),
    saveSettings: (patch) => br.saveSettings(patch),
    onSettings: (cb) => br.on("settings", cb),
    async run(action, payload, { settings, history }) {
      const extra = action === "look" ? "The user is sharing a screenshot of their computer screen; describe or help with what you see." : "";
      const res = await br.run(action, { ...payload, history, system: PB.systemPrompt(settings, extra) });
      if (!res) return null;
      if (res.error) return { text: res.error, face: "sad" };
      if (["chat", "look", "read"].includes(action)) {
        const out = PB.splitMood(res.text);
        if (action !== "read") pushHistory(history, action === "look" ? payload.text + " [shared a screenshot]" : payload.text, out.text);
        return { ...out, speak: res.speak || undefined };
      }
      return res;
    },
  });

  br.on("toggle-ask", () => buddy.toggleAsk());
  br.on("do", (what) => buddy.handle(what));
  br.on("cursor", (x, y) => buddy.lookAt(x, y));
  br.on("relayout", () => { area = br.getArea(); buddy.relayout(); });
})();
