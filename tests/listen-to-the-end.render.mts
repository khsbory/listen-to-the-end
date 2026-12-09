import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { autoClose, createParser } from "@openuidev/lang-core";
import { Renderer } from "@openuidev/react-lang";
import ListenToTheEnd from "../src/components/listen-to-the-end";
import { choiceLibrary, SelectionContext } from "../src/components/choice-library";
import { chatEvents, GATEWAY_ERROR } from "../src/lib/chat-stream";
import { readChoices } from "../src/lib/choice-schema";

// Synthetic OpenUI Lang transport and data, independent of the live Gateway.
const first = 'first = ChoiceCard("Fixture Signal Lab", "10:15", "Copper Room")\n';
const second = 'second = ChoiceCard("Fixture Echo Walk", "11:00", "Indigo Room")\n';
const third = 'third = ChoiceCard("Fixture Rhythm Circle", "12:30", "Amber Room")\n';
const root = 'root = ChoiceList([first, second, third])\n';
const program = root + second + first + third;
const parser = createParser(choiceLibrary.toJSONSchema(), choiceLibrary.root);
const select = () => {};
const render = (response: string, selectedId: string | null = null) => renderToStaticMarkup(
  createElement(SelectionContext.Provider, { value: { selectedId, select, canSelect: true } },
    createElement(Renderer, { library: choiceLibrary, response })),
);

async function main() {
  const shell = renderToStaticMarkup(createElement(ListenToTheEnd));
  assert.match(shell, /<h1>Listen to the End<\/h1>/);
  assert.match(shell, /<textarea[^>]*id="schedule-prompt"/);
  assert.match(shell, /<button[^>]*disabled=""[^>]*>Confirm selection<\/button>/);
  assert.equal((shell.match(/role="status"/g) ?? []).length, 1);
  assert.doesNotMatch(shell, /Fixture |aria-pressed="true"/);

  const lateArrival = render(root + second);
  assert.match(lateArrival, /<button[^>]*aria-pressed="false"[^>]*>Select Fixture Echo Walk<\/button>/);
  assert.doesNotMatch(lateArrival, /Fixture Signal Lab|Fixture Rhythm Circle/);
  const result = parser.parse(program);
  assert.deepEqual(readChoices(result.root?.props.cards).map((choice) => choice.id), ["first", "second", "third"]);
  const selected = render(program, "second");
  assert.equal((selected.match(/aria-pressed="false"/g) ?? []).length, 2);
  assert.equal((selected.match(/aria-pressed="true"/g) ?? []).length, 1);
  assert.match(selected, /aria-pressed="true"[^>]*>Select Fixture Echo Walk<\/button>/);
  assert.match(selected, /data-selected="true"/);
  assert.match(selected, /Indigo Room/);
  assert.doesNotMatch(selected, /<table\b|aria-live=|role="status"/);
  assert.equal(readChoices(parser.parse('root = ChoiceList([ChoiceCard("No room", "09:00")])').root?.props.cards).length, 0);
  assert.equal(readChoices(parser.parse("root = ChoiceList([])").root?.props.cards).length, 0);
  assert.equal(autoClose(root + 'third = ChoiceCard("Fixture Unfinished').wasIncomplete, true);

  const frame = (content: string) => "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\r\n\r\n";
  const chunks = await Array.fromAsync(chatEvents(splitBytes(frame(root) + frame(second.replace("Echo", "Écho")) + "data: [DONE]\r\n\r\n")));
  assert.deepEqual(chunks.map((event) => event.content), [root, second.replace("Echo", "Écho"), ""]);
  assert.equal(chunks.at(-1)?.finishReason, "done");
  await assert.rejects(
    Array.fromAsync(chatEvents(splitBytes('data: {"error":{"message":"Synthetic unsafe provider detail"}}\n\n'))),
    (error: Error) => error.message === GATEWAY_ERROR,
  );
  console.log("PASS: actual OpenUI renderer and registry, partial/empty cards, selection markup, and synthetic SSE.");
}

function splitBytes(text: string) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
}

void main();
