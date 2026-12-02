import { error } from '@evershop/evershop/lib/log';
import { getMeilisearchConfig } from './config.js';
import { meiliSearchService } from './meilisearch.js';
import { rebuildProductIndexInBackground } from './syncProducts.js';

type FilterCallback = (
  this: { isAdmin: boolean; pool: unknown },
  query: any,
  operation: string,
  value: string,
  currentFilters: Array<{ key: string; operation: string; value: unknown }>
) => unknown;

export interface CollectionFilter {
  key: string;
  operation: string[];
  callback: FilterCallback;
}

/** Ids Meilisearch matched for a query, in relevance order, per SQL query object. */
const rankedIds = new WeakMap<object, number[]>();

export async function searchProductIds(keyword: string): Promise<number[]> {
  const { indexName, maxHits } = getMeilisearchConfig();
  const result = await meiliSearchService.searchDocuments<{ id: number }>({
    indexName,
    query: keyword,
    options: { limit: maxHits, attributesToRetrieve: ['id'] }
  });
  return result.hits
    .map((hit) => Number(hit.id))
    .filter((id) => Number.isInteger(id) && id > 0);
}

/**
 * Replaces the core `keyword` filter (Postgres full-text) with Meilisearch:
 * Meilisearch returns the matching product ids, and the collection query
 * keeps applying status, visibility, stock, price, category and paging in SQL.
 * Falls back to the core filter when Meilisearch cannot be reached.
 */
export function meilisearchKeywordFilter(core: CollectionFilter): CollectionFilter {
  return {
    ...core,
    callback: async function (query, operation, value, currentFilters) {
      let ids: number[];
      try {
        ids = await searchProductIds(String(value));
      } catch (e: any) {
        error('Meilisearch: search failed, using the default keyword search');
        error(e);
        // The index is gone (e.g. Meilisearch restarted without its data):
        // rebuild it so search recovers without restarting the store.
        if (e?.cause?.code === 'index_not_found') {
          rebuildProductIndexInBackground();
        }
        return core.callback.call(this, query, operation, value, currentFilters);
      }
      if (ids.length === 0) {
        query.getWhere().addRaw('AND', '1 = 0');
      } else {
        query.andWhere('product.product_id', 'IN', ids);
        rankedIds.set(query, ids);
      }
      currentFilters.push({ key: 'keyword', operation, value });
    }
  };
}

/**
 * Runs after every other filter. When the shopper did not pick a sort order
 * (`ob`), results follow Meilisearch relevance instead of newest-first.
 */
export const relevanceSortFilter: CollectionFilter = {
  key: '*',
  operation: ['eq'],
  callback: (query, _operation, _value, currentFilters) => {
    const ids = rankedIds.get(query);
    if (!ids || currentFilters.some((f) => f.key === 'ob')) {
      return;
    }
    // The query builder quotes plain column names, so set the raw expression
    // directly. Ids are integers validated in searchProductIds.
    query._orderBy._field = `array_position(ARRAY[${ids.join(',')}]::int[], "product"."product_id")`;
    query._orderBy._direction = 'ASC';
  }
};
