import { Slot } from 'expo-router';

import { PurchaseDraftProvider } from '../../../lib/purchaseDraft';

export default function PurchaseLayout() {
  return (
    <PurchaseDraftProvider>
      <Slot />
    </PurchaseDraftProvider>
  );
}
