
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, Subscription } from 'rxjs';
import { LanguageService } from '../../i18n/language.service';
import { Task, Tasks } from '../../services/tasks';

interface TaskSummary {
  total: number;
  todo: number;
  inProgress: number;
  completed: number;
  cancelled: number;
}

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class DashboardPage implements OnInit, OnDestroy {
  selectedDate = this.todayDate();
  userRole = '';
  summary: TaskSummary | null = null;
  loading = false;
  errorKey: 'dashboard.error.load' | 'dashboard.error.invalidDate' | 'tasks.error.loginRequired' | '' = '';

  private currentRequest?: Subscription;
  private routeSubscription?: Subscription;

  constructor(
    private readonly tasksService: Tasks,
    private readonly route: ActivatedRoute,
    public readonly i18n: LanguageService
  ) {}

  get canCreateTask(): boolean {
    return this.userRole === 'ADMIN' || this.userRole === 'CHEF';
  }

  get dateQueryParams(): { date?: string } {
    return this.isValidDate(this.selectedDate) ? { date: this.selectedDate } : {};
  }

  ngOnInit(): void {
    this.userRole = (localStorage.getItem('userRole') ?? '').toUpperCase();
    this.routeSubscription = this.route.queryParamMap.subscribe((params) => {
      const date = params.get('date');
      this.selectedDate = date && this.isValidDate(date) ? date : this.todayDate();
      this.loadSummary();
    });
  }

  ngOnDestroy(): void {
    this.currentRequest?.unsubscribe();
    this.routeSubscription?.unsubscribe();
  }

  changeDate(date: string): void {
    this.selectedDate = date;
    this.loadSummary();
  }

  showToday(): void {
    this.changeDate(this.todayDate());
  }

  loadSummary(): void {
    this.currentRequest?.unsubscribe();
    this.summary = null;
    this.errorKey = '';
    this.loading = false;

    if (!localStorage.getItem('token')) {
      this.errorKey = 'tasks.error.loginRequired';
      return;
    }
    if (!this.isValidDate(this.selectedDate)) {
      this.errorKey = 'dashboard.error.invalidDate';
      return;
    }

    this.loading = true;
    this.currentRequest = this.tasksService.findAll('', this.selectedDate)
      .pipe(finalize(() => { this.loading = false; }))
      .subscribe({
        next: (tasks) => { this.summary = this.calculateSummary(tasks); },
        error: () => { this.errorKey = 'dashboard.error.load'; }
      });
  }

  private calculateSummary(tasks: Task[]): TaskSummary {
    return tasks.reduce<TaskSummary>((summary, task) => {
      summary.total += 1;
      if (task.status === 'A_FAIRE') summary.todo += 1;
      else if (task.status === 'EN_COURS') summary.inProgress += 1;
      else if (task.status === 'TERMINEE') summary.completed += 1;
      else if (task.status === 'ANNULEE') summary.cancelled += 1;
      return summary;
    }, { total: 0, todo: 0, inProgress: 0, completed: 0, cancelled: 0 });
  }

  private todayDate(): string {
    const today = new Date();
    return new Date(today.getTime() - today.getTimezoneOffset() * 60_000)
      .toISOString().slice(0, 10);
  }

  private isValidDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
}
