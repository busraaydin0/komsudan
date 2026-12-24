export function vapidPublicKey(): string | null {
  const key = process.env.VAPID_PUBLIC_KEY?.trim() ?? "";
  return key.length > 20 ? key : null;
}

export function vapidPrivateKey(): string | null {
  const key = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  return key.length > 20 ? key : null;
}

export function vapidSubject(): string {
  return process.env.VAPID_SUBJECT?.trim() || "mailto:komsudan@localhost";
}
