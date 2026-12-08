import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../lib/auth';
import { Button, C, ErrorText, Field } from '../lib/ui';

export default function Login() {
  const { login } = useAuth();
  const [l, setL] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr(''); setBusy(true);
    try { await login(l.trim(), p); } catch (e) { setErr(e.message); setBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
          <View style={s.mark}><Text style={s.markT}>S</Text></View>
          <Text style={s.h1}>SurveyINSPECT</Text>
          <Text style={s.sub}>Заявки на инспекции грузов для экспертов</Text>
          <Field label="Логин" value={l} onChangeText={setL} autoCapitalize="none" autoCorrect={false} autoComplete="username" />
          <Field label="Пароль" value={p} onChangeText={setP} secureTextEntry autoComplete="password" onSubmitEditing={submit} />
          <ErrorText>{err}</ErrorText>
          <Button title="Войти" onPress={submit} loading={busy} disabled={!l || !p} style={{ marginTop: 20 }} />
          <Link href="/register" style={s.link}>Я эксперт, нужна регистрация</Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 24, paddingTop: 64 },
  mark: { width: 56, height: 56, borderRadius: 14, backgroundColor: C.new, alignItems: 'center', justifyContent: 'center' },
  markT: { color: '#fff', fontSize: 28, fontWeight: '800' },
  h1: { fontSize: 34, fontWeight: '800', color: C.ink, marginTop: 20, letterSpacing: -0.5 },
  sub: { fontSize: 16, color: C.mute, marginTop: 4, marginBottom: 12 },
  link: { marginTop: 22, textAlign: 'center', color: C.work, fontSize: 16, fontWeight: '600', padding: 8 },
});
