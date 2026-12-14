import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { Screen } from '../../../components/Screen';
import { Banner, Button, Chip, DateField, Field, LIST_PAGE_SIZE, ListPager, PageTitle, font, paginate } from '../../../components/ui';
import { api } from '../../../lib/api';
import { downloadCsv } from '../../../lib/files';
import { formatLong, todayISO, WIDE } from '../../../lib/format';
import { plural, useI18n } from '../../../lib/i18n';
import type { Pharmacy } from '../../../lib/types';

const GOVERNORATES = [
  'Beirut',
  'Mount Lebanon',
  'North Lebanon',
  'Akkar',
  'Beqaa',
  'Baalbek-Hermel',
  'South Lebanon',
  'Nabatieh',
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export default function PharmaciesScreen() {
  const { t, nameAlign } = useI18n();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [query, setQuery] = useState('');
  const [governorate, setGovernorate] = useState('All');
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [formGovernorate, setFormGovernorate] = useState('');
  const [village, setVillage] = useState('');
  const [mapLocation, setMapLocation] = useState('');
  const [lastVisit, setLastVisit] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(0);
  }, [query, governorate]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api.pharmacies(query, governorate);
      setPharmacies(data.pharmacies);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load pharmacies.');
    }
  }, [query, governorate]);

  useFocusEffect(
    useCallback(() => {
      const handle = setTimeout(() => void load(), 200);
      return () => clearTimeout(handle);
    }, [load]),
  );

  function resetForm() {
    setName('');
    setEmail('');
    setPhone('');
    setFormGovernorate('');
    setVillage('');
    setMapLocation('');
    setLastVisit('');
    setFormError(null);
  }

  function beginAdd() {
    resetForm();
    setMessage(null);
    setAdding(true);
  }

  async function exportCsv() {
    setExporting(true);
    setError(null);
    try {
      await downloadCsv('/api/pharmacies/export', 'pharmacies.csv');
      setMessage(t('Exported pharmacies.csv.'));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not export the CSV.');
    } finally {
      setExporting(false);
    }
  }

  function closePopup() {
    if (busy) return;
    setAdding(false);
    resetForm();
  }

  async function submit() {
    if (name.trim().length < 2) {
      setFormError('Enter the pharmacy name.');
      return;
    }
    if (!EMAIL.test(email.trim())) {
      setFormError('Enter a valid email.');
      return;
    }
    if (phone.trim().length < 6) {
      setFormError('Enter a phone number.');
      return;
    }
    if (!GOVERNORATES.includes(formGovernorate)) {
      setFormError('Choose a governorate.');
      return;
    }
    if (village.trim().length < 2) {
      setFormError('Enter the village.');
      return;
    }
    if (lastVisit && (!DAY.test(lastVisit) || lastVisit > todayISO())) {
      setFormError(lastVisit > todayISO() ? 'Last visit cannot be in the future.' : 'Enter a valid last visit.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api.createPharmacy({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        governorate: formGovernorate,
        village: village.trim(),
        mapLocation: mapLocation.trim() || null,
        lastVisit: lastVisit || null,
      });
      setMessage(t('Added “{name}”.', { name: name.trim() }));
      setAdding(false);
      resetForm();
      await load();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Could not add the pharmacy.');
    } finally {
      setBusy(false);
    }
  }

  const { pageCount, safePage, rows: pageRows } = paginate(pharmacies, page, LIST_PAGE_SIZE);

  const list = (
    <View className={wide ? 'me-8 flex-1' : ''}>
      <Field label="Search" value={query} onChangeText={setQuery} placeholder="Name or village" autoCapitalize="words" />
      {pharmacies.length === 0 ? (
        <Text style={font.sans} className="text-base text-mute">
          {t('No pharmacies match these filters.')}
        </Text>
      ) : (
        <>
          {pageRows.map((pharmacy) => {
            const place = pharmacy.village || pharmacy.city;
            return (
              <Pressable
                key={pharmacy.id}
                accessibilityRole="button"
                accessibilityLabel={pharmacy.name}
                onPress={() => router.push(`/pharmacies/${pharmacy.id}`)}
                className="mb-2 rounded-2xl border border-line bg-card px-4 py-3"
              >
                <View className="flex-row items-start justify-between">
                  <View className="me-3 flex-1">
                    <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                      {pharmacy.name}
                    </Text>
                    <Text style={[font.sans, nameAlign]} className="mt-1 text-sm text-mute">
                      {[place, pharmacy.phone, pharmacy.email].filter(Boolean).join(' · ')}
                    </Text>
                    <Text style={[font.sans, nameAlign]} className="mt-1 text-sm text-mute">
                      {pharmacy.lastVisit ? `${t('Last visit')} · ${formatLong(pharmacy.lastVisit)}` : t('No visit yet')}
                    </Text>
                  </View>
                  <View className="rounded-full bg-sand px-2.5 py-1">
                    <Text style={font.medium} className="text-xs text-pine">
                      {t(pharmacy.governorate)}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
          <ListPager page={safePage} pageCount={pageCount} onChange={setPage} />
        </>
      )}
    </View>
  );

  const filters = (
    <View className={`rounded-2xl border border-line bg-card p-4 ${wide ? 'w-80' : 'mb-6'}`}>
      <Text style={font.medium} className="mb-2 text-xs uppercase tracking-widest text-moss">
        {t('Governorate')}
      </Text>
      <View className="flex-row flex-wrap">
        <Chip label="All" active={governorate === 'All'} onPress={() => setGovernorate('All')} />
        {GOVERNORATES.map((item) => (
          <Chip key={item} label={item} active={governorate === item} onPress={() => setGovernorate(item)} />
        ))}
      </View>
    </View>
  );

  return (
    <Screen>
      <View className="flex-row items-start justify-between">
        <View className="me-4 flex-1">
          <PageTitle
            kicker="Registered pharmacies"
            title="Pharmacies"
            detail={plural(pharmacies.length, '1 pharmacy', '{n} pharmacies')}
          />
        </View>
        <View className="flex-row flex-wrap" style={{ gap: 8, direction: 'ltr', justifyContent: 'flex-end' }}>
          <Pressable
            accessibilityRole="button"
            disabled={exporting}
            onPress={() => void exportCsv()}
            className="mt-1 rounded-full border border-line bg-card px-3 py-2"
            style={{ opacity: exporting ? 0.5 : 1 }}
          >
            <Text style={font.medium} className="text-sm text-pine">
              {t(exporting ? 'Exporting…' : 'Export CSV')}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push('/purchase')} className="mt-1 rounded-full bg-clay px-3 py-2">
            <Text style={font.medium} className="text-sm text-card">
              {t('Record purchase')}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={beginAdd} className="mt-1 rounded-full bg-clay px-3 py-2">
            <Text style={font.medium} className="text-sm text-card">
              {t('Add pharmacy')}
            </Text>
          </Pressable>
        </View>
      </View>
      {message ? <Banner tone="ok">{message}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {wide ? (
        <View className="flex-row items-start">
          {list}
          {filters}
        </View>
      ) : (
        <View>
          {filters}
          {list}
        </View>
      )}
      {adding ? (
        <Modal visible transparent animationType="fade" onRequestClose={closePopup}>
          <View className="flex-1 items-center justify-center px-4 py-4" style={{ backgroundColor: 'rgba(6, 36, 63, 0.45)' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close add pharmacy')} onPress={closePopup} className="absolute inset-0" />
            <View
              className="rounded-2xl border border-line bg-card"
              style={{ width: Math.min(width - 32, 560), maxHeight: height - 48, overflow: 'hidden' }}
            >
              <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingVertical: 20 }} keyboardShouldPersistTaps="handled">
                <Text style={font.display} className="mb-4 text-2xl text-ink">
                  {t('Add pharmacy')}
                </Text>
                {formError ? <Banner tone="error">{formError}</Banner> : null}
                <Field label="Name" value={name} onChangeText={setName} placeholder="Pharmacy name" autoCapitalize="words" />
                <Field label="Email" value={email} onChangeText={setEmail} placeholder="pharmacy@email.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
                <Field label="Phone number" value={phone} onChangeText={setPhone} placeholder="01-000000" keyboardType="phone-pad" />
                <Text style={font.medium} className="mb-2 text-xs uppercase tracking-widest text-moss">
                  {t('Governorate')}
                </Text>
                <View className="mb-4 flex-row flex-wrap">
                  {GOVERNORATES.map((item) => (
                    <Chip key={item} label={item} active={formGovernorate === item} onPress={() => setFormGovernorate(item)} />
                  ))}
                </View>
                <Field label="Village" value={village} onChangeText={setVillage} placeholder="Village" autoCapitalize="words" />
                <Field label="Location on maps" value={mapLocation} onChangeText={setMapLocation} placeholder="Google Maps link" autoCapitalize="none" autoCorrect={false} />
                <DateField label="Last visit" value={lastVisit} onChange={setLastVisit} max={todayISO()} />
                <View className="flex-row">
                  <View className="me-3 flex-1">
                    <Button label={busy ? 'Saving…' : 'Save pharmacy'} disabled={busy} onPress={() => void submit()} />
                  </View>
                  <View className="flex-1">
                    <Button label="Cancel" tone="ghost" onPress={closePopup} />
                  </View>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}
