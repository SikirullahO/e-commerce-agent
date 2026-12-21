"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bot, Check, MessageSquarePlus, Send, ShieldCheck, X } from "lucide-react";
import { formatNaira } from "@/lib/money";

interface Approval {
  id: string;
  summary: string;
  expiresAt: string;
  state?: "sending" | "done" | "failed" | "rejected" | "expired";
  result?: string;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  products?: { id: string; slug: string; title: string; price: number; shopName: string; inStock: boolean }[];
  approvals?: Approval[];
}

const MAX_LENGTH = 1_000;

/** Shows **bold** from the model as bold text. Plain React nodes: model text is never parsed as HTML. */
const withBold = (text: string) =>
  text.split(/\*\*(.+?)\*\*/g).map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part));

/** The chat window for either agent; `endpoint` picks which one answers. */
export function AgentChat({
  endpoint,
  title,
  greeting,
  suggestions,
  signedIn,
  floating = true,
}: {
  endpoint: string;
  title: string;
  greeting: string;
  suggestions: string[];
  signedIn: boolean;
  floating?: boolean;
}) {
  const [open, setOpen] = useState(!floating);
  const [messages, setMessages] = useState<Message[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  // Reopens the latest conversation from the server, so leaving the page loses nothing.
  useEffect(() => {
    if (!open || !signedIn || restored) return;
    let cancelled = false;
    fetch(endpoint, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { sessionId: string | null; messages: Message[] } | null) => {
        if (cancelled || !body?.sessionId) return;
        // Only if nothing was typed while it loaded.
        setMessages((current) => (current.length ? current : body.messages));
        setSessionId((current) => current ?? body.sessionId);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setRestored(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, signedIn, restored, endpoint]);

  const newChat = () => {
    setSessionId(null);
    setMessages([]);
    setError(null);
  };

  const post = (session: string | null, content: string) =>
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session, message: content }),
    });

  const send = async (text: string) => {
    const content = text.trim().slice(0, MAX_LENGTH);
    if (!content || sending) return;
    // Functional updates only: an approval answered meanwhile must not be overwritten.
    const asked: Message = { role: "user", content };
    setMessages((current) => [...current, asked]);
    setInput("");
    setSending(true);
    setError(null);
    try {
      let response = await post(sessionId, content);
      // The conversation is gone (or belonged to another sign-in): start a new one.
      if (response.status === 404 && sessionId) response = await post(null, content);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "The assistant could not answer. Please try again.");
      setSessionId(body.sessionId);
      setMessages((current) => [
        ...current,
        { role: "assistant", content: body.reply, products: body.products?.slice(0, 3), approvals: body.approvals },
      ]);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Something went wrong.");
      setMessages((current) => current.filter((message) => message !== asked));
      setInput(content);
    } finally {
      setSending(false);
    }
  };

  const updateApproval = (id: string, change: Partial<Approval>) =>
    setMessages((current) =>
      current.map((message) => ({
        ...message,
        approvals: message.approvals?.map((approval) => (approval.id === id ? { ...approval, ...change } : approval)),
      })),
    );

  const answer = async (approval: Approval, decision: "approve" | "decline") => {
    if (approval.state) return;
    updateApproval(approval.id, { state: "sending" });
    try {
      const response = await fetch(`/api/agent/approvals/${approval.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "That did not work.");
      updateApproval(approval.id, { state: body.status, result: body.message });
      router.refresh();
    } catch (problem) {
      updateApproval(approval.id, { state: "failed", result: problem instanceof Error ? problem.message : "That did not work." });
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };

  if (floating && !open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-brand px-5 py-3 font-medium text-white shadow-lg hover:bg-brand-dark"
      >
        <Bot size={20} aria-hidden /> {title}
      </button>
    );
  }

  return (
    <section
      aria-label={title}
      className={
        floating
          ? "fixed bottom-5 right-5 z-40 flex h-[min(580px,calc(100vh-2.5rem))] w-[min(390px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          : "card flex h-[520px] flex-col overflow-hidden"
      }
    >
      <header className="flex items-center justify-between bg-brand px-4 py-3 text-white">
        <h2 className="flex items-center gap-2 font-semibold">
          <Bot size={18} aria-hidden /> {title}
        </h2>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={newChat}
              disabled={sending}
              className="flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-white/10"
            >
              <MessageSquarePlus size={16} aria-hidden /> New chat
            </button>
          )}
          {floating && (
            <button type="button" onClick={() => setOpen(false)} aria-label={`Close ${title}`} className="rounded p-1 hover:bg-white/10">
              <X size={18} aria-hidden />
            </button>
          )}
        </div>
      </header>

      <div ref={logRef} role="log" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        <p className="rounded-lg bg-slate-100 p-3">{greeting}</p>
        <p className="flex items-start gap-2 text-xs text-slate-500">
          <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            Changes to your {endpoint === "/api/seller-agent" ? "shop" : "cart"} happen only when you press Approve. It remembers
            preferences you state;{" "}
            <Link href="/memory" className="underline">
              see or delete them
            </Link>
            .
          </span>
        </p>
        {signedIn && !restored && <p className="text-slate-500">Loading your conversation…</p>}
        {signedIn && restored && messages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => void send(suggestion)}
                className="rounded-full border border-brand/40 px-3 py-1 text-xs text-brand hover:bg-brand-light"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={message.role === "user" ? "flex justify-end" : ""}>
            <div className={`max-w-[88%] whitespace-pre-wrap rounded-lg p-3 ${message.role === "user" ? "bg-brand text-white" : "bg-slate-100"}`}>
              {message.role === "assistant" ? withBold(message.content) : message.content}
              {message.products && message.products.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {message.products.map((product) => (
                    <li key={product.id}>
                      <Link href={`/products/${product.slug}`} className="block rounded-md bg-white p-2 hover:ring-1 hover:ring-brand">
                        <span className="block font-medium">{product.title}</span>
                        <span className="text-xs text-slate-500">
                          {formatNaira(product.price)} · {product.shopName}
                          {!product.inStock && " · out of stock"}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {message.approvals?.map((approval) => (
                <div key={approval.id} className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-amber-800">Needs your approval</p>
                  <p className="mt-1">{approval.summary}</p>
                  {approval.result ? (
                    <p role="status" className={`mt-1 text-xs ${approval.state === "done" ? "text-emerald-700" : "text-slate-600"}`}>
                      {approval.result}
                    </p>
                  ) : (
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void answer(approval, "approve")}
                        disabled={Boolean(approval.state)}
                        className="btn px-3 py-1 text-xs"
                      >
                        <Check size={14} aria-hidden /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void answer(approval, "decline")}
                        disabled={Boolean(approval.state)}
                        className="btn-secondary px-3 py-1 text-xs"
                      >
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {sending && <p className="text-slate-500">Thinking…</p>}
        {error && (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        )}
      </div>

      {signedIn ? (
        <form onSubmit={submit} className="flex gap-2 border-t border-slate-200 p-3">
          <label htmlFor={`${endpoint}-input`} className="sr-only">
            Message
          </label>
          <input
            id={`${endpoint}-input`}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            maxLength={MAX_LENGTH}
            placeholder="Ask me anything…"
            className="field"
            autoComplete="off"
          />
          <button type="submit" className="btn px-3" disabled={sending || !input.trim()} aria-label="Send">
            <Send size={16} aria-hidden />
          </button>
        </form>
      ) : (
        <p className="border-t border-slate-200 p-3 text-center text-sm">
          <Link href="/login" className="text-brand underline">
            Sign in
          </Link>{" "}
          to chat. Demo accounts are on the sign-in page.
        </p>
      )}
    </section>
  );
}
