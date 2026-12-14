import { useCallback, useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { Screen } from '../../components/Screen';
import { Banner, MonthField, font } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatMoney, latinRun, monthISO, monthLabel, shiftMonthISO } from '../../lib/format';
import { plural, useI18n } from '../../lib/i18n';
import { canSeeIncome } from '../../lib/permissions';
import type { DashboardPurchaseBars, DashboardReport } from '../../lib/types';

function dollars(value: number | null | undefined) {
  const amount = Number(value) || 0;
  const sign = amount < 0 ? '-' : '';
  return latinRun(`${sign}$${formatMoney(Math.abs(amount)).replace(/\u2066|\u2069/g, '')}`);
}

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

const PANEL =
  Platform.OS === 'web'
    ? ({
        backgroundColor: '#ffffff',
        boxShadow: '0 12px 32px rgba(2, 55, 106, 0.08)',
        borderRadius: 24,
      } as const)
    : { backgroundColor: '#ffffff', borderRadius: 24, borderWidth: 1, borderColor: '#C5D7E4' };

type IconName = 'calendar' | 'close' | 'people' | 'cash' | 'outcome' | 'users' | 'store' | 'box' | 'visit';

const PURCHASE_SERIES = [
  { key: 'purchases' as const, label: 'Purchases', color: '#0296B5' },
  { key: 'pending' as const, label: 'Pending', color: '#e07a45' },
  { key: 'delivered' as const, label: 'Delivered', color: '#c4921a' },
  { key: 'paid' as const, label: 'Fully paid', color: '#22a06b' },
];

function monthTitle(iso: string) {
  const [year, part] = iso.split('-').map(Number);
  return monthLabel(year, part - 1);
}

function DashIcon({ name, color }: { name: IconName; color: string }) {
  if (Platform.OS !== 'web') {
    const mark = name === 'calendar' ? '◷' : name === 'close' ? '✕' : name === 'cash' ? '$' : name === 'outcome' ? '↓' : name === 'store' ? '⌂' : name === 'box' ? '▣' : name === 'visit' ? '◎' : '☺';
    return (
      <Text style={[font.medium, { color, fontSize: 18, lineHeight: 22 }]}>{mark}</Text>
    );
  }
  const common = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  if (name === 'calendar') {
    return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <line x1="16" y1="3" x2="16" y2="7" />
        <line x1="8" y1="3" x2="8" y2="7" />
        <line x1="3" y1="11" x2="21" y2="11" />
      </svg>
    );
  }
  if (name === 'close') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <line x1="9" y1="9" x2="15" y2="15" />
        <line x1="15" y1="9" x2="9" y2="15" />
      </svg>
    );
  }
  if (name === 'store') {
    return (
      <svg {...common}>
        <path d="M3 9l1.5-5h15L21 9" />
        <path d="M4 9v11h16V9" />
        <path d="M9 20v-6h6v6" />
        <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      </svg>
    );
  }
  if (name === 'box') {
    return (
      <svg {...common}>
        <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
        <path d="M3 8l9 5 9-5" />
        <path d="M12 13v8" />
      </svg>
    );
  }
  if (name === 'visit') {
    return (
      <svg {...common}>
        <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
    );
  }
  if (name === 'people') {
    return (
      <svg {...common}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  if (name === 'cash') {
    return (
      <svg {...common}>
        <line x1="12" y1="1" x2="12" y2="23" />
        <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </svg>
    );
  }
  if (name === 'outcome') {
    return (
      <svg {...common}>
        <line x1="12" y1="3" x2="12" y2="16" />
        <polyline points="7 11 12 16 17 11" />
        <line x1="5" y1="21" x2="19" y2="21" />
      </svg>
    );
  }
  if (name === 'users') {
    return (
      <svg {...common}>
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 16 14" />
    </svg>
  );
}

function StatCard({
  label,
  value,
  hint,
  hintColor,
  tint,
  icon,
  iconColor,
}: {
  label: string;
  value: string;
  hint: string;
  hintColor: string;
  tint: string;
  icon: IconName;
  iconColor: string;
}) {
  const { t } = useI18n();
  return (
    <View
      className="flex-1 p-5"
      style={[
        PANEL,
        Platform.OS === 'web'
          ? ({ backgroundImage: `linear-gradient(165deg, #ffffff 0%, ${tint} 100%)` } as object)
          : { backgroundColor: tint },
      ]}
    >
      <View className="mb-5 flex-row items-start justify-between">
        <Text style={font.medium} className="text-sm text-ink">
          {t(label)}
        </Text>
        <DashIcon name={icon} color={iconColor} />
      </View>
      <Text style={[font.display, { fontVariant: ['tabular-nums'] }]} className="text-4xl text-ink">
        {value}
      </Text>
      <Text style={[font.medium, { color: hintColor }]} className="mt-2 text-sm">
        {t(hint)}
      </Text>
    </View>
  );
}

function ActualIncomePanel({
  actualIncome,
  sales,
  cost,
  marginPercent,
}: {
  actualIncome: number;
  sales: number;
  cost: number;
  marginPercent: number;
}) {
  const { t } = useI18n();
  return (
    <View style={[PANEL, { flex: 1 }]} className="p-5">
      <Text style={font.semibold} className="text-lg text-ink">
        {t('Actual income')}
      </Text>
      <Text style={font.sans} className="mt-1 text-sm text-mute">
        {t('Profit on paid purchases')}
      </Text>
      <Text style={[font.display, { fontVariant: ['tabular-nums'] }]} className="mt-4 text-4xl text-ink">
        {dollars(actualIncome)}
      </Text>
      <Text style={[font.medium, { color: '#22a06b' }]} className="mt-2 text-sm">
        {t('{n}% margin', { n: latinRun(marginPercent) })}
      </Text>
      <View className="mt-5" style={{ gap: 10 }}>
        <View className="flex-row items-center justify-between">
          <Text style={font.sans} className="text-sm text-mute">
            {t('Sales')}
          </Text>
          <Text style={[font.semibold, { fontVariant: ['tabular-nums'] }]} className="text-sm text-ink">
            {dollars(sales)}
          </Text>
        </View>
        <View className="flex-row items-center justify-between">
          <Text style={font.sans} className="text-sm text-mute">
            {t('Cost')}
          </Text>
          <Text style={[font.semibold, { fontVariant: ['tabular-nums'] }]} className="text-sm text-ink">
            {dollars(cost)}
          </Text>
        </View>
      </View>
    </View>
  );
}

function PurchaseBarsChart({ previous, current }: { previous: DashboardPurchaseBars; current: DashboardPurchaseBars }) {
  const { t } = useI18n();
  const groups = [
    { title: monthTitle(previous.month), data: previous },
    { title: monthTitle(current.month), data: current },
  ];
  const peak = Math.max(
    1,
    ...groups.flatMap((group) => PURCHASE_SERIES.map((series) => Number(group.data[series.key]) || 0)),
  );
  const chartHeight = 140;

  return (
    <View style={[PANEL, { flex: 1 }]} className="p-5">
      <Text style={font.semibold} className="text-lg text-ink">
        {t('Purchase status')}
      </Text>
      <Text style={font.sans} className="mt-1 text-sm text-mute">
        {t('Previous and current month')}
      </Text>
      <View className="mt-5 flex-row" style={{ gap: 20 }}>
        {groups.map((group) => (
          <View key={group.data.month} className="flex-1">
            <Text style={[font.medium, { textAlign: 'center' }]} className="mb-3 text-sm text-ink">
              {group.title}
            </Text>
            <View className="flex-row items-end justify-between" style={{ height: chartHeight }}>
              {PURCHASE_SERIES.map((series) => {
                const value = Number(group.data[series.key]) || 0;
                const height = Math.max(value ? 6 : 2, Math.round((value / peak) * chartHeight));
                return (
                  <View key={series.key} className="flex-1 items-center" style={{ paddingHorizontal: 2 }}>
                    <Text style={[font.semibold, { fontVariant: ['tabular-nums'] }]} className="mb-1 text-xs text-ink">
                      {latinRun(value)}
                    </Text>
                    <View
                      style={{
                        width: '100%',
                        maxWidth: 28,
                        height,
                        borderRadius: 8,
                        backgroundColor: series.color,
                      }}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </View>
      <View className="mt-5 flex-row flex-wrap" style={{ gap: 12 }}>
        {PURCHASE_SERIES.map((series) => (
          <View key={series.key} className="flex-row items-center">
            <View style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: series.color, marginRight: 6 }} />
            <Text style={font.medium} className="text-xs text-mute">
              {t(series.label)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { t, back, forward, nameAlign } = useI18n();
  const { width } = useWindowDimensions();
  const wide = width >= 780;
  const now = new Date();
  const [month, setMonth] = useState(monthISO(now.getFullYear(), now.getMonth()));
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const showIncome = user ? canSeeIncome(user.role) : false;

  const load = useCallback(async () => {
    setError(null);
    try {
      setReport(await api.dashboard(month));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load the dashboard.');
    }
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const totalPharmacies = report?.totalPharmacies ?? 0;
  const totalVisits = report?.totalVisits ?? 0;
  const visitedPharmacies = report?.visitedPharmacies ?? 0;
  const pharmacies = report?.pharmacies ?? [];
  const emptyBars: DashboardPurchaseBars = {
    month: shiftMonthISO(month, -1),
    purchases: 0,
    pending: 0,
    delivered: 0,
    paid: 0,
  };
  const purchaseBars = {
    previous: report?.purchaseBars?.previous ?? { ...emptyBars, month: shiftMonthISO(month, -1) },
    current: report?.purchaseBars?.current ?? { ...emptyBars, month, purchases: 0 },
  };
  const topByVisits = [...pharmacies]
    .filter((pharmacy) => pharmacy.visits > 0)
    .sort((left, right) => right.visits - left.visits || left.name.localeCompare(right.name))
    .slice(0, 8);
  const topByPurchases = [...pharmacies]
    .filter((pharmacy) => pharmacy.purchases > 0 || pharmacy.spent > 0)
    .sort((left, right) => right.spent - left.spent || right.purchases - left.purchases || left.name.localeCompare(right.name))
    .slice(0, 8);
  const salesTotal = report?.totalIncome ?? 0;
  const actualIncome = report?.actualIncome ?? 0;
  const purchaseCost = report?.purchaseCost ?? 0;
  const marginPercent = report?.marginPercent ?? 0;
  const totalOutcome = report?.totalOutcome ?? 0;
  const profit = salesTotal - totalOutcome;
  const profitPositive = profit >= 0;

  const stats = [
    {
      label: 'Pharmacies',
      value: String(totalPharmacies),
      hint: t('{n} visited this month', { n: visitedPharmacies }),
      hintColor: '#0296B5',
      tint: '#E5F6FA',
      icon: 'store' as const,
      iconColor: '#0296B5',
    },
    {
      label: 'Visits',
      value: String(totalVisits),
      hint: t('{n} pharmacies visited', { n: visitedPharmacies }),
      hintColor: '#22a06b',
      tint: '#e7f8ef',
      icon: 'visit' as const,
      iconColor: '#22a06b',
    },
    ...(showIncome
      ? [
          {
            label: 'Profit',
            value: dollars(profit),
            hint: 'Income minus expenses',
            hintColor: profitPositive ? '#22a06b' : '#9b3b36',
            tint: profitPositive ? '#e7f8ef' : '#f8eceb',
            icon: 'cash' as const,
            iconColor: profitPositive ? '#22a06b' : '#9b3b36',
          },
          {
            label: 'Income',
            value: dollars(salesTotal),
            hint: 'Pharmacy purchases',
            hintColor: '#c4921a',
            tint: '#fbf6e0',
            icon: 'cash' as const,
            iconColor: '#c4921a',
          },
          {
            label: 'Expenses',
            value: dollars(totalOutcome),
            hint: 'Salaries, rent, services, equipment',
            hintColor: '#9b3b36',
            tint: '#f8eceb',
            icon: 'outcome' as const,
            iconColor: '#9b3b36',
          },
        ]
      : [
          {
            label: 'Equipments',
            value: String(report?.totalEquipment ?? 0),
            hint: t('{n} in stock', { n: report?.equipmentQuantity ?? 0 }),
            hintColor: '#02376A',
            tint: '#E7F1F6',
            icon: 'box' as const,
            iconColor: '#02376A',
          },
        ]),
  ];

  return (
    <Screen>
      <Text style={font.display} className="mb-4 text-3xl text-ink">
        {t('Dashboard')}
      </Text>
      <View className="mb-5 flex-row items-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Previous month')}
          onPress={() => setMonth((current) => shiftMonthISO(current, -1))}
          className="mb-4 me-2 h-12 w-12 items-center justify-center rounded-xl border border-line bg-card"
        >
          <Text style={font.semibold} className="text-base text-ink">
            {back}
          </Text>
        </Pressable>
        <View className="me-2 flex-1">
          <MonthField value={month} onChange={(value) => { if (/^\d{4}-\d{2}$/.test(value)) setMonth(value); }} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Next month')}
          onPress={() => setMonth((current) => shiftMonthISO(current, 1))}
          className="mb-4 h-12 w-12 items-center justify-center rounded-xl border border-line bg-card"
        >
          <Text style={font.semibold} className="text-base text-ink">
            {forward}
          </Text>
        </Pressable>
      </View>
      {error ? <Banner tone="error">{error}</Banner> : null}

      <View className="mb-5 flex-row flex-wrap" style={{ marginHorizontal: -8 }}>
        {stats.map((card) => (
          <View key={card.label} style={{ paddingHorizontal: 8, paddingBottom: 16, flexGrow: 1, flexBasis: wide ? (showIncome ? '18%' : '30%') : '46%', minWidth: 150 }}>
            <StatCard {...card} />
          </View>
        ))}
      </View>

      <View className={wide ? 'mb-5 flex-row' : 'mb-5'} style={wide ? { gap: 16, alignItems: 'stretch' } : { gap: 16 }}>
        {showIncome ? (
          <View style={wide ? { flex: 0.9 } : undefined}>
            <ActualIncomePanel
              actualIncome={actualIncome}
              sales={salesTotal}
              cost={purchaseCost}
              marginPercent={marginPercent}
            />
          </View>
        ) : null}
        <View style={wide ? { flex: showIncome ? 1.4 : 1 } : undefined}>
          <PurchaseBarsChart previous={purchaseBars.previous} current={purchaseBars.current} />
        </View>
      </View>

      <View className={wide ? 'flex-row' : undefined} style={wide ? { gap: 16, alignItems: 'stretch' } : undefined}>
        <View style={[PANEL, wide ? { flex: 1 } : { marginBottom: 16 }]}>
          <View className="flex-row items-center justify-between px-5 pb-2 pt-5">
            <Text style={font.semibold} className="text-lg text-ink">
              {t('Visits')}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => router.push('/calendar')}>
              <Text style={font.medium} className="text-sm text-moss">
                {t('View all')}
              </Text>
            </Pressable>
          </View>
          {topByVisits.length === 0 ? (
            <Text style={font.sans} className="px-5 pb-5 text-sm text-mute">
              {t('No visits this month.')}
            </Text>
          ) : (
            topByVisits.map((pharmacy) => {
              const place = [t(pharmacy.governorate), pharmacy.village].filter(Boolean).join(' · ');
              return (
                <Pressable
                  key={`visit-${pharmacy.id}`}
                  accessibilityRole="button"
                  onPress={() => router.push(`/pharmacies/${pharmacy.id}`)}
                  className="flex-row items-center border-t border-line bg-card px-5 py-3"
                >
                  <View className="me-3 h-10 w-10 items-center justify-center rounded-full bg-sand">
                    <Text style={font.semibold} className="text-sm text-pine">
                      {initials(pharmacy.name ?? 'P')}
                    </Text>
                  </View>
                  <View className="me-3 flex-1">
                    <Text style={[font.semibold, nameAlign]} className="text-sm text-ink">
                      {pharmacy.name}
                    </Text>
                    {place ? (
                      <Text style={[font.sans, nameAlign]} className="mt-0.5 text-xs text-mute">
                        {place}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[font.semibold, { fontVariant: ['tabular-nums'] }]} className="text-sm text-ink">
                    {latinRun(pharmacy.visits)}
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>

        <View style={[PANEL, wide ? { flex: 1 } : undefined]}>
          <View className="flex-row items-center justify-between px-5 pb-2 pt-5">
            <Text style={font.semibold} className="text-lg text-ink">
              {t('Purchases')}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => router.push('/purchases')}>
              <Text style={font.medium} className="text-sm text-moss">
                {t('View all')}
              </Text>
            </Pressable>
          </View>
          {topByPurchases.length === 0 ? (
            <Text style={font.sans} className="px-5 pb-5 text-sm text-mute">
              {t('No purchases this month.')}
            </Text>
          ) : (
            topByPurchases.map((pharmacy) => {
              const place = [t(pharmacy.governorate), pharmacy.village].filter(Boolean).join(' · ');
              const detail = [place, pharmacy.purchases ? plural(pharmacy.purchases, '1 purchase', '{n} purchases') : null]
                .filter(Boolean)
                .join(' · ');
              return (
                <Pressable
                  key={`purchase-${pharmacy.id}`}
                  accessibilityRole="button"
                  onPress={() => router.push(`/pharmacies/${pharmacy.id}`)}
                  className="flex-row items-center border-t border-line bg-card px-5 py-3"
                >
                  <View className="me-3 h-10 w-10 items-center justify-center rounded-full bg-sand">
                    <Text style={font.semibold} className="text-sm text-pine">
                      {initials(pharmacy.name ?? 'P')}
                    </Text>
                  </View>
                  <View className="me-3 flex-1">
                    <Text style={[font.semibold, nameAlign]} className="text-sm text-ink">
                      {pharmacy.name}
                    </Text>
                    {detail ? (
                      <Text style={[font.sans, nameAlign]} className="mt-0.5 text-xs text-mute">
                        {detail}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[font.semibold, { fontVariant: ['tabular-nums'] }]} className="text-sm text-pine">
                    {dollars(pharmacy.spent)}
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>
      </View>
    </Screen>
  );
}
