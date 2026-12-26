// Browser tests for the remote's navigation (deck/osk-extension/remote.js):
// the D-pad highlight, A and B on lists, Y for search. Headless Chrome,
// hand-written stand-in pages, a simulated controller.
// Run: node --test tests/browser/*.test.mjs   (needs Chrome or Chromium; CHROME=path)
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { launch, BUTTON, sleep } from "./chrome.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const clicked = () => browser.eval("window.clicked");
const SCROLL = 700; // smooth scrolling into view

test.describe("highlight on a list", () => {
  beforeEach(() => browser.open("home.html"));

  test("starts hidden; the first D-pad press shows it on the first card", async () => {
    assert.equal(await browser.highlighted(), null);
    await browser.tap(BUTTON.DOWN);
    assert.equal(await browser.highlighted(), "card-0-0");
  });

  test("A first shows the highlight, without pressing anything", async () => {
    await browser.tap(BUTTON.A);
    assert.equal(await browser.highlighted(), "card-0-0");
    assert.deepEqual(await clicked(), []);
  });

  test("right and left move along a row, one card at a time", async () => {
    await browser.tap(BUTTON.RIGHT);
    await browser.tap(BUTTON.RIGHT);
    assert.equal(await browser.highlighted(), "card-0-1");
    await browser.tap(BUTTON.RIGHT);
    assert.equal(await browser.highlighted(), "card-0-2");
    await browser.tap(BUTTON.LEFT);
    assert.equal(await browser.highlighted(), "card-0-1");
  });

  test("a card's small links are never highlighted", async () => {
    await browser.tap(BUTTON.DOWN);
    const seen = new Set();
    for (const b of [BUTTON.RIGHT, BUTTON.RIGHT, BUTTON.DOWN, BUTTON.LEFT, BUTTON.UP, BUTTON.DOWN, BUTTON.DOWN]) {
      await browser.tap(b);
      seen.add(await browser.highlighted());
    }
    assert.ok(!seen.has("small"), [...seen].join(", "));
    assert.ok(!seen.has("(unknown)"), [...seen].join(", "));
  });

  test("down goes to the next row, up to the tabs and the top bar", async () => {
    await browser.tap(BUTTON.DOWN);
    await browser.tap(BUTTON.DOWN);
    assert.equal(await browser.highlighted(), "card-1-0");
    await browser.tap(BUTTON.UP);
    await browser.tap(BUTTON.UP);
    assert.match(await browser.highlighted(), /^tab-/);
    await browser.tap(BUTTON.UP);
    assert.match(await browser.highlighted(), /^(logo|bits)$/);
  });

  test("the bottom bar can be reached", async () => {
    await browser.tap(BUTTON.DOWN);
    for (let i = 0; i < 5; i++) await browser.tap(BUTTON.DOWN);
    await sleep(SCROLL);
    assert.match(await browser.highlighted(), /^nav-/);
  });

  test("moving to a card off screen scrolls its row", async () => {
    await browser.tap(BUTTON.DOWN);
    for (let i = 0; i < 4; i++) await browser.tap(BUTTON.RIGHT);
    await sleep(SCROLL);
    assert.equal(await browser.highlighted(), "card-0-4");
    assert.ok(await browser.eval(`document.querySelector("[data-test=row-0]").scrollLeft > 0`));
    assert.ok(await browser.eval(`(() => { const r = document.querySelector("[data-test='card-0-4']").getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth; })()`));
  });

  test("holding right keeps moving", async () => {
    await browser.tap(BUTTON.DOWN);
    await browser.hold(BUTTON.RIGHT, 1000);
    const card = await browser.highlighted();
    assert.match(card, /^card-0-[3-6]$/, card);
  });

  test("the highlight stays at the end of a row", async () => {
    await browser.tap(BUTTON.DOWN);
    await browser.tap(BUTTON.LEFT);
    assert.equal(await browser.highlighted(), "card-0-0");
  });

  test("A presses the highlighted card", async () => {
    await browser.tap(BUTTON.DOWN);
    await browser.tap(BUTTON.RIGHT);
    await browser.tap(BUTTON.A);
    assert.deepEqual(await clicked(), ["card-0-1"]);
  });

  test("B goes back", async () => {
    await browser.tap(BUTTON.DOWN);
    await browser.tap(BUTTON.B);
    assert.deepEqual(await browser.eval("window.__history"), ["back"]);
  });

  test("a touch hides the highlight; the D-pad brings it back", async () => {
    await browser.tap(BUTTON.DOWN);
    await browser.eval(`document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }))`);
    assert.equal(await browser.highlighted(), null);
    await browser.tap(BUTTON.DOWN);
    assert.equal(await browser.highlighted(), "card-0-0");
  });

  test("the highlight follows its card when the page scrolls", async () => {
    await browser.tap(BUTTON.DOWN);
    await browser.eval("scrollBy(0, 40)");
    await sleep(100);
    assert.equal(await browser.highlighted(), "card-0-0");
  });
});

test.describe("search", () => {
  test("Y on a list opens Browse, focuses search and asks for the keyboard", async () => {
    await browser.open("home.html");
    await browser.tap(BUTTON.Y);
    await sleep(1500); // Browse loads as a new page here
    assert.match(await browser.eval("location.pathname"), /browse\.html$/);
    assert.equal(await browser.eval(`document.activeElement.dataset.test`), "search");
    assert.deepEqual(await browser.eval("window.__messages"), ["open-keyboard"]);
    assert.equal(await browser.highlighted(), "search");
    assert.equal(await browser.eval(`sessionStorage.getItem("deck-tv-search")`), null);
  });

  test("Y on Browse goes straight to the search box", async () => {
    await browser.open("browse.html");
    await browser.tap(BUTTON.Y);
    assert.equal(await browser.eval(`document.activeElement.dataset.test`), "search");
    assert.deepEqual(await browser.eval("window.__messages"), ["open-keyboard"]);
  });

  test("A on the search box focuses it and asks for the keyboard", async () => {
    await browser.open("browse.html");
    await browser.tap(BUTTON.UP);
    await browser.tap(BUTTON.UP);
    assert.equal(await browser.highlighted(), "search");
    await browser.tap(BUTTON.A);
    assert.equal(await browser.eval(`document.activeElement.dataset.test`), "search");
    assert.deepEqual(await browser.eval("window.__messages"), ["open-keyboard"]);
  });
});

test.describe("highlight over a video", () => {
  beforeEach(async () => {
    await browser.open("channel.html");
    await sleep(400);
  });

  test("watching: no highlight until up or down", async () => {
    await browser.tap(BUTTON.A);
    assert.equal(await browser.eval(`document.querySelector("video").paused`), true, "A still pauses");
    assert.equal(await browser.highlighted(), null);
    await browser.tap(BUTTON.UP);
    await sleep(200);
    // the side panel's buttons or, since up/down bring them up, the player's
    assert.match(await browser.highlighted(), /^(channel|follow|subscribe|settings|pause|chat)$/);
  });

  test("chat and the chat box's buttons are never highlighted", async () => {
    await browser.tap(BUTTON.UP);
    const seen = new Set();
    for (const b of [BUTTON.DOWN, BUTTON.DOWN, BUTTON.RIGHT, BUTTON.DOWN, BUTTON.LEFT, BUTTON.DOWN, BUTTON.RIGHT, BUTTON.RIGHT]) {
      await browser.tap(b);
      seen.add(await browser.highlighted());
    }
    for (const no of ["chat-badge", "chat-user", "cheer", "emote", "(unknown)"]) assert.ok(!seen.has(no), [...seen].join(", "));
  });

  test("with the highlight up, A presses it instead of pausing", async () => {
    await browser.tap(BUTTON.UP);
    await sleep(200);
    const target = await browser.highlighted();
    await browser.tap(BUTTON.A);
    assert.deepEqual(await clicked(), [target]);
    assert.equal(await browser.eval(`document.querySelector("video").paused`), false);
  });

  test("with the highlight up, left and right move instead of seeking", async () => {
    await browser.tap(BUTTON.UP);
    await sleep(200);
    const before = await browser.highlighted();
    await browser.tap(BUTTON.RIGHT);
    assert.notEqual(await browser.highlighted(), before);
    assert.equal(await browser.overlay("live"), "", "no Live tag: not seeking");
  });

  test("B hides the highlight, without leaving; then B leaves", async () => {
    await browser.tap(BUTTON.UP);
    await browser.tap(BUTTON.B);
    assert.equal(await browser.highlighted(), null);
    assert.deepEqual(await browser.eval("window.__history"), []);
    await browser.tap(BUTTON.B);
    assert.deepEqual(await browser.eval("window.__history"), ["back"]);
  });

  test("volume keeps working with the highlight up", async () => {
    await browser.eval(`Object.assign(document.querySelector("video"), { muted: false, volume: 0.5 })`);
    await browser.tap(BUTTON.UP);
    await browser.tap(BUTTON.MENU);
    assert.equal(await browser.eval(`document.querySelector("video").volume`), 0.6);
  });

  test("the highlight hides by itself after five seconds", async () => {
    await browser.tap(BUTTON.UP);
    await sleep(3000);
    assert.notEqual(await browser.highlighted(), null);
    await sleep(2600);
    assert.equal(await browser.highlighted(), null);
  });
});

test.describe("player controls from watching", () => {
  beforeEach(async () => {
    await browser.open("vod.html"); // nothing else on the page: like a full-screen stream
    await sleep(300);
  });

  test("up brings up Twitch's controls and highlights one", async () => {
    await browser.tap(BUTTON.UP);
    await sleep(200);
    assert.equal(await browser.eval("window.controlsShown"), 1);
    assert.equal(await browser.highlighted(), "settings");
  });

  test("down highlights a control below the middle", async () => {
    await browser.tap(BUTTON.DOWN);
    await sleep(300);
    assert.equal(await browser.highlighted(), "chat");
  });

  test("the D-pad moves between the controls and A presses one", async () => {
    await browser.tap(BUTTON.UP);
    await sleep(200);
    await browser.tap(BUTTON.DOWN);
    assert.equal(await browser.highlighted(), "chat", "straight down from Settings");
    await browser.tap(BUTTON.LEFT);
    assert.equal(await browser.highlighted(), "pause");
    await browser.tap(BUTTON.A);
    assert.deepEqual(await browser.eval("window.clicked"), ["pause"]);
  });

  test("B hides the highlight and puts the controls away", async () => {
    await browser.tap(BUTTON.UP);
    await sleep(200);
    await browser.tap(BUTTON.B);
    assert.equal(await browser.highlighted(), null);
    assert.equal(await browser.eval("window.controlsHidden"), 1);
    assert.deepEqual(await browser.eval("window.__history"), [], "B did not leave");
  });

  test("the controls go away with the highlight after five seconds", async () => {
    await browser.tap(BUTTON.UP);
    await sleep(5600);
    assert.equal(await browser.highlighted(), null);
    assert.equal(await browser.eval("window.controlsHidden"), 1);
  });

  test("controls already on screen are not brought up again, nor put away", async () => {
    await browser.eval(`document.querySelector('[aria-label="Show player controls"]').click()`);
    await browser.tap(BUTTON.UP);
    await sleep(200);
    assert.equal(await browser.eval("window.controlsShown"), 1);
    assert.equal(await browser.highlighted(), "settings");
    await browser.tap(BUTTON.B);
    assert.equal(await browser.eval("window.controlsHidden"), 0);
  });
});

test.describe("stream info", () => {
  beforeEach(async () => {
    await browser.open("channel.html");
    await sleep(300);
  });
  const infoOpen = () => browser.eval(`!!document.querySelector("[data-test=info]")`);

  test("X opens stream info with the channel's home page highlighted", async () => {
    await browser.tap(BUTTON.X);
    await sleep(200);
    assert.equal(await infoOpen(), true);
    assert.equal(await browser.highlighted(), "home");
    await browser.tap(BUTTON.A);
    assert.ok((await browser.eval("window.clicked")).includes("home"));
  });

  test("X again closes it, and the highlight", async () => {
    await browser.tap(BUTTON.X);
    await sleep(200);
    await browser.tap(BUTTON.X);
    assert.equal(await infoOpen(), false);
    assert.equal(await browser.highlighted(), null);
  });

  test("B closes it with the highlight", async () => {
    await browser.tap(BUTTON.X);
    await sleep(200);
    await browser.tap(BUTTON.B);
    assert.equal(await infoOpen(), false);
    assert.deepEqual(await browser.eval("window.__history"), [], "B did not leave");
  });

  test("it closes by itself after five seconds without a press", async () => {
    await browser.tap(BUTTON.X);
    await sleep(200);
    assert.equal(await infoOpen(), true);
    await sleep(5500);
    assert.equal(await infoOpen(), false);
    assert.equal(await browser.highlighted(), null);
  });

  test("the add-on's scripts load on the home, Browse and channel pages", async () => {
    for (const page of ["home.html", "browse.html", "channel.html"]) {
      await browser.open(page);
      assert.equal(await browser.eval("JSON.stringify(window.__scriptErrors || [])"), "[]", page);
    }
  });

  test("X does nothing where there is no stream info", async () => {
    await browser.open("vod.html");
    await browser.tap(BUTTON.X);
    await sleep(200);
    assert.equal(await browser.highlighted(), null);
    assert.equal(await browser.eval("JSON.stringify(window.__scriptErrors || [])"), "[]");
  });
});
