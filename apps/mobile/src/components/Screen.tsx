import { type ComponentRef, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { COLORS } from '@/theme/tokens';

interface ScreenProps {
  children: ReactNode;
  edges?: Edge[];
  keyboardAvoiding?: boolean;
  style?: ViewStyle;
}

export default function Screen({
  children,
  edges = ['top'],
  keyboardAvoiding = false,
  style,
}: ScreenProps) {
  const containerRef = useRef<ComponentRef<typeof View>>(null);
  const [androidKbPad, setAndroidKbPad] = useState(0);

  useEffect(() => {
    if (!keyboardAvoiding || Platform.OS !== 'android') return;

    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      containerRef.current?.measureInWindow((_x, y, _w, height) => {
        const containerBottom = y + height;
        const keyboardTop = event.endCoordinates.screenY;
        const overlap = Math.max(0, Math.round(containerBottom - keyboardTop));
        setAndroidKbPad(overlap > 0 ? overlap + 6 : 0);
      });
    });

    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setAndroidKbPad(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [keyboardAvoiding]);

  return (
    <SafeAreaView edges={edges} style={[styles.safe, style]}>
      {keyboardAvoiding ? (
        Platform.OS === 'ios' ? (
          <KeyboardAvoidingView style={styles.flex} behavior="padding">
            {children}
          </KeyboardAvoidingView>
        ) : (
          <View ref={containerRef} collapsable={false} style={styles.flex}>
            <View style={[styles.flex, androidKbPad > 0 && { paddingBottom: androidKbPad }]}>
              {children}
            </View>
          </View>
        )
      ) : (
        children
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bgBase },
  flex: { flex: 1 },
});
