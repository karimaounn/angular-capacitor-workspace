import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { provideTheme, themeStorageKeys, ThemeService } from '../src/public-api';

/** A workspace's palettes, as its design system's `src/config/palettes.ts` lists them. */
const PALETTES = [
  { id: 'default', label: 'Slate' },
  { id: 'sand', label: 'Sand' },
] as const;

const KEYS = themeStorageKeys('test');

describe('themeStorageKeys', () => {
  it('namespaces both keys by the prefix', () => {
    expect(themeStorageKeys('ui')).toEqual({
      mode: 'ui.theme-mode',
      palette: 'ui.theme-palette',
      contrast: 'ui.theme-contrast',
    });
  });
});

describe('ThemeService', () => {
  const root = document.documentElement;

  function configure(): void {
    TestBed.configureTestingModule({
      providers: [provideTheme({ palettes: PALETTES, storagePrefix: 'test' })],
    });
  }

  beforeEach(() => {
    localStorage.removeItem(KEYS.mode);
    localStorage.removeItem(KEYS.palette);
    localStorage.removeItem(KEYS.contrast);
    root.removeAttribute('data-theme');
    root.removeAttribute('data-contrast');
    root.removeAttribute('data-palette');
  });

  afterEach(() => {
    // The service writes to the real document, which every other test in this
    // file shares.
    root.removeAttribute('data-theme');
    root.removeAttribute('data-contrast');
    root.removeAttribute('data-palette');
    TestBed.resetTestingModule();
  });

  function service(): ThemeService {
    const instance = TestBed.inject(ThemeService);
    TestBed.tick();
    return instance;
  }

  it('says what to call when nothing gave it palettes', () => {
    expect(() => TestBed.inject(ThemeService)).toThrow(/provideTheme\(\)/);
  });

  it('leaves data-theme off while the mode is system', () => {
    configure();
    service();
    // Absent, not "light": the stylesheet's prefers-color-scheme block only
    // governs when nothing has overridden it.
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('writes the chosen mode onto the document element', () => {
    configure();
    const theme = service();

    theme.mode.set('dark');
    TestBed.tick();
    expect(root.getAttribute('data-theme')).toBe('dark');

    theme.mode.set('light');
    TestBed.tick();
    expect(root.getAttribute('data-theme')).toBe('light');
  });

  it('returns to the system preference when the override is cleared', () => {
    configure();
    const theme = service();

    theme.mode.set('dark');
    TestBed.tick();
    theme.mode.set('system');
    TestBed.tick();

    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('leaves data-contrast off while the contrast is system, and writes a choice', () => {
    configure();
    const theme = service();
    expect(root.hasAttribute('data-contrast')).toBe(false);

    theme.contrast.set('more');
    TestBed.tick();
    expect(root.getAttribute('data-contrast')).toBe('more');

    // `standard` is written, not removed: it overrides a device that asks for more.
    theme.contrast.set('standard');
    TestBed.tick();
    expect(root.getAttribute('data-contrast')).toBe('standard');

    theme.contrast.set('system');
    TestBed.tick();
    expect(root.hasAttribute('data-contrast')).toBe(false);
  });

  it('writes the palette, including the default one', () => {
    configure();
    const theme = service();
    expect(root.getAttribute('data-palette')).toBe('default');

    theme.palette.set('sand');
    TestBed.tick();
    expect(root.getAttribute('data-palette')).toBe('sand');
  });

  it('persists the choice under the prefix it was given, and restores it', () => {
    configure();
    const theme = service();
    theme.mode.set('dark');
    theme.contrast.set('more');
    theme.palette.set('sand');
    TestBed.tick();

    expect(localStorage.getItem(KEYS.mode)).toBe('dark');
    expect(localStorage.getItem(KEYS.contrast)).toBe('more');
    expect(localStorage.getItem(KEYS.palette)).toBe('sand');

    TestBed.resetTestingModule();
    configure();
    const restored = service();
    expect(restored.mode()).toBe('dark');
    expect(restored.contrast()).toBe('more');
    expect(restored.palette()).toBe('sand');
  });

  it('ignores a stored value that is no longer a valid choice', () => {
    // A palette someone removed, or a key another app on this origin owns.
    localStorage.setItem(KEYS.palette, 'chartreuse');
    localStorage.setItem(KEYS.mode, 'sepia');
    localStorage.setItem(KEYS.contrast, 'maximum');
    configure();

    const theme = service();
    expect(theme.palette()).toBe('default');
    expect(theme.mode()).toBe('system');
    expect(theme.contrast()).toBe('system');
  });

  /** Stands in for `matchMedia`, one query per media string, each starting at `matches`. */
  function fakeMedia(matches: Record<string, boolean>) {
    const listeners = new Map<string, ((event: MediaQueryListEvent) => void)[]>();
    const original = window.matchMedia;
    window.matchMedia = ((media: string) => ({
      matches: matches[media] ?? false,
      addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.set(media, [...(listeners.get(media) ?? []), listener]),
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    return {
      change: (media: string, value: boolean) =>
        listeners
          .get(media)
          ?.forEach((listener) => listener({ matches: value } as MediaQueryListEvent)),
      restore: () => (window.matchMedia = original),
    };
  }

  it('resolves system to whatever the engine reports, and follows it', () => {
    const media = fakeMedia({ '(prefers-color-scheme: dark)': true });
    try {
      configure();
      const theme = service();
      expect(theme.resolvedMode()).toBe('dark');

      media.change('(prefers-color-scheme: dark)', false);
      expect(theme.resolvedMode()).toBe('light');
    } finally {
      media.restore();
    }
  });

  it('resolves system contrast against prefers-contrast, and lets a choice override it', () => {
    const media = fakeMedia({ '(prefers-contrast: more)': true });
    try {
      configure();
      const theme = service();
      expect(theme.resolvedContrast()).toBe('more');
      // The scheme is a separate query, and does not follow this one.
      expect(theme.resolvedMode()).toBe('light');

      media.change('(prefers-contrast: more)', false);
      expect(theme.resolvedContrast()).toBe('standard');

      theme.contrast.set('more');
      expect(theme.resolvedContrast()).toBe('more');
    } finally {
      media.restore();
    }
  });

  it('cycles system → light → dark → system', () => {
    configure();
    const theme = service();

    theme.next();
    expect(theme.mode()).toBe('light');
    theme.next();
    expect(theme.mode()).toBe('dark');
    theme.next();
    expect(theme.mode()).toBe('system');
  });
});
