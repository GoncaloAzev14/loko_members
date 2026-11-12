import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  writeBatch,
} from '@angular/fire/firestore';
import { v4 as uuidv4 } from 'uuid';
import { Due, Member } from '../models/models';
import { ClubService } from './club.service';
import { MemberAuditService } from './member-audit.service';

// Firestore caps a single transaction at 500 writes.
const MAX_TRANSACTION_WRITES = 500;
const DUE_STAMP_BATCH_SIZE = 400;

export class SquashConflictError extends Error {
  constructor() {
    super('Members changed while the squash was being prepared.');
    this.name = 'SquashConflictError';
  }
}

export class SquashTooLargeError extends Error {
  constructor(public readonly writes: number) {
    super(`Squash needs ${writes} writes, more than a single transaction allows.`);
    this.name = 'SquashTooLargeError';
  }
}

export interface SquashRenumber {
  member: Member;
  from: number;
  to: number;
}

export interface SquashPlan {
  /** Inactive members that have a number. They are deleted. */
  toDelete: Member[];
  /** Active members whose number changes. */
  renumbers: SquashRenumber[];
  /** Active members that keep their number. */
  unchanged: number;
  /** Members without a number (legacy). Left completely alone, even if inactive. */
  skippedLegacy: number;
  /** Highest number after the squash; the counter is reset to it so the next member gets newMax + 1. */
  newMax: number;
  lockDeletes: number[];
  lockSets: { number: number; memberId: string }[];
  writes: number;
  tooLarge: boolean;
}

export interface SquashResult {
  deleted: number;
  renumbered: number;
  batchId: string;
}

interface ClubState {
  members: Member[];
  locks: Map<number, string>;
  counter: number;
}

@Injectable({ providedIn: 'root' })
export class MemberSquashService {
  private firestore = inject(Firestore);
  private clubService = inject(ClubService);
  private audit = inject(MemberAuditService);

  private col(clubId: string, name: string) {
    return collection(this.firestore, 'clubs', clubId, name);
  }

  private memberRef(clubId: string, id: string) {
    return doc(this.firestore, 'clubs', clubId, 'members', id);
  }

  private lockRef(clubId: string, n: number) {
    return doc(this.firestore, 'clubs', clubId, 'memberNumberLocks', String(n));
  }

  private counterRef(clubId: string) {
    return doc(this.firestore, 'clubs', clubId, 'counters', 'memberNumber');
  }

  private async loadState(clubId: string): Promise<ClubState> {
    const [membersSnap, locksSnap, counterSnap] = await Promise.all([
      getDocs(this.col(clubId, 'members')),
      getDocs(this.col(clubId, 'memberNumberLocks')),
      getDoc(this.counterRef(clubId)),
    ]);
    return {
      members: membersSnap.docs.map((d) => ({ ...(d.data() as Omit<Member, 'id'>), id: d.id })),
      locks: new Map(locksSnap.docs.map((d) => [Number(d.id), d.data()['memberId'] as string])),
      counter: (counterSnap.data()?.['value'] as number | undefined) ?? 0,
    };
  }

  /** Pure: derives the squash from a snapshot of the club. No writes. */
  private buildPlan(state: ClubState): SquashPlan {
    const numbered = state.members.filter((m) => m.memberNumber != null);
    const toDelete = numbered
      .filter((m) => !m.active)
      .sort((a, b) => a.memberNumber! - b.memberNumber!);
    const keep = numbered
      .filter((m) => m.active)
      .sort((a, b) => a.memberNumber! - b.memberNumber! || a.id.localeCompare(b.id));

    const renumbers: SquashRenumber[] = [];
    const finalOwner = new Map<number, string>();
    keep.forEach((member, i) => {
      const to = i + 1;
      finalOwner.set(to, member.id);
      if (member.memberNumber !== to) renumbers.push({ member, from: member.memberNumber!, to });
    });

    // Compare against the real lock docs (not just member numbers) so stale locks left behind by
    // earlier hard-deletes don't keep blocking numbers that are free again.
    const lockDeletes: number[] = [];
    const lockSets: { number: number; memberId: string }[] = [];
    for (const [n, memberId] of state.locks) {
      if (!finalOwner.has(n)) lockDeletes.push(n);
      else if (finalOwner.get(n) !== memberId) lockSets.push({ number: n, memberId: finalOwner.get(n)! });
    }
    for (const [n, memberId] of finalOwner) {
      if (!state.locks.has(n)) lockSets.push({ number: n, memberId });
    }

    const writes =
      1 + // counter
      toDelete.length * 2 + // member delete + audit row
      renumbers.length * 2 + // member update + audit row
      lockDeletes.length +
      lockSets.length;

    return {
      toDelete,
      renumbers,
      unchanged: keep.length - renumbers.length,
      skippedLegacy: state.members.length - numbered.length,
      newMax: keep.length,
      lockDeletes,
      lockSets,
      writes,
      tooLarge: writes > MAX_TRANSACTION_WRITES,
    };
  }

  async preview(): Promise<SquashPlan> {
    const clubId = this.clubService.clubId()!;
    return this.buildPlan(await this.loadState(clubId));
  }

  /**
   * Re-derives the plan from fresh data and refuses to run if it no longer matches what the admin
   * confirmed. The deletes/renumbers/locks/counter then run in ONE transaction: all or nothing.
   */
  async execute(confirmed: SquashPlan): Promise<SquashResult> {
    const clubId = this.clubService.clubId()!;
    const state = await this.loadState(clubId);
    const plan = this.buildPlan(state);

    if (signature(plan) !== signature(confirmed)) throw new SquashConflictError();
    if (plan.tooLarge) throw new SquashTooLargeError(plan.writes);

    // Dues of deleted members stay, stamped with who they belonged to. This runs before the
    // transaction on purpose: it is idempotent and harmless if the squash then aborts, and it keeps
    // the (unbounded) number of dues out of the transaction's 500-write budget.
    await this.stampDues(clubId, plan.toDelete);

    const batchId = uuidv4();
    const numberedMembers = state.members.filter((m) => m.memberNumber != null);

    await runTransaction(this.firestore, async (tx) => {
      const [counterSnap, ...memberSnaps] = await Promise.all([
        tx.get(this.counterRef(clubId)),
        ...numberedMembers.map((m) => tx.get(this.memberRef(clubId, m.id))),
      ]);

      const counterNow = (counterSnap.data()?.['value'] as number | undefined) ?? 0;
      if (counterNow !== state.counter) throw new SquashConflictError();
      numberedMembers.forEach((m, i) => {
        const now = memberSnaps[i].data();
        if (!now || now['memberNumber'] !== m.memberNumber || now['active'] !== m.active) {
          throw new SquashConflictError();
        }
      });

      for (const member of plan.toDelete) {
        tx.delete(this.memberRef(clubId, member.id));
        tx.set(
          this.audit.newRowRef(clubId),
          this.audit.draft(member, 'deleted', 'squash', this.audit.deletedChanges(member), batchId)
        );
      }

      for (const { member, from, to } of plan.renumbers) {
        tx.update(this.memberRef(clubId, member.id), { memberNumber: to });
        tx.set(
          this.audit.newRowRef(clubId),
          this.audit.draft(
            member,
            'renumbered',
            'squash',
            [{ field: 'memberNumber', from, to }],
            batchId
          )
        );
      }

      for (const n of plan.lockDeletes) tx.delete(this.lockRef(clubId, n));
      for (const { number, memberId } of plan.lockSets) {
        tx.set(this.lockRef(clubId, number), { memberId });
      }

      tx.set(this.counterRef(clubId), { value: plan.newMax });
    });

    return { deleted: plan.toDelete.length, renumbered: plan.renumbers.length, batchId };
  }

  private async stampDues(clubId: string, deleting: Member[]): Promise<void> {
    if (!deleting.length) return;
    const byId = new Map(deleting.map((m) => [m.id, m]));
    const duesSnap = await getDocs(this.col(clubId, 'dues'));
    const targets = duesSnap.docs.filter((d) => byId.has((d.data() as Due).memberId));

    for (let i = 0; i < targets.length; i += DUE_STAMP_BATCH_SIZE) {
      const batch = writeBatch(this.firestore);
      for (const d of targets.slice(i, i + DUE_STAMP_BATCH_SIZE)) {
        const member = byId.get((d.data() as Due).memberId)!;
        batch.update(d.ref, { memberName: member.name, memberNumber: member.memberNumber });
      }
      await batch.commit();
    }
  }
}

function signature(plan: SquashPlan): string {
  return JSON.stringify([
    plan.toDelete.map((m) => [m.id, m.memberNumber]),
    plan.renumbers.map((r) => [r.member.id, r.from, r.to]),
    plan.skippedLegacy,
    plan.lockDeletes,
    plan.lockSets,
  ]);
}
