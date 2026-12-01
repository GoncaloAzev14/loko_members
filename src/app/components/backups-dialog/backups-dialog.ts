import { Component, inject, output, signal, OnInit, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { MemberBackup } from '../../models/models';
import { CsvService } from '../../services/csv.service';
import { I18nService } from '../../services/i18n.service';
import { MemberBackupService } from '../../services/member-backup.service';

/** Lists the automatic pre-squash backups; downloading is a deliberate tap, so it works on phones too. */
@Component({
  selector: 'app-backups-dialog',
  templateUrl: './backups-dialog.html',
  styleUrl: './backups-dialog.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class BackupsDialogComponent implements OnInit {
  i18n = inject(I18nService);
  private backupService = inject(MemberBackupService);
  private csvService = inject(CsvService);

  closed = output<void>();
  backups = signal<MemberBackup[]>([]);
  loading = signal(true);
  error = signal(false);

  async ngOnInit() {
    try {
      this.backups.set(await this.backupService.list());
    } catch (err) {
      console.error('[BackupsDialog] list failed:', err);
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  when(b: MemberBackup): string {
    return b.createdAt
      .toDate()
      .toLocaleString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  download(b: MemberBackup) {
    this.csvService.download(b.csv, `members-backup-${this.csvService.toDateStr(b.createdAt.toDate())}.csv`);
  }
}
