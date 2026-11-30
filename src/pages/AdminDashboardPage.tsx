import { useEffect, useState } from 'react';
import { ArrowRight, BarChart3, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { PriorityIndicator, StatusIndicator, formatShortDate } from '../components/StatusIndicators';
import type { AdminAnalytics, Ticket } from '../types';

interface AdminDashboardPageProps {
  onNavigate: (path: string) => void;
}

const STATUS_COLORS: Record<string, string> = {
  Pending: '#D97706',
  Assigned: '#2563EB',
  'In Progress': '#4F46E5',
  Resolved: '#16A34A',
  Closed: '#64748B',
};

export function AdminDashboardPage({ onNavigate }: AdminDashboardPageProps) {
  const { user, campusCollegeName } = useAuth();
  const institutionName = campusCollegeName || user?.collegeName || '';
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [recentTickets, setRecentTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ analytics: AdminAnalytics }>('/api/admin/analytics'),
      apiRequest<{ tickets: Ticket[] }>('/api/tickets'),
    ])
      .then(([aRes, tRes]) => {
        if (!active) return;
        setAnalytics(aRes.analytics);
        setRecentTickets(tRes.tickets.slice(0, 6));
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load admin analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700">{error}</div>;
  }

  const summary = analytics?.summary;
  const maxCategoryCount = Math.max(1, ...(analytics?.byCategory.map((c) => c.count) || [1]));
  const maxDeptTotal = Math.max(1, ...(analytics?.byDepartment.map((d) => d.total) || [1]));
  const maxMonthly = Math.max(
    1,
    ...(analytics?.monthly.flatMap((m) => [m.created, m.resolved]) || [1])
  );

  // Donut chart geometry
  const totalStatus = analytics?.byStatus.reduce((acc, s) => acc + s.count, 0) || 0;
  let cumulativePercent = 0;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-indigo-700">
            {institutionName ? `${institutionName} · Administration Console` : 'Administration Console'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {institutionName
              ? 'Live campus helpdesk analytics, department workload, and incoming ticket queue'
              : 'Set your official college name in Profile & Settings to display it across portals.'}
          </p>
        </div>
        {!institutionName && (
          <button
            type="button"
            onClick={() => onNavigate('/profile')}
            className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap"
          >
            Set College Name
          </button>
        )}
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Tickets</p>
          <p className="font-display text-3xl font-bold text-slate-900 mt-2 tabular-nums">
            {loading ? '—' : summary?.total ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">All submitted complaints</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Pending</p>
          <p className="font-display text-3xl font-bold text-amber-700 mt-2 tabular-nums">
            {loading ? '—' : summary?.pending ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">Needs triage / assignment</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Active Tickets</p>
          <p className="font-display text-3xl font-bold text-indigo-700 mt-2 tabular-nums">
            {loading ? '—' : summary?.active ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">Assigned &amp; In Progress</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Resolved &amp; Closed</p>
          <p className="font-display text-3xl font-bold text-emerald-700 mt-2 tabular-nums">
            {loading ? '—' : (summary?.resolved ?? 0) + (summary?.closed ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Completed resolutions</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Avg Student Rating</p>
          <div className="flex items-center gap-2 mt-2">
            <p className="font-display text-3xl font-bold text-slate-900 tabular-nums">
              {loading ? '—' : summary?.avgRating ?? 'N/A'}
            </p>
            {summary?.avgRating && <Star className="w-5 h-5 fill-amber-400 text-amber-500" />}
          </div>
          <p className="text-xs text-slate-500 mt-1">Post-resolution feedback</p>
        </div>
      </div>

      {/* 4 Charts Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* 1. Tickets by Category */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-display font-semibold text-slate-900 text-base">Tickets by Category</h3>
              <p className="text-xs text-slate-500 mt-0.5">Distribution across campus issue types</p>
            </div>
            <BarChart3 className="w-4 h-4 text-slate-400" />
          </div>

          {!analytics || analytics.byCategory.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Category metrics will appear once students submit tickets.
            </div>
          ) : (
            <div className="space-y-3">
              {analytics.byCategory.map((item) => {
                const widthPct = Math.round((item.count / maxCategoryCount) * 100);
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{item.category}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">{item.count}</span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Tickets by Status (Donut) */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h3 className="font-display font-semibold text-slate-900 text-base">Tickets by Status</h3>
            <p className="text-xs text-slate-500 mt-0.5">Current workflow breakdown</p>
          </div>

          {totalStatus === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No tickets recorded yet.
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-8">
              <div className="relative w-36 h-36 shrink-0">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                  <circle cx="70" cy="70" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="18" />
                  {analytics?.byStatus.map((s) => {
                    if (s.count === 0) return null;
                    const pct = s.count / totalStatus;
                    const strokeDasharray = `${pct * circumference} ${circumference}`;
                    const strokeDashoffset = -cumulativePercent * circumference;
                    cumulativePercent += pct;
                    return (
                      <circle
                        key={s.status}
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="none"
                        stroke={STATUS_COLORS[s.status] || '#2563EB'}
                        strokeWidth="18"
                        strokeDasharray={strokeDasharray}
                        strokeDashoffset={strokeDashoffset}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">{totalStatus}</span>
                  <span className="text-[11px] text-slate-500">Total</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5">
                {analytics?.byStatus.map((s) => (
                  <div key={s.status} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: STATUS_COLORS[s.status] || '#2563EB' }}
                      />
                      <span className="font-medium text-slate-700">{s.status}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span className="text-slate-900 font-semibold">{s.count}</span>
                      <span className="text-slate-400 w-10 text-right">
                        {totalStatus ? Math.round((s.count / totalStatus) * 100) : 0}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 3. Monthly Ticket Statistics */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-display font-semibold text-slate-900 text-base">Monthly Ticket Statistics</h3>
              <p className="text-xs text-slate-500 mt-0.5">Submitted vs. resolved volume by month</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" /> Created
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Resolved
              </span>
            </div>
          </div>

          {!analytics || analytics.monthly.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Monthly trend bars will populate as tickets are logged.
            </div>
          ) : (
            <div className="h-48 flex items-end gap-4 pt-4 border-b border-slate-200 px-2 overflow-x-auto">
              {analytics.monthly.map((m) => {
                const createdH = Math.max(8, Math.round((m.created / maxMonthly) * 140));
                const resolvedH = Math.max(m.resolved > 0 ? 8 : 0, Math.round((m.resolved / maxMonthly) * 140));
                return (
                  <div key={m.month} className="flex-1 min-w-[56px] flex flex-col items-center gap-2">
                    <div className="flex items-end gap-1.5 h-[145px]">
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums">{m.created}</span>
                        <div
                          className="w-4 bg-blue-600 rounded-t-sm transition-all"
                          style={{ height: `${createdH}px` }}
                          title={`${m.month}: ${m.created} created`}
                        />
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums">{m.resolved}</span>
                        <div
                          className="w-4 bg-emerald-600 rounded-t-sm transition-all"
                          style={{ height: `${resolvedH}px` }}
                          title={`${m.month}: ${m.resolved} resolved`}
                        />
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-600 pb-2 tabular-nums">{m.month}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Department-wise Complaints */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-display font-semibold text-slate-900 text-base">Department-wise Complaints</h3>
              <p className="text-xs text-slate-500 mt-0.5">Open vs. resolved workload by department</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" /> Open
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Resolved
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {analytics?.byDepartment.map((d) => {
              const openPct = Math.round((d.open / maxDeptTotal) * 100);
              const resPct = Math.round((d.resolved / maxDeptTotal) * 100);
              return (
                <div key={d.department} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 truncate pr-2">{d.department}</span>
                    <span className="font-mono text-slate-600 tabular-nums shrink-0">
                      {d.open} open · {d.resolved} done
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
                    {d.open > 0 && (
                      <div className="h-full bg-indigo-600" style={{ width: `${openPct}%` }} />
                    )}
                    {d.resolved > 0 && (
                      <div className="h-full bg-emerald-500" style={{ width: `${resPct}%` }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Tickets Queue */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display font-semibold text-slate-900 text-base">Recent Student Complaints</h3>
            <p className="text-xs text-slate-500 mt-0.5">Latest incoming tickets across campus</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/admin/tickets')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
          >
            <span>Open Full Ticket Queue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentTickets.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No student complaints submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Ticket ID</th>
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Issue</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentTickets.map((t) => (
                  <tr
                    key={t.ticketId}
                    onClick={() => onNavigate(`/admin/tickets/${t.ticketId}`)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap tabular-nums">
                      {t.ticketId}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-slate-900">{t.studentName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{t.studentIdCode}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 truncate max-w-xs">{t.title}</p>
                      <p className="text-xs text-slate-500">{t.category}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {t.assignedDepartment || 'Unassigned'}
                    </td>
                    <td className="py-3 px-4">
                      <PriorityIndicator priority={t.priority} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={t.status} />
                    </td>
                    <td className="py-3 px-4 text-right text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatShortDate(t.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
