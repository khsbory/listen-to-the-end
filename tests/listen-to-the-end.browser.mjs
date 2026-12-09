import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";

const cdp = localUrl(process.env.CDP_URL ?? "http://127.0.0.1:9229");
const app = localUrl(process.env.APP_BASE_URL ?? "http://127.0.0.1:3100");
const live = process.argv[2] === "--live";
const fixture = [
  { title: "Fixture Signal Lab", time: "10:15", room: "Copper Room" },
  { title: "Fixture Echo Walk", time: "11:00", room: "Indigo Room" },
  { title: "Fixture Rhythm Circle", time: "12:30", room: "Amber Room" },
];
const fixturePrompt = [
  "Using only this fictional festival schedule, render three separate selectable choice cards, not a table, in OpenUI Lang. Use the existing library and include the time and room on each card. No search or external tools.",
  ...fixture.map(({ title, time, room }) => [title, time, room].join(" | ")),
  "Do not choose a session for me. Present options to compare and select.",
].join("\n");
const input = live
  ? JSON.parse(await readFile(process.argv[3], "utf8").then((text) => text.replace(/^\uFEFF/, "")))
  : { prompt: fixturePrompt, cards: fixture };
assert.ok(typeof input.prompt === "string" && input.prompt.trim());
assert.equal(input.cards.length, 3);
for (const card of input.cards) {
  for (const field of ["title", "time", "room"]) assert.ok(typeof card[field] === "string" && card[field].trim());
}
const axeSource = await readFile(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");

for (let run = 1; run <= 3; run++) {
  await withPage(async ({ evaluate, waitFor, key, observe }) => {
    const prompt = 'textarea';
    const select = (card) => [
      ...document.querySelectorAll('button[aria-pressed]'),
    ].find((button) => button.textContent.includes(card.title) || button.getAttribute("aria-label")?.includes(card.title));
    const buttonNamed = (name) => [...document.querySelectorAll("button")]
      .find((button) => (button.getAttribute("aria-label") ?? button.textContent).trim() === name);
    const choice = (index) => "(" + select + ")(" + JSON.stringify(input.cards[index]) + ")";
    const named = (name) => "(" + buttonNamed + ")(" + JSON.stringify(name) + ")";

    await waitFor("!!document.querySelector(" + JSON.stringify(prompt) + ")");
    assert.equal(await evaluate("document.querySelector('h1').textContent.trim()"), "Listen to the End");
    const requestCounts = observe();
    await evaluate("(" + fillPrompt + ")(" + JSON.stringify(input.prompt) + ")");
    await key("Tab");
    assert.equal(await evaluate("document.activeElement === " + named("Generate choices")), true);
    await key("Enter");
    await evaluate("document.querySelector('textarea').focus()");
    await waitFor(live ? "!!" + choice(0) : "window.syntheticSse?.requests.length === 1");
    assert.equal(await evaluate("document.querySelectorAll('[role=status], [aria-live=polite]').length"), 1);

    if (!live) {
      assert.equal(await evaluate("window.syntheticSse.requests[0].prompt"), input.prompt);
      assert.equal(await evaluate("document.activeElement === document.querySelector('textarea')"), true);
      assert.equal(await evaluate("document.activeElement.value"), input.prompt);
      await evaluate("window.syntheticSse.send(" + JSON.stringify(
        'root = ChoiceList([first, second, third])\n' + statement("second", input.cards[1]),
      ) + ")");
      await waitFor("!!" + choice(1));
      assert.equal(await evaluate("document.activeElement === document.querySelector('textarea')"), true);
      assert.equal(await evaluate("!!" + choice(0)), false);
      await evaluate("window.focusedChoice = " + choice(1) + "; window.focusedChoice.focus()");
      await evaluate("window.syntheticSse.send(" + JSON.stringify(
        statement("first", input.cards[0]) + 'third = ChoiceCard("Fixture Rhythm Circle", "12:30"',
      ) + ")");
      await waitFor("!!" + choice(0));
      assert.equal(await evaluate("document.activeElement === window.focusedChoice && " + choice(1) + " === window.focusedChoice"), true);
      assert.equal(await evaluate("!!" + choice(2)), false);
      assert.equal(await evaluate("document.querySelector('[role=status]').textContent.trim()"), "");
      await evaluate("window.syntheticSse.send(" + JSON.stringify(', "Amber Room")\n') + ")");
      await evaluate("window.syntheticSse.done()");
    }

    if (!live) {
      await waitFor("document.querySelectorAll('button[aria-pressed]').length === 3");
    } else {
      await waitFor(input.cards.map((_, index) => "!!" + choice(index)).join(" && "));
    }
    await waitFor("!!document.querySelector('[role=status]').textContent.trim()");
    assert.equal(await evaluate("document.querySelectorAll('[data-testid=choice-card]').length"), 3);
    const details = await evaluate("(" + readCards + ")()");
    const sorted = (cards) => cards.map(({ title, time, room }) => JSON.stringify([title, time, room])).sort();
    assert.deepEqual(sorted(details), sorted(input.cards));
    assert.equal(await evaluate("document.querySelectorAll('button[aria-pressed=true]').length"), 0);
    assert.equal(await evaluate("document.querySelectorAll('table').length"), 0);
    assert.equal(await evaluate("!!" + choice(1) + ".closest('[aria-live], [role=status]')"), false);
    if (!live) {
      assert.equal(await evaluate("window.syntheticSse.arrivals.length"), 1);
      assert.equal(await evaluate("document.activeElement === window.focusedChoice && " + choice(1) + " === window.focusedChoice"), true);
    }

    // Reach the desired card through real Chromium Tab key events.
    await evaluate("document.querySelector('textarea').focus()");
    for (let attempt = 0; attempt < 12; attempt++) {
      await key("Tab");
      if (await evaluate("document.activeElement === " + choice(1))) break;
    }
    assert.equal(await evaluate("document.activeElement === " + choice(1)), true);
    assert.equal(await evaluate("getComputedStyle(document.activeElement).outlineStyle !== 'none'"), true);
    await key("Space");
    assert.equal(await evaluate(choice(1) + '.getAttribute("aria-pressed")'), "true");
    assert.equal(await evaluate("!![...document.querySelectorAll('h2')].find(h => h.textContent.trim() === 'Selection confirmed')"), false);

    for (let attempt = 0; attempt < 8; attempt++) {
      await key("Tab");
      if (await evaluate("document.activeElement === " + named("Confirm selection"))) break;
    }
    assert.equal(await evaluate("document.activeElement === " + named("Confirm selection")), true);
    await key("Enter");
    await waitFor("[...document.querySelectorAll('h2')].some(h => h.textContent.trim() === 'Selection confirmed')");
    const info = await evaluate("document.activeElement.parentElement.textContent");
    for (const value of Object.values(input.cards[1])) assert.ok(info.includes(value));

    await evaluate(axeSource);
    const violations = await evaluate("axe.run().then(result => result.violations.map(({id, impact}) => ({id, impact})))");
    assert.deepEqual(violations, []);
    assert.deepEqual(requestCounts, live ? { chat: 1, sse: 1, external: 0 } : { chat: 0, sse: 0, external: 0 });
    console.log((live ? "Live" : "Synthetic offline SSE") + " run " + run + ": keyboard selection, confirmation, and axe passed.");
  });
}

function localUrl(value) {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  return url;
}

function statement(id, { title, time, room }) {
  return id + " = ChoiceCard(" + [title, time, room].map((value) => JSON.stringify(value)).join(", ") + ")\n";
}

function fillPrompt(value) {
  const textarea = document.querySelector("textarea");
  textarea.focus();
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(textarea, value);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

function readCards() {
  return [...document.querySelectorAll("[data-testid=choice-card]")].map((article) => {
    const [time, room] = [...article.querySelectorAll("dd")].map((field) => field.textContent.trim());
    return { title: article.querySelector("h3").textContent.trim(), time, room };
  });
}

function injectSyntheticSse() {
  const originalFetch = window.fetch.bind(window);
  const state = { requests: [], arrivals: [] };
  window.syntheticSse = state;
  window.fetch = async (resource, init) => {
    if (new URL(resource instanceof Request ? resource.url : resource, location.href).pathname !== "/api/chat") {
      return originalFetch(resource, init);
    }
    state.requests.push(JSON.parse(init.body));
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({
      start(controller) {
        state.send = (content) => controller.enqueue(encoder.encode(
          "data: " + JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: null }] }) + "\n\n",
        ));
        state.done = () => {
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        };
      },
    }), { headers: { "Content-Type": "text/event-stream" } });
  };
  let last = "";
  new MutationObserver(() => {
    const next = document.querySelector("[role=status]")?.textContent.trim() ?? "";
    if (next && next !== last) state.arrivals.push(next);
    last = next;
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

async function withPage(run) {
  const target = await fetch(new URL("/json/new?about:blank", cdp), { method: "PUT" }).then((response) => response.json());
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const calls = new Map();
  const observed = { chat: 0, sse: 0, external: 0 };
  let id = 0;
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const pending = calls.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timeout);
      calls.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    }
    const url = message.params?.request?.url ?? message.params?.response?.url;
    if (!url?.startsWith("http")) return;
    if (message.method === "Network.requestWillBeSent") {
      if (new URL(url).origin !== app.origin) observed.external++;
      if (url === new URL("/api/chat", app).href) observed.chat++;
    }
    if (message.method === "Network.responseReceived" && url === new URL("/api/chat", app).href &&
        message.params.response.mimeType === "text/event-stream") observed.sse++;
  });
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const commandId = ++id;
      const timeout = setTimeout(() => {
        calls.delete(commandId);
        reject(new Error("Chromium did not answer CDP command " + method));
      }, 10_000);
      calls.set(commandId, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id: commandId, method, params }));
    });
  }
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  try {
    await call("Page.enable");
    await call("Network.enable");
    // A fixture page must never reach an actual upstream, even if the app regresses.
    await call("Network.setBlockedURLs", { urls: live ? [] : ["*://*/api/chat", "https://*/*"] });
    if (!live) await call("Page.addScriptToEvaluateOnNewDocument", { source: "(" + injectSyntheticSse + ")()" });
    await call("Page.navigate", { url: app.href });
    async function evaluate(expression) {
      const result = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    }
    async function waitFor(expression) {
      const end = Date.now() + (live ? 120_000 : 30_000);
      while (Date.now() < end) {
        if (await evaluate(expression)) return;
        await pause(100);
      }
      assert.fail("Timed out waiting for " + expression);
    }
    async function key(name) {
      const code = { Tab: 9, Enter: 13, Space: 32 }[name];
      const options = { key: name === "Space" ? " " : name, code: name, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
      await call("Input.dispatchKeyEvent", { ...options, type: "keyDown" });
      await call("Input.dispatchKeyEvent", { ...options, type: "keyUp" });
    }
    await run({ evaluate, waitFor, key, observe: () => observed });
  } finally {
    socket.close();
    await fetch(new URL("/json/close/" + target.id, cdp)).catch(() => {});
  }
}
