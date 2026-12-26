// Live check against Twitch itself: does m.twitch.tv still have everything
// the controller remote relies on? Opens the real site in headless Chrome
// set up like the Deck (deck-tv's Android user agent, 854×534 CSS px,
// touch) and looks for each entry of the TWITCH table in remote.js, which
// is read from the file so the check can't drift from the remote.
//
// Needs network; CI runs it daily and on demand (.github/workflows/
// twitch-live.yml), not on every pull request. It only reads pages, signed
// out, like any visitor.
// Run: node --test tests/live/*.test.mjs   (needs Chrome or Chromium; CHROME=path)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "../browser/chrome.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SITE = "https://m.twitch.tv";

// From the launcher and the remote, as the Deck uses them.
const USER_AGENT = readFileSync(join(root, "deck/bin/twitch"), "utf8").match(/^USER_AGENT="(.+)"$/m)[1];
const TWITCH = readFileSync(join(root, "deck/osk-extension/remote.js"), "utf8")
  .match(/const TWITCH = (\{[\s\S]*?\n {2}\});/)[1];

// In the page: the table, and lookups the way remote.js does them.
const HELPERS = `
  window.__T = ${TWITCH};
  window.__byName = (pattern) => [...document.querySelectorAll("button")].find((b) =>
    pattern.test((b.getAttribute("aria-label") || b.textContent || "").trim()));
  window.__waitFor = (find, ms = 8000) => new Promise((resolve) => {
    const end = Date.now() + ms;
    const tick = () => { const hit = find(); if (hit || Date.now() > end) resolve(hit || null); else setTimeout(tick, 100); };
    tick();
  });
`;

let browser;
let channel = null; // a live channel found on the way
let vod = null; // one of its past broadcasts

before(async () => {
  browser = await launch({ addon: false });
  await browser.send("Emulation.setUserAgentOverride", { userAgent: USER_AGENT, platform: "Android" });
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 854, height: 534, deviceScaleFactor: 1.5, mobile: true });
  await browser.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: HELPERS });
});
after(async () => { await browser?.close(); });

async function visit(path) {
  await browser.goto(SITE + path, 2500);
  // Twitch's cookie banner, when it shows, covers the page; accept it.
  await browser.eval(`[...document.querySelectorAll("button")].find((b) => /^accept/i.test(b.textContent.trim()))?.click(); true`);
}

const has = (expr, ms) => browser.eval(`__waitFor(() => ${expr}, ${ms || 8000}).then(Boolean)`);

test("home: the bottom bar's link to Browse", async () => {
  await visit("/");
  assert.ok(await has(`document.querySelector(__T.browseLink)`), `no ${"browseLink"} on the home page`);
});

test("Browse: the search box", async () => {
  await visit("/directory");
  assert.ok(await has(`document.querySelector(__T.searchBox)`), "no searchBox on Browse");
});

test("browsePath: loading it shows the search box too", async () => {
  await visit("/");
  await visit(await browser.eval("__T.browsePath"));
  assert.ok(await has(`document.querySelector(__T.searchBox)`), "no searchBox at TWITCH.browsePath");
});

test("a live channel can be found", async () => {
  await visit("/directory/all");
  // Stream cards link to the channel's home page, /<channel>/home.
  channel = await browser.eval(`__waitFor(() => [...document.querySelectorAll("a[href]")]
    .map((a) => (a.getAttribute("href").match(/^\\/([A-Za-z0-9_]{3,25})\\/home$/) || [])[1]).find(Boolean))`);
  assert.ok(channel, "no live channel links on /directory/all");
});

test("live channel: a live video, chat, and the player controls", async (t) => {
  if (!channel) return t.skip("no live channel found");
  await visit(`/${channel}`);
  assert.ok(await has(`[...document.querySelectorAll("video")].some((v) => !Number.isFinite(v.duration))`, 15000),
    `no live <video> on /${channel}`);
  assert.ok(await has(`document.querySelector(__T.skip)`), "the chat selectors in TWITCH.skip match nothing");
  // TWITCH.skip lists two selectors, and either one passes the line above.
  // Signed out, Twitch shows chat's lines but not its input box or the Cheer
  // and Emote buttons (skipNames), so only the lines can be checked here.
  assert.ok(await has(`__T.skip.includes('[data-a-target="chat-scroller"]') && document.querySelector('[data-a-target="chat-scroller"]')`),
    "chat's lines are no longer TWITCH.skip's chat-scroller");
  assert.ok(await has(`__byName(__T.showControls)`), "no showControls button");
  await browser.eval(`__byName(__T.showControls).click(); true`);
  assert.ok(await has(`document.querySelector(__T.controls)`, 3000), "showControls didn't bring up TWITCH.controls");
  assert.ok(await has(`document.querySelector(__T.chatToggle)`, 3000), "no chatToggle among the player controls");
  assert.ok(await has(`__byName(__T.hideControls)`, 3000), "no hideControls button");
  await browser.eval(`__byName(__T.hideControls).click(); true`);
  assert.ok(await has(`!document.querySelector(__T.controls)`, 3000), "hideControls didn't put the controls away");
});

test("live channel: stream info with the channel's home page", async (t) => {
  if (!channel) return t.skip("no live channel found");
  assert.ok(await has(`document.querySelector(__T.streamInfo)`), "no streamInfo button");
  await browser.eval(`document.querySelector(__T.streamInfo).click(); true`);
  assert.ok(await has(`document.querySelector(__T.channelHome)`, 3000), "stream info has no channelHome link");
  assert.ok(await has(`__byName(__T.closeStreamInfo)`, 3000), "no closeStreamInfo button");
});

test("past broadcast: a video with an end, and the player controls", async (t) => {
  if (!channel) return t.skip("no live channel found");
  await visit(`/${channel}/videos?filter=archives`);
  vod = await browser.eval(`__waitFor(() => document.querySelector('a[href*="/videos/"]')?.getAttribute("href"))`);
  if (!vod) return t.skip(`${channel} has no past broadcasts listed`);
  await visit(vod);
  assert.ok(await has(`[...document.querySelectorAll("video")].some((v) => Number.isFinite(v.duration) && v.duration > 0)`, 15000),
    `no <video> with a finite duration on ${vod}`);
  const shown = await browser.eval(`!!document.querySelector(__T.controls)`);
  if (!shown) {
    assert.ok(await has(`__byName(__T.showControls)`), "no showControls button on a past broadcast");
    await browser.eval(`__byName(__T.showControls).click(); true`);
  }
  assert.ok(await has(`document.querySelector(__T.controls)`, 3000), "no TWITCH.controls on a past broadcast");
});

test("report what was checked", async (t) => {
  t.diagnostic(`channel: ${channel || "(none)"}; past broadcast: ${vod || "(none)"}`);
  await sleep(0);
});
