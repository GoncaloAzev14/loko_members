/** `tel:` link for a stored phone number, or null when there is none. */
export function telHref(phone?: string | null): string | null {
  const p = phone?.replace(/[^\d+]/g, '');
  return p ? `tel:${p}` : null;
}

export function mailHref(email?: string | null): string | null {
  return email?.trim() ? `mailto:${email.trim()}` : null;
}
