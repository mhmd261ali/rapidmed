import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { Screen } from '../../components/Screen';
import { Banner, Button, Field, PageTitle, font } from '../../components/ui';
import { api } from '../../lib/api';
import { formatLong, formatMoney, latinRun } from '../../lib/format';
import { plural, useI18n } from '../../lib/i18n';
import { usePurchaseCounts } from '../../lib/purchaseCounts';
import type { PharmacyOrder } from '../../lib/types';

function dollars(value: number | null | undefined) {
  return latinRun(`$${formatMoney(value).replace(/\u2066|\u2069/g, '')}`);
}

function matchesQuery(order: PharmacyOrder, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    order.pharmacyName || '',
    order.boughtOn,
    formatLong(order.boughtOn),
    String(order.total),
    ...order.items.flatMap((item) => [item.name, String(item.quantity), String(item.lineTotal)]),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

export default function PreparedPurchasesScreen() {
  const { t, nameAlign } = useI18n();
  const router = useRouter();
  const { refreshPurchaseCounts } = usePurchaseCounts();
  const [orders, setOrders] = useState<PharmacyOrder[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const shown = useMemo(() => orders.filter((order) => matchesQuery(order, query)), [orders, query]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api.preparedPharmacyOrders();
      setOrders(data.orders);
      await refreshPurchaseCounts();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load prepared purchases.');
    }
  }, [refreshPurchaseCounts]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function markDelivered(order: PharmacyOrder) {
    setBusyId(order.id);
    setError(null);
    setMessage(null);
    try {
      await api.approvePharmacyOrder(order.id);
      setMessage(t('Marked {total} for {name} as delivered.', { total: dollars(order.total), name: order.pharmacyName || '' }));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not mark the purchase as delivered.');
    } finally {
      setBusyId(null);
    }
  }

  async function cancel(order: PharmacyOrder) {
    setBusyId(order.id);
    setError(null);
    setMessage(null);
    try {
      await api.cancelPharmacyOrder(order.id);
      setMessage(t('Cancelled the purchase for {name}.', { name: order.pharmacyName || '' }));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not cancel the purchase.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Screen>
      <PageTitle
        kicker="Purchase"
        title="Prepared purchases"
        detail="Confirm delivery to move a prepared purchase to delivered purchases, or cancel it."
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {message ? <Banner tone="ok">{message}</Banner> : null}

      <Field
        label="Search"
        value={query}
        onChangeText={setQuery}
        placeholder="Search by pharmacy or item"
        autoCapitalize="none"
      />

      {orders.length === 0 ? (
        <Text style={font.sans} className="text-base text-mute">
          {t('No prepared purchases.')}
        </Text>
      ) : shown.length === 0 ? (
        <Text style={font.sans} className="text-base text-mute">
          {t('No prepared purchases match that search.')}
        </Text>
      ) : (
        shown.map((order) => {
          const busy = busyId === order.id;
          return (
            <View key={order.id} className="mb-4 rounded-2xl border border-line bg-card p-4">
              <View className="mb-3 flex-row items-start justify-between">
                <View className="me-3 flex-1">
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => order.pharmacyId != null && router.push(`/pharmacies/${order.pharmacyId}`)}
                  >
                    <Text style={[font.semibold, nameAlign]} className="text-lg text-ink">
                      {order.pharmacyName}
                    </Text>
                  </Pressable>
                  <Text style={[font.sans, nameAlign]} className="mt-1 text-sm text-mute">
                    {formatLong(order.boughtOn)} · {plural(order.items.length, '1 item', '{n} items')} · {t('Prepared')}
                  </Text>
                </View>
                <Text style={font.semibold} className="text-lg text-pine">
                  {dollars(order.total)}
                </Text>
              </View>

              <View className="mb-2 flex-row border-b border-line pb-2">
                <Text style={font.medium} className="flex-1 text-xs uppercase tracking-widest text-moss">
                  {t('Item')}
                </Text>
                <Text style={[font.medium, { width: 72, textAlign: 'right' }]} className="text-xs uppercase tracking-widest text-moss">
                  {t('Number')}
                </Text>
                <Text style={[font.medium, { width: 96, textAlign: 'right' }]} className="text-xs uppercase tracking-widest text-moss">
                  {t('Total')}
                </Text>
              </View>
              {order.items.map((item) => (
                <View key={item.id} className="flex-row items-center border-b border-line py-2">
                  <Text style={[font.sans, nameAlign]} className="flex-1 text-sm text-ink">
                    {item.name}
                  </Text>
                  <Text style={[font.sans, { width: 72, textAlign: 'right' }]} className="text-sm text-ink">
                    {latinRun(item.quantity)}
                  </Text>
                  <Text style={[font.sans, { width: 96, textAlign: 'right' }]} className="text-sm text-ink">
                    {dollars(item.lineTotal)}
                  </Text>
                </View>
              ))}

              <View className="mt-4 flex-row flex-wrap" style={{ gap: 10, direction: 'ltr' }}>
                <View className="flex-1" style={{ minWidth: 140 }}>
                  <Button label="Mark delivered" tone="primary" disabled={busy} onPress={() => void markDelivered(order)} />
                </View>
                <View className="flex-1" style={{ minWidth: 140 }}>
                  <Button label="Cancel" tone="danger" disabled={busy} onPress={() => void cancel(order)} />
                </View>
              </View>
            </View>
          );
        })
      )}
    </Screen>
  );
}
