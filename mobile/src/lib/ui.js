import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

export const C = {
  bg: '#FFFFFF', ink: '#16181B', mute: '#5D636B', line: '#E3E5E8', card: '#F6F7F8',
  new: '#E2541C', work: '#1F4FD8', done: '#178A4C', cancel: '#8A9099', danger: '#C62828',
};

export const STATUS = {
  new: { t: 'Новая', c: C.new },
  work: { t: 'В работе', c: C.work },
  done: { t: 'Выполнена', c: C.done },
  cancel: { t: 'Отменена', c: C.cancel },
};

export function Button({ title, onPress, kind = 'primary', color, disabled, loading, style }) {
  const bg = kind === 'primary' ? color || C.ink : 'transparent';
  const fg = kind === 'primary' ? '#fff' : color || C.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, borderColor: kind === 'primary' ? bg : C.line, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnT, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, style, ...props }) {
  return (
    <View style={[s.field, style]}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput placeholderTextColor="#9AA1A9" style={[s.input, props.multiline && s.multi]} {...props} />
    </View>
  );
}

export function Stamp({ status }) {
  const st = STATUS[status] || STATUS.new;
  return <Text style={[s.stamp, { color: st.c, borderColor: st.c }]}>{st.t}</Text>;
}

export const ErrorText = ({ children }) => (children ? <Text style={s.err}>{children}</Text> : null);

const s = StyleSheet.create({
  btn: { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  btnT: { fontSize: 16, fontWeight: '600' },
  field: { marginTop: 14 },
  label: { fontSize: 15, fontWeight: '600', color: C.ink, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: C.ink, backgroundColor: C.bg },
  multi: { minHeight: 90, textAlignVertical: 'top' },
  stamp: { fontSize: 13, fontWeight: '700', borderWidth: 1.5, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1, overflow: 'hidden', alignSelf: 'flex-start' },
  err: { color: C.danger, fontSize: 14, marginTop: 10 },
});
