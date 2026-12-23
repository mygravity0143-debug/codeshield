import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bot, Check, Copy, Mic, MicOff, Send, Sparkles, User as UserIcon } from "lucide-react";
import { apiRequest, streamAssistantChat } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { ChatMessage } from "../../types";

const QUICK_PROMPTS = [
  "Summarize the highest-risk vulnerabilities in my active project and how to fix them.",
  "Explain the architecture and key modules of the selected project.",
  "Generate a secure FastAPI endpoint with Pydantic validation and parameterized SQL.",
];

export function AssistantView() {
  const { selectedProjectId, projects, pushToast } = useApp();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [listening, setListening] = useState(false);
  const [engineStatus, setEngineStatus] = useState("Checking AI engine...");
  const [copiedId, setCopiedId] = useState<string | number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const activeProject = projects.find((p) => p.id === selectedProjectId);

  useEffect(() => {
    apiRequest<{ active_engine: string }>("/assistant/status")
      .then((s) => setEngineStatus(s.active_engine))
      .catch(() => setEngineStatus("CodeShield RAG Engine"));
  }, []);

  useEffect(() => {
    const query = selectedProjectId ? `?project_id=${selectedProjectId}` : "";
    apiRequest<{ messages: ChatMessage[] }>(`/assistant/history${query}`)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [selectedProjectId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const toggleVoiceInput = () => {
    const SpeechRecognition =
      (window as unknown as { webkitSpeechRecognition?: new () => unknown; SpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      pushToast({
        type: "info",
        title: "Voice Input Unavailable",
        description: "Your browser does not support Web Speech recognition. Type your prompt below.",
      });
      return;
    }

    if (listening) {
      setListening(false);
      return;
    }

    const rec = new SpeechRecognition() as {
      lang: string;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = "en-US";
    setListening(true);
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript || "";
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const sendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || streaming) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: prompt,
    };
    const assistantId = `a-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    if (!textOverride) setInput("");
    setStreaming(true);

    try {
      await streamAssistantChat(
        prompt,
        selectedProjectId,
        (meta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, engine: meta.engine, sources: meta.sources }
                : m
            )
          );
        },
        (token) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + token } : m
            )
          );
        },
        () => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m))
          );
        }
      );
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                streaming: false,
                content: err instanceof Error ? err.message : "Failed to reach AI backend.",
              }
            : m
        )
      );
    } finally {
      setStreaming(false);
    }
  };

  const copyMessage = (id: string | number, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 overflow-hidden shadow-lg">
      {/* Header + Voice Waveform Visualizer */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-navy-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-navy-900/70">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-sky-400 text-white flex items-center justify-center shadow-glow">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold flex items-center gap-2">
              CodeShield AI Assistant
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-600 dark:text-sky-300">
                {engineStatus}
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Context: {activeProject ? activeProject.name : "General Workspace"}
            </p>
          </div>
        </div>

        {/* Live Voice / Streaming Waveform Animation */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 h-7 px-3 rounded-full bg-slate-200/70 dark:bg-navy-800" aria-label="AI activity waveform">
            {[0, 1, 2, 3, 4, 5, 6].map((bar) => (
              <motion.span
                key={bar}
                animate={
                  streaming || listening
                    ? {
                        height: [6, 18 + (bar % 3) * 4, 8, 22, 6],
                      }
                    : { height: 5 }
                }
                transition={
                  streaming || listening
                    ? {
                        duration: 0.75,
                        repeat: Infinity,
                        delay: bar * 0.08,
                        ease: "easeInOut",
                      }
                    : { duration: 0.2 }
                }
                className={`w-1 rounded-full ${
                  listening
                    ? "bg-rose-400"
                    : streaming
                    ? "bg-sky-400"
                    : "bg-slate-400 dark:bg-slate-600"
                }`}
              />
            ))}
            <span className="ml-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-300">
              {listening ? "Listening" : streaming ? "Streaming" : "Ready"}
            </span>
          </div>
        </div>
      </div>

      {/* Chat Stream */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl mx-auto text-center py-10 space-y-5"
          >
            <div className="w-12 h-12 rounded-2xl bg-sky-500/15 text-sky-500 flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Ask CodeShield Anything</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Powered by project-aware RAG retrieval and local Ollama / CodeShield reasoning.
              </p>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 text-left">
              {QUICK_PROMPTS.map((q) => (
                <motion.button
                  key={q}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => sendMessage(q)}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-900/70 hover:border-sky-400 text-xs font-medium leading-relaxed transition-colors"
                >
                  {q}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}

        <AnimatePresence initial={false}>
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.22 }}
                className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
              >
                {!isUser && (
                  <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0 mt-1">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-3xl rounded-2xl px-4 py-3 text-sm leading-relaxed relative group ${
                    isUser
                      ? "bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-md"
                      : "bg-slate-100 dark:bg-navy-900/90 border border-slate-200 dark:border-navy-700/80 text-slate-800 dark:text-slate-100"
                  }`}
                >
                  {!isUser && msg.sources && msg.sources.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {msg.sources.map((src) => (
                        <span
                          key={src}
                          className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-300 text-[10px] font-semibold"
                        >
                          {src}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap font-sans">
                    {msg.content}
                    {msg.streaming && (
                      <motion.span
                        animate={{ opacity: [1, 0, 1] }}
                        transition={{ duration: 0.8, repeat: Infinity }}
                        className="inline-block w-2 h-4 ml-1 bg-sky-400 align-middle rounded-sm"
                      />
                    )}
                  </div>

                  {!isUser && !msg.streaming && msg.content && (
                    <button
                      type="button"
                      onClick={() => copyMessage(msg.id, msg.content)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-sky-400 transition-colors"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy response
                        </>
                      )}
                    </button>
                  )}
                </div>

                {isUser && (
                  <div className="w-8 h-8 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center shrink-0 mt-1">
                    <UserIcon className="w-4 h-4" />
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="p-4 border-t border-slate-200 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-900/70 flex items-center gap-2.5"
      >
        <button
          type="button"
          onClick={toggleVoiceInput}
          aria-label="Toggle voice input"
          className={`p-2.5 rounded-xl border transition-colors ${
            listening
              ? "border-rose-500 bg-rose-500/15 text-rose-400"
              : "border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-850 text-slate-500 hover:text-sky-400"
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about vulnerabilities, generate secure code, or explain a project file..."
          className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-850 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
        />

        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          disabled={streaming || !input.trim()}
          type="submit"
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 shadow-glow-blue"
        >
          <Send className="w-4 h-4" />
          Send
        </motion.button>
      </form>
    </div>
  );
}
