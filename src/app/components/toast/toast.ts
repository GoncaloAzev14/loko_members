import { Component, inject, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-toast',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <div class="toasts" aria-live="polite">
      @for (t of toastService.toasts(); track t.id) {
        <button class="toast" [class]="'toast toast--' + t.kind" (click)="toastService.dismiss(t.id)">
          <ion-icon [name]="t.kind === 'error' ? 'alert-circle' : t.kind === 'info' ? 'information-circle' : 'checkmark-circle'"></ion-icon>
          <span>{{ t.message }}</span>
        </button>
      }
    </div>
  `,
  styles: [`
    .toasts {
      position: fixed;
      top: calc(var(--safe-top) + 0.75rem);
      left: 0;
      right: 0;
      z-index: 500;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      padding: 0 1rem;
      pointer-events: none;
    }

    .toast {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      max-width: 28rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg-elevated);
      box-shadow: 0 10px 32px rgba(0, 0, 0, 0.5);
      color: var(--text-primary);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      text-align: left;
      pointer-events: auto;
      animation: toast-in 0.3s cubic-bezier(0.34, 1.3, 0.64, 1);

      ion-icon { font-size: 1.25rem; flex-shrink: 0; }
      &--success ion-icon { color: var(--success); }
      &--error ion-icon { color: var(--danger); }
      &--info ion-icon { color: var(--primary); }
    }

    @keyframes toast-in {
      from { opacity: 0; transform: translateY(-1rem) scale(0.96); }
    }
  `],
})
export class ToastComponent {
  toastService = inject(ToastService);
}
