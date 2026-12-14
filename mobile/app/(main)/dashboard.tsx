import { useCallback, useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { Screen } from '../../components/Screen';
import { Banner, MonthField, font } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatMoney, latinRun, monthISO, shiftMonthISO } from '../../lib/format';
import { useI18n } from '../../lib/i18n';
import { canSeeIncome } from '../../lib/permissions';
import type { DashboardReport } from '../../lib/types';

function dollars(value: number | null | undefined) {
  return latinRun(`$${formatMoney(value).replace(/\u2066|\u2069/g, '')}`);
}

function percent(part: number, whole: number) {
  if (!whole) return 0;
  return Math.round((part / whole) * 100);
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

type IconName = 'calendar' | 'close' | 'people' | 'cash' | 'outcome' | 'users' | 'check' | 'progress' | 'clock' | 'store' | 'cart' | 'box' | 'visit';

function DashIcon({ name, color }: { name: IconName; color: string }) {
  if (Platform.OS !== 'web') {
    const mark = name === 'calendar' ? '◷' : name === 'close' ? '✕' : name === 'cash' ? '$' : name === 'outcome' ? '↓' : name === 'check' ? '✓' : name === 'clock' ? '◷' : name === 'store' ? '⌂' : name === 'cart' ? '🛒' : name === 'box' ? '▣' : name === 'visit' ? '◎' : '☺';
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
  if (name === 'cart') {
    return (
      <svg {...common}>
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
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
  if (name === 'check') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <polyline points="8 12 11 15 16 9" />
      </svg>
    );
  }
  if (name === 'progress') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <polyline points="12 7 12 12 16 14" />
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

function MixChip({ label, value, color, icon }: { label: string; value: number; color: string; icon: IconName }) {
  const { t } = useI18n();
  return (
    <View className="flex-1 items-center rounded-2xl border border-line bg-card px-2 py-3">
      <DashIcon name={icon} color={color} />
      <Text style={[font.display, { fontVariant: ['tabular-nums'] }]} className="mt-2 text-xl text-ink">
        {value}
      </Text>
      <Text style={font.medium} className="mt-1 text-center text-xs text-mute">
        {t(label)}
      </Text>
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
  const notVisited = report?.notVisited ?? Math.max(totalPharmacies - visitedPharmacies, 0);
  const totalPurchases = report?.totalPurchases ?? 0;
  const pharmacies = report?.pharmacies ?? [];
  const mix = totalPharmacies ? percent(visitedPharmacies, totalPharmacies) : 0;
  const topPharmacies = pharmacies.slice(0, 8);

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
    {
      label: 'Purchases',
      value: String(totalPurchases),
      hint: dollars(report?.totalIncome ?? 0),
      hintColor: '#c4921a',
      tint: '#fbf6e0',
      icon: 'cart' as const,
      iconColor: '#c4921a',
    },
    ...(showIncome
      ? [
          {
            label: 'Income',
            value: dollars(report?.totalIncome ?? 0),
            hint: 'Pharmacy purchases',
            hintColor: '#c4921a',
            tint: '#fbf6e0',
            icon: 'cash' as const,
            iconColor: '#c4921a',
          },
          {
            label: 'Expenses',
            value: dollars(report?.totalOutcome ?? 0),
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
          <View key={card.label} style={{ paddingHorizontal: 8, paddingBottom: 16, flexGrow: 1, flexBasis: wide ? (showIncome ? '18%' : '22%') : '46%', minWidth: 150 }}>
            <StatCard {...card} />
          </View>
        ))}
      </View>

      <View className="mb-5">
        <View style={PANEL}>
          <View className="p-5">
            <Text style={font.semibold} className="text-lg text-ink">
              {t('Pharmacies visited')}
            </Text>
            <Text style={font.display} className="mt-2 text-4xl text-ink">
              {mix}%
            </Text>
            <Text style={font.sans} className="mb-4 text-sm text-mute">
              {t('visited this month')}
            </Text>
            <View className="flex-row" style={{ marginHorizontal: -4 }}>
              <View className="flex-1" style={{ paddingHorizontal: 4 }}>
                <MixChip label="Visited" value={visitedPharmacies} color="#22a06b" icon="check" />
              </View>
              <View className="flex-1" style={{ paddingHorizontal: 4 }}>
                <MixChip label="Not visited yet" value={notVisited} color="#e07a45" icon="clock" />
              </View>
            </View>
          </View>
        </View>
      </View>

      <View>
        <View style={PANEL}>
          <View className="flex-row items-center justify-between px-5 pb-2 pt-5">
            <Text style={font.semibold} className="text-lg text-ink">
              {t('Pharmacies')}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => router.push('/pharmacies')}>
              <Text style={font.medium} className="text-sm text-moss">
                {t('View all')}
              </Text>
            </Pressable>
          </View>
          {topPharmacies.length === 0 ? (
            <Text style={font.sans} className="px-5 pb-5 text-sm text-mute">
              {t('No pharmacies yet.')}
            </Text>
          ) : (
            topPharmacies.map((pharmacy) => {
              const place = [t(pharmacy.governorate), pharmacy.village].filter(Boolean).join(' · ');
              const detail = [place, pharmacy.visits ? `${pharmacy.visits} ${t(pharmacy.visits === 1 ? 'Visit' : 'Visits')}` : null, pharmacy.spent ? dollars(pharmacy.spent) : null]
                .filter(Boolean)
                .join(' · ');
              return (
                <Pressable
                  key={pharmacy.id}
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
                  <Text style={[font.semibold, { fontVariant: ['tabular-nums'] }]} className="text-sm text-ink">
                    {pharmacy.visits}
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
