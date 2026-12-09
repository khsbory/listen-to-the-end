"use client";

import { autoClose, createParser, parseMessage } from "@openuidev/lang-core";
import { Renderer } from "@openuidev/react-lang";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { choiceLibrary, SelectionContext, SessionDetails } from "@/components/choice-library";
import { chatEvents, GATEWAY_DECLINED, GATEWAY_ERROR, GATEWAY_UNAVAILABLE, MAX_PROMPT_LENGTH } from "@/lib/chat-stream";
import { listDefinition, readChoices, type ChoiceDetails } from "@/lib/choice-schema";

const parser = createParser(choiceLibrary.toJSONSchema(), choiceLibrary.root);

export default function ListenToTheEnd() {
  const [prompt, setPrompt] = useState("");
  const [promptInvalid, setPromptInvalid] = useState(false);
  const [program, setProgram] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [finishedChoices, setFinishedChoices] = useState<ReturnType<typeof readChoices>>([]);
  const [confirmed, setConfirmed] = useState<ChoiceDetails | null>(null);
  const request = useRef<AbortController | null>(null);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const selected = finishedChoices.find((choice) => choice.id === selectedId);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (confirmed) confirmationHeading.current?.focus();
  }, [confirmed]);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    if (!prompt.trim()) {
      setPromptInvalid(true);
      event.currentTarget.querySelector("textarea")?.focus();
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailed(false);
    setProgram(null);
    setSelectedId(null);
    setFinishedChoices([]);
    setConfirmed(null);
    setStatus("");
    setNotice("");

    let received = "";
    let published = "";
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim() }),
        signal: controller.signal,
      });
      if (response.status === 429) throw new Error(GATEWAY_DECLINED);
      if (response.status === 503) throw new Error(GATEWAY_UNAVAILABLE);
      if (!response.ok || !response.body ||
          !response.headers.get("content-type")?.includes("text/event-stream")) {
        throw new Error(GATEWAY_ERROR);
      }

      let finishReason: "stop" | "length" | "done" | null = null;
      for await (const event of chatEvents(response.body)) {
        received += event.content;
        if (event.finishReason && (!finishReason || event.finishReason !== "done")) {
          finishReason = event.finishReason;
        }

        // The parser autocloses unfinished strings for previews. Wait for a complete
        // assignment to keep half-written rooms and times out of selectable cards.
        const completeLines = received.slice(0, received.lastIndexOf("\n") + 1);
        if (completeLines.length > published.length &&
            !autoClose(parseMessage(completeLines, { streaming: true }).content).wasIncomplete) {
          published = completeLines;
          setProgram(published);
        }
      }
      if (!finishReason) throw new Error(GATEWAY_ERROR);

      const result = parser.parse(parseMessage(received).content);
      if (!result.meta.incomplete) {
        published = received;
        setProgram(published);
      }
      const rendered = result.meta.incomplete ? parser.parse(parseMessage(published).content) : result;
      const cards = rendered.root?.typeName === listDefinition.name ? rendered.root.props.cards : null;
      const complete = readChoices(cards);
      setFinishedChoices(complete);
      if (!complete.length) {
        setStatus("No complete choices were returned.");
      } else {
        const label = complete.length === 1 ? "choice is" : "choices are";
        setStatus(complete.length + " " + label + " ready to compare.");
        if (finishReason === "length" || result.meta.incomplete ||
            result.meta.unresolved.length || result.meta.errors.length) {
          setNotice("The response was incomplete. Only complete choices are shown.");
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setFailed(true);
        setSelectedId(null);
        const message = error instanceof Error ? error.message : null;
        setStatus(message === GATEWAY_DECLINED || message === GATEWAY_UNAVAILABLE ? message : GATEWAY_ERROR);
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function handlePromptKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (event.repeat || request.current) return;
    event.currentTarget.form?.requestSubmit();
  }

  function select(id: string) {
    setSelectedId(id);
    setConfirmed(null);
  }

  return (
    <main className="listen-app">
      <header className="listen-header">
        <h1>Listen to the End</h1>
        <p>Compare festival sessions, then confirm the one you want to attend.</p>
      </header>

      <form className="composer" onSubmit={generate} noValidate aria-labelledby="composer-label">
        <label id="composer-label" htmlFor="schedule-prompt">Festival schedule prompt</label>
        <p id="composer-help">Paste a schedule and ask for the sessions you want to compare. Press Enter to generate, Shift+Enter for a new line.</p>
        <textarea
          id="schedule-prompt"
          aria-describedby={promptInvalid ? "composer-help composer-error" : "composer-help"}
          aria-required="true"
          aria-invalid={promptInvalid ? "true" : undefined}
          rows={5}
          maxLength={MAX_PROMPT_LENGTH}
          value={prompt}
          onChange={(event) => {
            setPrompt(event.target.value);
            if (event.target.value.trim()) setPromptInvalid(false);
          }}
          onKeyDown={handlePromptKey}
        />
        {promptInvalid && <p id="composer-error">Enter a festival schedule before generating choices.</p>}
        <button type="submit" className="primary-button" aria-disabled={pending}>
          Generate choices
        </button>
      </form>

      <section className="compare-section" aria-labelledby="compare-heading">
        <h2 id="compare-heading">Compare sessions</h2>
        <p id="compare-help">Select a session, then activate Confirm selection.</p>
        {pending && <p className="pending-indicator">Generating choices…</p>}
        <p className="turn-status" role="status" aria-live="polite" aria-atomic="true">{status}</p>
        {notice && <p className="turn-notice">{notice}</p>}
        <div data-testid="stream-output">
          <SelectionContext.Provider value={{ selectedId, canSelect: !failed, select }}>
            <Renderer
              response={program}
              library={choiceLibrary}
              isStreaming={pending}
              publishObservability={false}
              queryLoader={false}
            />
          </SelectionContext.Provider>
        </div>
        <button
          type="button"
          className="primary-button confirm-button"
          onClick={() => selected && setConfirmed(selected.details)}
          disabled={!selected}
        >
          Confirm selection
        </button>
      </section>

      {confirmed && (
        <section className="confirmation" aria-labelledby="confirmation-heading">
          <h2 id="confirmation-heading" tabIndex={-1} ref={confirmationHeading}>Selection confirmed</h2>
          <h3>{confirmed.title}</h3>
          <SessionDetails time={confirmed.time} room={confirmed.room} />
        </section>
      )}
    </main>
  );
}
