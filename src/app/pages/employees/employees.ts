import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormControl, FormsModule, Validators } from '@angular/forms';
import { Observable, Subscription, finalize } from 'rxjs';
import { EmployeeRole, User, Users } from '../../services/users';
import { LanguageService } from '../../i18n/language.service';
import { EmployeesTranslationKey } from '../../i18n/employees.translations';

type FormMode = 'create' | 'edit' | 'role';

@Component({
  selector: 'app-employees',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule],
  templateUrl: './employees.html',
  styleUrl: './employees.css'
})
export class EmployeesPage implements OnInit, OnDestroy {
  users: User[] = [];
  searchQuery = '';
  selectedRole = '';
  loading = false;
  loadFailed = false;
  saving = false;
  formMode: FormMode | null = null;
  selectedUserId: number | null = null;
  confirmationUser: User | null = null;
  form = this.emptyForm();
  fieldErrors: Partial<Record<'name' | 'email' | 'password' | 'role', EmployeesTranslationKey>> = {};
  readonly employeeRoles: EmployeeRole[] = ['CHEF', 'COMMIS'];
  readonly roleFilters = ['ADMIN', ...this.employeeRoles];
  private errorKey: EmployeesTranslationKey | '' = '';
  private successKey: EmployeesTranslationKey | '' = '';
  private formErrorKey: EmployeesTranslationKey | '' = '';
  private accessDenied = false;
  private loadRequest?: Subscription;
  private saveRequest?: Subscription;

  @ViewChild('formPanel') set formPanel(panel: ElementRef<HTMLElement> | undefined) {
    panel?.nativeElement.focus();
  }

  @ViewChild('confirmationPanel') set confirmationPanel(panel: ElementRef<HTMLElement> | undefined) {
    panel?.nativeElement.focus();
  }

  constructor(private readonly usersService: Users, public readonly i18n: LanguageService) {}

  get canManage(): boolean {
    return !this.accessDenied && !!localStorage.getItem('token')
      && localStorage.getItem('userRole') === 'ADMIN';
  }

  get errorMessage(): string { return this.i18n.t(this.errorKey); }
  get successMessage(): string { return this.i18n.t(this.successKey); }
  get formErrorMessage(): string { return this.i18n.t(this.formErrorKey); }

  get filteredUsers(): User[] {
    const query = this.searchQuery.trim().toLocaleLowerCase(this.i18n.language());
    return this.users.filter(user => (!this.selectedRole || user.role === this.selectedRole)
      && (!query || [user.name, user.email].some(value =>
        value.toLocaleLowerCase(this.i18n.language()).includes(query))));
  }

  ngOnInit(): void { this.loadUsers(); }

  ngOnDestroy(): void {
    this.loadRequest?.unsubscribe();
    this.saveRequest?.unsubscribe();
    this.form.password = '';
  }

  loadUsers(): void {
    if (this.loading || this.saving) return;
    if (!this.canManage) {
      this.errorKey = 'employees.error.forbidden';
      return;
    }
    this.loading = true;
    this.loadFailed = false;
    this.resetForm();
    this.confirmationUser = null;
    this.errorKey = '';
    this.successKey = '';
    this.loadRequest = this.usersService.findAll()
      .pipe(finalize(() => { this.loading = false; }))
      .subscribe({
        next: users => { this.users = users.map(user => this.listEntry(user)); },
        error: error => {
          this.loadFailed = true;
          this.users = [];
          this.errorKey = this.errorFor(error.status, 'employees.error.load');
          this.handleAccessError(error.status);
        }
      });
  }

  isEmployee(user: User): boolean {
    return user.role === 'CHEF' || user.role === 'COMMIS';
  }

  openCreateForm(): void {
    if (!this.canManage || this.saving || this.loading || this.loadFailed) return;
    this.resetForm();
    this.clearMessages();
    this.confirmationUser = null;
    this.formMode = 'create';
  }

  openEditForm(user: User): void { this.openUserForm(user, 'edit'); }
  openRoleForm(user: User): void { this.openUserForm(user, 'role'); }

  closeForm(): void {
    if (!this.saving) this.resetForm();
  }

  submitForm(): void {
    if (this.saving || this.loading || !this.canManage || !this.formMode) return;
    const mode = this.formMode;
    const user = this.users.find(entry => entry.id === this.selectedUserId);
    if (mode !== 'create' && (!user || !this.isEmployee(user))) return;
    this.fieldErrors = {};
    this.formErrorKey = '';
    const name = this.form.name.trim();
    const email = this.form.email.trim();

    if (mode !== 'role') {
      if (!name || name.length > 100) this.fieldErrors.name = 'employees.validation.name';
      if (!email || email.length > 150 || Validators.email(new FormControl(email))) {
        this.fieldErrors.email = 'employees.validation.email';
      } else if (this.users.some(entry => entry.id !== this.selectedUserId
        && entry.email.toLowerCase() === email.toLowerCase())) {
        this.fieldErrors.email = 'employees.validation.duplicateEmail';
      }
    }
    if (mode === 'create' && (!this.form.password.trim()
      || this.form.password.length < 6 || this.form.password.length > 255)) {
      this.fieldErrors.password = 'employees.validation.password';
    }
    if (mode !== 'edit' && !this.employeeRoles.includes(this.form.role)) {
      this.fieldErrors.role = 'employees.validation.role';
    }
    if (Object.keys(this.fieldErrors).length) {
      this.formErrorKey = 'employees.validation.invalidForm';
      return;
    }

    let request: Observable<User>;
    let success: EmployeesTranslationKey;
    if (mode === 'create') {
      request = this.usersService.create({ name, email, password: this.form.password, role: this.form.role });
      // The initial password only lives in the outgoing request, never in the list or storage.
      this.form.password = '';
      success = 'employees.success.created';
    } else if (mode === 'edit') {
      request = this.usersService.update(user!.id, { name, email });
      success = 'employees.success.updated';
    } else {
      request = this.usersService.updateRole(user!.id, this.form.role);
      success = 'employees.success.role';
    }
    this.save(request, success, true);
  }

  requestStatusChange(user: User): void {
    if (!this.canManage || this.saving || this.loading || !this.isEmployee(user)) return;
    this.resetForm();
    this.clearMessages();
    this.confirmationUser = this.users.find(entry => entry.id === user.id) ?? null;
  }

  cancelStatusChange(): void {
    if (!this.saving) this.confirmationUser = null;
  }

  confirmStatusChange(): void {
    if (!this.canManage || this.saving || this.loading || !this.confirmationUser) return;
    const user = this.users.find(entry => entry.id === this.confirmationUser!.id);
    if (!user || !this.isEmployee(user)) return;
    this.save(user.active ? this.usersService.deactivate(user.id) : this.usersService.reactivate(user.id),
      user.active ? 'employees.success.deactivated' : 'employees.success.reactivated', false);
  }

  private save(request: Observable<User>, success: EmployeesTranslationKey, inForm: boolean): void {
    this.saving = true;
    this.clearMessages();
    this.saveRequest = request.pipe(finalize(() => { this.saving = false; }))
      .subscribe({
        next: response => {
          const user = this.listEntry(response);
          this.users = this.users.some(entry => entry.id === user.id)
            ? this.users.map(entry => entry.id === user.id ? user : entry)
            : [...this.users, user];
          this.resetForm();
          this.confirmationUser = null;
          this.successKey = success;
        },
        error: error => {
          this.form.password = '';
          const message = this.errorFor(error.status, 'employees.error.save');
          if (inForm) this.formErrorKey = message;
          else this.errorKey = message;
          if (error.status === 404) {
            this.users = this.users.filter(entry => entry.id !== this.selectedUserId
              && entry.id !== this.confirmationUser?.id);
            this.resetForm();
            this.confirmationUser = null;
            this.errorKey = message;
          }
          this.handleAccessError(error.status);
        }
      });
  }

  private openUserForm(user: User, mode: 'edit' | 'role'): void {
    if (!this.canManage || this.saving || this.loading || !this.isEmployee(user)) return;
    const currentUser = this.users.find(entry => entry.id === user.id);
    if (!currentUser || !this.isEmployee(currentUser)) return;
    this.resetForm();
    this.clearMessages();
    this.confirmationUser = null;
    this.selectedUserId = currentUser.id;
    this.form = { name: currentUser.name, email: currentUser.email, password: '', role: currentUser.role as EmployeeRole };
    this.formMode = mode;
  }

  private handleAccessError(status: number): void {
    if (status !== 401 && status !== 403) return;
    this.accessDenied = true;
    this.users = [];
    this.resetForm();
    this.confirmationUser = null;
    this.errorKey = this.errorFor(status, 'employees.error.forbidden');
  }

  private errorFor(status: number, fallback: EmployeesTranslationKey): EmployeesTranslationKey {
    switch (status) {
      case 0: return 'employees.error.connection';
      case 400: return 'employees.validation.invalidForm';
      case 401: return 'employees.error.session';
      case 403: return 'employees.error.forbidden';
      case 404: return 'employees.error.notFound';
      case 409: return 'employees.error.conflict';
      default: return status >= 500 && fallback !== 'employees.error.load'
        ? 'employees.error.server' : fallback;
    }
  }

  private listEntry({ id, name, email, role, active }: User): User {
    return { id, name, email, role, active };
  }

  private clearMessages(): void {
    this.errorKey = '';
    this.successKey = '';
    this.formErrorKey = '';
  }

  private resetForm(): void {
    this.form = this.emptyForm();
    this.formMode = null;
    this.selectedUserId = null;
    this.fieldErrors = {};
    this.formErrorKey = '';
  }

  private emptyForm() {
    return { name: '', email: '', password: '', role: 'COMMIS' as EmployeeRole };
  }
}
