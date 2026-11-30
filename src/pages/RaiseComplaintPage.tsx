import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Copy, FileText, Paperclip, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  type Ticket,
  type TicketCategory,
  type TicketPriority,
} from '../types';

interface RaiseComplaintPageProps {
  onNavigate: (path: string) => void;
}

export function RaiseComplaintPage({ onNavigate }: RaiseComplaintPageProps) {
  const { refreshNotifications } = useAuth();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TicketCategory>('Academic');
  const [priority, setPriority] = useState<TicketPriority>('Medium');
  const [description, setDescription] = useState('');
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | null>(null);
  const [nowStr, setNowStr] = useState(() => new Date().toLocaleString());

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<Ticket | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => {
      setNowStr(new Date().toLocaleString());
    }, 30000);
    return () => window.clearInterval(t);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      setError('Unsupported file format. Please upload a PNG, JPG, WebP, or PDF file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Attachment must be smaller than 2 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setAttachmentName(file.name);
      setAttachmentDataUrl(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => {
      setError('Failed to read the selected file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (title.trim().length < 4) {
      setError('Complaint title must be at least 4 characters long.');
      return;
    }
    if (description.trim().length < 10) {
      setError('Please provide at least 10 characters in the detailed description.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ ticket: Ticket }>('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category,
          priority,
          description: description.trim(),
          attachmentName,
          attachmentDataUrl,
        }),
      });
      setCreatedTicket(res.ticket);
      void refreshNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdTicket) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Ticket Submitted Successfully</h2>
          <p className="text-sm text-slate-600 mt-2">
            Your complaint has been logged with status <strong className="text-amber-700">Pending</strong> and
            administrators have been notified.
          </p>

          <div className="mt-6 p-4 rounded-xl bg-slate-50 border border-slate-200 inline-flex items-center gap-3">
            <div className="text-left">
              <p className="text-xs text-slate-500">Generated Ticket ID</p>
              <p className="font-mono text-xl font-bold text-blue-700 tabular-nums">{createdTicket.ticketId}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(createdTicket.ticketId);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copied ? 'Copied' : 'Copy ID'}</span>
            </button>
          </div>

          <div className="mt-6 text-left bg-slate-50/70 border border-slate-200 rounded-lg p-4 text-sm space-y-1.5">
            <p className="font-semibold text-slate-900">{createdTicket.title}</p>
            <p className="text-xs text-slate-500">
              {createdTicket.category} · {createdTicket.priority} priority · Submitted {nowStr}
            </p>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate(`/tickets/${createdTicket.ticketId}`)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <span>Track Ticket Status</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatedTicket(null);
                setTitle('');
                setDescription('');
                setAttachmentName(null);
                setAttachmentDataUrl(null);
              }}
              className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Submit Another Complaint
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-slate-200 mb-6">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">Raise a Complaint</h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Submit an issue directly to campus support. A unique Ticket ID will be generated automatically.
            </p>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums shrink-0">{nowStr}</div>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="ticket-title" className="block text-sm font-medium text-slate-700 mb-1.5">
              Complaint Title
            </label>
            <input
              id="ticket-title"
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Hostel Block B Wi-Fi dropping every 10 minutes"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ticket-category" className="block text-sm font-medium text-slate-700 mb-1.5">
                Category
              </label>
              <select
                id="ticket-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ticket-priority" className="block text-sm font-medium text-slate-700 mb-1.5">
                Priority Level
              </label>
              <select
                id="ticket-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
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
            <label htmlFor="ticket-description" className="block text-sm font-medium text-slate-700 mb-1.5">
              Detailed Description
            </label>
            <textarea
              id="ticket-description"
              required
              rows={5}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include exact details such as building/room number, course code, fee transaction reference, or error message..."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <p className="text-xs text-slate-400 mt-1 text-right tabular-nums">{description.length} / 5000</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Optional Attachment (Screenshot or PDF, max 2 MB)
            </label>
            {attachmentName ? (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50">
                <div className="flex items-center gap-2 text-sm text-slate-700 truncate">
                  <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="truncate">{attachmentName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentName(null);
                    setAttachmentDataUrl(null);
                  }}
                  className="p-1 text-slate-500 hover:text-red-600"
                  aria-label="Remove attachment"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 px-4 py-4 rounded-lg border border-dashed border-slate-300 bg-slate-50/50 hover:bg-slate-50 cursor-pointer transition-colors text-sm text-slate-600">
                <Paperclip className="w-4 h-4 text-slate-500" />
                <span>Choose PNG, JPG, WebP, or PDF file</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              {submitting ? 'Submitting Ticket...' : 'Submit Complaint'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
