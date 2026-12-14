import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'expo-router';

import { api } from './api';

type PurchaseCountsValue = {
  preparedCount: number;
  deliveredCount: number;
  refreshPurchaseCounts: () => Promise<void>;
};

const PurchaseCountsContext = createContext<PurchaseCountsValue | null>(null);

export function PurchaseCountsProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [preparedCount, setPreparedCount] = useState(0);
  const [deliveredCount, setDeliveredCount] = useState(0);

  const refreshPurchaseCounts = useCallback(async () => {
    try {
      const [prepared, delivered] = await Promise.all([api.preparedPharmacyOrders(), api.deliveredPharmacyOrders()]);
      setPreparedCount(prepared.orders.length);
      setDeliveredCount(delivered.orders.length);
    } catch {
      // Keep the last known counts if the request fails.
    }
  }, []);

  useEffect(() => {
    void refreshPurchaseCounts();
  }, [pathname, refreshPurchaseCounts]);

  const value = useMemo(
    () => ({
      preparedCount,
      deliveredCount,
      refreshPurchaseCounts,
    }),
    [preparedCount, deliveredCount, refreshPurchaseCounts],
  );

  return <PurchaseCountsContext.Provider value={value}>{children}</PurchaseCountsContext.Provider>;
}

export function usePurchaseCounts() {
  const value = useContext(PurchaseCountsContext);
  if (!value) throw new Error('usePurchaseCounts must be used inside PurchaseCountsProvider.');
  return value;
}
