import { createTestStorage } from '../../../testing/local-storage';
import 'zone.js';
import { NgZone, provideZoneChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { EmployeesPage } from './employees';
import { LanguageService } from '../../i18n/language.service';
import { EmployeeRole, User } from '../../services/users';

const api = 'http://localhost:8080/api/v1/users';
const administrator: User = {
  id: 1, name: 'Direction', email: 'direction@example.test', role: 'ADMIN', active: true
};
const chef: User = {
  id: 2, name: 'Alice Martin', email: 'alice@example.test', role: 'CHEF', active: true
};
const commis: User = {
  id: 3, name: 'Benoît Dupont', email: 'benoit@example.test', role: 'COMMIS', active: false
};

describe('EmployeesPage', () => {
  let component: EmployeesPage;
  let fixture: ComponentFixture<EmployeesPage>;
  let http: HttpTestingController;
  let zone: NgZone;

  beforeEach(async () => {
    vi.stubGlobal('localStorage', createTestStorage());
    localStorage.setItem('token', 'admin-test-token');
    localStorage.setItem('userRole', 'ADMIN');
    await TestBed.configureTestingModule({
      imports: [EmployeesPage],
      providers: [provideZoneChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    zone = TestBed.inject(NgZone);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  function createPage(): void {
    fixture = TestBed.createComponent(EmployeesPage);
    component = fixture.componentInstance;
    fixture.autoDetectChanges();
  }

  async function render(): Promise<void> {
    zone.run(() => fixture.detectChanges());
    await fixture.whenStable();
  }

  async function loadPage(users: User[] = [administrator, chef, commis]): Promise<void> {
    createPage();
    const request = http.expectOne(api);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer admin-test-token');
    zone.run(() => request.flush(users.map((user) => ({ ...user }))));
    await render();
  }

  function fillCreation(password = crypto.randomUUID()): string {
    component.openCreateForm();
    component.form = {
      name: '  Chloé Petit  ', email: '  chloe@example.test  ', password, role: 'COMMIS'
    };
    return password;
  }

  it('loads names, emails, roles and statuses without displaying a password field', async () => {
    await loadPage();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.employee-card')).toHaveLength(3);
    expect(element.textContent).toContain(chef.name);
    expect(element.textContent).toContain(chef.email);
    expect(element.textContent).toContain(commis.name);
    expect(element.textContent).toContain('Chef de cuisine');
    expect(element.querySelector('#employee-password')).toBeNull();
    expect(element.querySelector('.employee-form')).toBeNull();
  });

  it.each(['CHEF', 'COMMIS', ''])('does not request users or offer creation for role %s', async (role) => {
    localStorage.setItem('userRole', role);
    createPage();
    await render();
    zone.run(() => {
      component.openCreateForm();
      component.loadUsers();
    });
    http.expectNone(api);
    expect(component.formMode).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('.employee-form')).toBeNull();
  });

  it('does not request users when an ADMIN has no token', async () => {
    localStorage.removeItem('token');
    createPage();
    await render();
    http.expectNone(api);
    expect(component.users).toEqual([]);
    expect(component.errorMessage).not.toBe('');
  });

  it('combines case-insensitive name or email search with the role filter', async () => {
    await loadPage();
    zone.run(() => { component.searchQuery = '  ALICE  '; });
    await render();
    expect(component.filteredUsers.map((user) => user.id)).toEqual([chef.id]);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.employee-card')).toHaveLength(1);

    zone.run(() => {
      component.searchQuery = 'EXAMPLE.TEST';
      component.selectedRole = 'COMMIS';
    });
    await render();
    expect(component.filteredUsers.map((user) => user.id)).toEqual([commis.id]);
    zone.run(() => { component.searchQuery = 'alice'; });
    await render();
    expect(component.filteredUsers).toEqual([]);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.employee-card')).toHaveLength(0);
    http.expectNone(api);
  });

  it('creates an employee once, clears the initial password and translates the success message', async () => {
    await loadPage();
    const password = zone.run(() => fillCreation());
    await render();
    const element = fixture.nativeElement as HTMLElement;
    const passwordField = element.querySelector<HTMLInputElement>('#employee-password')!;
    expect(passwordField.type).toBe('password');
    expect(passwordField.autocomplete).toBe('new-password');
    expect(Array.from(element.querySelector<HTMLSelectElement>('#employee-role')!.options)
      .map((option) => option.value)).not.toContain('ADMIN');

    zone.run(() => {
      element.querySelector<HTMLFormElement>('.employee-form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      component.submitForm();
    });
    const request = http.expectOne(api);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      name: 'Chloé Petit', email: 'chloe@example.test', password, role: 'COMMIS'
    });
    expect(component.form.password).toBe('');
    expect(component.saving).toBe(true);
    const created: User = {
      id: 4, name: 'Chloé Petit', email: 'chloe@example.test', role: 'COMMIS', active: true
    };
    zone.run(() => request.flush(created, { status: 201, statusText: 'Created' }));
    await render();
    expect(component.formMode).toBeNull();
    expect(component.users).toContainEqual(created);
    expect(JSON.stringify(component.users)).not.toContain(password);
    expect(element.textContent).not.toContain(password);
    expect(JSON.stringify(Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.getItem(localStorage.key(index)!)))).not.toContain(password);
    expect(element.querySelector('.success-message')?.textContent?.trim()).toBe(component.successMessage);
    expect(component.successMessage).toBe('Le compte employé a été créé.');
    TestBed.inject(LanguageService).setLanguage('en');
    await render();
    expect(component.successMessage).toBe('The employee account has been created.');
    expect(element.querySelector('.success-message')?.textContent?.trim()).toBe(component.successMessage);
    TestBed.inject(LanguageService).setLanguage('nl');
    await render();
    expect(component.successMessage).toBe('Het medewerkersaccount is aangemaakt.');
    expect(element.querySelector('.success-message')?.textContent?.trim()).toBe(component.successMessage);
  });

  it('rejects invalid required fields and a duplicate email without sending a request', async () => {
    await loadPage();
    zone.run(() => {
      component.openCreateForm();
      component.submitForm();
    });
    expect(component.fieldErrors['name']).toBeTruthy();
    expect(component.fieldErrors['email']).toBeTruthy();
    expect(component.fieldErrors['password']).toBeTruthy();
    zone.run(() => {
      fillCreation();
      component.form.email = ' ALICE@EXAMPLE.TEST ';
      component.submitForm();
    });
    expect(component.fieldErrors['email']).toBeTruthy();
    http.expectNone(api);
  });

  it('retranslates validation errors that are already displayed', async () => {
    await loadPage();
    zone.run(() => {
      component.openCreateForm();
      component.submitForm();
    });
    TestBed.inject(LanguageService).setLanguage('en');
    await render();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Enter a name between 1 and 100 characters.');
    expect(element.textContent).toContain('Please correct the errors in the form.');
    TestBed.inject(LanguageService).setLanguage('nl');
    await render();
    expect(element.textContent).toContain('Voer een naam van 1 tot 100 tekens in.');
    expect(element.textContent).toContain('Corrigeer de fouten in het formulier.');
    http.expectNone(api);
  });

  it('enforces backend field lengths, email syntax and employee-only roles', async () => {
    await loadPage();
    zone.run(() => {
      fillCreation();
      component.form.name = 'a'.repeat(101);
      component.form.email = 'invalid-email';
      component.form.password = crypto.randomUUID().slice(0, 5);
      component.form.role = 'ADMIN' as EmployeeRole;
      component.submitForm();
    });
    for (const field of ['name', 'email', 'password', 'role'] as const) {
      expect(component.fieldErrors[field]).toBeTruthy();
    }
    zone.run(() => {
      fillCreation();
      component.form.email = `${'a'.repeat(140)}@example.test`;
      component.form.password = crypto.randomUUID().repeat(8);
      component.submitForm();
    });
    expect(component.fieldErrors['email']).toBeTruthy();
    expect(component.fieldErrors['password']).toBeTruthy();
    http.expectNone(api);
  });

  it('updates only name and email and permits keeping the existing email', async () => {
    await loadPage();
    zone.run(() => component.openEditForm(chef));
    await render();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('#employee-password')).toBeNull();
    expect(element.querySelector('#employee-role')).toBeNull();
    zone.run(() => {
      component.form.name = ' Alice Dubois ';
      component.submitForm();
    });
    const request = http.expectOne(`${api}/${chef.id}`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ name: 'Alice Dubois', email: chef.email });
    zone.run(() => request.flush({ ...chef, name: 'Alice Dubois' }));
    await render();
    expect(component.users.find((user) => user.id === chef.id)?.name).toBe('Alice Dubois');
    expect(component.successMessage).not.toBe('');
  });

  it('changes the role through the role endpoint without resending identity or password', async () => {
    await loadPage();
    zone.run(() => component.openRoleForm(commis));
    await render();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('#employee-name')).toBeNull();
    expect(element.querySelector('#employee-email')).toBeNull();
    expect(element.querySelector('#employee-password')).toBeNull();
    const roleField = element.querySelector<HTMLSelectElement>('#employee-role')!;
    zone.run(() => {
      roleField.value = 'CHEF';
      roleField.dispatchEvent(new Event('change'));
    });
    await render();
    zone.run(() => component.submitForm());
    const request = http.expectOne(`${api}/${commis.id}/role`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ role: 'CHEF' });
    zone.run(() => request.flush({ ...commis, role: 'CHEF' }));
    await render();
    expect(component.users.find((user) => user.id === commis.id)?.role).toBe('CHEF');
  });

  it.each([
    { user: chef, endpoint: 'deactivate', active: false },
    { user: commis, endpoint: 'reactivate', active: true }
  ])('requires confirmation before $endpoint and updates the visible status', async ({ user, endpoint, active }) => {
    await loadPage();
    zone.run(() => component.requestStatusChange(user));
    expect(component.confirmationUser?.id).toBe(user.id);
    http.expectNone(`${api}/${user.id}/${endpoint}`);
    zone.run(() => component.cancelStatusChange());
    expect(component.confirmationUser).toBeNull();
    http.expectNone(`${api}/${user.id}/${endpoint}`);
    zone.run(() => {
      component.requestStatusChange(user);
      component.confirmStatusChange();
      component.confirmStatusChange();
    });
    const request = http.expectOne(`${api}/${user.id}/${endpoint}`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toBeNull();
    zone.run(() => request.flush({ ...user, active }));
    await render();
    expect(component.users.find((entry) => entry.id === user.id)?.active).toBe(active);
    expect(component.confirmationUser).toBeNull();
    expect(component.successMessage).not.toBe('');
  });

  it('keeps ADMIN accounts read-only even when action methods are called directly', async () => {
    await loadPage();
    zone.run(() => {
      component.openEditForm(administrator);
      component.openRoleForm(administrator);
      component.requestStatusChange(administrator);
      component.confirmStatusChange();
    });
    await render();
    expect(component.formMode).toBeNull();
    expect(component.confirmationUser).toBeNull();
    http.expectNone((request) => request.url.startsWith(api));
    const card = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.employee-card'))
      .find((entry) => entry.textContent?.includes(administrator.email))!;
    expect(card).toBeDefined();
    expect(Array.from(card.querySelectorAll('button')).every((button) => button.disabled)).toBe(true);
  });

  it('clears a password after a failed creation and retranslates the visible error', async () => {
    await loadPage();
    const password = zone.run(() => fillCreation());
    zone.run(() => component.submitForm());
    zone.run(() => http.expectOne(api).flush(
      { message: 'Une erreur interne est survenue' }, { status: 500, statusText: 'Internal Server Error' }
    ));
    await render();
    expect(component.form.password).toBe('');
    expect(component.formMode).toBe('create');
    expect(component.saving).toBe(false);
    expect(component.users).toHaveLength(3);
    expect(component.formErrorMessage).not.toBe('');
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).not.toContain(password);
    TestBed.inject(LanguageService).setLanguage('en');
    await render();
    expect(component.formErrorMessage).toBe('Saving could not be confirmed. Refresh the list before trying again.');
    expect(element.textContent).toContain(component.formErrorMessage);
    TestBed.inject(LanguageService).setLanguage('nl');
    await render();
    expect(component.formErrorMessage).toBe('Het opslaan kon niet worden bevestigd. Vernieuw de lijst voordat u opnieuw probeert.');
    expect(element.textContent).toContain(component.formErrorMessage);

    const refresh = element.querySelector<HTMLButtonElement>('.header-actions .button-secondary')!;
    expect(refresh.disabled).toBe(false);
    zone.run(() => refresh.click());
    expect(component.formMode).toBeNull();
    expect(component.form.password).toBe('');
    expect(component.formErrorMessage).toBe('');
    const reloaded = { id: 4, name: 'Chloé Petit', email: 'chloe@example.test', role: 'COMMIS', active: true };
    zone.run(() => http.expectOne(api).flush([administrator, chef, commis, reloaded]));
    await render();
    expect(component.users).toContainEqual(reloaded);
    expect(element.querySelector('.employee-form')).toBeNull();
    expect(element.querySelectorAll('.employee-card')).toHaveLength(4);
  });

  it('keeps the employee list visible after an uncertain status change and allows refreshing the open confirmation', async () => {
    await loadPage();
    zone.run(() => {
      component.requestStatusChange(chef);
      component.confirmStatusChange();
      http.expectOne(`${api}/${chef.id}/deactivate`)
        .flush({}, { status: 500, statusText: 'Internal Server Error' });
    });
    await render();
    expect(component.users.find((user) => user.id === chef.id)?.active).toBe(true);
    expect(component.loadFailed).toBe(false);
    expect(component.confirmationUser?.id).toBe(chef.id);
    expect(component.errorMessage).toBe('L’enregistrement n’a pas pu être confirmé. Actualisez la liste avant de réessayer.');
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.employee-card')).toHaveLength(3);
    expect(element.querySelector('.confirmation-panel')).not.toBeNull();
    const refresh = element.querySelector<HTMLButtonElement>('.header-actions .button-secondary')!;
    expect(refresh.disabled).toBe(false);
    zone.run(() => refresh.click());
    expect(component.confirmationUser).toBeNull();
    expect(component.errorMessage).toBe('');
    zone.run(() => http.expectOne(api).flush([administrator, { ...chef, active: false }, commis]));
    await render();
    expect(component.users.find((user) => user.id === chef.id)?.active).toBe(false);
    expect(element.querySelector('.confirmation-panel')).toBeNull();
    expect(element.querySelectorAll('.employee-card')).toHaveLength(3);
  });

  it('clears protected data and blocks further actions when Spring Security rejects a status change', async () => {
    await loadPage();
    zone.run(() => {
      component.requestStatusChange(chef);
      component.confirmStatusChange();
      http.expectOne(`${api}/${chef.id}/deactivate`)
        .flush(null, { status: 403, statusText: 'Forbidden' });
    });
    await render();
    expect(component.users).toEqual([]);
    expect(component.errorMessage).toBe('Vous n’êtes pas autorisé à gérer les employés.');
    expect(component.saving).toBe(false);
    expect(component.successMessage).toBe('');
    expect(component.canManage).toBe(false);
    zone.run(() => {
      component.openCreateForm();
      component.requestStatusChange(chef);
      component.confirmStatusChange();
    });
    expect(component.formMode).toBeNull();
    expect(component.confirmationUser).toBeNull();
    http.expectNone((request) => request.url.startsWith(api));
  });

  it('shows a load error and allows retrying without presenting a failed request as an empty list', async () => {
    createPage();
    zone.run(() => http.expectOne(api).flush({}, { status: 503, statusText: 'Service Unavailable' }));
    await render();
    expect(component.loading).toBe(false);
    expect(component.loadFailed).toBe(true);
    expect(component.errorMessage).toBe('Impossible de charger les employés. Réessayez dans quelques instants.');
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.error-message')?.textContent).toContain(component.errorMessage);
    expect(element.textContent).not.toContain('Aucun utilisateur à afficher.');
    expect(element.querySelector('.empty-state')).toBeNull();
    expect(element.querySelector<HTMLButtonElement>('.header-actions .button-primary')?.disabled).toBe(true);
    zone.run(() => component.openCreateForm());
    expect(component.formMode).toBeNull();
    const refresh = element.querySelector<HTMLButtonElement>('.header-actions .button-secondary')!;
    expect(refresh.disabled).toBe(false);
    zone.run(() => refresh.click());
    zone.run(() => http.expectOne(api).flush([chef]));
    await render();
    expect(component.loadFailed).toBe(false);
    expect(component.errorMessage).toBe('');
    expect(component.users).toEqual([chef]);
    expect(element.querySelector<HTMLButtonElement>('.header-actions .button-primary')?.disabled).toBe(false);
  });

  it('allows refreshing an unfinished creation and clears its initial password', async () => {
    await loadPage();
    zone.run(() => fillCreation());
    await render();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.employee-form')).not.toBeNull();
    const refresh = element.querySelector<HTMLButtonElement>('.header-actions .button-secondary')!;
    expect(refresh.disabled).toBe(false);
    zone.run(() => refresh.click());
    expect(component.formMode).toBeNull();
    expect(component.form.password).toBe('');
    expect(component.selectedUserId).toBeNull();
    const reload = http.expectOne(api);
    expect(reload.request.method).toBe('GET');
    zone.run(() => reload.flush([administrator, chef, commis]));
    await render();
    expect(element.querySelector('.employee-form')).toBeNull();
    expect(element.querySelectorAll('.employee-card')).toHaveLength(3);
  });

  it('clears the initial password when closing the form or leaving the page', async () => {
    await loadPage();
    zone.run(() => {
      fillCreation();
      component.closeForm();
    });
    expect(component.form.password).toBe('');
    expect(component.formMode).toBeNull();
    zone.run(() => fillCreation());
    fixture.destroy();
    expect(component.form.password).toBe('');
    http.expectNone(api);
  });
});
