import { ConfigError, readConfigLiteral } from './config-file';

/**
 * The workspace's API settings, and where the client generated from them goes.
 *
 * Shared by the `codegen` schematic, which writes the settings, and the
 * `codegen` command, which reads them on every build. So nothing here may load
 * the schematics engine.
 */

/** The settings, at the workspace root: `export const API = { <app>: { spec } }`. */
export const API_CONFIG = 'api.config.ts';

/** orval's own config, for a workspace that has one: 22.14 and earlier wrote it. */
export const ORVAL_CONFIG = 'orval.config.ts';

/** Where an app's client is generated, relative to its root. Ignored by git. */
export const GENERATED_CLIENT = 'src/api/generated';

/**
 * Each app's OpenAPI document, by app, as `source` gives it: a path, a URL, or
 * `''` until someone sets it.
 */
export function readApiSpecs(source: string): Map<string, string> {
  const config = readConfigLiteral(source, 'API', API_CONFIG);
  const apps = Object.entries(config as Record<string, { spec?: unknown } | null>);
  return new Map(
    apps.map(([app, settings]) => {
      const spec = settings?.spec;
      if (typeof spec !== 'string') {
        throw new ConfigError(
          `API['${app}'] in ${API_CONFIG} must be { spec: '…' }, with the path or the URL ` +
            `of its OpenAPI document.`,
        );
      }
      return [app, spec];
    }),
  );
}

/** `OPENAPI_SPEC` and `back-office` → `OPENAPI_SPEC_BACK_OFFICE`. */
export function appSpecVariable(variable: string, app: string): string {
  return `${variable}_${app.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}`;
}
