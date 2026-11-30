import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Mail,
  Shield,
  Ticket as TicketIcon,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { Department } from '../types';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

const PREVIEW_FAQS = [
  {
    q: 'How are complaint ticket IDs generated and tracked?',
    a: 'Every submitted complaint receives a unique sequential ticket ID such as ASK-2026-0001. You can track assignment, department updates, and resolution timelines in real time from My Tickets.',
  },
  {
    q: 'What happens if Askio AI cannot resolve my question?',
    a: 'When a query requires official account checks, fee adjustments, or campus repairs, Askio AI suggests the matching department and provides a Create Ticket from Chat button that pre-fills your ticket for review.',
  },
  {
    q: 'Which campus departments receive helpdesk tickets?',
    a: 'AskioFix routes tickets across eight departments: Academic Department, Examination Cell, Accounts and Fees, IT Support, Hostel Management, Transport Department, Library, and Administration.',
  },
];

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { user, campusCollegeName } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [supportImgFailed, setSupportImgFailed] = useState(false);

  useEffect(() => {
    apiRequest<{ departments: Department[] }>('/api/departments')
      .then((res) => setDepartments(res.departments))
      .catch(() => {});
  }, []);

  const primaryDestination = user ? (user.role === 'admin' ? '/admin' : '/dashboard') : '/login';

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex flex-col items-start text-left whitespace-nowrap shrink-0"
          >
            <span className="text-xl font-display font-bold tracking-tight text-slate-900 leading-none">
              AskioFix
            </span>
            <span className="text-[11px] font-medium text-slate-500 mt-1 leading-none">
              From Query to Solution
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#departments" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Departments
            </a>
            <a href="#faq" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
            <a href="#contact" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(primaryDestination)}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Open Helpdesk'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-slate-50/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-blue-700 mb-3">
                {campusCollegeName ? `${campusCollegeName} · ` : ''}College Helpdesk · Ticket &amp; AI Resolution Platform
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 leading-[1.08] mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Resolve student queries faster with structured campus support.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                AskioFix connects students with Askio AI for instant campus guidance and routes unresolved issues
                directly to Academic, Examination, Hostel, Fees, IT, Transport, Library, and Administration teams.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate(user ? primaryDestination : '/register')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>{user ? 'Go to Portal' : 'Student Sign Up'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="px-5 py-3 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  Student Login
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/admin/login')}
                  className="px-4 py-3 text-sm font-medium text-indigo-700 hover:text-indigo-800 hover:underline whitespace-nowrap"
                >
                  Admin Portal
                </button>
              </div>

              <div className="mt-10 pt-6 border-t border-slate-200 grid grid-cols-3 gap-6 max-w-lg">
                <div>
                  <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">8</p>
                  <p className="text-xs text-slate-500 mt-0.5">Campus departments</p>
                </div>
                <div>
                  <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">5-Stage</p>
                  <p className="text-xs text-slate-500 mt-0.5">Ticket tracking</p>
                </div>
                <div>
                  <p className="text-2xl font-display font-bold text-slate-900">Askio AI</p>
                  <p className="text-xs text-slate-500 mt-0.5">Chat-to-ticket handoff</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_campus_helpdesk_1795601589131.jpg"
                    alt="Modern university student services center and helpdesk commons"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-blue-50 to-indigo-100 text-slate-700">
                    <TicketIcon className="w-12 h-12 text-blue-600 mb-3" />
                    <p className="font-display font-semibold text-lg">AskioFix Campus Services Hub</p>
                    <p className="text-sm text-slate-500 mt-1">Unified Student &amp; Department Helpdesk</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Section */}
      <section id="capabilities" className="py-16 lg:py-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5 order-2 lg:order-1">
            <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              {!supportImgFailed ? (
                <img
                  src="/src/assets/images/askio_campus_support_1795601589267.jpg"
                  alt="University student services helpdesk counter and study lounge"
                  referrerPolicy="no-referrer"
                  onError={() => setSupportImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-slate-100 text-slate-600">
                  <Bot className="w-10 h-10 text-indigo-600 mb-2" />
                  <p className="font-display font-semibold">Student Support Commons</p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 order-1 lg:order-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mb-4">
              Built for clear accountability from question to resolution
            </h2>
            <p className="text-slate-600 text-base leading-relaxed mb-8 max-w-2xl">
              Every query follows a structured lifecycle so students never wonder which office handles their request
              and administrators maintain full visibility across departments.
            </p>

            <div className="divide-y divide-slate-200 border-y border-slate-200">
              <div className="py-5 flex gap-4">
                <Bot className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display font-semibold text-slate-900 text-base">
                    01. Instant answers &amp; chat-to-ticket conversion with Askio AI
                  </h3>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                    Get conversational help on admissions, exams, fees, hostel, transport, and IT troubleshooting. When
                    human action is required, convert the conversation into a pre-filled ticket in one click.
                  </p>
                </div>
              </div>

              <div className="py-5 flex gap-4">
                <TicketIcon className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display font-semibold text-slate-900 text-base">
                    02. Guaranteed sequential Ticket IDs &amp; transparent timelines
                  </h3>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                    Submissions receive an immutable ID such as ASK-2026-0001 and progress through Pending, Assigned,
                    In Progress, Resolved, and Closed with instant notifications on every change.
                  </p>
                </div>
              </div>

              <div className="py-5 flex gap-4">
                <Shield className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display font-semibold text-slate-900 text-base">
                    03. Dedicated Admin Console &amp; department analytics
                  </h3>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                    Administrators assign tickets to departments, update priorities, log internal staff remarks, post
                    student-visible responses, and monitor category, monthly, and department trends.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Departments Directory */}
      <section id="departments" className="py-16 bg-slate-50 border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Campus Departments
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-1">
                Every ticket is routed to the responsible campus unit with defined SLA response targets.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/faq')}
              className="text-sm font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              View Full Directory &amp; FAQ
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {departments.map((dept) => (
              <div key={dept.id} className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="text-xs font-mono text-slate-500 tabular-nums">SLA {dept.slaHours}h</span>
                  </div>
                  <h3 className="font-display font-semibold text-slate-900 text-base">{dept.name}</h3>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{dept.description}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
                  <p className="font-medium text-slate-700 truncate">{dept.headName}</p>
                  <p className="truncate">{dept.headEmail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Preview & Contact Support */}
      <section id="faq" className="py-16 lg:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-12 gap-12">
          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 mb-2">
              Frequently Asked Questions
            </h2>
            <p className="text-sm text-slate-600 mb-6">
              Quick answers about submitting complaints, Askio AI handoff, and resolution tracking.
            </p>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {PREVIEW_FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-4 text-left"
                    >
                      <span className="font-medium text-slate-900 text-sm sm:text-base">{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">{item.a}</p>}
                  </div>
                );
              })}
            </div>
            <div className="mt-5">
              <button
                type="button"
                onClick={() => onNavigate('/faq')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700"
              >
                <span>Browse all campus FAQs</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div id="contact" className="lg:col-span-5">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 sm:p-7">
              <h2 className="font-display text-xl font-bold text-slate-900">Contact Campus Support</h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Need urgent assistance or want to check an existing case? Sign in to message your assigned department
                or consult Askio AI anytime.
              </p>

              <div className="mt-6 space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <Mail className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium text-slate-900">
                      {campusCollegeName ? `${campusCollegeName} Helpdesk` : 'Central Helpdesk Desk'}
                    </p>
                    <p className="text-slate-600">
                      {/medi-?caps/i.test(campusCollegeName)
                        ? 'info@medicaps.ac.in · +91-731-3111500'
                        : 'helpdesk@askiofix.edu'}
                    </p>
                  </div>
                </div>
                {/medi-?caps/i.test(campusCollegeName) && (
                  <div className="flex items-start gap-3">
                    <Building2 className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium text-slate-900">Campus Location</p>
                      <p className="text-slate-600">
                        A.B. Road, Pigdamber, Rau, Indore – 453331, Madhya Pradesh · medicaps.ac.in
                      </p>
                    </div>
                  </div>
                )}
                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium text-slate-900">Support Desk Hours</p>
                    <p className="text-slate-600">Monday – Saturday · 08:30 AM – 06:00 PM (Askio AI 24/7)</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium text-slate-900">Student &amp; Admin Access</p>
                    <p className="text-slate-600">Role-separated portals with real-time status notifications.</p>
                  </div>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/register')}
                  className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  Create Student Account
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/admin/login')}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Admin Sign In
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} AskioFix — From Query to Solution · AI-Powered College Helpdesk &amp; Ticket Management</p>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('/login')} className="hover:text-slate-900">
              Student Login
            </button>
            <button type="button" onClick={() => onNavigate('/register')} className="hover:text-slate-900">
              Student Registration
            </button>
            <button type="button" onClick={() => onNavigate('/admin/login')} className="hover:text-slate-900">
              Admin Login
            </button>
            <button type="button" onClick={() => onNavigate('/faq')} className="hover:text-slate-900">
              FAQ
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
