/** 'present' = came, but arrival was not recorded (everything marked before the on time / late option existed). */
export type Arrival = 'absent' | 'present' | 'late' | 'ontime';

export const ARRIVAL_LABEL: Record<Arrival, string> = { absent: 'Absent', present: 'Present', late: 'Late', ontime: 'On time' };

export const arrivalOf = (r: { present: boolean; late?: boolean }): Arrival =>
  !r.present ? 'absent' : r.late === undefined ? 'present' : r.late ? 'late' : 'ontime';

/** Someone marked by two folds at one event: the better mark wins. */
const ORDER: Arrival[] = ['absent', 'present', 'late', 'ontime'];
export const bestArrival = (a: Arrival | undefined, b: Arrival): Arrival => (a && ORDER.indexOf(a) > ORDER.indexOf(b) ? a : b);

/** The stored fields for a mark; `late` is left out when unknown. */
export const toRecord = (a: Arrival): { present: boolean; late?: boolean } => ({
  present: a !== 'absent',
  ...(a === 'late' || a === 'ontime' ? { late: a === 'late' } : {}),
});
