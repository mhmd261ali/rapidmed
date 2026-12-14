import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';

import { InstrumentPhoto } from '../../../components/InstrumentPhoto';
import { Screen } from '../../../components/Screen';
import { Banner, Button, Field, PageTitle, font } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useI18n } from '../../../lib/i18n';
import type { InstrumentImage, PickedFile } from '../../../lib/types';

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

export default function EditEquipmentScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const equipmentId = Number(params.id);
  const { width } = useWindowDimensions();
  const { t, nameAlign } = useI18n();
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [sizes, setSizes] = useState('');
  const [newArrival, setNewArrival] = useState(true);
  const [categories, setCategories] = useState<string[]>([]);
  const [subcategories, setSubcategories] = useState<string[]>([]);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [subcategoryOpen, setSubcategoryOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [paidPrice, setPaidPrice] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [gallery, setGallery] = useState<InstrumentImage[]>([]);
  const [pendingImages, setPendingImages] = useState<PickedFile[]>([]);
  const [pendingPreviews, setPendingPreviews] = useState<string[]>([]);
  const [photoReload, setPhotoReload] = useState(0);
  const [activeSlide, setActiveSlide] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveLocked, setSaveLocked] = useState(false);
  const pickingCategory = useRef(false);
  const pickingSubcategory = useRef(false);
  const slideWidth = Math.min(width - 72, 420);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      setMessage(null);
      setSaveLocked(false);
    }, 3000);
    return () => clearTimeout(timer);
  }, [message]);

  const load = useCallback(async () => {
    if (!Number.isInteger(equipmentId)) {
      setError('Choose an equipment.');
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const [item, list] = await Promise.all([api.instrument(equipmentId), api.instruments()]);
      const equipment = item.instrument;
      setName(equipment.name);
      setSummary(equipment.summary || '');
      setDescription(equipment.description || '');
      setCategory(equipment.category);
      setSubcategory(equipment.subcategory || '');
      setSizes(equipment.sizes || '');
      setNewArrival(equipment.newArrival !== false);
      setPrice(equipment.price == null ? '' : String(equipment.price));
      setPaidPrice(equipment.paidPrice == null ? '' : String(equipment.paidPrice));
      setQuantity(String(equipment.quantity ?? 0));
      setGallery(equipment.images || []);
      setCategories(list.categories);
      setSubcategories(list.subcategories || []);
      setPendingImages([]);
      setActiveSlide(0);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not open this equipment.');
    } finally {
      setLoading(false);
    }
  }, [equipmentId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    const urls: string[] = [];
    const revoke: string[] = [];
    for (const image of pendingImages) {
      if (Platform.OS === 'web' && image.file) {
        const url = URL.createObjectURL(image.file);
        urls.push(url);
        revoke.push(url);
      } else {
        urls.push(image.uri);
      }
    }
    setPendingPreviews(urls);
    return () => {
      for (const url of revoke) URL.revokeObjectURL(url);
    };
  }, [pendingImages]);

  const typedCategory = category.trim();
  const categoryOptions = typedCategory
    ? [typedCategory, ...categories.filter((item) => item.toLocaleLowerCase() !== typedCategory.toLocaleLowerCase())]
    : categories;
  const typedSubcategory = subcategory.trim();
  const subcategoryOptions = typedSubcategory
    ? [typedSubcategory, ...subcategories.filter((item) => item.toLocaleLowerCase() !== typedSubcategory.toLocaleLowerCase())]
    : subcategories;

  const slides = useMemo(() => {
    const existing = gallery.map((image) => ({ kind: 'saved' as const, image }));
    const pending = pendingPreviews.map((uri, index) => ({ kind: 'pending' as const, uri, index }));
    return [...existing, ...pending];
  }, [gallery, pendingPreviews]);

  async function pickImages() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
      copyToCacheDirectory: true,
      multiple: true,
    });
    if (result.canceled) return;
    const next = result.assets.map((asset) => ({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? undefined,
      file: 'file' in asset ? (asset.file as Blob | undefined) : undefined,
    }));
    setPendingImages((current) => [...current, ...next].slice(0, 12));
  }

  async function removeSavedImage(imageId: number) {
    setBusy(true);
    setFormError(null);
    try {
      const data = await api.deleteInstrumentImage(equipmentId, imageId);
      setGallery(data.instrument.images || []);
      setPhotoReload((current) => current + 1);
      setActiveSlide(0);
      setMessage(t('Image removed.'));
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Could not remove that image.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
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
    if (description.trim().length > 4000) {
      setFormError('Description must be 4000 characters or fewer.');
      return;
    }
    if (typedCategory.length < 2) {
      setFormError('Enter a category.');
      return;
    }
    if (typedSubcategory && typedSubcategory.length < 2) {
      setFormError('Enter a sub-category of at least 2 characters.');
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
    setBusy(true);
    setFormError(null);
    try {
      const data = await api.updateInstrument(equipmentId, {
        name: name.trim(),
        summary: summary.trim(),
        description: description.trim(),
        category: typedCategory,
        subcategory: typedSubcategory,
        sizes: sizes.trim(),
        newArrival,
        price: enteredPrice,
        paidPrice: enteredPaid,
        quantity: enteredQuantity,
        images: pendingImages,
      });
      setGallery(data.instrument.images || []);
      setPendingImages([]);
      setPhotoReload((current) => current + 1);
      setActiveSlide(0);
      setMessage('Equipment saved.');
      setSaveLocked(true);
      const list = await api.instruments();
      setCategories(list.categories);
      setSubcategories(list.subcategories || []);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Could not save the equipment.');
      setSaveLocked(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.push('/instruments')} className="mb-4 self-start">
        <Text style={font.medium} className="text-sm text-moss">
          {t('Back to equipments')}
        </Text>
      </Pressable>
      <PageTitle kicker="Equipments" title="Edit equipment" raw={false} detail={name || undefined} />
      {loading ? (
        <Text style={font.sans} className="text-mute">
          {t('Opening the equipment…')}
        </Text>
      ) : null}
      {message ? <Banner tone="ok">{message}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {!loading && !error ? (
        <View className="rounded-2xl border border-line bg-card p-5">
          {formError ? <Banner tone="error">{formError}</Banner> : null}

          <Text style={font.medium} className="mb-2 text-xs uppercase tracking-widest text-moss">
            {t('Images')}
          </Text>
          {slides.length > 0 ? (
            <View className="mb-3">
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                snapToInterval={slideWidth + 12}
                contentContainerStyle={{ paddingRight: 8 }}
                onMomentumScrollEnd={(event) => {
                  const index = Math.round(event.nativeEvent.contentOffset.x / (slideWidth + 12));
                  setActiveSlide(index);
                }}
              >
                {slides.map((slide, index) => (
                  <View key={slide.kind === 'saved' ? `saved-${slide.image.id}` : `pending-${slide.index}`} style={{ width: slideWidth, marginRight: 12 }}>
                    {slide.kind === 'saved' ? (
                      <InstrumentPhoto id={equipmentId} imageId={slide.image.id} size={slideWidth} reload={photoReload} round={16} />
                    ) : (
                      <Image
                        source={{ uri: slide.uri }}
                        style={{ width: slideWidth, height: slideWidth, borderRadius: 16, backgroundColor: '#D7F3FA' }}
                      />
                    )}
                    {slide.kind === 'saved' ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void removeSavedImage(slide.image.id)}
                        className="mt-2 self-start rounded-full bg-[#fdecec] px-3 py-1.5"
                      >
                        <Text style={[font.medium, { color: '#9b3b36' }]} className="text-xs">
                          {t('Remove image')}
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setPendingImages((current) => current.filter((_, itemIndex) => itemIndex !== slide.index))}
                        className="mt-2 self-start rounded-full bg-sand px-3 py-1.5"
                      >
                        <Text style={font.medium} className="text-xs text-pine">
                          {t('Remove image')}
                        </Text>
                      </Pressable>
                    )}
                    <Text style={font.sans} className="mt-1 text-xs text-mute">
                      {latinSlide(index + 1, slides.length)}
                    </Text>
                  </View>
                ))}
              </ScrollView>
              {slides.length > 1 ? (
                <View className="mt-2 flex-row" style={{ gap: 6, direction: 'ltr' }}>
                  {slides.map((slide, index) => (
                    <View
                      key={`dot-${slide.kind === 'saved' ? slide.image.id : `p-${slide.index}`}`}
                      style={{
                        width: index === activeSlide ? 16 : 8,
                        height: 8,
                        borderRadius: 999,
                        backgroundColor: index === activeSlide ? '#02376A' : '#C5D7E4',
                      }}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          ) : (
            <View className="mb-3 bg-sand" style={{ width: Math.min(slideWidth, 160), height: Math.min(slideWidth, 160), borderRadius: 16 }} />
          )}
          <Pressable accessibilityRole="button" onPress={() => void pickImages()} className="mb-4 self-start rounded-full bg-sand px-3 py-2">
            <Text style={font.medium} className="text-sm text-pine">
              {t('Add images')}
            </Text>
          </Pressable>

          <Field label="Title" value={name} onChangeText={setName} placeholder="Equipment name" autoCapitalize="words" />
          <Field label="Small description" value={summary} onChangeText={setSummary} placeholder="A short line" />
          <Field
            label="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="The full description"
            multiline
            style={{ minHeight: 120, textAlignVertical: 'top' }}
          />
          <Field label="Sizes" value={sizes} onChangeText={setSizes} placeholder="S, M, L" autoCapitalize="characters" />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: newArrival }}
            onPress={() => setNewArrival((value) => !value)}
            className="mb-4 flex-row items-center"
            style={{ gap: 10, direction: 'ltr' }}
          >
            <View
              className="items-center justify-center rounded-md border"
              style={{
                width: 22,
                height: 22,
                borderColor: newArrival ? '#02376A' : '#C5D7E4',
                backgroundColor: newArrival ? '#02376A' : '#ffffff',
              }}
            >
              {newArrival ? (
                <Text style={[font.semibold, { color: '#ffffff', fontSize: 14, lineHeight: 16 }]}>✓</Text>
              ) : null}
            </View>
            <Text style={font.medium} className="text-base text-ink">
              {t('New arrival')}
            </Text>
          </Pressable>
          <Field
            label="Category"
            value={category}
            onChangeText={(value) => {
              setCategory(value);
              setCategoryOpen(true);
            }}
            onFocus={() => setCategoryOpen(true)}
            onBlur={() => {
              setTimeout(() => {
                if (!pickingCategory.current) setCategoryOpen(false);
                pickingCategory.current = false;
              }, 150);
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
                    onPressIn={() => {
                      pickingCategory.current = true;
                    }}
                    onPress={() => {
                      pickingCategory.current = true;
                      setCategory(option);
                      setCategoryOpen(false);
                    }}
                    {...(Platform.OS === 'web'
                      ? {
                          onMouseDown: (event: { preventDefault: () => void }) => {
                            event.preventDefault();
                            pickingCategory.current = true;
                            setCategory(option);
                            setCategoryOpen(false);
                          },
                        }
                      : null)}
                    className={`px-3 py-3 ${index > 0 ? 'border-t border-line' : ''} ${isTyped ? 'bg-sand' : 'bg-card'}`}
                  >
                    <Text style={[font.sans, nameAlign]} className="text-base text-ink">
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
          <Field
            label="Sub-category"
            value={subcategory}
            onChangeText={(value) => {
              setSubcategory(value);
              setSubcategoryOpen(true);
            }}
            onFocus={() => setSubcategoryOpen(true)}
            onBlur={() => {
              setTimeout(() => {
                if (!pickingSubcategory.current) setSubcategoryOpen(false);
                pickingSubcategory.current = false;
              }, 150);
            }}
            placeholder="Type a sub-category"
            autoCapitalize="words"
          />
          {subcategoryOpen && subcategoryOptions.length > 0 ? (
            <View className="-mt-2 mb-4 overflow-hidden rounded-xl border border-line">
              {subcategoryOptions.map((option, index) => {
                const isTyped = index === 0 && typedSubcategory.length > 0;
                const isNew = isTyped && !subcategories.some((item) => item.toLocaleLowerCase() === option.toLocaleLowerCase());
                return (
                  <Pressable
                    key={`${option}-${index}`}
                    accessibilityRole="button"
                    onPressIn={() => {
                      pickingSubcategory.current = true;
                    }}
                    onPress={() => {
                      pickingSubcategory.current = true;
                      setSubcategory(option);
                      setSubcategoryOpen(false);
                    }}
                    {...(Platform.OS === 'web'
                      ? {
                          onMouseDown: (event: { preventDefault: () => void }) => {
                            event.preventDefault();
                            pickingSubcategory.current = true;
                            setSubcategory(option);
                            setSubcategoryOpen(false);
                          },
                        }
                      : null)}
                    className={`px-3 py-3 ${index > 0 ? 'border-t border-line' : ''} ${isTyped ? 'bg-sand' : 'bg-card'}`}
                  >
                    <Text style={[font.sans, nameAlign]} className="text-base text-ink">
                      {option}
                    </Text>
                    {isNew ? (
                      <Text style={font.medium} className="mt-0.5 text-xs text-moss">
                        {t('New sub-category')}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <Field label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0" />
          <Field label="Price paid" value={paidPrice} onChangeText={setPaidPrice} keyboardType="decimal-pad" placeholder="0" />
          <Field label="Quantity" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" placeholder="0" />
          <Button
            label={busy ? 'Saving…' : saveLocked ? 'Saved' : 'Save equipment'}
            disabled={busy || saveLocked}
            onPress={() => void save()}
          />
        </View>
      ) : null}
    </Screen>
  );
}

function latinSlide(index: number, total: number) {
  return `${index} / ${total}`;
}
