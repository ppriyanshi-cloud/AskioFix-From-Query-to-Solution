import { useEffect, useState } from 'react';
import { ArrowLeft, Bot, Building2, ChevronDown, FilePlus2, Mail, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { Department } from '../types';

interface FaqSupportPageProps {
  onNavigate: (path: string) => void;
  embedded?: boolean;
}

const FAQ_ITEMS = [
  {
    category: 'General',
    q: 'How do I submit a new complaint on AskioFix?',
    a: 'Sign in to the Student Portal, click Raise Complaint, choose the appropriate category and priority, attach any supporting screenshot or PDF, and submit. Your unique ASK-2026-XXXX ticket ID is generated immediately.',
  },
  {
    category: 'IT Support',
    q: 'What should I do if campus Wi-Fi or my LMS login stops working?',
    a: 'Start by asking Askio AI for quick troubleshooting steps. If your institutional credentials need a reset or an access point is down, raise an IT Support ticket with your building and device details.',
  },
  {
    category: 'Examination',
    q: 'How do I report a discrepancy on my exam hall ticket or grade sheet?',
    a: 'Open a ticket under the Examination category with High or Urgent priority if your exam is within 48 hours, and attach a screenshot of the portal record. It will be routed to the Examination Cell.',
  },
  {
    category: 'Fees',
    q: 'My fee payment was deducted, but the receipt is not visible.',
    a: 'Submit a Fees complaint with the transaction ID, payment date, and bank reference screenshot so Accounts and Fees can reconcile the payment.',
  },
  {
    category: 'Hostel',
    q: 'How are urgent hostel maintenance repairs handled?',
    a: 'Choose Hostel as the category and include your block, floor, and room number. Urgent electrical or plumbing issues are prioritized by Hostel Management.',
  },
  {
    category: 'Transport',
    q: 'How can I request a bus route change or pass renewal?',
    a: 'Raise a Transport ticket stating your Student ID, current route number, and requested boarding stop. The Transport Department reviews pass updates within 18 hours.',
  },
  {
    category: 'Library',
    q: 'Where do I dispute a library late fine or request digital journal access?',
    a: 'Create a Library ticket with the book accession number or journal name. Library staff will respond directly on the ticket timeline.',
  },
  {
    category: 'Academic',
    q: 'Can I request attendance corrections or course registration help here?',
    a: 'Yes. Select Academic as your category and provide the course code, faculty name, and dates involved so the Academic Department can verify records.',
  },
];

export function FaqSupportPage({ onNavigate, embedded = false }: FaqSupportPageProps) {
  const { user, campusCollegeName } = useAuth();
  const activeCollege = user?.collegeName || campusCollegeName;
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('All');
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  useEffect(() => {
    apiRequest<{ departments: Department[] }>('/api/departments')
      .then((res) => setDepartments(res.departments))
      .catch(() => {});
  }, []);

  const categories = ['All', ...Array.from(new Set(FAQ_ITEMS.map((f) => f.category)))];
  const filteredFaqs = FAQ_ITEMS.filter((item) => {
    const matchesCat = selectedCat === 'All' || item.category === selectedCat;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q || item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const content = (
    <div className="space-y-8">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900">Frequently Asked Questions</h2>
            <p className="text-sm text-slate-600 mt-1">
              Search common campus helpdesk questions or contact a department directly.
            </p>
          </div>
          {user && user.role === 'student' && (
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('/assistant')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Ask Askio AI</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/tickets/new')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Raise Complaint</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search FAQs (e.g., hall ticket, Wi-Fi, hostel, fees)..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCat(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  selectedCat === cat ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-200 border-t border-slate-200">
          {filteredFaqs.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No FAQ entries match your search.</p>
          ) : (
            filteredFaqs.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left"
                  >
                    <div>
                      <span className="text-xs font-medium text-blue-700">{item.category}</span>
                      <p className="font-medium text-slate-900 text-sm sm:text-base mt-0.5">{item.q}</p>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">{item.a}</p>}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Contact Support Department Directory */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="font-display text-lg font-bold text-slate-900 mb-1">
          {activeCollege ? `${activeCollege} · Contact Campus Support` : 'Contact Campus Support'}
        </h3>
        <p className="text-sm text-slate-600 mb-5">
          {/medi-?caps/i.test(activeCollege)
            ? 'A.B. Road, Pigdamber, Rau, Indore – 453331 (MP) · +91-731-3111500 · info@medicaps.ac.in · medicaps.ac.in'
            : 'Direct contact directory and SLA targets for every campus department.'}
        </p>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {departments.map((d) => (
            <div key={d.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">SLA {d.slaHours}h</span>
              </div>
              <p className="font-display font-semibold text-slate-900 text-sm">{d.name}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{d.description}</p>
              <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 space-y-1">
                <p className="font-medium text-slate-800">{d.headName}</p>
                <p className="inline-flex items-center gap-1 text-blue-700 break-all">
                  <Mail className="w-3 h-3 shrink-0" />
                  <span>{d.headEmail}</span>
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to AskioFix Home</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            Student Login
          </button>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">{content}</main>
    </div>
  );
}
