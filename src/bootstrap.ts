import { warning } from '@evershop/evershop/lib/log';
import { addProcessor } from '@evershop/evershop/lib/util/registry';
import { isMeilisearchConfigured } from './services/config.js';
import {
  type CollectionFilter,
  meilisearchKeywordFilter,
  relevanceSortFilter
} from './services/keywordFilter.js';
import { initialSync } from './services/syncProducts.js';

type BootstrapContext = {
  process?: 'main' | 'cronjob' | 'event' | 'import';
};

export default async (context: BootstrapContext = {}) => {
  if (!isMeilisearchConfigured()) {
    warning(
      'Meilisearch: no host configured (system.meilisearch.host or EVERSHOP_MEILISEARCH_HOST). The extension stays inactive.'
    );
    return;
  }

  // Storefront keyword search (/search and any collection filtered by `keyword`).
  // Priority 3 runs after the core filters (1) and pagination filters (2).
  // Admin grids keep the default SQL search.
  addProcessor(
    'productCollectionFilters',
    function (this: { isAdmin?: boolean }, filters: CollectionFilter[]) {
      if (this?.isAdmin) {
        return filters;
      }
      return [
        ...filters.map((filter) =>
          filter.key === 'keyword' ? meilisearchKeywordFilter(filter) : filter
        ),
        relevanceSortFilter
      ];
    },
    3
  );

  // Bootstrap runs in the web, event and cron processes and during `evershop build`.
  // Sync once, from the event process, which is the one that also runs the subscribers.
  if (context.process === 'event') {
    initialSync().catch(() => undefined);
  }
};
