import { error, info } from '@evershop/evershop/lib/log';
import { getMeilisearchConfig, isSyncEnabled, SyncMode } from './config.js';
import { meiliSearchService } from './meilisearch.js';
import {
  loadProductDocument,
  loadProductDocumentBatches,
  PRODUCT_INDEX_SETTINGS
} from './productDocuments.js';

async function fillIndex(indexName: string): Promise<number> {
  await meiliSearchService.createIndex({
    name: indexName,
    options: { primaryKey: 'id' }
  });
  await meiliSearchService.updateSettingsOfIndex({
    name: indexName,
    settings: PRODUCT_INDEX_SETTINGS
  });
  let count = 0;
  for await (const batch of loadProductDocumentBatches()) {
    await meiliSearchService.createDocuments({ indexName, payload: batch });
    count += batch.length;
  }
  return count;
}

let rebuilding: Promise<void> | null = null;

/** Starts a rebuild in the background unless one is already running in this process. */
export function rebuildProductIndexInBackground(): void {
  if (rebuilding || !isSyncEnabled()) {
    return;
  }
  rebuilding = rebuildProductIndex()
    .catch((e) => {
      error('Meilisearch: product index rebuild failed');
      error(e);
    })
    .finally(() => {
      rebuilding = null;
    });
}

/**
 * Builds the product index. With an existing index it builds a fresh copy
 * under `<index>_rebuild` and swaps it in, so search keeps answering while
 * the rebuild runs.
 */
export async function rebuildProductIndex(): Promise<void> {
  const { indexName } = getMeilisearchConfig();
  const existing = await meiliSearchService.findIndex(indexName);
  if (!existing) {
    const count = await fillIndex(indexName);
    info(`Meilisearch: indexed ${count} products into "${indexName}"`);
    return;
  }
  const tmpName = `${indexName}_rebuild`;
  await meiliSearchService.deleteIndexIfExists(tmpName);
  const count = await fillIndex(tmpName);
  const client = meiliSearchService.getClient();
  // No `rename` field: the client types require it, but Meilisearch < 1.18
  // rejects it, and leaving it out means a plain swap on every version.
  const swap = await client
    .swapIndexes([{ indexes: [indexName, tmpName] } as any])
    .waitTask({ timeout: 60 * 1000 });
  if (swap.status === 'failed') {
    throw new Error(`Meilisearch: index swap failed: ${swap.error?.message}`);
  }
  await meiliSearchService.deleteIndexIfExists(tmpName);
  info(`Meilisearch: rebuilt "${indexName}" with ${count} products`);
}

/** Runs on start: builds the index if missing, or always with FORCE_UPSERT. */
export async function initialSync(): Promise<void> {
  if (!isSyncEnabled()) {
    return;
  }
  const { indexName, syncMode } = getMeilisearchConfig();
  try {
    const existing = await meiliSearchService.findIndex(indexName);
    if (existing && syncMode !== SyncMode.FORCE_UPSERT) {
      // Keep settings current when the extension is upgraded
      await meiliSearchService.updateSettingsOfIndex({
        name: indexName,
        settings: PRODUCT_INDEX_SETTINGS
      });
      return;
    }
    await rebuildProductIndex();
  } catch (e) {
    error(`Meilisearch: initial product sync failed`);
    error(e);
  }
}

export async function indexProduct(productId: number): Promise<void> {
  if (!isSyncEnabled()) {
    return;
  }
  const document = await loadProductDocument(productId);
  if (!document) {
    return;
  }
  await meiliSearchService.createDocuments({
    indexName: getMeilisearchConfig().indexName,
    payload: [document]
  });
}

export async function removeProduct(productId: number): Promise<void> {
  if (!isSyncEnabled()) {
    return;
  }
  await meiliSearchService.deleteDocumentById({
    indexName: getMeilisearchConfig().indexName,
    id: productId
  });
}
