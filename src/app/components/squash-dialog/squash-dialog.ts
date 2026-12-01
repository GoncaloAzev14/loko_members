import { Component, inject, output, signal, OnInit, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Due, Member } from '../../models/models';
import { I18nService } from '../../services/i18n.service';
import { MemberService } from '../../services/member.service';
import { DuesService } from '../../services/dues.service';
import { MemberBackupService } from '../../services/member-backup.service';
import { ToastService } from '../../services/toast.service';
import {
  MemberSquashService,
  SquashPlan,
  SquashResult,
  SquashConflictError,
  SquashTooLargeError,
} from '../../services/member-squash.service';

@Component({
  selector: 'app-squash-dialog',
  templateUrl: './squash-dialog.html',
  styleUrl: './squash-dialog.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class SquashDialogComponent implements OnInit {
  i18n = inject(I18nService);
  private memberService = inject(MemberService);
  private duesService = inject(DuesService);
  private backupService = inject(MemberBackupService);
  private toast = inject(ToastService);
  private squashService = inject(MemberSquashService);

  closed = output<void>();

  private members = toSignal(this.memberService.getAll(), { initialValue: [] as Member[] });
  private dues = toSignal(this.duesService.getAll(), { initialValue: [] as Due[] });

  squashPlan = signal<SquashPlan | null>(null);
  squashLoading = signal(false);
  squashRunning = signal(false);
  /** 'backup' while the safety copy is being saved, then 'squash'. */
  squashPhase = signal<'backup' | 'squash'>('backup');
  squashError = signal('');
  squashResult = signal<SquashResult | null>(null);

  async ngOnInit() {
    this.squashLoading.set(true);
    try {
      this.squashPlan.set(await this.squashService.preview());
    } catch (err) {
      this.squashError.set(this.squashErrorMessage(err));
    } finally {
      this.squashLoading.set(false);
    }
  }

  get squashHasChanges(): boolean {
    const p = this.squashPlan();
    return !!p && p.toDelete.length + p.renumbers.length > 0;
  }

  close() {
    if (this.squashRunning()) return;
    this.closed.emit();
  }

  async confirmSquash() {
    const plan = this.squashPlan();
    if (!plan || !this.squashHasChanges || plan.tooLarge) return;

    this.squashRunning.set(true);
    this.squashError.set('');
    try {
      // Safety net: a full copy is stored first; if that fails nothing is touched.
      this.squashPhase.set('backup');
      const count = await this.backupService.create(this.members(), this.dues());
      this.toast.show(this.i18n.t('backup.saved', { count: '' + count }));

      this.squashPhase.set('squash');
      this.squashResult.set(await this.squashService.execute(plan));
      this.squashPlan.set(null);
    } catch (err) {
      console.error('[SquashDialog] squash failed:', err);
      this.squashError.set(
        this.squashPhase() === 'backup' ? this.i18n.t('backup.error') : this.squashErrorMessage(err)
      );
    } finally {
      this.squashRunning.set(false);
    }
  }

  private squashErrorMessage(err: unknown): string {
    if (err instanceof SquashConflictError) return this.i18n.t('squash.errorConflict');
    if (err instanceof SquashTooLargeError) return this.i18n.t('squash.errorTooLarge');
    if (err && typeof err === 'object' && 'code' in err) {
      const code = (err as { code: string }).code;
      if (code === 'permission-denied') return this.i18n.t('error.permissionDenied');
      if (code === 'unavailable' || code === 'network-request-failed') return this.i18n.t('error.offline');
      return `${this.i18n.t('squash.errorGeneric')} [${code}]`;
    }
    return this.i18n.t('squash.errorGeneric');
  }
}
