import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: '/topics', pathMatch: 'full' },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent),
  },
  {
    // Public: linked from the Google OAuth consent screen and Google Play.
    path: 'privacy',
    loadComponent: () => import('./pages/privacy/privacy.component').then((m) => m.PrivacyComponent),
  },
  {
    path: 'topics',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/topics/topics.component').then((m) => m.TopicsComponent),
  },
  {
    path: 'videos',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/videos/videos.component').then((m) => m.VideosComponent),
  },
  {
    path: 'digest',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/digest/digest.component').then((m) => m.DigestComponent),
  },
  {
    path: 'runs',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/runs/runs.component').then((m) => m.RunsComponent),
  },
  {
    path: 'subscriptions',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/subscriptions/subscriptions.component').then((m) => m.SubscriptionsComponent),
  },
  {
    path: 'manage',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/manage/manage.component').then((m) => m.ManageComponent),
  },
  { path: '**', redirectTo: '/topics' },
];
