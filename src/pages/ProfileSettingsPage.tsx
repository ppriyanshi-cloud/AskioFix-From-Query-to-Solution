import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, LogOut, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatShortDate } from '../components/StatusIndicators';
import type { User } from '../types';

interface ProfileSettingsPageProps {
  onNavigate: (path: string) => void;
}

export function ProfileSettingsPage({ onNavigate }: ProfileSettingsPageProps) {
  const { user, setUser, campusCollegeName, setCampusCollegeName, requestOtp, verifyAccountEmail, logout } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [studentId, setStudentId] = useState(user?.studentId || '');
  const [collegeName, setCollegeName] = useState(user?.collegeName || campusCollegeName || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyOtp, setVerifyOtp] = useState('');
  const [verifyCooldown, setVerifyCooldown] = useState(0);
  const [verifySending, setVerifySending] = useState(false);

  useEffect(() => {
    if (verifyCooldown <= 0) return;
    const t = window.setTimeout(() => setVerifyCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [verifyCooldown]);

  const [campusInput, setCampusInput] = useState(campusCollegeName || user?.collegeName || '');
  const [savingCampus, setSavingCampus] = useState(false);
  const [campusMsg, setCampusMsg] = useState('');
  const [campusErr, setCampusErr] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');

  if (!user) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          studentId: studentId.trim(),
          collegeName: collegeName.trim(),
          department: department.trim(),
          phone: phone.trim(),
        }),
      });
      setUser(res.user);
      setProfileMsg('Profile details updated.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveCampusName = async (e: React.FormEvent) => {
    e.preventDefault();
    setCampusMsg('');
    setCampusErr('');
    if (campusInput.trim().length < 2) {
      setCampusErr('College name must be at least 2 characters.');
      return;
    }
    setSavingCampus(true);
    try {
      const res = await apiRequest<{ collegeName: string }>('/api/settings/college', {
        method: 'PATCH',
        body: JSON.stringify({ collegeName: campusInput.trim() }),
      });
      setCampusCollegeName(res.collegeName);
      setCampusMsg('Campus college name updated across AskioFix.');
    } catch (err) {
      setCampusErr(err instanceof Error ? err.message : 'Could not update campus name.');
    } finally {
      setSavingCampus(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg('');
    setPassErr('');
    if (newPassword.length < 8) {
      setPassErr('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassErr('New passwords do not match.');
      return;
    }
    setSavingPass(true);
    try {
      await apiRequest('/api/profile/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassMsg('Password changed successfully.');
    } catch (err) {
      setPassErr(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setSavingPass(false);
    }
  };

  const handleSendVerifyOtp = async () => {
    setProfileMsg('');
    setProfileErr('');
    setVerifySending(true);
    try {
      await requestOtp({ email: user.email, purpose: 'verify_email' });
      setVerifyOpen(true);
      setVerifyCooldown(30);
      setProfileMsg(
        `A 6-digit verification code has been sent to ${user.email}. Please check your inbox (and spam folder).`
      );
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Failed to send verification code.');
    } finally {
      setVerifySending(false);
    }
  };

  const handleConfirmVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    if (!/^\d{6}$/.test(verifyOtp.trim())) {
      setProfileErr('Please enter the 6-digit verification code.');
      return;
    }
    setVerifySending(true);
    try {
      await verifyAccountEmail(verifyOtp.trim());
      setVerifyOpen(false);
      setVerifyOtp('');
      setVerifyCooldown(0);
      setProfileMsg('Your email address is now verified.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setVerifySending(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Profile Details */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-display font-bold">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h2 className="font-display font-bold text-slate-900 text-lg">{user.name}</h2>
              <p className="text-xs text-slate-500">
                {user.email} ·{' '}
                {user.emailVerified ? (
                  <span className="text-emerald-700 font-medium">Verified</span>
                ) : (
                  <button
                    type="button"
                    disabled={verifySending}
                    onClick={() => void handleSendVerifyOtp()}
                    className="text-blue-600 font-medium hover:underline"
                  >
                    {verifySending ? 'Sending code...' : 'Verify email via OTP'}
                  </button>
                )}{' '}
                · <span className="capitalize">{user.role}</span> · Joined {formatShortDate(user.createdAt)}
              </p>
            </div>
          </div>
          <UserIcon className="w-5 h-5 text-slate-400 hidden sm:block" />
        </div>

        {verifyOpen && !user.emailVerified && (
          <form
            onSubmit={handleConfirmVerifyOtp}
            className="mb-5 p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center gap-3"
          >
            <div className="flex-1">
              <p className="text-xs font-medium text-slate-700">
                Enter the 6-digit code sent to <span className="font-semibold">{user.email}</span> (valid for 10 minutes)
              </p>
              <button
                type="button"
                disabled={verifyCooldown > 0 || verifySending}
                onClick={() => void handleSendVerifyOtp()}
                className="text-xs font-medium text-blue-600 hover:underline disabled:text-slate-400 disabled:no-underline mt-1"
              >
                {verifyCooldown > 0 ? `Resend code in ${verifyCooldown}s` : 'Resend verification code'}
              </button>
            </div>
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              value={verifyOtp}
              onChange={(e) => setVerifyOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className="w-32 px-3 py-2 text-sm font-mono text-center rounded-lg border border-slate-300 bg-white"
            />
            <button
              type="submit"
              disabled={verifySending}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg whitespace-nowrap"
            >
              {verifySending ? 'Verifying...' : 'Confirm OTP'}
            </button>
          </form>
        )}

        {profileMsg && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{profileMsg}</span>
          </div>
        )}
        {profileErr && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{profileErr}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {user.role === 'student' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Student ID</label>
                <input
                  type="text"
                  required
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">College / Institution Name</label>
              <input
                type="text"
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                placeholder="e.g., National Institute of Technology"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {user.role === 'admin' ? 'Assigned Department' : 'Academic Program / Branch'}
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Phone Number (Optional)</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555-0148"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>

      {user.role === 'admin' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="pb-4 border-b border-slate-200 mb-4">
            <h3 className="font-display font-semibold text-slate-900 text-base">Campus Institution Name</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Displayed on the landing page and across student &amp; admin portals.
            </p>
          </div>

          {campusMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{campusMsg}</span>
            </div>
          )}
          {campusErr && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{campusErr}</span>
            </div>
          )}

          <form onSubmit={handleSaveCampusName} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={campusInput}
              onChange={(e) => setCampusInput(e.target.value)}
              placeholder="Enter official college / university name"
              className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <button
              type="submit"
              disabled={savingCampus}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {savingCampus ? 'Updating...' : 'Save College Name'}
            </button>
          </form>
        </div>
      )}

      {/* Password Security */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2 pb-4 border-b border-slate-200 mb-5">
          <KeyRound className="w-4 h-4 text-slate-600" />
          <h3 className="font-display font-semibold text-slate-900 text-base">Change Password</h3>
        </div>

        {passMsg && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{passMsg}</span>
          </div>
        )}
        {passErr && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{passErr}</span>
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Confirm New Password</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingPass}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              {savingPass ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>

      {/* Session Sign Out */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-between gap-4">
        <div>
          <h3 className="font-display font-semibold text-slate-900 text-base">Sign Out</h3>
          <p className="text-xs text-slate-500 mt-0.5">End your current authenticated session on this device.</p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            onNavigate('/');
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
