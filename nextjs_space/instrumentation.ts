export async function register() {
  // Production only: .env.local holds a real Slack token, so dev servers must not send reminders.
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'production') {
    const { startDeadlineReminders } = await import('./lib/deadline-reminders');
    startDeadlineReminders();
    const { startOfferReminders } = await import('./lib/offer-reminders');
    startOfferReminders();
  }
}
