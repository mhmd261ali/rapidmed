import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { Screen } from '../../components/Screen';
import { Banner, PageTitle, font } from '../../components/ui';
import { api } from '../../lib/api';
import { weekdayLabels, formatDay, formatMoney, latinRun, monthCells, monthLabel, todayISO, toISO } from '../../lib/format';
import { plural, useI18n } from '../../lib/i18n';
import type { PharmacyOrder, PharmacyOrderStatus } from '../../lib/types';

function dollars(value: number | null | undefined) {
  return latinRun(`$${formatMoney(value).replace(/\u2066|\u2069/g, '')}`);
}

function statusLabel(status: PharmacyOrderStatus) {
  if (status === 'prepared') return 'Prepared';
  if (status === 'delivered') return 'Delivered';
  if (status === 'paid') return 'Paid';
  return 'Cancelled';
}

export default function AllPurchasesScreen() {
  const router = useRouter();
  const { t, nameAlign } = useI18n();
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(todayISO());
  const [orders, setOrders] = useState<PharmacyOrder[]>([]);
  const [error, setError] = useState<string | null>(null);
  const cells = useMemo(() => monthCells(cursor.year, cursor.month), [cursor]);
  const from = toISO(cells[0]);
  const to = toISO(cells[cells.length - 1]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api.pharmacyOrders(from, to);
      setOrders(data.orders);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load purchases.');
    }
  }, [from, to]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const byDate = useMemo(() => {
    const map = new Map<string, PharmacyOrder[]>();
    orders.forEach((order) => {
      const list = map.get(order.boughtOn) ?? [];
      list.push(order);
      map.set(order.boughtOn, list);
    });
    return map;
  }, [orders]);

  const selectedOrders = byDate.get(selected) ?? [];
  const today = todayISO();

  function shiftMonth(amount: number) {
    const next = new Date(cursor.year, cursor.month + amount, 1);
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
  }

  return (
    <Screen>
      <PageTitle
        kicker="Purchase"
        title="All purchases"
        detail="Each day shows pharmacy purchases across every pharmacy."
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View className="mb-4 flex-row items-center justify-between">
        <Pressable accessibilityRole="button" onPress={() => shiftMonth(-1)} className="rounded-full border border-line bg-card px-4 py-2">
          <Text style={font.medium} className="text-sm text-ink">
            {t('Previous')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            const current = new Date();
            setCursor({ year: current.getFullYear(), month: current.getMonth() });
            setSelected(today);
          }}
        >
          <Text style={font.medium} className="text-sm text-moss">
            {monthLabel(cursor.year, cursor.month)}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => shiftMonth(1)} className="rounded-full border border-line bg-card px-4 py-2">
          <Text style={font.medium} className="text-sm text-ink">
            {t('Next')}
          </Text>
        </Pressable>
      </View>

      <View className="overflow-hidden rounded-2xl border border-line bg-card">
        <View className="flex-row">
          {weekdayLabels().map((day) => (
            <View key={day} style={{ width: `${100 / 7}%` }} className="border-b border-line py-2">
              <Text style={font.medium} className="text-center text-xs uppercase text-mute">
                {day}
              </Text>
            </View>
          ))}
        </View>
        <View className="flex-row flex-wrap">
          {cells.map((date) => {
            const iso = toISO(date);
            const dayOrders = byDate.get(iso) ?? [];
            const inMonth = date.getMonth() === cursor.month;
            const active = iso === selected;
            return (
              <Pressable
                key={iso}
                accessibilityRole="button"
                onPress={() => setSelected(iso)}
                style={{ width: `${100 / 7}%`, minHeight: 104, backgroundColor: active ? '#02376A' : 'transparent' }}
                className="border-b border-r border-line p-1.5"
              >
                <Text style={[font.semibold, { color: active ? '#ffffff' : inMonth ? '#06243F' : '#A8BCCB' }]} className="text-sm">
                  {date.getDate()}
                  {iso === today ? ' ·' : ''}
                </Text>
                {dayOrders.slice(0, 3).map((order) => (
                  <Text
                    key={order.id}
                    style={[
                      font.sans,
                      nameAlign,
                      {
                        color: active ? '#F3F8FB' : '#02376A',
                        backgroundColor: active ? 'transparent' : '#E5F4F8',
                        borderRadius: 4,
                        overflow: 'hidden',
                        paddingHorizontal: 2,
                      },
                    ]}
                    className="mt-0.5 text-xs"
                    numberOfLines={1}
                  >
                    {(order.pharmacyName || '').split(' ')[0]} {dollars(order.total)}
                  </Text>
                ))}
                {dayOrders.length > 3 ? (
                  <Text style={[font.medium, { color: active ? '#D7F3FA' : '#5A7184' }]} className="text-xs">
                    +{dayOrders.length - 3} more
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="mt-6">
        <View className="mb-3">
          <Text style={font.display} className="text-2xl text-ink">
            {formatDay(selected)}
          </Text>
        </View>
        {selectedOrders.length === 0 ? (
          <Text style={font.sans} className="text-base text-mute">
            {t('No purchases on this day.')}
          </Text>
        ) : (
          selectedOrders.map((order) => (
            <Pressable
              key={order.id}
              accessibilityRole="button"
              onPress={() => order.pharmacyId != null && router.push(`/pharmacies/${order.pharmacyId}`)}
              className="mb-2 rounded-2xl border border-line bg-card px-4 py-3"
            >
              <View className="flex-row items-start justify-between">
                <View className="me-3 flex-1">
                  <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                    {order.pharmacyName}
                  </Text>
                  <Text style={[font.sans, nameAlign]} className="mt-0.5 text-sm text-mute">
                    {plural(order.items.length, '1 item', '{n} items')} · {t(statusLabel(order.status))}
                    {order.status === 'delivered'
                      ? ` · ${t('Paid {paid} of {total}', {
                          paid: dollars(order.amountPaid ?? 0),
                          total: dollars(order.total),
                        })}`
                      : ''}
                  </Text>
                </View>
                <Text style={font.semibold} className="text-base text-pine">
                  {dollars(order.total)}
                </Text>
              </View>
            </Pressable>
          ))
        )}
      </View>
    </Screen>
  );
}
