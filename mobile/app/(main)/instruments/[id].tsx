import { useCallback, useEffect, useState } from 'react';
import { Image, Platform, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';

import { InstrumentPhoto } from '../../../components/InstrumentPhoto';
import { Screen } from '../../../components/Screen';
import { Banner, Button, Field, PageTitle, font } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useI18n } from '../../../lib/i18n';
import type { PickedFile } from '../../../lib/types';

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
  const { t, nameAlign } = useI18n();
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [paidPrice, setPaidPrice] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [hasImage, setHasImage] = useState(false);
  const [image, setImage] = useState<PickedFile | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoReload, setPhotoReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      setPrice(equipment.price == null ? '' : String(equipment.price));
      setPaidPrice(equipment.paidPrice == null ? '' : String(equipment.paidPrice));
      setQuantity(String(equipment.quantity ?? 0));
      setHasImage(equipment.hasImage);
      setCategories(list.categories);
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
    if (!image) {
      setPreview(null);
      return;
    }
    if (Platform.OS === 'web' && image.file) {
      const url = URL.createObjectURL(image.file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(image.uri);
  }, [image]);

  const typedCategory = category.trim();
  const categoryOptions = typedCategory
    ? [typedCategory, ...categories.filter((item) => item.toLocaleLowerCase() !== typedCategory.toLocaleLowerCase())]
    : categories;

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
        price: enteredPrice,
        paidPrice: enteredPaid,
        quantity: enteredQuantity,
        image: image ?? undefined,
      });
      setHasImage(data.instrument.hasImage);
      setImage(null);
      setPhotoReload((current) => current + 1);
      setMessage('Equipment saved.');
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Could not save the equipment.');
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
            {t('Image')}
          </Text>
          <View className="mb-4 flex-row items-center">
            {preview ? (
              <Image source={{ uri: preview }} style={{ width: 96, height: 96, borderRadius: 12, backgroundColor: '#D7F3FA' }} />
            ) : hasImage ? (
              <InstrumentPhoto id={equipmentId} size={96} reload={photoReload} />
            ) : (
              <View className="bg-sand" style={{ width: 96, height: 96, borderRadius: 12 }} />
            )}
            <Pressable accessibilityRole="button" onPress={() => void pickImage()} className="ms-4 rounded-full bg-sand px-3 py-2">
              <Text style={font.medium} className="text-sm text-pine">
                {image ? image.name : t('Choose an image')}
              </Text>
            </Pressable>
          </View>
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
          <Field
            label="Category"
            value={category}
            onChangeText={(value) => {
              setCategory(value);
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
                      setCategory(option);
                      setCategoryOpen(false);
                    }}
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
          <Field label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0" />
          <Field label="Price paid" value={paidPrice} onChangeText={setPaidPrice} keyboardType="decimal-pad" placeholder="0" />
          <Field label="Quantity" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" placeholder="0" />
          <Button label={busy ? 'Saving…' : 'Save equipment'} disabled={busy} onPress={() => void save()} />
        </View>
      ) : null}
    </Screen>
  );
}
