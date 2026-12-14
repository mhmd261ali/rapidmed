import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { Screen } from '../../../../components/Screen';
import { Banner, PageTitle, font } from '../../../../components/ui';
import { api } from '../../../../lib/api';
import { formatLong, formatMoney, latinRun } from '../../../../lib/format';
import { plural, useI18n } from '../../../../lib/i18n';
import type { Pharmacy, PharmacyOrder, PharmacyOrderStatus } from '../../../../lib/types';

function dollars(value: number) {
  return latinRun(`$${formatMoney(value).replace(/\u2066|\u2069/g, '')}`);
}

function statusLabel(status: PharmacyOrderStatus) {
  if (status === 'prepared') return 'Prepared';
  if (status === 'delivered') return 'Delivered';
  if (status === 'paid') return 'Paid';
  return 'Cancelled';
}

export default function PharmacyYearHistoryScreen() {
  const params = useLocalSearchParams<{ id: string; year?: string }>();
  const pharmacyId = Number(params.id);
  const router = useRouter();
  const { t, nameAlign } = useI18n();
  const currentYear = new Date().getFullYear();
  const initialYear = Number(params.year);
  const [year, setYear] = useState(Number.isInteger(initialYear) ? initialYear : currentYear);
  const [pharmacy, setPharmacy] = useState<Pharmacy | null>(null);
  const [orders, setOrders] = useState<PharmacyOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const yearOrders = useMemo(
    () => orders.filter((order) => Number(order.boughtOn.slice(0, 4)) === year),
    [orders, year],
  );

  const yearSpent = useMemo(
    () =>
      Math.round(
        yearOrders.filter((order) => order.status === 'paid').reduce((sum, order) => sum + order.total, 0) * 100,
      ) / 100,
    [yearOrders],
  );

  const yearBounds = useMemo(() => {
    if (orders.length === 0) return { min: currentYear, max: currentYear };
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const order of orders) {
      const value = Number(order.boughtOn.slice(0, 4));
      if (value < min) min = value;
      if (value > max) max = value;
    }
    return { min: Math.min(min, currentYear), max: Math.max(max, currentYear) };
  }, [orders, currentYear]);

  const load = useCallback(async () => {
    if (!Number.isInteger(pharmacyId)) {
      setError('Choose a pharmacy.');
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const data = await api.pharmacy(pharmacyId);
      setPharmacy(data.pharmacy);
      setOrders(data.orders);
    } catch (reason) {
      setPharmacy(null);
      setError(reason instanceof Error ? reason.message : 'Could not load this pharmacy.');
    } finally {
      setLoading(false);
    }
  }, [pharmacyId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <Screen>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/pharmacies/${pharmacyId}`)}
        className="mb-4 self-start"
      >
        <Text style={font.medium} className="text-sm text-moss">
          {t('Back to pharmacy')}
        </Text>
      </Pressable>
      {loading ? (
        <Text style={font.sans} className="text-mute">
          {t('Opening the history…')}
        </Text>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {pharmacy ? (
        <View>
          <PageTitle
            kicker="Purchase history"
            raw
            title={pharmacy.name}
            detail={t('All purchases in {year}', { year })}
          />

          <View className="mb-4 flex-row items-center justify-between">
            <Pressable
              accessibilityRole="button"
              disabled={year <= yearBounds.min}
              onPress={() => setYear((value) => value - 1)}
              className="rounded-full border border-line bg-card px-4 py-2"
              style={{ opacity: year <= yearBounds.min ? 0.4 : 1 }}
            >
              <Text style={font.medium} className="text-sm text-ink">
                {t('Previous')}
              </Text>
            </Pressable>
            <Text style={font.semibold} className="text-base text-ink">
              {latinRun(year)}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={year >= yearBounds.max}
              onPress={() => setYear((value) => value + 1)}
              className="rounded-full border border-line bg-card px-4 py-2"
              style={{ opacity: year >= yearBounds.max ? 0.4 : 1 }}
            >
              <Text style={font.medium} className="text-sm text-ink">
                {t('Next')}
              </Text>
            </Pressable>
          </View>

          <Text style={[font.sans, nameAlign]} className="mb-4 text-base text-mute">
            {t('Spent this year')} · {dollars(yearSpent)} · {plural(yearOrders.length, '1 purchase', '{n} purchases')}
          </Text>

          {yearOrders.length === 0 ? (
            <Text style={font.sans} className="mb-6 text-base text-mute">
              {t('No purchases this year.')}
            </Text>
          ) : (
            yearOrders.map((order) => (
              <View key={order.id} className="mb-3 rounded-2xl border border-line bg-card p-4">
                <View className="mb-3 flex-row items-start justify-between">
                  <View className="me-3 flex-1">
                    <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                      {formatLong(order.boughtOn)}
                    </Text>
                    <Text style={font.sans} className="mt-1 text-sm text-mute">
                      {plural(order.items.length, '1 item', '{n} items')} · {t(statusLabel(order.status))}
                    </Text>
                  </View>
                  <Text style={font.semibold} className="text-base text-pine">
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
                    <Text style={[font.semibold, { width: 96, textAlign: 'right' }]} className="text-sm text-ink">
                      {dollars(item.lineTotal)}
                    </Text>
                  </View>
                ))}
                {(order.amountPaid ?? 0) > 0 || order.status === 'delivered' ? (
                  <Text style={font.sans} className="mt-3 text-sm text-mute">
                    {t('Paid {paid} of {total}', {
                      paid: dollars(order.amountPaid ?? 0),
                      total: dollars(order.total),
                    })}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : null}
    </Screen>
  );
}
