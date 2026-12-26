// Controller remote for Twitch's mobile site: the Deck's buttons work the
// site the way a TV app's remote does. Steam presents the controls as a
// standard gamepad, read here through the Gamepad API. Top page only.
//
// Watching (a video plays, nothing highlighted):
//   A        play / pause            View / Menu  player volume down / up
//   B        leave the video         L3           mute
//   D-pad left / right  seek in past broadcasts and clips (hold for faster)
//   D-pad up / down     show Twitch's player controls and highlight them
//                       and the buttons around the player
// Browsing (lists, menus, or the highlight is up):
//   D-pad    move the highlight      A  press it      B  back (over a video:
//                                                        hide the highlight)
// Everywhere:
//   L1 / R1  back / forward          R3  show / hide chat (while watching)
//   Y        search: Browse, its search box and the Steam keyboard
//   X        stream info (viewers, time live) with the channel's home page
//            highlighted; X again closes it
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
    // The player controls while they are on screen.
    controls: '[data-a-target="player-controls"]',
    // Stream info: the channel button opens a panel with the viewer count,
    // time live and a link to the channel's home page (profile, videos).
    streamInfo: 'button[aria-label^="Open channel metadata" i]',
    closeStreamInfo: /^close stream information$/i,
    channelHome: 'a[aria-label$=" home page" i]',
    // Never highlighted: chat lines, the chat box and the buttons beside it.
    skip: '[data-a-target="chat-scroller"], [data-a-target="chat-input"]',
    skipNames: /^(cheer|emote picker)$/i,
    // Search: the box on Browse, the bottom bar's link to Browse.
    searchBox: 'input[type="search"]',
    browseLink: 'a[href="/directory"]',
    browsePath: "/directory",
  };

  const byName = (pattern) => [...document.querySelectorAll("button")].find((b) =>
    pattern.test((b.getAttribute("aria-label") || b.textContent || "").trim()));

  const BUTTON = {
    A: 0, B: 1, X: 2, Y: 3, L1: 4, R1: 5, VIEW: 8, MENU: 9, L3: 10, R3: 11,
    UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
  };
  const VOLUME_STEP = 0.1;
  const HIGHLIGHT_IDLE = 5000; // ms: over a video, the highlight hides again
  const CARD_AREA = 10000; // px²: a target this big is a card's picture...
  const CARD_TEXT = 110; // px: ...and small targets this far below it belong to it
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
      :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;
              font: 600 14px/1.2 system-ui, sans-serif; color: #fff; }
      #stage { position: absolute; }
      #ring { position: absolute; display: none; border: 3px solid #a970ff; border-radius: 8px;
              box-shadow: 0 0 0 2px rgba(0,0,0,.6), 0 0 12px #a970ff; margin: -5px 0 0 -5px; }
      #ring.on { display: block; }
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
    <div id="stage">
      <div class="box" id="seek"><span id="times"></span>
        <div id="track"><div id="now"></div><div id="target"></div></div></div>
      <div class="box" id="volume"></div>
      <div class="box" id="live">Live</div>
    </div>
    <div id="ring"></div>`;
    (document.body || document.documentElement).appendChild(host);
    const $ = (id) => root.getElementById(id);
    overlay = { host, stage: $("stage"), seek: $("seek"), times: $("times"), now: $("now"),
                target: $("target"), volume: $("volume"), live: $("live"), ring: $("ring"), timers: {} };
    return overlay;
  }

  // Lay the overlay over the video and show one of its boxes for a while.
  function flash(name, ms = 1500) {
    const o = ui();
    const v = watchedVideo();
    const r = v ? v.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    Object.assign(o.stage.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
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

  // ---- highlight --------------------------------------------------------
  // What the D-pad can reach: links, buttons, fields and tabs that are on
  // the page (not hidden off-screen for screen readers), except chat. A
  // card counts once: the small links under its picture (title, channel,
  // game, tags) are left out, and A on the picture opens it.
  const TARGETS = 'a[href], button, input:not([type="hidden"]), textarea, select, [role="tab"], [role="button"], [role="link"]';
  const hl = { el: null, visible: false, lastInput: 0, pinnedControls: false };

  function usable(el) {
    if (el.disabled || el.closest(TWITCH.skip) || el.closest("[aria-hidden='true']")) return false;
    if (TWITCH.skipNames.test((el.getAttribute("aria-label") || el.textContent || "").trim())) return false;
    if (el.parentElement?.closest(TARGETS)) return false; // inside another target
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.right < -1000 || r.bottom < -3000) return false;
    return el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
  }

  function targets() {
    const all = [...document.querySelectorAll(TARGETS)].filter(usable)
      .map((el) => ({ el, r: el.getBoundingClientRect() }));
    const cards = all.filter((t) => t.r.width * t.r.height >= CARD_AREA);
    return all.filter((t) => t.r.width * t.r.height >= CARD_AREA || !cards.some(({ r }) => {
      const x = t.r.left + t.r.width / 2, y = t.r.top + t.r.height / 2;
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom + CARD_TEXT;
    }));
  }

  const onScreen = (r) => r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;

  // Where the highlight starts: the biggest target on screen (on lists,
  // the first card), top-left first among equals.
  function firstTarget(list = targets()) {
    const seen = list.filter((t) => onScreen(t.r));
    const pool = seen.length ? seen : list;
    pool.sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height || a.r.top - b.r.top || a.r.left - b.r.left);
    return pool[0]?.el || null;
  }

  // The nearest target in a direction from a rectangle. Only targets whose
  // middle is past that side of the rectangle count; the score is the
  // distance along the direction plus three times the gap across it (zero
  // when they line up).
  function nextTarget(from, [dx, dy], list = targets()) {
    const cx = from.left + from.width / 2, cy = from.top + from.height / 2;
    const edge = dx > 0 ? from.right : dx < 0 ? from.left : dy > 0 ? from.bottom : from.top;
    let best = null, bestScore = Infinity;
    for (const t of list) {
      const tx = t.r.left + t.r.width / 2, ty = t.r.top + t.r.height / 2;
      if (((dx ? tx : ty) - edge) * (dx || dy) <= 0) continue;
      const along = dx ? (tx - cx) * dx : (ty - cy) * dy;
      const gap = dx
        ? Math.max(0, Math.max(t.r.top, from.top) - Math.min(t.r.bottom, from.bottom))
        : Math.max(0, Math.max(t.r.left, from.left) - Math.min(t.r.right, from.right));
      const score = along + 3 * gap + 0.1 * Math.abs(dx ? ty - cy : tx - cx);
      if (score < bestScore) { best = t.el; bestScore = score; }
    }
    return best;
  }

  function highlight(el) {
    if (!el) return;
    hl.el = el;
    hl.visible = true;
    hl.lastInput = performance.now();
    if (!onScreen(el.getBoundingClientRect())) el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    drawRing();
  }

  function hideHighlight() {
    hl.visible = false;
    if (overlay) overlay.ring.classList.remove("on");
    if (hl.pinnedControls) { // put away the player controls we brought up
      hl.pinnedControls = false;
      byName(TWITCH.hideControls)?.click();
    }
  }

  const highlighting = () => hl.visible && hl.el?.isConnected;

  // Follow the highlighted target as the page scrolls; drop it when the
  // page has moved on.
  function drawRing() {
    if (!hl.visible) return;
    if (!hl.el?.isConnected) { hideHighlight(); return; }
    const r = hl.el.getBoundingClientRect();
    const o = ui();
    Object.assign(o.ring.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
    o.ring.classList.add("on");
  }

  function move(direction) {
    if (!highlighting()) { highlight(firstTarget()); return; }
    hl.lastInput = performance.now();
    highlight(nextTarget(hl.el.getBoundingClientRect(), direction) || hl.el);
  }

  // From watching: bring up Twitch's player controls (they hold Settings,
  // pause, mute, chat, full screen; with chat hidden, nothing else is on
  // screen), then highlight the nearest target above or below the middle
  // of the video, or the first one when there is none that way. The
  // controls go away again with the highlight.
  function highlightFromVideo(v, direction) {
    const pick = () => {
      const r = v.getBoundingClientRect();
      const middle = { left: r.left + r.width / 2, top: r.top + r.height / 2, width: 0, height: 0,
                       right: r.left + r.width / 2, bottom: r.top + r.height / 2 };
      const list = targets();
      highlight(nextTarget(middle, direction, list) || firstTarget(list));
    };
    const show = !document.querySelector(TWITCH.controls) && byName(TWITCH.showControls);
    if (!show) { pick(); return; }
    show.click();
    hl.pinnedControls = true;
    hl.lastInput = performance.now();
    let tries = 10;
    const wait = () => {
      if (document.querySelector(TWITCH.controls) || --tries <= 0) pick(); else setTimeout(wait, 50);
    };
    setTimeout(wait, 50);
  }

  function openKeyboard() {
    chrome.runtime.sendMessage("open-keyboard").catch(() => {});
  }

  function activate(el) {
    if (el.matches("input, textarea")) { el.focus(); openKeyboard(); } else el.click();
  }

  addEventListener("pointerdown", hideHighlight, true);

  // ---- stream info ------------------------------------------------------
  // X opens Twitch's stream info panel and highlights the link to the
  // channel's home page; X again (or B, or the highlight timing out)
  // closes it. Shown this way the panel keeps the player controls up, so
  // closing it puts those away too.
  function toggleStreamInfo() {
    const close = byName(TWITCH.closeStreamInfo);
    if (close) {
      close.click();
      if (hl.pinnedControls) { hl.pinnedControls = false; byName(TWITCH.hideControls)?.click(); }
      hideHighlight();
      return;
    }
    const open = document.querySelector(TWITCH.streamInfo);
    if (!open) return;
    open.click();
    hl.pinnedControls = true;
    let tries = 20;
    const wait = () => {
      const home = document.querySelector(TWITCH.channelHome);
      if (home && usable(home)) highlight(home);
      else if (--tries > 0) setTimeout(wait, 50);
    };
    setTimeout(wait, 50);
  }

  // ---- search -----------------------------------------------------------
  // Y opens Browse with its search box focused and the Steam keyboard up.
  // Getting to Browse may load a new page, so a note in sessionStorage
  // asks the next page to finish the job.
  const SEARCH_NOTE = "deck-tv-search";

  function focusSearch(box) {
    sessionStorage.removeItem(SEARCH_NOTE);
    highlight(box);
    box.focus();
    openKeyboard();
  }

  function waitForSearchBox(tries = 80) {
    const box = document.querySelector(TWITCH.searchBox);
    if (box && usable(box)) focusSearch(box);
    else if (tries > 0) setTimeout(() => waitForSearchBox(tries - 1), 100);
    else sessionStorage.removeItem(SEARCH_NOTE);
  }

  function search() {
    const box = document.querySelector(TWITCH.searchBox);
    if (box && usable(box)) { focusSearch(box); return; }
    sessionStorage.setItem(SEARCH_NOTE, String(Date.now()));
    const link = document.querySelector(TWITCH.browseLink);
    if (link) link.click(); else location.assign(TWITCH.browsePath);
    waitForSearchBox();
  }

  if (Date.now() - Number(sessionStorage.getItem(SEARCH_NOTE) || 0) < 10000) {
    if (document.readyState === "loading") addEventListener("DOMContentLoaded", () => waitForSearchBox());
    else waitForSearchBox();
  }

  // ---- buttons ----------------------------------------------------------
  // On every page.
  const ALWAYS = {
    [BUTTON.L1]: () => history.back(),
    [BUTTON.R1]: () => history.forward(),
    [BUTTON.Y]: search,
    [BUTTON.X]: toggleStreamInfo,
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
  // The D-pad as directions for the highlight; these repeat too.
  const DIRECTION = {
    [BUTTON.UP]: [0, -1], [BUTTON.DOWN]: [0, 1], [BUTTON.LEFT]: [-1, 0], [BUTTON.RIGHT]: [1, 0],
  };

  function press(index, heldFor) {
    const first = heldFor === 0;
    if (first && ALWAYS[index]) { ALWAYS[index](); return; }
    const v = watchedVideo();
    if (v && !highlighting()) { // watching
      if (SEEK[index]) seekBy(v, SEEK[index] * seekStep(heldFor));
      else if (first && DIRECTION[index]) highlightFromVideo(v, DIRECTION[index]);
      else if (first && WATCHING[index]) WATCHING[index](v);
      return;
    }
    // browsing, or the highlight is up over a video
    if (DIRECTION[index]) { move(DIRECTION[index]); return; }
    if (!first) return;
    if (index === BUTTON.A) {
      if (highlighting()) { hl.lastInput = performance.now(); activate(hl.el); } else move(null);
    } else if (index === BUTTON.B) {
      if (v) hideHighlight(); else history.back();
    } else if (v && WATCHING[index]) {
      WATCHING[index](v); // volume, mute and chat keep working
    }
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
        } else if (DIRECTION[index] && now >= state.next) {
          state.next = now + REPEAT_EVERY;
          press(index, now - state.since);
        }
      });
    }
    if (hl.visible && watchedVideo() && now - hl.lastInput > HIGHLIGHT_IDLE) hideHighlight();
    drawRing();
    polling = pads.length > 0;
    if (polling) requestAnimationFrame(poll);
  }

  function startPolling() {
    if (!polling) { polling = true; requestAnimationFrame(poll); }
  }
  addEventListener("gamepadconnected", startPolling);
  if ([...navigator.getGamepads()].some(Boolean)) startPolling();
}
