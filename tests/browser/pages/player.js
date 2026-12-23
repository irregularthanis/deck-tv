// Shared by the test pages: a player shaped like Twitch's mobile one, with
// a chat button that only exists while the player controls are shown.
// (Hand-written stand-ins; no Twitch code or content.)
window.chatToggles = 0;
window.controlsShown = 0;
window.controlsHidden = 0;
// Page options (query string): show=text names the show-controls button by
// its text instead of its label, as Twitch did in December 2026; chatDelay=ms
// adds the chat button that long after the controls are shown (-1: never).
function addPlayerControls(player) {
  const options = new URLSearchParams(location.search);
  const delay = Number(options.get("chatDelay") || 0);
  const show = document.createElement("button");
  if (options.get("show") === "text") show.textContent = "Show player controls";
  else show.setAttribute("aria-label", "Show player controls");
  show.style.cssText = "position:absolute;left:-10000px";
  // Shown with the hidden button, the controls stay until their partner
  // "Hide player controls" is pressed, as on Twitch.
  show.onclick = () => {
    window.controlsShown++;
    if (!document.querySelector("[data-test=hide]")) {
      const hide = document.createElement("button");
      hide.dataset.test = "hide";
      hide.textContent = "Hide player controls";
      hide.style.cssText = "position:absolute;left:-10000px";
      hide.onclick = () => { window.controlsHidden++; hide.remove(); document.querySelector("[data-test=chat]")?.remove(); };
      player.appendChild(hide);
    }
    if (document.querySelector('[data-test=chat]') || delay < 0) return;
    setTimeout(() => {
      const chat = document.createElement("button");
      chat.dataset.test = "chat";
      chat.setAttribute("aria-label", "Close chat");
      chat.onclick = () => { window.chatToggles++; chat.remove(); };
      player.appendChild(chat);
    }, delay);
  };
  player.appendChild(show);
}
