/**
 * Marks "this session was opened from a password-reset link". httpOnly, short-lived, holds the user id it was issued
 * for. The new-password form is refused without it, so a browser someone left signed in cannot change the password there.
 */
export const RECOVERY_COOKIE = "sh_recovery";
export const RECOVERY_MAX_AGE = 15 * 60;

/** Where the reset email sends people (must be in Supabase Auth → URL Configuration → Redirect URLs). */
export const AUTH_CONFIRM_PATH = "/auth/confirm";
