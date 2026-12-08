# 💜 Purple Buddy

A little purple pixel buddy that walks around your screen, blinks, makes faces, falls asleep
when you ignore it, and does stuff when you tell it to.

| Version | Works on | Where the buddy lives |
|---|---|---|
| **Chrome extension** (`chrome-extension/`) | Chromebook, plus Chrome on Windows/Mac | Your Chrome home (new tab) page, every website, and a floating window that stays on top of everything |
| **Desktop app** (`desktop-app/`) | Windows (and Mac) | Walks along the bottom of your real desktop, on top of all your apps |

## Install on a Chromebook (or any Chrome)

1. Download **Purple-Buddy-Chrome-Extension.zip** and unzip it (on a Chromebook, open it in Files and drag the folder out to *My files*).
2. Go to `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unzipped `purple-buddy-chrome` folder.
4. Open a new tab, and your buddy is there! 🎉

> School/work Chromebooks sometimes block Developer mode. If you don't see the switch, that's why.

**Float on top of everything:** click **🎈 Float on top of everything** on the new tab page (or type `pop out`).
The buddy jumps into a little window that stays above all your apps, even outside Chrome.
Keep the tab that opened it open (pin it!), because closing that tab closes the floating window too.

## Install on Windows

1. Download **Purple-Buddy-Windows.zip** and unzip it (right-click → *Extract All*).
2. Open the folder and double-click **Purple Buddy.exe**.
   Windows might say *"Windows protected your PC"*: click **More info → Run anyway** (the app isn't signed with a paid certificate).
3. Your buddy appears at the bottom-right of your screen, and there's a little buddy icon in the tray (bottom-right, near the clock).
   Right-click it for *Customize*, *Start when my computer starts*, and *Quit*.

## How to use it

* **Double-click** the buddy, press **Alt + Shift + P**, or click the extension's toolbar icon to open the chat box.
* **Click** to poke it. **Drag** it around and let go (it falls back down 💫).
* Things to type:
  * `take a screenshot`: saves a picture (Chrome → Downloads/Purple Buddy, Windows → Pictures/Purple Buddy)
  * `what's on my screen?`: the buddy looks and tells you (needs AI brain)
  * `read`: reads the page out loud (highlight text first to read just that); `stop` to stop
  * `open youtube`, `search how to draw a cat`
  * `timer 5 min`, `what time is it`
  * `note buy milk`, `my notes`
  * `dance`, `jump`, `sleep`, `wake up`, `tell me a joke`, `flip a coin`
  * `turn pink`, `turn rainbow`, `wear a crown`, `your name is Grape`
  * `settings`: change color, eyes, hat, size, speed, napping, voice…
  * anything else: chats with you (needs AI brain)

## 🧠 AI brain (optional)

Everything above works without it, except chatting and looking at your screen.
To turn it on, make a Claude API key at <https://console.anthropic.com/settings/keys> (this is a paid
Anthropic developer account, separate from a Claude.ai subscription) and paste it into **Customize → Claude API key**.
The key is saved only on your computer and sent only to Anthropic.

## Building it yourself

```bash
cd desktop-app
npm install
npm start          # run it
npm run dist:win   # make the Windows zip in desktop-app/dist
```

The desktop app copies the buddy code from `chrome-extension/` (`buddy.js`, `options.*`), so change it there.
The **Build Purple Buddy** GitHub Action builds a Windows installer, a Mac app and the extension zip.
