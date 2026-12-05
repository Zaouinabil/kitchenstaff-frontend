import 'zone.js';
import { provideZoneChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { createTestStorage } from '../../testing/local-storage';
import { routes } from '../app.routes';
import { adminGuard } from './admin.guard';

describe('Employee route protection', () => {
  let router: Router;

  beforeEach(() => {
    vi.stubGlobal('localStorage', createTestStorage());
    TestBed.configureTestingModule({ providers: [provideZoneChangeDetection(), provideRouter(routes)] });
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([null, 'CHEF', 'COMMIS', 'unknown'])('redirects %s away from the real employee route', async (role) => {
    if (role !== null) {
      localStorage.setItem('token', 'test-token');
      localStorage.setItem('userRole', role);
    }
    await router.navigateByUrl('/employees');
    expect(router.url).toBe('/tasks');
  });

  it('requires a JWT even when an ADMIN role remains in storage', async () => {
    localStorage.setItem('userRole', 'ADMIN');
    await router.navigateByUrl('/employees');
    expect(router.url).toBe('/tasks');
  });

  it('allows an authenticated ADMIN and attaches the guard to the route', async () => {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('userRole', 'ADMIN');
    expect(routes.find((route) => route.path === 'employees')?.canActivate).toContain(adminGuard);
    await router.navigateByUrl('/employees');
    expect(router.url).toBe('/employees');
  });
});
