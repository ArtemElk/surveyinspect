import { createContext, createElement, useCallback, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { api, setToken, setOnUnauthorized } from './api';
import { registerForPush, unregisterPush } from './push';

const KEY = 'inspekcii.session';
const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ ready: false, user: null });

  const logout = useCallback(async () => {
    await unregisterPush().catch(() => {});
    setToken(null);
    await SecureStore.deleteItemAsync(KEY).catch(() => {});
    setState({ ready: true, user: null });
  }, []);

  const save = useCallback(async ({ token, user }) => {
    setToken(token);
    await SecureStore.setItemAsync(KEY, JSON.stringify({ token, user }));
    setState({ ready: true, user });
    registerForPush().catch(() => {});
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => { logout(); });
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(KEY);
        if (raw) {
          const s = JSON.parse(raw);
          setToken(s.token);
          setState({ ready: true, user: s.user });
          // Обновить роль/ФИО с сервера; без связи остаёмся с сохранёнными
          api('/me').then((user) => { setState({ ready: true, user }); SecureStore.setItemAsync(KEY, JSON.stringify({ token: s.token, user })); }).catch(() => {});
          registerForPush().catch(() => {});
          return;
        }
      } catch {}
      setState({ ready: true, user: null });
    })();
  }, [logout]);

  const login = async (login, password) => save(await api('/auth/login', { method: 'POST', body: { login, password } }));
  const register = async (data) => save(await api('/auth/register', { method: 'POST', body: data }));
  const updateName = async (fullName) => {
    const user = await api('/me', { method: 'PATCH', body: { fullName } });
    const raw = JSON.parse((await SecureStore.getItemAsync(KEY)) || '{}');
    await SecureStore.setItemAsync(KEY, JSON.stringify({ ...raw, user }));
    setState({ ready: true, user });
  };

  return createElement(AuthCtx.Provider, { value: { ...state, login, register, logout, updateName } }, children);
}

export const useAuth = () => useContext(AuthCtx);
