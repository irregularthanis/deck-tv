// Controller remote for Twitch's mobile site: the Deck's buttons work the
// player the way a TV app's remote does. Steam presents the controls as a
// standard gamepad, read here through the Gamepad API. Top page only.
//
//   A        play / pause            View / Menu  player volume down / up
//   B        leave the video         L3           mute
//   L1 / R1  back / forward          R3           show / hide chat
//   D-pad left / right  seek in past broadcasts and clips (hold for faster)
//
// Everything Twitch-specific is in TWITCH below. When Twitch changes its
// site and something is not found, that button does nothing.
if (window.top === window) {
  const TWITCH = {
    // A button that shows or hides chat; Twitch has it in the player controls.
    chatToggle: 'button[aria-label$=" chat" i]',
    // Visually hidden button that shows the player controls, found by its
    // label or its text (Twitch has used both).
    showControls: /^show player controls$/i,
    // Its partner: the controls stay up until it is pressed.
    hideControls: /^hide player controls$/i,
  };

  const byName = (pattern) => [...document.querySelectorAll("button")].find((b) =>
    pattern.test((b.getAttribute("aria-label") || b.textContent || "").trim()));

  const BUTTON = {
    A: 0, B: 1, X: 2, Y: 3, L1: 4, R1: 5, VIEW: 8, MENU: 9, L3: 10, R3: 11,
    UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
  };
  const VOLUME_STEP = 0.1;
  const SEEK_STEPS = [[0, 10], [2000, 30], [5000, 60]]; // [held ms, seconds]
  const REPEAT_DELAY = 400; // ms held before a seek button repeats
  const REPEAT_EVERY = 250;
  const SEEK_COMMIT = 600; // ms after the last seek press before the jump

  // The video being watched: the largest one covering at least half the
  // page's width and height. None on lists and menus.
  function watchedVideo() {
    let best = null;
    let bestArea = 0;
    for (const v of document.querySelectorAll("video")) {
      const r = v.getBoundingClientRect();
      if (r.width < innerWidth / 2 || r.height < innerHeight / 2) continue;
      if (r.width * r.height > bestArea) { best = v; bestArea = r.width * r.height; }
    }
    return best;
  }

  const isLive = (v) => !Number.isFinite(v.duration);

  // ---- overlay: seek bar, volume level, "Live" tag ----------------------
  let overlay = null;
  function ui() {
    if (overlay?.host.isConnected) return overlay;
    const host = document.createElement("deck-tv-remote");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host { all: initial; position: fixed; z-index: 2147483647; pointer-events: none;
              font: 600 14px/1.2 system-ui, sans-serif; color: #fff; }
      .box { position: absolute; display: none; background: rgba(0,0,0,.75);
             border-radius: 8px; padding: 8px 12px; }
      .box.on { display: block; }
      #seek { left: 16px; right: 16px; bottom: 16px; }
      #track { height: 4px; background: rgba(255,255,255,.3); border-radius: 2px; margin-top: 6px; position: relative; }
      #now { position: absolute; top: 0; bottom: 0; left: 0; background: rgba(255,255,255,.6); border-radius: 2px; }
      #target { position: absolute; top: -4px; width: 12px; height: 12px; margin-left: -6px;
                background: #a970ff; border-radius: 50%; }
      #volume, #live { top: 16px; left: 16px; }
      #live { background: #e91916; }
    </style>
    <div class="box" id="seek"><span id="times"></span>
      <div id="track"><div id="now"></div><div id="target"></div></div></div>
    <div class="box" id="volume"></div>
    <div class="box" id="live">Live</div>`;
    (document.body || document.documentElement).appendChild(host);
    const $ = (id) => root.getElementById(id);
    overlay = { host, seek: $("seek"), times: $("times"), now: $("now"), target: $("target"),
                volume: $("volume"), live: $("live"), timers: {} };
    return overlay;
  }

  // Lay the overlay over the video and show one of its boxes for a while.
  function flash(name, ms = 1500) {
    const o = ui();
    const v = watchedVideo();
    const r = v ? v.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    Object.assign(o.host.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    o[name].classList.add("on");
    clearTimeout(o.timers[name]);
    if (ms) o.timers[name] = setTimeout(() => o[name].classList.remove("on"), ms);
  }

  const clock = (s) => {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600);
    const m = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
    return `${h ? `${h}:` : ""}${m}:${String(s % 60).padStart(2, "0")}`;
  };

  // ---- player actions ---------------------------------------------------
  function playPause(v) {
    if (v.paused) v.play().catch(() => {}); else v.pause();
  }

  // Twitch's player mutes by also setting the volume to 0 a moment later,
  // and puts it back when unmuted. So the remote keeps the volume it had
  // before muting, restores that itself, and labels what it set rather
  // than what the player reports right then.
  const volumeBeforeMute = new WeakMap();

  function showVolume(text) {
    ui().volume.textContent = text;
    flash("volume");
  }

  function unmute(v) {
    const volume = v.volume || volumeBeforeMute.get(v) || 0.5;
    v.muted = false;
    v.volume = volume;
    return volume;
  }

  function setVolume(v, change) {
    const current = v.muted ? unmute(v) : v.volume;
    const volume = Math.min(1, Math.max(0, Math.round((current + change) * 10) / 10));
    v.volume = volume;
    showVolume(volume === 0 ? "Muted" : `Volume ${Math.round(volume * 100)}%`);
  }

  function toggleMute(v) {
    if (v.muted) {
      showVolume(`Unmuted, volume ${Math.round(unmute(v) * 100)}%`);
    } else {
      if (v.volume) volumeBeforeMute.set(v, v.volume);
      v.muted = true;
      showVolume("Muted");
    }
  }

  // Twitch shows its chat button only with the player controls on screen,
  // so show them first when it is not there, wait for it a moment, and hide
  // the controls again after (shown this way, they stay until hidden).
  function toggleChat() {
    const button = document.querySelector(TWITCH.chatToggle);
    if (button) { button.click(); return; }
    const show = byName(TWITCH.showControls);
    if (!show) return;
    show.click();
    const hide = () => byName(TWITCH.hideControls)?.click();
    let tries = 10;
    const retry = () => {
      const late = document.querySelector(TWITCH.chatToggle);
      if (late) { late.click(); setTimeout(hide, 50); } else if (--tries > 0) setTimeout(retry, 50); else hide();
    };
    setTimeout(retry, 50);
  }

  // Seeking previews the target on the bar; the video jumps once, after the
  // last press, so holding the button does not make it buffer at every step.
  const seek = { video: null, target: 0, timer: 0 };

  function seekBy(v, seconds) {
    if (isLive(v)) { flash("live"); return; }
    if (seek.video !== v) { seek.video = v; seek.target = v.currentTime; }
    seek.target = Math.min(Math.max(seek.target + seconds, 0), Math.max(v.duration - 1, 0));
    const o = ui();
    o.times.textContent = `${clock(v.currentTime)} → ${clock(seek.target)} / ${clock(v.duration)}`;
    o.now.style.width = `${(v.currentTime / v.duration) * 100}%`;
    o.target.style.left = `${(seek.target / v.duration) * 100}%`;
    flash("seek", 0);
    clearTimeout(seek.timer);
    seek.timer = setTimeout(commitSeek, SEEK_COMMIT);
  }

  function commitSeek() {
    const v = seek.video;
    seek.video = null;
    if (v && v.isConnected) v.currentTime = seek.target;
    const o = ui();
    clearTimeout(o.timers.seek);
    o.timers.seek = setTimeout(() => o.seek.classList.remove("on"), 1000);
  }

  const seekStep = (heldFor) => SEEK_STEPS.filter(([after]) => heldFor >= after).pop()[1];

  // ---- buttons ----------------------------------------------------------
  // On every page.
  const ALWAYS = {
    [BUTTON.L1]: () => history.back(),
    [BUTTON.R1]: () => history.forward(),
  };
  // While a video is being watched.
  const WATCHING = {
    [BUTTON.A]: playPause,
    [BUTTON.B]: () => history.back(),
    [BUTTON.VIEW]: (v) => setVolume(v, -VOLUME_STEP),
    [BUTTON.MENU]: (v) => setVolume(v, VOLUME_STEP),
    [BUTTON.L3]: toggleMute,
    [BUTTON.R3]: toggleChat,
  };
  // Seek buttons: direction, and they repeat while held.
  const SEEK = { [BUTTON.LEFT]: -1, [BUTTON.RIGHT]: 1 };

  function press(index, heldFor) {
    if (heldFor === 0 && ALWAYS[index]) { ALWAYS[index](); return; }
    const v = watchedVideo();
    if (!v) return;
    if (SEEK[index]) { seekBy(v, SEEK[index] * seekStep(heldFor)); return; }
    if (heldFor === 0 && WATCHING[index]) WATCHING[index](v);
  }

  // Poll the controller each frame; act on a press, and repeat the seek
  // buttons while they are held.
  const held = new Map(); // "pad:button" -> { since, next }
  let polling = false;

  function poll(now) {
    const pads = [...navigator.getGamepads()].filter(Boolean);
    for (const pad of pads) {
      pad.buttons.forEach((button, index) => {
        const key = `${pad.index}:${index}`;
        const state = held.get(key);
        if (!button.pressed) { held.delete(key); return; }
        if (!state) {
          held.set(key, { since: now, next: now + REPEAT_DELAY });
          press(index, 0);
        } else if (SEEK[index] && now >= state.next) {
          state.next = now + REPEAT_EVERY;
          press(index, now - state.since);
        }
      });
    }
    polling = pads.length > 0;
    if (polling) requestAnimationFrame(poll);
  }

  function startPolling() {
    if (!polling) { polling = true; requestAnimationFrame(poll); }
  }
  addEventListener("gamepadconnected", startPolling);
  if ([...navigator.getGamepads()].some(Boolean)) startPolling();
}
