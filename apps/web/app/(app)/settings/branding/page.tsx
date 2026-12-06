'use client';

import { deriveAccentPalette, type FontId, fontIdFrom, isHexColor } from '@udyamflow/tokens';
import {
  Button,
  buttonVariants,
  Card,
  CardBody,
  CardHeader,
  cn,
  Field,
  FormError,
  Input,
  Label,
  Page,
  QueryError,
  Segmented,
  Skeleton,
  Spinner,
  Textarea,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useActiveTheme } from '@/components/app-shell/app-shell';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { BookingPreview, initials, LogoBadge } from '@/components/theme/booking-preview';
import {
  ColorField,
  FontPicker,
  type Palette,
  PaletteWarnings,
  PresetSwatches,
  paletteFromAccent,
} from '@/components/theme/brand-controls';
import {
  BOOKING_LAYOUTS,
  type BookingLayout,
  defaultHeadline,
  defaultIntro,
  HEADLINE_MAX,
  INTRO_MAX,
  isBookingLayout,
  professionFor,
} from '@/lib/booking-copy';
import { errorCode, errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { usePageGuard } from '@/lib/use-unsaved-guard';

// Must agree with the presign route's cap (app/api/upload/logo/presign).
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const RADIUS_MAX = 24;
const RADIUS_STOPS = [
  { label: 'Sharp', value: 0 },
  { label: 'Soft', value: 8 },
  { label: 'Round', value: 16 },
];

type Density = 'compact' | 'comfortable';

const DENSITIES: { id: Density; label: string; hint: string }[] = [
  { id: 'compact', label: 'Compact', hint: 'Tighter times and cards, so more fits on screen.' },
  { id: 'comfortable', label: 'Comfortable', hint: 'Roomier and easier to tap.' },
];

const LAYOUT_INFO: Record<BookingLayout, { label: string; hint: string }> = {
  sidebar: { label: 'Sidebar', hint: 'Business and team on the left, times on the right.' },
  stacked: { label: 'Stacked', hint: 'A branded header card with everything below it.' },
  inline: { label: 'Week view', hint: 'Several days side by side, good for busy calendars.' },
};

// Everything the Save button persists. The logo image is saved on upload.
type Draft = Palette & {
  logoText: string;
  radius: number;
  density: Density;
  fontDisplay: FontId;
  fontUi: FontId;
  bookingLayout: BookingLayout;
  bookingHeadline: string;
  bookingIntro: string;
  publicPhone: string;
  publicEmail: string;
};

// Tenant data defaults (the colours a new workspace starts with), not chrome.
const DEFAULT_DRAFT: Draft = {
  logoText: '',
  accent: '#0f766e',
  accentSoft: '#ccfbf1',
  accentInk: '#134e4a',
  radius: 8,
  density: 'comfortable',
  fontDisplay: 'inter',
  fontUi: 'inter',
  bookingLayout: 'sidebar',
  bookingHeadline: '',
  bookingIntro: '',
  publicPhone: '',
  publicEmail: '',
};

type SettingsShape = {
  logoText: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  radius: number;
  density: string;
  fontDisplay: string;
  fontUi: string;
  bookingLayout?: string | null;
  bookingHeadline?: string | null;
  bookingIntro?: string | null;
  publicPhone?: string | null;
  publicEmail?: string | null;
};

function draftFromSettings(s: SettingsShape): Draft {
  return {
    logoText: s.logoText,
    accent: s.accent,
    accentSoft: s.accentSoft,
    accentInk: s.accentInk,
    radius: s.radius,
    density: s.density === 'compact' ? 'compact' : 'comfortable',
    fontDisplay: fontIdFrom(s.fontDisplay),
    fontUi: fontIdFrom(s.fontUi),
    bookingLayout: isBookingLayout(s.bookingLayout) ? s.bookingLayout : 'sidebar',
    bookingHeadline: s.bookingHeadline ?? '',
    bookingIntro: s.bookingIntro ?? '',
    publicPhone: s.publicPhone ?? '',
    publicEmail: s.publicEmail ?? '',
  };
}

// Mirrors the server's rules, so mistakes show on the field before saving.
function contactErrors(d: Draft): { phone?: string; email?: string } {
  const out: { phone?: string; email?: string } = {};
  const phone = d.publicPhone.trim();
  if (phone) {
    const digits = phone.replace(/\D/g, '').length;
    if (!/^\+[\d\s()-]+$/.test(phone)) {
      out.phone = 'Start with the country code, like +91.';
    } else if (digits < 8 || digits > 15) {
      out.phone = 'That number looks too short or too long.';
    }
  }
  const email = d.publicEmail.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    out.email = 'Enter an email address like name@example.com.';
  }
  return out;
}

function sameDraft(a: Draft, b: Draft) {
  return (Object.keys(a) as (keyof Draft)[]).every((k) => a[k] === b[k]);
}

/** A failure we've already put in words for the owner. */
class UploadError extends Error {}

const PRESIGN_ERRORS: Record<number, string> = {
  403: 'Only owners and admins can change the logo.',
  413: 'That image is too large. Use one under 2 MB.',
  415: 'Use a PNG, JPG or WebP image.',
  503: 'Logo uploads aren’t available right now. Try again later.',
};

export default function BrandingSettingsPage() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useWorkspace();
  const activeTheme = useActiveTheme();
  const settingsQuery = trpc.tenant.getSettings.useQuery();
  const locationsQuery = trpc.location.list.useQuery();
  const resourcesQuery = trpc.resource.list.useQuery();
  const onSaved = async () => {
    await utils.tenant.getSettings.invalidate();
    router.refresh(); // re-renders the (app) layout so the shell and theme update
  };
  const updateSettings = trpc.tenant.updateSettings.useMutation({ onSuccess: onSaved });
  // Logo upload/remove save immediately and independently of the draft.
  const updateLogo = trpc.tenant.updateSettings.useMutation({ onSuccess: onSaved });

  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  // Last saved (or loaded) values; null until settings arrive.
  const [baseline, setBaseline] = useState<Draft | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [contactError, setContactError] = useState<{ phone?: string; email?: string }>({});
  const [previewWidth, setPreviewWidth] = useState<'desktop' | 'mobile'>('desktop');
  const advancedRef = useRef<HTMLDetailsElement>(null);

  const dirty = baseline !== null && !sameDraft(draft, baseline);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  usePageGuard(dirty, {
    title: 'Leave without saving your branding?',
    body: 'Your branding changes haven’t been saved, so customers won’t see them.',
  });

  // Hydrate from the server, but never over unsaved edits. getSettings is
  // refetched after logo uploads (and by other pages' mutations); without the
  // dirty guard every refetch silently wiped whatever the user was typing.
  useEffect(() => {
    const data = settingsQuery.data;
    if (data === undefined || dirtyRef.current) return;
    const next = data ? draftFromSettings(data) : DEFAULT_DRAFT;
    setDraft(next);
    setBaseline(next);
    setLogoUrl(data?.logoUrl ?? null);
  }, [settingsQuery.data]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setFormError(null);
  }
  function patch(p: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...p }));
    setFormError(null);
  }

  const orgName = activeTheme?.name ?? 'Your business';
  const slug = activeTheme?.slug ?? null;
  const profession = professionFor(settingsQuery.data?.profession ?? activeTheme?.profession);
  const firstLocation = locationsQuery.data?.[0] ?? null;
  const firstResource =
    resourcesQuery.data?.find((r) => !firstLocation || r.locationId === firstLocation.id) ??
    resourcesQuery.data?.[0] ??
    null;
  const headlinePlaceholder = defaultHeadline(profession, firstResource?.name);
  const introPlaceholder = defaultIntro(profession, firstResource?.title);

  const derived = isHexColor(draft.accent) ? deriveAccentPalette(draft.accent) : null;
  const usingDerived =
    !!derived && derived.accentSoft === draft.accentSoft && derived.accentInk === draft.accentInk;
  const badgeAccent = isHexColor(draft.accent)
    ? draft.accent
    : (baseline?.accent ?? DEFAULT_DRAFT.accent);

  async function onUploadLogo(rawFile: File) {
    setUploadError(null);
    if (!LOGO_TYPES.includes(rawFile.type)) {
      setUploadError('Use a PNG, JPG or WebP image.');
      return;
    }
    setUploading(true);
    try {
      // Client-side resize first: keeps storage and CDN egress tiny.
      const { resizeImageForUpload } = await import('@/lib/resize-image');
      const file = await resizeImageForUpload(rawFile);
      if (file.size > MAX_LOGO_BYTES) {
        throw new UploadError('That image is too large. Use one under 2 MB.');
      }

      // Step 1: ask the server for a presigned PUT URL.
      const presignRes = await fetch('/api/upload/logo/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentType: file.type, sizeBytes: file.size }),
      });
      const presign = (await presignRes.json().catch(() => ({}))) as {
        uploadUrl?: string;
        publicUrl?: string;
        headers?: Record<string, string>;
      };
      if (!presignRes.ok || !presign.uploadUrl || !presign.publicUrl) {
        throw new UploadError(
          PRESIGN_ERRORS[presignRes.status] ?? "Couldn't upload the logo. Try again.",
        );
      }

      // Step 2: upload directly to object storage.
      const putRes = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: presign.headers,
        body: file,
      });
      if (!putRes.ok) throw new UploadError("Couldn't upload the logo. Try again.");

      // Step 3: persist the public URL on the tenant.
      setLogoUrl(presign.publicUrl);
      await updateLogo.mutateAsync({ logoUrl: presign.publicUrl });
      toast.success('Logo uploaded');
    } catch (e) {
      // Our own worded failures and server errors pass through; anything
      // else (image resizing, the storage host) gets a plain sentence.
      const fallback = "Couldn't upload the logo. Try again.";
      setUploadError(
        e instanceof UploadError || errorCode(e) ? errorMessage(e, fallback) : fallback,
      );
    } finally {
      setUploading(false);
    }
  }

  async function onRemoveLogo() {
    const ok = await confirm({
      title: 'Remove your logo?',
      body: 'Your booking page shows your fallback letters instead. You can upload a logo again any time.',
      confirmLabel: 'Remove logo',
      cancelLabel: 'Keep logo',
      tone: 'danger',
    });
    if (!ok) return;
    setUploadError(null);
    const previous = logoUrl;
    setLogoUrl(null);
    try {
      await updateLogo.mutateAsync({ logoUrl: null });
      toast.success('Logo removed');
    } catch (e) {
      setLogoUrl(previous);
      setUploadError(errorMessage(e, "Couldn't remove the logo. Try again."));
    }
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const invalid = (
      [
        ['accent', draft.accent],
        ['accent-soft', draft.accentSoft],
        ['accent-ink', draft.accentInk],
      ] as const
    ).find(([, v]) => !isHexColor(v));
    if (invalid) {
      setFormError('One of the colours isn’t complete. Pick it again with the colour picker.');
      if (invalid[0] !== 'accent' && advancedRef.current) advancedRef.current.open = true;
      document.getElementById(invalid[0])?.focus();
      return;
    }
    const contact = contactErrors(draft);
    setContactError(contact);
    if (contact.phone || contact.email) {
      document.getElementById(contact.phone ? 'public-phone' : 'public-email')?.focus();
      return;
    }
    const snapshot = draft;
    try {
      await updateSettings.mutateAsync({
        logoText: snapshot.logoText.trim() || initials(orgName),
        accent: snapshot.accent,
        accentSoft: snapshot.accentSoft,
        accentInk: snapshot.accentInk,
        radius: snapshot.radius,
        density: snapshot.density,
        fontDisplay: snapshot.fontDisplay,
        fontUi: snapshot.fontUi,
        bookingLayout: snapshot.bookingLayout,
        bookingHeadline: snapshot.bookingHeadline.trim() || null,
        bookingIntro: snapshot.bookingIntro.trim() || null,
        publicPhone: snapshot.publicPhone.trim() || null,
        publicEmail: snapshot.publicEmail.trim() || null,
      });
    } catch {
      // Shown via updateSettings.error in the save bar.
      return;
    }
    setBaseline(snapshot);
    toast.success('Branding saved');
  }

  async function onDiscard() {
    if (!baseline) return;
    const ok = await confirm({
      title: 'Discard your changes?',
      body: 'Your branding goes back to what customers see now.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    });
    if (!ok) return;
    setDraft(baseline);
    setFormError(null);
    updateSettings.reset();
  }

  const preview = (
    <div className="min-w-0 xl:sticky xl:top-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-ink">Preview</h2>
        <Segmented
          label="Preview width"
          value={previewWidth}
          onChange={setPreviewWidth}
          options={[
            { value: 'desktop', label: 'Computer' },
            { value: 'mobile', label: 'Phone' },
          ]}
        />
      </div>
      <BookingPreview
        draft={draft}
        fallback={baseline ?? DEFAULT_DRAFT}
        logoUrl={logoUrl}
        orgName={orgName}
        locationName={firstLocation?.name ?? null}
        resources={(resourcesQuery.data ?? []).slice(0, 3).map((r) => ({
          name: r.name,
          title: r.title,
        }))}
        headline={draft.bookingHeadline.trim() || headlinePlaceholder}
        intro={draft.bookingIntro.trim() || introPlaceholder}
        customHeadline={!!draft.bookingHeadline.trim()}
        customIntro={!!draft.bookingIntro.trim()}
        profession={profession}
        mobile={previewWidth === 'mobile'}
      />
      {dirty && slug ? (
        <p className="mt-2 text-sm text-ink-soft">
          Your booking page shows your saved branding. Save to publish these changes.
        </p>
      ) : null}
    </div>
  );

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/branding"
        description="Your logo, colours, fonts and the words on your booking page. Changes show in the preview straight away and reach customers when you save."
        memberNote="change branding"
        actions={
          slug ? (
            <a
              href={`/book/${slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline' })}
            >
              <ExternalLink aria-hidden />
              Open booking page
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : undefined
        }
      />

      {settingsQuery.error ? (
        <QueryError
          message={errorMessage(settingsQuery.error)}
          retrying={settingsQuery.isFetching}
          onRetry={() => void settingsQuery.refetch()}
        />
      ) : !baseline ? (
        <div
          role="status"
          aria-label="Loading"
          className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[440px_minmax(0,1fr)]"
        >
          <div className="space-y-6">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
          <Skeleton className="h-[480px] w-full" />
        </div>
      ) : !isAdmin ? (
        // Members see what customers see, without the controls.
        preview
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:gap-10 xl:grid-cols-[440px_minmax(0,1fr)]">
          <form noValidate onSubmit={onSave} className="min-w-0 space-y-6">
            <Card>
              <CardHeader
                title="Logo"
                description="Saved as soon as it uploads. Square images work best."
              />
              <CardBody className="space-y-4">
                {/* biome-ignore lint/a11y/noStaticElementInteractions: drop zone is a mouse shortcut; the Upload button is the accessible path */}
                <div
                  onDragOver={(e) => {
                    if (uploading) return;
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    if (uploading) return;
                    const file = e.dataTransfer.files?.[0];
                    if (file) void onUploadLogo(file);
                  }}
                  className={cn(
                    'flex flex-wrap items-center gap-4 rounded-[var(--radius-control)] border border-dashed p-3 transition-colors',
                    dragOver ? 'border-ink bg-surface-mute' : 'border-border-strong bg-surface',
                  )}
                >
                  <LogoBadge
                    size={56}
                    logoUrl={logoUrl}
                    text={draft.logoText || initials(orgName)}
                    accent={badgeAccent}
                    radius={draft.radius}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        className={cn(
                          buttonVariants({ variant: 'outline' }),
                          'cursor-pointer has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink',
                        )}
                      >
                        {uploading ? <Spinner /> : null}
                        {logoUrl ? 'Replace image' : 'Upload image'}
                        <input
                          type="file"
                          accept={LOGO_TYPES.join(',')}
                          disabled={uploading}
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void onUploadLogo(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {logoUrl ? (
                        <Button
                          variant="danger-ghost"
                          onClick={() => void onRemoveLogo()}
                          disabled={uploading}
                          pending={updateLogo.isPending && updateLogo.variables?.logoUrl === null}
                        >
                          Remove logo
                        </Button>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-sm text-ink-soft">
                      Or drop an image here. PNG, JPG or WebP, up to 2 MB.
                    </p>
                  </div>
                </div>
                {uploadError ? (
                  <p role="alert" className="text-sm font-medium text-danger">
                    {uploadError}
                  </p>
                ) : null}
                <Field
                  label="Fallback letters"
                  optional
                  hint={`Up to 4 letters shown in a coloured badge ${
                    logoUrl ? 'if the image ever fails to load.' : 'until you upload an image.'
                  }`}
                >
                  <Input
                    maxLength={4}
                    value={draft.logoText}
                    onChange={(e) => set('logoText', e.target.value.toUpperCase())}
                    placeholder={initials(orgName)}
                  />
                </Field>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Colours" />
              <CardBody className="space-y-4">
                <PresetSwatches
                  accent={draft.accent}
                  onPick={(p) =>
                    patch({ accent: p.accent, accentSoft: p.accentSoft, accentInk: p.accentInk })
                  }
                />
                <div className="space-y-1.5">
                  <Label htmlFor="accent">Your own colour</Label>
                  <ColorField
                    id="accent"
                    label="Your own colour"
                    value={draft.accent}
                    onChange={(hex) => patch(paletteFromAccent(hex))}
                  />
                  <p className="text-sm text-ink-soft">
                    Buttons, selected times and highlights. A matching tint and text shade are made
                    from it automatically.
                  </p>
                </div>
                <details
                  ref={advancedRef}
                  className="group rounded-[var(--radius-control)] border border-border bg-surface px-3"
                >
                  <summary className="flex min-h-11 cursor-pointer list-none select-none items-center justify-between gap-2 text-sm text-ink">
                    <span>Tint and text shade</span>
                    <span className="flex items-center gap-1 text-ink-soft">
                      {usingDerived ? 'Automatic' : 'Custom'}
                      <ChevronRight
                        aria-hidden
                        className="size-4 transition-transform group-open:rotate-90"
                      />
                    </span>
                  </summary>
                  <div className="space-y-4 pt-1 pb-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="accent-soft">Tint (backgrounds)</Label>
                      <ColorField
                        id="accent-soft"
                        label="Tint"
                        value={draft.accentSoft}
                        onChange={(hex) => set('accentSoft', hex)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="accent-ink">Text shade (text on the tint)</Label>
                      <ColorField
                        id="accent-ink"
                        label="Text shade"
                        value={draft.accentInk}
                        onChange={(hex) => set('accentInk', hex)}
                      />
                    </div>
                    {derived && !usingDerived ? (
                      <Button variant="link" onClick={() => patch(derived)}>
                        Use the automatic tint and text shade
                      </Button>
                    ) : null}
                  </div>
                </details>
                <PaletteWarnings palette={draft} />
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Fonts" />
              <CardBody className="space-y-5">
                <div className="space-y-2">
                  <h3 className="text-sm font-medium text-ink">Headings</h3>
                  <FontPicker
                    label="Heading font"
                    value={draft.fontDisplay}
                    onChange={(id) => set('fontDisplay', id)}
                  />
                </div>
                <div className="space-y-2">
                  <h3 className="text-sm font-medium text-ink">Body text</h3>
                  <FontPicker
                    label="Body text font"
                    value={draft.fontUi}
                    onChange={(id) => set('fontUi', id)}
                  />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Shape and spacing" />
              <CardBody className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="radius">Corner roundness</Label>
                  <div className="flex items-center gap-3">
                    <input
                      id="radius"
                      type="range"
                      min={0}
                      max={RADIUS_MAX}
                      value={draft.radius}
                      aria-valuetext={`${draft.radius} pixels`}
                      onChange={(e) => set('radius', Number(e.target.value))}
                      className="h-11 flex-1 accent-ink"
                    />
                    <span className="w-12 text-right text-sm tabular-nums text-ink-mute">
                      {draft.radius}px
                    </span>
                  </div>
                  <fieldset className="flex min-w-0 flex-wrap gap-2">
                    <legend className="sr-only">Roundness presets</legend>
                    {RADIUS_STOPS.map((r) => (
                      <ChoiceButton
                        key={r.value}
                        on={draft.radius === r.value}
                        onClick={() => set('radius', r.value)}
                        ariaLabel={`${r.label} corners (${r.value}px)`}
                      >
                        <span
                          aria-hidden
                          className="mr-1.5 inline-block size-3 border-t-2 border-l-2 border-ink-mute align-[-1px]"
                          style={{ borderTopLeftRadius: r.value / 2 }}
                        />
                        {r.label}
                      </ChoiceButton>
                    ))}
                  </fieldset>
                </div>
                <fieldset className="min-w-0 space-y-2">
                  <legend className="mb-2 text-sm font-medium text-ink">Spacing</legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {DENSITIES.map((d) => (
                      <ChoiceButton
                        key={d.id}
                        on={draft.density === d.id}
                        onClick={() => set('density', d.id)}
                        block
                      >
                        <span className="block text-sm font-medium text-ink">{d.label}</span>
                        <span className="mt-0.5 block text-sm font-normal text-ink-mute">
                          {d.hint}
                        </span>
                      </ChoiceButton>
                    ))}
                  </div>
                </fieldset>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Booking page" />
              <CardBody className="space-y-5">
                <fieldset className="min-w-0">
                  <legend className="mb-2 text-sm font-medium text-ink">Layout</legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {BOOKING_LAYOUTS.map((l) => (
                      <ChoiceButton
                        key={l}
                        on={draft.bookingLayout === l}
                        onClick={() => set('bookingLayout', l)}
                        block
                      >
                        <LayoutSchematic layout={l} />
                        <span className="mt-2 block text-sm font-medium text-ink">
                          {LAYOUT_INFO[l].label}
                        </span>
                        <span className="mt-0.5 block text-sm font-normal leading-snug text-ink-mute">
                          {LAYOUT_INFO[l].hint}
                        </span>
                      </ChoiceButton>
                    ))}
                  </div>
                </fieldset>
                <Field
                  label="Headline"
                  optional
                  hint={`${draft.bookingHeadline.length} of ${HEADLINE_MAX} characters. Leave blank to use the wording shown.`}
                >
                  <Input
                    maxLength={HEADLINE_MAX}
                    value={draft.bookingHeadline}
                    onChange={(e) => set('bookingHeadline', e.target.value)}
                    placeholder={headlinePlaceholder}
                  />
                </Field>
                <Field
                  label="Introduction"
                  optional
                  hint={`${draft.bookingIntro.length} of ${INTRO_MAX} characters. Leave blank to use the wording shown. Plain text; line breaks are kept.`}
                >
                  <Textarea
                    maxLength={INTRO_MAX}
                    rows={4}
                    value={draft.bookingIntro}
                    onChange={(e) => set('bookingIntro', e.target.value)}
                    placeholder={introPlaceholder}
                    className="resize-y"
                  />
                </Field>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="How customers reach you"
                description="Shown on your booking page, confirmations and invoices, so customers can call or write before they turn up. Both are optional."
              />
              <CardBody className="space-y-5">
                <Field
                  label="Phone"
                  optional
                  hint="Include the country code, like +91 98765 43210."
                  error={contactError.phone}
                >
                  <Input
                    id="public-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={24}
                    value={draft.publicPhone}
                    onChange={(e) => set('publicPhone', e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </Field>
                <Field label="Email" optional error={contactError.email}>
                  <Input
                    id="public-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    maxLength={200}
                    value={draft.publicEmail}
                    onChange={(e) => set('publicEmail', e.target.value)}
                    placeholder="hello@yourbusiness.in"
                  />
                </Field>
              </CardBody>
            </Card>

            {/* Sticky save bar */}
            <div className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-[var(--radius-container)] sm:border">
              <FormError>
                {formError ??
                  (updateSettings.error
                    ? errorMessage(updateSettings.error, "Couldn't save your branding.")
                    : null)}
              </FormError>
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-sm" aria-live="polite">
                  {dirty ? (
                    <span className="font-medium text-ink">Unsaved changes</span>
                  ) : (
                    <span className="text-ink-soft">All changes saved</span>
                  )}
                </p>
                <Button
                  variant="ghost"
                  onClick={() => void onDiscard()}
                  disabled={!dirty || updateSettings.isPending}
                >
                  Discard
                </Button>
                <Button type="submit" disabled={!dirty} pending={updateSettings.isPending}>
                  Save branding
                </Button>
              </div>
            </div>
          </form>

          {preview}
        </div>
      )}
    </Page>
  );
}

function ChoiceButton({
  on,
  onClick,
  children,
  ariaLabel,
  block = false,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  ariaLabel?: string;
  block?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn(
        'min-h-11 rounded-[var(--radius-control)] border text-left text-sm text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink',
        block ? 'px-3 py-2.5' : 'px-3 py-1.5',
        on
          ? 'border-ink bg-surface-mute ring-1 ring-ink'
          : 'border-border bg-surface hover:border-border-strong',
      )}
    >
      {children}
    </button>
  );
}

function LayoutSchematic({ layout }: { layout: BookingLayout }) {
  const bar = 'bg-border-strong rounded-[2px]';
  return (
    <span
      aria-hidden
      className="flex h-10 w-full gap-1 rounded-[var(--radius-control)] border border-border bg-bg p-1"
    >
      {layout === 'sidebar' && (
        <>
          <span className="block w-1/3 space-y-0.5 rounded-[2px] bg-surface-mute p-0.5">
            <span className={`${bar} block h-1 w-3/4`} />
            <span className={`${bar} block h-1 w-1/2`} />
          </span>
          <span className="grid flex-1 grid-cols-3 content-start gap-0.5 pt-0.5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className={`${bar} block h-1.5`} />
            ))}
          </span>
        </>
      )}
      {layout === 'stacked' && (
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="block h-3 rounded-[2px] bg-surface-mute" />
          <span className="grid grid-cols-4 gap-0.5">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`${bar} block h-1.5`} />
            ))}
          </span>
        </span>
      )}
      {layout === 'inline' &&
        [0, 1, 2, 3].map((i) => (
          <span key={i} className="flex flex-1 flex-col gap-0.5">
            <span className="block h-1 w-2/3 rounded-[2px] bg-ink-soft" />
            <span className={`${bar} block h-1.5`} />
            <span className={`${bar} block h-1.5`} />
          </span>
        ))}
    </span>
  );
}
