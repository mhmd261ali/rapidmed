import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { formatMoney, latinRun, todayISO } from './format';
import type { Instrument, Pharmacy } from './types';

export type Draft = {
  id: number;
  name: string;
  category: string;
  summary: string;
  description: string;
  stock: number;
  quantity: string;
  price: string;
  discount: string;
};

export type PurchaseLine = {
  id: number;
  name: string;
  quantity: number;
  listPrice: number;
  discountPercent: number;
  unitPrice: number;
  lineTotal: number;
};

type PurchaseDraftValue = {
  pharmacy: Pharmacy | null;
  setPharmacy: (pharmacy: Pharmacy | null) => void;
  catalog: Instrument[];
  setCatalog: (catalog: Instrument[]) => void;
  lines: Draft[];
  setLines: (update: Draft[] | ((current: Draft[]) => Draft[])) => void;
  boughtOn: string;
  setBoughtOn: (value: string) => void;
  message: string | null;
  setMessage: (value: string | null) => void;
  resetLines: () => void;
};

const PurchaseDraftContext = createContext<PurchaseDraftValue | null>(null);

export function dollars(value: number) {
  return latinRun(`$${formatMoney(value).replace(/\u2066|\u2069/g, '')}`);
}

export function chargedPrice(listPrice: number, discountPercent: number) {
  const cents = Math.round(listPrice * 100);
  const keep = 10000 - Math.round(discountPercent * 100);
  return Math.round((cents * keep) / 10000) / 100;
}

export function readPrice(value: string) {
  const trimmed = value.trim();
  if (!trimmed || !/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  return Math.round(Number(trimmed) * 100) / 100;
}

export function readDiscount(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const amount = Math.round(Number(trimmed) * 100) / 100;
  if (amount > 100) return null;
  return amount;
}

export function readQuantity(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed === '0') return 0;
  if (!/^\d+$/.test(trimmed)) return null;
  const amount = Number(trimmed);
  if (amount > 100000) return null;
  return amount;
}

export function fromEquipment(item: Instrument): Draft {
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    summary: item.summary ?? '',
    description: item.description ?? '',
    stock: Number(item.quantity) || 0,
    quantity: '0',
    price: item.price == null ? '' : String(item.price),
    discount: '0',
  };
}

export function overStockError(line: Draft) {
  const quantity = readQuantity(line.quantity);
  if (quantity == null || quantity === 0) return null;
  const stock = Number(line.stock) || 0;
  return quantity > stock ? `Not enough stock for ${line.name}: only ${stock} left.` : null;
}

export function chosenItems(lines: Draft[]) {
  const items: PurchaseLine[] = [];
  for (const line of lines) {
    const quantity = readQuantity(line.quantity);
    if (quantity == null) return { error: 'Enter a quantity of at least 1.', items };
    if (quantity === 0) continue;
    const stockError = overStockError(line);
    if (stockError) return { error: stockError, items };
    const listPrice = readPrice(line.price);
    if (listPrice == null) return { error: 'Enter a price.', items };
    const discountPercent = readDiscount(line.discount);
    if (discountPercent == null) return { error: 'Enter a discount from 0 to 100.', items };
    const unitPrice = chargedPrice(listPrice, discountPercent);
    items.push({
      id: line.id,
      name: line.name,
      quantity,
      listPrice,
      discountPercent,
      unitPrice,
      lineTotal: Math.round(unitPrice * quantity * 100) / 100,
    });
  }
  if (items.length === 0) return { error: 'Add at least one item.', items };
  return { error: null, items };
}

export function PurchaseDraftProvider({ children }: { children: ReactNode }) {
  const [pharmacy, setPharmacy] = useState<Pharmacy | null>(null);
  const [catalog, setCatalog] = useState<Instrument[]>([]);
  const [lines, setLines] = useState<Draft[]>([]);
  const [boughtOn, setBoughtOn] = useState(todayISO());
  const [message, setMessage] = useState<string | null>(null);

  const value = useMemo<PurchaseDraftValue>(
    () => ({
      pharmacy,
      setPharmacy,
      catalog,
      setCatalog,
      lines,
      setLines,
      boughtOn,
      setBoughtOn,
      message,
      setMessage,
      resetLines() {
        setLines(catalog.map(fromEquipment));
        setBoughtOn(todayISO());
      },
    }),
    [pharmacy, catalog, lines, boughtOn, message],
  );

  return <PurchaseDraftContext.Provider value={value}>{children}</PurchaseDraftContext.Provider>;
}

export function usePurchaseDraft() {
  const value = useContext(PurchaseDraftContext);
  if (!value) throw new Error('Purchase draft is unavailable.');
  return value;
}
