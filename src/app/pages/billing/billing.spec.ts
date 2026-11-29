import 'zone.js';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgZone, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute } from '@angular/router';
import { createTestStorage } from '../../../testing/local-storage';
import { BillingPage } from './billing';
import { BillingStatus, CHECKOUT_REDIRECT } from '../../services/billing';
import { LanguageService } from '../../i18n/language.service';

const apiUrl = 'http://localhost:8080/api/v1/billing';
const pending: BillingStatus = {
  configured: true, testMode: true, amount: 1990, currency: 'EUR', interval: 'month',
  establishment: { id: 1, name: 'La Table du Marché' }, status: 'pending', confirmed: false,
  cancelAtPeriodEnd: false
};

describe('BillingPage', () => {
  let fixture: ComponentFixture<BillingPage>;
  let http: HttpTestingController;
  let zone: NgZone;
  let redirect: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal('localStorage', createTestStorage());
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('userRole', 'ADMIN');
    redirect = vi.fn();
  });

  afterEach(() => {
    fixture?.destroy();
    http?.verify();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function render(returnMode?: 'success' | 'cancel') {
    await TestBed.configureTestingModule({
      imports: [BillingPage],
      providers: [
        provideZoneChangeDetection(), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { checkoutReturn: returnMode } } } },
        { provide: CHECKOUT_REDIRECT, useValue: redirect }
      ]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    zone = TestBed.inject(NgZone);
    fixture = TestBed.createComponent(BillingPage);
    fixture.autoDetectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  function flushStatus(status: BillingStatus) {
    const request = http.expectOne(`${apiUrl}/subscription`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    zone.run(() => request.flush(status));
  }

  it('registers an establishment and requests a server-priced Checkout session', async () => {
    await render();
    flushStatus({ ...pending, status: 'none', establishment: null });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.price')?.textContent).toContain('19,90');
    expect(element.querySelector('.test-notice')?.textContent).toContain('Aucun argent réel');

    zone.run(() => {
      const input = element.querySelector<HTMLInputElement>('#establishment-name')!;
      input.value = '  La Table du Marché  ';
      input.dispatchEvent(new Event('input'));
    });
    await fixture.whenStable();
    zone.run(() => element.querySelector<HTMLButtonElement>('form button')!.click());
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const create = http.expectOne(`${apiUrl}/establishment`);
    expect(create.request.body).toEqual({ name: 'La Table du Marché' });
    zone.run(() => create.flush(pending.establishment));
    flushStatus({ ...pending, status: 'none' });
    await fixture.whenStable();

    zone.run(() => {
      element.querySelector<HTMLButtonElement>('.subscribe-button')!.click();
      fixture.componentInstance.subscribe(); // An immediate second click must not duplicate the request.
    });
    const checkout = http.expectOne(`${apiUrl}/checkout`);
    expect(checkout.request.body).toEqual({});
    expect(checkout.request.method).toBe('POST');
    expect(checkout.request.headers.get('Authorization')).toBe('Bearer test-token');
    expect(checkout.request.timeout).toBe(15_000);
    zone.run(() => checkout.flush({ url: 'https://checkout.stripe.com/c/pay/cs_test_example' }));
    await fixture.whenStable();
    expect(redirect).toHaveBeenCalledExactlyOnceWith('https://checkout.stripe.com/c/pay/cs_test_example');
    expect(element.querySelector('.confirmation-message')).toBeNull();
  });

  it('does not infer success from the return route or an unconfirmed active status', async () => {
    await render('success');
    flushStatus({ ...pending, status: 'active', confirmed: false });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.subscription-status')?.textContent).toContain('Confirmation en attente');
    expect(element.querySelector('.confirmation-message')).toBeNull();
    expect(element.querySelector('.return-notice')?.textContent).toContain('Nous attendons la confirmation');
    expect(redirect).not.toHaveBeenCalled();
  });

  it('shows confirmation only when the backend confirms the active subscription', async () => {
    await render('success');
    flushStatus({ ...pending, status: 'active', confirmed: true });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.subscription-status')?.textContent).toBe('Abonnement actif');
    expect(element.querySelector('.confirmation-message')).not.toBeNull();
    expect(element.querySelector('.return-notice')).toBeNull();
    expect(element.querySelector('.subscribe-button')).toBeNull();
  });

  it('treats a cancelled Checkout return as a notice, without cancelling an existing subscription', async () => {
    await render('cancel');
    flushStatus({ ...pending, status: 'active', confirmed: true });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.return-notice')?.textContent).toContain('Paiement interrompu');
    expect(element.querySelector('.subscription-status')?.textContent).toBe('Abonnement actif');
    http.expectNone((request) => request.method !== 'GET');
  });

  it.each(['CHEF', 'COMMIS'])('does not call billing endpoints for role %s', async (role) => {
    localStorage.setItem('userRole', role);
    await render();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.access-notice')?.textContent).toContain('Seul un administrateur');
    expect(element.querySelector('.subscribe-button')).toBeNull();
    http.expectNone((request) => request.url.startsWith(apiUrl));
  });

  it('keeps the offer unavailable when Stripe test configuration is missing', async () => {
    await render();
    flushStatus({ ...pending, configured: false });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector<HTMLButtonElement>('.subscribe-button')?.disabled).toBe(true);
    expect(element.querySelector('.configuration-notice')).not.toBeNull();
  });

  it.each(['past_due', 'unpaid', 'paused', 'trialing'] as const)(
    'does not offer another Checkout for an existing %s subscription', async (status) => {
      await render();
      flushStatus({ ...pending, status });
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('.subscribe-button')).toBeNull();
      expect(element.querySelector('.refresh-button')).not.toBeNull();
      zone.run(() => fixture.componentInstance.subscribe());
      http.expectNone(`${apiUrl}/checkout`);
    }
  );

  it('allows an incomplete payment to resume through the existing Checkout endpoint', async () => {
    await render();
    flushStatus({ ...pending, status: 'incomplete' });
    await fixture.whenStable();
    const button = fixture.nativeElement.querySelector('.subscribe-button') as HTMLButtonElement;
    expect(button.textContent).toContain('Reprendre le paiement de test');
    expect(button.disabled).toBe(false);
    zone.run(() => button.click());
    const checkout = http.expectOne(`${apiUrl}/checkout`);
    expect(checkout.request.body).toEqual({});
    zone.run(() => checkout.flush({ url: 'https://checkout.stripe.com/c/pay/cs_test_existing' }));
    expect(redirect).toHaveBeenCalledExactlyOnceWith('https://checkout.stripe.com/c/pay/cs_test_existing');
  });

  it('refuses a non-test response and an unexpected Checkout host', async () => {
    await render();
    flushStatus({ ...pending, testMode: false });
    await fixture.whenStable();
    expect(fixture.componentInstance.canSubscribe).toBe(false);
    expect(fixture.nativeElement.querySelector('.error')?.textContent).toContain('seul le mode test');

    zone.run(() => fixture.componentInstance.refreshStatus());
    flushStatus(pending);
    zone.run(() => fixture.componentInstance.subscribe());
    zone.run(() => http.expectOne(`${apiUrl}/checkout`).flush({ url: 'https://checkout.stripe.com.example.test/pay' }));
    await fixture.whenStable();
    expect(redirect).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.error')?.textContent).toContain('adresse de paiement reçue est invalide');
  });

  it('translates expired-session errors already on screen in French, English and Dutch', async () => {
    await render();
    zone.run(() => http.expectOne(`${apiUrl}/subscription`).flush({}, { status: 401, statusText: 'Unauthorized' }));
    await fixture.whenStable();
    const language = TestBed.inject(LanguageService);
    for (const [locale, phrase] of [['fr', 'session a expiré'], ['en', 'session has expired'], ['nl', 'sessie is verlopen']]) {
      zone.run(() => language.setLanguage(locale));
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelector('.error')?.textContent).toContain(phrase);
    }
    expect(fixture.nativeElement.querySelector('.confirmation-message')).toBeNull();
  });

  it('bounds automatic confirmation checks and leaves an unconfirmed payment pending', async () => {
    await render('success');
    vi.useFakeTimers();
    flushStatus(pending);
    for (let index = 0; index < 11; index += 1) {
      await vi.advanceTimersByTimeAsync(2500);
      flushStatus(pending);
    }
    await vi.advanceTimersByTimeAsync(5000);
    http.expectNone(`${apiUrl}/subscription`);
    expect(fixture.componentInstance.confirmed).toBe(false);
    expect(fixture.componentInstance.statusKey).toBe('billing.status.pending');
  });
});
