export type EmailPayload = {
  to: string;
  subject: string;
  html: string;
};

export type SendEmailFn = (payload: EmailPayload) => Promise<void>;

function extractActionUrl(html: string): string | null {
  const match = html.match(/href="(https?:\/\/[^"]*(?:verify-email|reset-password)[^"]*)"/i);
  return match?.[1] ?? null;
}

function isOfflineEmailMode(): boolean {
  if (process.env.OFFLINE_MODE === 'true' || process.env.OFFLINE_MODE === '1') {
    return true;
  }
  const key = process.env.RESEND_API_KEY?.trim();
  return !key || key.includes('tu_resend_api_key');
}

export async function sendEmail(payload: EmailPayload): Promise<void> {
  const useResend = !isOfflineEmailMode();
  let resendFailed = false;

  if (useResend) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.SENDER_EMAIL ?? 'noreply@kitchcalc.com',
          to: payload.to,
          subject: payload.subject,
          html: payload.html,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        console.error('[EMAIL ERROR]', res.status, body);
        resendFailed = true;
      } else {
        return;
      }
    } catch (e) {
      console.error('[EMAIL ERROR]', e);
      resendFailed = true;
    }
  }

  if (!useResend || resendFailed) {
    const actionUrl = extractActionUrl(payload.html);
    console.log('[EMAIL STUB] To:', payload.to, '| Subject:', payload.subject);
    if (actionUrl) {
      console.log('[EMAIL STUB] Action URL:', actionUrl);
    } else {
      console.log('[EMAIL STUB] HTML:', payload.html.slice(0, 500));
    }
  }
}
