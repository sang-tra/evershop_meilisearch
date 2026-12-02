import { pool } from '@evershop/evershop/lib/postgres';

export interface ProductDocument {
  id: number;
  uuid: string;
  sku: string;
  price: number;
  name: string | null;
  description: string;
  short_description: string;
  meta_title: string | null;
  meta_description: string | null;
  meta_keywords: string | null;
  url_key: string | null;
  category: string | null;
  thumb_image: string | null;
  variant_group_id: number | null;
  status: boolean;
  visibility: boolean;
}

/**
 * Index settings. `id` is the primary key; only text fields are searchable.
 * status/visibility are kept as filterable attributes for direct API users —
 * the storefront search re-applies them in SQL anyway.
 */
export const PRODUCT_INDEX_SETTINGS = {
  searchableAttributes: [
    'name',
    'sku',
    'category',
    'short_description',
    'description',
    'meta_keywords',
    'meta_title',
    'meta_description',
    'url_key'
  ],
  filterableAttributes: ['status', 'visibility', 'variant_group_id', 'price'],
  sortableAttributes: ['price', 'name']
};

const BASE_SQL = `
  SELECT
    p.product_id AS id,
    p.uuid,
    p.sku,
    p.price,
    p.variant_group_id,
    p.status,
    p.visibility,
    pd.name,
    pd.description,
    pd.short_description,
    pd.meta_title,
    pd.meta_description,
    pd.meta_keywords,
    pd.url_key,
    cd.name AS category,
    img.thumb_image
  FROM product p
  LEFT JOIN product_description pd
    ON pd.product_description_product_id = p.product_id
  LEFT JOIN category_description cd
    ON cd.category_description_category_id = p.category_id
  LEFT JOIN LATERAL (
    SELECT thumb_image FROM product_image
    WHERE product_image_product_id = p.product_id AND is_main = TRUE
    LIMIT 1
  ) img ON TRUE
`;

/**
 * Product descriptions are stored as page-builder JSON (rows → columns →
 * Editor.js blocks) since EverShop 1.x; older ones may still be raw HTML.
 * Meilisearch needs plain text, so collect every text/html string and strip tags.
 */
export function toPlainText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  let data: unknown = value;
  if (typeof value === 'string') {
    try {
      data = JSON.parse(value);
    } catch {
      data = value;
    }
  }
  const parts: string[] = [];
  const walk = (node: unknown, key?: string) => {
    if (typeof node === 'string') {
      // Keep plain strings, skip ids/types/urls carried by the block JSON
      if (key === undefined || ['text', 'html', 'caption', 'content', 'title'].includes(key)) {
        parts.push(node);
      }
    } else if (Array.isArray(node)) {
      node.forEach((item) => walk(item, key === 'items' ? 'text' : undefined));
    } else if (node && typeof node === 'object') {
      Object.entries(node as Record<string, unknown>).forEach(([k, v]) => walk(v, k));
    }
  };
  walk(data);
  return parts
    .join(' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function toDocument(row: any): ProductDocument {
  return {
    id: Number(row.id),
    uuid: row.uuid,
    sku: row.sku,
    price: Number(row.price),
    name: row.name,
    description: toPlainText(row.description),
    short_description: toPlainText(row.short_description),
    meta_title: row.meta_title,
    meta_description: row.meta_description,
    meta_keywords: row.meta_keywords,
    url_key: row.url_key,
    category: row.category,
    thumb_image: row.thumb_image,
    variant_group_id: row.variant_group_id,
    status: row.status,
    visibility: row.visibility
  };
}

export async function loadProductDocument(
  productId: number
): Promise<ProductDocument | null> {
  const { rows } = await pool.query(`${BASE_SQL} WHERE p.product_id = $1`, [
    productId
  ]);
  return rows[0] ? toDocument(rows[0]) : null;
}

/** Keyset-paginated walk over every product, `batchSize` documents at a time. */
export async function* loadProductDocumentBatches(
  batchSize = 1000
): AsyncGenerator<ProductDocument[]> {
  let lastId = 0;
  while (true) {
    const { rows } = await pool.query(
      `${BASE_SQL} WHERE p.product_id > $1 ORDER BY p.product_id ASC LIMIT $2`,
      [lastId, batchSize]
    );
    if (rows.length === 0) {
      return;
    }
    yield rows.map(toDocument);
    lastId = Number(rows[rows.length - 1].id);
  }
}
