import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export interface User {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean;
}

export interface AssignableUser {
  id: number;
  name: string;
}

export type EmployeeRole = 'CHEF' | 'COMMIS';

export interface UpdateUserRequest {
  name: string;
  email: string;
}

export interface CreateUserRequest extends UpdateUserRequest {
  password: string;
  role: EmployeeRole;
}

@Injectable({
  providedIn: 'root'
})
export class Users {
  private apiUrl = 'http://localhost:8080/api/v1/users';

  constructor(private http: HttpClient) {}

  findAll(): Observable<User[]> {
    return this.http.get<User[]>(this.apiUrl, {
      headers: this.getHeaders()
    });
  }

  findActive(): Observable<AssignableUser[]> {
    return this.http.get<AssignableUser[]>(`${this.apiUrl}/assignable`, {
      headers: this.getHeaders()
    });
  }

  create(request: CreateUserRequest): Observable<User> {
    return this.http.post<User>(this.apiUrl, request, {
      headers: this.getHeaders(),
      timeout: 15_000
    });
  }

  update(id: number, request: UpdateUserRequest): Observable<User> {
    return this.http.put<User>(`${this.apiUrl}/${id}`, request, {
      headers: this.getHeaders(),
      timeout: 15_000
    });
  }

  updateRole(id: number, role: EmployeeRole): Observable<User> {
    return this.http.patch<User>(`${this.apiUrl}/${id}/role`, { role }, {
      headers: this.getHeaders(),
      timeout: 15_000
    });
  }

  deactivate(id: number): Observable<User> {
    return this.http.patch<User>(`${this.apiUrl}/${id}/deactivate`, null, {
      headers: this.getHeaders(),
      timeout: 15_000
    });
  }

  reactivate(id: number): Observable<User> {
    return this.http.patch<User>(`${this.apiUrl}/${id}/reactivate`, null, {
      headers: this.getHeaders(),
      timeout: 15_000
    });
  }

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token');

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }
}
