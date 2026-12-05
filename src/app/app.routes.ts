import { Routes } from '@angular/router';
import { TasksPage } from './pages/tasks/tasks';
import { BillingPage } from './pages/billing/billing';
import { EmployeesPage } from './pages/employees/employees';
import { adminGuard } from './guards/admin.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tasks' },
  { path: 'tasks', component: TasksPage },
  { path: 'employees', component: EmployeesPage, canActivate: [adminGuard] },
  { path: 'pro', component: BillingPage },
  { path: 'billing/success', component: BillingPage, data: { checkoutReturn: 'success' } },
  { path: 'billing/cancel', component: BillingPage, data: { checkoutReturn: 'cancel' } },
  { path: '**', redirectTo: 'tasks' }
];
