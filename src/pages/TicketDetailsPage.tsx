import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  MessageSquare,
  Send,
  Star,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  PriorityIndicator,
  StatusIndicator,
  TicketProgressStepper,
  formatDateTime,
} from '../components/StatusIndicators';
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type Department,
  type Ticket,
  type TicketMessage,
  type TicketPriority,
  type TicketStatus,
  type TicketTimelineEvent,
} from '../types';

interface TicketDetailsPageProps {
  ticketId: string;
  onNavigate: (path: string) => void;
}

export function TicketDetailsPage({ ticketId, onNavigate }: TicketDetailsPageProps) {
  const { user, refreshNotifications } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [timeline, setTimeline] = useState<TicketTimelineEvent[]>([]);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Reply state
  const [replyText, setReplyText] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  // Admin management state
  const [editDept, setEditDept] = useState('');
  const [editStaff, setEditStaff] = useState('');
  const [editStatus, setEditStatus] = useState<TicketStatus>('Pending');
  const [editPriority, setEditPriority] = useState<TicketPriority>('Medium');
  const [editResolution, setEditResolution] = useState('');
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminNotice, setAdminNotice] = useState('');

  // Student feedback state
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [savingFeedback, setSavingFeedback] = useState(false);

  // Delete confirmation state
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingTicket, setDeletingTicket] = useState(false);

  const loadTicket = useCallback(
    async (syncForm = false) => {
      try {
        const res = await apiRequest<{
          ticket: Ticket;
          timeline: TicketTimelineEvent[];
          messages: TicketMessage[];
        }>(`/api/tickets/${encodeURIComponent(ticketId)}`);
        setTicket(res.ticket);
        setTimeline(res.timeline);
        setMessages(res.messages);
        if (syncForm) {
          setEditDept(res.ticket.assignedDepartment || '');
          setEditStaff(res.ticket.assignedTo || '');
          setEditStatus(res.ticket.status);
          setEditPriority(res.ticket.priority);
          setEditResolution(res.ticket.resolutionDetails || '');
        }
        setError('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load ticket details.');
      } finally {
        setLoading(false);
      }
    },
    [ticketId]
  );

  useEffect(() => {
    void loadTicket(true);
    if (isAdmin) {
      apiRequest<{ departments: Department[] }>('/api/departments')
        .then((res) => setDepartments(res.departments))
        .catch(() => {});
    }
  }, [loadTicket, isAdmin]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadTicket(false);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadTicket]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    setSendingReply(true);
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(ticketId)}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          message: replyText.trim(),
          isInternal: isAdmin && isInternal,
        }),
      });
      setReplyText('');
      await loadTicket(false);
      void refreshNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleAdminUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdmin(true);
    setAdminNotice('');
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          assignedDepartment: editDept || null,
          assignedTo: editStaff.trim() || null,
          status: editStatus,
          priority: editPriority,
          resolutionDetails: editResolution.trim() || null,
        }),
      });
      setAdminNotice('Ticket updated and student notified.');
      await loadTicket(true);
      void refreshNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ticket.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleCloseResolved = async () => {
    setSavingAdmin(true);
    setAdminNotice('');
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Closed' }),
      });
      setAdminNotice('Ticket closed.');
      await loadTicket(true);
      void refreshNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close ticket.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFeedback(true);
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(ticketId)}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment: feedbackComment.trim() }),
      });
      await loadTicket(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit feedback.');
    } finally {
      setSavingFeedback(false);
    }
  };

  const handleDeleteTicket = async () => {
    setDeletingTicket(true);
    setError('');
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'DELETE',
      });
      await refreshNotifications();
      onNavigate(isAdmin ? '/admin/tickets' : '/tickets');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete ticket.');
      setConfirmDeleteOpen(false);
    } finally {
      setDeletingTicket(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error && !ticket) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
        <p className="font-display font-semibold text-slate-900">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate(isAdmin ? '/admin/tickets' : '/tickets')}
          className="mt-4 px-4 py-2 text-sm font-medium text-blue-600 hover:underline"
        >
          Back to Tickets
        </button>
      </div>
    );
  }

  if (!ticket) return null;

  const isSafeAttachmentUrl =
    Boolean(ticket.attachmentDataUrl) &&
    [
      'data:image/png;base64,',
      'data:image/jpeg;base64,',
      'data:image/jpg;base64,',
      'data:image/webp;base64,',
      'data:application/pdf;base64,',
    ].some((prefix) => ticket.attachmentDataUrl!.startsWith(prefix));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate(isAdmin ? '/admin/tickets' : '/tickets')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isAdmin ? 'Back to Manage Tickets' : 'Back to My Tickets'}</span>
        </button>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Updated {formatDateTime(ticket.updatedAt)}
          </span>
          {(isAdmin || ticket.userId === user?.userId) && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Ticket</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Header & Progress Stepper */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
              <span className="font-mono font-semibold text-blue-700 tabular-nums">{ticket.ticketId}</span>
              <span aria-hidden="true">·</span>
              <span>{ticket.category}</span>
              <span aria-hidden="true">·</span>
              <span>Submitted {formatDateTime(ticket.createdAt)}</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">{ticket.title}</h2>
            <p className="text-xs text-slate-600 mt-1.5">
              Raised by <strong className="text-slate-900">{ticket.studentName}</strong> ({ticket.studentIdCode} ·{' '}
              {ticket.studentEmail})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 shrink-0 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5">
            <div>
              <p className="text-[11px] text-slate-500">Status</p>
              <StatusIndicator status={ticket.status} />
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <p className="text-[11px] text-slate-500">Priority</p>
              <PriorityIndicator priority={ticket.priority} />
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <p className="text-[11px] text-slate-500">Department</p>
              <p className="text-xs font-semibold text-slate-900">
                {ticket.assignedDepartment || 'Unassigned'}
                {ticket.assignedTo ? ` (${ticket.assignedTo})` : ''}
              </p>
            </div>
          </div>
        </div>

        <TicketProgressStepper status={ticket.status} />
      </div>

      {/* Main Split Grid */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Description, Resolution, Conversation */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display font-semibold text-slate-900 text-base mb-3">Complaint Description</h3>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{ticket.description}</p>

            {isSafeAttachmentUrl && ticket.attachmentDataUrl && (
              <div className="mt-5 pt-4 border-t border-slate-200">
                <p className="text-xs font-semibold text-slate-500 mb-2">Attachment</p>
                {ticket.attachmentDataUrl.startsWith('data:image/') ? (
                  <div className="space-y-2">
                    <img
                      src={ticket.attachmentDataUrl}
                      alt={ticket.attachmentName || 'Ticket attachment'}
                      className="max-h-72 rounded-lg border border-slate-200 object-contain bg-slate-50"
                    />
                    <p className="text-xs text-slate-500">{ticket.attachmentName}</p>
                  </div>
                ) : (
                  <a
                    href={ticket.attachmentDataUrl}
                    download={ticket.attachmentName || `${ticket.ticketId}.pdf`}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Download {ticket.attachmentName || 'Attachment (PDF)'}</span>
                  </a>
                )}
              </div>
            )}

            {ticket.resolutionDetails && (
              <div className="mt-5 p-4 rounded-lg bg-emerald-50/70 border border-emerald-200">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 mb-1">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Resolution Summary</span>
                </div>
                <p className="text-sm text-emerald-950 whitespace-pre-wrap">{ticket.resolutionDetails}</p>
              </div>
            )}
          </div>

          {/* Student Feedback Card */}
          {!isAdmin && (ticket.status === 'Resolved' || ticket.status === 'Closed') && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="font-display font-semibold text-slate-900 text-base">Resolution Feedback</h3>
              {ticket.feedbackRating ? (
                <div className="mt-3">
                  <div className="flex items-center gap-1 text-amber-500">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`w-4 h-4 ${n <= ticket.feedbackRating! ? 'fill-amber-400' : 'text-slate-300'}`}
                      />
                    ))}
                    <span className="ml-2 text-xs font-semibold text-slate-700 tabular-nums">
                      {ticket.feedbackRating} / 5
                    </span>
                  </div>
                  {ticket.feedbackComment && (
                    <p className="text-sm text-slate-600 mt-2">{ticket.feedbackComment}</p>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmitFeedback} className="mt-3 space-y-3">
                  <p className="text-xs text-slate-600">How satisfied are you with the resolution of this ticket?</p>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRating(n)}
                        className="p-1 rounded hover:bg-slate-100"
                        aria-label={`Rate ${n} stars`}
                      >
                        <Star
                          className={`w-6 h-6 ${n <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}`}
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={feedbackComment}
                    onChange={(e) => setFeedbackComment(e.target.value)}
                    placeholder="Optional feedback comment..."
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={savingFeedback}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    {savingFeedback ? 'Saving...' : 'Submit Feedback'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Conversation Thread */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-600" />
                <h3 className="font-display font-semibold text-slate-900 text-base">
                  Updates &amp; Conversation
                </h3>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">{messages.length} messages</span>
            </div>

            <div className="p-6 space-y-4 max-h-[420px] overflow-y-auto bg-slate-50/50">
              {messages.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-4">
                  No messages yet. Add a reply or update below.
                </p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.messageId}
                    className={`rounded-xl p-4 border ${
                      m.isInternal
                        ? 'bg-amber-50/70 border-amber-200'
                        : m.senderRole === 'admin'
                          ? 'bg-blue-50/60 border-blue-200'
                          : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{m.senderName}</span>
                        <span className="text-slate-500">
                          {m.isInternal
                            ? '· Internal Staff Remark (Hidden from student)'
                            : m.senderRole === 'admin'
                              ? '· Helpdesk Staff'
                              : '· Student'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {formatDateTime(m.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{m.message}</p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendMessage} className="p-4 border-t border-slate-200 bg-white space-y-3">
              {isAdmin && (
                <div className="flex items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={!isInternal}
                      onChange={() => setIsInternal(false)}
                      className="text-blue-600"
                    />
                    <span className="font-medium text-slate-700">Response visible to student</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={isInternal}
                      onChange={() => setIsInternal(true)}
                      className="text-amber-600"
                    />
                    <span className="font-medium text-amber-800 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Internal Remark
                    </span>
                  </label>
                </div>
              )}

              <div className="flex gap-2">
                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    isAdmin && isInternal
                      ? 'Add an internal staff remark (not visible to student)...'
                      : 'Write a message or update...'
                  }
                  className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className={`px-4 py-2 text-sm font-semibold text-white rounded-lg transition-colors self-end inline-flex items-center gap-1.5 disabled:opacity-50 ${
                    isAdmin && isInternal
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  <Send className="w-4 h-4" />
                  <span>{sendingReply ? 'Sending...' : 'Send'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right Column: Admin Controls (if Admin) + Activity Timeline */}
        <div className="lg:col-span-4 space-y-6">
          {isAdmin && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display font-semibold text-slate-900 text-base mb-4">Manage Ticket</h3>

              {adminNotice && (
                <div className="mb-4 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {adminNotice}
                </div>
              )}

              <form onSubmit={handleAdminUpdate} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Assign Department</label>
                  <select
                    value={editDept}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditDept(val);
                      if (val && editStatus === 'Pending') {
                        setEditStatus('Assigned');
                      } else if (!val && !editStaff.trim() && ticket.status === 'Pending' && editStatus === 'Assigned') {
                        setEditStatus('Pending');
                      }
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value="">Unassigned</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Assigned Staff Member</label>
                  <input
                    type="text"
                    value={editStaff}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditStaff(val);
                      if (val.trim() && editStatus === 'Pending') {
                        setEditStatus('Assigned');
                      } else if (!val.trim() && !editDept && ticket.status === 'Pending' && editStatus === 'Assigned') {
                        setEditStatus('Pending');
                      }
                    }}
                    placeholder="e.g., Rohan Deshmukh"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as TicketStatus)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    >
                      {TICKET_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value as TicketPriority)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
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
                  <label className="block text-xs font-medium text-slate-600 mb-1">Resolution Details</label>
                  <textarea
                    rows={3}
                    value={editResolution}
                    onChange={(e) => setEditResolution(e.target.value)}
                    placeholder="Document resolution steps or outcome visible to student..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingAdmin}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {savingAdmin ? 'Saving Changes...' : 'Save Ticket Changes'}
                  </button>

                  {ticket.status === 'Resolved' && (
                    <button
                      type="button"
                      disabled={savingAdmin}
                      onClick={handleCloseResolved}
                      className="w-full py-2 px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      Close Resolved Ticket
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {/* Timeline */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-4">
              <Clock className="w-4 h-4 text-slate-500" />
              <h3 className="font-display font-semibold text-slate-900 text-base">Ticket Timeline</h3>
            </div>
            <div className="space-y-4">
              {timeline.map((ev, idx) => (
                <div key={ev.id} className="relative pl-5">
                  {idx < timeline.length - 1 && (
                    <div className="absolute left-[7px] top-4 bottom-[-16px] w-px bg-slate-200" />
                  )}
                  <div className="absolute left-0 top-1.5 w-3.5 h-3.5 rounded-full border-2 border-blue-600 bg-white" />
                  <p className="text-xs font-medium text-slate-900 leading-snug">{ev.summary}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {ev.actorName} · {formatDateTime(ev.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-ticket-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-red-50 text-red-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 id="delete-ticket-title" className="font-display font-semibold text-slate-900 text-base">
                  Delete Ticket {ticket.ticketId}?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  This will permanently remove <strong>{ticket.title}</strong> along with all messages and timeline
                  history. This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingTicket}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTicket}
                onClick={handleDeleteTicket}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {deletingTicket ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
