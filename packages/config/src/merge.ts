import { configSchema, type AppConfig, type DeepPartial } from './schema';
import { defaultConfig } from './defaults';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

export function mergeConfig<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return (patch === undefined ? base : patch) as T;
  }

  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const current = (base as Record<string, unknown>)[key];
    if (isPlainObject(current) && isPlainObject(value)) {
      result[key] = mergeConfig(current, value);
    } else {
      result[key] = value;
    }
  }
  return result as T;
}

export function withDefaults(patch: DeepPartial<AppConfig> | unknown): AppConfig {
  return mergeConfig(defaultConfig, patch);
}

export function parseConfig(raw: unknown): AppConfig {
  const merged = mergeConfig(defaultConfig, isPlainObject(raw) ? raw : {});
  return configSchema.parse(merged);
}

export function serializeConfig(config: AppConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function sketchbookPolicyForRoot(
  config: AppConfig,
  rootPath: string,
): AppConfig['photos']['sketchbook'] {
  const normalized = rootPath.replace(/\\/g, '/').toLowerCase();
  const root = config.library.roots.find(
    (entry) => entry.path.replace(/\\/g, '/').toLowerCase() === normalized,
  );
  return root?.photos?.sketchbook ?? config.photos.sketchbook;
}

export type ConfigImpact = 'none' | 'scan';

export function configScanImpact(previous: AppConfig, next: AppConfig): ConfigImpact {
  const scanKeys = JSON.stringify({
    library: previous.library,
    photos: previous.photos,
    dating: previous.dating,
  });
  const nextScanKeys = JSON.stringify({
    library: next.library,
    photos: next.photos,
    dating: next.dating,
  });
  return scanKeys === nextScanKeys ? 'none' : 'scan';
}
