// A small headless-Chrome driver for the add-on's browser tests: no
// dependencies, only Node's built-in fetch and WebSocket (Node 22+).
//
// The add-on's scripts are added to each test page before the page's own
// code runs, with a stand-in controller and spies on history.back/forward,
// so the tests can press buttons and see what the remote did.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const addon = join(here, "..", "..", "deck", "osk-extension");

export const BUTTON = {
  A: 0, B: 1, X: 2, Y: 3, L1: 4, R1: 5, VIEW: 8, MENU: 9, L3: 10, R3: 11,
  UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try {
      return execFileSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim();
    } catch { /* not installed */ }
  }
  return null;
}

// Runs before the page's own scripts: a standard gamepad that tests drive,
// and spies instead of real history navigation.
const STUBS = `
  window.__pad = { index: 0, id: "test pad", mapping: "standard", connected: true,
    axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  Object.defineProperty(navigator, "getGamepads", { value: () => [window.__pad, null, null, null] });
  window.__history = [];
  history.back = () => window.__history.push("back");
  history.forward = () => window.__history.push("forward");
  window.chrome = window.chrome || {};
  chrome.runtime = { sendMessage: (m) => { (window.__messages ||= []).push(m); return Promise.resolve(); } };
`;

async function injectAddon(send) {
  await send("Page.addScriptToEvaluateOnNewDocument", { source: STUBS });
  // Chromium runs document_start content scripts once <html> exists; CDP
  // runs these earlier, so each waits for it. A failure is kept in
  // window.__scriptErrors for the tests to check.
  for (const file of ["content.js", "remote.js"]) {
    const code = readFileSync(join(addon, file), "utf8");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `
      (function run() {
        if (!document.documentElement) { setTimeout(run, 0); return; }
        try { ${code}
        } catch (e) { (window.__scriptErrors ||= []).push(${JSON.stringify(file)} + ": " + e); }
      })();` });
  }

}

// launch() gives a page with the add-on, a stand-in controller and history
// spies, for the stand-in test pages; launch({ addon: false }) a plain page,
// for the live check against Twitch itself.
export async function launch({ addon: withAddon = true } = {}) {
  const chrome = findChrome();
  if (!chrome) throw new Error("no Chrome or Chromium found (set CHROME)");
  const profile = mkdtempSync(join(tmpdir(), "deck-tv-test-"));
  const proc = spawn(chrome, [
    "--headless=new", "--no-sandbox", "--remote-debugging-port=0",
    `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--autoplay-policy=no-user-gesture-required", "--window-size=854,534",
    "--allow-file-access-from-files", "about:blank",
  ], { stdio: "ignore" });

  // Chrome can take a while to start on a busy CI machine. If it doesn't,
  // stop it: a Chrome left running keeps the test run from ever ending.
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 300 && !existsSync(portFile) && proc.exitCode === null; i++) await sleep(100);
  if (!existsSync(portFile)) {
    proc.kill("SIGKILL");
    rmSync(profile, { recursive: true, force: true });
    throw new Error(`Chrome did not start within 30 s (${chrome})`);
  }
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = targets.find((t) => t.type === "page");

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    } else if (msg.method) {
      for (const l of listeners) l(msg);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });

  await send("Page.enable");
  if (withAddon) await injectAddon(send);

  const browser = {
    send,
    // Load a URL and wait for its load event (and a moment after).
    async goto(url, settle = 300) {
      const loaded = new Promise((resolve) => listeners.push((m) => m.method === "Page.loadEventFired" && resolve()));
      await send("Page.navigate", { url });
      await loaded;
      await sleep(settle);
    },
    async open(name) {
      const loaded = new Promise((resolve) => listeners.push((m) => m.method === "Page.loadEventFired" && resolve()));
      const [file, query] = name.split("?");
      const url = pathToFileURL(join(here, "pages", file)).href + (query ? `?${query}` : "");
      await send("Page.navigate", { url });
      await loaded;
      await sleep(300);
    },
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async hold(button, ms) {
      await browser.eval(`window.__pad.buttons[${button}].pressed = true`);
      await sleep(ms);
      await browser.eval(`window.__pad.buttons[${button}].pressed = false`);
      await sleep(80);
    },
    tap: (button) => browser.hold(button, 120),
    // The remote's overlay text, by box id, or "" when that box is hidden.
    overlay: (box) => browser.eval(`(() => {
      const el = document.querySelector("deck-tv-remote")?.shadowRoot.getElementById(${JSON.stringify(box)});
      return el && el.classList.contains("on") ? el.textContent.trim() : "";
    })()`),
    // data-test of the element the highlight ring is around, or null.
    highlighted: () => browser.eval(`(() => {
      const ring = document.querySelector("deck-tv-remote")?.shadowRoot.getElementById("ring");
      if (!ring || !ring.classList.contains("on")) return null;
      const r = ring.getBoundingClientRect();
      const hit = [...document.querySelectorAll("[data-test]")].find((el) => {
        const e = el.getBoundingClientRect();
        return Math.abs(r.left + 5 - e.left) < 2 && Math.abs(r.top + 5 - e.top) < 2 && Math.abs(r.width - 10 - e.width) < 2;
      });
      return hit ? hit.dataset.test : "(unknown)";
    })()`),
    async close() {
      ws.close();
      proc.kill();
      await new Promise((r) => proc.once("exit", r));
      // Chrome's helper processes can still be writing to the profile for a
      // moment after the main one exits; a leftover temp folder is harmless.
      await sleep(300);
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* leftover temp folder */ }
    },
  };
  return browser;
}
