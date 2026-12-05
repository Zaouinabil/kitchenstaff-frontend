import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

// This only controls navigation. Spring Security authorizes every API request.
export const adminGuard: CanActivateFn = () => {
  const router = inject(Router);
  return !!localStorage.getItem('token') && localStorage.getItem('userRole') === 'ADMIN'
    ? true
    : router.createUrlTree(['/tasks']);
};
