import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { InstrumentPhoto } from '../../../components/InstrumentPhoto';
import { Screen } from '../../../components/Screen';
import { Banner, Button, Field, FilterIcon, PageTitle, font } from '../../../components/ui';
import { api } from '../../../lib/api';
import { WIDE } from '../../../lib/format';
import { useI18n } from '../../../lib/i18n';
import { chargedPrice, chosenItems, dollars, fromEquipment, overStockError, readDiscount, readPrice, readQuantity, usePurchaseDraft, type Draft } from '../../../lib/purchaseDraft';
import type { Pharmacy } from '../../../lib/types';

const PAGE_SIZE = 25;

export default function PurchaseScreen() {
  const { t, nameAlign } = useI18n();
  const router = useRouter();
  const params = useLocalSearchParams<{ pharmacyId?: string }>();
  const appliedPharmacy = useRef(false);
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const { pharmacy, setPharmacy, catalog, setCatalog, lines, setLines, message, setMessage } = usePurchaseDraft();
  const [query, setQuery] = useState('');
  const [itemQuery, setItemQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState<'name' | 'price-asc' | 'price-desc'>('name');
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [openIds, setOpenIds] = useState<number[]>([]);
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const loadEquipment = useCallback(async () => {
    const data = await api.instruments();
    const equipment = [...data.instruments].sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
    setCatalog(equipment);
    setLines((current) =>
      equipment.map((item) => {
        const existing = current.find((line) => line.id === item.id);
        return existing
          ? { ...existing, name: item.name, category: item.category, summary: item.summary ?? '', description: item.description ?? '', stock: Number(item.quantity) || 0 }
          : fromEquipment(item);
      }),
    );
  }, []);

  const loadPharmacies = useCallback(async () => {
    const data = await api.pharmacies(query, 'All');
    setPharmacies(data.pharmacies);
  }, [query]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError(null);
      void (async () => {
        try {
          await loadEquipment();
        } catch (reason) {
          if (active) setError(reason instanceof Error ? reason.message : 'Could not load equipment.');
        } finally {
          if (active) setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }, [loadEquipment]),
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const handle = setTimeout(() => {
        void loadPharmacies().catch((reason) => {
          if (active) setError(reason instanceof Error ? reason.message : 'Could not load pharmacies.');
        });
      }, 200);
      return () => {
        active = false;
        clearTimeout(handle);
      };
    }, [loadPharmacies]),
  );

  useEffect(() => {
    if (!message) return;
    setOpenIds([]);
    setPage(0);
  }, [message]);

  useEffect(() => {
    if (appliedPharmacy.current) return;
    const id = Number(params.pharmacyId);
    if (!Number.isInteger(id)) return;
    const match = pharmacies.find((item) => item.id === id);
    if (!match) return;
    appliedPharmacy.current = true;
    setPharmacy(match);
  }, [params.pharmacyId, pharmacies, setPharmacy]);

  function updateLine(id: number, patch: Partial<Draft>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }

  // Nothing valid to add yet (all quantities 0, invalid, or above stock) => Confirm stays disabled.
  const canConfirm = useMemo(() => {
    const result = chosenItems(lines);
    return !result.error && result.items.length > 0;
  }, [lines]);

  const categories = useMemo(() => [...new Set(lines.map((line) => line.category))].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' })), [lines]);

  const visible = useMemo(() => {
    const needle = itemQuery.trim().toLowerCase();
    const filtered = lines.filter((line) => {
      if (category !== 'All' && line.category !== category) return false;
      if (inStockOnly && !(line.stock > 0)) return false;
      if (!needle) return true;
      return [line.name, line.summary ?? '', line.description ?? '', line.category].join(' ').toLowerCase().includes(needle);
    });
    return [...filtered].sort((left, right) => {
      if (sort !== 'name') {
        const leftPrice = readPrice(left.price);
        const rightPrice = readPrice(right.price);
        if (leftPrice != null && rightPrice != null && leftPrice !== rightPrice) {
          return sort === 'price-asc' ? leftPrice - rightPrice : rightPrice - leftPrice;
        }
        if (leftPrice == null && rightPrice != null) return 1;
        if (leftPrice != null && rightPrice == null) return -1;
      }
      return left.name.localeCompare(right.name, undefined, { sensitivity: 'base' });
    });
  }, [lines, itemQuery, category, sort, inStockOnly]);

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = visible.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const photos = useMemo(() => new Map(catalog.map((item) => [item.id, item.hasImage])), [catalog]);

  function confirm() {
    if (!pharmacy) {
      setFormError('Choose a pharmacy.');
      return;
    }
    const result = chosenItems(lines);
    if (result.error) {
      setFormError(result.error);
      return;
    }
    setFormError(null);
    setMessage(null);
    router.push('/purchase/confirm');
  }

  return (
    <Screen>
      <PageTitle
        kicker="Purchase"
        title="Purchase"
        detail="Choose a pharmacy, then set the quantity, price, and discount for each item. The discount changes that item’s price only."
      />
      {loading ? (
        <Text style={font.sans} className="text-mute">
          {t('Loading the purchase…')}
        </Text>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {message ? <Banner tone="ok">{message}</Banner> : null}

      {pharmacy ? (
        <View className="mb-6 flex-row items-center justify-between rounded-2xl border border-line bg-card px-4 py-3">
          <View className="me-3 flex-1">
            <Text style={font.medium} className="text-xs uppercase tracking-widest text-moss">
              {t('Pharmacy')}
            </Text>
            <Text style={[font.semibold, nameAlign]} className="mt-1 text-lg text-ink">
              {pharmacy.name}
            </Text>
            <Text style={[font.sans, nameAlign]} className="mt-0.5 text-sm text-mute">
              {t(pharmacy.governorate)}
              {pharmacy.village || pharmacy.city ? ` · ${pharmacy.village || pharmacy.city}` : ''}
            </Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => setPharmacy(null)} className="rounded-full bg-sand px-3 py-2">
            <Text style={font.medium} className="text-sm text-pine">
              {t('Change pharmacy')}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View className="mb-6">
          <Field label="Pharmacy" value={query} onChangeText={setQuery} placeholder="Search pharmacies" autoCapitalize="words" />
          {pharmacies.length === 0 ? (
            <Text style={font.sans} className="text-base text-mute">
              {t('No pharmacies match these filters.')}
            </Text>
          ) : (
            pharmacies.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => {
                  setPharmacy(item);
                  setMessage(null);
                  setFormError(null);
                }}
                className="mb-2 rounded-2xl border border-line bg-card px-4 py-3"
              >
                <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                  {item.name}
                </Text>
                <Text style={[font.sans, nameAlign]} className="mt-0.5 text-sm text-mute">
                  {t(item.governorate)}
                  {item.village || item.city ? ` · ${item.village || item.city}` : ''}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      )}

      {pharmacy ? (
        <>
          {lines.length === 0 ? (
            <Text style={font.sans} className="mb-6 text-base text-mute">
              {t('No equipment to purchase yet.')}
            </Text>
          ) : (
            <>
              {wide ? null : (
                <View className="mb-2 flex-row items-center justify-between" style={{ flexDirection: 'row', direction: 'ltr' }}>
                  <Text style={font.medium} className="text-xs uppercase tracking-widest text-moss">
                    {t('Equipments')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Categories')}
                    onPress={() => setFilterOpen(true)}
                    className="flex-row items-center rounded-full border border-line bg-card px-3 py-2"
                    style={category !== 'All' ? { backgroundColor: '#02376A', borderColor: '#02376A' } : undefined}
                  >
                    <FilterIcon color={category !== 'All' ? '#ffffff' : '#02376A'} />
                    <Text style={[font.medium, { color: category !== 'All' ? '#ffffff' : '#06243F', marginStart: 6 }]} className="text-sm">
                      {t('Categories')}
                    </Text>
                  </Pressable>
                </View>
              )}
              <View className={wide ? 'flex-row' : 'flex-row flex-wrap'} style={wide ? undefined : { alignItems: 'flex-start' }}>
                <View className={wide ? 'flex-1 me-3' : ''} style={wide ? undefined : { flexBasis: '100%' }}>
                  <Field
                    label={wide ? 'Equipments' : undefined}
                    value={itemQuery}
                    onChangeText={(value) => {
                      setItemQuery(value);
                      setPage(0);
                    }}
                    placeholder="Search by title or description"
                    autoCapitalize="words"
                  />
                </View>
                <View className={wide ? 'me-3' : 'mb-4 flex-1'} style={wide ? { width: 220 } : { marginEnd: 12 }}>
                  <Text style={font.medium} className="mb-1.5 text-xs uppercase tracking-widest text-moss">
                    {t('Sort')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Sort')}
                    onPress={() => setSortOpen((open) => !open)}
                    className="flex-row items-center justify-between rounded-xl border border-line bg-card px-3 py-3"
                  >
                    <Text style={font.sans} className="text-base text-ink">
                      {t(sort === 'name' ? 'Name (A–Z)' : sort === 'price-asc' ? 'Price (low to high)' : 'Price (high to low)')}
                    </Text>
                    <Text style={[font.medium, { color: '#5A7184' }]} className="text-sm">
                      ▾
                    </Text>
                  </Pressable>
                </View>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: inStockOnly }}
                  onPress={() => {
                    setInStockOnly((value) => !value);
                    setPage(0);
                  }}
                  className="flex-row items-center"
                  style={{ marginTop: 26 }}
                >
                  <View
                    className="items-center justify-center rounded border"
                    style={{
                      width: 20,
                      height: 20,
                      marginEnd: 8,
                      backgroundColor: inStockOnly ? '#02376A' : '#ffffff',
                      borderColor: inStockOnly ? '#02376A' : '#C5D7E4',
                    }}
                  >
                    {inStockOnly ? (
                      <Text style={[font.semibold, { color: '#ffffff', fontSize: 13, lineHeight: 15 }]}>✓</Text>
                    ) : null}
                  </View>
                  <Text style={font.sans} className="text-base text-ink">
                    {t('In stock only')}
                  </Text>
                </Pressable>
              </View>
              {sortOpen ? (
                <View className="mb-4 overflow-hidden rounded-xl border border-line bg-card">
                  {(
                    [
                      { id: 'name', label: 'Name (A–Z)' },
                      { id: 'price-asc', label: 'Price (low to high)' },
                      { id: 'price-desc', label: 'Price (high to low)' },
                    ] as const
                  ).map((option) => {
                    const active = sort === option.id;
                    return (
                      <Pressable
                        key={option.id}
                        accessibilityRole="button"
                        onPress={() => {
                          setSort(option.id);
                          setSortOpen(false);
                          setPage(0);
                        }}
                        className="flex-row items-center justify-between px-4 py-3"
                        style={{ backgroundColor: active ? '#D7F3FA' : '#ffffff' }}
                      >
                        <Text style={[active ? font.semibold : font.sans, { color: '#06243F' }]} className="text-base">
                          {t(option.label)}
                        </Text>
                        {active ? (
                          <Text style={[font.semibold, { color: '#02376A' }]} className="text-base">
                            ✓
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              {wide ? (
              <View className="mb-2 flex-row flex-wrap">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setCategory('All');
                    setPage(0);
                  }}
                  className="mb-2 me-2 rounded-full border px-3 py-2"
                  style={{ backgroundColor: category === 'All' ? '#02376A' : '#ffffff', borderColor: category === 'All' ? '#02376A' : '#C5D7E4' }}
                >
                  <Text style={[font.medium, { color: category === 'All' ? '#ffffff' : '#06243F' }]} className="text-sm">
                    {t('All')}
                  </Text>
                </Pressable>
                {categories.map((item) => {
                  const active = category === item;
                  return (
                    <Pressable
                      key={item}
                      accessibilityRole="button"
                      onPress={() => {
                        setCategory(item);
                        setPage(0);
                      }}
                      className="mb-2 me-2 rounded-full border px-3 py-2"
                      style={{ backgroundColor: active ? '#02376A' : '#ffffff', borderColor: active ? '#02376A' : '#C5D7E4' }}
                    >
                      <Text style={[font.medium, { color: active ? '#ffffff' : '#06243F' }]} className="text-sm">
                        {t(item)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              ) : null}
              <Text style={font.sans} className="mb-4 text-sm text-mute">
                {visible.length === 1 ? t('1 item') : t('{n} items', { n: visible.length })}
              </Text>
              {pageRows.length === 0 ? (
                <Text style={font.sans} className="mb-6 text-base text-mute">
                  {t('No equipment matches.')}
                </Text>
              ) : (
                pageRows.map((line) => {
                  const open = openIds.includes(line.id);
                  const price = readPrice(line.price);
                  const discount = readDiscount(line.discount);
                  const quantity = readQuantity(line.quantity);
                  const each = price != null && discount != null ? chargedPrice(price, discount) : null;
                  const lineTotal = each != null && quantity ? Math.round(each * quantity * 100) / 100 : null;
                  const stockError = overStockError(line);
                  return (
                    <View key={line.id} className="mb-2 rounded-2xl border border-line bg-card px-3 py-3">
                      <View style={{ flexDirection: 'row', direction: 'ltr', alignItems: 'center' }}>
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
                            <View
                              className="rounded-full px-2.5 py-1"
                              style={{ marginStart: 8, backgroundColor: line.stock > 0 ? '#E5F4F8' : '#fdecec' }}
                            >
                              <Text style={[font.medium, { color: line.stock > 0 ? '#02376A' : '#9b3b36' }]} className="text-xs">
                                {line.stock > 0 ? t('{n} left', { n: line.stock }) : t('Out of stock')}
                              </Text>
                            </View>
                          </View>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t(open ? 'Hide price, quantity, and discount' : 'Add this item')}
                          disabled={line.stock <= 0}
                          onPress={() => setOpenIds((current) => (current.includes(line.id) ? current.filter((id) => id !== line.id) : [...current, line.id]))}
                          className="h-10 w-10 items-center justify-center rounded-full bg-clay"
                          style={line.stock <= 0 ? { backgroundColor: '#C5D7E4', opacity: 0.6 } : undefined}
                        >
                          <Text style={[font.semibold, { color: '#ffffff', fontSize: 24, lineHeight: 28 }]}>{open ? '−' : '+'}</Text>
                        </Pressable>
                      </View>
                      {open ? (
                        <View className="mt-3">
                          <View className={wide ? 'flex-row items-end' : ''}>
                            <View className={wide ? 'me-3' : ''} style={wide ? { width: 120 } : undefined}>
                              <Field
                                label="Quantity"
                                value={line.quantity}
                                onChangeText={(value) => updateLine(line.id, { quantity: value })}
                                keyboardType="number-pad"
                              />
                            </View>
                            <View className={wide ? 'me-3' : ''} style={wide ? { width: 150 } : undefined}>
                              <Field
                                label="Price"
                                value={line.price}
                                onChangeText={(value) => updateLine(line.id, { price: value })}
                                keyboardType="decimal-pad"
                              />
                            </View>
                            <View style={wide ? { width: 150 } : undefined}>
                              <Field
                                label="Discount %"
                                value={line.discount}
                                onChangeText={(value) => updateLine(line.id, { discount: value })}
                                keyboardType="decimal-pad"
                              />
                            </View>
                          </View>
                          {stockError ? (
                            <Text style={[font.medium, { color: '#9b3b36' }]} className="-mt-1 mb-2 text-sm leading-5">
                              {stockError}
                            </Text>
                          ) : null}
                          {each != null && !stockError ? (
                            <Text style={font.sans} className="-mt-1 text-sm text-mute">
                              {t('Each {price}', { price: dollars(each) })}
                              {lineTotal != null ? ` · ${t('Line {total}', { total: dollars(lineTotal) })}` : ''}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
              {pageCount > 1 ? (
                <View className="mb-6 mt-2 flex-row items-center justify-between">
                  <Pressable accessibilityRole="button" disabled={safePage === 0} onPress={() => setPage(safePage - 1)} className="rounded-full border border-line px-3 py-2" style={{ opacity: safePage === 0 ? 0.4 : 1 }}>
                    <Text style={font.medium} className="text-sm text-pine">
                      {t('Previous')}
                    </Text>
                  </Pressable>
                  <Text style={font.sans} className="text-sm text-mute">
                    {t('Page {page} of {pages}', { page: safePage + 1, pages: pageCount })}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={safePage >= pageCount - 1}
                    onPress={() => setPage(safePage + 1)}
                    className="rounded-full border border-line px-3 py-2"
                    style={{ opacity: safePage >= pageCount - 1 ? 0.4 : 1 }}
                  >
                    <Text style={font.medium} className="text-sm text-pine">
                      {t('Next')}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </>
          )}

          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <Button label="Confirm purchase" disabled={!canConfirm} onPress={confirm} />
        </>
      ) : null}
      {filterOpen ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setFilterOpen(false)}>
          <View className="flex-1 items-center justify-center px-4 py-4" style={{ backgroundColor: 'rgba(6, 36, 63, 0.45)' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close categories')} onPress={() => setFilterOpen(false)} className="absolute inset-0" />
            <View className="rounded-2xl border border-line bg-card" style={{ width: '100%', maxWidth: 480, paddingHorizontal: 20, paddingVertical: 18 }}>
              <View className="mb-3 flex-row items-center justify-between">
                <Text style={font.display} className="text-2xl text-ink">
                  {t('Categories')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('Close categories')}
                  onPress={() => setFilterOpen(false)}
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
                        setPage(0);
                        setFilterOpen(false);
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
