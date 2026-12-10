const HELPER = "http://127.0.0.1:47811/open";

chrome.runtime.onMessage.addListener((msg) => {
  if (msg === "open-keyboard") {
    fetch(HELPER, { method: "POST" }).catch(() => {});
  }
});

// Gamescope hands Chromium the touchscreen as a mouse, so a drag selects text.
// DevTools' phone emulation turns that mouse input back into touch gestures
// (finger scrolling with momentum, no text selection) and reports a
// touchscreen to pages. It holds only while attached, so attach to every tab.
const EMULATION = [
  ["Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }],
  ["Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" }],
];

async function emulateTouch(tabId) {
  const target = { tabId };
  try {
    await chrome.debugger.attach(target, "1.3");
  } catch (e) {
    // chrome:// pages refuse; an already attached tab just gets the commands again
    if (!String(e?.message ?? e).includes("Already attached")) return;
  }
  for (const [method, params] of EMULATION) {
    await chrome.debugger.sendCommand(target, method, params).catch(() => {});
  }
}

chrome.tabs.onCreated.addListener((tab) => emulateTouch(tab.id));
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading") emulateTouch(tabId);
});
chrome.tabs.query({}).then((tabs) => tabs.forEach((tab) => emulateTouch(tab.id)));
