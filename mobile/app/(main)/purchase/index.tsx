import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { InstrumentPhoto } from '../../../components/InstrumentPhoto';
import { Screen } from '../../../components/Screen';
import { Banner, Button, Field, PageTitle, font } from '../../../components/ui';
import { api } from '../../../lib/api';
import { WIDE } from '../../../lib/format';
import { useI18n } from '../../../lib/i18n';
import { chargedPrice, chosenItems, dollars, fromEquipment, readDiscount, readPrice, readQuantity, usePurchaseDraft, type Draft } from '../../../lib/purchaseDraft';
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
  const [sort, setSort] = useState<'name' | 'price'>('name');
  const [filterOpen, setFilterOpen] = useState(false);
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
        return existing ? { ...existing, name: item.name, category: item.category } : fromEquipment(item);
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

  const categories = useMemo(() => [...new Set(lines.map((line) => line.category))].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' })), [lines]);

  const visible = useMemo(() => {
    const needle = itemQuery.trim().toLowerCase();
    const filtered = lines.filter((line) => {
      if (category !== 'All' && line.category !== category) return false;
      if (!needle) return true;
      return line.name.toLowerCase().includes(needle);
    });
    return [...filtered].sort((left, right) => {
      if (sort === 'price') {
        const leftPrice = readPrice(left.price);
        const rightPrice = readPrice(right.price);
        const byPrice = (leftPrice ?? Number.POSITIVE_INFINITY) - (rightPrice ?? Number.POSITIVE_INFINITY);
        if (byPrice !== 0) return byPrice;
      }
      return left.name.localeCompare(right.name, undefined, { sensitivity: 'base' });
    });
  }, [lines, itemQuery, category, sort]);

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
              <Field
                label="Equipments"
                value={itemQuery}
                onChangeText={(value) => {
                  setItemQuery(value);
                  setPage(0);
                }}
                placeholder="Search equipment"
                autoCapitalize="words"
              />
              <View className="mb-2 flex-row flex-wrap items-center">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFilterOpen((open) => !open)}
                  className="mb-2 me-2 rounded-full border px-3 py-2"
                  style={{
                    backgroundColor: filterOpen || category !== 'All' ? '#02376A' : '#ffffff',
                    borderColor: filterOpen || category !== 'All' ? '#02376A' : '#C5D7E4',
                  }}
                >
                  <Text style={[font.medium, { color: filterOpen || category !== 'All' ? '#ffffff' : '#06243F' }]} className="text-sm">
                    {category === 'All' ? t('Filter') : t(category)}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSort('name');
                    setPage(0);
                  }}
                  className="mb-2 me-2 rounded-full border px-3 py-2"
                  style={{ backgroundColor: sort === 'name' ? '#02376A' : '#ffffff', borderColor: sort === 'name' ? '#02376A' : '#C5D7E4' }}
                >
                  <Text style={[font.medium, { color: sort === 'name' ? '#ffffff' : '#06243F' }]} className="text-sm">
                    {t('A–Z')}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSort('price');
                    setPage(0);
                  }}
                  className="mb-2 rounded-full border px-3 py-2"
                  style={{ backgroundColor: sort === 'price' ? '#02376A' : '#ffffff', borderColor: sort === 'price' ? '#02376A' : '#C5D7E4' }}
                >
                  <Text style={[font.medium, { color: sort === 'price' ? '#ffffff' : '#06243F' }]} className="text-sm">
                    {t('Price')}
                  </Text>
                </Pressable>
              </View>
              {filterOpen ? (
                <View className="mb-3 flex-row flex-wrap">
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
                  return (
                    <View key={line.id} className="mb-2 rounded-2xl border border-line bg-card px-3 py-3">
                      <View style={{ flexDirection: 'row', direction: 'ltr', alignItems: 'center' }}>
                        {photos.get(line.id) ? (
                          <InstrumentPhoto id={line.id} size={64} />
                        ) : (
                          <View className="bg-sand" style={{ width: 64, height: 64, borderRadius: 12 }} />
                        )}
                        <Text style={[font.semibold, nameAlign]} className="mx-3 flex-1 text-base text-ink">
                          {line.name}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t(open ? 'Hide price, quantity, and discount' : 'Add this item')}
                          onPress={() => setOpenIds((current) => (current.includes(line.id) ? current.filter((id) => id !== line.id) : [...current, line.id]))}
                          className="h-10 w-10 items-center justify-center rounded-full bg-clay"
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
                          {each != null ? (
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
          <Button label="Confirm purchase" disabled={lines.length === 0} onPress={confirm} />
        </>
      ) : null}
    </Screen>
  );
}
