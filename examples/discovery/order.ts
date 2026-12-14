type Line = { cents: number; sku: string };
type Order = { items: Line[]; shipped?: boolean };

export function summary(order: Order) {
  const current = order;
  const { items: lines } = current;
  return lines.reduce((total, { cents: price }) => total + price, 0);
}

export const badge = ({ shipped }: Order) => shipped ? 'sent' : 'pending';

export function first(order: Order) {
  const line = order.items[0];
  return line?.cents;
}

export function dynamic(order: Order, key: keyof Order) {
  return order[key];
}
