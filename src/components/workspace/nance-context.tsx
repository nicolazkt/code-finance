"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { NanceRichCard } from "@/domain/finance/nance-cards.mts";

export type FloatingModuleLink = { label: string; href: string };

export type FloatingChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed: string[];
  moduleLinks: FloatingModuleLink[];
  richCards?: NanceRichCard[];
  interrupted?: boolean;
};

type NanceAssistantContextValue = {
  open: boolean;
  setOpen: (next: boolean) => void;
  valuesHidden: boolean;
  activeConversationId: string | null;
  messages: FloatingChatMessage[];
  draft: string;
  setDraft: (value: string) => void;
  contextLabel: string | null;
  sending: boolean;
  activeToolLabel: string | null;
  errorMsg: string | null;
  noticeMsg: string | null;
  openWithDraft: (prompt: string, contextLabel?: string) => void;
  sendMessage: (rawText?: string) => Promise<void>;
  cancelGeneration: () => void;
  startNewConversation: () => void;
};

const NanceAssistantContext = createContext<NanceAssistantContextValue | null>(
  null,
);

export function NanceAssistantProvider({
  valuesHidden,
  children,
}: {
  valuesHidden: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [messages, setMessages] = useState<FloatingChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [contextLabel, setContextLabel] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const openWithDraft = useCallback((prompt: string, label?: string) => {
    setDraft(prompt.trim().slice(0, 1200));
    setContextLabel(label ?? null);
    setErrorMsg(null);
    setNoticeMsg(null);
    setOpen(true);
  }, []);

  const cancelGeneration = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const startNewConversation = useCallback(() => {
    if (sending) return;
    setActiveConversationId(null);
    setMessages([]);
    setContextLabel(null);
    setErrorMsg(null);
    setNoticeMsg(null);
    setActiveToolLabel(null);
  }, [sending]);

  const sendMessage = useCallback(
    async (rawText?: string) => {
      const text = (rawText ?? draft).trim();
      if (!text || sending) return;

      const controller = new AbortController();
      abortRef.current = controller;

      setSending(true);
      setErrorMsg(null);
      setNoticeMsg(null);
      setActiveToolLabel(null);
      if (!rawText) setDraft("");

      seqRef.current += 1;
      const seq = seqRef.current;
      const tempUserId = `fu-${seq}`;
      const tempAssistantId = `fa-${seq}`;

      setMessages((prev) => [
        ...prev,
        {
          id: tempUserId,
          role: "user",
          content: text,
          toolsUsed: [],
          moduleLinks: [],
        },
        {
          id: tempAssistantId,
          role: "assistant",
          content: "",
          toolsUsed: [],
          moduleLinks: [],
        },
      ]);

      try {
        const res = await fetch("/api/private/nance/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: text,
            conversationId: activeConversationId,
          }),
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as {
            message?: string;
          };
          throw new Error(
            errData.message ||
              "Não foi possível obter resposta do Nance agora. Tente novamente.",
          );
        }

        if (!res.body) {
          throw new Error("Stream indisponível na resposta.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finishedCleanly = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const evt = JSON.parse(trimmed) as
              | { type: "conversation"; id: string; title: string }
              | { type: "tool"; name: string; label: string }
              | { type: "delta"; text: string }
              | {
                  type: "done";
                  messageId: string;
                  toolsUsed: string[];
                  moduleLinks: FloatingModuleLink[];
                  richCards?: NanceRichCard[];
                }
              | { type: "interrupted"; messageId?: string; message: string }
              | { type: "error"; message: string };

            if (evt.type === "conversation") {
              setActiveConversationId(evt.id);
            } else if (evt.type === "tool") {
              setActiveToolLabel(`Consultando ${evt.label}…`);
            } else if (evt.type === "delta") {
              setActiveToolLabel(null);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId
                    ? { ...m, content: m.content + evt.text }
                    : m,
                ),
              );
            } else if (evt.type === "done") {
              finishedCleanly = true;
              setActiveToolLabel(null);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId
                    ? {
                        ...m,
                        id: evt.messageId,
                        toolsUsed: evt.toolsUsed,
                        moduleLinks: evt.moduleLinks,
                        richCards: evt.richCards,
                      }
                    : m,
                ),
              );
            } else if (evt.type === "interrupted") {
              finishedCleanly = true;
              setActiveToolLabel(null);
              setNoticeMsg(evt.message);
              setMessages((prev) =>
                prev
                  .map((m) =>
                    m.id === tempAssistantId
                      ? { ...m, id: evt.messageId ?? m.id, interrupted: true }
                      : m,
                  )
                  .filter(
                    (m) => !(m.id === tempAssistantId && !m.content.trim()),
                  ),
              );
            } else if (evt.type === "error") {
              throw new Error(evt.message);
            }
          }
        }

        if (!finishedCleanly && !controller.signal.aborted) {
          setNoticeMsg("A conexão foi encerrada antes do término da resposta.");
          setMessages((prev) =>
            prev
              .map((m) =>
                m.id === tempAssistantId ? { ...m, interrupted: true } : m,
              )
              .filter((m) => !(m.id === tempAssistantId && !m.content.trim())),
          );
        }
      } catch (err) {
        if (controller.signal.aborted) {
          setNoticeMsg("Geração cancelada.");
          setMessages((prev) =>
            prev
              .map((m) =>
                m.id === tempAssistantId ? { ...m, interrupted: true } : m,
              )
              .filter((m) => !(m.id === tempAssistantId && !m.content.trim())),
          );
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Erro ao conversar com o Nance AI.",
          );
          setMessages((prev) =>
            prev.filter(
              (m) => !(m.id === tempAssistantId && !m.content.trim()),
            ),
          );
        }
      } finally {
        abortRef.current = null;
        setSending(false);
        setActiveToolLabel(null);
      }
    },
    [activeConversationId, draft, sending],
  );

  return (
    <NanceAssistantContext.Provider
      value={{
        open,
        setOpen,
        valuesHidden,
        activeConversationId,
        messages,
        draft,
        setDraft,
        contextLabel,
        sending,
        activeToolLabel,
        errorMsg,
        noticeMsg,
        openWithDraft,
        sendMessage,
        cancelGeneration,
        startNewConversation,
      }}
    >
      {children}
    </NanceAssistantContext.Provider>
  );
}

export function useNanceAssistant() {
  return useContext(NanceAssistantContext);
}
