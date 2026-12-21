import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';
import { captureAuthCallbackError } from './app/auth/auth-error.service';

captureAuthCallbackError();

bootstrapApplication(AppComponent, appConfig).catch((err: unknown) => console.error(err));
