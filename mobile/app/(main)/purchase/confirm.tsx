import { useMemo, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';

import { InstrumentPhoto } from '../../../components/InstrumentPhoto';
import { Screen } from '../../../components/Screen';
import { Banner, Button, DateField, Field, PageTitle, font } from '../../../components/ui';
import { api } from '../../../lib/api';
import { latinRun, todayISO, WIDE } from '../../../lib/format';
import { useI18n } from '../../../lib/i18n';
import { chargedPrice, chosenItems, dollars, overStockError, readDiscount, readPrice, readQuantity, usePurchaseDraft, type Draft } from '../../../lib/purchaseDraft';

export default function ConfirmPurchaseScreen() {
  const { t, nameAlign } = useI18n();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const { pharmacy, catalog, lines, setLines, boughtOn, setBoughtOn, setMessage, resetLines } = usePurchaseDraft();
  const photos = useMemo(() => new Map(catalog.map((item) => [item.id, item.hasImage])), [catalog]);
  const [editing, setEditing] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const review = useMemo(() => chosenItems(lines), [lines]);
  const total = useMemo(() => {
    const sum = lines.reduce((amount, line) => {
      const quantity = readQuantity(line.quantity);
      const price = readPrice(line.price);
      const discount = readDiscount(line.discount);
      if (quantity == null || quantity < 1 || price == null || discount == null) return amount;
      return amount + Math.round(chargedPrice(price, discount) * quantity * 100) / 100;
    }, 0);
    return Math.round(sum * 100) / 100;
  }, [lines]);
  const shown = useMemo(
    () =>
      lines.filter((line) => {
        if (editing.includes(line.id)) return true;
        const quantity = readQuantity(line.quantity);
        return quantity != null && quantity >= 1 && readPrice(line.price) != null && readDiscount(line.discount) != null;
      }),
    [lines, editing],
  );

  function updateLine(id: number, patch: Partial<Draft>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }

  function toggleEdit(id: number) {
    if (!editing.includes(id)) {
      setError(null);
      setEditing((current) => [...current, id]);
      return;
    }
    const line = lines.find((item) => item.id === id);
    const quantity = line ? readQuantity(line.quantity) : null;
    const price = line ? readPrice(line.price) : null;
    const discount = line ? readDiscount(line.discount) : null;
    if (quantity == null || quantity < 1) {
      setError('Enter a quantity of at least 1.');
      return;
    }
    if (line && quantity > (Number(line.stock) || 0)) {
      setError(`Not enough stock for ${line.name}: only ${Number(line.stock) || 0} left.`);
      return;
    }
    if (price == null) {
      setError('Enter a price.');
      return;
    }
    if (discount == null) {
      setError('Enter a discount from 0 to 100.');
      return;
    }
    setError(null);
    setEditing((current) => current.filter((item) => item !== id));
  }

  async function submit() {
    if (!pharmacy) {
      setError('Choose a pharmacy.');
      return;
    }
    if (review.error || review.items.length === 0) {
      setError(review.error || 'Add at least one item.');
      return;
    }
    if (!boughtOn || !/^\d{4}-\d{2}-\d{2}$/.test(boughtOn)) {
      setError('Choose the purchase date.');
      return;
    }
    if (boughtOn > todayISO()) {
      setError('Purchase date cannot be in the future.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await api.createPharmacyOrder(pharmacy.id, {
        boughtOn,
        items: review.items.map((item) => ({
          instrumentId: item.id,
          name: item.name,
          quantity: item.quantity,
          listPrice: item.listPrice,
          discountPercent: item.discountPercent,
          unitPrice: item.unitPrice,
        })),
      });
      setMessage(t('Recorded {total} for {name}.', { total: dollars(data.order.total), name: pharmacy.name }));
      resetLines();
      router.replace('/purchase');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the purchase.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.push('/purchase')} className="mb-4 self-start">
        <Text style={font.medium} className="text-sm text-moss">
          {t('Back to purchase')}
        </Text>
      </Pressable>
      <PageTitle kicker="Purchase" title="Confirm purchase" detail="Review the items, then choose the date." />
      {!pharmacy ? <Banner tone="error">Choose a pharmacy.</Banner> : null}
      {pharmacy ? (
        <Text style={[font.semibold, nameAlign]} className="mb-4 text-lg text-ink">
          {pharmacy.name}
        </Text>
      ) : null}
      {review.error && editing.length === 0 ? <Banner tone="error">{review.error}</Banner> : null}
      {shown.map((line) => {
        const quantity = readQuantity(line.quantity);
        const price = readPrice(line.price);
        const discount = readDiscount(line.discount);
        const ready = quantity != null && quantity >= 1 && price != null && discount != null;
        const open = editing.includes(line.id);
        const stockError = overStockError(line);
        return (
          <View key={line.id} className="mb-3 rounded-2xl border border-line bg-card px-4 py-4">
            <View className="mb-3 flex-row items-center">
              {photos.get(line.id) ? (
                <InstrumentPhoto id={line.id} size={64} />
              ) : (
                <View className="bg-sand" style={{ width: 64, height: 64, borderRadius: 12 }} />
              )}
              <View className="mx-3 flex-1">
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
                  <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                    {line.name}
                  </Text>
                  <View className="rounded-full px-2.5 py-1" style={{ marginStart: 8, backgroundColor: line.stock > 0 ? '#E5F4F8' : '#fdecec' }}>
                    <Text style={[font.medium, { color: line.stock > 0 ? '#02376A' : '#9b3b36' }]} className="text-xs">
                      {line.stock > 0 ? t('{n} left', { n: line.stock }) : t('Out of stock')}
                    </Text>
                  </View>
                </View>
              </View>
              <Pressable accessibilityRole="button" onPress={() => toggleEdit(line.id)} className="rounded-full bg-clay px-3 py-2">
                <Text style={font.medium} className="text-sm text-card">
                  {t(open ? 'Done' : 'Edit')}
                </Text>
              </Pressable>
            </View>
            {open ? (
              <>
                <View className={wide ? 'flex-row items-end' : ''}>
                  <View className={wide ? 'me-3' : ''} style={wide ? { width: 120 } : undefined}>
                    <Field label="Quantity" value={line.quantity} onChangeText={(value) => updateLine(line.id, { quantity: value })} keyboardType="number-pad" />
                  </View>
                  <View className={wide ? 'me-3' : ''} style={wide ? { width: 150 } : undefined}>
                    <Field label="Price" value={line.price} onChangeText={(value) => updateLine(line.id, { price: value })} keyboardType="decimal-pad" />
                  </View>
                  <View style={wide ? { width: 150 } : undefined}>
                    <Field label="Discount %" value={line.discount} onChangeText={(value) => updateLine(line.id, { discount: value })} keyboardType="decimal-pad" />
                  </View>
                </View>
                {stockError ? (
                  <Text style={[font.medium, { color: '#9b3b36' }]} className="-mt-1 text-sm leading-5">
                    {stockError}
                  </Text>
                ) : null}
              </>
            ) : ready ? (
              <>
                <Fact label="Quantity" value={latinRun(quantity)} />
                <Fact label="Price" value={dollars(price)} />
                <Fact label="Discount %" value={latinRun(`${discount}%`)} />
              </>
            ) : null}
          </View>
        );
      })}
      <View className="mt-3 border-t border-line pt-4">
        {error ? <Banner tone="error">{error}</Banner> : null}
        <View className="mb-4 flex-row items-center justify-between">
          <Text style={font.medium} className="text-base text-mute">
            {t('Total price')}
          </Text>
          <Text style={font.display} className="text-3xl text-pine">
            {dollars(total)}
          </Text>
        </View>
        <DateField label="Date" value={boughtOn} onChange={setBoughtOn} max={todayISO()} />
        <Button label={busy ? 'Submitting…' : 'Submit purchase'} disabled={busy || !pharmacy || !!review.error || review.items.length === 0} onPress={() => void submit()} />
      </View>
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  return (
    <View className="mb-2 flex-row items-center justify-between">
      <Text style={font.medium} className="text-sm text-mute">
        {t(label)}
      </Text>
      <Text style={font.semibold} className="text-base text-ink">
        {value}
      </Text>
    </View>
  );
}
