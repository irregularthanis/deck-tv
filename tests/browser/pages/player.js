// Shared by the test pages: a player shaped like Twitch's mobile one, with
// a chat button that only exists while the player controls are shown.
// (Hand-written stand-ins; no Twitch code or content.)
window.chatToggles = 0;
window.controlsShown = 0;
function addPlayerControls(player) {
  const show = document.createElement("button");
  show.setAttribute("aria-label", "Show player controls");
  show.style.cssText = "position:absolute;left:-10000px";
  show.onclick = () => {
    window.controlsShown++;
    if (document.querySelector('[data-test=chat]')) return;
    const chat = document.createElement("button");
    chat.dataset.test = "chat";
    chat.setAttribute("aria-label", "Close chat");
    chat.onclick = () => { window.chatToggles++; chat.remove(); };
    player.appendChild(chat);
  };
  player.appendChild(show);
}
