function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildVerificationOtpEmail({ name, otp, expiryMinutes }) {
  const safeName = escapeHtml(name || 'Trader');
  const safeOtp = escapeHtml(otp);
  const safeExpiry = escapeHtml(expiryMinutes);

  const subject = 'TradeX — Verify your email address';
  const text = [
    `Hi ${name || 'Trader'},`,
    '',
    'Welcome to TradeX. Use the verification code below to verify your email address:',
    '',
    `Verification Code: ${otp}`,
    '',
    `This code expires in ${expiryMinutes} minutes. Do not share it with anyone.`,
    '',
    'If you did not create a TradeX account, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #111827; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px;">
      <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">Verify your TradeX email</h2>
      <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.5;">Hi ${safeName},</p>
      <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.5;">
        Enter the following 6-digit verification code to activate your TradeX paper-trading account:
      </p>
      <div style="margin: 20px 0; padding: 16px; text-align: center; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #0f172a;">
        ${safeOtp}
      </div>
      <p style="margin: 0 0 12px; font-size: 14px; color: #475569;">
        This code expires in <strong>${safeExpiry} minutes</strong>. Never share this code with anyone.
      </p>
      <p style="margin: 0; font-size: 13px; color: #64748b;">
        If you did not request this, you can safely ignore this email.
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}
