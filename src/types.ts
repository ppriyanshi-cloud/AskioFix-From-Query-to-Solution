export type UserRole = 'student' | 'admin';

export type TicketCategory =
  | 'Academic'
  | 'Examination'
  | 'Fees'
  | 'Hostel'
  | 'Transport'
  | 'IT Support'
  | 'Library'
  | 'Infrastructure'
  | 'Other';

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type TicketStatus = 'Pending' | 'Assigned' | 'In Progress' | 'Resolved' | 'Closed';

export const TICKET_CATEGORIES: TicketCategory[] = [
  'Academic',
  'Examination',
  'Fees',
  'Hostel',
  'Transport',
  'IT Support',
  'Library',
  'Infrastructure',
  'Other',
];

export const TICKET_PRIORITIES: TicketPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

export const TICKET_STATUSES: TicketStatus[] = [
  'Pending',
  'Assigned',
  'In Progress',
  'Resolved',
  'Closed',
];

export const DEPARTMENT_NAMES = [
  'Academic Department',
  'Examination Cell',
  'Accounts and Fees',
  'IT Support',
  'Hostel Management',
  'Transport Department',
  'Library',
  'Administration',
] as const;

export interface User {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  studentId: string;
  department: string;
  collegeName: string;
  phone: string;
  emailVerified?: boolean;
  createdAt: string;
  ticketCount?: number;
}

export interface Department {
  id: string;
  name: string;
  headName: string;
  headEmail: string;
  slaHours: number;
  description: string;
  active: boolean;
  ticketCount?: number;
  openCount?: number;
}

export interface Ticket {
  ticketId: string;
  userId: string;
  studentName: string;
  studentEmail: string;
  studentIdCode: string;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  assignedDepartment: string | null;
  assignedTo: string | null;
  attachmentName: string | null;
  attachmentDataUrl: string | null;
  resolutionDetails: string | null;
  feedbackRating: number | null;
  feedbackComment: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketTimelineEvent {
  id: string;
  ticketId: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole | 'system';
  eventType: string;
  summary: string;
  createdAt: string;
}

export interface TicketMessage {
  messageId: string;
  ticketId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  message: string;
  isInternal: boolean;
  createdAt: string;
}

export interface AppNotification {
  notificationId: string;
  userId: string;
  title: string;
  message: string;
  ticketId: string | null;
  read: boolean;
  createdAt: string;
}

export interface ChatMessage {
  messageId: string;
  chatId: string;
  role: 'user' | 'assistant';
  content: string;
  suggestTicket: boolean;
  suggestedDepartment?: string | null;
  createdAt: string;
}

export interface ChatSession {
  chatId: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages?: ChatMessage[];
}

export interface AdminAnalytics {
  summary: {
    total: number;
    pending: number;
    active: number;
    resolved: number;
    closed: number;
    avgRating: number | null;
  };
  byCategory: { category: string; count: number }[];
  byStatus: { status: string; count: number }[];
  byDepartment: { department: string; total: number; open: number; resolved: number }[];
  monthly: { month: string; created: number; resolved: number }[];
}
