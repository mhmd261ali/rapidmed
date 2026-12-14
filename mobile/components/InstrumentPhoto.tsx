import { useEffect, useState } from 'react';
import { Image, Platform, View } from 'react-native';

import { getToken, serverUrl } from '../lib/api';

export function InstrumentPhoto({
  id,
  imageId,
  size = 96,
  reload = 0,
  round = 12,
}: {
  id: number;
  imageId?: number;
  size?: number;
  reload?: number;
  round?: number;
}) {
  const [source, setSource] = useState<{ uri: string; headers?: { Authorization: string } } | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    (async () => {
      const token = await getToken();
      const url =
        imageId != null
          ? `${serverUrl()}/api/instruments/${id}/images/${imageId}`
          : `${serverUrl()}/api/instruments/${id}/image`;
      if (Platform.OS !== 'web') {
        if (active) setSource({ uri: `${url}?r=${reload}`, headers: { Authorization: `Bearer ${token ?? ''}` } });
        return;
      }
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token ?? ''}` } });
      if (!response.ok) return;
      const blob = await response.blob();
      objectUrl = URL.createObjectURL(blob);
      if (active) setSource({ uri: objectUrl });
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, imageId, reload]);

  if (!source) {
    return <View className="bg-sand" style={{ width: size, height: size, borderRadius: round }} />;
  }

  return (
    <Image
      source={source}
      accessibilityIgnoresInvertColors
      style={{ width: size, height: size, borderRadius: round, backgroundColor: '#D7F3FA' }}
    />
  );
}
