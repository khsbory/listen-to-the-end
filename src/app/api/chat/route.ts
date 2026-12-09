import { z } from "zod";

import { chatEvents, GATEWAY_DECLINED, GATEWAY_ERROR, GATEWAY_UNAVAILABLE, MAX_PROMPT_LENGTH } from "@/lib/chat-stream";
import { choiceSchemaLibrary } from "@/lib/choice-schema";

export const runtime = "nodejs";

const gatewayUrl = "https://api.thesys.dev/v1/chat/completions";
const model = "google/gemini-4-hydrogen-free";
const inputSchema = z.strictObject({ prompt: z.string().trim().min(1).max(MAX_PROMPT_LENGTH) });

const systemPrompt = choiceSchemaLibrary.prompt({
  preamble: "Convert the supplied fictional festival schedule into comparable session choices.",
  toolCalls: false,
  bindings: false,
  builtinFunctions: false,
  additionalRules: [
    "Return only OpenUI Lang. Place the root ChoiceList assignment first, with references to the separate ChoiceCard assignments that follow it.",
    "Write one complete assignment per line, using one ChoiceCard per supplied session in schedule order.",
    "Copy each title, time and room from the supplied schedule. Omit any session missing any of those fields. An empty ChoiceList is valid when no complete sessions are supplied.",
    "Do not select, rank or recommend a session. Do not add a table, prose, web search, image search or any external data.",
  ],
});

// Hold a partial key match across deltas until the next characters resolve it.
function redactDeltas(secret: string) {
  let pending = "";
  return (content: string, final: boolean) => {
    const safe = (pending + content).replaceAll(secret, "[redacted]");
    pending = "";
    if (!final) {
      const firstPossibleMatch = Math.max(0, safe.length - secret.length + 1);
      for (let index = firstPossibleMatch; index < safe.length; index++) {
        const suffix = safe.slice(index);
        if (secret.startsWith(suffix)) {
          pending = suffix;
          return safe.slice(0, index);
        }
      }
    }
    return safe;
  };
}

export async function POST(request: Request) {
  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return Response.json(
      { error: `Enter a festival schedule prompt of 1–${MAX_PROMPT_LENGTH} characters.` },
      { status: 400 },
    );
  }

  const apiKey = process.env.THESYS_API_KEY;
  if (!apiKey) {
    return Response.json({ error: GATEWAY_UNAVAILABLE }, { status: 503 });
  }

  try {
    const upstream = await fetch(gatewayUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: input.data.prompt },
        ],
        stream: true,
        max_tokens: 1024,
      }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]),
      redirect: "error",
      cache: "no-store",
    });

    if (!upstream.ok || !upstream.body ||
        !upstream.headers.get("content-type")?.includes("text/event-stream")) {
      await upstream.body?.cancel().catch(() => undefined);
      const status = upstream.status === 429 ? 429 : 502;
      const error = status === 429 ? GATEWAY_DECLINED : GATEWAY_ERROR;
      return Response.json({ error }, { status });
    }

    // Preserve the Chat Completions wire shape and keep upstream metadata server-side.
    const events = chatEvents(upstream.body);
    const encoder = new TextEncoder();
    const redact = redactDeltas(apiKey);
    const output = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const event = await events.next();
          if (event.done) {
            controller.close();
            return;
          }

          const { content, finishReason } = event.value;
          const safeContent = redact(content, finishReason !== null);
          if (finishReason !== "done" || safeContent) {
            const payload = JSON.stringify({
              choices: [{
                index: 0,
                delta: { content: safeContent },
                finish_reason: finishReason === "done" ? null : finishReason,
              }],
            });
            controller.enqueue(encoder.encode("data: " + payload + "\n\n"));
          }
          if (finishReason === "done") {
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          }
        } catch {
          const payload = JSON.stringify({ error: { message: GATEWAY_ERROR } });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          controller.close();
        }
      },
      async cancel() {
        await events.return(undefined);
      },
    });

    return new Response(output, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch {
    return Response.json({ error: GATEWAY_ERROR }, { status: 502 });
  }
}
