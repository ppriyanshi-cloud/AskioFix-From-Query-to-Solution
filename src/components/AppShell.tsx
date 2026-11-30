import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bot,
  Building2,
  CheckCheck,
  FilePlus2,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Ticket as TicketIcon,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from './StatusIndicators';

export interface NavItem {
  label: string;
  path: string;
  icon: typeof LayoutDashboard;
}

interface AppShellProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  title: string;
  breadcrumb?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  currentPath,
  onNavigate,
  title,
  breadcrumb,
  actions,
  children,
}: AppShellProps) {
  const { user, campusCollegeName, notifications, unreadCount, markNotificationRead, markAllNotificationsRead, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (!user) return null;

  const isAdmin = user.role === 'admin';

  const navItems: NavItem[] = isAdmin
    ? [
        { label: 'Admin Dashboard', path: '/admin', icon: LayoutDashboard },
        { label: 'Manage Tickets', path: '/admin/tickets', icon: TicketIcon },
        { label: 'Departments', path: '/admin/departments', icon: Building2 },
        { label: 'User Management', path: '/admin/users', icon: Users },
        { label: 'FAQ & Directory', path: '/faq', icon: HelpCircle },
        { label: 'Profile & Settings', path: '/profile', icon: Settings },
      ]
    : [
        { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        { label: 'Raise Complaint', path: '/tickets/new', icon: FilePlus2 },
        { label: 'My Tickets', path: '/tickets', icon: TicketIcon },
        { label: 'Askio AI', path: '/assistant', icon: Bot },
        { label: 'FAQ & Support', path: '/faq', icon: HelpCircle },
        { label: 'Profile & Settings', path: '/profile', icon: Settings },
      ];

  const handleNav = (path: string) => {
    setSidebarOpen(false);
    onNavigate(path);
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('/');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => handleNav(isAdmin ? '/admin' : '/dashboard')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
        >
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-display font-bold text-sm shrink-0">
            A
          </div>
          <div className="leading-none">
            <span className="block font-display font-bold text-lg tracking-tight text-slate-900 leading-none">
              AskioFix
            </span>
            <span className="block text-[11px] font-medium text-slate-500 mt-1 leading-none">
              From Query to Solution
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 pt-4 pb-2">
        <div className="px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
          <p className="text-xs font-medium text-slate-500">
            {isAdmin ? 'Administration Portal' : 'Student Portal'}
          </p>
          <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">{user.name}</p>
          {(user.collegeName || campusCollegeName) && (
            <p className="text-xs font-medium text-blue-700 truncate mt-0.5">
              {user.collegeName || campusCollegeName}
            </p>
          )}
          <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
            {isAdmin ? user.department || 'Administration' : user.studentId}
          </p>
        </div>
      </div>

      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            currentPath === item.path ||
            (item.path === '/tickets' && currentPath.startsWith('/tickets/') && currentPath !== '/tickets/new') ||
            (item.path === '/admin/tickets' && currentPath.startsWith('/admin/tickets/'));

          return (
            <button
              key={item.path}
              type="button"
              onClick={() => handleNav(item.path)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-1">
        {isAdmin && (
          <div className="px-3 py-1.5 flex items-center gap-2 text-xs text-indigo-700 font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Authorized Admin Session</span>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              {breadcrumb && (
                <p className="text-xs text-slate-500 truncate hidden sm:block">{breadcrumb}</p>
              )}
              <h1 className="text-base sm:text-lg font-display font-semibold text-slate-900 truncate">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {actions}

            {/* Notifications Popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                aria-label="Open notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllNotificationsRead()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>
                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-sm text-slate-500">
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.notificationId}
                          type="button"
                          onClick={() => {
                            void markNotificationRead(n.notificationId);
                            setNotifOpen(false);
                            if (n.ticketId) {
                              onNavigate(isAdmin ? `/admin/tickets/${n.ticketId}` : `/tickets/${n.ticketId}`);
                            }
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                            n.read ? 'bg-white' : 'bg-blue-50/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className={`text-xs font-semibold ${n.read ? 'text-slate-700' : 'text-slate-900'}`}>
                              {n.title}
                            </p>
                            {!n.read && <span className="text-[11px] font-semibold text-blue-600 shrink-0">New</span>}
                          </div>
                          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{n.message}</p>
                          <p className="text-[11px] text-slate-400 mt-1.5 tabular-nums">
                            {formatDateTime(n.createdAt)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleNav('/profile')}
              className="hidden sm:flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              <div className="w-6 h-6 rounded-md bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <span className="text-xs font-medium text-slate-700 max-w-[110px] truncate">{user.name}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
