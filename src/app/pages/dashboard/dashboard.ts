import { Component, inject, signal, computed, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MemberService } from '../../services/member.service';
import { DuesService } from '../../services/dues.service';
import { Due, Member, getDueYear } from '../../models/models';
import { Timestamp } from '@angular/fire/firestore';
import { I18nService } from '../../services/i18n.service';
import { AuthService } from '../../services/auth.service';
import { PayDialogComponent } from '../../components/pay-dialog/pay-dialog';
import { telHref, mailHref } from '../../utils/contact';

interface DebtorEntry {
  member: Member;
  totalDebt: number;
  dueCount: number;
  latestDueDate: Timestamp;
  oldestDueDate: Timestamp;
  dues: Due[];
  overdue: boolean;
}

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, FormsModule, PayDialogComponent],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class DashboardComponent {
  private memberService = inject(MemberService);
  private duesService = inject(DuesService);
  i18n = inject(I18nService);
  private auth = inject(AuthService);

  members = toSignal(this.memberService.getAll(), { initialValue: [] as Member[] });
  dues = toSignal(this.duesService.getAll(), { initialValue: [] as Due[] });

  activeMembers = computed(() => this.members().filter((m) => m.active));
  // Dues of members removed by a squash are kept for history but no longer count as owed.
  unpaidDues = computed(() => {
    const ids = new Set(this.members().map((m) => m.id));
    return this.dues().filter((d) => !d.paid && ids.has(d.memberId));
  });
  totalUnpaid = computed(() => this.unpaidDues().reduce((sum, d) => sum + d.amount, 0));

  searchQuery = signal('');
  sortMode = signal<'recent' | 'old' | 'name'>('recent');

  private memberMap = computed(() =>
    new Map<string, Member>(this.members().map((m) => [m.id, m]))
  );

  debtors = computed<DebtorEntry[]>(() => {
    const byMember = new Map<string, Due[]>();
    for (const due of this.unpaidDues()) {
      const list = byMember.get(due.memberId) ?? [];
      list.push(due);
      byMember.set(due.memberId, list);
    }

    const entries: DebtorEntry[] = [];
    for (const [memberId, dues] of byMember) {
      const member = this.memberMap().get(memberId);
      if (!member) continue;
      const sorted = [...dues].sort((a, b) => a.dueDate.toMillis() - b.dueDate.toMillis());
      entries.push({
        member,
        totalDebt: dues.reduce((s, d) => s + d.amount, 0),
        dueCount: dues.length,
        oldestDueDate: sorted[0].dueDate,
        dues: sorted,
        overdue: sorted[0].dueDate.toMillis() < Date.now(),
        latestDueDate: sorted[sorted.length - 1].dueDate,
      });
    }
    return entries;
  });

  filteredDebtors = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const sort = this.sortMode();

    let list = this.debtors();
    if (q) {
      list = list.filter(({ member }) =>
        member.name.toLowerCase().includes(q) ||
        (member.email ?? '').toLowerCase().includes(q) ||
        (member.phone ?? '').toLowerCase().includes(q)
      );
    }

    return [...list].sort((a, b) => {
      switch (sort) {
        case 'recent': return b.latestDueDate.toMillis() - a.latestDueDate.toMillis();
        case 'old':    return a.oldestDueDate.toMillis() - b.oldestDueDate.toMillis();
        case 'name':   return a.member.name.localeCompare(b.member.name);
      }
    });
  });

  readonly year = new Date().getFullYear();
  payFor = signal<string | null>(null);
  payEntry = computed(() => this.debtors().find((d) => d.member.id === this.payFor()) ?? null);

  firstName = computed(() => (this.auth.currentUser()?.displayName ?? '').trim().split(/\s+/)[0]);

  greeting = computed(() => {
    const h = new Date().getHours();
    return this.i18n.t(h < 12 ? 'dashboard.greetMorning' : h < 20 ? 'dashboard.greetAfternoon' : 'dashboard.greetEvening');
  });

  today = computed(() =>
    new Date().toLocaleDateString(this.i18n.lang() === 'pt' ? 'pt-PT' : 'en-GB', {
      weekday: 'long', day: 'numeric', month: 'long',
    })
  );

  /** This year's dues across current members: how much has been collected so far. */
  yearOverview = computed(() => {
    const ids = new Set(this.members().map((m) => m.id));
    const dues = this.dues().filter((d) => ids.has(d.memberId) && getDueYear(d) === this.year);
    const total = dues.reduce((s, d) => s + d.amount, 0);
    const paid = dues.filter((d) => d.paid).reduce((s, d) => s + d.amount, 0);
    return { total, paid, pct: total ? Math.round((paid / total) * 100) : 0 };
  });

  call(m: Member) { return telHref(m.phone); }
  mail(m: Member) { return mailHref(m.email); }

  /** Whole euros when there are no cents: short enough for the narrow stat tile. */
  formatCompact(amount: number): string {
    return amount.toLocaleString('pt-PT', {
      style: 'currency', currency: 'EUR', maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    });
  }

  formatCurrency(amount: number): string {
    return amount.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
  }
}
