import { ChangeDetectionStrategy, Component, Inject, NgZone, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { finalize, Subscription } from 'rxjs';
import { Billing, BillingStatus, CHECKOUT_REDIRECT, SubscriptionStatus } from '../../services/billing';
import { LanguageService } from '../../i18n/language.service';
import { BillingTranslationKey } from '../../i18n/billing.translations';

const STATUS_KEYS: Record<SubscriptionStatus, BillingTranslationKey> = {
  none: 'billing.status.none', pending: 'billing.status.pending', active: 'billing.status.active',
  trialing: 'billing.status.trialing', past_due: 'billing.status.past_due', canceled: 'billing.status.canceled',
  unpaid: 'billing.status.unpaid', incomplete: 'billing.status.incomplete',
  incomplete_expired: 'billing.status.incomplete_expired', paused: 'billing.status.paused'
};

@Component({
  selector: 'app-billing',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule],
  templateUrl: './billing.html',
  styleUrl: './billing.css'
})
export class BillingPage implements OnInit, OnDestroy {
  readonly returnMode: 'success' | 'cancel' | undefined;
  readonly loggedIn = !!localStorage.getItem('token');
  readonly isAdmin = localStorage.getItem('userRole')?.toUpperCase() === 'ADMIN';
  subscription: BillingStatus | null = null;
  establishmentName = '';
  loading = false;
  saving = false;
  redirecting = false;
  errorKey: BillingTranslationKey | '' = '';
  private readonly requests = new Subscription();
  private statusRequest?: Subscription;
  private pollTimer?: ReturnType<typeof setTimeout>;
  private pollsRemaining = 0;

  constructor(
    private readonly billing: Billing,
    route: ActivatedRoute,
    public readonly i18n: LanguageService,
    private readonly zone: NgZone,
    @Inject(CHECKOUT_REDIRECT) private readonly redirect: (url: string) => void
  ) {
    this.returnMode = route.snapshot.data['checkoutReturn'];
  }

  get confirmed(): boolean {
    return this.subscription?.confirmed === true
      && (this.subscription.status === 'active' || this.subscription.status === 'trialing');
  }

  get statusKey(): BillingTranslationKey {
    if (!this.subscription) return 'billing.status.none';
    if (['active', 'trialing'].includes(this.subscription.status) && !this.confirmed) {
      return 'billing.status.pending';
    }
    return STATUS_KEYS[this.subscription.status] ?? 'billing.status.pending';
  }

  get canSubscribe(): boolean {
    return this.loggedIn && this.isAdmin && this.checkoutAvailableForStatus
      && !!this.subscription?.configured && this.subscription.testMode === true
      && !!this.subscription.establishment && !this.confirmed && !this.loading && !this.saving && !this.redirecting;
  }

  get checkoutAvailableForStatus(): boolean {
    return ['none', 'pending', 'incomplete', 'canceled', 'incomplete_expired']
      .includes(this.subscription?.status ?? '');
  }

  ngOnInit(): void {
    if (this.loggedIn && this.isAdmin) this.refreshStatus();
  }

  ngOnDestroy(): void {
    clearTimeout(this.pollTimer);
    this.statusRequest?.unsubscribe();
    this.requests.unsubscribe();
  }

  refreshStatus(): void {
    clearTimeout(this.pollTimer);
    this.pollsRemaining = this.returnMode === 'success' ? 11 : 0;
    this.loadStatus();
  }

  saveEstablishment(): void {
    if (!this.isAdmin || this.saving || this.subscription?.establishment) return;
    const name = this.establishmentName.trim();
    if (!name || name.length > 120) {
      this.errorKey = 'billing.establishment.invalid';
      return;
    }
    this.saving = true;
    this.errorKey = '';
    this.requests.add(this.billing.createEstablishment(name)
      .pipe(finalize(() => { this.saving = false; }))
      .subscribe({
        next: () => this.refreshStatus(),
        error: (error) => { this.errorKey = this.errorFor(error, 'billing.error.establishment'); }
      }));
  }

  subscribe(): void {
    if (!this.canSubscribe) return;
    this.redirecting = true;
    this.errorKey = '';
    this.requests.add(this.billing.checkout()
      .pipe(finalize(() => { this.redirecting = false; }))
      .subscribe({
        next: ({ url }) => {
          try {
            const destination = new URL(url);
            if (destination.protocol !== 'https:' || destination.hostname !== 'checkout.stripe.com'
                || destination.username || destination.password || destination.port) {
              this.errorKey = 'billing.error.redirect';
              return;
            }
            this.redirect(destination.href);
          } catch {
            this.errorKey = 'billing.error.redirect';
          }
        },
        error: (error) => { this.errorKey = this.errorFor(error, 'billing.error.checkout'); }
      }));
  }

  private loadStatus(): void {
    if (!this.loggedIn || !this.isAdmin) return;
    this.statusRequest?.unsubscribe();
    this.loading = true;
    this.errorKey = '';
    this.statusRequest = this.billing.status()
      .pipe(finalize(() => { this.loading = false; }))
      .subscribe({
        next: (status) => {
          this.subscription = status;
          if (status.testMode !== true) {
            this.errorKey = 'billing.error.testMode';
            return;
          }
          if (this.returnMode === 'success' && !this.confirmed && this.pollsRemaining > 0) {
            this.pollsRemaining -= 1;
            this.zone.runOutsideAngular(() => {
              this.pollTimer = setTimeout(() => this.zone.run(() => this.loadStatus()), 2500);
            });
          }
        },
        error: (error) => {
          this.subscription = null;
          this.errorKey = this.errorFor(error, 'billing.error.status');
        }
      });
  }

  private errorFor(error: { status?: number }, fallback: BillingTranslationKey): BillingTranslationKey {
    if (error.status === 401) return 'billing.error.session';
    if (error.status === 403) return 'billing.error.forbidden';
    if (error.status === 409) return 'billing.error.conflict';
    if (error.status === 503) return 'billing.unavailable';
    return fallback;
  }
}
