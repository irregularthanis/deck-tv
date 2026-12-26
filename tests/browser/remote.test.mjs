// Browser tests for the controller remote (deck/osk-extension/remote.js),
// in headless Chrome against hand-written stand-in pages.
// Run: node --test tests/browser/*.test.mjs   (needs Chrome or Chromium; CHROME=path)
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { launch, BUTTON, sleep } from "./chrome.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const video = (prop) => browser.eval(`document.querySelector("video").${prop}`);

// A past broadcast, paused at 100 s so seek results are exact.
async function openVod(query = "") {
  await browser.open(`vod.html${query}`);
  await browser.eval(`new Promise((resolve) => {
    const v = document.querySelector("video");
    const ready = () => { v.pause(); v.currentTime = 100; v.addEventListener("seeked", () => { window.seeks = 0; resolve(); }, { once: true }); };
    if (v.readyState >= 1) ready(); else v.addEventListener("loadedmetadata", ready, { once: true });
  })`);
}

const SETTLE = 900; // longer than the remote's wait before it jumps

test.describe("seeking a past broadcast", () => {
  beforeEach(() => openVod());

  test("right jumps 10 s forward, once the button is let go", async () => {
    await browser.tap(BUTTON.RIGHT);
    assert.equal(await video("currentTime"), 100, "no jump while the preview is up");
    assert.match(await browser.overlay("seek"), /1:40 → 1:50 \/ 5:00/);
    await sleep(SETTLE);
    assert.equal(await video("currentTime"), 110);
    assert.equal(await browser.eval("window.seeks"), 1);
  });

  test("left jumps 10 s back", async () => {
    await browser.tap(BUTTON.LEFT);
    await sleep(SETTLE);
    assert.equal(await video("currentTime"), 90);
  });

  test("quick presses add up to one jump", async () => {
    for (let i = 0; i < 3; i++) await browser.tap(BUTTON.RIGHT);
    assert.match(await browser.overlay("seek"), /→ 2:10/);
    await sleep(SETTLE);
    assert.equal(await video("currentTime"), 130);
    assert.equal(await browser.eval("window.seeks"), 1);
  });

  test("holding seeks further, and the steps grow", async () => {
    await browser.hold(BUTTON.RIGHT, 2700);
    await sleep(SETTLE);
    const t = await video("currentTime");
    // 10 s on the press, 10 s repeats until 2 s held, then 30 s repeats
    assert.ok(t >= 100 + 10 + 6 * 10 + 30, `got ${t}`);
    assert.ok(t <= 100 + 10 + 7 * 10 + 4 * 30, `got ${t}`);
    assert.equal(await browser.eval("window.seeks"), 1, "one jump for the whole hold");
  });

  test("seeking stops at the start", async () => {
    await browser.hold(BUTTON.LEFT, 2700);
    await sleep(SETTLE);
    assert.equal(await video("currentTime"), 0);
  });

  test("seeking stops before the end", async () => {
    await browser.eval(`document.querySelector("video").currentTime = 290`);
    await sleep(200);
    await browser.tap(BUTTON.RIGHT);
    await sleep(SETTLE);
    assert.equal(await video("currentTime"), 299);
  });

  test("the bar hides after the jump", async () => {
    await browser.tap(BUTTON.RIGHT);
    await sleep(SETTLE + 1200);
    assert.equal(await browser.overlay("seek"), "");
  });
});

test.describe("player buttons", () => {
  beforeEach(() => openVod());

  test("A plays and pauses", async () => {
    await browser.tap(BUTTON.A);
    await sleep(200);
    assert.equal(await video("paused"), false);
    await browser.tap(BUTTON.A);
    assert.equal(await video("paused"), true);
  });

  test("View and Menu turn the volume down and up", async () => {
    await browser.eval(`document.querySelector("video").volume = 0.5`);
    await browser.tap(BUTTON.VIEW);
    assert.equal(await video("volume"), 0.4);
    assert.equal(await browser.overlay("volume"), "Volume 40%");
    await browser.tap(BUTTON.MENU);
    await browser.tap(BUTTON.MENU);
    assert.equal(await video("volume"), 0.6);
  });

  test("volume stays between 0 and 100%", async () => {
    await browser.eval(`document.querySelector("video").volume = 0.9`);
    await browser.tap(BUTTON.MENU);
    await browser.tap(BUTTON.MENU);
    assert.equal(await video("volume"), 1);
    await browser.eval(`document.querySelector("video").volume = 0.1`);
    await browser.tap(BUTTON.VIEW);
    await browser.tap(BUTTON.VIEW);
    assert.equal(await video("volume"), 0);
    assert.equal(await browser.overlay("volume"), "Muted");
  });

  test("L3 mutes and unmutes; volume buttons unmute", async () => {
    await browser.tap(BUTTON.L3);
    assert.equal(await video("muted"), true);
    assert.equal(await browser.overlay("volume"), "Muted");
    await browser.tap(BUTTON.L3);
    assert.equal(await video("muted"), false);
    await browser.tap(BUTTON.L3);
    await browser.tap(BUTTON.MENU);
    assert.equal(await video("muted"), false);
  });

  test("L3 says when it unmutes", async () => {
    await browser.eval(`document.querySelector("video").volume = 0.5`);
    await browser.tap(BUTTON.L3);
    assert.equal(await browser.overlay("volume"), "Muted");
    await browser.tap(BUTTON.L3);
    assert.equal(await browser.overlay("volume"), "Unmuted, volume 50%");
    await browser.tap(BUTTON.MENU);
    assert.equal(await browser.overlay("volume"), "Volume 60%");
  });

  test("L3 with Twitch's way of muting: says Unmuted, gets the volume back", async () => {
    await openVod("?twitchMute=1");
    await browser.eval(`document.querySelector("video").volume = 0.5`);
    await browser.tap(BUTTON.L3);
    assert.equal(await browser.overlay("volume"), "Muted");
    await sleep(300); // the player has now set the volume to 0
    assert.equal(await video("volume"), 0);
    await browser.tap(BUTTON.L3);
    assert.equal(await browser.overlay("volume"), "Unmuted, volume 50%");
    await sleep(300);
    assert.equal(await video("muted"), false);
    assert.equal(await video("volume"), 0.5);
  });

  test("volume buttons unmute with Twitch's way of muting, from the old volume", async () => {
    await openVod("?twitchMute=1");
    await browser.eval(`document.querySelector("video").volume = 0.5`);
    await browser.tap(BUTTON.L3);
    await sleep(300);
    await browser.tap(BUTTON.MENU);
    assert.equal(await browser.overlay("volume"), "Volume 60%");
    await sleep(300);
    assert.equal(await video("muted"), false);
    assert.equal(await video("volume"), 0.6);
  });

  test("R3 shows the player controls and presses the chat button", async () => {
    await browser.tap(BUTTON.R3);
    await sleep(300);
    assert.equal(await browser.eval("window.controlsShown"), 1);
    assert.equal(await browser.eval("window.chatToggles"), 1);
  });

  test("R3 presses the chat button directly when it is on screen", async () => {
    await browser.eval(`document.querySelector('[aria-label="Show player controls"]').click()`);
    await browser.tap(BUTTON.R3);
    await sleep(300);
    assert.equal(await browser.eval("window.controlsShown"), 1);
    assert.equal(await browser.eval("window.chatToggles"), 1);
  });

  test("R3 finds the show-controls button by its text", async () => {
    await openVod("?show=text");
    await browser.tap(BUTTON.R3);
    await sleep(300);
    assert.equal(await browser.eval("window.controlsShown"), 1);
    assert.equal(await browser.eval("window.chatToggles"), 1);
  });

  test("R3 waits for a chat button that appears late", async () => {
    await openVod("?chatDelay=250");
    await browser.tap(BUTTON.R3);
    await sleep(700);
    assert.equal(await browser.eval("window.chatToggles"), 1);
  });

  test("R3 gives up quietly when no chat button appears", async () => {
    await openVod("?chatDelay=-1");
    await browser.tap(BUTTON.R3);
    await sleep(800);
    assert.equal(await browser.eval("window.controlsShown"), 1);
    assert.equal(await browser.eval("window.chatToggles"), 0);
    assert.equal(await browser.eval("JSON.stringify(window.__scriptErrors || [])"), "[]");
  });

  test("R3 hides the controls again when it had to show them", async () => {
    await browser.tap(BUTTON.R3);
    await sleep(400);
    assert.equal(await browser.eval("window.chatToggles"), 1);
    assert.equal(await browser.eval("window.controlsHidden"), 1);
  });

  test("R3 leaves controls alone that were already on screen", async () => {
    await browser.eval(`document.querySelector('[aria-label="Show player controls"]').click()`);
    await browser.tap(BUTTON.R3);
    await sleep(400);
    assert.equal(await browser.eval("window.chatToggles"), 1);
    assert.equal(await browser.eval("window.controlsHidden"), 0);
  });

  test("R3 hides the controls even when no chat button appears", async () => {
    await openVod("?chatDelay=-1");
    await browser.tap(BUTTON.R3);
    await sleep(900);
    assert.equal(await browser.eval("window.controlsHidden"), 1);
  });

  test("B leaves the video", async () => {
    await browser.tap(BUTTON.B);
    assert.deepEqual(await browser.eval("window.__history"), ["back"]);
  });
});

test.describe("live stream", () => {
  beforeEach(async () => {
    await browser.open("live.html");
    await sleep(500);
  });

  test("left and right do not seek, and say it is live", async () => {
    await browser.tap(BUTTON.RIGHT);
    await browser.tap(BUTTON.LEFT);
    assert.equal(await browser.overlay("live"), "Live");
    assert.equal(await browser.overlay("seek"), "");
    await sleep(SETTLE);
    assert.equal(await browser.eval("window.seeks"), 0);
  });

  test("A pauses a live stream too", async () => {
    await browser.tap(BUTTON.A);
    assert.equal(await video("paused"), true);
  });
});

test.describe("pages without a video being watched", () => {
  beforeEach(() => browser.open("list.html"));

  // A, B and the D-pad act on lists since the navigation (see navigation.test.mjs).
  test("player buttons do nothing", async () => {
    for (const b of [BUTTON.L3, BUTTON.MENU, BUTTON.VIEW, BUTTON.R3]) await browser.tap(b);
    await sleep(SETTLE);
    assert.deepEqual(await browser.eval("window.__history"), []);
    assert.equal(await video("muted"), true);
    assert.equal(await browser.eval(`!!document.querySelector("deck-tv-remote")`), false);
  });

  test("L1 goes back and R1 forward, one step per press", async () => {
    await browser.hold(BUTTON.L1, 600);
    await browser.tap(BUTTON.R1);
    assert.deepEqual(await browser.eval("window.__history"), ["back", "forward"]);
  });
});

test("the add-on's scripts load on every test page", async () => {
  for (const page of ["vod.html", "live.html", "list.html"]) {
    await browser.open(page);
    assert.equal(await browser.eval("JSON.stringify(window.__scriptErrors || [])"), "[]", page);
  }
});

test("L1 and R1 also work while watching", async () => {
  await openVod();
  await browser.tap(BUTTON.L1);
  await browser.tap(BUTTON.R1);
  assert.deepEqual(await browser.eval("window.__history"), ["back", "forward"]);
});
