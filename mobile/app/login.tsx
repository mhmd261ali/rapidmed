import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Redirect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo } from '../components/BrandLogo';
import { Banner, RolePill, font } from '../components/ui';
import { useAuth } from '../lib/auth';
import { LanguageSwitch, useI18n } from '../lib/i18n';
import { serverUrl } from '../lib/api';
import { WIDE } from '../lib/format';
import type { Role } from '../lib/types';

const DEMOS: { role: Role; name: string; email: string; password: string; note: string }[] = process.env.EXPO_PUBLIC_ENABLE_DEMO_ACCOUNTS === 'false' ? [] : [
  { role: 'admin', name: 'Amina Farid', email: 'admin@halden.clinic', password: 'admin123', note: 'The admin dashboard' },
];

export default function LoginScreen() {
  const { user, ready, signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!ready) return <View className="flex-1 bg-paper" />;
  if (user) return <Redirect href="/dashboard" />;

  async function submit(nextEmail = email, nextPassword = password) {
    setBusy(true);
    setError(null);
    try {
      await signIn(nextEmail, nextPassword);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('Could not sign in.'));
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <View className="w-full max-w-md">
      <View className="mb-6 flex-row justify-end">
        <LanguageSwitch />
      </View>
      <Text style={font.medium} className="text-xs uppercase tracking-widest text-moss">
        {t('Sign in')}
      </Text>
      <Text style={font.display} className="mt-2 text-4xl text-ink">
        {t('Open the desk')}
      </Text>
      <Text style={font.sans} className="mb-6 mt-2 text-base leading-6 text-mute">
        {t('The same book on Windows, iPhone, and Android.')}
      </Text>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Text style={font.medium} className="mb-1.5 text-xs uppercase tracking-widest text-moss">
        {t('Email')}
      </Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="you@halden.clinic"
        placeholderTextColor="#7A90A3"
        className="mb-4 rounded-xl border border-line bg-card px-3 py-3 text-base text-ink"
        style={font.sans}
      />
      <Text style={font.medium} className="mb-1.5 text-xs uppercase tracking-widest text-moss">
        {t('Password')}
      </Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        placeholder={t('Password')}
        placeholderTextColor="#7A90A3"
        className="mb-5 rounded-xl border border-line bg-card px-3 py-3 text-base text-ink"
        style={font.sans}
        onSubmitEditing={() => void submit()}
      />
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void submit()}
        className="items-center rounded-xl bg-clay px-4 py-3"
        style={{ opacity: busy ? 0.6 : 1 }}
      >
        <Text style={font.semibold} className="text-base text-card">
          {busy ? t('Checking…') : t('Enter the desk')}
        </Text>
      </Pressable>
      {DEMOS.length > 0 && (
        <Text style={font.sans} className="mb-3 mt-8 text-xs uppercase tracking-widest text-mute">
          {t('Demo accounts')}
        </Text>
      )}
      {DEMOS.map((account) => (
        <Pressable
          key={account.email}
          accessibilityRole="button"
          disabled={busy}
          onPress={() => {
            setEmail(account.email);
            setPassword(account.password);
            void submit(account.email, account.password);
          }}
          className="mb-2 rounded-2xl border border-line bg-card px-4 py-3"
        >
          <View className="flex-row items-center justify-between">
            <Text style={font.semibold} className="text-base text-ink">
              {account.name}
            </Text>
            <RolePill role={account.role} />
          </View>
          <Text style={font.sans} className="mt-1 text-sm text-mute">
            {t(account.note)}
          </Text>
          <Text style={font.medium} className="mt-1 text-xs text-moss">
            {account.email} · {account.password}
          </Text>
        </Pressable>
      ))}
      <Text style={font.sans} className="mt-4 text-xs text-mute">
        {t('Server')} {serverUrl()}
      </Text>
    </View>
  );

  return (
    <View className={`flex-1 bg-paper ${wide ? 'flex-row' : ''}`} style={{ paddingTop: wide ? 0 : insets.top }}>
      <View className={wide ? 'w-[46%] justify-between bg-pine px-12 py-16' : 'bg-pine px-6 py-8'} style={wide ? { paddingTop: Math.max(insets.top, 48) } : undefined}>
        <View>
          <BrandLogo width={wide ? 320 : 230} plate />
          <Text style={font.sans} className="mt-6 max-w-sm text-base leading-6 text-sand">
            {t('Today’s book, the month, and the sessions for each patient.')}
          </Text>
        </View>
      </View>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: wide ? 48 : 20, paddingVertical: 28, paddingBottom: insets.bottom + 28 }}
        keyboardShouldPersistTaps="handled"
      >
        {form}
      </ScrollView>
    </View>
  );
}
