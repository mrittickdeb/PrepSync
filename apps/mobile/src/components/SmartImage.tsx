import { useEffect, useState, type ReactNode } from 'react';
import { Image, StyleSheet, Text, View, type ImageProps, type ImageStyle, type StyleProp } from 'react-native';
import { toSafeImageUrl } from '@/services/upload';
import { COLORS } from '@/theme/tokens';

interface SmartImageProps extends Omit<ImageProps, 'source' | 'style'> {
  uri?: string | null;
  style?: StyleProp<ImageStyle>;
  fallback?: ReactNode;
}

/** Remote Image wrapper that normalizes Cloudinary/Google URLs and renders a clean fallback on error. */
export default function SmartImage({
  uri,
  style,
  fallback,
  resizeMode = 'cover',
  ...rest
}: SmartImageProps) {
  const safeUri = toSafeImageUrl(uri);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeUri]);

  if (!safeUri || failed) {
    if (fallback !== undefined) {
      return <>{fallback}</>;
    }
    return (
      <View style={[styles.fallbackBox, style]}>
        <Text style={styles.fallbackText}>Image unavailable</Text>
      </View>
    );
  }

  return (
    <Image
      {...rest}
      source={{ uri: safeUri }}
      style={style}
      resizeMode={resizeMode}
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  fallbackBox: {
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  fallbackText: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
});
