import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { Login } from './pages/login/login';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LanguageService } from './i18n/language.service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [Login, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  protected title = 'kitchenstaff-frontend';
  isLoggedIn = false;
  isAdmin = false;

  constructor(public readonly i18n: LanguageService, private readonly router: Router) {}

  private authListener = () => {
    this.checkLogin();
  };

  ngOnInit() {
    this.checkLogin();
    window.addEventListener('auth-changed', this.authListener);
  }

  ngOnDestroy() {
    window.removeEventListener('auth-changed', this.authListener);
  }

  private checkLogin() {
    this.isLoggedIn = !!localStorage.getItem('token');
    this.isAdmin = this.isLoggedIn && localStorage.getItem('userRole') === 'ADMIN';
    // The outlet is recreated after login; a previous employee route must not
    // survive a logout followed by login with a different role.
    if (!this.isAdmin && /^\/employees(?:[/?#]|$)/.test(this.router.url)) {
      void this.router.navigateByUrl('/tasks');
    }
  }
}
