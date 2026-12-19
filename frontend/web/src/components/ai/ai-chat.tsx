"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp, Check, Copy, Sparkles, Square } from "lucide-react";
import { ThinkingDots } from "@/components/motion/celebrate";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RichText } from "./rich-text";

type Audience = "owner" | "tenant";
interface Msg {
  id: number;
  role: "user" | "assistant";
  content: string;
  /** Assistant message that ended with an error notice — not sent back as history. */
  failed?: boolean;
}
type ServerEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string; label: string }
  | { type: "done" }
  | { type: "error"; code: string; message: string };

const MAX_HISTORY = 20;

export function AiChat({ audience, suggestions, className }: { audience: Audience; suggestions: string[]; className?: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const userMsg: Msg = { id: nextId.current++, role: "user", content: q };
    const replyId = nextId.current++;
    const history = [...messages.filter((m) => !m.failed && m.content.trim() !== ""), userMsg]
      .slice(-MAX_HISTORY)
      .map(({ role, content }) => ({ role, content: content.slice(0, 2000) }));
    while (history.length && history[0]!.role !== "user") history.shift();

    setMessages((m) => [...m, userMsg, { id: replyId, role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    setStatus("Đang suy nghĩ");
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const patch = (fn: (m: Msg) => Msg) => setMessages((all) => all.map((m) => (m.id === replyId ? fn(m) : m)));
    const fail = (message: string) => patch((m) => ({ ...m, failed: true, content: m.content ? `${m.content}\n\n${message}` : message }));

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history, audience }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        fail(err?.error?.message ?? "Trợ lý tạm thời không phản hồi.");
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let ev: ServerEvent;
          try {
            ev = JSON.parse(line) as ServerEvent;
          } catch {
            continue;
          }
          if (ev.type === "text") {
            setStatus(null);
            patch((m) => ({ ...m, content: m.content + ev.text }));
          } else if (ev.type === "tool") {
            setStatus(ev.label);
            patch((m) => (m.content && !m.content.endsWith("\n") ? { ...m, content: `${m.content}\n\n` } : m));
          } else if (ev.type === "error") {
            fail(ev.message);
          }
        }
      }
    } catch {
      if (ctrl.signal.aborted) patch((m) => ({ ...m, failed: !m.content, content: m.content || "Đã dừng." }));
      else fail("Mất kết nối. Bạn thử lại nhé.");
    } finally {
      setBusy(false);
      setStatus(null);
      abortRef.current = null;
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void ask(input);
  }
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void ask(input);
    }
  }

  return (
    <section className={cn("flex min-h-[60vh] flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-card", className)} aria-label="Trò chuyện với Trợ lý Homi">
      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5" role="log" aria-live="polite" aria-busy={busy}>
        {messages.length === 0 ? (
          <div className="flex animate-fade-up flex-col items-center gap-5 py-8 text-center">
            <span className="grid size-16 animate-float place-items-center rounded-3xl bg-brand-bright text-primary shadow-lift">
              <Sparkles className="size-8" aria-hidden />
            </span>
            <div>
              <p className="font-display text-[22px] font-extrabold text-primary">Hỏi gì cũng được</p>
              <p className="mt-1 text-[15px] text-muted-foreground">Trợ lý Homi xem dữ liệu của bạn rồi trả lời bằng lời thường.</p>
            </div>
            <ul className="flex max-w-2xl flex-wrap justify-center gap-2">
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => void ask(s)}
                    className="motion-press inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface px-4 text-[15px] font-medium text-foreground shadow-card transition-[box-shadow,translate] hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Sparkles className="size-4 text-brand" aria-hidden />
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap animate-pop-in rounded-3xl rounded-br-lg bg-secondary px-4 py-2.5 text-[15px] text-secondary-foreground shadow-button">{m.content}</p>
              </div>
            ) : (
              <AssistantBubble key={m.id} msg={m} active={busy && m.id === messages[messages.length - 1]?.id} status={status} />
            ),
          )
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="border-t border-border p-3 sm:p-4">
        <div className="flex items-end gap-2 rounded-3xl border border-border-strong bg-surface px-3 py-2 shadow-card focus-within:border-brand focus-within:outline-2 focus-within:outline-ring">
          <label htmlFor="ai-input" className="sr-only">Câu hỏi cho trợ lý</label>
          <textarea
            id="ai-input"
            rows={1}
            value={input}
            maxLength={2000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Nhập câu hỏi…"
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
          />
          {busy ? (
            <Button type="button" size="icon" variant="secondary" onClick={() => abortRef.current?.abort()} aria-label="Dừng trả lời">
              <Square aria-hidden />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!input.trim()} aria-label="Gửi câu hỏi">
              <ArrowUp aria-hidden />
            </Button>
          )}
        </div>
        <p className="mt-2 text-center text-xs text-muted-foreground">Trợ lý chỉ đọc dữ liệu, không tự sửa tiền hay hồ sơ. Hãy kiểm tra lại số liệu quan trọng.</p>
      </form>
    </section>
  );
}

function AssistantBubble({ msg, active, status }: { msg: Msg; active: boolean; status: string | null }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-2xl bg-brand-bright text-primary" aria-hidden>
        <Sparkles className="size-4" />
      </span>
      <div className="min-w-0 max-w-[85%] flex-1 animate-fade-up rounded-3xl rounded-tl-lg bg-surface-muted px-4 py-3 text-[15px] leading-relaxed text-foreground">
        {msg.content ? <RichText text={msg.content} /> : null}
        {active && status ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <ThinkingDots />
            {status}…
          </p>
        ) : null}
        {msg.content && !active && !msg.failed ? (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(msg.content).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-surface-muted hover:text-foreground"
          >
            {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied ? "Đã chép" : "Sao chép"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
