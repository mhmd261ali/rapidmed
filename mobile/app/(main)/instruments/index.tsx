import { useCallback, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';

import { InstrumentPhoto } from '../../../components/InstrumentPhoto';
import { Screen } from '../../../components/Screen';
import { Banner, Button, Chip, Field, PageTitle, confirmAction, font } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { downloadCsv } from '../../../lib/files';
import { formatMoney, latinRun, WIDE } from '../../../lib/format';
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

type ActionIconName = 'add' | 'edit' | 'remove';

function ActionIcon({ name, color, size = 20 }: { name: ActionIconName; color: string; size?: number }) {
  if (Platform.OS !== 'web') {
    const mark = name === 'add' ? '+' : name === 'edit' ? '✎' : '🗑';
    return <Text style={[font.semibold, { color, fontSize: name === 'add' ? size + 2 : size - 3, lineHeight: size + 2 }]}>{mark}</Text>;
  }
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  if (name === 'add') {
    return (
      <svg {...common}>
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
    );
  }
  if (name === 'edit') {
    return (
      <svg {...common}>
        <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
        <path d="m15 5 4 4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}

export default function EquipmentsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { width, height } = useWindowDimensions();
  const wideLayout = width >= WIDE;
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
  const [exporting, setExporting] = useState(false);
  const [categoryPopup, setCategoryPopup] = useState(false);
  const [restock, setRestock] = useState<Instrument | null>(null);
  const [restockQty, setRestockQty] = useState('');
  const [restockError, setRestockError] = useState<string | null>(null);
  const [restockBusy, setRestockBusy] = useState(false);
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

  async function exportCsv() {
    setExporting(true);
    setError(null);
    try {
      await downloadCsv('/api/instruments/export', 'equipments.csv');
      setMessage(t('Exported equipments.csv.'));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not export the CSV.');
    } finally {
      setExporting(false);
    }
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

  function openRestock(item: Instrument) {
    setRestock(item);
    setRestockQty('');
    setRestockError(null);
    setMessage(null);
  }

  function closeRestock() {
    if (restockBusy) return;
    setRestock(null);
    setRestockQty('');
    setRestockError(null);
  }

  async function submitRestock() {
    if (!restock) return;
    const added = quantityOf(restockQty);
    if (added == null || added < 1) {
      setRestockError('Enter a quantity of at least 1.');
      return;
    }
    const item = restock;
    setRestockBusy(true);
    setRestockError(null);
    try {
      await api.addInstrumentQuantity(item.id, added);
      setMessage(t('Added {n} to “{name}”.', { n: added, name: item.name }));
      setRestock(null);
      setRestockQty('');
      await load();
    } catch (reason) {
      setRestockError(reason instanceof Error ? reason.message : 'Could not add that quantity.');
    } finally {
      setRestockBusy(false);
    }
  }

  function renderActions(item: Instrument) {
    const buttonSize = wideLayout ? 'h-10 w-10' : 'h-9 w-9';
    const iconSize = wideLayout ? 20 : 18;
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Edit')}
          onPress={() => router.push({ pathname: '/instruments/[id]', params: { id: String(item.id) } })}
          className={`${buttonSize} items-center justify-center rounded-full bg-clay`}
        >
          <ActionIcon name="edit" color="#ffffff" size={iconSize} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Add quantity')}
          onPress={() => openRestock(item)}
          className={`${buttonSize} items-center justify-center rounded-full bg-sand`}
        >
          <ActionIcon name="add" color="#02376A" size={iconSize} />
        </Pressable>
        {remove ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Remove')}
            onPress={() => void removeInstrument(item)}
            className={`${buttonSize} items-center justify-center rounded-full bg-[#fdecec]`}
          >
            <ActionIcon name="remove" color="#9b3b36" size={iconSize} />
          </Pressable>
        ) : null}
      </>
    );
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
        <View className="flex-row items-center" style={{ gap: 8, direction: 'ltr' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Export CSV')}
            disabled={exporting}
            onPress={() => void exportCsv()}
            className="mt-1 rounded-full border border-line bg-card px-3 py-2"
            style={{ opacity: exporting ? 0.5 : 1 }}
          >
            <Text style={font.medium} className="text-sm text-pine">
              {t(exporting ? 'Exporting…' : 'Export CSV')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Add equipment')}
            onPress={beginAdd}
            className="mt-1 h-11 w-11 items-center justify-center rounded-full bg-clay"
          >
            <ActionIcon name="add" color="#ffffff" />
          </Pressable>
        </View>
      </View>
      {message ? <Banner tone="ok">{message}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {wideLayout ? (
        <>
          <Text style={[font.medium, nameAlign]} className="mb-2 text-xs uppercase tracking-widest text-moss">
            {t('Category')}
          </Text>
          <View className="mb-4 flex-row flex-wrap">
            <Chip label="All" active={category === 'All'} onPress={() => setCategory('All')} />
            {categories.map((item) => (
              <Chip key={item} label={item} active={category === item} onPress={() => setCategory(item)} />
            ))}
          </View>
        </>
      ) : (
        <View className="mb-4 flex-row items-center justify-between" style={{ flexDirection: 'row', direction: 'ltr' }}>
          <Text style={font.medium} className="text-xs uppercase tracking-widest text-moss">
            {t('Category')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Categories')}
            onPress={() => setCategoryPopup(true)}
            className="rounded-full border border-line bg-card px-3 py-2"
            style={category !== 'All' ? { backgroundColor: '#02376A', borderColor: '#02376A' } : undefined}
          >
            <Text style={[font.medium, { color: category !== 'All' ? '#ffffff' : '#06243F' }]} className="text-sm">
              {t('Categories')}
            </Text>
          </Pressable>
        </View>
      )}
      {visible.length === 0 ? (
        <Text style={[font.sans, nameAlign]} className="text-base text-mute">
          {t('No equipment yet.')}
        </Text>
      ) : (
        visible.map((item) => (
          <View key={item.id} className="mb-3 rounded-2xl border border-line bg-card p-3">
            <View className="flex-row items-center">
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
                {item.quantity <= 0 ? (
                  <View className="mt-1.5 self-start rounded-full bg-[#fdecec] px-2.5 py-1">
                    <Text style={font.medium} className="text-xs text-[#9b3b36]">
                      {t('Out of stock')}
                    </Text>
                  </View>
                ) : null}
              </View>
              {wideLayout ? (
                <View className="ms-3 flex-row items-center" style={{ gap: 8 }}>
                  {renderActions(item)}
                </View>
              ) : null}
            </View>
            {wideLayout ? null : (
              <View
                className="mt-3 flex-row items-center"
                style={{ flexDirection: 'row', direction: 'ltr', justifyContent: 'flex-end', gap: 8 }}
              >
                {renderActions(item)}
              </View>
            )}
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
      {restock ? (
        <Modal visible transparent animationType="fade" onRequestClose={closeRestock}>
          <View className="flex-1 items-center justify-center px-4 py-4" style={{ backgroundColor: 'rgba(6, 36, 63, 0.45)' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close add quantity')} onPress={closeRestock} className="absolute inset-0" />
            <View className="rounded-2xl border border-line bg-card" style={{ width: Math.min(width - 32, 480), paddingHorizontal: 24, paddingVertical: 20 }}>
              <Text style={font.display} className="text-2xl text-ink">
                {t('Add quantity')}
              </Text>
              <Text style={[font.semibold, nameAlign]} className="mt-3 text-lg text-ink">
                {restock.name}
              </Text>
              <Text style={[font.sans, nameAlign]} className="mt-0.5 text-sm text-mute">
                {t('Quantity')} {latinRun(restock.quantity)}
                {restock.paidPrice != null ? ` · ${t('Each {price}', { price: dollars(restock.paidPrice) })}` : ''}
              </Text>
              {restockError ? (
                <View className="mt-4">
                  <Banner tone="error">{restockError}</Banner>
                </View>
              ) : null}
              <View className="mt-4">
                <Field label="Quantity to add" value={restockQty} onChangeText={setRestockQty} keyboardType="number-pad" placeholder="0" />
              </View>
              {(() => {
                const added = quantityOf(restockQty);
                return added != null && added > 0 && restock.paidPrice != null ? (
                  <Text style={[font.sans, nameAlign]} className="-mt-1 mb-4 text-sm text-mute">
                    {t('This adds {total} to expenses.', { total: dollars(added * restock.paidPrice) })}
                  </Text>
                ) : null;
              })()}
              <View className="flex-row">
                <View className="me-3 flex-1">
                  <Button label={restockBusy ? 'Saving…' : 'Add quantity'} disabled={restockBusy} onPress={() => void submitRestock()} />
                </View>
                <View className="flex-1">
                  <Button label="Cancel" tone="ghost" onPress={closeRestock} />
                </View>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {categoryPopup ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setCategoryPopup(false)}>
          <View className="flex-1 items-center justify-center px-4 py-4" style={{ backgroundColor: 'rgba(6, 36, 63, 0.45)' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close categories')} onPress={() => setCategoryPopup(false)} className="absolute inset-0" />
            <View className="rounded-2xl border border-line bg-card" style={{ width: Math.min(width - 32, 480), paddingHorizontal: 20, paddingVertical: 18 }}>
              <View className="mb-3 flex-row items-center justify-between">
                <Text style={font.display} className="text-2xl text-ink">
                  {t('Categories')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('Close categories')}
                  onPress={() => setCategoryPopup(false)}
                  className="h-9 w-9 items-center justify-center rounded-full bg-paper"
                >
                  <Text style={[font.medium, { color: '#02376A', fontSize: 22, lineHeight: 24 }]}>×</Text>
                </Pressable>
              </View>
              <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
                {['All', ...categories].map((item) => {
                  const active = category === item;
                  return (
                    <Pressable
                      key={item}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        setCategory(item);
                        setCategoryPopup(false);
                      }}
                      className="mb-2 flex-row items-center justify-between rounded-xl border px-4 py-3"
                      style={{
                        backgroundColor: active ? '#02376A' : '#ffffff',
                        borderColor: active ? '#02376A' : '#C5D7E4',
                      }}
                    >
                      <Text style={[active ? font.semibold : font.sans, { color: active ? '#ffffff' : '#06243F' }]} className="text-base">
                        {t(item)}
                      </Text>
                      {active ? (
                        <Text style={[font.semibold, { color: '#ffffff' }]} className="text-base">
                          ✓
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}
