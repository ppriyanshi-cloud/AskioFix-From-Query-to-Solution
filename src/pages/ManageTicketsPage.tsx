import { useCallback, useEffect, useState } from 'react';
import { Search, Ticket as TicketIcon, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PriorityIndicator, StatusIndicator, formatShortDate } from '../components/StatusIndicators';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type Department,
  type Ticket,
} from '../types';

interface ManageTicketsPageProps {
  onNavigate: (path: string) => void;
}

export function ManageTicketsPage({ onNavigate }: ManageTicketsPageProps) {
  const { refreshNotifications } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const [category, setCategory] = useState('All');
  const [priority, setPriority] = useState('All');
  const [department, setDepartment] = useState('All');
  const [ticketToDelete, setTicketToDelete] = useState<Ticket | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    apiRequest<{ departments: Department[] }>('/api/departments')
      .then((res) => setDepartments(res.departments))
      .catch(() => {});
  }, []);

  const loadTickets = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (status !== 'All') params.set('status', status);
      if (category !== 'All') params.set('category', category);
      if (priority !== 'All') params.set('priority', priority);
      if (department !== 'All') params.set('department', department);
      const res = await apiRequest<{ tickets: Ticket[] }>(`/api/tickets?${params.toString()}`);
      setTickets(res.tickets);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tickets.');
    } finally {
      setLoading(false);
    }
  }, [search, status, category, priority, department]);

  useEffect(() => {
    void loadTickets();
    const timer = window.setInterval(() => {
      void loadTickets();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadTickets]);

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
      {/* Search & Multi-Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Ticket ID, student name, or Student ID..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            aria-label="Filter by department"
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            <option value="All">All Departments</option>
            <option value="Unassigned">Unassigned</option>
            {departments.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            <option value="All">All Categories</option>
            {TICKET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            aria-label="Filter by priority"
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            <option value="All">All Priorities</option>
            {TICKET_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {['All', ...TICKET_STATUSES].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatus(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  status === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 font-mono tabular-nums">{tickets.length} tickets shown</span>
        </div>
      </div>

      {/* Ticket Table */}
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
            <p className="font-display font-semibold text-slate-900">No tickets match these filters</p>
            <p className="text-xs text-slate-500 mt-1">Adjust your search query or filter selections.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Ticket ID</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Complaint &amp; Category</th>
                  <th className="py-3 px-4">Department &amp; Assignee</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Updated</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {tickets.map((t) => (
                  <tr
                    key={t.ticketId}
                    onClick={() => onNavigate(`/admin/tickets/${t.ticketId}`)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap tabular-nums">
                      {t.ticketId}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="text-xs font-medium text-slate-900">{t.studentName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{t.studentIdCode}</p>
                    </td>
                    <td className="py-3.5 px-4 min-w-[210px]">
                      <p className="font-medium text-slate-900 truncate max-w-sm">{t.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{t.category}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="text-xs font-medium text-slate-800">{t.assignedDepartment || 'Unassigned'}</p>
                      {t.assignedTo && <p className="text-[11px] text-slate-500">{t.assignedTo}</p>}
                    </td>
                    <td className="py-3.5 px-4">
                      <PriorityIndicator priority={t.priority} />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator status={t.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatShortDate(t.updatedAt)}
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
          aria-labelledby="admin-delete-ticket-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-red-50 text-red-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 id="admin-delete-ticket-title" className="font-display font-semibold text-slate-900 text-base">
                  Delete Ticket {ticketToDelete.ticketId}?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  This permanently deletes <strong>{ticketToDelete.title}</strong> (submitted by{' '}
                  {ticketToDelete.studentName}) along with all replies, timeline events, and ticket notifications.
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
