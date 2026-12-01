import { Component, computed, inject, input, output, signal, OnInit, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { Due, Member } from '../../models/models';
import { DuesService } from '../../services/dues.service';
import { I18nService } from '../../services/i18n.service';

/** Bottom sheet to mark a member's unpaid dues as paid, with one checkbox per due. */
@Component({
  selector: 'app-pay-dialog',
  templateUrl: './pay-dialog.html',
  styleUrl: './pay-dialog.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PayDialogComponent implements OnInit {
  i18n = inject(I18nService);
  private duesService = inject(DuesService);

  member = input.required<Member>();
  /** Only unpaid dues. */
  dues = input.required<Due[]>();
  closed = output<void>();

  selected = signal<ReadonlySet<string>>(new Set());
  saving = signal(false);
  error = signal('');

  total = computed(() =>
    this.dues().filter((d) => this.selected().has(d.id)).reduce((sum, d) => sum + d.amount, 0),
  );

  ngOnInit() {
    this.selected.set(new Set(this.dues().map((d) => d.id)));
  }

  toggle(id: string) {
    this.selected.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  date(due: Due): string {
    return due.dueDate.toDate().toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  currency(amount: number): string {
    return amount.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
  }

  async confirm() {
    this.saving.set(true);
    this.error.set('');
    try {
      for (const id of this.selected()) await this.duesService.markPaid(id);
      this.closed.emit();
    } catch (err) {
      console.error('[PayDialog] markPaid failed:', err);
      this.error.set(this.i18n.t('pay.error'));
    } finally {
      this.saving.set(false);
    }
  }

  close() {
    if (!this.saving()) this.closed.emit();
  }
}
