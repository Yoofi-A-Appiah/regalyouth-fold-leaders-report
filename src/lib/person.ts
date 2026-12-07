type PersonLike = { personId?: string; name?: string; memberName?: string };

/** What links a person to their records: their permanent ID. The name is only a fallback for old records that could not be linked to anyone. */
export const personKey = (x: PersonLike) =>
  x.personId || (x.memberName ?? x.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
