import { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { Redirect, Slot, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MobileHeader, SideNav } from '../../components/Nav';
import { useAuth } from '../../lib/auth';
import { WIDE } from '../../lib/format';
import { useI18n } from '../../lib/i18n';
import { PurchaseCountsProvider } from '../../lib/purchaseCounts';

export default function MainLayout() {
  const { user, ready, signOut } = useAuth();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const wide = width >= WIDE;
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname, wide]);

  if (!ready) return <View className="flex-1 bg-paper" />;
  if (!user) return <Redirect href="/login" />;

  const sideNav = (
    <SideNav
      user={user}
      insetTop={wide ? insets.top : 16}
      insetBottom={insets.bottom}
      brand={wide}
      onSignOut={() => void signOut()}
      onNavigate={() => setMenuOpen(false)}
    />
  );

  return (
    <PurchaseCountsProvider>
      <View className="flex-1 flex-row bg-paper">
        {wide ? sideNav : null}
        <View className="flex-1" style={{ paddingTop: wide ? 0 : insets.top, paddingBottom: wide ? 0 : insets.bottom }}>
          {wide ? null : <MobileHeader user={user} open={menuOpen} onToggle={() => setMenuOpen((open) => !open)} />}
          <View className="flex-1">
            <Slot />
            {!wide && menuOpen ? (
              <View className="absolute bottom-0 left-0 right-0 top-0 flex-row">
                {sideNav}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('Close menu')}
                  onPress={() => setMenuOpen(false)}
                  className="flex-1"
                  style={{ backgroundColor: 'rgba(6, 36, 63, 0.4)' }}
                />
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </PurchaseCountsProvider>
  );
}
