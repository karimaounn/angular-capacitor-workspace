import {
  DestroyRef,
  DOCUMENT,
  Injectable,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  type WritableSignal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { themeStorageKeys, type PaletteId, type ThemeContrast, type ThemeMode } from './config';
import { THEME_CONFIG } from './tokens';

/**
 * The colour scheme, contrast and palette, as signals, applied to `<html>`.
 *
 * The whole mechanism is three attributes: `data-theme` for the mode,
 * `data-contrast` for the contrast and `data-palette` for the palette. The
 * stylesheet declares every combination up front, so a switch is an attribute
 * write — no re-render, no component that needs to know a theme exists, and no
 * flash of restyled content while a component tree catches up.
 *
 * `mode` defaults to `system`, and `system` is expressed by *removing*
 * `data-theme` rather than by writing the resolved value. That distinction is
 * the difference between a preference and a decision: with the attribute absent
 * the `prefers-color-scheme` block in the stylesheet governs, so a visitor who
 * changes their OS theme with the page open sees the page follow — including in
 * a prerendered page whose HTML was written long before they arrived.
 * `contrast` works the same way against `prefers-contrast: more`: `system`
 * removes `data-contrast`.
 *
 * Everything here is browser-only. During prerender there is no `localStorage`,
 * no `matchMedia`, and — by the workspace's house rules — no business writing a
 * colour scheme into static HTML that every visitor will then be served.
 *
 * Its palettes and storage keys are the workspace's, handed over by
 * `provideTheme()`; the service itself knows none.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  // The config first: when nothing provided one, its error names the function
  // to call.
  private readonly config = inject(THEME_CONFIG);
  private readonly keys = themeStorageKeys(this.config.storagePrefix);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** The user's choice, which may be `system`. */
  readonly mode: WritableSignal<ThemeMode> = signal<ThemeMode>('system');

  /**
   * Annotated rather than inferred, so the published typings keep `PaletteId` —
   * the workspace's union once it registers its palettes — instead of `string`.
   */
  readonly palette: WritableSignal<PaletteId> = signal<PaletteId>(
    this.config.defaultPalette ?? 'default',
  );

  /**
   * `system` unless chosen: `more` asks the stylesheet for its high-contrast
   * steps, and `standard` keeps the usual ones on a device that asks for more.
   */
  readonly contrast: WritableSignal<ThemeContrast> = signal<ThemeContrast>('system');

  /** Track the OS preferences, so `system` stays live rather than sampled once. */
  private readonly systemDark = signal(false);
  private readonly systemMore = signal(false);

  /** What `system` currently resolves to. The value a toggle should display. */
  readonly resolvedMode = computed<'light' | 'dark'>(() => {
    // Read once into a local: TypeScript cannot narrow a signal across two
    // calls, since nothing stops the second from returning something else.
    const mode = this.mode();
    if (mode !== 'system') {
      return mode;
    }
    return this.systemDark() ? 'dark' : 'light';
  });

  /** What `contrast` currently resolves to, `system` included. */
  readonly resolvedContrast = computed<'standard' | 'more'>(() => {
    const contrast = this.contrast();
    if (contrast !== 'system') {
      return contrast;
    }
    return this.systemMore() ? 'more' : 'standard';
  });

  constructor() {
    if (!this.isBrowser) {
      return;
    }

    this.restore();
    this.follow('(prefers-color-scheme: dark)', this.systemDark);
    this.follow('(prefers-contrast: more)', this.systemMore);

    // One effect for every attribute and storage key: they are one piece of
    // state, and splitting them into several effects only creates an
    // interleaving where the DOM and storage briefly disagree.
    effect(() => {
      const mode = this.mode();
      const contrast = this.contrast();
      const palette = this.palette();
      const root = this.document.documentElement;

      if (mode === 'system') {
        root.removeAttribute('data-theme');
      } else {
        root.setAttribute('data-theme', mode);
      }
      if (contrast === 'system') {
        root.removeAttribute('data-contrast');
      } else {
        root.setAttribute('data-contrast', contrast);
      }
      root.setAttribute('data-palette', palette);

      this.write(this.keys.mode, mode);
      this.write(this.keys.contrast, contrast);
      this.write(this.keys.palette, palette);
    });
  }

  /** Cycles system → light → dark → system. What a single toggle button calls. */
  next(): void {
    const order: ThemeMode[] = ['system', 'light', 'dark'];
    this.mode.set(order[(order.indexOf(this.mode()) + 1) % order.length]!);
  }

  private restore(): void {
    const mode = this.read(this.keys.mode);
    if (mode === 'system' || mode === 'light' || mode === 'dark') {
      this.mode.set(mode);
    }

    const contrast = this.read(this.keys.contrast);
    if (contrast === 'system' || contrast === 'standard' || contrast === 'more') {
      this.contrast.set(contrast);
    }

    const palette = this.read(this.keys.palette);
    if (this.config.palettes.some((option) => option.id === palette)) {
      this.palette.set(palette as PaletteId);
    }
  }

  /** Keeps `target` in step with a media query for as long as the service lives. */
  private follow(media: string, target: WritableSignal<boolean>): void {
    // `matchMedia` is missing in some test environments and in every non-browser
    // renderer, and a theme service is not worth a crash.
    const query = this.document.defaultView?.matchMedia?.(media);
    if (!query) {
      return;
    }

    target.set(query.matches);
    const listener = (event: MediaQueryListEvent) => target.set(event.matches);
    query.addEventListener('change', listener);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', listener));
  }

  /**
   * Storage access, which throws rather than returning null in a Safari private
   * window and wherever site data is blocked. A theme preference is a
   * convenience; failing to save one must never take the page down with it.
   */
  private read(key: string): string | null {
    try {
      return this.document.defaultView?.localStorage.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): void {
    try {
      this.document.defaultView?.localStorage.setItem(key, value);
    } catch {
      // Ignored on purpose. See read().
    }
  }
}
