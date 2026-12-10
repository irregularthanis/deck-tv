// Ask for the Steam keyboard when the user taps a text field: on the tap
// itself if the field already has focus, or when focus follows a tap.
// Focus the page moves by itself (Twitch focusing chat) opens nothing.
const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel", "password", "number"]);
const EDITABLE = 'input, textarea, [contenteditable=""], [contenteditable="true"], [role="textbox"]';

let lastTap = 0;

function editableTarget(node) {
  const el = node instanceof Element ? node.closest(EDITABLE) : null;
  if (!el || el.disabled || el.readOnly) return null;
  if (el.tagName === "INPUT") {
    const type = (el.getAttribute("type") || "").toLowerCase();
    return TEXT_INPUT_TYPES.has(type) ? el : null;
  }
  return el;
}

function openKeyboard() {
  chrome.runtime.sendMessage("open-keyboard").catch(() => {});
}

addEventListener("pointerdown", (e) => {
  lastTap = Date.now();
  const el = editableTarget(e.target);
  if (el && (el === document.activeElement || el.contains(document.activeElement))) {
    openKeyboard();
  }
}, true);

addEventListener("focusin", (e) => {
  if (Date.now() - lastTap < 1000 && editableTarget(e.target)) openKeyboard();
}, true);

// Kiosk mode has no browser toolbar, so the shoulder buttons navigate:
// L1 = back, R1 = forward (standard gamepad buttons 4 and 5). Top page only.
if (window.top === window) {
  const ACTIONS = { 4: () => history.back(), 5: () => history.forward() };
  const held = new Set();
  let polling = false;

  const poll = () => {
    const pads = [...navigator.getGamepads()].filter(Boolean);
    for (const pad of pads) {
      for (const [index, action] of Object.entries(ACTIONS)) {
        const key = `${pad.index}:${index}`;
        const pressed = pad.buttons[index]?.pressed;
        if (pressed && !held.has(key)) action();
        if (pressed) held.add(key); else held.delete(key);
      }
    }
    polling = pads.length > 0;
    if (polling) requestAnimationFrame(poll);
  };

  addEventListener("gamepadconnected", () => {
    if (!polling) { polling = true; requestAnimationFrame(poll); }
  });
}

// Hide the mouse pointer: touch never needs it. It shows while a real mouse
// or trackpad moves and hides again after two seconds of rest. The style
// sheet is switched on and off (Twitch rewrites <html>'s classes).
{
  const style = document.createElement("style");
  style.textContent = "*, *::before, *::after { cursor: none !important; }";
  document.documentElement.appendChild(style);
  let timer = 0;
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    style.media = "not all";
    clearTimeout(timer);
    timer = setTimeout(() => { style.media = "all"; }, 2000);
  }, true);
}
