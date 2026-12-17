"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import type { AgentLocale, ChatMessage } from "@/lib/agents/types";
import { apiRequest } from "@/lib/apiClient";

const BANGLA_CHAR_RE = /[\u0980-\u09FF]/;

function inferMessageLocale(content: string): AgentLocale {
  return BANGLA_CHAR_RE.test(content) ? "bn" : "en";
}

export function FarmChatDrawer() {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [translatingChat, setTranslatingChat] = useState(false);
  const [error, setError] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [translatedByLocale, setTranslatedByLocale] = useState<
    Partial<Record<AgentLocale, Record<string, string>>>
  >({});
  const msgOriginRef = useRef<Record<string, AgentLocale>>({});
  const lastAttemptRef = useRef<string | null>(null);
  const translatingRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  function openDrawer() {
    setOpen(true);
    if (loaded || loadingHistory) return;
    setLoadingHistory(true);
    setError(false);
    void apiRequest<{ messages: ChatMessage[] }>("/api/chat", {
      cache: "no-store",
    })
      .then((res) => {
        for (const msg of res.messages) {
          msgOriginRef.current[msg.id] = inferMessageLocale(msg.content);
        }
        setMessages(res.messages);
        setLoaded(true);
      })
      .catch(() => {
        setError(true);
      })
      .finally(() => {
        setLoadingHistory(false);
      });
  }

  const translateMissing = useCallback(
    async (targetLocale: AgentLocale, list: { id: string; content: string }[]) => {
      if (translatingRef.current || list.length === 0) return;
      translatingRef.current = true;
      setTranslatingChat(true);
      try {
        const res = await apiRequest<{ translations: Record<string, string> }>(
          "/api/chat/translate",
          {
            method: "POST",
            body: JSON.stringify({ locale: targetLocale, messages: list }),
          },
        );
        setTranslatedByLocale((prev) => ({
          ...prev,
          [targetLocale]: {
            ...(prev[targetLocale] ?? {}),
            ...res.translations,
          },
        }));
      } catch {
        lastAttemptRef.current = null;
      } finally {
        translatingRef.current = false;
        setTranslatingChat(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open || !loaded || messages.length === 0 || translatingRef.current) {
      return;
    }
    const existingForLocale = translatedByLocale[locale] ?? {};
    const missing = messages
      .filter((msg) => {
        const origin =
          msgOriginRef.current[msg.id] ?? inferMessageLocale(msg.content);
        return origin !== locale && !existingForLocale[msg.id];
      })
      .map((msg) => ({ id: msg.id, content: msg.content }));

    if (missing.length === 0) return;

    const attemptKey = `${locale}:${missing.map((m) => m.id).join(",")}`;
    if (lastAttemptRef.current === attemptKey) return;
    lastAttemptRef.current = attemptKey;

    void Promise.resolve().then(() => translateMissing(locale, missing));
  }, [loaded, locale, messages, open, translateMissing, translatedByLocale]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, translatedByLocale, locale]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(false);
    setInput("");

    try {
      const res = await apiRequest<{
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
      }>("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: trimmed, locale }),
      });
      msgOriginRef.current[res.userMessage.id] = locale;
      msgOriginRef.current[res.assistantMessage.id] = locale;
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setLoaded(true);
    } catch {
      setInput(trimmed);
      setError(true);
    } finally {
      setSending(false);
    }
  }

  async function clearHistory() {
    if (sending) return;
    setError(false);
    try {
      await apiRequest<{ success: true }>("/api/chat", { method: "DELETE" });
      msgOriginRef.current = {};
      lastAttemptRef.current = null;
      setTranslatedByLocale({});
      setMessages([]);
    } catch {
      setError(true);
    }
  }

  const starterChips = [
    t("chat.chip.water"),
    t("chat.chip.urea"),
    t("chat.chip.cost"),
  ];

  return (
    <div className="fixed bottom-4 right-4 z-40">
      {!open ? (
        <button
          type="button"
          onClick={openDrawer}
          className="btn btn-primary shadow-[4px_4px_0_var(--ink)]"
        >
          {t("chat.open")}
        </button>
      ) : (
        <section
          aria-label={t("chat.title")}
          className="flex h-[70vh] max-h-[560px] w-[calc(100vw-2rem)] max-w-md flex-col border-[1.5px] border-[var(--ink)] bg-[var(--newsprint)] shadow-[6px_6px_0_var(--ink)]"
        >
          <header className="flex items-center justify-between gap-2 border-b-[1.5px] border-[var(--ink)] bg-[var(--ink-soft)] px-4 py-3 text-[var(--newsprint)]">
            <div className="min-w-0">
              <h2 className="display truncate text-lg text-[var(--newsprint)]">
                {t("chat.title")}
              </h2>
              <p className="truncate font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-wider text-[rgba(243,239,230,0.75)]">
                {translatingChat ? t("chat.translating") : t("chat.subtitle")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {messages.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void clearHistory()}
                  className="border border-[rgba(243,239,230,0.4)] px-2 py-1 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-wider text-[var(--newsprint)] hover:bg-[rgba(243,239,230,0.14)]"
                >
                  {t("chat.clear")}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="border border-[var(--newsprint)] px-2 py-1 font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase tracking-wider text-[var(--newsprint)] hover:bg-[var(--newsprint)] hover:text-[var(--ink)]"
              >
                {t("chat.close")}
              </button>
            </div>
          </header>

          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto bg-[var(--parchment)] p-3.5"
          >
            {loadingHistory ? (
              <p className="text-sm text-[var(--muted)]">{t("api.loading")}</p>
            ) : messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-[var(--muted)]">
                  {t("chat.empty")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {starterChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendMessage(chip)}
                      className="border border-[var(--ink)] bg-[var(--newsprint)] px-2.5 py-1.5 text-left text-xs font-semibold text-[var(--leaf-deep)] hover:bg-[rgba(35,79,50,0.08)]"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const rawContent =
                  translatedByLocale[locale]?.[msg.id] ?? msg.content;
                const displayContent = rawContent.replace(/<\/?[a-z][^>]*>/gi, "");
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] border px-3 py-2 text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "border-[var(--ink)] bg-[var(--ink-soft)] text-[var(--newsprint)]"
                          : "border-[var(--ink)] bg-[var(--newsprint)] text-[var(--ink)]"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{displayContent}</p>
                      {msg.role === "assistant" ? (
                        <p className="mt-1 font-[family-name:var(--font-mono)] text-[9px] uppercase tracking-wider text-[var(--muted)]">
                          {msg.source === "gemini"
                            ? t("plan.source.gemini")
                            : t("plan.source.fallback")}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
            {sending ? (
              <p className="animate-pulse text-xs text-[var(--muted)]">
                {t("chat.sending")}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                {t("chat.error")}
              </p>
            ) : null}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex gap-2 border-t-[1.5px] border-[var(--ink)] bg-[var(--newsprint)] p-3"
          >
            <input
              type="text"
              value={input}
              maxLength={1000}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("chat.placeholder")}
              className="min-w-0 flex-1 border border-[var(--ink)] bg-[var(--parchment)] px-3 py-2 text-sm outline-none focus:border-[var(--leaf)]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="btn btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              {t("chat.send")}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
