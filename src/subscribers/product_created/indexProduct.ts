import type { EventSubscriber } from '@evershop/evershop/lib/event/subscriber';
import { indexProduct } from '../../services/syncProducts.js';

const indexCreatedProduct: EventSubscriber<'product_created'> = async (data) => {
  await indexProduct(data.product_id);
};

export default indexCreatedProduct;
