export { MeiliSearchService, meiliSearchService } from './services/meilisearch.js';
export {
  getMeilisearchConfig,
  isMeilisearchConfigured,
  SyncMode
} from './services/config.js';
export {
  indexProduct,
  rebuildProductIndex,
  removeProduct
} from './services/syncProducts.js';
export { searchProductIds } from './services/keywordFilter.js';
export { PRODUCT_INDEX_SETTINGS, toPlainText } from './services/productDocuments.js';
