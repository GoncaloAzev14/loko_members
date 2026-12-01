import { Timestamp } from '@angular/fire/firestore';

export interface Club {
  id: string;
  name: string;
  inviteCode: string;
  createdAt: Timestamp;
  createdBy: string;
}

export interface Member {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  active: boolean;
  joinedAt: Timestamp;
  notes?: string;
  memberNumber?: number; // optional — legacy members won't have one until backfilled manually
}

export interface Due {
  id: string;
  memberId: string;
  description: string;
  amount: number;
  dueDate: Timestamp;
  year?: number; // optional — legacy dues won't have one; read via getDueYear()
  paid: boolean;
  paidAt?: Timestamp;
  createdAt: Timestamp;
  // Stamped by a members squash right before the member is deleted, so the due keeps a readable owner.
  memberName?: string;
  memberNumber?: number;
}

// Legacy dues predate the `year` field — always read a due's year through this helper.
export function getDueYear(due: Due): number {
  return due.year ?? due.dueDate.toDate().getFullYear();
}

export type MemberAuditAction = 'created' | 'updated' | 'renumbered' | 'deleted';
export type MemberAuditReason = 'manual' | 'csv-import' | 'squash';
export type MemberStatus = 'active' | 'inactive' | 'deleted';

export interface MemberAuditChange {
  field: 'name' | 'email' | 'phone' | 'notes' | 'joinedAt' | 'memberNumber' | 'status';
  from: string | number | null;
  to: string | number | null;
}

// Append-only: rows are only ever created, never edited or deleted. memberName is a snapshot so the
// row stays readable after the member document itself is gone.
export interface MemberAudit {
  id: string;
  memberId: string;
  memberName: string;
  action: MemberAuditAction;
  reason: MemberAuditReason;
  changes: MemberAuditChange[];
  timestamp: Timestamp;
  performedBy: { uid: string; name: string };
  batchId?: string; // groups every row written by one squash
}

// A full CSV export of the club's members and dues, saved automatically before a squash.
export interface MemberBackup {
  id: string;
  csv: string;
  memberCount: number;
  reason: 'squash';
  createdAt: Timestamp;
  createdBy: { uid: string; name: string };
}

export interface Manager {
  uid: string;
  name: string;
  email: string;
  role: 'admin' | 'owner' | 'manager'; // 'owner' kept for backward compat with existing docs
  joinedAt: Timestamp;
}

export interface UserProfile {
  uid: string;
  clubId: string;       // active club
  clubIds?: string[];   // all clubs — optional for backward compat with existing docs
}
