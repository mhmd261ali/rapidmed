import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';

import { DocumentCards } from '../../../components/DocumentCards';
import { Screen } from '../../../components/Screen';
import { Banner, Button, Field, LIST_PAGE_SIZE, ListPager, PageTitle, confirmAction, font, paginate } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { useI18n } from '../../../lib/i18n';
import { canDelete, canUpload } from '../../../lib/permissions';
import type { DocumentRow, PickedFile } from '../../../lib/types';

type Section = 'pharmacies' | 'archive';

type PharmacyRow = {
  id: number;
  name: string;
  governorate: string;
  village: string | null;
  city: string | null;
  documents: number;
};

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'pharmacies', label: 'Pharmacies' },
  { id: 'archive', label: 'Archive' },
];

function placeOf(pharmacy: PharmacyRow) {
  return [pharmacy.governorate, pharmacy.village || pharmacy.city].filter(Boolean).join(' · ');
}

export default function DocumentsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const section: Section = params.tab === 'archive' ? 'archive' : 'pharmacies';
  const { user } = useAuth();
  const { t, nameAlign } = useI18n();
  const { width, height } = useWindowDimensions();
  const [pharmacies, setPharmacies] = useState<PharmacyRow[]>([]);
  const [archive, setArchive] = useState<DocumentRow[]>([]);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState<Section>('pharmacies');
  const [pharmacy, setPharmacy] = useState<PharmacyRow | null>(null);
  const [pharmacyQuery, setPharmacyQuery] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const upload = user ? canUpload(user.role) : false;
  const canRemove = user ? canDelete(user.role) : false;
  const addMaxHeight = height - 32;
  const pickingPharmacy = subject === 'pharmacies' && !pharmacy;

  useEffect(() => {
    setPage(0);
  }, [query, section]);

  const load = useCallback(async () => {
    try {
      const [people, files] = await Promise.all([api.documentPeople(), api.documents({ archive: true })]);
      setPharmacies(people.pharmacies);
      setArchive(files.documents);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load documents.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const visiblePharmacies = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return pharmacies;
    return pharmacies.filter((item) => item.name.toLowerCase().includes(term) || placeOf(item).toLowerCase().includes(term));
  }, [pharmacies, query]);

  const choosablePharmacies = useMemo(() => {
    const term = pharmacyQuery.trim().toLowerCase();
    if (!term) return pharmacies;
    return pharmacies.filter((item) => item.name.toLowerCase().includes(term) || placeOf(item).toLowerCase().includes(term));
  }, [pharmacies, pharmacyQuery]);

  const visibleArchive = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return archive;
    return archive.filter((document) => document.name.toLowerCase().includes(term));
  }, [archive, query]);

  const pharmacyPages = paginate(visiblePharmacies, page, LIST_PAGE_SIZE);
  const archivePages = paginate(visibleArchive, page, LIST_PAGE_SIZE);

  function openSection(next: Section) {
    setQuery('');
    setPage(0);
    router.setParams({ tab: next });
  }

  function resetForm() {
    setName('');
    setDescription('');
    setSubject('pharmacies');
    setPharmacy(null);
    setPharmacyQuery('');
    setFile(null);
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

  async function pickFile() {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (result.canceled) return;
    const asset = result.assets[0];
    setFile({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? undefined,
      file: 'file' in asset ? (asset.file as Blob | undefined) : undefined,
    });
    if (!name.trim()) setName(asset.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  }

  async function submit() {
    if (!name.trim()) {
      setFormError('Name the document. Search uses that name.');
      return;
    }
    if (!file) {
      setFormError('Attach a file.');
      return;
    }
    if (subject === 'pharmacies' && !pharmacy) {
      setFormError('Choose a pharmacy.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api.createDocument({
        name: name.trim(),
        description: description.trim(),
        pharmacyId: subject === 'pharmacies' ? pharmacy?.id : undefined,
        file,
      });
      setMessage(t('Added “{name}”.', { name: name.trim() }));
      setAdding(false);
      resetForm();
      if (subject === 'archive') router.setParams({ tab: 'archive' });
      await load();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Could not add the document.');
    } finally {
      setBusy(false);
    }
  }

  async function removeDocument(document: DocumentRow) {
    const ok = await confirmAction('Remove this document?', document.name);
    if (!ok) return;
    try {
      await api.deleteDocument(document.id);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove the document.');
    }
  }

  return (
    <Screen>
      <View className="flex-row items-start justify-between">
        <View className="me-4 flex-1">
          <PageTitle kicker="Files" title="Documents" detail="Pharmacies and the archive." />
        </View>
        {upload ? (
          <Pressable accessibilityRole="button" onPress={beginAdd} className="mt-1 rounded-full bg-clay px-3 py-2">
            <Text style={font.medium} className="text-sm text-card">
              {t('Add a document')}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {message ? <Banner tone="ok">{message}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View className="mb-4 flex-row rounded-full border border-line bg-card p-1">
        {SECTIONS.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected: section === item.id }}
            onPress={() => openSection(item.id)}
            className={`flex-1 items-center rounded-full py-2 ${section === item.id ? 'bg-pine' : ''}`}
          >
            <Text style={[font.medium, { color: section === item.id ? '#ffffff' : '#06243F' }]} className="text-sm">
              {t(item.label)}
            </Text>
          </Pressable>
        ))}
      </View>
      <Field
        label={section === 'archive' ? 'Search by name' : 'Search'}
        value={query}
        onChangeText={setQuery}
        placeholder={section === 'archive' ? 'Blood panel, consent, referral' : 'Pharmacy name'}
      />
      {section === 'archive' ? (
        <>
          <DocumentCards
            documents={archivePages.rows}
            canRemove={canRemove}
            empty={archive.length === 0 ? 'No archive documents yet.' : 'No documents match this search.'}
            onRemove={(document) => void removeDocument(document)}
            onError={setError}
          />
          {visibleArchive.length > 0 ? (
            <ListPager page={archivePages.safePage} pageCount={archivePages.pageCount} onChange={setPage} />
          ) : null}
        </>
      ) : visiblePharmacies.length === 0 ? (
        <Text style={font.sans} className="text-base text-mute">
          {pharmacies.length === 0 ? t('No pharmacies yet.') : t('No pharmacies match this search.')}
        </Text>
      ) : (
        <>
          {pharmacyPages.rows.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => router.push(`/documents/pharmacy/${item.id}`)}
              className="mb-2 rounded-2xl border border-line bg-card px-4 py-3"
            >
              <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                {item.name}
              </Text>
              <Text style={[font.sans, nameAlign]} className="mt-1 text-sm text-mute">
                {placeOf(item)}
                {' · '}
                {item.documents === 1 ? t('1 document') : t('{n} documents', { n: item.documents })}
              </Text>
            </Pressable>
          ))}
          <ListPager page={pharmacyPages.safePage} pageCount={pharmacyPages.pageCount} onChange={setPage} />
        </>
      )}

      {adding ? (
        <Modal visible transparent animationType="fade" onRequestClose={cancelAdd}>
          <View className="flex-1 items-center justify-center px-4 py-4" style={{ backgroundColor: 'rgba(6, 36, 63, 0.45)' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close add document" onPress={cancelAdd} className="absolute inset-0" />
            <View
              className="rounded-2xl border border-line bg-card px-6 py-5"
              style={{
                width: Math.min(width - 32, 720),
                maxHeight: addMaxHeight,
                height: pickingPharmacy ? addMaxHeight : undefined,
                overflow: 'hidden',
              }}
            >
              <Text style={font.display} className="mb-3 text-2xl text-ink">
                {t('Add a document')}
              </Text>
              {formError ? <Banner tone="error">{formError}</Banner> : null}
              <Field label="Document name" value={name} onChangeText={setName} placeholder="Invoice, license, receipt" />
              <Field label="Description" value={description} onChangeText={setDescription} placeholder="What the file is for" />
              <Text style={font.medium} className="mb-2 text-xs uppercase tracking-widest text-moss">
                {t('This document refers to')}
              </Text>
              <View className="mb-3 flex-row rounded-full border border-line bg-card p-1">
                {SECTIONS.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: subject === item.id }}
                    onPress={() => setSubject(item.id)}
                    className={`flex-1 items-center rounded-full py-2 ${subject === item.id ? 'bg-pine' : ''}`}
                  >
                    <Text style={[font.medium, { color: subject === item.id ? '#ffffff' : '#06243F' }]} className="text-sm">
                      {t(item.label)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {subject === 'pharmacies' ? (
                pharmacy ? (
                  <View className="mb-3 flex-row items-center justify-between rounded-xl border border-line bg-card px-3 py-3">
                    <View className="me-3 flex-1">
                      <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                        {pharmacy.name}
                      </Text>
                      <Text style={[font.sans, nameAlign]} className="mt-0.5 text-sm text-mute">
                        {placeOf(pharmacy)}
                      </Text>
                    </View>
                    <Pressable accessibilityRole="button" onPress={() => setPharmacy(null)} className="rounded-full bg-sand px-3 py-2">
                      <Text style={font.medium} className="text-sm text-pine">
                        {t('Change pharmacy')}
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <View className="mb-3 min-h-0 flex-1">
                    <Field label="Search" value={pharmacyQuery} onChangeText={setPharmacyQuery} placeholder="Pharmacy name" />
                    <ScrollView>
                      {choosablePharmacies.map((item) => (
                        <Pressable
                          key={item.id}
                          accessibilityRole="button"
                          onPress={() => setPharmacy(item)}
                          className="mb-2 rounded-xl border border-line bg-card px-3 py-3"
                        >
                          <Text style={[font.semibold, nameAlign]} className="text-base text-ink">
                            {item.name}
                          </Text>
                          <Text style={[font.sans, nameAlign]} className="mt-0.5 text-sm text-mute">
                            {placeOf(item)}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                )
              ) : (
                <Text style={font.sans} className="mb-3 text-sm leading-5 text-mute">
                  {t('Archive files are not tied to a pharmacy.')}
                </Text>
              )}
              <Pressable accessibilityRole="button" onPress={() => void pickFile()} className="mb-3 rounded-xl border border-dashed border-line bg-card px-3 py-3">
                <Text style={font.medium} className="text-sm text-ink">
                  {file ? file.name : t('Choose a PDF, image, text, or Word file')}
                </Text>
              </Pressable>
              <View className="flex-row">
                <View className="me-3 flex-1">
                  <Button label={busy ? 'Adding…' : 'Save document'} disabled={busy} onPress={() => void submit()} />
                </View>
                <View className="flex-1">
                  <Button label="Cancel" tone="ghost" onPress={cancelAdd} />
                </View>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}
