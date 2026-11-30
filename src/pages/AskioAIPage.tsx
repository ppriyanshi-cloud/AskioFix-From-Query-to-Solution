import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  FilePlus2,
  MessageSquarePlus,
  Send,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatShortDate } from '../components/StatusIndicators';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  type ChatMessage,
  type ChatSession,
  type Ticket,
  type TicketCategory,
  type TicketPriority,
} from '../types';

interface AskioAIPageProps {
  onNavigate: (path: string) => void;
}

const STARTER_PROMPTS = [
  'My campus Wi-Fi keeps disconnecting in the hostel block.',
  'How do I apply for exam paper revaluation and check hall ticket issues?',
  'My tuition fee payment was debited but the portal receipt is still pending.',
  'How can I renew my campus bus pass for the new semester?',
];

export function AskioAIPage({ onNavigate }: AskioAIPageProps) {
  const { user, campusCollegeName, refreshNotifications } = useAuth();
  const activeCollege = user?.collegeName || campusCollegeName;
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [error, setError] = useState('');

  // Extract & Create Ticket Modal state
  const [extracting, setExtracting] = useState(false);
  const [draftModalOpen, setDraftModalOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftCategory, setDraftCategory] = useState<TicketCategory>('Other');
  const [draftPriority, setDraftPriority] = useState<TicketPriority>('Medium');
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<Ticket | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  const loadSessions = useCallback(async () => {
    try {
      const res = await apiRequest<{ sessions: ChatSession[] }>('/api/ai/chats');
      setSessions(res.sessions);
      return res.sessions;
    } catch {
      return [];
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  const loadChat = useCallback(async (chatId: string) => {
    setActiveChatId(chatId);
    setError('');
    try {
      const res = await apiRequest<{ session: ChatSession }>(`/api/ai/chats/${encodeURIComponent(chatId)}`);
      const safeMessages = (res.session?.messages || []).filter(
        (m): m is ChatMessage => Boolean(m && typeof m.role === 'string')
      );
      setMessages(safeMessages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chat messages.');
    }
  }, []);

  useEffect(() => {
    void loadSessions().then((list) => {
      if (list.length > 0) {
        void loadChat(list[0].chatId);
      }
    });
  }, [loadSessions, loadChat]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const startNewChat = () => {
    setActiveChatId(null);
    setMessages([]);
    setError('');
    setCreatedTicket(null);
  };

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;

    setError('');
    setSending(true);
    if (!promptText) setInput('');

    // Optimistic user message display
    const tempId = `temp_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        messageId: tempId,
        chatId: activeChatId || 'pending',
        role: 'user',
        content: text,
        suggestTicket: false,
        createdAt: new Date().toISOString(),
      },
    ]);

    try {
      const res = await apiRequest<{
        chatId: string;
        title: string;
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
      }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          chatId: activeChatId || undefined,
          message: text,
        }),
      });

      if (
        !res ||
        typeof res.chatId !== 'string' ||
        !res.userMessage ||
        typeof res.userMessage.role !== 'string' ||
        typeof res.userMessage.content !== 'string' ||
        !res.assistantMessage ||
        typeof res.assistantMessage.role !== 'string' ||
        typeof res.assistantMessage.content !== 'string'
      ) {
        throw new Error('Askio AI returned an incomplete response. Please try again.');
      }

      setActiveChatId(res.chatId);
      setMessages((prev) =>
        prev
          .filter((m): m is ChatMessage => Boolean(m && m.messageId !== tempId))
          .concat([res.userMessage, res.assistantMessage])
      );
      void loadSessions();
    } catch (err) {
      setMessages((prev) => prev.filter((m): m is ChatMessage => Boolean(m && m.messageId !== tempId)));
      if (!promptText) setInput(text);
      setError(err instanceof Error ? err.message : 'Failed to get response from Askio AI.');
    } finally {
      setSending(false);
    }
  };

  const handleOpenExtractModal = async () => {
    if (!activeChatId || messages.length === 0) return;
    setError('');
    setExtracting(true);
    try {
      const res = await apiRequest<{
        draft: {
          title: string;
          description: string;
          category: TicketCategory;
          priority: TicketPriority;
        };
      }>('/api/ai/extract-ticket', {
        method: 'POST',
        body: JSON.stringify({ chatId: activeChatId }),
      });
      if (!res?.draft || typeof res.draft.title !== 'string' || typeof res.draft.description !== 'string') {
        throw new Error('Could not read extracted ticket details. Please try again.');
      }
      setDraftTitle(res.draft.title);
      setDraftDescription(res.draft.description);
      setDraftCategory(res.draft.category || 'Other');
      setDraftPriority(res.draft.priority || 'Medium');
      setCreatedTicket(null);
      setDraftModalOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extract ticket from chat.');
    } finally {
      setExtracting(false);
    }
  };

  const handleConfirmCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingTicket(true);
    setError('');
    try {
      const res = await apiRequest<{ ticket: Ticket }>('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          title: draftTitle.trim(),
          description: draftDescription.trim(),
          category: draftCategory,
          priority: draftPriority,
        }),
      });
      setCreatedTicket(res.ticket);
      void refreshNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create ticket.');
    } finally {
      setCreatingTicket(false);
    }
  };

  const hasSuggestedTicket = messages.some((m) => m.suggestTicket);

  return (
    <div className="grid lg:grid-cols-12 gap-5 h-[calc(100vh-8.5rem)] min-h-[540px]">
      {/* Chat History Sidebar */}
      <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="p-3.5 border-b border-slate-200">
          <button
            type="button"
            onClick={startNewChat}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingSessions ? (
            <div className="p-3 space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6 px-3">
              Your past Askio AI conversations will appear here.
            </p>
          ) : (
            sessions.map((s) => (
              <button
                key={s.chatId}
                type="button"
                onClick={() => void loadChat(s.chatId)}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                  activeChatId === s.chatId ? 'bg-indigo-50 text-indigo-900' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <p className="text-xs font-semibold truncate">{s.title}</p>
                <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">{formatShortDate(s.updatedAt)}</p>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Main Chat Pane */}
      <div className="lg:col-span-9 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-slate-900 text-sm">Askio AI Campus Assistant</h2>
              <p className="text-xs text-slate-500">
                Admissions, exams, fees, hostel, transport, library &amp; IT guidance
              </p>
            </div>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              disabled={extracting || !activeChatId}
              onClick={handleOpenExtractModal}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                hasSuggestedTicket
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>{extracting ? 'Preparing Ticket...' : 'Create Ticket from Chat'}</span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-8">
              <div className="text-center mb-6">
                <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto mb-3">
                  <Bot className="w-6 h-6" />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  How can Askio AI help you today?
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  {activeCollege ? `${activeCollege} · ` : ''}Ask a campus question below. If your issue requires
                  department action, you can convert the chat into a support ticket anytime.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void handleSend(p)}
                    className="text-left p-3.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors text-xs text-slate-700 leading-relaxed"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages
              .filter((m): m is ChatMessage => Boolean(m && typeof m.role === 'string'))
              .map((m) => (
              <div
                key={m.messageId}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>

                  {m.role === 'assistant' && m.suggestTicket && (
                    <div className="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-slate-600">
                        {m.suggestedDepartment
                          ? `Recommended department: ${m.suggestedDepartment}`
                          : 'Need staff follow-up?'}
                      </span>
                      <button
                        type="button"
                        disabled={extracting}
                        onClick={handleOpenExtractModal}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>{extracting ? 'Extracting...' : 'Create Ticket from Chat'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-500">
                Askio AI is thinking...
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about exams, fees, hostel, transport, library, or IT issues..."
            className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>

      {/* Create Ticket from Chat Modal */}
      {draftModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200 mb-4">
              <h3 className="font-display font-bold text-slate-900 text-lg">
                {createdTicket ? 'Ticket Created from Chat' : 'Review & Confirm Ticket'}
              </h3>
              <button
                type="button"
                onClick={() => setDraftModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createdTicket ? (
              <div className="text-center py-4 space-y-4">
                <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm text-slate-600">Your support ticket has been generated:</p>
                  <p className="font-mono text-2xl font-bold text-blue-700 mt-1 tabular-nums">
                    {createdTicket.ticketId}
                  </p>
                </div>
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftModalOpen(false);
                      onNavigate(`/tickets/${createdTicket.ticketId}`);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    <span>View Ticket</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftModalOpen(false)}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Return to Chat
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmCreateTicket} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ticket Title</label>
                  <input
                    type="text"
                    required
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                    <select
                      value={draftCategory}
                      onChange={(e) => setDraftCategory(e.target.value as TicketCategory)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                    >
                      {TICKET_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                    <select
                      value={draftPriority}
                      onChange={(e) => setDraftPriority(e.target.value as TicketPriority)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                    >
                      {TICKET_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                  <textarea
                    rows={4}
                    required
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setDraftModalOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingTicket}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg"
                  >
                    {creatingTicket ? 'Generating Ticket...' : 'Confirm & Generate Ticket'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
