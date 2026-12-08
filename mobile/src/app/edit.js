import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { api } from '../lib/api';
import { Button, C, ErrorText, Field } from '../lib/ui';
import { dayLong, parseDate, toISODate, today } from '../lib/format';
import { pickImages, pickPdf, takePhoto, uploadAll } from '../lib/files';

export default function Edit() {
  const { id } = useLocalSearchParams();
  const editing = Boolean(id);
  const [f, setF] = useState({ date: today(), city: '', ka: '', cargo: '', info: '' });
  const [docs, setDocs] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const headerHeight = useHeaderHeight();
  const scroll = useRef(null);

  useEffect(() => {
    if (!editing) return;
    api(`/inspections/${id}`).then((i) => setF({ date: i.date, city: i.city, ka: i.ka, cargo: i.cargo, info: i.info })).catch((e) => setErr(e.message));
  }, [id, editing]);

  const pickDate = () => DateTimePickerAndroid.open({
    value: parseDate(f.date), mode: 'date',
    onChange: (ev, d) => { if (ev.type === 'set' && d) set('date')(toISODate(d)); },
  });

  const add = (fn) => async () => {
    try { const files = await fn(); if (files.length) setDocs((x) => [...x, ...files]); }
    catch (e) { setErr(e.message); }
  };

  const save = async () => {
    setErr('');
    if (!f.city.trim() || !f.ka.trim() || !f.cargo.trim()) { setErr('Заполните город, КА и груз'); return; }
    setBusy('Сохраняю…');
    try {
      if (editing) {
        await api(`/inspections/${id}`, { method: 'PATCH', body: f });
        router.back();
        return;
      }
      const insp = await api('/inspections', { method: 'POST', body: f });
      if (docs.length) {
        const failed = await uploadAll(insp.id, 'doc', docs, (d, t) => setBusy(`Загружаю документы ${Math.min(d + 1, t)} из ${t}…`));
        if (failed) Alert.alert('Не все файлы загрузились', `Не удалось загрузить: ${failed}. Добавьте их в карточке заявки.`);
      }
      router.replace(`/inspection/${insp.id}`);
    } catch (e) { setErr(e.message); setBusy(''); }
  };

  const remove = () => Alert.alert('Удалить заявку?', 'Заявка, её фото и комментарии будут удалены. Файлы на Яндекс Диске останутся.', [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Удалить', style: 'destructive', onPress: async () => {
      try { await api(`/inspections/${id}`, { method: 'DELETE' }); router.dismissTo('/'); } catch (e) { setErr(e.message); }
    } },
  ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: editing ? 'Изменить заявку' : 'Новая инспекция' }} />
      <Text style={s.label}>Дата</Text>
      <Pressable onPress={pickDate} style={s.date}><Text style={s.dateT}>{dayLong(f.date)}</Text><Text style={s.dateC}>Изменить</Text></Pressable>
      <Field label="Город" value={f.city} onChangeText={set('city')} placeholder="Ногинск" />
      <Field label="Наименование КА" value={f.ka} onChangeText={set('ka')} placeholder="ООО «Контрагент»" />
      <Field label="Груз" value={f.cargo} onChangeText={set('cargo')} placeholder="Манго, 20 паллет" />
      <Field label="Доп. информация" value={f.info} onChangeText={set('info')} placeholder="Адрес склада, контакт, время, номер заявки" multiline />

      {!editing ? (
        <View style={{ marginTop: 18 }}>
          <Text style={s.label}>Документы (скрины, фото, PDF)</Text>
          <View style={s.btns}>
            <Button kind="ghost" title="Галерея" onPress={add(pickImages)} style={s.small} />
            <Button kind="ghost" title="Камера" onPress={add(takePhoto)} style={s.small} />
            <Button kind="ghost" title="PDF / файл" onPress={add(pickPdf)} style={s.small} />
          </View>
          {docs.length ? (
            <View style={s.grid}>
              {docs.map((d, i) => (
                <Pressable key={d.uri + i} onLongPress={() => setDocs((x) => x.filter((_, j) => j !== i))} style={s.thumb}>
                  {d.type.startsWith('image/') ? <Image source={{ uri: d.uri }} style={{ flex: 1 }} contentFit="cover" /> : <Text style={s.pdf} numberOfLines={3}>PDF{'\n'}{d.name}</Text>}
                </Pressable>
              ))}
            </View>
          ) : null}
          {docs.length ? <Text style={s.hint}>Долгое нажатие — убрать файл</Text> : null}
        </View>
      ) : null}

      <ErrorText>{err}</ErrorText>
      <Button title={busy || (editing ? 'Сохранить' : 'Создать заявку')} onPress={save} loading={false} disabled={Boolean(busy)} style={{ marginTop: 22 }} />
      {editing ? <Button kind="ghost" color={C.danger} title="Удалить заявку" onPress={remove} style={{ marginTop: 10 }} /> : null}
      {!editing ? <Text style={s.hint}>Эксперты получат уведомление о новой заявке.</Text> : null}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 15, fontWeight: '600', color: C.ink, marginBottom: 6 },
  date: { borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateT: { fontSize: 17, fontWeight: '600', color: C.ink },
  dateC: { color: C.work, fontWeight: '600' },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  small: { minHeight: 42, paddingHorizontal: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  thumb: { width: 92, height: 92, borderRadius: 10, overflow: 'hidden', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, justifyContent: 'center' },
  pdf: { fontSize: 12, color: C.mute, textAlign: 'center', padding: 4, fontWeight: '600' },
  hint: { fontSize: 14, color: C.mute, marginTop: 8 },
});
