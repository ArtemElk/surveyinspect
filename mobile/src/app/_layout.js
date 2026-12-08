import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { AuthProvider, useAuth } from '../lib/auth';
import { C } from '../lib/ui';

function Gate() {
  const { ready, user } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (!ready) return;
    const inAuth = segments[0] === 'login' || segments[0] === 'register';
    if (!user && !inAuth) router.replace('/login');
    if (user && inAuth) router.replace('/');
  }, [ready, user, segments]);

  // Нажатие на push → открыть заявку
  useEffect(() => {
    if (!user) return;
    const open = (n) => {
      const id = n?.request?.content?.data?.inspectionId;
      if (id) router.push(`/inspection/${id}`);
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) { open(last.notification); Notifications.clearLastNotificationResponseAsync().catch(() => {}); }
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    return () => sub.remove();
  }, [user]);

  if (!ready) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}><ActivityIndicator color={C.ink} /></View>;
  }

  return (
    <Stack screenOptions={{ headerTintColor: C.ink, headerTitleStyle: { fontWeight: '700' }, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Screen name="index" options={{ title: 'Инспекции' }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="register" options={{ title: 'Регистрация' }} />
      <Stack.Screen name="edit" options={{ title: 'Заявка' }} />
      <Stack.Screen name="inspection/[id]" options={{ title: 'Инспекция' }} />
      <Stack.Screen name="settings" options={{ title: 'Профиль' }} />
      <Stack.Screen name="users" options={{ title: 'Пользователи' }} />
      <Stack.Screen name="camera" options={{ headerShown: false, animation: 'fade' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Gate />
    </AuthProvider>
  );
}
