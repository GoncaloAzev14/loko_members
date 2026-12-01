import { Component, inject, signal, computed, OnInit, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { LangSwitchComponent } from '../../components/lang-switch/lang-switch';
import { BackupsDialogComponent } from '../../components/backups-dialog/backups-dialog';
import { SquashDialogComponent } from '../../components/squash-dialog/squash-dialog';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { ClubService } from '../../services/club.service';
import { AuthService } from '../../services/auth.service';
import { Manager, Member } from '../../models/models';
import { I18nService } from '../../services/i18n.service';
import { MemberService } from '../../services/member.service';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, SquashDialogComponent, BackupsDialogComponent, LangSwitchComponent],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class SettingsComponent implements OnInit {
  clubService = inject(ClubService);
  auth = inject(AuthService);
  i18n = inject(I18nService);
  private router = inject(Router);
  private memberService = inject(MemberService);

  private members = toSignal(this.memberService.getAll(), { initialValue: [] as Member[] });
  showSquash = signal(false);
  showBackups = signal(false);

  managers = signal<Manager[]>([]);
  editingName = signal(false);
  newClubName = '';
  savingName = signal(false);

  confirmRemoveUid = signal<string | null>(null);
  confirmPromoteUid = signal<string | null>(null);
  codeVisible = signal(false);
  regenerating = signal(false);
  codeCopied = signal(false);

  async ngOnInit() {
    this.managers.set(await this.clubService.getManagers());
  }

  get isAdmin(): boolean {
    return this.clubService.isAdmin;
  }

  startEditName() {
    this.newClubName = this.clubService.club()?.name ?? '';
    this.editingName.set(true);
  }

  async saveName() {
    if (!this.newClubName.trim()) return;
    this.savingName.set(true);
    try {
      await this.clubService.updateClubName(this.newClubName.trim());
      this.editingName.set(false);
    } finally {
      this.savingName.set(false);
    }
  }

  async regenerateCode() {
    this.regenerating.set(true);
    try {
      await this.clubService.regenerateInviteCode();
    } finally {
      this.regenerating.set(false);
    }
  }

  async removeManager(uid: string) {
    await this.clubService.removeManager(uid);
    this.managers.set(await this.clubService.getManagers());
    this.confirmRemoveUid.set(null);
  }

  async promoteToAdmin(uid: string) {
    await this.clubService.promoteToAdmin(uid);
    this.managers.set(await this.clubService.getManagers());
    this.confirmPromoteUid.set(null);
  }

  copyCode() {
    const code = this.clubService.club()?.inviteCode;
    if (!code) return;
    navigator.clipboard.writeText(code);
    this.codeCopied.set(true);
    setTimeout(() => this.codeCopied.set(false), 1500);
  }

  openAudit() {
    this.router.navigate(['/audit']);
  }

  inactiveCount = computed(() => this.members().filter((m) => !m.active && m.memberNumber != null).length);

  /** Cheap client-side check so the Settings button only shows when a squash would actually change something. */
  canSquash = computed(() => {
    const numbered = this.members().filter((m) => m.memberNumber != null);
    if (numbered.some((m) => !m.active)) return true;
    const active = numbered.filter((m) => m.active).sort((a, b) => a.memberNumber! - b.memberNumber!);
    return active.some((m, i) => m.memberNumber !== i + 1);
  });
}
