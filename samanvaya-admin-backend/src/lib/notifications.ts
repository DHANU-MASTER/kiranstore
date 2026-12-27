/**
 * Real SMS & Email OTP dispatchers using native Node 24 fetch.
 * Set MSG91_AUTH_KEY / MSG91_TEMPLATE_ID for SMS, or RESEND_API_KEY / EMAIL_FROM for Email.
 * In development (when env vars are unset), logs delivery intent without leaking secrets in prod.
 */
export async function sendSmsOtp(phone: string, otp: string): Promise<void> {
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env.MSG91_TEMPLATE_ID;
  if (!authKey || !templateId) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[dev:sms] OTP queued for ${phone}`);
    }
    return;
  }

  const res = await fetch("https://control.msg91.com/api/v5/otp", {
    method: "POST",
    headers: { "Content-Type": "application/json", authkey: authKey },
    body: JSON.stringify({ template_id: templateId, mobile: phone, otp }),
  });
  if (!res.ok) {
    throw new Error(`MSG91 SMS failed (${res.status})`);
  }
}

export async function sendEmailOtp(email: string, otp: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "security@samanvaya.in";
  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[dev:email] OTP queued for ${email}`);
    }
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "Your Samanvaya Verification Code",
      text: `Your one-time verification code is ${otp}. Do not share this code with anyone.`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend email failed (${res.status})`);
  }
}
