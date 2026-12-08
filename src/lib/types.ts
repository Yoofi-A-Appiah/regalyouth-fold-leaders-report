export interface PersonDetails {
  phone?: string;
  birthday?: string; // YYYY-MM-DD
  gender?: string;
  location?: string;
  occupation?: string;
  emergencyContact?: string;
}

export interface UpdatePersonPayload {
  personId: string;
  name: string;
  details: PersonDetails;
  email?: string; // leaders only, Super Admin only
}

export interface Member extends PersonDetails {
  personId?: string; // permanent ID; every record links to this, not the name
  leaderId?: string;
  name: string;
  phone: string;
  addedAt?: string;
}

export interface Leader extends PersonDetails {
  id: string; // fold / login ID (FL-001)
  personId?: string; // permanent ID; kept when promoted or demoted
  email?: string; // Google account that signs in as this leader
  name: string;
  addedAt?: string;
  members: Member[];
  isExecutive?: boolean;
  isSuperAdmin?: boolean;
  isFoldCoordinator?: boolean;
}

export interface FollowUpSubmission {
  id?: number;
  submittedAt: string;
  period: string;
  leaderId: string;
  leaderName: string;
  personId?: string;
  memberName: string;
  memberPhone?: string;
  date: string;
  context: string;
  method: string;
  response?: string;
  prayerNeeds?: string;
  type: 'followup';
}

export interface VisitationSubmission {
  id?: number;
  submittedAt: string;
  period: string;
  leaderId: string;
  leaderName: string;
  personId?: string;
  memberName: string;
  memberPhone?: string;
  date: string;
  reason: string;
  observations?: string;
  prayerNeeds?: string;
  outcomes?: string;
  type: 'visitation';
}

export type Submission = FollowUpSubmission | VisitationSubmission;

export interface PrayerRequest {
  id?: number;
  addedAt: string;
  leaderId: string;
  leaderName: string;
  personId?: string;
  memberName: string;
  memberPhone?: string;
  reason: string;
  active: boolean | string;
}

export interface NeedsInfoItem {
  id?: number;
  addedAt: string;
  leaderId: string;
  leaderName: string;
  personId?: string;
  memberName: string;
  memberPhone?: string;
  reason: string;
  active: boolean | string;
}

export interface EventItem {
  id: string;
  name: string;
  type: string;
  date: string;
  createdAt: string;
  createdBy?: string;
}

export interface AttendanceRecord {
  id?: number;
  markedAt: string;
  eventId: string;
  eventName: string;
  leaderId: string;
  leaderName: string;
  personId?: string;
  memberName: string;
  present: boolean;
  // only when present; missing = arrival was not recorded
  late?: boolean;
  // true when the row is the fold leader themself, not one of their members
  isLeader?: boolean;
}

export interface AdminStats {
  totalSubmissions: number;
  thisPeriodSubmissions: number;
  leaderCounts: Record<string, number>;
  recentSubmissions: Submission[];
}

export interface ExecResource {
  id: string;
  title: string;
  url: string;
  kind: 'doc' | 'sheet' | 'other';
  addedAt: string;
}
