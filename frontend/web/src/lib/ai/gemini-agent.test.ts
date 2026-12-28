import { describe, expect, it, vi } from "vitest";
import { ApiError, type Content, type GoogleGenAI, type Part } from "@google/genai";
import { z } from "zod";
import { EMPTY_ANSWER_MESSAGE, MAX_TOOL_ROUNDS, TRUNCATED_NOTE, type AgentEvent } from "./agent";
import { runGeminiAgent } from "./gemini-agent";
import type { AiTool } from "./tools";

interface Turn {
  /** Each inner array is one streamed chunk's parts. */
  chunks: Part[][];
  finish?: string;
  blockReason?: string;
}
interface Request {
  model: string;
  contents: Content[];
  config: { systemInstruction?: unknown; tools?: Array<{ functionDeclarations?: Array<{ name?: string; parametersJsonSchema?: unknown }> }> };
}

/** Fake Gemini client: replays scripted turns as streamed chunks, records every request. */
function fakeClient(script: (call: number) => Turn) {
  const requests: Request[] = [];
  let call = 0;
  const client = {
    models: {
      generateContentStream: async (params: Request & { config: { abortSignal?: AbortSignal } }) => {
        const { abortSignal: _ignored, ...config } = params.config;
        void _ignored;
        requests.push(structuredClone({ ...params, config }));
        const turn = script(call++);
        return (async function* () {
          for (let i = 0; i < turn.chunks.length; i++) {
            const last = i === turn.chunks.length - 1;
            yield {
              candidates: [{ content: { role: "model", parts: turn.chunks[i] }, ...(last && turn.finish ? { finishReason: turn.finish } : {}) }],
              ...(last ? { usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 2 } } : {}),
            };
          }
          if (turn.blockReason) yield { promptFeedback: { blockReason: turn.blockReason } };
        })();
      },
    },
  };
  return { client: client as unknown as Pick<GoogleGenAI, "models">, requests };
}

const echo: AiTool = {
  name: "echo",
  label: "Đang tra",
  description: "Trả lại giá trị n để kiểm thử vòng lặp công cụ.",
  input: z.object({ n: z.number().int() }).strict(),
  run: vi.fn(async (_ctx, args: { n: number }) => ({ n: args.n })),
};

function baseOpts(client: Pick<GoogleGenAI, "models">, events: AgentEvent[]) {
  return {
    client,
    model: "gemini-3.8-flash",
    system: "test",
    tools: [echo],
    ctx: { ds: {} as never, ownerId: "o1" },
    history: [
      { role: "user" as const, content: "chào" },
      { role: "assistant" as const, content: "Chào bạn" },
      { role: "user" as const, content: "hỏi" },
    ],
    emit: (e: AgentEvent) => events.push(e),
  };
}

describe("runGeminiAgent", () => {
  it("flags an answer cut by MAX_TOKENS", async () => {
    const { client } = fakeClient(() => ({ chunks: [[{ text: "Doanh thu" }]], finish: "MAX_TOKENS" }));
    const events: AgentEvent[] = [];
    await runGeminiAgent(baseOpts(client, events));
    expect(events).toEqual([{ type: "text", text: "Doanh thu" }, { type: "text", text: TRUNCATED_NOTE }, { type: "done" }]);
  });

  it("reports an error when the turn has no text and no function call", async () => {
    const { client } = fakeClient(() => ({ chunks: [[{ text: "suy nghĩ", thought: true }]], finish: "MAX_TOKENS" }));
    const events: AgentEvent[] = [];
    await runGeminiAgent(baseOpts(client, events));
    expect(events).toEqual([{ type: "error", code: "AI_UNAVAILABLE", message: EMPTY_ANSWER_MESSAGE }]);
  });

  it("maps history roles, sends the zod schemas as function declarations and the system prompt", async () => {
    const { client, requests } = fakeClient(() => ({ chunks: [[{ text: "Xin chào" }]], finish: "STOP" }));
    const events: AgentEvent[] = [];
    await runGeminiAgent(baseOpts(client, events));
    const req = requests[0]!;
    expect(req.contents.map((c) => c.role)).toEqual(["user", "model", "user"]);
    expect(req.config.systemInstruction).toBe("test");
    const decl = req.config.tools![0]!.functionDeclarations![0]!;
    expect(decl.name).toBe("echo");
    expect(decl.parametersJsonSchema).toMatchObject({ type: "object", properties: { n: { type: "integer" } } });
    expect(decl.parametersJsonSchema).not.toHaveProperty("$schema");
    expect(events).toEqual([{ type: "text", text: "Xin chào" }, { type: "done" }]);
  });

  it("runs parallel calls, answers them in ONE user turn and replays the model parts (thought signature) unchanged", async () => {
    const callParts: Part[] = [
      { functionCall: { id: "c1", name: "echo", args: { n: 1 } }, thoughtSignature: "sig-1" },
      { functionCall: { id: "c2", name: "echo", args: { n: 2 } } },
    ];
    const { client, requests } = fakeClient((i) =>
      i === 0 ? { chunks: [callParts], finish: "STOP" } : { chunks: [[{ text: "Xo" }], [{ text: "ng" }]], finish: "STOP" },
    );
    const events: AgentEvent[] = [];
    const stats = await runGeminiAgent(baseOpts(client, events));
    expect(stats.rounds).toBe(2);
    expect(stats.inputTokens).toBe(20);
    expect(stats.outputTokens).toBe(14);
    expect(events.filter((e) => e.type === "tool")).toHaveLength(2);
    expect(events.filter((e) => e.type === "text").map((e) => (e as { text: string }).text).join("")).toBe("Xong");
    expect(events.at(-1)).toEqual({ type: "done" });

    const second = requests[1]!.contents;
    expect(second.at(-2)).toEqual({ role: "model", parts: callParts });
    const answers = second.at(-1)!;
    expect(answers.role).toBe("user");
    expect(answers.parts!.map((p) => p.functionResponse)).toEqual([
      { id: "c1", name: "echo", response: { output: JSON.stringify({ n: 1 }) } },
      { id: "c2", name: "echo", response: { output: JSON.stringify({ n: 2 }) } },
    ]);
  });

  it("returns invalid or foreign arguments to the model as an error instead of running the tool", async () => {
    const run = vi.fn(async () => "never");
    const strict: AiTool = { ...echo, run };
    const { client, requests } = fakeClient((i) =>
      i === 0
        ? { chunks: [[{ functionCall: { name: "echo", args: { n: "x", owner_id: "other" } } }]], finish: "STOP" }
        : { chunks: [[{ text: "ok" }]], finish: "STOP" },
    );
    await runGeminiAgent({ ...baseOpts(client, []), tools: [strict] });
    expect(run).not.toHaveBeenCalled();
    const response = requests[1]!.contents.at(-1)!.parts![0]!.functionResponse!;
    expect(response.response).toHaveProperty("error");
    expect(response).not.toHaveProperty("id");
  });

  it("sends money to the model pre-formatted so it copies the exact amount", async () => {
    const bill: AiTool = { ...echo, run: vi.fn(async () => ({ totalVND: 4_468_200, room: "A201", count: 3 })) };
    const { client, requests } = fakeClient((i) =>
      i === 0 ? { chunks: [[{ functionCall: { id: "c1", name: "echo", args: { n: 1 } } }]], finish: "STOP" } : { chunks: [[{ text: "ok" }]], finish: "STOP" },
    );
    await runGeminiAgent({ ...baseOpts(client, []), tools: [bill] });
    const output = JSON.parse(String(requests[1]!.contents.at(-1)!.parts![0]!.functionResponse!.response!.output));
    expect(output.totalVND).toMatch(/^4\.468\.200\s₫$/);
    expect(output.count).toBe(3);
  });

  it("does not stream thought text to the user", async () => {
    const { client } = fakeClient(() => ({ chunks: [[{ text: "suy nghĩ nội bộ", thought: true }, { text: "Trả lời" }]], finish: "STOP" }));
    const events: AgentEvent[] = [];
    await runGeminiAgent(baseOpts(client, events));
    expect(events).toEqual([{ type: "text", text: "Trả lời" }, { type: "done" }]);
  });

  it("stops after MAX_TOOL_ROUNDS when the model keeps calling tools", async () => {
    const { client, requests } = fakeClient(() => ({ chunks: [[{ functionCall: { name: "echo", args: { n: 1 } } }]], finish: "STOP" }));
    const events: AgentEvent[] = [];
    await runGeminiAgent(baseOpts(client, events));
    expect(requests).toHaveLength(MAX_TOOL_ROUNDS);
    expect(events.at(-1)).toMatchObject({ type: "error", code: "AI_TOO_MANY_STEPS" });
  });

  it("reports safety stops and blocked prompts as a refusal without running tools", async () => {
    for (const turn of [{ chunks: [[]], finish: "SAFETY" }, { chunks: [], blockReason: "PROHIBITED_CONTENT" }] as Turn[]) {
      const { client } = fakeClient(() => turn);
      const events: AgentEvent[] = [];
      await runGeminiAgent(baseOpts(client, events));
      expect(events).toEqual([{ type: "error", code: "AI_REFUSED", message: expect.any(String) }]);
    }
  });

  it("maps 429 to rate limited and other failures to unavailable", async () => {
    const failing = (err: Error) =>
      ({ models: { generateContentStream: async () => { throw err; } } }) as unknown as Pick<GoogleGenAI, "models">;
    const limited: AgentEvent[] = [];
    const stats = await runGeminiAgent(baseOpts(failing(new ApiError({ message: "quota", status: 429 })), limited));
    expect(limited).toEqual([{ type: "error", code: "AI_RATE_LIMITED", message: expect.any(String) }]);
    expect(stats.stopReason).toBe("api_error_429");
    const down: AgentEvent[] = [];
    await runGeminiAgent(baseOpts(failing(new Error("boom")), down));
    expect(down).toEqual([{ type: "error", code: "AI_UNAVAILABLE", message: expect.any(String) }]);
  });
});
