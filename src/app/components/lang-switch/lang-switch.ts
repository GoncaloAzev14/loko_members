import { Component, inject } from '@angular/core';
import { I18nService } from '../../services/i18n.service';

@Component({
  selector: 'app-lang-switch',
  template: `
    <div class="segmented lang" role="group" [attr.aria-label]="i18n.t('settings.language')">
      <button [class.active]="i18n.lang() === 'pt'" (click)="i18n.setLang('pt')">Português</button>
      <button [class.active]="i18n.lang() === 'en'" (click)="i18n.setLang('en')">English</button>
    </div>
  `,
  styles: [':host { display: block; } .lang { max-width: 18rem; margin: 0 auto; } .lang button { min-height: 34px; font-size: 0.8125rem; }'],
})
export class LangSwitchComponent {
  i18n = inject(I18nService);
}
