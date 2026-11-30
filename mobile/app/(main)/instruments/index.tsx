import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';

import { InstrumentPhoto } from '../../../components/InstrumentPhoto';
import { Screen } from '../../../components/Screen';
import { Banner, Button, Chip, Field, PageTitle, confirmAction, font } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatMoney, latinRun } from '../../../lib/format';
import { useI18n } from '../../../lib/i18n';
import { canDelete } from '../../../lib/permissions';
import type { Instrument, PickedFile } from '../../../lib/types';

function priceOf(value: string) {
  const amount = Number(value.trim());
  if (value.trim() === '' || !Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100) / 100;
}

function quantityOf(value: string) {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const amount = Number(trimmed);
  if (amount > 1000000) return null;
  return amount;
}

function dollars(value: number) {
  return latinRun(`$${formatMoney(value).replace(/\u2066|\u2069/g, '')}`);
}

export default function EquipmentsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { width, height } = useWindowDimensions();
  const { t, nameAlign } = useI18n();
  const [category, setCategory] = useState('All');
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [paidPrice, setPaidPrice] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [formCategory, setFormCategory] = useState('');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [image, setImage] = useState<PickedFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = user ? canDelete(user.role) : false;

  const load = useCallback(async () => {
    try {
      const data = await api.instruments();
      setInstruments(data.instruments);
      setCategories(data.categories);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load equipment.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const visible = useMemo(
    () => instruments.filter((item) => category === 'All' || item.category === category),
    [instruments, category],
  );

  const typedCategory = formCategory.trim();
  const categoryOptions = typedCategory
    ? [typedCategory, ...categories.filter((item) => item.toLocaleLowerCase() !== typedCategory.toLocaleLowerCase())]
    : categories;

  function resetForm() {
    setName('');
    setSummary('');
    setDescription('');
    setPrice('');
    setPaidPrice('');
    setQuantity('0');
    setFormCategory('');
    setCategoryOpen(false);
    setImage(null);
    setFormError(null);
  }

  function beginAdd() {
    resetForm();
    setAdding(true);
    setMessage(null);
  }

  function cancelAdd() {
    if (busy) return;
    setAdding(false);
    resetForm();
  }

  async function pickImage() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    setImage({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? undefined,
      file: 'file' in asset ? (asset.file as Blob | undefined) : undefined,
    });
  }

  async function submit() {
    const enteredPrice = priceOf(price);
    const enteredPaid = priceOf(paidPrice);
    const enteredQuantity = quantityOf(quantity);
    if (!name.trim()) {
      setFormError('Name the equipment.');
      return;
    }
    if (summary.trim().length > 240) {
      setFormError('Small description must be 240 characters or fewer.');
      return;
    }
    if (enteredPrice == null) {
      setFormError('Enter the price.');
      return;
    }
    if (enteredPaid == null) {
      setFormError('Enter the price paid.');
      return;
    }
    if (enteredPaid >= enteredPrice) {
      setFormError('The price paid has to be less than the selling price.');
      return;
    }
    if (enteredQuantity == null) {
      setFormError('Enter the quantity.');
      return;
    }
    if (typedCategory.length < 2) {
      setFormError('Enter a category.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api.createInstrument({
        name: name.trim(),
        summary: summary.trim(),
        description: description.trim(),
        category: typedCategory,
        price: enteredPrice,
        paidPrice: enteredPaid,
        quantity: enteredQuantity,
        image: image ?? undefined,
      });
      setMessage(t('Added “{name}”.', { name: name.trim() }));
      setAdding(false);
      resetForm();
      await load();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Could not add that equipment.');
    } finally {
      setBusy(false);
    }
  }

  async function removeInstrument(item: Instrument) {
    const ok = await confirmAction('Remove this equipment?', item.name);
    if (!ok) return;
    try {
      await api.deleteInstrument(item.id);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove that equipment.');
    }
  }

  return (
    <Screen>
      <View className="flex-row items-start justify-between">
        <View className="me-4 flex-1">
          <PageTitle title="Equipments" detail="Each item shows its photo, title, short description, price, and quantity." />
        </View>
        <Pressable accessibilityRole="button" onPress={beginAdd} className="mt-1 rounded-full bg-clay px-3 py-2">
          <Text style={font.medium} className="text-sm text-card">
            {t('Add equipment')}
          </Text>
        </Pressable>
      </View>
      {message ? <Banner tone="ok">{message}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Text style={[font.medium, nameAlign]} className="mb-2 text-xs uppercase tracking-widest text-moss">
        {t('Category')}
      </Text>
      <View className="mb-4 flex-row flex-wrap">
        <Chip label="All" active={category === 'All'} onPress={() => setCategory('All')} />
        {categories.map((item) => (
          <Chip key={item} label={item} active={category === item} onPress={() => setCategory(item)} />
        ))}
      </View>
      {visible.length === 0 ? (
        <Text style={[font.sans, nameAlign]} className="text-base text-mute">
          {t('No equipment yet.')}
        </Text>
      ) : (
        visible.map((item) => (
          <View key={item.id} className="mb-3 flex-row items-center rounded-2xl border border-line bg-card p-3">
            {item.hasImage ? (
              <InstrumentPhoto id={item.id} size={72} />
            ) : (
              <View className="bg-sand" style={{ width: 72, height: 72, borderRadius: 12 }} />
            )}
            <View className="ms-3 flex-1">
              <Text style={[font.semibold, nameAlign]} className="text-lg text-ink" numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={[font.sans, nameAlign]} className="mt-0.5 text-sm leading-5 text-mute" numberOfLines={2}>
                {item.summary?.trim() || '—'}
              </Text>
              <Text style={[font.medium, nameAlign]} className="mt-1 text-sm text-ink">
                {dollars(item.price)}
                {'  ·  '}
                {t('Quantity')} {latinRun(item.quantity)}
              </Text>
            </View>
            <View className="ms-3 items-end">
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/instruments/[id]', params: { id: String(item.id) } })}
                className="rounded-full bg-clay px-3 py-2"
              >
                <Text style={font.medium} className="text-sm text-card">
                  {t('Edit')}
                </Text>
              </Pressable>
              {remove ? (
                <Pressable accessibilityRole="button" onPress={() => void removeInstrument(item)} className="mt-2">
                  <Text style={font.medium} className="text-xs text-moss">
                    {t('Remove')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))
      )}
      {adding ? (
        <Modal visible transparent animationType="fade" onRequestClose={cancelAdd}>
          <View className="flex-1 items-center justify-center px-4 py-4" style={{ backgroundColor: 'rgba(6, 36, 63, 0.45)' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close add equipment')} onPress={cancelAdd} className="absolute inset-0" />
            <View
              className="rounded-2xl border border-line bg-card"
              style={{ width: Math.min(width - 32, 560), maxHeight: height - 48, overflow: 'hidden' }}
            >
              <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingVertical: 20 }} keyboardShouldPersistTaps="handled">
                <Text style={font.display} className="mb-4 text-2xl text-ink">
                  {t('Add equipment')}
                </Text>
                {formError ? <Banner tone="error">{formError}</Banner> : null}
                <Field label="Title" value={name} onChangeText={setName} placeholder="Equipment name" autoCapitalize="words" />
                <Field label="Small description" value={summary} onChangeText={setSummary} placeholder="A short line" />
                <Field
                  label="Description"
                  value={description}
                  onChangeText={setDescription}
                  placeholder="The full description"
                  multiline
                  style={{ minHeight: 96, textAlignVertical: 'top' }}
                />
                <Field label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0" />
                <Field label="Price paid" value={paidPrice} onChangeText={setPaidPrice} keyboardType="decimal-pad" placeholder="0" />
                <Field label="Quantity" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" placeholder="0" />
                <Field
                  label="Category"
                  value={formCategory}
                  onChangeText={(value) => {
                    setFormCategory(value);
                    setCategoryOpen(true);
                  }}
                  onFocus={() => setCategoryOpen(true)}
                  onBlur={() => {
                    setTimeout(() => setCategoryOpen(false), 180);
                  }}
                  placeholder="Type a category"
                  autoCapitalize="words"
                />
                {categoryOpen && categoryOptions.length > 0 ? (
                  <View className="-mt-2 mb-4 overflow-hidden rounded-xl border border-line">
                    {categoryOptions.map((option, index) => {
                      const isTyped = index === 0 && typedCategory.length > 0;
                      const isNew = isTyped && !categories.some((item) => item.toLocaleLowerCase() === option.toLocaleLowerCase());
                      return (
                        <Pressable
                          key={`${option}-${index}`}
                          accessibilityRole="button"
                          onPress={() => {
                            setFormCategory(option);
                            setCategoryOpen(false);
                          }}
                          className={`px-3 py-3 ${index > 0 ? 'border-t border-line' : ''} ${isTyped ? 'bg-sand' : 'bg-card'}`}
                        >
                          <Text style={font.sans} className="text-base text-ink">
                            {option}
                          </Text>
                          {isNew ? (
                            <Text style={font.medium} className="mt-0.5 text-xs text-moss">
                              {t('New category')}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                <Pressable accessibilityRole="button" onPress={() => void pickImage()} className="mb-4 rounded-xl border border-dashed border-line bg-card px-3 py-3">
                  <Text style={font.medium} className="text-sm text-ink">
                    {image ? image.name : t('Choose an image')}
                  </Text>
                </Pressable>
                <View className="flex-row">
                  <View className="me-3 flex-1">
                    <Button label={busy ? 'Saving…' : 'Save equipment'} disabled={busy} onPress={() => void submit()} />
                  </View>
                  <View className="flex-1">
                    <Button label="Cancel" tone="ghost" onPress={cancelAdd} />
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
