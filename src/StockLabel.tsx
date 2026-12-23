import type { StockState } from './listing-record';

/** The literal stock words, styled the same on every screen. The text never depends on colour. */
export function StockLabel({ stock, id }: { stock: StockState; id?: string }) {
  return <span id={id} className={stock === 'Available' ? 'stock available' : 'stock sold-out'}>{stock}</span>;
}
