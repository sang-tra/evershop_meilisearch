import type { EventSubscriber } from '@evershop/evershop/lib/event/subscriber';
import { removeProduct } from '../../services/syncProducts.js';

const removeDeletedProduct: EventSubscriber<'product_deleted'> = async (data) => {
  await removeProduct(data.product_id);
};

export default removeDeletedProduct;
