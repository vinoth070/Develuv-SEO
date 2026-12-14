import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  CalendarPlus,
  Languages,
  MessageSquarePlus,
  Mic,
  MicOff,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import {
  createCalendarItem,
  createKeywordIdea,
  deleteAiConversation,
  listAiConversations,
  listAnalyticsSnapshots,
  upsertAiConversation,
} from '../lib/firestoreRepo';
import type {
  AiConversation,
  AiConversationMessage,
  AnalyticsSnapshot,
  ApiEnvelope,
} from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { useToast } from '../components/ui/ToastProvider';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';

interface AgentReplyPayload {
  reply: string;
  detectedLanguage?: 'english' | 'tamil' | 'tanglish';
  actionCards: NonNullable<AiConversationMessage['actionCards']>;
  caveats: string[];
}

const STARTER_PROMPTS = [
  'Review my recent synced videos and suggest 3 packaging improvements.',
  'Ennoda channel-ku next week epdi high-retention Shorts & Long-form plan pannalam?',
  'என் சேனலில் பார்வையாளர்களை அதிகரிக்க அடுத்த 3 வீடியோ யோசனைகள் கொடுங்கள்.',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function AgentPage() {
  const { user, profile } = useAuth();
  const { status, channel, videos } = useWorkspace();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConvoId, setActiveConvoId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiConversationMessage[]>([]);
  const [latestSnapshot, setLatestSnapshot] = useState<AnalyticsSnapshot | null>(null);

  const [languageMode, setLanguageMode] = useState<'auto' | 'english' | 'tamil' | 'tanglish'>('auto');
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);

  // Voice input & TTS playback
  const [listening, setListening] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const loadWorkspaceContext = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [convos, snaps] = await Promise.all([
        listAiConversations(user.uid, 20),
        listAnalyticsSnapshots(user.uid, 1),
      ]);
      setConversations(convos);
      setLatestSnapshot(snaps[0] || null);
      if (convos.length > 0 && !activeConvoId) {
        setActiveConvoId(convos[0].id);
        setMessages(convos[0].messages || []);
      }
    } finally {
      setLoading(false);
    }
  }, [user, activeConvoId]);

  useEffect(() => {
    void loadWorkspaceContext();
  }, [loadWorkspaceContext]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
        window.speechSynthesis?.cancel();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const handleToggleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      pushToast({
        title: 'Voice input unavailable',
        description: 'Your current browser does not expose Web SpeechRecognition.',
        tone: 'info',
      });
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = languageMode === 'tamil' ? 'ta-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setPromptInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      setListening(false);
      pushToast({ title: 'Voice capture interrupted', tone: 'error' });
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSpeakReply = (text: string, idx: number, lang?: 'english' | 'tamil' | 'tanglish') => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      pushToast({ title: 'Speech synthesis unavailable in this browser', tone: 'info' });
      return;
    }

    window.speechSynthesis.cancel();
    if (speakingIdx === idx) {
      setSpeakingIdx(null);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'tamil' ? 'ta-IN' : 'en-IN';
    utterance.onend = () => setSpeakingIdx(null);
    utterance.onerror = () => setSpeakingIdx(null);
    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utterance);
  };

  const handleSelectConversation = (convo: AiConversation) => {
    setActiveConvoId(convo.id);
    setMessages(convo.messages || []);
  };

  const handleNewConversation = () => {
    setActiveConvoId(null);
    setMessages([]);
    setPromptInput('');
  };

  const handleDeleteConversation = async (id: string) => {
    await deleteAiConversation(id);
    if (activeConvoId === id) {
      setActiveConvoId(null);
      setMessages([]);
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
    pushToast({ title: 'Conversation removed', tone: 'info' });
  };

  const handleSendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? promptInput).trim();
    if (!user || prompt.length < 2 || sending) return;

    const userMsg: AiConversationMessage = {
      role: 'user',
      content: prompt,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) setPromptInput('');
    setSending(true);

    try {
      const res = await authFetch('/api/agent/chat', {
        method: 'POST',
        body: JSON.stringify({
          prompt,
          preferredLanguage: languageMode,
          history: messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
          channelContext: {
            connected: Boolean(status?.connected && channel),
            channelTitle: channel?.channelTitle || undefined,
            subscriberCount: channel?.subscriberCount ?? null,
            videoCount: channel?.videoCount ?? null,
            recentVideos: videos.slice(0, 10).map((v) => ({
              youtubeVideoId: v.youtubeVideoId,
              title: v.title,
              viewCount: v.viewCount,
              formatClassification: v.formatClassification,
            })),
            analyticsSummary: latestSnapshot
              ? {
                  periodStart: latestSnapshot.periodStart,
                  periodEnd: latestSnapshot.periodEnd,
                  ...latestSnapshot.metrics.summary,
                }
              : undefined,
          },
        }),
      });

      const json = (await res.json()) as ApiEnvelope<AgentReplyPayload>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to get response from Develuv AI.');
      }

      const assistantMsg: AiConversationMessage = {
        role: 'assistant',
        content: json.data.reply,
        createdAt: new Date().toISOString(),
        detectedLanguage: json.data.detectedLanguage,
        actionCards: json.data.actionCards,
        caveats: json.data.caveats,
      };
      const updatedMessages = [...nextHistory, assistantMsg];
      setMessages(updatedMessages);

      const savedTitle =
        conversations.find((c) => c.id === activeConvoId)?.title || prompt.slice(0, 80);

      const savedId = await upsertAiConversation(user.uid, activeConvoId, {
        title: savedTitle,
        channelDocId: channel?.id || '',
        messages: updatedMessages,
      });
      setActiveConvoId(savedId);

      const refreshed = await listAiConversations(user.uid, 20);
      setConversations(refreshed);
    } catch (err) {
      pushToast({
        title: 'AI Agent request failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSending(false);
    }
  };

  const handleActionCard = async (
    card: NonNullable<AiConversationMessage['actionCards']>[number],
  ) => {
    if (!user) return;
    if (card.type === 'open_seo_studio') {
      const qs = new URLSearchParams({
        topic: card.topic || card.label,
        keyword: card.primaryKeyword || '',
        format: card.format || (profile?.preferredFormat === 'shorts' ? 'shorts' : 'long_form'),
        notes: card.notes || '',
      });
      navigate(`/seo-studio?${qs.toString()}`);
      return;
    }

    if (card.type === 'save_keyword') {
      await createKeywordIdea(user.uid, {
        keyword: card.primaryKeyword || card.topic || card.label,
        intent: 'search',
        format: card.format,
        estimateLabel: 'Develuv estimate: Suggested from AI strategy chat',
        rationale: card.notes || 'Saved directly from Develuv AI Agent recommendation.',
        sampleTitleHook: card.topic || card.label,
        notes: card.notes || '',
        status: 'saved',
      });
      pushToast({ title: 'Saved keyword idea to Keywords library', tone: 'success' });
      return;
    }

    if (card.type === 'plan_calendar') {
      const targetDate = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
      await createCalendarItem(user.uid, {
        title: card.topic || card.label,
        topic: card.primaryKeyword || card.topic || card.label,
        format: card.format,
        plannedDate: targetDate,
        plannedTime: '17:00',
        slotType: 'manual',
        remindersEnabled: true,
        status: 'idea',
        hookOpening: '',
        outlineBeats: [],
        prepChecklist: ['Finalize title & thumbnail pairing', 'Draft description in SEO Studio'],
        notes: card.notes || '',
      });
      pushToast({ title: 'Added planning card to Upload Scheduler', tone: 'success' });
    }
  };

  return (
    <AppShell
      title="Develuv AI Agent"
      subtitle="Multilingual YouTube strategist (English, Tamil & Tanglish) with voice input, TTS playback, and grounded channel context."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs">
            <Languages className="h-3.5 w-3.5 text-[var(--accent-red)]" />
            <select
              aria-label="Conversation language mode"
              value={languageMode}
              onChange={(e) => setLanguageMode(e.target.value as typeof languageMode)}
              className="rounded bg-[var(--surface-card)] px-1 py-0.5 text-xs font-medium text-[var(--ink)] focus:outline-none"
            >
              <option value="auto">Auto (EN / தமிழ் / Tanglish)</option>
              <option value="english">English</option>
              <option value="tamil">தமிழ் (Tamil)</option>
              <option value="tanglish">Tanglish</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleNewConversation}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>New conversation</span>
          </button>
        </div>
      }
    >
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Conversation History Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-muted)]">
              Grounded Context
            </p>
            {status?.connected && channel ? (
              <div className="flex items-center gap-2.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-2.5">
                {channel.channelThumbnailUrl ? (
                  <img
                    src={channel.channelThumbnailUrl}
                    alt={channel.channelTitle}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full border border-[var(--accent-red)]/50 object-cover"
                  />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[var(--ink)]">
                    {channel.channelTitle}
                  </p>
                  <p className="truncate font-mono text-[10px] text-[var(--ink-muted)]">
                    {channel.customUrl || channel.youtubeChannelId}
                  </p>
                </div>
              </div>
            ) : null}
            <div className="space-y-1 text-xs text-[var(--ink-secondary)]">
              <p>
                Mode:{' '}
                <strong className="font-medium text-[var(--ink)]">
                  {status?.connected && channel ? 'Connected channel' : 'Idea mode (not connected)'}
                </strong>
              </p>
              <p>
                Indexed uploads:{' '}
                <span className="font-mono text-[var(--ink)]">{videos.length}</span>
              </p>
              <p>
                Analytics snapshot:{' '}
                <span className="font-mono text-[var(--ink)]">
                  {latestSnapshot
                    ? `${latestSnapshot.periodStart} → ${latestSnapshot.periodEnd}`
                    : 'None saved'}
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-muted)]">
              Saved Threads ({conversations.length})
            </p>
            {loading ? (
              <DeveluvLoader compact context="workspace" title="Loading threads" />
            ) : conversations.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">
                Start a conversation on the right—threads save automatically to your workspace.
              </p>
            ) : (
              <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {conversations.map((c) => (
                  <li
                    key={c.id}
                    className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs transition-colors ${
                      activeConvoId === c.id
                        ? 'border-[var(--accent-red)]/60 bg-[var(--accent-red-subtle)] text-[var(--ink)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectConversation(c)}
                      className="min-w-0 flex-1 truncate text-left"
                    >
                      {c.title}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete conversation ${c.title}`}
                      onClick={() => void handleDeleteConversation(c.id)}
                      className="shrink-0 p-1 text-[var(--ink-muted)] hover:text-[var(--status-bad)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Main Chat Panel */}
        <section className="lg:col-span-8 flex min-h-[560px] flex-col rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)]">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <div className="space-y-5 py-10 text-center">
                <Bot className="mx-auto h-8 w-8 text-[var(--accent-red)]" />
                <div>
                  <h2 className="font-display text-lg font-medium text-[var(--ink)]">
                    Ask Develuv AI in English, தமிழ், or Tanglish
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-[var(--ink-muted)]">
                    Responses are grounded strictly in your synced channel data and notes. Action
                    buttons require your explicit click and never modify YouTube automatically.
                  </p>
                </div>

                <div className="mx-auto grid max-w-xl gap-2 text-left">
                  {STARTER_PROMPTS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => void handleSendMessage(sp)}
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-4 py-2.5 text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-red)]/50 hover:text-[var(--ink)]"
                    >
                      {sp}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={`${msg.createdAt}_${idx}`}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-md border p-4 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'border-[var(--accent-red)]/35 bg-[var(--accent-red-subtle)] text-[var(--ink)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        {msg.role === 'user' ? 'You' : 'Develuv AI'}
                        {msg.detectedLanguage ? ` · ${msg.detectedLanguage}` : ''}
                      </span>
                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => handleSpeakReply(msg.content, idx, msg.detectedLanguage)}
                          aria-label={speakingIdx === idx ? 'Stop voice playback' : 'Listen to reply'}
                          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-2 py-0.5 text-[10px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                        >
                          {speakingIdx === idx ? (
                            <>
                              <Square className="h-2.5 w-2.5 text-[var(--accent-red)]" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-2.5 w-2.5" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="whitespace-pre-wrap text-[var(--ink)]">{msg.content}</div>

                    {msg.caveats && msg.caveats.length > 0 && (
                      <div className="mt-3 border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[var(--status-warn)]">
                        {msg.caveats.map((cv) => (
                          <p key={cv}>• {cv}</p>
                        ))}
                      </div>
                    )}

                    {msg.actionCards && msg.actionCards.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border-hairline)] pt-3">
                        {msg.actionCards.map((card, cIdx) => (
                          <button
                            key={`${card.type}_${cIdx}`}
                            type="button"
                            onClick={() => void handleActionCard(card)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-1.5 text-[11px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent-red)]/60"
                          >
                            {card.type === 'open_seo_studio' && <Sparkles className="h-3 w-3 text-[var(--accent-red)]" />}
                            {card.type === 'save_keyword' && <Search className="h-3 w-3 text-[var(--accent-red)]" />}
                            {card.type === 'plan_calendar' && <CalendarPlus className="h-3 w-3 text-[var(--accent-red)]" />}
                            <span>{card.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {sending && <DeveluvLoader context="ai" />}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendMessage();
            }}
            className="border-t border-[var(--border-hairline)] p-4"
          >
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleToggleVoiceInput}
                aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                title="Voice prompt (Web Speech API)"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  listening
                    ? 'border-[var(--accent-red)] bg-[var(--accent-red)] text-white animate-pulse'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-input)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Ask in English, தமிழ், or Tanglish..."
                aria-label="Message Develuv AI Agent"
                className="flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || promptInput.trim().length < 2}
                className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sending ? 'Thinking...' : 'Send'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
