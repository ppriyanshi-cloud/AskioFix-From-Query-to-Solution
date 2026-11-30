import nodemailer from 'nodemailer';
import type { OtpPurpose } from './auth.ts';

export class SmtpConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SmtpConfigurationError';
  }
}

export interface OtpSendResult {
  delivery: 'email';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim() || '';
  const user = process.env.SMTP_USER?.trim() || '';
  const rawPass = process.env.SMTP_PASS?.trim() || '';

  const missing: string[] = [];
  if (!host) missing.push('SMTP_HOST');
  if (!user) missing.push('SMTP_USER');
  if (!rawPass) missing.push('SMTP_PASS');

  if (missing.length > 0) {
    throw new SmtpConfigurationError(
      `Email delivery is not configured on the server (missing ${missing.join(', ')}). Please add your SMTP settings in environment secrets.`
    );
  }

  const parsedPort = Number(process.env.SMTP_PORT);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  // Port 465 uses implicit TLS (secure: true); port 587 uses STARTTLS (secure: false + requireTLS: true).
  const secure =
    port === 465
      ? true
      : port === 587
      ? false
      : process.env.SMTP_SECURE === 'true';

  // Gmail App Passwords are displayed in 4-character groups with spaces; normalize for Gmail SMTP.
  const isGmail = host.toLowerCase() === 'smtp.gmail.com';
  const pass = isGmail ? rawPass.replace(/\s+/g, '') : rawPass;
  const from = process.env.SMTP_FROM?.trim() || `AskioFix Campus Helpdesk <${user}>`;

  return { host, port, secure, isGmail, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function buildAskioFixOtpEmailHtml(code: string, purpose: OtpPurpose, toEmail: string): string {
  const safeCode = escapeHtml(code);
  const safeEmail = escapeHtml(toEmail);
  const year = new Date().getFullYear();

  const heading =
    purpose === 'register'
      ? 'Verify Your Student Email'
      : purpose === 'verify_email'
      ? 'Confirm Your Email Address'
      : 'Sign-In Verification Code';

  const description =
    purpose === 'register'
      ? 'Use the one-time verification code below to complete your AskioFix student account registration.'
      : purpose === 'verify_email'
      ? 'Use the one-time verification code below to verify your email address on AskioFix.'
      : 'Use the one-time verification code below to sign in to your AskioFix account.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AskioFix Verification Code</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#1d4ed8 0%,#2563eb 100%);padding:24px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="display:inline-block;font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">AskioFix</span>
                    <div style="font-size:12px;color:#dbeafe;margin-top:4px;">Campus Helpdesk &amp; Student Support Portal</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 10px 0;font-size:20px;font-weight:700;color:#0f172a;">${escapeHtml(heading)}</h1>
              <p style="margin:0 0 22px 0;font-size:14px;line-height:1.6;color:#475569;">
                ${escapeHtml(description)}
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px 0;">
                <tr>
                  <td align="center" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:20px 16px;">
                    <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.12em;color:#64748b;margin-bottom:8px;">
                      One-Time Verification Code
                    </div>
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#1e3a8a;">
                      ${safeCode}
                    </div>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#eff6ff;border-left:4px solid #2563eb;border-radius:6px;margin-bottom:20px;">
                <tr>
                  <td style="padding:12px 14px;font-size:13px;line-height:1.5;color:#1e40af;">
                    This code expires in <strong>10 minutes</strong> and can only be used once. For your security, never share this code with anyone.
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">
                Requested for <strong style="color:#334155;">${safeEmail}</strong>. If you did not request this verification code, you can safely ignore this email.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 28px;font-size:11px;color:#64748b;text-align:center;">
              &copy; ${year} AskioFix Campus Helpdesk. Automated security message &mdash; please do not reply.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendOtpEmail(
  toEmail: string,
  code: string,
  purpose: OtpPurpose
): Promise<OtpSendResult> {
  const { host, port, secure, isGmail, user, pass, from } = getSmtpConfig();

  const actionLabel =
    purpose === 'register'
      ? 'complete your AskioFix student registration'
      : purpose === 'verify_email'
      ? 'verify your AskioFix email address'
      : 'sign in to your AskioFix account';

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    ...(isGmail && !secure ? { requireTLS: true } : {}),
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    await transporter.sendMail({
      from,
      to: toEmail,
      subject: `${code} is your AskioFix verification code`,
      text: [
        'AskioFix Campus Helpdesk',
        '',
        `Your 6-digit verification code is: ${code}`,
        '',
        `Use this code to ${actionLabel}.`,
        'This code expires in 10 minutes and can only be used once.',
        '',
        'If you did not request this code, you can safely ignore this email.',
      ].join('\n'),
      html: buildAskioFixOtpEmailHtml(code, purpose, toEmail),
    });

    return { delivery: 'email' };
  } catch (err) {
    const codeProp = (err as { code?: string; responseCode?: number } | null)?.code;
    const respCode = (err as { responseCode?: number } | null)?.responseCode;
    if (codeProp === 'EAUTH' || respCode === 535 || respCode === 534) {
      throw new Error(
        'SMTP authentication failed. Please check SMTP_USER and your Gmail App Password in environment secrets.'
      );
    }
    throw new Error('Unable to deliver the verification email right now. Please try again shortly.');
  }
}
