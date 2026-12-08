import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { C, STATUS, Stamp } from '../lib/ui';
import { dayShort, today, weekday } from '../lib/format';

// Эксперт видит только рабочие фильтры, админ — ещё и «Все»
const FILTERS = [
  { k: 'active', t: 'Активные' },
  { k: 'mine', t: 'Мои' },
  { k: 'done', t: 'Выполнены' },
  { k: 'cancel', t: 'Отменены' },
  { k: 'all', t: 'Все', admin: true },
];

export default function List() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState('active');
  const [query, setQuery] = useState('');
  const [data, setData] = useState({ items: [], counts: null });
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const isAdmin = user?.role === 'admin';

  const load = useCallback(async () => {
    const f = filterRef.current;
    try {
      const status = f === 'mine' ? 'all' : f;
      const r = await api(`/inspections?status=${status}&today=${today()}`);
      if (f === filterRef.current) { setData(r); setErr(''); }
    } catch (e) { setErr(e.message); }
    setLoading(false);
  }, []);

  useEffect(() => { setLoading(true); load(); }, [filter, load]);

  // Обновлять при возврате на экран, раз в минуту и при входящем push
  useFocusEffect(useCallback(() => {
    load();
    const t = setInterval(load, 60000);
    const sub = Notifications.addNotificationReceivedListener(() => load());
    return () => { clearInterval(t); sub.remove(); };
  }, [load]));

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = data.items;
    if (filter === 'mine') list = list.filter((i) => i.assignee?.id === user?.id && i.status !== 'cancel');
    if (q) list = list.filter((i) => [i.city, i.ka, i.cargo, i.info, i.assignee?.fullName].join(' ').toLowerCase().includes(q));
    const groups = [];
    for (const i of list) {
      let g = groups[groups.length - 1];
      if (!g || g.date !== i.date) groups.push((g = { date: i.date, data: [] }));
      g.data.push(i);
    }
    return groups;
  }, [data.items, filter, query, user]);

  const t = today();
  const counts = data.counts;

  const header = (
    <View>
      <View style={s.stats}>
        <Stat n={counts?.new} label="Новые" color={C.new} />
        <Stat n={counts?.work} label="В работе" color={C.work} />
        <Stat n={counts?.today} label="Сегодня" />
      </View>
      <View style={s.chips}>
        {FILTERS.filter((f) => !f.admin || isAdmin).map((f) => (
          <Pressable key={f.k} onPress={() => setFilter(f.k)} style={[s.chip, filter === f.k && s.chipOn]}>
            <Text style={[s.chipT, filter === f.k && { color: '#fff' }]}>{f.t}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput value={query} onChangeText={setQuery} placeholder="Поиск: город, КА, груз, ФИО" placeholderTextColor="#9AA1A9" style={s.search} />
      {err ? <Text style={s.err}>{err}</Text> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{
        headerRight: () => (
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {isAdmin ? <HeaderBtn title="Люди" onPress={() => router.push('/users')} /> : null}
            <HeaderBtn title="Профиль" onPress={() => router.push('/settings')} />
          </View>
        ),
      }} />
      <SectionList
        sections={sections}
        keyExtractor={(i) => String(i.id)}
        ListHeaderComponent={header}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 110 + insets.bottom }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
        renderSectionHeader={({ section }) => (
          <View style={s.day}>
            <Text style={[s.dayT, section.date === t && { color: C.new }]}>{dayShort(section.date)}</Text>
            <Text style={s.daySub}>{section.date === t ? 'сегодня' : weekday(section.date)}{section.date < t && filter === 'active' ? ' · прошло' : ''}</Text>
          </View>
        )}
        renderItem={({ item }) => <Ticket item={item} mine={item.assignee?.id === user?.id} />}
        ListEmptyComponent={loading ? null : (
          <View style={s.empty}>
            <Text style={s.emptyH}>{query ? 'Ничего не найдено' : 'Заявок нет'}</Text>
            <Text style={s.emptyP}>{isAdmin ? 'Нажмите «+», чтобы добавить инспекцию.' : 'Новые заявки придут уведомлением.'}</Text>
          </View>
        )}
      />
      {isAdmin ? (
        <Pressable onPress={() => router.push('/edit')} style={[s.fab, { bottom: 24 + insets.bottom }]}>
          <Text style={s.fabT}>+ Новая инспекция</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Stat({ n, label, color }) {
  return (
    <View style={s.stat}>
      <Text style={[s.statN, color && { color }]}>{n ?? '–'}</Text>
      <Text style={s.statL}>{label}</Text>
    </View>
  );
}

function HeaderBtn({ title, onPress }) {
  return <Pressable onPress={onPress} hitSlop={8} style={{ paddingHorizontal: 8, paddingVertical: 6 }}><Text style={{ color: C.work, fontSize: 15, fontWeight: '600' }}>{title}</Text></Pressable>;
}

function Ticket({ item, mine }) {
  const c = STATUS[item.status]?.c || C.new;
  return (
    <Pressable onPress={() => router.push(`/inspection/${item.id}`)} style={({ pressed }) => [s.t, { borderLeftColor: c }, pressed && { backgroundColor: C.card }]}>
      <View style={s.row}>
        <Text style={s.ka} numberOfLines={2}>{item.ka}</Text>
        <Stamp status={item.status} />
      </View>
      <Text style={s.meta}>{item.city} · {item.cargo}</Text>
      <View style={[s.row, { marginTop: 6 }]}>
        <Text style={[s.who, mine && { color: C.work, fontWeight: '600' }]} numberOfLines={1}>
          {item.assignee ? (mine ? 'Вы исполнитель' : item.assignee.fullName) : 'Исполнитель не назначен'}
        </Text>
        <Text style={s.counts}>
          {item.docCount ? `док ${item.docCount}` : ''}{item.photoCount ? `  фото ${item.photoCount}` : ''}{item.commentCount ? `  ✎ ${item.commentCount}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: C.card, borderRadius: 14, padding: 12 },
  statN: { fontSize: 28, fontWeight: '800', color: C.ink },
  statL: { fontSize: 14, color: C.mute },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  chip: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  chipT: { fontSize: 15, color: C.ink },
  search: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, fontSize: 16, marginTop: 10, color: C.ink },
  err: { color: C.danger, marginTop: 10, fontSize: 14 },
  day: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 22, marginBottom: 8 },
  dayT: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  daySub: { fontSize: 14, color: C.mute },
  t: { borderWidth: 1, borderColor: C.line, borderLeftWidth: 6, borderRadius: 12, padding: 12, marginBottom: 10, backgroundColor: C.bg },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  ka: { flex: 1, fontSize: 17, fontWeight: '600', color: C.ink },
  meta: { fontSize: 15, color: C.mute, marginTop: 2 },
  who: { flex: 1, fontSize: 14, color: C.mute },
  counts: { fontSize: 13, color: C.mute },
  empty: { alignItems: 'center', paddingVertical: 48 },
  emptyH: { fontSize: 20, fontWeight: '700', color: C.ink },
  emptyP: { fontSize: 15, color: C.mute, marginTop: 6, textAlign: 'center' },
  fab: { position: 'absolute', right: 16, left: 16, backgroundColor: C.ink, borderRadius: 14, minHeight: 54, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  fabT: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
