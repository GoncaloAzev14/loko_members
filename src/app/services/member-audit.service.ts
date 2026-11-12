import { Injectable, inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  Firestore,
  Timestamp,
  collection,
  collectionData,
  doc,
  orderBy,
  query,
  where,
} from '@angular/fire/firestore';
import { Observable, switchMap, filter } from 'rxjs';
import {
  Member,
  MemberAudit,
  MemberAuditAction,
  MemberAuditChange,
  MemberAuditReason,
  MemberStatus,
} from '../models/models';
import { AuthService } from './auth.service';
import { ClubService } from './club.service';

export function memberStatus(member: Pick<Member, 'active'>): MemberStatus {
  return member.active ? 'active' : 'inactive';
}

/** The row that gets written (via a transaction/batch `set`) next to every member change. */
export type MemberAuditDraft = Omit<MemberAudit, 'id'>;

@Injectable({ providedIn: 'root' })
export class MemberAuditService {
  private firestore = inject(Firestore);
  private clubService = inject(ClubService);
  private auth = inject(AuthService);

  private auditCol(clubId: string) {
    return collection(this.firestore, 'clubs', clubId, 'memberAudit');
  }

  /** A fresh auto-ID document ref; callers `set` it inside the same write as the member change. */
  newRowRef(clubId: string) {
    return doc(this.auditCol(clubId));
  }

  private audit$ = toObservable(this.clubService.clubId).pipe(
    filter((id): id is string => !!id),
    switchMap(
      (id) =>
        collectionData(query(this.auditCol(id), orderBy('timestamp', 'desc')), {
          idField: 'id',
        }) as Observable<MemberAudit[]>,
    ),
  );

  getAll(): Observable<MemberAudit[]> {
    return this.audit$;
  }

  /** Unordered on purpose: a where + orderBy on different fields needs a composite index. Sort client-side. */
  getForMember(memberId: string): Observable<MemberAudit[]> {
    return toObservable(this.clubService.clubId).pipe(
      filter((id): id is string => !!id),
      switchMap(
        (id) =>
          collectionData(query(this.auditCol(id), where('memberId', '==', memberId)), {
            idField: 'id',
          }) as Observable<MemberAudit[]>,
      ),
    );
  }

  private actor(): { uid: string; name: string } {
    const user = this.auth.currentUser();
    return {
      uid: user?.uid ?? 'unknown',
      name: user?.displayName || user?.email || 'unknown',
    };
  }

  draft(
    member: Pick<Member, 'id' | 'name'>,
    action: MemberAuditAction,
    reason: MemberAuditReason,
    changes: MemberAuditChange[],
    batchId?: string,
  ): MemberAuditDraft {
    const row: MemberAuditDraft = {
      memberId: member.id,
      memberName: member.name,
      action,
      reason,
      changes,
      timestamp: Timestamp.now(),
      performedBy: this.actor(),
    };
    if (batchId) row.batchId = batchId;
    return row;
  }

  /** Full snapshot of a new member: every field goes from empty to its value. */
  createdChanges(member: Member): MemberAuditChange[] {
    return this.snapshotChanges(member, 'from-empty');
  }

  /** Full snapshot of a removed member: number goes to empty, status goes to 'deleted'. */
  deletedChanges(member: Member): MemberAuditChange[] {
    return this.snapshotChanges(member, 'to-empty');
  }

  private snapshotChanges(member: Member, direction: 'from-empty' | 'to-empty'): MemberAuditChange[] {
    const wrap = (
      field: MemberAuditChange['field'],
      value: string | number | null,
    ): MemberAuditChange =>
      direction === 'from-empty' ? { field, from: null, to: value } : { field, from: value, to: null };

    const changes: MemberAuditChange[] = [
      wrap('name', member.name),
      wrap('email', member.email ?? null),
      wrap('phone', member.phone ?? null),
      wrap('notes', member.notes ?? null),
      wrap('joinedAt', member.joinedAt.toDate().toISOString()),
      wrap('memberNumber', member.memberNumber ?? null),
    ];
    changes.push(
      direction === 'from-empty'
        ? { field: 'status', from: null, to: memberStatus(member) }
        : { field: 'status', from: memberStatus(member), to: 'deleted' },
    );
    return changes.filter((c) => c.from !== c.to);
  }

  /** Only memberNumber and active are tracked on updates. Returns [] when neither changed. */
  updateChanges(before: Member, patch: Partial<Member>): MemberAuditChange[] {
    const changes: MemberAuditChange[] = [];
    if ('memberNumber' in patch && (patch.memberNumber ?? null) !== (before.memberNumber ?? null)) {
      changes.push({
        field: 'memberNumber',
        from: before.memberNumber ?? null,
        to: patch.memberNumber ?? null,
      });
    }
    if (patch.active !== undefined && patch.active !== before.active) {
      changes.push({
        field: 'status',
        from: memberStatus(before),
        to: memberStatus({ active: patch.active }),
      });
    }
    return changes;
  }
}
