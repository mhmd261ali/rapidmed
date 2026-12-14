import { useCallback, useMemo, useState } from 'react';
import { Linking, Modal, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { Screen } from '../../../components/Screen';
import { Banner, Button, Chip, DateField, Field, PageTitle, TimeField, confirmAction, font } from '../../../components/ui';
import { api } from '../../../lib/api';
import { formatLong, formatMoney, latinRun, monthLabel, todayISO } from '../../../lib/format';
import { plural, useI18n } from '../../../lib/i18n';
import type { Pharmacy, PharmacyOrder, PharmacyOrderStatus } from '../../../lib/types';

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

function shown(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : '—';
}

function dollars(value: number) {
  return latinRun(`$${formatMoney(value).replace(/\u2066|\u2069/g, '')}`);
}

function statusLabel(status: PharmacyOrderStatus) {
  if (status === 'prepared') return 'Prepared';
  if (status === 'delivered') return 'Delivered';
  if (status === 'paid') return 'Paid';
  return 'Cancelled';
}

function nowTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export default function PharmacyScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const pharmacyId = Number(params.id);
  const router = useRouter();
  const { t, nameAlign } = useI18n();
  const { width } = useWindowDimensions();
  const [pharmacy, setPharmacy] = useState<Pharmacy | null>(null);
  const [orders, setOrders] = useState<PharmacyOrder[]>([]);
  const [totalSpent, setTotalSpent] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [formGovernorate, setFormGovernorate] = useState('');
  const [village, setVillage] = useState('');
  const [mapLocation, setMapLocation] = useState('');
  const [lastVisit, setLastVisit] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [visitDate, setVisitDate] = useState(todayISO());
  const [visitTime, setVisitTime] = useState(nowTime());
  const [visitError, setVisitError] = useState<string | null>(null);
  const [visitBusy, setVisitBusy] = useState(false);
  const now = new Date();
  const [historyYear, setHistoryYear] = useState(now.getFullYear());
  const [historyMonth, setHistoryMonth] = useState(now.getMonth());

  const historyOrders = useMemo(() => {
    return orders.filter((order) => {
      const [year, month] = order.boughtOn.split('-').map(Number);
      return year === historyYear && month === historyMonth + 1;
    });
  }, [orders, historyYear, historyMonth]);

  const historySpent = useMemo(
    () =>
      Math.round(
        historyOrders.filter((order) => order.status === 'paid').reduce((sum, order) => sum + order.total, 0) * 100,
      ) / 100,
    [historyOrders],
  );

  function shiftHistoryMonth(amount: number) {
    const next = new Date(historyYear, historyMonth + amount, 1);
    setHistoryYear(next.getFullYear());
    setHistoryMonth(next.getMonth());
  }

  const fillForm = useCallback((record: Pharmacy) => {
    setName(record.name);
    setEmail(record.email ?? '');
    setPhone(record.phone ?? '');
    setFormGovernorate(record.governorate);
    setVillage(record.village || record.city || '');
    setMapLocation(record.mapLocation ?? '');
    setLastVisit(record.lastVisit ?? '');
    setFormError(null);
  }, []);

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
      setTotalSpent(data.totalSpent);
      fillForm(data.pharmacy);
    } catch (reason) {
      setPharmacy(null);
      setError(reason instanceof Error ? reason.message : 'Could not load this pharmacy.');
    } finally {
      setLoading(false);
    }
  }, [pharmacyId, fillForm]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function removePharmacy() {
    if (!pharmacy || busy) return;
    const ok = await confirmAction('Remove this pharmacy?', pharmacy.name);
    if (!ok) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api.deletePharmacy(pharmacy.id);
      router.replace('/pharmacies');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove that pharmacy.');
      setBusy(false);
    }
  }

  async function savePharmacy() {
    if (!pharmacy) return;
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
      const data = await api.updatePharmacy(pharmacy.id, {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        governorate: formGovernorate,
        village: village.trim(),
        mapLocation: mapLocation.trim() || null,
        lastVisit: lastVisit || null,
      });
      setPharmacy(data.pharmacy);
      fillForm(data.pharmacy);
      setEditing(false);
      setMessage(t('Updated “{name}”.', { name: data.pharmacy.name }));
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Could not save the pharmacy.');
    } finally {
      setBusy(false);
    }
  }

  function openVisit() {
    setVisitDate(todayISO());
    setVisitTime(nowTime());
    setVisitError(null);
    setRecording(true);
  }

  async function saveVisit() {
    if (!pharmacy || visitBusy) return;
    const time = visitTime.slice(0, 5);
    if (!DAY.test(visitDate)) {
      setVisitError('Choose the visit date.');
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setVisitError('Use a time like 09:30.');
      return;
    }
    setVisitBusy(true);
    setVisitError(null);
    try {
      await api.createPharmacyVisit(pharmacy.id, { visitedOn: visitDate, visitTime: time });
      setRecording(false);
      setMessage('Visit recorded.');
      await load();
    } catch (reason) {
      setVisitError(reason instanceof Error ? reason.message : 'Could not save the visit.');
    } finally {
      setVisitBusy(false);
    }
  }

  const map = pharmacy?.mapLocation?.trim() || '';
  const mapLink = map && /^https?:\/\//i.test(map) ? map : null;

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.push('/pharmacies')} className="mb-4 self-start">
        <Text style={font.medium} className="text-sm text-moss">
          {t('Back to pharmacies')}
        </Text>
      </Pressable>
      {loading ? (
        <Text style={font.sans} className="text-mute">
          {t('Opening the pharmacy…')}
        </Text>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {message ? <Banner tone="ok">{message}</Banner> : null}
      {pharmacy ? (
        <View>
          <View className="flex-row items-start justify-between">
            <View className="me-4 flex-1">
              <PageTitle kicker="Pharmacy" raw title={pharmacy.name} />
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/purchase', params: { pharmacyId: String(pharmacy.id) } })}
              className="mt-1 rounded-full bg-clay px-3 py-2"
            >
              <Text style={font.medium} className="text-sm text-card">
                {t('Record purchase')}
              </Text>
            </Pressable>
          </View>
          <View className="mb-6 rounded-2xl border border-line bg-card p-5">
            {editing ? (
              <>
                <Text style={font.display} className="mb-4 text-2xl text-ink">
                  {t('Edit pharmacy')}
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
                    <Button label={busy ? 'Saving…' : 'Save changes'} disabled={busy} onPress={() => void savePharmacy()} />
                  </View>
                  <View className="flex-1">
                    <Button
                      label="Cancel"
                      tone="ghost"
                      onPress={() => {
                        if (busy || !pharmacy) return;
                        fillForm(pharmacy);
                        setEditing(false);
                      }}
                    />
                  </View>
                </View>
              </>
            ) : (
              <>
                <View className="mb-4 flex-row items-center justify-between">
                  <View className="rounded-full bg-sand px-2.5 py-1">
                    <Text style={font.medium} className="text-xs text-pine">
                      {t(pharmacy.governorate)}
                    </Text>
                  </View>
                  <View className="flex-row flex-wrap" style={{ gap: 8, justify: 'ltr', justifyContent: 'flex-end' }}>
                    <Pressable accessibilityRole="button" onPress={openVisit} className="rounded-full bg-clay px-3 py-2">
                      <Text style={font.medium} className="text-sm text-card">
                        {t('Record visit')}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        fillForm(pharmacy);
                        setEditing(true);
                      }}
                      className="rounded-full bg-sand px-3 py-2"
                    >
                      <Text style={font.medium} className="text-sm text-pine">
                        {t('Edit')}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('Remove')}
                      disabled={busy}
                      onPress={() => void removePharmacy()}
                      className="rounded-full px-3 py-2"
                      style={{ backgroundColor: '#fdecec', opacity: busy ? 0.5 : 1 }}
                    >
                      <Text style={[font.medium, { color: '#9b3b36' }]} className="text-sm">
                        {t('Remove')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
                <Detail label="Email" value={shown(pharmacy.email)} />
                <Detail label="Phone number" value={shown(pharmacy.phone)} />
                <Detail label="Village" value={shown(pharmacy.village || pharmacy.city)} />
                <View className="mb-3">
                  <Text style={font.medium} className="text-xs uppercase tracking-widest text-moss">
                    {t('Location on maps')}
                  </Text>
                  {mapLink ? (
                    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(mapLink)} className="mt-1 self-start">
                      <Text style={font.medium} className="text-base text-moss">
                        {mapLink}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text style={[font.sans, nameAlign]} className="mt-1 text-base text-ink">
                      {shown(map)}
                    </Text>
                  )}
                </View>
                <Detail label="Last visit" value={pharmacy.lastVisit ? formatLong(pharmacy.lastVisit) : t('No visit yet')} />
              </>
            )}
          </View>

          <Text style={font.medium} className="text-xs uppercase tracking-widest text-moss">
            {t('Purchase history')}
          </Text>
          <Text style={[font.sans, nameAlign]} className="mb-3 mt-2 text-base text-mute">
            {t('Total spent')} · {dollars(totalSpent)}
          </Text>

          <View className="mb-3 flex-row items-center justify-between">
            <Pressable accessibilityRole="button" onPress={() => shiftHistoryMonth(-1)} className="rounded-full border border-line bg-card px-4 py-2">
              <Text style={font.medium} className="text-sm text-ink">
                {t('Previous')}
              </Text>
            </Pressable>
            <Text style={font.medium} className="text-sm text-moss">
              {monthLabel(historyYear, historyMonth)}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => shiftHistoryMonth(1)} className="rounded-full border border-line bg-card px-4 py-2">
              <Text style={font.medium} className="text-sm text-ink">
                {t('Next')}
              </Text>
            </Pressable>
          </View>

          <View className="mb-4 flex-row flex-wrap" style={{ gap: 8, direction: 'ltr' }}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/pharmacies/[id]/history',
                  params: { id: String(pharmacy.id), year: String(historyYear) },
                })
              }
              className="rounded-full bg-sand px-3 py-2"
            >
              <Text style={font.medium} className="text-sm text-pine">
                {t('See year purchases')}
              </Text>
            </Pressable>
          </View>

          <Text style={[font.sans, nameAlign]} className="mb-4 text-base text-mute">
            {t('Spent this month')} · {dollars(historySpent)}
          </Text>

          {orders.length === 0 ? (
            <Text style={font.sans} className="mb-6 text-base text-mute">
              {t('No purchases yet.')}
            </Text>
          ) : historyOrders.length === 0 ? (
            <Text style={font.sans} className="mb-6 text-base text-mute">
              {t('No purchases this month.')}
            </Text>
          ) : (
            historyOrders.map((order) => (
              <View key={order.id} className="mb-3 rounded-2xl border border-line bg-card p-4">
                <View className="mb-3 flex-row items-start justify-between">
                  <View className="me-3 flex-1">
                    <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                      {formatLong(order.boughtOn)}
                    </Text>
                    <Text style={font.sans} className="mt-1 text-sm text-mute">
                      {plural(order.items.length, '1 item', '{n} items')} · {t(statusLabel(order.status))}
                      {order.status === 'delivered' || ((order.amountPaid ?? 0) > 0 && order.status === 'paid')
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
                <View className="mb-2 flex-row border-b border-line pb-2">
                  <Text style={font.medium} className="flex-1 text-xs uppercase tracking-widest text-moss">
                    {t('Item')}
                  </Text>
                  <Text style={[font.medium, { width: 72, textAlign: 'right' }]} className="text-xs uppercase tracking-widest text-moss">
                    {t('Number')}
                  </Text>
                  <Text style={[font.medium, { width: 96, textAlign: 'right' }]} className="text-xs uppercase tracking-widest text-moss">
                    {t('Price each')}
                  </Text>
                  <Text style={[font.medium, { width: 96, textAlign: 'right' }]} className="text-xs uppercase tracking-widest text-moss">
                    {t('Total')}
                  </Text>
                </View>
                {order.items.map((item) => (
                  <View key={item.id} className="flex-row items-center border-b border-line py-2">
                    <View className="flex-1">
                      <Text style={[font.sans, nameAlign]} className="text-sm text-ink">
                        {item.name}
                      </Text>
                      {item.discountPercent > 0 ? (
                        <Text style={[font.sans, nameAlign]} className="mt-0.5 text-xs text-mute">
                          {t('{discount}% off {price}', { discount: item.discountPercent, price: dollars(item.listPrice) })}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[font.sans, { width: 72, textAlign: 'right' }]} className="text-sm text-ink">
                      {latinRun(item.quantity)}
                    </Text>
                    <Text style={[font.sans, { width: 96, textAlign: 'right' }]} className="text-sm text-ink">
                      {dollars(item.unitPrice)}
                    </Text>
                    <Text style={[font.semibold, { width: 96, textAlign: 'right' }]} className="text-sm text-ink">
                      {dollars(item.lineTotal)}
                    </Text>
                  </View>
                ))}
                <View className="mt-3 flex-row items-center justify-between">
                  <Text style={font.medium} className="text-sm text-mute">
                    {t('Order total')}
                  </Text>
                  <Text style={font.semibold} className="text-base text-ink">
                    {dollars(order.total)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}
      {recording ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => { if (!visitBusy) setRecording(false); }}>
          <View className="flex-1 items-center justify-center px-4" style={{ backgroundColor: 'rgba(6, 36, 63, 0.45)' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close record visit')} onPress={() => { if (!visitBusy) setRecording(false); }} className="absolute inset-0" />
            <View className="rounded-2xl border border-line bg-card px-6 py-5" style={{ width: Math.min(width - 32, 480) }}>
              <Text style={font.display} className="mb-4 text-2xl text-ink">
                {t('Record visit')}
              </Text>
              {visitError ? <Banner tone="error">{visitError}</Banner> : null}
              <DateField label="Date" value={visitDate} onChange={setVisitDate} />
              <TimeField label="Time" value={visitTime} onChange={setVisitTime} />
              <View className="flex-row">
                <View className="me-3 flex-1">
                  <Button label={visitBusy ? 'Saving…' : 'Save visit'} disabled={visitBusy} onPress={() => void saveVisit()} />
                </View>
                <View className="flex-1">
                  <Button label="Cancel" tone="ghost" onPress={() => { if (!visitBusy) setRecording(false); }} />
                </View>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  const { t, nameAlign } = useI18n();
  return (
    <View className="mb-3">
      <Text style={font.medium} className="text-xs uppercase tracking-widest text-moss">
        {t(label)}
      </Text>
      <Text style={[font.sans, nameAlign]} className="mt-1 text-base text-ink">
        {value}
      </Text>
    </View>
  );
}
