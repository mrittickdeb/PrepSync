import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootNavigator from '@/navigation/RootNavigator';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';

export default function App() {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <SafeAreaProvider style={{ backgroundColor: COLORS.bgBase }}>
      <StatusBar style="light" />
      <RootNavigator />
    </SafeAreaProvider>
  );
}
