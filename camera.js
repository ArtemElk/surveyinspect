import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { enqueue, useUploadQueue } from '../lib/queue';
import { preparePhoto, stampText } from '../lib/stamp';
import { Button, C } from '../lib/ui';

/** Съёмка серией: каждый кадр сразу уходит в очередь загрузки, без подтверждения. */
export default function Camera() {
  const { id } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef(null);
  const busy = useRef(false);
  const [ready, setReady] = useState(false);
  const [count, setCount] = useState(0);
  const [last, setLast] = useState(null);
  const [torch, setTorch] = useState(false);
  const [flash, setFlash] = useState(false);
  const [now, setNow] = useState(new Date());
  const q = useUploadQueue(id);

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 10000); return () => clearInterval(t); }, []);

  if (!perm) return <View style={s.black} />;
  if (!perm.granted) {
    return (
      <View style={[s.black, s.center, { padding: 24 }]}>
        <Text style={s.permT}>Нужен доступ к камере, чтобы снимать груз и чек-лист.</Text>
        <Button title="Разрешить камеру" onPress={requestPerm} color={C.new} style={{ marginTop: 16 }} />
        <Button kind="ghost" title="Назад" color="#fff" onPress={() => router.back()} style={{ marginTop: 10 }} />
      </View>
    );
  }

  const shoot = async () => {
    if (busy.current || !ready || !cam.current) return;
    busy.current = true;
    try {
      const date = new Date();
      const pic = await cam.current.takePictureAsync({ quality: 0.9 });
      setFlash(true);
      setTimeout(() => setFlash(false), 120);
      setLast(pic.uri);
      setCount((c) => c + 1);
      enqueue(id, 'photo', [() => preparePhoto({ uri: pic.uri, width: pic.width, height: pic.height, fileName: `foto_${date.getTime()}` }, date)]);
    } catch {}
    busy.current = false;
  };

  return (
    <View style={s.black}>
      <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} onCameraReady={() => setReady(true)} />
      {flash ? <View style={s.flash} pointerEvents="none" /> : null}

      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={s.pill}><Text style={s.pillT}>Готово</Text></Pressable>
        <Pressable onPress={() => setTorch((t) => !t)} hitSlop={10} style={[s.pill, torch && { backgroundColor: '#FFD54A' }]}>
          <Text style={[s.pillT, torch && { color: '#000' }]}>Фонарь {torch ? 'вкл' : 'выкл'}</Text>
        </Pressable>
      </View>

      {/* Так дата будет выглядеть на фото */}
      <View style={[s.stamp, { bottom: insets.bottom + 150 }]} pointerEvents="none"><Text style={s.stampT}>{stampText(now)}</Text></View>

      <View style={[s.bottom, { paddingBottom: insets.bottom + 18 }]}>
        <View style={s.side}>
          {last ? <Image source={{ uri: last }} style={s.thumb} contentFit="cover" /> : <View style={[s.thumb, { opacity: 0.3 }]} />}
          <Text style={s.small}>Снято: {count}</Text>
        </View>
        <Pressable onPress={shoot} disabled={!ready} style={({ pressed }) => [s.shutter, pressed && { transform: [{ scale: 0.92 }] }, !ready && { opacity: 0.4 }]}>
          <View style={s.shutterIn} />
        </Pressable>
        <View style={s.side}>
          <Text style={s.small}>{q.pending ? `Загружается: ${q.pending}` : count ? 'Всё загружено' : ''}</Text>
          {q.failed ? <Text style={[s.small, { color: '#FF8A65' }]}>Ошибок: {q.failed}</Text> : null}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  black: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  permT: { color: '#fff', fontSize: 17, textAlign: 'center' },
  flash: { ...StyleSheet.absoluteFillObject, backgroundColor: '#fff', opacity: 0.25 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  pill: { backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  pillT: { color: '#fff', fontSize: 16, fontWeight: '700' },
  stamp: { position: 'absolute', right: 16, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  stampT: { color: '#FFD54A', fontWeight: '700', fontSize: 15 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 18, backgroundColor: 'rgba(0,0,0,0.45)' },
  side: { width: 96, alignItems: 'center', gap: 6 },
  thumb: { width: 56, height: 56, borderRadius: 8, borderWidth: 2, borderColor: '#fff', backgroundColor: '#333' },
  small: { color: '#fff', fontSize: 13, textAlign: 'center' },
  shutter: { width: 82, height: 82, borderRadius: 41, borderWidth: 5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutterIn: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff' },
});
