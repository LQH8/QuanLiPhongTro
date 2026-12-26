import { describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { EMPTY_ANSWER_MESSAGE, MAX_TOOL_ROUNDS, TRUNCATED_NOTE, runAgent, type AgentEvent } from "./agent";
import type { AiTool } from "./tools";

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };
interface Turn { blocks: Block[]; stop: string }

/** Fake Anthropic client: replays scripted turns, records every request. */
function fakeClient(script: (call: number) => Turn) {
  const requests: Array<{ messages: Anthropic.Beta.BetaMessageParam[]; tools: unknown[]; fallbacks?: unknown }> = [];
  let call = 0;
  const client = {
    beta: {
      messages: {
        stream: (params: { messages: Anthropic.Beta.BetaMessageParam[]; tools: unknown[]; fallbacks?: unknown }) => {
          requests.push(structuredClone(params));
          const turn = script(call++);
          return {
            async *[Symbol.asyncIterator]() {
              for (const b of turn.blocks) {
                if (b.type === "text") yield { type: "content_block_delta", delta: { type: "text_delta", text: b.text } };
              }
            },
            finalMessage: async () => ({
              content: turn.blocks,
              stop_reason: turn.stop,
              usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0 },
            }),
          };
        },
      },
    },
  };
  return { client: client as unknown as Pick<Anthropic, "beta">, requests };
}

const echo: AiTool = {
  name: "echo",
  label: "Đang tra",
  description: "Trả lại giá trị n để kiểm thử vòng lặp công cụ.",
  input: z.object({ n: z.number().int() }).strict(),
  run: vi.fn(async (_ctx, args: { n: number }) => ({ n: args.n })),
};

function baseOpts(client: Pick<Anthropic, "beta">, events: AgentEvent[]) {
  return {
    client,
    model: "claude-opus-5-5",
    useFallback: true,
    system: "test",
    tools: [echo],
    ctx: { ds: {} as never, ownerId: "o1" },
    history: [{ role: "user" as const, content: "hỏi" }],
    emit: (e: AgentEvent) => events.push(e),
  };
}

describe("runAgent", () => {
  it("flags an answer cut by max_tokens instead of passing it off as complete", async () => {
    const { client } = fakeClient(() => ({ blocks: [{ type: "text", text: "Doanh thu tháng" }], stop: "max_tokens" }));
    const events: AgentEvent[] = [];
    await runAgent(baseOpts(client, events));
    expect(events.slice(-2)).toEqual([{ type: "text", text: TRUNCATED_NOTE }, { type: "done" }]);
  });

  it("reports an error when the model ends without any text", async () => {
    const { client } = fakeClient(() => ({ blocks: [], stop: "max_tokens" }));
    const events: AgentEvent[] = [];
    await runAgent(baseOpts(client, events));
    expect(events).toEqual([{ type: "error", code: "AI_UNAVAILABLE", message: EMPTY_ANSWER_MESSAGE }]);
  });

  it("runs a tool, returns results in one user message, then streams the answer", async () => {
    const { client, requests } = fakeClient((i) =>
      i === 0
        ? { blocks: [{ type: "tool_use", id: "t1", name: "echo", input: { n: 1 } }, { type: "tool_use", id: "t2", name: "echo", input: { n: 2 } }], stop: "tool_use" }
        : { blocks: [{ type: "text", text: "Xong" }], stop: "end_turn" },
    );
    const events: AgentEvent[] = [];
    const stats = await runAgent(baseOpts(client, events));
    expect(stats.rounds).toBe(2);
    expect(events.filter((e) => e.type === "tool")).toHaveLength(2);
    expect(events).toContainEqual({ type: "text", text: "Xong" });
    expect(events.at(-1)).toEqual({ type: "done" });
    const second = requests[1]!.messages;
    const results = second.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[];
    expect(results.map((r) => r.tool_use_id)).toEqual(["t1", "t2"]);
    expect(requests[0]!.fallbacks).toBe("default");
  });

  it("returns invalid tool arguments to the model as is_error instead of running the tool", async () => {
    const run = vi.fn(async () => "never");
    const strict: AiTool = { ...echo, run };
    const { client, requests } = fakeClient((i) =>
      i === 0
        ? { blocks: [{ type: "tool_use", id: "t1", name: "echo", input: { n: "x", owner_id: "other" } }], stop: "tool_use" }
        : { blocks: [{ type: "text", text: "ok" }], stop: "end_turn" },
    );
    await runAgent({ ...baseOpts(client, []), tools: [strict] });
    expect(run).not.toHaveBeenCalled();
    const result = (requests[1]!.messages.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[])[0]!;
    expect(result.is_error).toBe(true);
  });

  it("stops after MAX_TOOL_ROUNDS when the model keeps calling tools", async () => {
    const { client, requests } = fakeClient(() => ({ blocks: [{ type: "tool_use", id: "t", name: "echo", input: { n: 1 } }], stop: "tool_use" }));
    const events: AgentEvent[] = [];
    await runAgent(baseOpts(client, events));
    expect(requests).toHaveLength(MAX_TOOL_ROUNDS);
    expect(events.at(-1)).toMatchObject({ type: "error", code: "AI_TOO_MANY_STEPS" });
  });

  it("reports a refusal without running tools", async () => {
    const { client } = fakeClient(() => ({ blocks: [], stop: "refusal" }));
    const events: AgentEvent[] = [];
    await runAgent(baseOpts(client, events));
    expect(events).toEqual([{ type: "error", code: "AI_REFUSED", message: expect.any(String) }]);
  });

  it("maps provider errors to a friendly message", async () => {
    const client = { beta: { messages: { stream: () => { throw new Error("boom"); } } } } as unknown as Pick<Anthropic, "beta">;
    const events: AgentEvent[] = [];
    await runAgent(baseOpts(client, events));
    expect(events).toEqual([{ type: "error", code: "AI_UNAVAILABLE", message: expect.any(String) }]);
  });
});
