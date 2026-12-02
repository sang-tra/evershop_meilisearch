import { getConfig } from '@evershop/evershop/lib/util/getConfig';
import { getEnv } from '@evershop/evershop/lib/util/getEnv';

export enum SyncMode {
  /** Build the index on start only when it does not exist yet (default). */
  ENABLE = 'ENABLE',
  /** Never touch the index: no initial sync, no per-product updates. */
  DISABLE = 'DISABLE',
  /** Rebuild the whole index on every start. */
  FORCE_UPSERT = 'FORCE_UPSERT'
}

export interface MeilisearchConfig {
  host: string | undefined;
  apiKey: string | undefined;
  indexName: string;
  syncMode: SyncMode;
  /** Max product ids taken from Meilisearch for one storefront search. */
  maxHits: number;
  /** Per-request HTTP timeout (ms), so a hung Meilisearch cannot hang /search. */
  timeout: number;
}

// getConfig is typed against the core config shape; extension keys are not part of it.
const readConfig = (path: string): any => (getConfig as any)(path);

const pick = (...values: unknown[]): string | undefined => {
  const found = values.find((v) => v !== undefined && v !== null && v !== '');
  return found === undefined ? undefined : String(found);
};

let cached: MeilisearchConfig | undefined;

/**
 * Settings come from `system.meilisearch.*` in config/*.json, then env vars.
 * The 1.x keys (`meilisearch.config.*`) are still read so old installs keep working.
 */
export function getMeilisearchConfig(): MeilisearchConfig {
  if (cached) {
    return cached;
  }
  const syncMode = pick(
    readConfig('system.meilisearch.syncMode'),
    readConfig('meilisearch.config.flagLoadProducts'),
    getEnv('EVERSHOP_MEILISEARCH_FLAG_LOAD_PRODUCTS')
  );
  const maxHits = parseInt(
    pick(
      readConfig('system.meilisearch.maxHits'),
      getEnv('EVERSHOP_MEILISEARCH_MAX_HITS')
    ) || '1000',
    10
  );
  const timeout = parseInt(
    pick(
      readConfig('system.meilisearch.timeout'),
      getEnv('EVERSHOP_MEILISEARCH_TIMEOUT')
    ) || '5000',
    10
  );
  cached = {
    host: pick(
      readConfig('system.meilisearch.host'),
      readConfig('meilisearch.config.host'),
      getEnv('EVERSHOP_MEILISEARCH_HOST')
    ),
    apiKey: pick(
      readConfig('system.meilisearch.apiKey'),
      readConfig('meilisearch.config.apiKey'),
      getEnv('EVERSHOP_MEILISEARCH_API_KEY')
    ),
    indexName:
      pick(
        readConfig('system.meilisearch.indexName'),
        getEnv('EVERSHOP_MEILISEARCH_INDEX')
      ) || 'products',
    syncMode: Object.values(SyncMode).includes(syncMode as SyncMode)
      ? (syncMode as SyncMode)
      : SyncMode.ENABLE,
    maxHits: maxHits > 0 ? maxHits : 1000,
    timeout: timeout > 0 ? timeout : 5000
  };
  return cached;
}

/** The extension is usable only when a host is configured. */
export function isMeilisearchConfigured(): boolean {
  return Boolean(getMeilisearchConfig().host);
}

export function isSyncEnabled(): boolean {
  return (
    isMeilisearchConfigured() &&
    getMeilisearchConfig().syncMode !== SyncMode.DISABLE
  );
}
