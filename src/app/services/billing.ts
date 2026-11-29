import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';

export type SubscriptionStatus = 'none' | 'pending' | 'active' | 'trialing' | 'past_due'
  | 'canceled' | 'unpaid' | 'incomplete' | 'incomplete_expired' | 'paused';

export interface Establishment {
  id: number;
  name: string;
}

export interface BillingStatus {
  configured: boolean;
  testMode: boolean;
  amount: number;
  currency: string;
  interval: string;
  establishment: Establishment | null;
  status: SubscriptionStatus;
  confirmed: boolean;
  cancelAtPeriodEnd: boolean;
}

// The browser never collects payment details or receives a Stripe secret key.
export const CHECKOUT_REDIRECT = new InjectionToken<(url: string) => void>('Checkout redirect', {
  providedIn: 'root',
  factory: () => (url: string) => window.location.assign(url)
});

@Injectable({ providedIn: 'root' })
export class Billing {
  private readonly apiUrl = 'http://localhost:8080/api/v1/billing';

  constructor(private readonly http: HttpClient) {}

  status(): Observable<BillingStatus> {
    return this.http.get<BillingStatus>(`${this.apiUrl}/subscription`, this.options());
  }

  createEstablishment(name: string): Observable<Establishment> {
    return this.http.post<Establishment>(`${this.apiUrl}/establishment`, { name }, this.options());
  }

  checkout(): Observable<{ url: string }> {
    // Amount, currency, recurrence and return URLs are chosen by the server.
    return this.http.post<{ url: string }>(`${this.apiUrl}/checkout`, {}, this.options());
  }

  private options() {
    return {
      headers: new HttpHeaders({ Authorization: `Bearer ${localStorage.getItem('token') ?? ''}` }),
      timeout: 15_000
    };
  }
}
