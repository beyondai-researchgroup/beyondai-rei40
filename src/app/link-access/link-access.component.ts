import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { StateService } from '../services/state.service';
import { BrandingService } from '../services/branding.service';
import { DatabaseService } from '../services/database.service';

type LinkStatus = 'loading' | 'already' | 'error';
type LinkErrorCode = 'NOT_FOUND' | 'EXPIRED' | 'NOT_ACTIVE' | 'SERVER_ERROR';

/**
 * Landing page for the emailed magic-link (`/link/:token`, issued by the Consent app). On a
 * valid, unexpired, not-yet-completed token this sets the session straight from the resolved
 * participant/language (no login form, no language choice — both already decided upstream) and
 * routes to `/test`. Anything else shows a translated explanation instead.
 */
@Component({
  selector: 'app-link-access',
  standalone: true,
  imports: [TranslateModule],
  template: `
    <div class="page-centered">
      <div class="card link-card">
        @switch (status()) {
          @case ('loading') {
            <p class="link-text">{{ 'LINK.LOADING' | translate }}</p>
          }
          @case ('already') {
            <span class="link-icon" aria-hidden="true">✓</span>
            <h1 class="link-title">{{ 'LINK.ALREADY_TITLE' | translate }}</h1>
            <p class="link-text">{{ 'LINK.ALREADY_TEXT' | translate }}</p>
          }
          @case ('error') {
            <h1 class="link-title">{{ 'LINK.ERROR_TITLE' | translate }}</h1>
            @switch (errorCode()) {
              @case ('EXPIRED') {
                <p class="link-text">{{ 'LINK.ERROR_EXPIRED' | translate }}</p>
              }
              @case ('NOT_FOUND') {
                <p class="link-text">{{ 'LINK.ERROR_NOT_FOUND' | translate }}</p>
              }
              @case ('NOT_ACTIVE') {
                <p class="link-text">{{ 'LINK.ERROR_NOT_ACTIVE' | translate }}</p>
              }
              @default {
                <p class="link-text">{{ 'LINK.ERROR_SERVER' | translate }}</p>
              }
            }
          }
        }
      </div>
    </div>
  `,
  styles: [`
    .link-card {
      max-width: 460px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .link-icon {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: rgba(var(--color-accent-rgb), 0.15);
      color: var(--color-accent);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 28px;
      margin-bottom: 8px;
    }
    .link-title {
      font-size: 22px;
      font-weight: 700;
    }
    .link-text {
      color: var(--color-muted);
      margin: 0;
      line-height: 1.6;
    }
  `],
})
export class LinkAccessComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private db = inject(DatabaseService);
  private state = inject(StateService);
  private branding = inject(BrandingService);

  readonly status = signal<LinkStatus>('loading');
  readonly errorCode = signal<LinkErrorCode | null>(null);

  async ngOnInit(): Promise<void> {
    const token = this.route.snapshot.paramMap.get('token');
    if (!token) {
      this.status.set('error');
      this.errorCode.set('NOT_FOUND');
      return;
    }

    // The participant's own page of steps (when the research has one): the done page offers the way back to it.
    try { sessionStorage.removeItem('beyondai-portal-url'); } catch { /* ignore */ }
    fetch(`/api/link/${encodeURIComponent(token)}/portal`).then((r) => r.json()).then((b) => {
      if (typeof b?.url === 'string' && /^https?:\/\//i.test(b.url)) { try { sessionStorage.setItem('beyondai-portal-url', b.url); } catch { /* ignore */ } }
    }).catch(() => { /* the page works without it */ });

    const result = await this.db.resolveLink(token);
    // Whether this research shows the BeyondAI logo / name (the answer carries it, errors that know the research too).
    const brandFlag = result.showBranding;
    if (brandFlag !== undefined) this.branding.set(brandFlag !== false);
    if (result.ok) {
      this.state.setState({
        participantId: result.participantId,
        lang: result.lang,
        rei40Variant: result.rei40Variant,
        timerEnabled: result.timerEnabled,
        timerMinutes: result.timerMinutes,
        linkToken: token,
      });
      this.router.navigate(['/test']);
      return;
    }

    if (result.error === 'ALREADY_COMPLETED') {
      this.status.set('already');
    } else {
      this.status.set('error');
      this.errorCode.set(result.error);
    }
  }
}
