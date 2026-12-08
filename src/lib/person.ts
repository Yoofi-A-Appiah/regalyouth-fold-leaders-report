type PersonLike = { personId?: string; name?: string; memberName?: string };

/** What links a person to their records: their permanent ID. The name is only a fallback for old records that could not be linked to anyone. */
export const personKey = (x: PersonLike) =>
  x.personId || (x.memberName ?? x.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** For comparing emails. Gmail ignores dots and +tags, so "john.doe@gmail.com" and "johndoe@gmail.com" are the same account. */
export function emailKey(email?: string): string {
  const [user, domain] = (email || '').trim().toLowerCase().split('@');
  if (!user || !domain) return '';
  return /^(gmail|googlemail)\.com$/.test(domain) ? `${user.split('+')[0].replace(/\./g, '')}@gmail.com` : `${user}@${domain}`;
}
