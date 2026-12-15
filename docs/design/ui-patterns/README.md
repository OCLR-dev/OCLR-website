# OCLR UI & CSS Pattern Reference

This guide documents the reusable CSS Module patterns used across OCLR public, player and admin pages. Open [specimen.html](specimen.html) in a browser to inspect every pattern in light, dark and `retro-arcade` themes.

## Core tokens

Build new components on the shared MainSheet tokens rather than hardcoded colors:

- **Surfaces:** `--site-surface`, `--site-surface-strong`, `--site-raised`, `--site-tint`
- **Borders:** `--site-border`, `--site-control-border`
- **Text:** `--site-foreground`, `--site-secondary-text`, `--site-muted`
- **Accents & semantics:** `--site-accent`, `--site-accent-strong`, `--site-accent-contrast`, `--site-success`, `--site-warning`, `--site-danger`
- **Typography scale:** `--text-body`, `--text-small`, `--text-support`, `--text-label`

## 1. Theme-safe compact buttons

`SiteFrame` loads unhashed `/appearance-styles/pages.css` after Next.js chunks. Always scope compact button overrides with `:global(.themed-site)` so legacy rules (`min-height: 2.75rem`, full-pill `border-radius: 999px`, hover `translateY(-2px)`) do not bloat toolbars or tables.

```css
/* Primary CTA (rounded rectangle) */
:global(.themed-site) .primaryBtn,
.primaryBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.12rem;
  padding: 0.32rem 0.92rem;
  border-radius: 0.58rem;
  border: 1px solid transparent;
  background: var(--site-accent);
  color: var(--site-accent-contrast, #fff);
  font-size: var(--text-small);
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  box-shadow: none;
  transform: none;
}

:global(.themed-site) .primaryBtn:hover:not(:disabled),
.primaryBtn:hover:not(:disabled) {
  background: var(--site-accent-strong, var(--site-accent));
  transform: none;
}

/* Secondary neutral control */
:global(.themed-site) .secondaryBtn,
.secondaryBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.05rem;
  padding: 0.28rem 0.8rem;
  border-radius: 0.56rem;
  border: 1px solid var(--site-control-border, var(--site-border));
  background: var(--site-surface);
  color: var(--site-foreground);
  font-size: var(--text-small);
  font-weight: 650;
  line-height: 1.2;
  white-space: nowrap;
  box-shadow: none;
  transform: none;
}

:global(.themed-site) .secondaryBtn:hover:not(:disabled),
.secondaryBtn:hover:not(:disabled) {
  background: var(--site-tint);
  border-color: var(--site-accent);
  color: var(--site-accent-strong, var(--site-accent));
  transform: none;
}

/* Destructive action (Hide / Withdraw / Remove / Reject) */
:global(.themed-site) .dangerBtn,
.dangerBtn {
  min-height: 2.05rem;
  padding: 0.28rem 0.82rem;
  border-radius: 0.56rem;
  border: 1px solid
    color-mix(in srgb, var(--site-danger, #b91c1c) 45%, var(--site-border));
  background: color-mix(
    in srgb,
    var(--site-danger, #b91c1c) 10%,
    var(--site-surface)
  );
  color: var(--site-danger, #b91c1c);
  font-size: var(--text-small);
  font-weight: 700;
  line-height: 1.2;
  box-shadow: none;
  transform: none;
}

:global(.themed-site) .dangerBtn:hover:not(:disabled),
.dangerBtn:hover:not(:disabled) {
  background: color-mix(
    in srgb,
    var(--site-danger, #b91c1c) 18%,
    var(--site-surface)
  );
  border-color: var(--site-danger, #b91c1c);
  transform: none;
}

/* Square icon button for list reorder / removal (keep exact aria-label) */
:global(.themed-site) .iconBtn,
.iconBtn {
  display: inline-grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  min-height: 1.85rem;
  padding: 0;
  border-radius: 0.48rem;
  border: 1px solid var(--site-control-border, var(--site-border));
  background: var(--site-surface);
  color: var(--site-foreground);
  font-size: 0.88rem;
  font-weight: 700;
  line-height: 1;
  box-shadow: none;
  transform: none;
}
```

Live references: [statistics-manager.module.css](../../../src/components/statistics-manager.module.css), [tournament-editor.module.css](../../../src/components/tournament-editor.module.css), [application-question-editor.module.css](../../../src/components/application-question-editor.module.css).

## 2. Framed single-row toolbar, inline `<select>` and checkbox pills

Frame related filters, toggles and bulk buttons in one rounded card. Place labels inline beside `<select>` controls so every element shares one horizontal centerline (`align-items: center`).

```css
.toolbarCard {
  display: grid;
  gap: 0.6rem;
  padding: 0.72rem 0.95rem;
  border: 1px solid var(--site-border);
  border-radius: 0.85rem;
  background: var(--site-surface);
}

.toolbarRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
}

.filterInline {
  display: inline-flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 0.5rem;
  font-size: var(--text-small);
  font-weight: 700;
  color: var(--site-muted);
  white-space: nowrap;
}

:global(.themed-site) .filterInline select,
.filterInline select {
  appearance: none;
  -webkit-appearance: none;
  width: auto;
  min-width: 8.5rem;
  min-height: 2.08rem;
  padding: 0.26rem 1.95rem 0.26rem 0.7rem;
  border: 1px solid var(--site-control-border, var(--site-border));
  border-radius: 0.56rem;
  background-color: var(--site-surface);
  background-image:
    linear-gradient(45deg, transparent 50%, var(--site-muted) 50%),
    linear-gradient(135deg, var(--site-muted) 50%, transparent 50%);
  background-position:
    calc(100% - 0.88rem) 50%,
    calc(100% - 0.58rem) 50%;
  background-size:
    0.32rem 0.32rem,
    0.32rem 0.32rem;
  background-repeat: no-repeat;
  color: var(--site-foreground);
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.25;
  box-shadow: none;
}

.checkPill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.08rem;
  padding: 0.22rem 0.72rem;
  border: 1px solid var(--site-border);
  border-radius: 0.56rem;
  background: var(--site-raised);
  font-size: var(--text-small);
  font-weight: 600;
  cursor: pointer;
}

.checkPill:has(input:checked) {
  background: var(--site-tint);
  border-color: color-mix(in srgb, var(--site-accent) 48%, var(--site-border));
  color: var(--site-accent-strong, var(--site-accent));
}
```

Live references: [pickem.module.css](../../../src/components/pickem.module.css), [award-manager.module.css](../../../src/components/award-manager.module.css), [team-workspace.module.css](../../../src/components/team-workspace.module.css).

## 3. Status pills, metric chips and multi-state bars

Keep every operational state (`completed`, `running`, `partial`, `failed`, `unavailable`) on identical row geometry: a short pill with a status dot, an explicit flex gap before the timestamp, and `tabular-nums` metric chips on the second row. Place long error copy on its own block line below the title row.

```css
.statusPill {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.14rem 0.58rem;
  border-radius: 999px;
  border: 1px solid var(--site-border);
  background: var(--site-surface);
  color: var(--site-muted);
  font-size: var(--text-label);
  font-weight: 700;
  line-height: 1.3;
  white-space: nowrap;
}

.statusPill[data-tone="ok"] {
  background: color-mix(in srgb, var(--site-success) 13%, var(--site-surface));
  border-color: color-mix(in srgb, var(--site-success) 38%, var(--site-border));
  color: var(--site-success);
}

.statusPill[data-tone="running"] {
  background: var(--site-tint);
  border-color: color-mix(in srgb, var(--site-accent) 42%, var(--site-border));
  color: var(--site-accent-strong, var(--site-accent));
}

.statusPill[data-tone="warn"] {
  background: color-mix(
    in srgb,
    var(--site-warning, #d97706) 14%,
    var(--site-surface)
  );
  border-color: color-mix(
    in srgb,
    var(--site-warning, #d97706) 40%,
    var(--site-border)
  );
  color: var(--site-warning, #b45309);
}

.statusPill[data-tone="danger"] {
  background: color-mix(
    in srgb,
    var(--site-danger, #b91c1c) 12%,
    var(--site-surface)
  );
  border-color: color-mix(
    in srgb,
    var(--site-danger, #b91c1c) 40%,
    var(--site-border)
  );
  color: var(--site-danger, #b91c1c);
}

.metricChip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.12rem 0.52rem;
  border-radius: 0.45rem;
  border: 1px solid var(--site-border);
  background: var(--site-surface);
  color: var(--site-muted);
  font-size: var(--text-label);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.metricChip b {
  color: var(--site-foreground);
  font-weight: 750;
}
```

Live references: [site-settings.module.css](../../../src/components/site-settings.module.css), [tournament-dashboard-summary.module.css](../../../src/components/tournament-dashboard-summary.module.css).

## 4. Animated-chevron `<details>` drawers

Replace browser-default `<details>` disclosure triangles with a CSS border chevron that rotates smoothly when opened.

```css
.drawer {
  border-radius: 0.92rem;
  border: 1px solid var(--site-border);
  background: var(--site-surface);
  overflow: hidden;
}

.drawer > summary {
  list-style: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.78rem 1rem;
  background: var(--site-raised);
  font-size: var(--text-small);
  font-weight: 750;
  color: var(--site-foreground);
  user-select: none;
}

.drawer > summary::-webkit-details-marker {
  display: none;
}

.drawer > summary::after {
  content: "";
  width: 0.44rem;
  height: 0.44rem;
  flex: none;
  border-right: 1.75px solid currentColor;
  border-bottom: 1.75px solid currentColor;
  transform: rotate(45deg);
  transition: transform 150ms ease;
  opacity: 0.68;
}

.drawer[open] > summary {
  border-bottom: 1px solid var(--site-border);
}

.drawer[open] > summary::after {
  transform: rotate(-135deg);
}

.drawerBody {
  display: grid;
  gap: 0.8rem;
  padding: 0.95rem 1rem;
}
```

Live references: [archive-maintenance.module.css](../../../src/components/archive-maintenance.module.css), [exhibition-pool-import.module.css](../../../src/components/exhibition-pool-import.module.css), [registration-detail.module.css](../../../src/components/registration-detail.module.css).

## 5. Segmented verdict buttons

Use color-coded segmented buttons (`data-active="accepted" | "deferred" | "rejected"`) for fast single-click decisions while keeping the synced `<select>` or form state accessible.

```css
.verdictSeg {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

:global(.themed-site) .verdictBtn,
.verdictBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.15rem;
  padding: 0.25rem 0.5rem;
  border-radius: 0.58rem;
  border: 1.5px solid var(--site-border);
  background: var(--site-raised);
  color: var(--site-muted);
  font-size: var(--text-label);
  font-weight: 750;
  box-shadow: none;
  transform: none;
}

:global(.themed-site) .verdictBtn[data-active="accepted"] {
  background: color-mix(in srgb, var(--site-success) 14%, var(--site-surface));
  border-color: var(--site-success);
  color: var(--site-success);
}

:global(.themed-site) .verdictBtn[data-active="deferred"] {
  background: color-mix(
    in srgb,
    var(--site-warning, #d97706) 14%,
    var(--site-surface)
  );
  border-color: var(--site-warning, #d97706);
  color: var(--site-warning, #b45309);
}

:global(.themed-site) .verdictBtn[data-active="rejected"] {
  background: color-mix(
    in srgb,
    var(--site-danger, #b91c1c) 14%,
    var(--site-surface)
  );
  border-color: var(--site-danger, #b91c1c);
  color: var(--site-danger, #b91c1c);
}
```

Live reference: [review-form.tsx](../../../src/components/review-form.tsx) and [registration-detail.module.css](../../../src/components/registration-detail.module.css).

## 6. Inline dossier headers and dark season hero controls

Inside inline detail cards (beside an avatar or stat tiles), render plain eyebrow and `<h1>` elements so theme `.page-heading` artwork banners never wrap an inline title. On dark season art banners (such as S11), use translucent frosted secondary buttons and high-contrast solid primary buttons.

```css
/* Inline dossier title without .page-heading */
.eyebrow {
  margin: 0;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--site-accent-strong, var(--site-accent));
}

.inlineTitle {
  margin: 0;
  font-size: 1.38rem;
  font-weight: 800;
  line-height: 1.2;
  color: var(--site-foreground);
}

/* Frosted & high-contrast buttons on dark season artwork */
.hero[data-season-art="s11"] .heroBtn {
  border: 1px solid rgba(255, 255, 255, 0.26);
  background: rgba(255, 255, 255, 0.13);
  backdrop-filter: blur(8px);
  color: #fff;
}

.hero[data-season-art="s11"] .heroBtnPrimary {
  border-color: transparent;
  background: #fff;
  color: #241442;
}
```

Live references: [registrations/[id]/page.tsx](../../../src/app/admin/tournaments/%5Bedition%5D/registrations/%5Bid%5D/page.tsx), [tournament-dashboard-summary.module.css](../../../src/components/tournament-dashboard-summary.module.css).

## 7. Framed danger zones and themed `<dialog>` confirmations

Never use `window.confirm()`. Use [ConfirmMutation](../../../src/components/confirm-mutation.tsx) for API writes or [ConfirmDialog](../../../src/components/confirm-dialog.tsx) for client-side confirmation prompts (`.oclr-dialog .oclr-dialog--sm`, adding `.oclr-dialog--danger` for destructive prompts). Separate destructive administrative actions into a softly tinted danger card:

```css
.dangerZone {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  border: 1px solid
    color-mix(in srgb, var(--site-danger, #b91c1c) 34%, var(--site-border));
  background: color-mix(
    in srgb,
    var(--site-danger, #b91c1c) 6%,
    var(--site-surface)
  );
}
```

Live references: [confirm-dialog.tsx](../../../src/components/confirm-dialog.tsx), [backup-manager.module.css](../../../src/components/backup-manager.module.css), [registration-removal.tsx](../../../src/components/registration-removal.tsx).

## 8. `retro-arcade` corner collapse and mobile invariants

Every rounded container should collapse to crisp `2px` corners under `retro-arcade`, and responsive grids must collapse cleanly without horizontal overflow (`scrollWidth <= innerWidth`):

```css
:global([data-appearance="retro-arcade"]) .card,
:global([data-appearance="retro-arcade"]) .toolbarCard,
:global([data-appearance="retro-arcade"]) .drawer,
:global([data-appearance="retro-arcade"]) .dangerZone {
  border-radius: 2px;
}

@media (max-width: 820px) {
  .twoColumnGrid {
    grid-template-columns: minmax(0, 1fr);
  }
}
```

## 9. Preserved intentional `170×80` blurred artwork card strips

The following components intentionally display `170×80` blurred artwork card strips. Keep their visual format intact unless explicitly asked to change them:

- `StatisticsStageSelect`
- `PublicMappools`
- `ArchiveMappools`
- `ArchiveCompetition`
- `PlayerParticipatedTournaments`

## Canonical live reference components

| Area | Reference files |
| --- | --- |
| Operations dashboard & S11 hero | [tournament-dashboard-summary.tsx](../../../src/components/tournament-dashboard-summary.tsx), [tournament-dashboard-summary.module.css](../../../src/components/tournament-dashboard-summary.module.css) |
| Compact table console & expandable drawer | [team-directory.tsx](../../../src/components/team-directory.tsx), [team-workspace.module.css](../../../src/components/team-workspace.module.css) |
| Applicant dossier & segmented verdict | [registrations/[id]/page.tsx](../../../src/app/admin/tournaments/%5Bedition%5D/registrations/%5Bid%5D/page.tsx), [review-form.tsx](../../../src/components/review-form.tsx), [registration-detail.module.css](../../../src/components/registration-detail.module.css) |
| Framed toolbar & checkbox pills | [pickem-admin.tsx](../../../src/components/pickem-admin.tsx), [pickem.module.css](../../../src/components/pickem.module.css) |
| Multi-state sync strip & metrics | [site-chat-prompt-form.tsx](../../../src/components/site-chat-prompt-form.tsx), [site-settings.module.css](../../../src/components/site-settings.module.css) |
| Archive disclosures & drawers | [archive-maintenance.module.css](../../../src/components/archive-maintenance.module.css), [exhibition-pool-import.module.css](../../../src/components/exhibition-pool-import.module.css) |
| Weekly review bar & compact selector | [award-manager.module.css](../../../src/components/award-manager.module.css) |
| Themed client confirmation modal | [confirm-dialog.tsx](../../../src/components/confirm-dialog.tsx) |
