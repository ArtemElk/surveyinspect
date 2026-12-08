import { useCallback, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, C, ErrorText } from '../lib/ui';

export default function Users() {
  const { user: me } = useAuth();
  const [list, setList] = useState([]);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try { setList(await api('/users')); setErr(''); } catch (e) { setErr(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const patch = (u, body, question) => Alert.alert(question, u.fullName, [
    { text: 'Нет', style: 'cancel' },
    { text: 'Да', onPress: async () => { try { await api(`/users/${u.id}`, { method: 'PATCH', body }); load(); } catch (e) { setErr(e.message); } } },
  ]);

  return (
    <FlatList
      data={list}
      keyExtractor={(u) => String(u.id)}
      contentContainerStyle={{ padding: 16 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      ListHeaderComponent={<><Text style={s.p}>Эксперты регистрируются сами в приложении по коду приглашения. Здесь их можно отключить или сделать администратором.</Text><ErrorText>{err}</ErrorText></>}
      renderItem={({ item: u }) => (
        <View style={[s.card, !u.active && { opacity: 0.55 }]}>
          <Text style={s.name}>{u.fullName}</Text>
          <Text style={s.meta}>{u.role === 'admin' ? 'Администратор' : 'Эксперт'} · {u.login}{u.active ? '' : ' · отключён'}</Text>
          {u.id !== me.id ? (
            <View style={s.row}>
              <Button kind="ghost" title={u.active ? 'Отключить' : 'Включить'} color={u.active ? C.danger : C.done} style={s.small}
                onPress={() => patch(u, { active: !u.active }, u.active ? 'Отключить доступ?' : 'Включить доступ?')} />
              <Button kind="ghost" title={u.role === 'admin' ? 'Сделать экспертом' : 'Сделать админом'} style={s.small}
                onPress={() => patch(u, { role: u.role === 'admin' ? 'expert' : 'admin' }, 'Сменить роль?')} />
            </View>
          ) : <Text style={s.meta}>Это вы</Text>}
        </View>
      )}
    />
  );
}

const s = StyleSheet.create({
  p: { fontSize: 15, color: C.mute, marginBottom: 12, lineHeight: 21 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, marginBottom: 10 },
  name: { fontSize: 17, fontWeight: '600', color: C.ink },
  meta: { fontSize: 14, color: C.mute, marginTop: 2 },
  row: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  small: { minHeight: 40, paddingHorizontal: 12 },
});
