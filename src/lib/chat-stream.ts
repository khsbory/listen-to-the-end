export const MAX_PROMPT_LENGTH = 6_000;
export const GATEWAY_ERROR = "The Gateway stream could not be completed. Try generating choices again.";
export const GATEWAY_DECLINED = "The Gateway declined the request (HTTP 429).";
export const GATEWAY_UNAVAILABLE = "The local Gateway connection is unavailable.";

type ChatEvent = {
  content: string;
  finishReason: "stop" | "length" | "done" | null;
};

/** Accept only the text and finish signal from the single Chat Completions choice. */
function readChatEvent(data: string): ChatEvent | null {
  if (data === "[DONE]") return { content: "", finishReason: "done" };

  const chunk = JSON.parse(data);
  if (chunk?.error) throw new Error(GATEWAY_ERROR);

  const choice = chunk?.choices?.[0];
  if (!choice) return null;
  const content = typeof choice.delta?.content === "string" ? choice.delta.content : "";
  const finishReason = choice.finish_reason ?? null;
  if (finishReason !== null && finishReason !== "stop" && finishReason !== "length") {
    throw new Error(GATEWAY_ERROR);
  }
  if (!content && !finishReason) return null;
  return { content, finishReason };
}

/** Decode SSE frames independently of how TCP and the browser split UTF-8 chunks. */
export async function* chatEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let received = 0;

  try {
    while (true) {
      const packet = await reader.read();
      if (packet.done) break;

      received += packet.value.byteLength;
      if (received > 256_000) throw new Error(GATEWAY_ERROR);
      buffer += decoder.decode(packet.value, { stream: true });

      const boundary = /\r?\n\r?\n/;
      let match: RegExpExecArray | null;
      while ((match = boundary.exec(buffer))) {
        const frame = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        const data = frame.split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        if (!data) continue;
        const event = readChatEvent(data);
        if (!event) continue;

        yield event;
        if (event.finishReason === "done") return;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
