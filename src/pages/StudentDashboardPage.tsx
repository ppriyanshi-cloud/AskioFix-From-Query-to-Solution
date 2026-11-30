import { useEffect, useState } from 'react';
import { ArrowRight, Bot, FilePlus2, Ticket as TicketIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { PriorityIndicator, StatusIndicator, formatShortDate } from '../components/StatusIndicators';
import type { Ticket } from '../types';

interface StudentDashboardPageProps {
  onNavigate: (path: string) => void;
}

export function StudentDashboardPage({ onNavigate }: StudentDashboardPageProps) {
  const { user, campusCollegeName } = useAuth();
  const collegeName = user?.collegeName || campusCollegeName;
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ tickets: Ticket[] }>('/api/tickets')
      .then((res) => {
        if (active) setTickets(res.tickets);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load tickets.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalCount = tickets.length;
  const pendingCount = tickets.filter((t) => t.status === 'Pending').length;
  const activeCount = tickets.filter((t) => t.status === 'Assigned' || t.status === 'In Progress').length;
  const resolvedCount = tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length;

  const recentTickets = tickets.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <p className="text-xs font-medium text-blue-700">
            {collegeName ? `${collegeName} · ` : ''}Student Helpdesk ·{' '}
            <span className="font-mono">{user?.studentId}</span>
            {!collegeName && (
              <>
                {' · '}
                <button
                  type="button"
                  onClick={() => onNavigate('/profile')}
                  className="underline hover:text-blue-800"
                >
                  Add college name
                </button>
              </>
            )}
          </p>
          <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
            Welcome back, {user?.name}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Need instant campus guidance or want to report a problem? Chat with Askio AI or open a support ticket.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('/assistant')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <Bot className="w-4 h-4" />
            <span>Ask Askio AI</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/tickets/new')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Create New Ticket</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Tickets</p>
          <p className="font-display text-3xl font-bold text-slate-900 mt-2 tabular-nums">
            {loading ? '—' : totalCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">All complaints submitted</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Pending Review</p>
          <p className="font-display text-3xl font-bold text-amber-700 mt-2 tabular-nums">
            {loading ? '—' : pendingCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">Awaiting assignment</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">In Progress</p>
          <p className="font-display text-3xl font-bold text-indigo-700 mt-2 tabular-nums">
            {loading ? '—' : activeCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">Assigned &amp; active cases</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Resolved</p>
          <p className="font-display text-3xl font-bold text-emerald-700 mt-2 tabular-nums">
            {loading ? '—' : resolvedCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">Resolved &amp; closed tickets</p>
        </div>
      </div>

      {/* Split Lower Section: Recent Tickets + Quick AI Launcher */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display font-semibold text-slate-900 text-base">Recent Complaints</h3>
              <p className="text-xs text-slate-500 mt-0.5">Live status of your latest submitted tickets</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/tickets')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              <span>View all tickets</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {error ? (
            <div className="p-6 text-sm text-red-700">{error}</div>
          ) : loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : recentTickets.length === 0 ? (
            <div className="p-10 text-center">
              <TicketIcon className="w-9 h-9 text-slate-300 mx-auto mb-3" />
              <p className="font-display font-semibold text-slate-900 text-sm">No tickets submitted yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Have a question first? Try Askio AI, or create a support ticket to reach a campus department.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/tickets/new')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Submit Your First Complaint</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Ticket ID</th>
                    <th className="py-2.5 px-4">Complaint</th>
                    <th className="py-2.5 px-4">Priority</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentTickets.map((t) => (
                    <tr
                      key={t.ticketId}
                      onClick={() => onNavigate(`/tickets/${t.ticketId}`)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap tabular-nums">
                        {t.ticketId}
                      </td>
                      <td className="py-3 px-4 min-w-[200px]">
                        <p className="font-medium text-slate-900 truncate max-w-xs">{t.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t.category}
                          {t.assignedDepartment ? ` · ${t.assignedDepartment}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <PriorityIndicator priority={t.priority} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={t.status} />
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatShortDate(t.updatedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Askio AI Quick Access Card */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center mb-4">
              <Bot className="w-5 h-5" />
            </div>
            <h3 className="font-display font-semibold text-slate-900 text-base">Askio AI Helpdesk Assistant</h3>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Get immediate troubleshooting for campus Wi-Fi, exam hall tickets, fee receipts, hostel repairs, and
              library services. Unresolved chats convert straight into tickets.
            </p>

            <div className="mt-5 space-y-2">
              <p className="text-xs font-semibold text-slate-500">Common topics</p>
              <div className="text-xs text-slate-600 space-y-1.5">
                <p>· Hostel Wi-Fi authentication &amp; IT portal resets</p>
                <p>· Exam hall ticket &amp; revaluation steps</p>
                <p>· Tuition fee receipt &amp; scholarship status</p>
                <p>· Bus pass renewal &amp; library clearance</p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/assistant')}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
          >
            <span>Open Askio AI Chat</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
