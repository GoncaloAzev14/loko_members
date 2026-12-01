import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  Timestamp,
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from '@angular/fire/firestore';
import { Due, Member, MemberBackup } from '../models/models';
import { AuthService } from './auth.service';
import { ClubService } from './club.service';
import { CsvService } from './csv.service';

const KEEP_LISTED = 10;

/**
 * Backups live in Firestore (clubs/{clubId}/memberBackups) instead of being downloaded: phones can't
 * download a file silently (iOS opens it as a page), and this way the safety net also survives a lost device.
 */
@Injectable({ providedIn: 'root' })
export class MemberBackupService {
  private firestore = inject(Firestore);
  private clubService = inject(ClubService);
  private auth = inject(AuthService);
  private csv = inject(CsvService);

  private col(clubId: string) {
    return collection(this.firestore, 'clubs', clubId, 'memberBackups');
  }

  /** Saves a CSV snapshot of the given members and dues. Resolves once it is stored. */
  async create(members: Member[], dues: Due[], reason: MemberBackup['reason'] = 'squash'): Promise<number> {
    const clubId = this.clubService.clubId()!;
    const user = this.auth.currentUser();
    await addDoc(this.col(clubId), {
      csv: this.csv.exportToCsv(members, dues),
      memberCount: members.length,
      reason,
      createdAt: Timestamp.now(),
      createdBy: { uid: user?.uid ?? 'unknown', name: user?.displayName || user?.email || 'unknown' },
    });
    return members.length;
  }

  /** Most recent backups, newest first. */
  async list(): Promise<MemberBackup[]> {
    const clubId = this.clubService.clubId()!;
    const snap = await getDocs(query(this.col(clubId), orderBy('createdAt', 'desc'), limit(KEEP_LISTED)));
    return snap.docs.map((d) => ({ ...(d.data() as Omit<MemberBackup, 'id'>), id: d.id }));
  }
}
