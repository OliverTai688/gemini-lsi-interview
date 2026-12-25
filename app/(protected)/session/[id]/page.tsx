//app/session/[id]/page.tsx
"use client";

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
} from "react";
import {
  Mic,
  MicOff,
  Loader2,
  FileText,
  Sparkles,
  ChevronLeft,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useParams, useRouter } from "next/navigation";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useLanguage } from "@/context/LanguageContext";

import {
  GoogleGenAI,
  LiveServerMessage,
} from "@google/genai";

import {
  LIVE_API_VERSION,
  LIVE_CONFIG,
  LIVE_MODEL,
} from "@/lib/live-config";

import {
  createBlob,
  decode,
  decodeAudioData,
} from "@/lib/audio-utils";

// -------------------------
// 型別
// -------------------------
type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  audioBase64?: string | null;
};

type Status = "idle" | "connecting" | "connected" | "error";

type TranscriptResponse = {
  title?: string;
  messages?: {
    role: "user" | "model" | "assistant";
    content: string;
    timestamp: string;
    audioBase64?: string | null;
  }[];
};

// -------------------------
export default function LiveInterviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useLanguage();

  // -------------------------
  // State
  // -------------------------
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionTitle, setSessionTitle] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [textInput, setTextInput] = useState("");
  const [notice, setNotice] = useState<"" | "blocked" | "unsaved">("");

  const [currentInput, setCurrentInput] = useState("");
  const [currentOutput, setCurrentOutput] = useState("");

  // -------------------------
  // Refs
  // -------------------------
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const sessionPromiseRef = useRef<Promise<any> | null>(null);

  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);

  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const nextStartTimeRef = useRef<number>(0);
  const audioSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const currentInputRef = useRef("");
  const currentOutputRef = useRef("");
  const messagesRef = useRef<ChatMessage[]>([]);
  const audioChunksBase64Ref = useRef<string[]>([]);

  const buildContextHistory = (msgs: ChatMessage[]) => {
  return msgs
    .map(m => {
      const speaker = m.role === "user" ? "User" : "Assistant";
      return `${speaker}: ${m.content}`;
    })
    .join("\n");
};


  // keep messages ref sync
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // -------------------------
  // 載入舊 transcript
  // -------------------------
  useEffect(() => {
    const fetchTranscript = async () => {
      try {
        const res = await fetch(`/api/session/${id}/transcript`);
        if (!res.ok) {
          setNotice("blocked");
          return;
        }
        const data: TranscriptResponse = await res.json();

        setSessionTitle(data.title || t.sessionPage.startTitle);

        const loaded =
          data.messages?.map((m) => ({
            role: m.role === "model" ? "assistant" : (m.role as "user" | "assistant"),
            content: m.content,
            timestamp: m.timestamp,
            audioBase64: m.audioBase64 ?? null,
          })) ?? [];

        setMessages(loaded);
      } catch (err) {
        console.error("Failed to fetch transcript:", err);
      }
    };

    fetchTranscript();
  }, [id, t.sessionPage.startTitle]);

  // -------------------------
  // Scroll bottom
  // -------------------------
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, currentOutput]);

  // -------------------------
  // 停止音訊管線
  // -------------------------
  const stopAudioProcessing = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }

    if (mediaStreamSourceRef.current) {
      mediaStreamSourceRef.current.disconnect();
      mediaStreamSourceRef.current = null;
    }

    if (inputAudioContextRef.current && inputAudioContextRef.current.state !== "closed") {
      inputAudioContextRef.current.close().catch(console.error);
    }
    if (outputAudioContextRef.current && outputAudioContextRef.current.state !== "closed") {
      outputAudioContextRef.current.close().catch(console.error);
    }

    audioSourcesRef.current.forEach((s) => s.stop());
    audioSourcesRef.current.clear();

    inputAudioContextRef.current = null;
    outputAudioContextRef.current = null;
  }, []);

  // -------------------------
  const stopConversation = useCallback(async () => {
    if (sessionPromiseRef.current) {
      try {
        const session = await sessionPromiseRef.current;
        session.close();
      } catch (err) {
        console.error("Error closing session:", err);
      }
      sessionPromiseRef.current = null;
    }

    stopAudioProcessing();
    setStatus("idle");
  }, [stopAudioProcessing]);

  // -------------------------
  // Toggle Live Session
  // -------------------------
  const handleToggleConversation = useCallback(async () => {
    // 正在連線 → 停止
    if (status === "connected" || status === "connecting") {
      await stopConversation();
      return;
    }

    // idle → 建立
    if (status === "idle" || status === "error") {
      setStatus("connecting");

      setCurrentInput("");
      setCurrentOutput("");
      currentInputRef.current = "";
      currentOutputRef.current = "";
      audioChunksBase64Ref.current = [];

      try {
        const res = await fetch(`/api/session/${id}/live-token`, {
          method: "POST",
        });
        const { token } = await res.json();
        if (!res.ok || !token) {
          console.error("Failed to get live token:", res.status);
          setStatus("error");
          return;
        }

        const ai = new GoogleGenAI({
          apiKey: token,
          httpOptions: { apiVersion: LIVE_API_VERSION },
        });

        sessionPromiseRef.current = ai.live.connect({
          model: LIVE_MODEL,

          callbacks: {
           onopen: async () => {
  setStatus("connected");

  // --- 1) 建立 AudioContext ---
  const inCtx = new AudioContext({ sampleRate: 16000 });
  const outCtx = new AudioContext({ sampleRate: 24000 });

  inputAudioContextRef.current = inCtx;
  outputAudioContextRef.current = outCtx;
  nextStartTimeRef.current = 0;

 // --- 2) 注入完整歷史（最關鍵）---
try {
  const historyText = messagesRef.current
    .map((m) => {
      const speaker = m.role === "user" ? "User" : "Assistant";
      return `${speaker}: ${m.content}`;
    })
    .join("\n");

  if (historyText.trim().length > 0) {
    sessionPromiseRef.current?.then((session) => {
      session.sendRealtimeInput({
        text:
          `${t.system.prompt}\n\n` +
          `# Conversation History\n` +
          `${historyText}\n\n` +
          `# Continue the Interview\n` +
          `請延續上述脈絡繼續語音對話。`,
      });
    });
  }
} catch (err) {
  console.error("Failed to send history preload:", err);
}


  // --- 3) 麥克風 Audio Pipeline ---
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  mediaStreamRef.current = stream;

  const source = inCtx.createMediaStreamSource(stream);
  mediaStreamSourceRef.current = source;

  const proc = inCtx.createScriptProcessor(4096, 1, 1);
  scriptProcessorRef.current = proc;

  proc.onaudioprocess = (e) => {
    const inputData = e.inputBuffer.getChannelData(0);
    const pcmBlob = createBlob(inputData);

    sessionPromiseRef.current?.then((session) => {
      session.sendRealtimeInput({ media: pcmBlob });
    });
  };

  source.connect(proc);
  proc.connect(inCtx.destination);
},


            onmessage: async (message: LiveServerMessage) => {
              // 使用者語音文字
              const userText = message.serverContent?.inputTranscription?.text;
              if (userText) {
                currentInputRef.current += userText;
                setCurrentInput(currentInputRef.current);
              }

              // AI 文字
              const aiText = message.serverContent?.outputTranscription?.text;
              if (aiText) {
                currentOutputRef.current += aiText;
                setCurrentOutput(currentOutputRef.current);
              }

              // AI 語音
              const base64Audio =
                message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;

              if (base64Audio && outputAudioContextRef.current) {
                audioChunksBase64Ref.current.push(base64Audio);

                const audioCtx = outputAudioContextRef.current;

                nextStartTimeRef.current = Math.max(
                  nextStartTimeRef.current,
                  audioCtx.currentTime
                );

                const audioBuffer = await decodeAudioData(
                  decode(base64Audio),
                  audioCtx,
                  24000,
                  1
                );

                const s = audioCtx.createBufferSource();
                s.buffer = audioBuffer;
                s.connect(audioCtx.destination);

                s.addEventListener("ended", () => {
                  audioSourcesRef.current.delete(s);
                });

                s.start(nextStartTimeRef.current);
                nextStartTimeRef.current += audioBuffer.duration;

                audioSourcesRef.current.add(s);
              }

              // 回合結束
              if (message.serverContent?.turnComplete) {
                const fullInput = currentInputRef.current.trim();
                const fullOutput = currentOutputRef.current.trim();

                const timestamp = new Date().toISOString();

                setMessages((prev) => {
  const newMessages: ChatMessage[] = [];

  if (fullInput) {
    newMessages.push({
      role: "user",
      content: fullInput,
      timestamp,
    });
  }

  if (fullOutput) {
    newMessages.push({
      role: "assistant",
      content: fullOutput,
      timestamp,
    });
  }

  return [...prev, ...newMessages];
});


                const audioBase64 = audioChunksBase64Ref.current.join("") || null;

                // reset
                currentInputRef.current = "";
                currentOutputRef.current = "";
                audioChunksBase64Ref.current = [];
                setCurrentInput("");
                setCurrentOutput("");

                // 存 DB
                try {
                  const save = (audio: string | null) =>
                    fetch(`/api/session/${id}/live-turn`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ userText: fullInput, aiText: fullOutput, audioBase64: audio }),
                    });
                  let saved = await save(audioBase64);
                  if (saved.status === 413) saved = await save(null);
                  if (!saved.ok) throw new Error(`HTTP ${saved.status}`);
                } catch (err) {
                  console.error("Failed to save live turn:", err);
                  setNotice("unsaved");
                  stopConversation();
                }
              }

              // 模型被打斷 → 停止所有正在播放
              if (message.serverContent?.interrupted) {
                audioSourcesRef.current.forEach((s) => s.stop());
                audioSourcesRef.current.clear();
                nextStartTimeRef.current = 0;
              }
            },

            onerror: (e: any) => {
              console.error("Live session error:", e);
              setStatus("error");
              stopAudioProcessing();
            },

            onclose: () => {
              setStatus("idle");
              stopAudioProcessing();
            },
          },

          config: LIVE_CONFIG,
        });
      } catch (err) {
        console.error("Failed to start live conversation:", err);
        setStatus("error");
        stopAudioProcessing();
      }
    }
  }, [id, status, stopConversation, stopAudioProcessing, t.system.prompt]);

  // -------------------------
  // Text 模式
  // -------------------------
  const sendTextMessage = async () => {
    if (!textInput.trim()) return;

    const msg: ChatMessage = {
      role: "user",
      content: textInput,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, msg]);
    setTextInput("");

    try {
      await fetch(`/api/session/${id}/transcript`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: msg.content }),
      });
    } catch (err) {
      console.error("Failed to send text:", err);
    }
  };

  const formatTime = (timestamp: string) => {
    const d = new Date(timestamp);
    return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  };

  const isProcessing = status === "connecting";

  // -------------------------
  return (
    <div className="flex flex-col h-screen bg-white">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push("/home")}
              className="text-gray-600 hover:text-black"
            >
              <ChevronLeft className="w-4 h-4 mr-1" />
              {t.sessionPage.back}
            </Button>

            <div className="h-6 w-px bg-gray-200" />

            <h1 className="text-lg font-light">{sessionTitle}</h1>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push(`/session/${id}/transcript`)}
            >
              <FileText className="w-4 h-4 mr-2" />
              {t.sessionPage.fullTranscript}
            </Button>

            <Button
              size="sm"
              className="bg-orange-500 hover:bg-orange-600 text-white"
              onClick={() => router.push(`/session/${id}/summary`)}
            >
              <Sparkles className="w-4 h-4 mr-2" />
              {t.sessionPage.generateSummary}
            </Button>
          </div>
        </div>
      </header>

      {/* Messages */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-6 py-8">
          {messages.length === 0 && !currentOutput ? (
            <div className="flex flex-col items-center py-20 text-center">
              <Mic className="w-8 h-8 text-gray-400 mb-4" />
              <h3 className="text-lg font-light">
                {t.sessionPage.startTitle}
              </h3>
              <p className="text-sm text-gray-500">
                {t.sessionPage.startSubtitle}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <Card
                    className={`max-w-[75%] rounded-2xl p-4 shadow-sm ${
                      msg.role === "user"
                        ? "bg-gray-900 text-white border-gray-900"
                        : "bg-white text-black border-gray-200"
                    }`}
                  >
                    <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                    <p
                      className={`text-xs mt-2 ${
                        msg.role === "user" ? "text-gray-400" : "text-gray-500"
                      }`}
                    >
                      {formatTime(msg.timestamp)}
                    </p>
                  </Card>
                </div>
              ))}

              {/* 即時 output */}
              {currentOutput && (
                <div className="flex justify-start">
                  <Card className="max-w-[75%] p-4 rounded-2xl shadow-sm bg-white">
                    <p className="text-sm whitespace-pre-wrap">{currentOutput}</p>
                    <p className="text-xs mt-2 text-gray-500">...</p>
                  </Card>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </main>

      {/* Input */}
      <footer className="border-t border-gray-200 bg-white min-h-[150px]">
        <div className="max-w-4xl mx-auto px-6 py-4">

          {/* Live toggle */}
          <div className="flex flex-col items-center gap-3 mb-4">
            <Button
              size="lg"
              disabled={isProcessing || notice === "blocked"}
              onClick={handleToggleConversation}
              className={`rounded-full w-16 h-16 shadow-lg transition-all active:scale-95 ${
                status === "connected"
                  ? "bg-red-500 animate-pulse"
                  : "bg-orange-500 hover:bg-orange-600"
              }`}
            >
              {isProcessing ? (
                <Loader2 className="w-6 h-6 text-white animate-spin" />
              ) : status === "connected" ? (
                <MicOff className="w-6 h-6 text-white" />
              ) : (
                <Mic className="w-6 h-6 text-white" />
              )}
            </Button>

            {notice && (
              <p role="alert" className="text-sm text-red-600">
                {notice === "blocked"
                  ? t.sessionPage.liveStatus.blocked
                  : t.sessionPage.liveStatus.unsaved}
              </p>
            )}
            <span className="text-xs text-gray-500">
              {status === "connected"
                ? t.sessionPage.liveStatus.connected
                : status === "connecting"
                ? t.sessionPage.liveStatus.connecting
                : status === "error"
                ? t.sessionPage.liveStatus.error
                : t.sessionPage.liveStatus.idle}
            </span>
          </div>

          {/* Text mode */}
          {/* <div className="flex items-center gap-2 mt-2">
            <Input
              placeholder={t.sessionPage.textPlaceholder}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendTextMessage();
                }
              }}
              className="flex-1"
            />

            <Button
              disabled={!textInput.trim()}
              onClick={sendTextMessage}
              className="bg-orange-500 text-white hover:bg-orange-600"
            >
              Send
            </Button>
          </div> */}
        </div>
      </footer>
    </div>
  );
}
