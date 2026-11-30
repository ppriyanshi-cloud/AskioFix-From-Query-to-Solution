import React, { useEffect, useState } from 'react';
import { ArrowLeft, AlertCircle, CheckCircle2, Lock, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { DEPARTMENT_NAMES } from '../types';

interface AuthPageProps {
  onNavigate: (path: string) => void;
}

export function StudentLoginPage({ onNavigate }: AuthPageProps) {
  const { login, requestOtp, loginWithOtp } = useAuth();
  const [authMethod, setAuthMethod] = useState<'password' | 'otp'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpNotice, setOtpNotice] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password, 'student');
      onNavigate(user.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async () => {
    setError('');
    setOtpNotice('');
    if (!email.trim().includes('@')) {
      setError('Please enter a valid college email address.');
      return;
    }
    setSubmitting(true);
    try {
      await requestOtp({
        email: email.trim(),
        purpose: 'login',
        portal: 'student',
      });
      setOtpSent(true);
      setResendCooldown(30);
      setOtpNotice(
        `A 6-digit verification code has been sent to ${email.trim()}. Please check your inbox (and spam folder). The code expires in 10 minutes.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSent) {
      await handleRequestOtp();
      return;
    }
    setError('');
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await loginWithOtp(email.trim(), otp.trim(), 'student');
      onNavigate(user.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to AskioFix Home</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="mb-5">
            <span className="block font-display font-bold text-lg text-blue-600 leading-tight">AskioFix</span>
            <span className="block text-xs font-medium text-slate-500">From Query to Solution</span>
            <h1 className="font-display text-2xl font-bold text-slate-900 mt-2">Student Login</h1>
            <p className="text-sm text-slate-600 mt-1">
              Sign in with your password or a 6-digit email verification code.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => {
                setAuthMethod('password');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                authMethod === 'password' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMethod('otp');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                authMethod === 'otp' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Email OTP
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {authMethod === 'password' ? (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label htmlFor="student-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                  College Email
                </label>
                <input
                  id="student-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@college.edu"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="student-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  id="student-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleOtpSubmit} className="space-y-4">
              <div>
                <label htmlFor="student-otp-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                  College Email
                </label>
                <input
                  id="student-otp-email"
                  type="email"
                  required
                  disabled={otpSent}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@college.edu"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 disabled:bg-slate-50 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {otpSent && (
                <>
                  {otpNotice && (
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-2 text-xs text-emerald-900">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                      <p className="font-medium leading-relaxed">{otpNotice}</p>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="student-otp-code" className="block text-sm font-medium text-slate-700">
                        6-Digit Verification Code
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setOtpSent(false);
                          setOtp('');
                          setOtpNotice('');
                          setError('');
                        }}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Change email
                      </button>
                    </div>
                    <input
                      id="student-otp-code"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 text-base font-mono tracking-[0.35em] text-center rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                <Mail className="w-4 h-4" />
                <span>
                  {submitting
                    ? otpSent
                      ? 'Verifying...'
                      : 'Sending Code...'
                    : otpSent
                    ? 'Verify & Sign In'
                    : 'Send Verification Code'}
                </span>
              </button>

              {otpSent && (
                <div className="text-center">
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || submitting}
                    onClick={() => void handleRequestOtp()}
                    className="text-xs font-medium text-slate-600 hover:text-blue-600 disabled:opacity-50"
                  >
                    {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend verification code'}
                  </button>
                </div>
              )}
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              New student?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="font-semibold text-blue-600 hover:underline"
              >
                Create an account
              </button>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('/admin/login')}
              className="font-medium text-indigo-700 hover:underline text-left sm:text-right"
            >
              Admin Login
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StudentRegisterPage({ onNavigate }: AuthPageProps) {
  const { register, requestOtp, campusCollegeName } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [studentId, setStudentId] = useState('');
  const [collegeName, setCollegeName] = useState(campusCollegeName || '');
  const [department, setDepartment] = useState('Computer Science & Engineering');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [otp, setOtp] = useState('');
  const [otpNotice, setOtpNotice] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const validateDetails = () => {
    if (name.trim().length < 2) return 'Please enter your full name.';
    if (!email.trim().includes('@')) return 'Please enter a valid email address.';
    if (studentId.trim().length < 3) return 'Please enter your official Student ID (e.g., STU-2026-0412).';
    if (collegeName.trim().length < 2) return 'Please enter your College / Institution name.';
    if (password.length < 8) return 'Password must be at least 8 characters long.';
    if (password !== confirmPassword) return 'Passwords do not match.';
    return '';
  };

  const sendRegistrationOtp = async () => {
    const validationErr = validateDetails();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setError('');
    setOtpNotice('');
    setSubmitting(true);
    try {
      await requestOtp({ email: email.trim(), purpose: 'register' });
      setStep('otp');
      setResendCooldown(30);
      setOtpNotice(
        `We sent a 6-digit verification code to ${email.trim()}. Please check your inbox (and spam folder). The code expires in 10 minutes.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 'details') {
      await sendRegistrationOtp();
      return;
    }

    setError('');
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        studentId: studentId.trim(),
        collegeName: collegeName.trim(),
        otp: otp.trim(),
        department: department.trim(),
      });
      onNavigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-lg">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to AskioFix Home</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="mb-6">
            <span className="block font-display font-bold text-lg text-blue-600 leading-tight">AskioFix</span>
            <span className="block text-xs font-medium text-slate-500">From Query to Solution</span>
            <h1 className="font-display text-2xl font-bold text-slate-900 mt-2">
              {step === 'details' ? 'Student Registration' : 'Verify Your Email'}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {step === 'details'
                ? 'Create your student helpdesk account to submit complaints and track ticket progress.'
                : `Enter the 6-digit code sent to ${email.trim()} to complete registration.`}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {step === 'details' ? (
              <>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-student-id" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Student ID
                    </label>
                    <input
                      id="reg-student-id"
                      type="text"
                      required
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      placeholder="STU-2026-0412"
                      className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                    College Email
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@college.edu"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="reg-college" className="block text-sm font-medium text-slate-700 mb-1.5">
                    College / Institution Name
                  </label>
                  <input
                    id="reg-college"
                    type="text"
                    required
                    value={collegeName}
                    onChange={(e) => setCollegeName(e.target.value)}
                    placeholder="e.g., Medi-Caps University, Indore"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="reg-dept" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Academic Program / Branch
                  </label>
                  <input
                    id="reg-dept"
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="B.Tech Computer Science"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-pass" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Password
                    </label>
                    <input
                      id="reg-pass"
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-confirm" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      id="reg-confirm"
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <Mail className="w-4 h-4" />
                  <span>{submitting ? 'Sending Verification Code...' : 'Continue & Verify Email'}</span>
                </button>
              </>
            ) : (
              <>
                {otpNotice && (
                  <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-2 text-xs text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <p className="font-medium leading-relaxed">{otpNotice}</p>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="reg-otp" className="block text-sm font-medium text-slate-700">
                      6-Digit Email OTP
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('details');
                        setOtp('');
                        setError('');
                      }}
                      className="text-xs font-medium text-blue-600 hover:underline"
                    >
                      Edit details
                    </button>
                  </div>
                  <input
                    id="reg-otp"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full px-3.5 py-2.5 text-base font-mono tracking-[0.35em] text-center rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{submitting ? 'Verifying & Creating Account...' : 'Verify Email & Create Account'}</span>
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || submitting}
                    onClick={() => void sendRegistrationOtp()}
                    className="text-xs font-medium text-slate-600 hover:text-blue-600 disabled:opacity-50"
                  >
                    {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend verification code'}
                  </button>
                </div>
              </>
            )}
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span>Already registered?</span>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="font-semibold text-blue-600 hover:underline"
            >
              Sign in to Student Portal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminLoginPage({ onNavigate }: AuthPageProps) {
  const { login, requestOtp, loginWithOtp, setupAdmin } = useAuth();
  const [adminStatus, setAdminStatus] = useState<{ hasAdmin: boolean; requiresAccessCode: boolean } | null>(null);
  const [mode, setMode] = useState<'login' | 'setup'>('login');
  const [loginMethod, setLoginMethod] = useState<'password' | 'otp'>('password');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpNotice, setOtpNotice] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [accessCode, setAccessCode] = useState('');
  const [department, setDepartment] = useState<string>('Administration');
  const [collegeName, setCollegeName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest<{ hasAdmin: boolean; requiresAccessCode: boolean }>('/api/auth/admin-status')
      .then((res) => {
        setAdminStatus(res);
        if (!res.hasAdmin) {
          setMode('setup');
        }
      })
      .catch(() => {
        setAdminStatus({ hasAdmin: true, requiresAccessCode: false });
      });
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const handleRequestAdminOtp = async () => {
    setError('');
    setOtpNotice('');
    if (!email.trim().includes('@')) {
      setError('Please enter your administrator email.');
      return;
    }
    setSubmitting(true);
    try {
      await requestOtp({ email: email.trim(), purpose: 'login', portal: 'admin' });
      setOtpSent(true);
      setResendCooldown(30);
      setOtpNotice(
        `A 6-digit verification code has been sent to ${email.trim()}. Please check your inbox (and spam folder). The code expires in 10 minutes.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMethod === 'otp') {
      if (!otpSent) {
        await handleRequestAdminOtp();
        return;
      }
      setError('');
      if (!/^\d{6}$/.test(otp.trim())) {
        setError('Please enter the 6-digit verification code.');
        return;
      }
      setSubmitting(true);
      try {
        await loginWithOtp(email.trim(), otp.trim(), 'admin');
        onNavigate('/admin');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Verification failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await login(email.trim(), password, 'admin');
      onNavigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Please enter administrator name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await setupAdmin({
        name: name.trim(),
        email: email.trim(),
        password,
        accessCode: accessCode.trim() || undefined,
        department,
        collegeName: collegeName.trim() || undefined,
      });
      onNavigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initialize admin account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to AskioFix Home</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="mb-2">
            <div className="flex items-center gap-2 text-indigo-700 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>AskioFix Administration</span>
            </div>
            <p className="text-[11px] font-medium text-slate-500 mt-0.5 pl-6">From Query to Solution</p>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {mode === 'setup' ? 'Initialize Admin Account' : 'Admin Portal Login'}
          </h1>
          <p className="text-sm text-slate-600 mt-1 mb-6">
            {mode === 'setup'
              ? 'No administrator account exists yet. Create the primary administrator account to manage tickets and departments.'
              : 'Sign in with your administrator credentials or an email verification code.'}
          </p>

          {adminStatus && (!adminStatus.hasAdmin || adminStatus.requiresAccessCode) && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('login');
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Admin Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('setup');
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'setup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {adminStatus.hasAdmin ? 'Register with Code' : 'First-Run Setup'}
              </button>
            </div>
          )}

          {mode === 'login' && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('password');
                  setError('');
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  loginMethod === 'password' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('otp');
                  setError('');
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  loginMethod === 'otp' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Email OTP
              </button>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Admin Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  disabled={loginMethod === 'otp' && otpSent}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@college.edu"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              {loginMethod === 'password' ? (
                <div>
                  <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Password
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              ) : (
                otpSent && (
                  <>
                    {otpNotice && (
                      <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-2 text-xs text-emerald-900">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                        <p className="font-medium leading-relaxed">{otpNotice}</p>
                      </div>
                    )}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="admin-otp" className="block text-sm font-medium text-slate-700">
                          6-Digit Verification Code
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSent(false);
                            setOtp('');
                            setOtpNotice('');
                            setError('');
                          }}
                          className="text-xs font-medium text-indigo-700 hover:underline"
                        >
                          Change email
                        </button>
                      </div>
                      <input
                        id="admin-otp"
                        type="text"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="w-full px-3.5 py-2.5 text-base font-mono tracking-[0.35em] text-center rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                  </>
                )
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loginMethod === 'password' ? <Lock className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>
                  {submitting
                    ? 'Verifying...'
                    : loginMethod === 'password'
                    ? 'Sign In to Admin Console'
                    : otpSent
                    ? 'Verify & Sign In'
                    : 'Send Admin Verification Code'}
                </span>
              </button>

              {loginMethod === 'otp' && otpSent && (
                <div className="text-center">
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || submitting}
                    onClick={() => void handleRequestAdminOtp()}
                    className="text-xs font-medium text-slate-600 hover:text-indigo-700 disabled:opacity-50"
                  >
                    {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend verification code'}
                  </button>
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={handleSetup} className="space-y-4">
              <div>
                <label htmlFor="setup-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Administrator Name
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Administrator Name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
              <div>
                <label htmlFor="setup-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Administrator Email
                </label>
                <input
                  id="setup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@college.edu"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
              <div>
                <label htmlFor="setup-college" className="block text-sm font-medium text-slate-700 mb-1.5">
                  College / Institution Name
                </label>
                <input
                  id="setup-college"
                  type="text"
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                  placeholder="e.g., Medi-Caps University, Indore"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
              <div>
                <label htmlFor="setup-dept" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Primary Department
                </label>
                <select
                  id="setup-dept"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                >
                  {DEPARTMENT_NAMES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              {adminStatus?.requiresAccessCode && (
                <div>
                  <label htmlFor="setup-code" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Admin Access Code
                  </label>
                  <input
                    id="setup-code"
                    type="password"
                    required
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value)}
                    placeholder="Configured in environment secrets"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              )}
              <div>
                <label htmlFor="setup-pass" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  id="setup-pass"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{submitting ? 'Setting up...' : 'Create Admin Account'}</span>
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>Are you a student?</span>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="font-semibold text-blue-600 hover:underline"
            >
              Go to Student Login
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
