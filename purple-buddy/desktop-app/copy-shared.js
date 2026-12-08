// Copies the shared buddy files from the Chrome extension so both versions stay the same.
const fs = require("fs");
const path = require("path");
const from = path.join(__dirname, "..", "chrome-extension");
const to = path.join(__dirname, "shared");
fs.mkdirSync(path.join(to, "icons"), { recursive: true });
for (const f of ["buddy.js", "options.html", "options.js", "icons/icon32.png"]) fs.copyFileSync(path.join(from, f), path.join(to, f));
console.log("shared files copied");
