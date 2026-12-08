import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text } from 'react-native';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useAuth } from '../lib/auth';
import { Button, C, ErrorText, Field } from '../lib/ui';

export default function Register() {
  const { register } = useAuth();
  const [f, setF] = useState({ fullName: '', login: '', password: '', invite: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const headerHeight = useHeaderHeight();

  const submit = async () => {
    setErr(''); setBusy(true);
    try { await register({ ...f, login: f.login.trim(), fullName: f.fullName.trim(), invite: f.invite.trim() }); }
    catch (e) { setErr(e.message); setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={s.p}>ФИО будет указано в заявках, которые вы берёте в работу. Код приглашения выдаёт администратор.</Text>
      <Field label="ФИО полностью" value={f.fullName} onChangeText={set('fullName')} placeholder="Иванов Иван Иванович" autoComplete="name" />
      <Field label="Логин" value={f.login} onChangeText={set('login')} placeholder="ivanov" autoCapitalize="none" autoCorrect={false} />
      <Field label="Пароль (от 6 символов)" value={f.password} onChangeText={set('password')} secureTextEntry />
      <Field label="Код приглашения" value={f.invite} onChangeText={set('invite')} autoCapitalize="none" autoCorrect={false} />
      <ErrorText>{err}</ErrorText>
      <Button title="Зарегистрироваться" onPress={submit} loading={busy} disabled={!f.fullName || !f.login || !f.password || !f.invite} style={{ marginTop: 20 }} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({ p: { fontSize: 15, color: C.mute, lineHeight: 21 } });
