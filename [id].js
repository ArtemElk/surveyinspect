import { useCallback, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { Image } from 'expo-image';
import * as Notifications from 'expo-notifications';
import { API_URL, api, fileSource } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Button, C, ErrorText, Stamp } from '../../lib/ui';
import { dayLong, stamp } from '../../lib/format';
import { pickImages, pickPdf, pickPhotoAssets, uploadAll } from '../../lib/files';
import { enqueue, retryFailed, useUploadQueue } from '../../lib/queue';
import { exifDate, preparePhoto } from '../../lib/stamp';

export default function Inspection() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const [it, setIt] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [upl, setUpl] = useState('');
  const [comment, setComment] = useState('');
  const [view, setView] = useState(null);
  const [showLog, setShowLog] = useState(false);
  const headerHeight = useHeaderHeight();
  const scroll = useRef(null);

  const load = useCallback(async () => {
    try { setIt(await api(`/inspections/${id}`)); setErr(''); } catch (e) { setErr(e.message); }
  }, [id]);

  useFocusEffect(useCallback(() => {
    load();
    const sub = Notifications.addNotificationReceivedListener((n) => {
      if (String(n.request.content.data?.inspectionId) === String(id)) load();
    });
    return () => sub.remove();
  }, [load, id]));

  const queue = useUploadQueue(id, load);

  if (!it) {
    return <View style={s.center}>{err ? <><Text style={s.muted}>{err}</Text><Button kind="ghost" title="Повторить" onPress={load} style={{ marginTop: 12 }} /></> : <Text style={s.muted}>Загрузка…</Text>}</View>;
  }

  const isAdmin = user.role === 'admin';
  const mine = it.assignee?.id === user.id;
  const docs = it.files.filter((f) => f.kind === 'doc');
  const photos = it.files.filter((f) => f.kind === 'photo');

  const run = (label, fn) => async () => {
    setErr(''); setBusy(label);
    try { await fn(); await load(); } catch (e) { setErr(e.message); await load(); }
    setBusy('');
  };
  const setStatus = (status) => run(status, () => api(`/inspections/${id}/status`, { method: 'POST', body: { status } }));
  const confirm = (title, msg, fn) => Alert.alert(title, msg, [{ text: 'Нет', style: 'cancel' }, { text: 'Да', onPress: fn }]);

  const addFiles = (kind, picker) => async () => {
    try {
      const files = await picker();
      if (!files.length) return;
      const failed = await uploadAll(id, kind, files, (d, t) => setUpl(d < t ? `Загружаю ${d + 1} из ${t}…` : ''));
      setUpl(failed ? `Не загрузилось: ${failed}. Проверьте связь и добавьте их ещё раз.` : '');
      await load();
    } catch (e) { setUpl(''); setErr(e.message); }
  };

  const addGalleryPhotos = async () => {
    try {
      const assets = await pickPhotoAssets();
      if (!assets.length) return;
      enqueue(id, 'photo', assets.map((a) => () => preparePhoto(a, exifDate(a.exif))));
    } catch (e) { setErr(e.message); }
  };

  const openFile = async (f) => {
    if (f.mime.startsWith('image/')) { setView(f); return; }
    try { const { path } = await api(`/files/${f.id}/link`); await Linking.openURL(API_URL + path); }
    catch (e) { setErr(e.message || 'Не удалось открыть файл'); }
  };

  const deleteFile = (f) => {
    if (!isAdmin && f.by !== user.fullName) return;
    confirm('Удалить файл?', f.name, run('del', () => api(`/files/${f.id}`, { method: 'DELETE' })));
  };

  const send = run('comment', async () => {
    const text = comment.trim();
    if (!text) return;
    await api(`/inspections/${id}/comments`, { method: 'POST', body: { text } });
    setComment('');
  });

  const canPhoto = (it.status === 'work' || it.status === 'done') && (mine || isAdmin);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <Stack.Screen options={{
        title: `Заявка №${it.id}`,
        headerRight: isAdmin ? () => <Pressable onPress={() => router.push({ pathname: '/edit', params: { id: it.id } })} hitSlop={8}><Text style={s.headBtn}>Изменить</Text></Pressable> : undefined,
      }} />
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />} keyboardShouldPersistTaps="handled">
        <Stamp status={it.status} />
        <Text style={s.h1}>{it.ka}</Text>

        <View style={s.kv}>
          <Row k="Дата" v={dayLong(it.date)} />
          <Row k="Город" v={it.city} />
          <Row k="Груз" v={it.cargo} />
          {it.info ? <Row k="Доп. инфо" v={it.info} /> : null}
          <Row k="Эксперт" v={it.assignee?.fullName || 'не назначен'} strong={mine} />
          {it.diskFolder ? <Row k="Яндекс Диск" v={it.diskFolder.replace(/^disk:\//, '')} /> : null}
        </View>

        {/* Действия по статусу */}
        <View style={s.actions}>
          {it.status === 'new' ? (
            <>
              <Button title="Взять в работу" color={C.work} loading={busy === 'take'}
                onPress={() => confirm('Взять заявку?', `Исполнителем будет: ${user.fullName}`, run('take', () => api(`/inspections/${id}/take`, { method: 'POST' })))} />
              <Text style={s.hint}>Исполнитель: {user.fullName} (ФИО меняется в «Профиле»)</Text>
            </>
          ) : null}
          {it.status === 'work' && (mine || isAdmin) ? (
            <View style={s.row}>
              <Button title="Выполнена" color={C.done} loading={busy === 'done'} style={{ flex: 1 }}
                onPress={() => confirm('Отметить выполненной?', photos.length ? `Загружено фото: ${photos.length}` : 'Фото инспекции ещё не загружены.', setStatus('done'))} />
              <Button kind="ghost" title="Вернуть в новые" loading={busy === 'new'} style={{ flex: 1 }}
                onPress={() => confirm('Вернуть в новые?', 'Заявка станет свободной, эксперты получат уведомление.', setStatus('new'))} />
            </View>
          ) : null}
          {(it.status === 'done' || it.status === 'cancel') && (mine || isAdmin) ? (
            <Button kind="ghost" title={it.assignee ? 'Вернуть в работу' : 'Вернуть в новые'} loading={busy === 'work'}
              onPress={setStatus(it.assignee ? 'work' : 'new')} />
          ) : null}
          {isAdmin && (it.status === 'new' || it.status === 'work') ? (
            <Button kind="ghost" color={C.danger} title="Отменить инспекцию" loading={busy === 'cancel'}
              onPress={() => confirm('Отменить инспекцию?', it.ka, setStatus('cancel'))} />
          ) : null}
        </View>
        <ErrorText>{err}</ErrorText>

        {/* Фото инспекции */}
        <Text style={s.h2}>Фото инспекции <Text style={s.count}>{photos.length || ''}</Text></Text>
        {canPhoto ? (
          <View style={s.row}>
            <Button title="Снять фото" onPress={() => router.push({ pathname: '/camera', params: { id: it.id } })} style={{ flex: 1 }} />
            <Button kind="ghost" title="Из галереи" onPress={addGalleryPhotos} style={{ flex: 1 }} />
          </View>
        ) : it.status === 'new' ? <Text style={s.hint}>Фото груза и чек-листа — после «Взять в работу».</Text> : null}
        {queue.pending ? <Text style={[s.hint, { color: C.work }]}>Загружается фото: {queue.pending}…</Text> : null}
        {queue.failed ? (
          <View style={[s.row, { alignItems: 'center', marginTop: 6 }]}>
            <Text style={[s.hint, { color: C.danger, marginTop: 0, flex: 1 }]}>Не загрузилось: {queue.failed}{queue.error ? ` (${queue.error})` : ''}</Text>
            <Button kind="ghost" title="Повторить" onPress={() => retryFailed(id)} style={s.small} />
          </View>
        ) : null}
        <Gallery files={photos} onOpen={openFile} onLong={deleteFile} />

        {/* Документы */}
        <Text style={s.h2}>Документы <Text style={s.count}>{docs.length || ''}</Text></Text>
        {upl ? <Text style={[s.hint, { color: C.work }]}>{upl}</Text> : null}
        <View style={s.row}>
          <Button kind="ghost" title="+ Скрин" onPress={addFiles('doc', pickImages)} style={s.small} />
          <Button kind="ghost" title="+ PDF / файл" onPress={addFiles('doc', pickPdf)} style={s.small} />
        </View>
        <Gallery files={docs} onOpen={openFile} onLong={deleteFile} />

        {/* Комментарии */}
        <Text style={s.h2}>Комментарии</Text>
        {it.comments.length ? it.comments.map((c) => (
          <View key={c.id} style={s.cm}>
            <Text style={s.cmH}>{c.by} · {stamp(c.createdAt)}</Text>
            <Text style={s.cmT}>{c.text}</Text>
          </View>
        )) : <Text style={s.hint}>Комментариев пока нет.</Text>}
        <View style={[s.row, { marginTop: 10, alignItems: 'flex-end' }]}>
          <TextInput value={comment} onChangeText={setComment} placeholder="Комментарий" placeholderTextColor="#9AA1A9" multiline style={s.cInput}
            onFocus={() => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 350)} />
          <Button title="Отпр." onPress={send} loading={busy === 'comment'} disabled={!comment.trim()} />
        </View>

        {/* История */}
        <Pressable onPress={() => setShowLog((x) => !x)} style={{ marginTop: 24 }}>
          <Text style={s.logBtn}>{showLog ? 'Скрыть историю' : 'Показать историю'}</Text>
        </Pressable>
        {showLog ? it.events.map((e, i) => <Text key={i} style={s.log}>{stamp(e.createdAt)} · {e.text}{e.by ? ` · ${e.by}` : ''}</Text>) : null}
      </ScrollView>

      <Modal visible={Boolean(view)} transparent animationType="fade" onRequestClose={() => setView(null)}>
        <Pressable style={s.viewer} onPress={() => setView(null)}>
          {view ? <Image source={fileSource(view.id)} style={{ width: '100%', height: '85%' }} contentFit="contain" /> : null}
          <Text style={s.viewerT}>{view?.by ? `${view.by} · ` : ''}{view ? stamp(view.createdAt) : ''} · нажмите, чтобы закрыть</Text>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Row({ k, v, strong }) {
  return (
    <View style={s.kvRow}>
      <Text style={s.kvK}>{k}</Text>
      <Text style={[s.kvV, strong && { color: C.work, fontWeight: '700' }]} selectable>{v}</Text>
    </View>
  );
}

function Gallery({ files, onOpen, onLong }) {
  if (!files.length) return null;
  return (
    <View style={s.grid}>
      {files.map((f) => (
        <Pressable key={f.id} onPress={() => onOpen(f)} onLongPress={() => onLong(f)} style={s.thumb}>
          {f.mime.startsWith('image/')
            ? <Image source={fileSource(f.id)} style={{ flex: 1 }} contentFit="cover" cachePolicy="disk" recyclingKey={String(f.id)} />
            : <Text style={s.pdf} numberOfLines={3}>PDF{'\n'}{f.name}</Text>}
          {f.diskStatus === 'done' ? <View style={s.ok} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  muted: { color: C.mute, fontSize: 16, textAlign: 'center' },
  headBtn: { color: C.work, fontSize: 15, fontWeight: '600' },
  h1: { fontSize: 28, fontWeight: '800', color: C.ink, marginTop: 8, letterSpacing: -0.5 },
  h2: { fontSize: 19, fontWeight: '700', color: C.ink, marginTop: 28, marginBottom: 10 },
  count: { color: C.mute, fontWeight: '500' },
  kv: { marginTop: 14, gap: 8 },
  kvRow: { flexDirection: 'row', gap: 12 },
  kvK: { width: 104, color: C.mute, fontSize: 15 },
  kvV: { flex: 1, color: C.ink, fontSize: 16 },
  actions: { marginTop: 20, gap: 10 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  small: { minHeight: 42, paddingHorizontal: 14 },
  hint: { fontSize: 14, color: C.mute, marginTop: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  thumb: { width: 100, height: 100, borderRadius: 10, overflow: 'hidden', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, justifyContent: 'center' },
  pdf: { fontSize: 12, color: C.mute, textAlign: 'center', padding: 4, fontWeight: '600' },
  ok: { position: 'absolute', right: 5, bottom: 5, width: 10, height: 10, borderRadius: 5, backgroundColor: C.done, borderWidth: 1.5, borderColor: '#fff' },
  cm: { borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 10 },
  cmH: { fontSize: 13, color: C.mute },
  cmT: { fontSize: 16, color: C.ink, marginTop: 2 },
  cInput: { flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, minHeight: 48, maxHeight: 140, color: C.ink },
  logBtn: { color: C.work, fontSize: 15, fontWeight: '600' },
  log: { fontSize: 13, color: C.mute, marginTop: 6 },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  viewerT: { color: '#ddd', marginTop: 12, fontSize: 13 },
});
