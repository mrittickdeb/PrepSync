const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const RESEND_API_URL = 'https://api.resend.com/emails';

async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const brevoKey = process.env.BREVO_API_KEY || '';
  const resendKey = process.env.RESEND_API_KEY || '';
  const fromEmail = process.env.BREVO_SENDER_EMAIL || process.env.EMAIL_FROM || 'prepsync@prepsync.dev';
  const fromName = 'PrepSync';

  if (brevoKey) {
    const response = await fetch(BREVO_API_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': brevoKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`[Email] Brevo API error (${response.status}):`, errorBody);
    }
    return;
  }

  if (resendKey) {
    const response = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${fromName} <${process.env.EMAIL_FROM || 'onboarding@resend.dev'}>`,
        to: [to],
        subject,
        html,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`[Email] Resend API error (${response.status}):`, errorBody);
    }
    return;
  }

  console.warn('[Email] Neither BREVO_API_KEY nor RESEND_API_KEY is set — skipping email send');
}

export async function sendVerificationOTP(
  to: string,
  otp: string,
  name: string,
): Promise<void> {
  try {
    await sendEmail(
      to,
      'Verify your PrepSync account',
      `
        <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; background: #0f172a; color: #e2e8f0; border-radius: 12px;">
          <h2 style="color: #38bdf8; margin-bottom: 8px;">Welcome to PrepSync!</h2>
          <p>Hi ${name},</p>
          <p>Your verification code is:</p>
          <div style="text-align: center; margin: 24px 0;">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #38bdf8; background: #1e293b; padding: 16px 32px; border-radius: 8px; display: inline-block;">${otp}</span>
          </div>
          <p style="color: #94a3b8; font-size: 14px;">This code expires in 10 minutes. If you didn't create an account, you can ignore this email.</p>
        </div>
      `,
    );
    console.log(`[Email] Verification OTP sent to ${to}`);
  } catch (error) {
    console.error(`[Email] Failed to send OTP to ${to}:`, error);
  }
}

export async function sendResendVerificationOTP(
  to: string,
  otp: string,
): Promise<void> {
  try {
    await sendEmail(
      to,
      'Your new PrepSync verification code',
      `
        <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; background: #0f172a; color: #e2e8f0; border-radius: 12px;">
          <h2 style="color: #38bdf8;">New Verification Code</h2>
          <p>Here's your new verification code:</p>
          <div style="text-align: center; margin: 24px 0;">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #38bdf8; background: #1e293b; padding: 16px 32px; border-radius: 8px; display: inline-block;">${otp}</span>
          </div>
          <p style="color: #94a3b8; font-size: 14px;">This code expires in 10 minutes.</p>
        </div>
      `,
    );
    console.log(`[Email] Resend OTP sent to ${to}`);
  } catch (error) {
    console.error(`[Email] Failed to resend OTP to ${to}:`, error);
  }
}

export async function sendDMNotification(
  to: string,
  senderName: string,
  messagePreview: string,
  dmLink: string,
): Promise<void> {
  try {
    await sendEmail(
      to,
      `New message from ${senderName}`,
      `
        <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; background: #0f172a; color: #e2e8f0; border-radius: 12px; border: 1px solid #334155;">
          <h2 style="color: #38bdf8; margin-bottom: 16px;">New Direct Message</h2>
          <p style="font-size: 16px;">You have a new message from <strong>${senderName}</strong>:</p>
          <div style="margin: 24px 0; padding: 16px; background: #1e293b; border-left: 4px solid #38bdf8; border-radius: 4px; font-style: italic; color: #cbd5e1;">
            "${messagePreview}"
          </div>
          <a href="${dmLink}" style="display: inline-block; padding: 12px 24px; background: #38bdf8; color: #0f172a; text-decoration: none; font-weight: bold; border-radius: 6px; margin-top: 16px;">
            Reply to ${senderName}
          </a>
          <p style="color: #64748b; font-size: 12px; margin-top: 32px; border-top: 1px solid #334155; padding-top: 16px;">
            You are receiving this email because you have unread messages on PrepSync while you were offline.
          </p>
        </div>
      `,
    );
    console.log(`[Email] DM notification sent to ${to}`);
  } catch (error) {
    console.error(`[Email] Failed to send DM notification to ${to}:`, error);
  }
}

export async function sendPasswordResetEmail(
  to: string,
  resetLink: string,
): Promise<void> {
  try {
    await sendEmail(
      to,
      'Reset your PrepSync password',
      `
        <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; background: #0f172a; color: #e2e8f0; border-radius: 12px;">
          <h2 style="color: #38bdf8; margin-bottom: 12px;">Reset Your Password</h2>
          <p>Click the button below to reset your PrepSync password (valid for 30 minutes):</p>
          <div style="margin: 24px 0;">
            <a href="${resetLink}" style="display: inline-block; padding: 12px 24px; background: #00d4ff; color: #0a0b0f; text-decoration: none; font-weight: bold; border-radius: 8px;">
              Reset Password
            </a>
          </div>
          <p style="color: #94a3b8; font-size: 12px; word-break: break-all;">Or copy this link: ${resetLink}</p>
        </div>
      `,
    );
    console.log(`[Email] Password reset email processed for ${to}`);
  } catch (error) {
    console.error(`[Email] Failed to send password reset email to ${to}:`, error);
  }
}

export async function sendMagicLinkEmail(
  to: string,
  magicLink: string,
): Promise<void> {
  try {
    await sendEmail(
      to,
      'Sign in to PrepSync',
      `
        <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; background: #0f172a; color: #e2e8f0; border-radius: 12px;">
          <h2 style="color: #38bdf8; margin-bottom: 12px;">Your PrepSync Magic Link</h2>
          <p>Tap below to sign in instantly (expires in 15 minutes):</p>
          <div style="margin: 24px 0;">
            <a href="${magicLink}" style="display: inline-block; padding: 12px 24px; background: #00d4ff; color: #0a0b0f; text-decoration: none; font-weight: bold; border-radius: 8px;">
              Sign In to PrepSync
            </a>
          </div>
          <p style="color: #94a3b8; font-size: 12px; word-break: break-all;">Or copy this link: ${magicLink}</p>
        </div>
      `,
    );
    console.log(`[Email] Magic link email processed for ${to}`);
  } catch (error) {
    console.error(`[Email] Failed to send magic link email to ${to}:`, error);
  }
}

