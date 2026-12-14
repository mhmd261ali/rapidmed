import { Platform, Pressable, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';

import { LanguageSwitch, useI18n } from '../lib/i18n';
import { usePurchaseCounts } from '../lib/purchaseCounts';
import type { User } from '../lib/types';
import { BrandLogo } from './BrandLogo';
import { font } from './ui';

const ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/calendar', label: 'Visits', icon: 'month' },
  { href: '/purchases', label: 'All purchases', icon: 'purchases' },
  { href: '/pharmacies', label: 'Pharmacies', icon: 'pharmacies' },
  { href: '/purchase', label: 'Purchase', icon: 'purchase' },
  { href: '/prepared', label: 'Prepared purchases', icon: 'prepared' },
  { href: '/delivered', label: 'Delivered purchases', icon: 'delivered' },
  { href: '/documents', label: 'Documents', icon: 'documents' },
  { href: '/instruments', label: 'Equipments', icon: 'instruments' },
  { href: '/income', label: 'Income', icon: 'income' },
  { href: '/outcome', label: 'Expenses', icon: 'outcome' },
] as const;

type NavIconName = (typeof ITEMS)[number]['icon'];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SideNav({ user, insetTop, insetBottom, onSignOut, onNavigate, brand = true }: { user: User; insetTop: number; insetBottom: number; onSignOut: () => void; onNavigate?: () => void; brand?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t, rtl } = useI18n();
  const { preparedCount, deliveredCount } = usePurchaseCounts();
  const items = ITEMS;

  return (
    <View
      style={{ width: 240, paddingTop: Math.max(insetTop, 28), paddingBottom: Math.max(insetBottom, 24) }}
      className="justify-between bg-pine px-5"
    >
      <View>
        {brand ? (
          <View className="mb-8">
            <BrandLogo width={168} plate />
          </View>
        ) : null}
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          const badgeCount = item.href === '/prepared' ? preparedCount : item.href === '/delivered' ? deliveredCount : 0;
          const showBadge = badgeCount > 0;
          return (
            <Pressable
              key={item.href}
              accessibilityRole="button"
              accessibilityLabel={showBadge ? `${t(item.label)}, ${badgeCount}` : t(item.label)}
              onPress={() => {
                router.push(item.href);
                onNavigate?.();
              }}
              className={`mb-1 flex-row items-center rounded-xl px-3 py-3 ${active ? 'bg-white/10' : ''}`}
            >
              <View className="me-3 h-5 w-5 items-center justify-center">
                <NavIcon name={item.icon} color={active ? '#ffffff' : '#D7F3FA'} />
              </View>
              <Text style={[font.medium, { flexShrink: 1 }]} className={`text-base ${active ? 'text-card' : 'text-sand'}`} numberOfLines={1}>
                {t(item.label)}
              </Text>
              {showBadge ? (
                <View className="ms-2 items-center justify-center rounded-full px-1.5 py-0.5" style={{ backgroundColor: '#03B6D4', minWidth: 22 }}>
                  <Text style={[font.semibold, { color: '#ffffff', fontSize: 11, lineHeight: 14 }]}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row items-center" style={{ direction: 'ltr' }}>
        <Text style={[font.semibold, rtl ? { textAlign: 'right' } : null]} className="me-3 flex-1 text-base text-card" numberOfLines={1}>
          {user.name}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Sign out')} onPress={onSignOut} className="h-9 w-9 items-center justify-center rounded-full">
          <SignOutIcon color="#D7F3FA" />
        </Pressable>
        <LanguageSwitch tone="pine" />
      </View>
    </View>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  if (Platform.OS !== 'web') {
    return (
      <Text style={[font.medium, { color: '#02376A', fontSize: 22, lineHeight: 24 }]}>{open ? '✕' : '☰'}</Text>
    );
  }
  const common = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: '#02376A',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
  };
  if (open) {
    return (
      <svg {...common}>
        <line x1="6" y1="6" x2="18" y2="18" />
        <line x1="18" y1="6" x2="6" y2="18" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
    </svg>
  );
}

export function MobileHeader({ user, open, onToggle }: { user: User; open: boolean; onToggle: () => void }) {
  const { t, rtl } = useI18n();
  const brandAlign = rtl ? { textAlign: 'right' as const } : null;
  return (
    <View className="flex-row items-center justify-between border-b border-line bg-paper px-4 py-3">
      <View className="me-3 flex-1">
        <BrandLogo width={132} />
        <Text style={[font.sans, brandAlign]} className="mt-1 text-xs text-mute" numberOfLines={1}>
          {user.name}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? t('Close menu') : t('Open menu')}
        onPress={onToggle}
        className="h-11 w-11 items-center justify-center rounded-xl border border-line bg-card"
      >
        <MenuIcon open={open} />
      </Pressable>
    </View>
  );
}

function SignOutIcon({ color }: { color: string }) {
  if (Platform.OS !== 'web') {
    return <Text style={[font.medium, { color, fontSize: 16, lineHeight: 18 }]}>↪</Text>;
  }
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

function NavIcon({ name, color }: { name: NavIconName; color: string }) {
  if (Platform.OS !== 'web') {
    const mark =
      name === 'dashboard'
        ? '▣'
        : name === 'month'
          ? '▦'
          : name === 'pharmacies'
            ? '+'
            : name === 'purchase'
              ? '🛒'
              : name === 'prepared'
                ? '◷'
                : name === 'delivered'
                  ? '⇢'
                  : name === 'purchases'
                    ? '▦'
                    : name === 'documents'
                      ? '▤'
                      : name === 'instruments'
                        ? '⚒'
                        : name === 'income'
                          ? '$'
                          : name === 'outcome'
                            ? '↓'
                            : '◉';
    return <Text style={[font.medium, { color, fontSize: 14, lineHeight: 18 }]}>{mark}</Text>;
  }

  const common = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  if (name === 'dashboard') {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="8" height="8" rx="1" />
        <rect x="13" y="3" width="8" height="5" rx="1" />
        <rect x="13" y="10" width="8" height="11" rx="1" />
        <rect x="3" y="13" width="8" height="8" rx="1" />
      </svg>
    );
  }
  if (name === 'month') {
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    );
  }
  if (name === 'pharmacies') {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <line x1="12" y1="8" x2="12" y2="16" />
        <line x1="8" y1="12" x2="16" y2="12" />
      </svg>
    );
  }
  if (name === 'purchase') {
    return (
      <svg {...common}>
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
      </svg>
    );
  }
  if (name === 'prepared') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <polyline points="12 7 12 12 15 14" />
      </svg>
    );
  }
  if (name === 'delivered') {
    return (
      <svg {...common}>
        <rect x="1" y="3" width="15" height="13" rx="2" />
        <path d="M16 8h4l3 3v5h-7V8z" />
        <circle cx="5.5" cy="18.5" r="2.5" />
        <circle cx="18.5" cy="18.5" r="2.5" />
      </svg>
    );
  }
  if (name === 'purchases') {
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
        <line x1="8" y1="14" x2="8" y2="14.01" />
        <line x1="12" y1="14" x2="12" y2="14.01" />
        <line x1="16" y1="14" x2="16" y2="14.01" />
      </svg>
    );
  }
  if (name === 'documents') {
    return (
      <svg {...common}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    );
  }
  if (name === 'instruments') {
    return (
      <svg {...common}>
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
      </svg>
    );
  }
  if (name === 'income') {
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
  return (
    <svg {...common}>
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

export function BottomNav({ inset }: { inset: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const { preparedCount, deliveredCount } = usePurchaseCounts();
  return (
    <View style={{ paddingBottom: Math.max(inset, 8) }} className="flex-row border-t border-line bg-card px-1 pt-2">
      {ITEMS.map((item) => {
        const active = isActive(pathname, item.href);
        const badgeCount = item.href === '/prepared' ? preparedCount : item.href === '/delivered' ? deliveredCount : 0;
        const showBadge = badgeCount > 0;
        return (
          <Pressable
            key={item.href}
            accessibilityRole="button"
            accessibilityLabel={showBadge ? `${t(item.label)}, ${badgeCount}` : t(item.label)}
            onPress={() => router.push(item.href)}
            className="flex-1 items-center py-2"
          >
            <View className="flex-row items-center">
              <Text style={font.medium} className={`text-xs ${active ? 'text-moss' : 'text-mute'}`}>
                {t(item.label)}
              </Text>
              {showBadge ? (
                <View className="ms-1 items-center justify-center rounded-full px-1" style={{ backgroundColor: '#03B6D4', minWidth: 18 }}>
                  <Text style={[font.semibold, { color: '#ffffff', fontSize: 10, lineHeight: 13 }]}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
