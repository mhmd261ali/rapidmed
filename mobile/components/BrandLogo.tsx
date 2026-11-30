import { Image, View } from 'react-native';

const RATIO = 982 / 464;

export function BrandLogo({ width = 200, plate = false }: { width?: number; plate?: boolean }) {
  const height = Math.round(width / RATIO);
  const image = (
    <Image
      source={require('../assets/rapidmed-logo.png')}
      accessibilityLabel="Rapid Med"
      resizeMode="contain"
      style={{ width, height }}
    />
  );
  if (!plate) return image;
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: '#ffffff',
        borderRadius: 16,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      {image}
    </View>
  );
}
