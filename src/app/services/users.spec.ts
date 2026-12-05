import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { createTestStorage } from '../../testing/local-storage';
import { CreateUserRequest, User, Users } from './users';

describe('Users', () => {
  let service: Users;
  let http: HttpTestingController;
  const api = 'http://localhost:8080/api/v1/users';
  const employee: User = {
    id: 8, name: 'Alex', email: 'alex@example.test', role: 'COMMIS', active: true
  };

  beforeEach(() => {
    vi.stubGlobal('localStorage', createTestStorage());
    localStorage.setItem('token', 'admin-test-token');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(Users);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
  });

  it('fetches the full list and preserves the assignable endpoint used by tasks', () => {
    service.findAll().subscribe((users) => expect(users).toEqual([employee]));
    const list = http.expectOne(api);
    expect(list.request.method).toBe('GET');
    expect(list.request.headers.get('Authorization')).toBe('Bearer admin-test-token');
    list.flush([employee]);

    service.findActive().subscribe();
    const assignable = http.expectOne(`${api}/assignable`);
    expect(assignable.request.method).toBe('GET');
    expect(assignable.request.headers.get('Authorization')).toBe('Bearer admin-test-token');
    assignable.flush([{ id: employee.id, name: employee.name }]);
  });

  it.each(['CHEF', 'COMMIS'] as const)('creates a %s account using only the existing POST contract', (role) => {
    const request: CreateUserRequest = {
      name: employee.name, email: employee.email, password: crypto.randomUUID(), role
    };
    const store = vi.spyOn(localStorage, 'setItem');
    service.create(request).subscribe((user) => {
      expect(user).toEqual({ ...employee, role });
      expect(user).not.toHaveProperty('password');
    });

    const creation = http.expectOne(api);
    expect(creation.request.method).toBe('POST');
    expect(creation.request.body).toEqual(request);
    expect(creation.request.headers.get('Authorization')).toBe('Bearer admin-test-token');
    creation.flush({ ...employee, role }, { status: 201, statusText: 'Created' });
    expect(store).not.toHaveBeenCalled();
  });

  it('updates only identity fields through PUT, without a password', () => {
    const identity = { name: 'Alex Updated', email: 'updated@example.test' };
    service.update(employee.id, identity).subscribe();
    const update = http.expectOne(`${api}/8`);
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual(identity);
    expect(update.request.headers.get('Authorization')).toBe('Bearer admin-test-token');
    update.flush({ ...employee, ...identity });
  });

  it('updates a role through its dedicated PATCH endpoint', () => {
    service.updateRole(employee.id, 'CHEF').subscribe();
    const update = http.expectOne(`${api}/8/role`);
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({ role: 'CHEF' });
    expect(update.request.headers.get('Authorization')).toBe('Bearer admin-test-token');
    update.flush({ ...employee, role: 'CHEF' });
  });

  it.each(['deactivate', 'reactivate'] as const)('uses PATCH /%s without a request body', (action) => {
    service[action](employee.id).subscribe();
    const update = http.expectOne(`${api}/8/${action}`);
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toBeNull();
    expect(update.request.headers.get('Authorization')).toBe('Bearer admin-test-token');
    update.flush({ ...employee, active: action === 'reactivate' });
  });

  it('reads the current JWT for each operation and propagates backend rejections', () => {
    localStorage.setItem('token', 'new-session-token');
    const rejected = vi.fn();
    service.deactivate(employee.id).subscribe({ error: rejected });
    const update = http.expectOne(`${api}/8/deactivate`);
    expect(update.request.headers.get('Authorization')).toBe('Bearer new-session-token');
    update.flush({}, { status: 403, statusText: 'Forbidden' });
    expect(rejected).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });
});
