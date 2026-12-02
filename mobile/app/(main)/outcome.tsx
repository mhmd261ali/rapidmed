import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';

import { Screen } from '../../components/Screen';
import { Banner, PageTitle, font } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatMoney, latinRun, monthISO, monthLabel } from '../../lib/format';
import { useI18n } from '../../lib/i18n';
import { canSeeIncome } from '../../lib/permissions';
import type { OutcomeMonth } from '../../lib/types';

function dollars(value: number | null | undefined) {
  return latinRun(`$${formatMoney(value).replace(/\u2066|\u2069/g, '')}`);
}

export default function OutcomeScreen() {
  const { user } = useAuth();
  const { t, nameAlign } = useI18n();
  const router = useRouter();
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [report, setReport] = useState<OutcomeMonth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const month = monthISO(cursor.year, cursor.month);

  const load = useCallback(async () => {
    setError(null);
    try {
      setReport(await api.outcome(month));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load expenses.');
    }
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function shiftMonth(step: number) {
    const next = new Date(cursor.year, cursor.month + step, 1);
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
  }

  if (!user || !canSeeIncome(user.role)) return <Redirect href="/dashboard" />;

  const equipment = report?.categories.find((category) => category.key === 'equipment');
  const items = equipment?.items ?? [];

  return (
    <Screen>
      <PageTitle kicker="Admin" title="Expenses" detail="The price paid times the quantity added is counted in the month it was added." />
      {error ? <Banner tone="error">{error}</Banner> : null}

      <View className="mb-6 flex-row items-center justify-between">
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

      <View className="mb-4 self-start rounded-2xl border border-line bg-card p-4" style={{ minWidth: 220 }}>
        <Text style={font.medium} className="text-xs uppercase tracking-widest text-moss">
          {t('Equipments')}
        </Text>
        <Text style={font.display} className="mt-1 text-2xl text-ink">
          {dollars(equipment?.total ?? 0)}
        </Text>
      </View>

      {items.length === 0 ? (
        <Text style={font.sans} className="text-base text-mute">
          {t('Nothing recorded yet.')}
        </Text>
      ) : (
        items.map((item) => (
          <View key={item.id} className="mb-2 flex-row items-center rounded-2xl border border-line bg-card px-4 py-3">
            <View className="me-3 flex-1">
              <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                {item.label}
              </Text>
              <Text style={[font.sans, nameAlign]} className="mt-0.5 text-sm text-mute">
                {item.therapyType ? `${t(item.therapyType)} · ` : ''}
                {t('Quantity')} {latinRun(item.quantity ?? 0)}
                {item.paidPrice != null ? ` · ${t('Each {price}', { price: dollars(item.paidPrice) })}` : ''}
              </Text>
            </View>
            <Text style={[font.semibold, { fontVariant: ['tabular-nums'] }]} className="text-base text-ink">
              {dollars(item.amount)}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => router.push('/instruments')} className="ms-4">
              <Text style={font.medium} className="text-sm text-moss">
                {t('Equipments')}
              </Text>
            </Pressable>
          </View>
        ))
      )}
    </Screen>
  );
}
