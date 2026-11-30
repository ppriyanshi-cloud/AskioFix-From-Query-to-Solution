import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  Lock,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { TICKET_STATUSES, type TicketPriority, type TicketStatus } from '../types';

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function StatusIndicator({ status }: { status: TicketStatus }) {
  const config: Record<TicketStatus, { icon: typeof Clock; textClass: string }> = {
    Pending: { icon: Clock, textClass: 'text-amber-700' },
    Assigned: { icon: UserCheck, textClass: 'text-blue-700' },
    'In Progress': { icon: Wrench, textClass: 'text-indigo-700' },
    Resolved: { icon: CheckCircle2, textClass: 'text-emerald-700' },
    Closed: { icon: Lock, textClass: 'text-slate-600' },
  };
  const { icon: Icon, textClass } = config[status] || config.Pending;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${textClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function PriorityIndicator({ priority }: { priority: TicketPriority }) {
  const config: Record<TicketPriority, { icon: typeof ArrowRight; textClass: string }> = {
    Low: { icon: ArrowDown, textClass: 'text-slate-600' },
    Medium: { icon: ArrowRight, textClass: 'text-blue-700' },
    High: { icon: ArrowUp, textClass: 'text-amber-700' },
    Urgent: { icon: AlertTriangle, textClass: 'text-red-700' },
  };
  const { icon: Icon, textClass } = config[priority] || config.Medium;

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${textClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{priority}</span>
    </span>
  );
}

export function TicketProgressStepper({ status }: { status: TicketStatus }) {
  const currentIdx = TICKET_STATUSES.indexOf(status);

  return (
    <div className="w-full py-2">
      <div className="grid grid-cols-5 gap-2">
        {TICKET_STATUSES.map((step, idx) => {
          const completed = idx < currentIdx;
          const active = idx === currentIdx;
          return (
            <div key={step} className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5">
                <div
                  className={`h-2 w-full rounded-sm transition-colors ${
                    completed
                      ? 'bg-blue-600'
                      : active
                        ? step === 'Resolved'
                          ? 'bg-emerald-600'
                          : step === 'Closed'
                            ? 'bg-slate-700'
                            : 'bg-indigo-600'
                        : 'bg-slate-200'
                  }`}
                />
              </div>
              <div className="flex items-center gap-1 text-xs">
                {completed || (active && step === 'Resolved') ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 hidden sm:block" />
                ) : active ? (
                  <AlertCircle className="w-3.5 h-3.5 text-indigo-600 shrink-0 hidden sm:block" />
                ) : null}
                <span
                  className={`truncate ${
                    active
                      ? 'font-semibold text-slate-900'
                      : completed
                        ? 'font-medium text-slate-700'
                        : 'text-slate-400'
                  }`}
                >
                  {step}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
