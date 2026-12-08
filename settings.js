import { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import Constants from 'expo-constants';
import { useAuth } from '../lib/auth';
import { registerForPush } from '../lib/push';
import { Button, C, ErrorText, Field } from '../lib/ui';

export default function Settings() {
  const { user, logout, updateName } = useAuth();
  const [name, setName] = useState(user?.fullName || '');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const saveName = async () => {
    setErr(''); setMsg('');
    try { await updateName(name.trim()); setMsg('ФИО сохранено'); } catch (e) { setErr(e.message); }
  };
  const testPush = async () => {
    setErr(''); setMsg('');
    try { const t = await registerForPush(); setMsg(t ? 'Уведомления включены' : 'Уведомления не разрешены — включите их в настройках Android для приложения SurveyINSPECT.'); }
    catch (e) { setErr(e.message); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20 }}>
      <Text style={s.role}>{user?.role === 'admin' ? 'Администратор' : 'Эксперт'} · логин {user?.login}</Text>
      <Field label="ФИО (подставляется в заявки)" value={name} onChangeText={setName} />
      <Button title="Сохранить ФИО" onPress={saveName} disabled={!name.trim() || name.trim() === user?.fullName} style={{ marginTop: 12 }} />
      <Button kind="ghost" title="Проверить уведомления" onPress={testPush} style={{ marginTop: 24 }} />
      {msg ? <Text style={s.msg}>{msg}</Text> : null}
      <ErrorText>{err}</ErrorText>
      <Button kind="ghost" color={C.danger} title="Выйти" onPress={logout} style={{ marginTop: 32 }} />
      <Text style={s.ver}>Версия {Constants.expoConfig?.version}</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  role: { fontSize: 15, color: C.mute },
  msg: { fontSize: 15, color: C.done, marginTop: 10 },
  ver: { fontSize: 13, color: C.mute, marginTop: 24, textAlign: 'center' },
});
