import { useCallback, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { DocumentCards } from '../../../../components/DocumentCards';
import { Screen } from '../../../../components/Screen';
import { Banner, PageTitle, confirmAction, font } from '../../../../components/ui';
import { api } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth';
import { useI18n } from '../../../../lib/i18n';
import { canDelete } from '../../../../lib/permissions';
import type { DocumentRow } from '../../../../lib/types';

export default function PharmacyDocumentsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const pharmacyId = Number(params.id);
  const { user } = useAuth();
  const { t } = useI18n();
  const [name, setName] = useState('Pharmacy');
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const canRemove = user ? canDelete(user.role) : false;

  const load = useCallback(async () => {
    if (!Number.isInteger(pharmacyId)) return;
    try {
      const [place, files] = await Promise.all([api.pharmacy(pharmacyId), api.documents({ pharmacyId })]);
      setName(place.pharmacy.name);
      setDocuments(files.documents);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load documents.');
    }
  }, [pharmacyId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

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
      <Pressable accessibilityRole="button" onPress={() => router.push('/documents')} className="mb-4 self-start">
        <Text style={font.medium} className="text-sm text-moss">
          {t('All documents')}
        </Text>
      </Pressable>
      <PageTitle kicker="Pharmacy" raw title={name} detail="Documents for this pharmacy." />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <DocumentCards
        documents={documents}
        canRemove={canRemove}
        empty="No documents for this pharmacy yet."
        onRemove={(document) => void removeDocument(document)}
        onError={setError}
      />
    </Screen>
  );
}
