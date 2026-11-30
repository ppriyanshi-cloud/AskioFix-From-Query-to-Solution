import { useCallback, useEffect, useState } from 'react';
import { FilePlus2, Search, Ticket as TicketIcon, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PriorityIndicator, StatusIndicator, formatShortDate } from '../components/StatusIndicators';
import { TICKET_CATEGORIES, TICKET_STATUSES, type Ticket } from '../types';

interface MyTicketsPageProps {
  onNavigate: (path: string) => void;
}

export function MyTicketsPage({ onNavigate }: MyTicketsPageProps) {
  const { refreshNotifications } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [ticketToDelete, setTicketToDelete] = useState<Ticket | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchTickets = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (categoryFilter !== 'All') params.set('category', categoryFilter);
      const data = await apiRequest<{ tickets: Ticket[] }>(`/api/tickets?${params.toString()}`);
      setTickets(data.tickets);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch tickets.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, categoryFilter]);

  useEffect(() => {
    void fetchTickets();
    const timer = window.setInterval(() => {
      void fetchTickets();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [fetchTickets]);

  const handleConfirmDelete = async () => {
    if (!ticketToDelete) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(ticketToDelete.ticketId)}`, {
        method: 'DELETE',
      });
      setTickets((prev) => prev.filter((item) => item.ticketId !== ticketToDelete.ticketId));
      setTicketToDelete(null);
      void refreshNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete ticket.');
      setTicketToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Ticket ID (e.g., ASK-2026-0001) or title..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="All">All Categories</option>
              {TICKET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onNavigate('/tickets/new')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>New Ticket</span>
            </button>
          </div>
        </div>

        {/* Status Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {['All', ...TICKET_STATUSES].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {error ? (
          <div className="p-6 text-sm text-red-700">{error}</div>
        ) : loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-12 text-center">
            <TicketIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-display font-semibold text-slate-900">No matching tickets found</p>
            <p className="text-xs text-slate-500 mt-1">
              {search || statusFilter !== 'All' || categoryFilter !== 'All'
                ? 'Try clearing your search or status filters.'
                : 'Submit your first complaint to start tracking resolution progress.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Ticket ID</th>
                  <th className="py-3 px-4">Title &amp; Department</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Created</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {tickets.map((t) => (
                  <tr
                    key={t.ticketId}
                    onClick={() => onNavigate(`/tickets/${t.ticketId}`)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap tabular-nums">
                      {t.ticketId}
                    </td>
                    <td className="py-3.5 px-4 min-w-[220px]">
                      <p className="font-medium text-slate-900 truncate max-w-md">{t.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {t.assignedDepartment ? `Assigned: ${t.assignedDepartment}` : 'Awaiting department assignment'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">{t.category}</td>
                    <td className="py-3.5 px-4">
                      <PriorityIndicator priority={t.priority} />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator status={t.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatShortDate(t.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Delete ticket ${t.ticketId}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setTicketToDelete(t);
                        }}
                        className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {ticketToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-delete-ticket-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-red-50 text-red-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 id="student-delete-ticket-title" className="font-display font-semibold text-slate-900 text-base">
                  Delete Ticket {ticketToDelete.ticketId}?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to permanently delete <strong>{ticketToDelete.title}</strong>? All messages and
                  history for this ticket will be removed.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setTicketToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
