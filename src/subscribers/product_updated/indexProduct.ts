import type { EventSubscriber } from '@evershop/evershop/lib/event/subscriber';
import { indexProduct } from '../../services/syncProducts.js';

// product_updated also fires when only the description, images or stock change:
// updateProduct touches the product row so its trigger always runs.
const indexUpdatedProduct: EventSubscriber<'product_updated'> = async (data) => {
  await indexProduct(data.product_id);
};

export default indexUpdatedProduct;
