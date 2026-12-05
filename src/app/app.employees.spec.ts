import 'zone.js';
import { NgZone, provideZoneChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { createTestStorage } from '../testing/local-storage';
import { App } from './app';
import { routes } from './app.routes';
import { LanguageService } from './i18n/language.service';

describe('Employee navigation', () => {
  let http: HttpTestingController;
  let router: Router;
  let zone: NgZone;
  let fixture: ComponentFixture<App>;
  const api = 'http://localhost:8080/api/v1';

  beforeEach(async () => {
    vi.stubGlobal('localStorage', createTestStorage());
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideZoneChangeDetection(), provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    zone = TestBed.inject(NgZone);
  });

  afterEach(() => {
    fixture?.destroy();
    http.verify();
    vi.unstubAllGlobals();
  });

  function setSession(role: string) {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('userRole', role);
    localStorage.setItem('userName', 'Test User');
    localStorage.setItem('userEmail', 'user@example.test');
  }

  async function render() {
    fixture = TestBed.createComponent(App);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function flushTasks(role: string) {
    zone.run(() => {
      http.expectOne((request) => request.url === `${api}/tasks`).flush([]);
      if (role === 'CHEF' || role === 'ADMIN') {
        http.expectOne(`${api}/items`).flush([]);
        http.expectOne(`${api}/users/assignable`).flush([]);
      }
    });
  }

  it.each([null, 'CHEF', 'COMMIS'])('hides the employee link and prevents user-list requests for %s', async (role) => {
    if (role) setSession(role);
    await router.navigateByUrl('/employees');
    const element = await render();
    if (role) flushTasks(role);
    await fixture.whenStable();
    expect(router.url).toBe('/tasks');
    expect(element.querySelector('a[href="/employees"]')).toBeNull();
    expect(element.querySelector('app-employees')).toBeNull();
    http.expectNone(`${api}/users`);
  });

  it('shows the ADMIN link in every language and opens the protected page', async () => {
    setSession('ADMIN');
    await router.navigateByUrl('/employees');
    const element = await render();
    zone.run(() => http.expectOne(`${api}/users`).flush([]));
    await fixture.whenStable();
    expect(element.querySelector('app-employees')).not.toBeNull();
    const language = TestBed.inject(LanguageService);
    for (const locale of ['fr', 'en', 'nl'] as const) {
      language.setLanguage(locale);
      await fixture.whenStable();
      expect(element.querySelector('a[href="/employees"]')?.textContent?.trim())
        .toBe(language.t('employees.nav'));
    }
  });

  it('leaves the employee route on logout before another account can sign in', async () => {
    setSession('ADMIN');
    await router.navigateByUrl('/employees');
    const element = await render();
    zone.run(() => http.expectOne(`${api}/users`).flush([]));
    await fixture.whenStable();

    zone.run(() => element.querySelector<HTMLButtonElement>('.logout-button')!.click());
    await fixture.whenStable();
    expect(router.url).toBe('/tasks');
    expect(element.querySelector('app-employees')).toBeNull();
    expect(element.querySelector('a[href="/employees"]')).toBeNull();

    zone.run(() => {
      setSession('COMMIS');
      window.dispatchEvent(new Event('auth-changed'));
    });
    await fixture.whenStable();
    flushTasks('COMMIS');
    await fixture.whenStable();
    expect(element.querySelector('app-tasks')).not.toBeNull();
    expect(element.querySelector('a[href="/employees"]')).toBeNull();
    http.expectNone(`${api}/users`);
  });
});
