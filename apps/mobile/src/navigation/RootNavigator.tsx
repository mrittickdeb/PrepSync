import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { getAccessToken, WEB_BASE_URL } from '@/services/api';
import { connectSocket } from '@/services/socket';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';
import { BotIcon, GlobeIcon, HomeIcon, MessageIcon, UserIcon } from '@/components/Icons';
import LandingScreen from '@/screens/LandingScreen';
import LoginScreen from '@/screens/LoginScreen';
import SignupScreen from '@/screens/SignupScreen';
import ForgotPasswordScreen from '@/screens/ForgotPasswordScreen';
import ResetPasswordScreen from '@/screens/ResetPasswordScreen';
import OnboardingScreen from '@/screens/OnboardingScreen';
import DashboardScreen from '@/screens/DashboardScreen';
import AIPracticeScreen from '@/screens/AIPracticeScreen';
import DMsScreen from '@/screens/DMsScreen';
import CommunityScreen from '@/screens/CommunityScreen';
import ProfileScreen from '@/screens/ProfileScreen';
import PeerRoomScreen from '@/screens/PeerRoomScreen';
import DomainGroupsScreen from '@/screens/DomainGroupsScreen';
import HistoryScreen from '@/screens/HistoryScreen';

export type AuthStackParamList = {
  Landing: undefined;
  Login: undefined;
  Signup: undefined;
  ForgotPassword: undefined;
  ResetPassword: undefined;
};

export type MainTabParamList = {
  Dashboard: undefined;
  AIPractice: { resumeSessionId?: string } | undefined;
  DMs: { openThreadId?: string } | undefined;
  Community: undefined;
  Profile: undefined;
};

export type MainStackParamList = {
  Tabs: undefined;
  PeerRoom: { inviteCode?: string } | undefined;
  DomainGroups: undefined;
  History: undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainStack = createNativeStackNavigator<MainStackParamList>();
const Tabs = createBottomTabNavigator<MainTabParamList>();

const PrepSyncNavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: COLORS.bgBase,
    card: COLORS.bgSurface,
    text: COLORS.textPrimary,
    border: COLORS.borderSubtle,
    primary: COLORS.accent,
  },
};

function MainTabs() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: COLORS.bgSurface,
          borderTopColor: COLORS.borderSubtle,
          height: 58 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(8, insets.bottom),
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarActiveTintColor: COLORS.accent,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarIcon: ({ color, size }) => {
          const s = Math.min(size, 20);
          if (route.name === 'Dashboard') return <HomeIcon color={color} size={s} />;
          if (route.name === 'AIPractice') return <BotIcon color={color} size={s} />;
          if (route.name === 'DMs') return <MessageIcon color={color} size={s} />;
          if (route.name === 'Community') return <GlobeIcon color={color} size={s} />;
          return <UserIcon color={color} size={s} />;
        },
      })}
    >
      <Tabs.Screen name="Dashboard" component={DashboardScreen} options={{ title: 'Home' }} />
      <Tabs.Screen
        name="AIPractice"
        component={AIPracticeScreen}
        options={{ title: 'AI Lab' }}
      />
      <Tabs.Screen name="DMs" component={DMsScreen} options={{ title: 'Messages' }} />
      <Tabs.Screen name="Community" component={CommunityScreen} options={{ title: 'Hub' }} />
      <Tabs.Screen name="Profile" component={ProfileScreen} options={{ title: 'Settings' }} />
    </Tabs.Navigator>
  );
}

interface IncomingCallPayload {
  threadId: string;
  callId: string;
  mode: 'audio' | 'video';
  caller: { _id: string; name: string; prepId?: string; avatarUrl?: string };
}

function AuthenticatedNavigator() {
  const user = useAuthStore((s) => s.user);
  const [incomingCall, setIncomingCall] = useState<IncomingCallPayload | null>(null);

  useEffect(() => {
    if (!user?._id) return;
    const socket = connectSocket();
    const joinUserRoom = () => socket.emit('user:setup', { userId: user._id });

    if (socket.connected) joinUserRoom();
    socket.on('connect', joinUserRoom);

    const onCallInvite = (data: IncomingCallPayload) => {
      if (data?.caller?._id && data.caller._id !== user._id) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setIncomingCall(data);
      }
    };

    const onCallEnd = (data: { callId?: string }) => {
      setIncomingCall((prev) =>
        prev && (!data?.callId || prev.callId === data.callId) ? null : prev,
      );
    };

    socket.on('dm:call-invite', onCallInvite);
    socket.on('dm:call-end', onCallEnd);

    return () => {
      socket.off('connect', joinUserRoom);
      socket.off('dm:call-invite', onCallInvite);
      socket.off('dm:call-end', onCallEnd);
    };
  }, [user?._id]);

  const handleDeclineCall = () => {
    if (!incomingCall) return;
    connectSocket().emit('dm:call-decline', {
      threadId: incomingCall.threadId,
      targetUserId: incomingCall.caller._id,
      callId: incomingCall.callId,
    });
    setIncomingCall(null);
  };

  const handleAcceptCall = async () => {
    if (!incomingCall || !user?._id) return;
    const call = incomingCall;
    setIncomingCall(null);
    connectSocket().emit('dm:call-accept', {
      threadId: call.threadId,
      targetUserId: call.caller._id,
      callId: call.callId,
      mode: call.mode,
      acceptor: { _id: user._id, name: user.name, prepId: user.prepId },
    });
    const token = getAccessToken() || '';
    const callUrl = `${WEB_BASE_URL}/dm-call/${call.threadId}?mode=${call.mode}&role=callee&callId=${encodeURIComponent(call.callId)}${token ? `#token=${encodeURIComponent(token)}` : ''}`;
    await WebBrowser.openBrowserAsync(callUrl).catch(() => {});
  };

  return (
    <>
      <MainStack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: COLORS.bgSurface },
          headerTintColor: COLORS.textPrimary,
        }}
      >
        <MainStack.Screen name="Tabs" component={MainTabs} options={{ headerShown: false }} />
        <MainStack.Screen
          name="PeerRoom"
          component={PeerRoomScreen}
          options={{ title: 'Peer Room' }}
        />
        <MainStack.Screen
          name="DomainGroups"
          component={DomainGroupsScreen}
          options={{ title: 'Domain Groups' }}
        />
        <MainStack.Screen
          name="History"
          component={HistoryScreen}
          options={{ title: 'Session History' }}
        />
      </MainStack.Navigator>

      <Modal visible={Boolean(incomingCall)} transparent animationType="fade">
        <View style={callStyles.backdrop}>
          <View style={callStyles.card}>
            <Text style={callStyles.badge}>
              {incomingCall?.mode === 'video' ? '📹 INCOMING VIDEO CHAT' : '📞 INCOMING AUDIO CALL'}
            </Text>
            <Text style={callStyles.callerName}>{incomingCall?.caller?.name}</Text>
            {incomingCall?.caller?.prepId ? (
              <Text style={callStyles.callerTag}>{incomingCall.caller.prepId}</Text>
            ) : null}
            <View style={callStyles.btnRow}>
              <Pressable onPress={handleDeclineCall} style={[callStyles.btn, callStyles.declineBtn]}>
                <Text style={callStyles.btnText}>Decline</Text>
              </Pressable>
              <Pressable onPress={handleAcceptCall} style={[callStyles.btn, callStyles.acceptBtn]}>
                <Text style={callStyles.btnText}>Accept</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const callStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.accent,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  badge: { color: COLORS.accent, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  callerName: { color: COLORS.textPrimary, fontSize: 22, fontWeight: '800', marginTop: 4 },
  callerTag: { color: COLORS.textSecondary, fontSize: 13 },
  btnRow: { flexDirection: 'row', gap: 12, marginTop: 18, width: '100%' },
  btn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  declineBtn: { backgroundColor: COLORS.danger },
  acceptBtn: { backgroundColor: COLORS.success },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});

export default function RootNavigator() {
  const isLoading = useAuthStore((s) => s.isLoading);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: COLORS.bgBase,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ActivityIndicator size="large" color={COLORS.accent} />
      </View>
    );
  }

  return (
    <NavigationContainer theme={PrepSyncNavTheme}>
      {!isAuthenticated ? (
        <AuthStack.Navigator initialRouteName="Landing" screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Landing" component={LandingScreen} />
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="Signup" component={SignupScreen} />
          <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
          <AuthStack.Screen name="ResetPassword" component={ResetPasswordScreen} />
        </AuthStack.Navigator>
      ) : user && user.onboardingComplete === false ? (
        <OnboardingScreen />
      ) : (
        <AuthenticatedNavigator />
      )}
    </NavigationContainer>
  );
}
