import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AdminLoginPage, StudentLoginPage, StudentRegisterPage } from './pages/AuthPages';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { RaiseComplaintPage } from './pages/RaiseComplaintPage';
import { MyTicketsPage } from './pages/MyTicketsPage';
import { TicketDetailsPage } from './pages/TicketDetailsPage';
import { AskioAIPage } from './pages/AskioAIPage';
import { FaqSupportPage } from './pages/FaqSupportPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { ManageTicketsPage } from './pages/ManageTicketsPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { UsersPage } from './pages/UsersPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';

function RouterView() {
  const { user, loading } = useAuth();
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');

  const navigate = useCallback((nextPath: string) => {
    const normalized = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setPath(normalized);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-9 h-9 rounded-lg bg-blue-600 text-white font-display font-bold flex items-center justify-center mx-auto">
            A
          </div>
          <p className="text-sm font-medium text-slate-600">Loading AskioFix...</p>
        </div>
      </div>
    );
  }

  // Public routes
  if (path === '/') {
    return <LandingPage onNavigate={navigate} />;
  }

  if (path === '/login') {
    if (user) {
      navigate(user.role === 'admin' ? '/admin' : '/dashboard');
      return null;
    }
    return <StudentLoginPage onNavigate={navigate} />;
  }

  if (path === '/register') {
    if (user) {
      navigate(user.role === 'admin' ? '/admin' : '/dashboard');
      return null;
    }
    return <StudentRegisterPage onNavigate={navigate} />;
  }

  if (path === '/admin/login') {
    if (user?.role === 'admin') {
      navigate('/admin');
      return null;
    }
    return <AdminLoginPage onNavigate={navigate} />;
  }

  if (path === '/faq' && !user) {
    return <FaqSupportPage onNavigate={navigate} embedded={false} />;
  }

  // Auth gate for protected routes
  if (!user) {
    if (path.startsWith('/admin')) {
      return <AdminLoginPage onNavigate={navigate} />;
    }
    return <StudentLoginPage onNavigate={navigate} />;
  }

  // Admin routes
  if (path.startsWith('/admin')) {
    if (user.role !== 'admin') {
      return (
        <AppShell currentPath={path} onNavigate={navigate} title="Access Restricted">
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto mt-8">
            <h2 className="font-display font-bold text-slate-900 text-lg">Administrator Access Required</h2>
            <p className="text-sm text-slate-600 mt-2">
              Your account is signed in as a student. Use the Student Dashboard or sign in with an administrator account.
            </p>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="mt-5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Return to Student Dashboard
            </button>
          </div>
        </AppShell>
      );
    }

    if (path === '/admin') {
      return (
        <AppShell
          currentPath={path}
          onNavigate={navigate}
          title="Admin Dashboard"
          breadcrumb="AskioFix Administration / Overview"
        >
          <AdminDashboardPage onNavigate={navigate} />
        </AppShell>
      );
    }

    if (path === '/admin/tickets') {
      return (
        <AppShell
          currentPath={path}
          onNavigate={navigate}
          title="Manage Tickets"
          breadcrumb="AskioFix Administration / Ticket Queue"
        >
          <ManageTicketsPage onNavigate={navigate} />
        </AppShell>
      );
    }

    if (path.startsWith('/admin/tickets/')) {
      const ticketId = decodeURIComponent(path.replace('/admin/tickets/', ''));
      return (
        <AppShell
          currentPath={path}
          onNavigate={navigate}
          title={`Ticket ${ticketId}`}
          breadcrumb={`Manage Tickets / ${ticketId}`}
        >
          <TicketDetailsPage ticketId={ticketId} onNavigate={navigate} />
        </AppShell>
      );
    }

    if (path === '/admin/departments') {
      return (
        <AppShell
          currentPath={path}
          onNavigate={navigate}
          title="Department Management"
          breadcrumb="AskioFix Administration / Departments"
        >
          <DepartmentsPage />
        </AppShell>
      );
    }

    if (path === '/admin/users') {
      return (
        <AppShell
          currentPath={path}
          onNavigate={navigate}
          title="User Management"
          breadcrumb="AskioFix Administration / Users & Roles"
        >
          <UsersPage />
        </AppShell>
      );
    }
  }

  // Student & Shared Authenticated Routes
  if (path === '/dashboard') {
    if (user.role === 'admin') {
      navigate('/admin');
      return null;
    }
    return (
      <AppShell
        currentPath={path}
        onNavigate={navigate}
        title="Student Dashboard"
        breadcrumb="AskioFix Student Portal / Dashboard"
      >
        <StudentDashboardPage onNavigate={navigate} />
      </AppShell>
    );
  }

  if (path === '/tickets/new') {
    return (
      <AppShell
        currentPath={path}
        onNavigate={navigate}
        title="Raise a Complaint"
        breadcrumb="Student Portal / New Ticket"
      >
        <RaiseComplaintPage onNavigate={navigate} />
      </AppShell>
    );
  }

  if (path === '/tickets') {
    return (
      <AppShell
        currentPath={path}
        onNavigate={navigate}
        title="My Tickets"
        breadcrumb="Student Portal / Ticket History"
      >
        <MyTicketsPage onNavigate={navigate} />
      </AppShell>
    );
  }

  if (path.startsWith('/tickets/')) {
    const ticketId = decodeURIComponent(path.replace('/tickets/', ''));
    return (
      <AppShell
        currentPath={path}
        onNavigate={navigate}
        title={`Track Ticket ${ticketId}`}
        breadcrumb={`My Tickets / ${ticketId}`}
      >
        <TicketDetailsPage ticketId={ticketId} onNavigate={navigate} />
      </AppShell>
    );
  }

  if (path === '/assistant') {
    return (
      <AppShell
        currentPath={path}
        onNavigate={navigate}
        title="Askio AI Assistant"
        breadcrumb="Student Portal / Askio AI"
      >
        <AskioAIPage onNavigate={navigate} />
      </AppShell>
    );
  }

  if (path === '/faq') {
    return (
      <AppShell
        currentPath={path}
        onNavigate={navigate}
        title="FAQ & Support Directory"
        breadcrumb="Helpdesk / FAQ & Contact"
      >
        <FaqSupportPage onNavigate={navigate} embedded />
      </AppShell>
    );
  }

  if (path === '/profile') {
    return (
      <AppShell
        currentPath={path}
        onNavigate={navigate}
        title="Profile & Settings"
        breadcrumb="Account / Settings"
      >
        <ProfileSettingsPage onNavigate={navigate} />
      </AppShell>
    );
  }

  // Fallback
  return <LandingPage onNavigate={navigate} />;
}

export default function App() {
  return (
    <AuthProvider>
      <RouterView />
    </AuthProvider>
  );
}
