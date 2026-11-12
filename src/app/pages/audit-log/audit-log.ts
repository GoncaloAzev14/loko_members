import { Component, inject, signal, computed, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { MemberAudit, MemberAuditAction } from '../../models/models';
import { MemberAuditService } from '../../services/member-audit.service';
import { CsvService } from '../../services/csv.service';
import { I18nService } from '../../services/i18n.service';
import { AuditEntriesComponent } from '../../components/audit-entries/audit-entries';

@Component({
  selector: 'app-audit-log',
  imports: [FormsModule, AuditEntriesComponent],
  templateUrl: './audit-log.html',
  styleUrl: './audit-log.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class AuditLogComponent {
  private router = inject(Router);
  private auditService = inject(MemberAuditService);
  private csvService = inject(CsvService);
  i18n = inject(I18nService);

  entries = toSignal(this.auditService.getAll(), { initialValue: [] as MemberAudit[] });

  readonly actions: MemberAuditAction[] = ['created', 'updated', 'renumbered', 'deleted'];
  search = signal('');
  action = signal<MemberAuditAction | 'all'>('all');
  from = signal('');
  to = signal('');

  hasFilters = computed(() => !!(this.search() || this.from() || this.to() || this.action() !== 'all'));

  clearFilters() {
    this.search.set('');
    this.from.set('');
    this.to.set('');
    this.action.set('all');
  }

  filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const action = this.action();
    const fromMs = this.from() ? new Date(this.from() + 'T00:00:00').getTime() : -Infinity;
    const toMs = this.to() ? new Date(this.to() + 'T23:59:59.999').getTime() : Infinity;

    return this.entries().filter((e) => {
      const ms = e.timestamp.toMillis();
      if (ms < fromMs || ms > toMs) return false;
      if (action !== 'all' && e.action !== action) return false;
      if (!q) return true;
      return (
        e.memberName.toLowerCase().includes(q) ||
        e.memberId.toLowerCase().includes(q) ||
        e.changes.some((c) => c.field === 'memberNumber' && (String(c.from) === q || String(c.to) === q))
      );
    });
  });

  exportCsv() {
    this.csvService.download(
      this.csvService.exportAuditToCsv(this.filtered()),
      `member-audit-${this.csvService.toDateStr(new Date())}.csv`,
    );
  }

  goBack() {
    this.router.navigate(['/settings']);
  }
}
