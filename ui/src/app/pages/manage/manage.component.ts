import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from '../../services/api.service';
import { describeHttpError } from '../../services/http-error';
import { inviteStatusClass, inviteStatusLabel, methodLabel, normalizeEmail, sortInvites, withInvite } from '../../services/invite-logic';
import type { IAccessRequest, IBlockEntry, IInvite, IInviteCreated, IInvitesResponse, IMe, InviteMethod } from '../../interfaces';

type ManageTab = 'blocks' | 'users';

/** A set-password link to hand to someone, with who it is for. */
interface IPasswordLink {
  email: string;
  url: string;
}

@Component({
  selector: 'app-manage',
  standalone: true,
  imports: [DatePipe, FormsModule],
  templateUrl: './manage.component.html',
  styleUrl: './manage.component.scss',
})
export class ManageComponent implements OnInit {
  private readonly api: ApiService = inject(ApiService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly router: Router = inject(Router);

  readonly tab = signal<ManageTab>('blocks');
  readonly isAdmin = signal<boolean>(false);

  readonly blocks = signal<IBlockEntry[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  readonly invites = signal<IInvite[]>([]);
  /** People refused at Google sign-in because they are not invited. */
  readonly requests = signal<IAccessRequest[]>([]);
  readonly passwordInvites = signal<boolean>(true);
  readonly usersLoading = signal<boolean>(false);
  readonly usersError = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly passwordLink = signal<IPasswordLink | null>(null);
  readonly copied = signal<boolean>(false);
  readonly saving = signal<boolean>(false);
  /** The email whose "Revoke" was pressed once and waits for the confirm click. */
  readonly confirmRevoke = signal<string | null>(null);

  inviteEmail: string = '';
  inviteName: string = '';
  inviteMethod: InviteMethod = 'google';

  /** Where invited people go to sign in. */
  readonly appUrl: string = window.location.origin;

  readonly statusLabel = inviteStatusLabel;
  readonly statusClass = inviteStatusClass;
  readonly methodLabel = methodLabel;

  ngOnInit(): void {
    this.load();
    this.api.getMe().subscribe({
      next: (me: IMe): void => {
        this.isAdmin.set(me.isAdmin === true);
        if (me.isAdmin === true && this.route.snapshot.queryParamMap.get('tab') === 'users') this.showTab('users');
      },
      error: (): void => this.isAdmin.set(false),
    });
  }

  showTab(tab: ManageTab): void {
    this.tab.set(tab);
    void this.router.navigate([], { queryParams: { tab: tab === 'users' ? 'users' : null }, replaceUrl: true });
    if (tab === 'users' && this.invites().length === 0) this.loadUsers();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getBlocks().subscribe({
      next: (rows: IBlockEntry[]): void => {
        this.blocks.set(rows);
        this.loading.set(false);
      },
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Failed to load blocked items.'));
        this.loading.set(false);
      },
    });
  }

  unblock(entry: IBlockEntry): void {
    this.api.removeBlock(entry.type, entry.id).subscribe({
      next: (): void =>
        this.blocks.update((all) => all.filter((b) => !(b.type === entry.type && b.id === entry.id))),
      error: (err: unknown): void => this.error.set(describeHttpError(err, 'Failed to unblock.')),
    });
  }

  ofType(type: 'video' | 'channel'): IBlockEntry[] {
    return this.blocks().filter((b) => b.type === type);
  }

  // ── Users ──────────────────────────────────────────────────────────────────

  loadUsers(): void {
    this.usersLoading.set(true);
    this.usersError.set(null);
    this.api.getInvites().subscribe({
      next: (res: IInvitesResponse): void => {
        this.invites.set(sortInvites(res.data));
        this.passwordInvites.set(res.passwordInvites);
        if (!res.passwordInvites) this.inviteMethod = 'google';
        this.usersLoading.set(false);
      },
      error: (err: unknown): void => {
        this.usersError.set(this.errorText(err, 'Failed to load users.'));
        this.usersLoading.set(false);
      },
    });
    this.api.getAccessRequests().subscribe({
      next: (res: { data: IAccessRequest[] }): void => this.requests.set(res.data),
      error: (err: unknown): void => this.usersError.set(this.errorText(err, 'Failed to load sign-in requests.')),
    });
  }

  /** Invites someone who tried to sign in, with Google (how they tried). */
  letIn(request: IAccessRequest): void {
    this.sendInvite(request.email, null, 'google');
  }

  dismissRequest(request: IAccessRequest): void {
    this.api.dismissAccessRequest(request.email).subscribe({
      next: (): void => this.requests.update((all) => all.filter((r) => r.email !== request.email)),
      error: (err: unknown): void => this.usersError.set(this.errorText(err, 'Failed to dismiss.')),
    });
  }

  invite(): void {
    const email: string | null = normalizeEmail(this.inviteEmail);
    if (!email) {
      this.usersError.set('Enter a valid email address.');
      return;
    }
    this.sendInvite(email, this.inviteName.trim() || null, this.inviteMethod);
  }

  /** Gives a revoked person access again, the way they signed in before. */
  restore(invite: IInvite): void {
    this.sendInvite(invite.email, invite.name, invite.method);
  }

  revoke(invite: IInvite): void {
    if (this.confirmRevoke() !== invite.email) {
      this.confirmRevoke.set(invite.email);
      return;
    }
    this.confirmRevoke.set(null);
    this.usersError.set(null);
    this.api.revokeInvite(invite.email).subscribe({
      next: (res: { auth0Blocked: boolean }): void => {
        this.invites.update((all) => withInvite(all, { ...invite, status: 'revoked', revokedAt: new Date().toISOString() }));
        this.notice.set(res.auth0Blocked
          ? `${invite.email} can no longer use Kavix Learning, and is blocked in Auth0.`
          : `${invite.email} can no longer use Kavix Learning.`);
        if (this.passwordLink()?.email === invite.email) this.passwordLink.set(null);
      },
      error: (err: unknown): void => this.usersError.set(this.errorText(err, 'Failed to revoke access.')),
    });
  }

  cancelRevoke(): void {
    this.confirmRevoke.set(null);
  }

  newPasswordLink(invite: IInvite): void {
    this.usersError.set(null);
    this.api.newPasswordLink(invite.email).subscribe({
      next: (res: { setPasswordUrl: string }): void => {
        this.copied.set(false);
        this.passwordLink.set({ email: invite.email, url: res.setPasswordUrl });
      },
      error: (err: unknown): void => this.usersError.set(this.errorText(err, 'Failed to make a new link.')),
    });
  }

  copyLink(): void {
    const link: IPasswordLink | null = this.passwordLink();
    if (!link) return;
    navigator.clipboard.writeText(link.url).then(
      (): void => this.copied.set(true),
      (): void => this.copied.set(false),
    );
  }

  private sendInvite(email: string, name: string | null, method: InviteMethod): void {
    this.saving.set(true);
    this.usersError.set(null);
    this.notice.set(null);
    this.api.createInvite({ email, name, method }).subscribe({
      next: (res: IInviteCreated): void => {
        this.saving.set(false);
        this.invites.update((all) => withInvite(all, res.invite));
        this.requests.update((all) => all.filter((r) => r.email !== email));
        this.inviteEmail = '';
        this.inviteName = '';
        this.copied.set(false);
        this.passwordLink.set(res.setPasswordUrl ? { email, url: res.setPasswordUrl } : null);
        this.notice.set(method === 'google'
          ? `${email} can now sign in with Google at ${this.appUrl}.`
          : `${email} has an Auth0 account. Send them the set-password link below.`);
      },
      error: (err: unknown): void => {
        this.saving.set(false);
        this.usersError.set(this.errorText(err, 'Failed to send the invite.'));
      },
    });
  }

  /** The server's own message where it gives one (duplicate, Auth0 not set up), else the usual wording. */
  private errorText(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse && [400, 403, 409, 502, 503].includes(err.status)) {
      const body: unknown = err.error;
      if (typeof body === 'object' && body !== null && typeof (body as { error?: unknown }).error === 'string') {
        return (body as { error: string }).error;
      }
    }
    return describeHttpError(err, fallback);
  }
}
