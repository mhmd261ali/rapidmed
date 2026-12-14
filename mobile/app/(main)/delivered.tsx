import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { Screen } from '../../components/Screen';
import { Banner, Button, DateField, Field, PageTitle, font } from '../../components/ui';
import { api } from '../../lib/api';
import { formatLong, formatMoney, latinRun, todayISO } from '../../lib/format';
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

export default function DeliveredPurchasesScreen() {
  const { t, nameAlign } = useI18n();
  const router = useRouter();
  const { refreshPurchaseCounts } = usePurchaseCounts();
  const [orders, setOrders] = useState<PharmacyOrder[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [dates, setDates] = useState<Record<number, string>>({});
  const shown = useMemo(() => orders.filter((order) => matchesQuery(order, query)), [orders, query]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api.deliveredPharmacyOrders();
      setOrders(data.orders);
      setAmounts(Object.fromEntries(data.orders.map((order) => [order.id, String(order.amountDue ?? order.total)])));
      setDates((current) => {
        const next: Record<number, string> = {};
        for (const order of data.orders) {
          next[order.id] = current[order.id] || todayISO();
        }
        return next;
      });
      await refreshPurchaseCounts();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load delivered purchases.');
    }
  }, [refreshPurchaseCounts]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function addPayment(order: PharmacyOrder) {
    const due = order.amountDue ?? order.total;
    const raw = (amounts[order.id] ?? '').trim();
    const amount = Number(raw);
    const paidOn = dates[order.id] || todayISO();
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('Enter a payment amount.'));
      return;
    }
    if (amount - due > 0.009) {
      setError(t('Payment is more than the amount due.'));
      return;
    }
    setBusyId(order.id);
    setError(null);
    setMessage(null);
    try {
      const data = await api.addPharmacyOrderPayment(order.id, { amount, paidOn });
      if (data.order.status === 'paid') {
        setMessage(
          t('Marked {total} for {name} as paid. Added to income and documents.', {
            total: dollars(order.total),
            name: order.pharmacyName || '',
          }),
        );
      } else {
        setMessage(
          t('Recorded {amount} for {name}. {due} still due.', {
            amount: dollars(amount),
            name: order.pharmacyName || '',
            due: dollars(data.order.amountDue ?? 0),
          }),
        );
      }
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not record the payment.');
    } finally {
      setBusyId(null);
    }
  }

  async function payRemaining(order: PharmacyOrder) {
    setBusyId(order.id);
    setError(null);
    setMessage(null);
    try {
      await api.finishPharmacyOrder(order.id, { paidOn: dates[order.id] || todayISO() });
      setMessage(
        t('Marked {total} for {name} as paid. Added to income and documents.', {
          total: dollars(order.total),
          name: order.pharmacyName || '',
        }),
      );
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not mark the purchase as paid.');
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
        title="Delivered purchases"
        detail="Record one or more payments until the purchase is fully paid. Stock and income update when it is paid in full."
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
          {t('No delivered purchases.')}
        </Text>
      ) : shown.length === 0 ? (
        <Text style={font.sans} className="text-base text-mute">
          {t('No delivered purchases match that search.')}
        </Text>
      ) : (
        shown.map((order) => {
          const busy = busyId === order.id;
          const paid = order.amountPaid ?? 0;
          const due = order.amountDue ?? order.total;
          const payments = order.payments ?? [];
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
                    {formatLong(order.boughtOn)} · {plural(order.items.length, '1 item', '{n} items')} · {t('Delivered')}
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

              <View className="mt-3 rounded-xl bg-sand px-3 py-3">
                <Text style={font.medium} className="text-sm text-pine">
                  {t('Paid {paid} of {total}', { paid: dollars(paid), total: dollars(order.total) })}
                </Text>
                <Text style={font.sans} className="mt-1 text-sm text-mute">
                  {t('Still due')} · {dollars(due)}
                </Text>
              </View>

              {payments.length > 0 ? (
                <View className="mt-3">
                  <Text style={font.medium} className="mb-2 text-xs uppercase tracking-widest text-moss">
                    {t('Payments')}
                  </Text>
                  {payments.map((payment) => (
                    <View key={payment.id} className="mb-1 flex-row items-center justify-between">
                      <Text style={font.sans} className="text-sm text-mute">
                        {formatLong(payment.paidOn)}
                        {payment.note ? ` · ${payment.note}` : ''}
                      </Text>
                      <Text style={font.medium} className="text-sm text-ink">
                        {dollars(payment.amount)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <View className="mt-3">
                <Field
                  label="Payment amount"
                  value={amounts[order.id] ?? ''}
                  onChangeText={(value) => setAmounts((current) => ({ ...current, [order.id]: value }))}
                  placeholder={String(due)}
                  keyboardType="decimal-pad"
                />
                <DateField
                  label="Payment date"
                  value={dates[order.id] || todayISO()}
                  onChange={(value) => setDates((current) => ({ ...current, [order.id]: value }))}
                  max={todayISO()}
                />
              </View>

              <View className="mt-2 flex-row flex-wrap" style={{ gap: 10, direction: 'ltr' }}>
                <View className="flex-1" style={{ minWidth: 140 }}>
                  <Button label="Add payment" tone="primary" disabled={busy} onPress={() => void addPayment(order)} />
                </View>
                <View className="flex-1" style={{ minWidth: 140 }}>
                  <Button label="Pay remaining" tone="pine" disabled={busy || due <= 0} onPress={() => void payRemaining(order)} />
                </View>
                <View className="flex-1" style={{ minWidth: 140 }}>
                  <Button label="Cancel" tone="danger" disabled={busy || paid > 0} onPress={() => void cancel(order)} />
                </View>
              </View>
            </View>
          );
        })
      )}
    </Screen>
  );
}
