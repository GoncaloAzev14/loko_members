import { Component, computed, inject, input, signal, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { MemberAudit, MemberAuditChange } from '../../models/models';
import { I18nService } from '../../services/i18n.service';

interface AuditItem {
  id: string;
  /** The row to show, or the first row of a batch. */
  entry: MemberAudit;
  /** Set when several rows came from one squash; they collapse into a single card. */
  batch: MemberAudit[] | null;
  deleted: number;
  renumbered: number;
}

interface AuditDay {
  key: string;
  label: string;
  items: AuditItem[];
}

@Component({
  selector: 'app-audit-entries',
  templateUrl: './audit-entries.html',
  styleUrl: './audit-entries.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class AuditEntriesComponent {
  i18n = inject(I18nService);

  /** Expected newest first. */
  entries = input.required<MemberAudit[]>();
  /** The member-detail page already shows whose history it is, so it hides the name. */
  showMember = input(true);

  private expanded = signal<ReadonlySet<string>>(new Set());

  days = computed<AuditDay[]>(() => {
    const batches = new Map<string, MemberAudit[]>();
    for (const e of this.entries()) {
      if (e.batchId) batches.set(e.batchId, [...(batches.get(e.batchId) ?? []), e]);
    }

    const seen = new Set<string>();
    const days = new Map<string, AuditDay>();
    for (const e of this.entries()) {
      let item: AuditItem;
      if (e.batchId) {
        if (seen.has(e.batchId)) continue;
        seen.add(e.batchId);
        const rows = [...batches.get(e.batchId)!].sort(
          (a, b) =>
            Number(a.action === 'renumbered') - Number(b.action === 'renumbered') ||
            (this.numChange(a)?.from as number ?? 0) - (this.numChange(b)?.from as number ?? 0),
        );
        item = {
          id: e.batchId,
          entry: e,
          batch: rows,
          deleted: rows.filter((r) => r.action === 'deleted').length,
          renumbered: rows.filter((r) => r.action === 'renumbered').length,
        };
      } else {
        item = { id: e.id, entry: e, batch: null, deleted: 0, renumbered: 0 };
      }

      const date = e.timestamp.toDate();
      const key = date.toDateString();
      if (!days.has(key)) days.set(key, { key, label: this.dayLabel(date), items: [] });
      days.get(key)!.items.push(item);
    }
    return [...days.values()];
  });

  private dayLabel(date: Date): string {
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
    if (diffDays === 0) return this.i18n.t('audit.today');
    if (diffDays === 1) return this.i18n.t('audit.yesterday');
    return date.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  isExpanded(id: string): boolean {
    return this.expanded().has(id);
  }

  toggle(id: string) {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  actionIcon(action: MemberAudit['action']): string {
    switch (action) {
      case 'created': return 'person-add-outline';
      case 'deleted': return 'trash-outline';
      case 'renumbered': return 'swap-vertical-outline';
      default: return 'create-outline';
    }
  }

  time(entry: MemberAudit): string {
    return entry.timestamp.toDate().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  }

  numChange(e: MemberAudit): MemberAuditChange | undefined {
    return e.changes.find((c) => c.field === 'memberNumber');
  }

  statusChange(e: MemberAudit): MemberAuditChange | undefined {
    return e.changes.find((c) => c.field === 'status');
  }

  num(value: string | number | null | undefined): string {
    return value == null ? '—' : `#${value}`;
  }

  /** Name, contact details, etc. of a created/deleted member: shown on demand, not in the headline. */
  details(e: MemberAudit): { label: string; value: string }[] {
    if (e.action !== 'created' && e.action !== 'deleted') return [];
    return e.changes
      .filter((c) => c.field !== 'memberNumber' && c.field !== 'status')
      .map((c) => ({ label: this.i18n.t('audit.field.' + c.field), value: c.from ?? c.to }))
      .filter((d): d is { label: string; value: string | number } => d.value != null && d.value !== '')
      .map((d) => ({ label: d.label, value: this.formatDetail(d.label, d.value) }));
  }

  private formatDetail(label: string, value: string | number): string {
    if (label === this.i18n.t('audit.field.joinedAt')) {
      return new Date(value as string).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' });
    }
    return String(value);
  }
}
