# Meilisearch for EverShop

Replaces the storefront keyword search of EverShop with [Meilisearch](https://www.meilisearch.com/) (typo tolerance, relevance ranking) and keeps the product index in sync.

## Requirements

- EverShop **2.4.0** or higher (for EverShop 1.x use `evershop_meilisearch@1`)
- Node.js 20.19+
- Meilisearch 1.x (tested with 1.13)

## How it works

- The core `/search` page is kept as is (price, image, stock, sorting, paging, filters). The extension only replaces the `keyword` filter of the storefront product collection: Meilisearch returns the matching product ids, and EverShop still applies status, visibility, stock, price and category rules in SQL.
- With no sort order picked (`ob`), results follow Meilisearch relevance.
- If Meilisearch cannot be reached, the search falls back to EverShop's default Postgres search.
- Admin product grids keep the default search.
- Products are indexed on `product_created` / `product_updated` and removed on `product_deleted`. Descriptions (page-builder JSON) are indexed as plain text, together with name, SKU, category, short description and meta fields.

## Installation

### 1. Install

```bash
npm install evershop_meilisearch
```

### 2. Enable the extension

In `config/default.json` (or `production.json`):

```json
{
  "system": {
    "extensions": [
      {
        "name": "meilisearch",
        "resolve": "node_modules/evershop_meilisearch",
        "enabled": true,
        "priority": 10
      }
    ],
    "meilisearch": {
      "host": "https://your-meilisearch-host",
      "indexName": "products"
    }
  }
}
```

Note: `resolve` points at the package folder, not `dist` (EverShop 2.x adds `dist` itself).

### 3. Set the key

In `.env` (env vars are used when the config key is not set):

```bash
EVERSHOP_MEILISEARCH_HOST="https://your-meilisearch-host"
EVERSHOP_MEILISEARCH_API_KEY="your-key"
```

Without a host the extension logs a warning and stays inactive; the store keeps working.

## Options

| Config (`system.meilisearch.*`) | Env | Default | |
|---|---|---|---|
| `host` | `EVERSHOP_MEILISEARCH_HOST` | — | Required |
| `apiKey` | `EVERSHOP_MEILISEARCH_API_KEY` | — | Needs search + documents + indexes + tasks rights |
| `indexName` | `EVERSHOP_MEILISEARCH_INDEX` | `products` | Use a different name per store when stores share one Meilisearch |
| `syncMode` | `EVERSHOP_MEILISEARCH_FLAG_LOAD_PRODUCTS` | `ENABLE` | `ENABLE`: build the index on start if missing. `FORCE_UPSERT`: rebuild on every start. `DISABLE`: never write to the index |
| `maxHits` | `EVERSHOP_MEILISEARCH_MAX_HITS` | `1000` | Max results one search can return |
| `timeout` | `EVERSHOP_MEILISEARCH_TIMEOUT` | `5000` | HTTP timeout per request (ms). When Meilisearch does not answer in time, search falls back to Postgres |

If the index disappears (e.g. Meilisearch restarted without its data), the first search falls back to Postgres and starts a rebuild in the background.

The initial sync runs in EverShop's event process, after start (not during `evershop build`). A rebuild of an existing index is built under `<indexName>_rebuild` and swapped in, so search keeps working meanwhile.

## Using the service in code

```ts
import { meiliSearchService, rebuildProductIndex, searchProductIds } from 'evershop_meilisearch';

const ids = await searchProductIds('coffee cup');
await rebuildProductIndex();
const client = meiliSearchService.getClient(); // the raw Meilisearch client
```

`meiliSearchService` methods: `getIndex`, `findIndex`, `getIndexs`, `createIndex`, `updateIndex`, `updateSettingsOfIndex`, `deleteIndex`, `deleteIndexIfExists`, `searchDocuments`, `createDocuments`, `updateDocuments`, `deleteDocumentById`, `deleteDocumentsByIndexName`. Writes wait for the Meilisearch task and throw if it fails.

## Upgrading from 1.x

- Change `resolve` from `node_modules/evershop_meilisearch/dist` to `node_modules/evershop_meilisearch`.
- The `system.search_engine` setting and the `searchEngine` registry value are gone; import the service instead.
- The custom search page, search box and `meilisearchProducts` GraphQL query are gone: the core search page uses Meilisearch directly.
- Old config keys (`meilisearch.config.*`) and env vars still work.
