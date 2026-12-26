// Shared by the test pages: a player shaped like Twitch's mobile one, with
// a chat button that only exists while the player controls are shown.
// (Hand-written stand-ins; no Twitch code or content.)
// Every click on an element with data-test is recorded in window.clicked.
window.clicked = [];
addEventListener("click", (e) => {
  const t = e.target.closest("[data-test]");
  if (t) window.clicked.push(t.dataset.test);
  if (e.target.closest("a")) e.preventDefault();
});
window.chatToggles = 0;
window.controlsShown = 0;
window.controlsHidden = 0;
// Page options (query string): twitchMute=1 mutes the way Twitch's player
// does (volume to 0 a moment after muting, back after unmuting); show=text names the show-controls button by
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
  // The controls: a box over the player with Settings at the top right, a
  // pause button in the middle and the chat button at the bottom right.
  show.onclick = () => {
    window.controlsShown++;
    let controls = document.querySelector('[data-a-target="player-controls"]');
    if (!controls) {
      controls = document.createElement("div");
      controls.dataset.aTarget = "player-controls";
      controls.style.cssText = "position:absolute;inset:0;pointer-events:none";
      controls.innerHTML = `
        <button data-test="hide" style="position:absolute;left:-10000px">Hide player controls</button>
        <button data-test="settings" aria-label="Settings" style="position:absolute;right:5px;top:5px;width:40px;height:40px;pointer-events:auto"></button>
        <button data-test="pause" aria-label="Pause" style="position:absolute;left:calc(50% - 20px);top:calc(50% - 20px);width:40px;height:40px;pointer-events:auto"></button>`;
      controls.querySelector("[data-test=hide]").onclick = () => { window.controlsHidden++; controls.remove(); };
      player.appendChild(controls);
    }
    if (document.querySelector('[data-test=chat]') || delay < 0) return;
    setTimeout(() => {
      const chat = document.createElement("button");
      chat.dataset.test = "chat";
      chat.setAttribute("aria-label", "Close chat");
      chat.style.cssText = "position:absolute;right:5px;bottom:5px;width:40px;height:40px";
      chat.onclick = () => { window.chatToggles++; chat.remove(); };
      controls.appendChild(chat);
    }, delay);
  };
  player.appendChild(show);
}

if (new URLSearchParams(location.search).get("twitchMute") === "1") {
  const video = document.querySelector("video");
  let saved = video.volume;
  let wasMuted = video.muted;
  video.addEventListener("volumechange", () => {
    if (video.muted === wasMuted) return;
    wasMuted = video.muted;
    if (video.muted) { saved = video.volume || saved; setTimeout(() => { video.volume = 0; }, 90); }
    else setTimeout(() => { if (video.volume === 0) video.volume = saved; }, 30);
  });
}
