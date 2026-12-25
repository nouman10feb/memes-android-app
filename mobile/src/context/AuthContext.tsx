import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import { Alert } from "react-native";
import { CONFIG } from "../config";
import type { AuthUser } from "../types";
import { deleteMyAccount, signInWithGoogleTokens } from "../services/api";

WebBrowser.maybeCompleteAuthSession();

const TOKEN_KEY = "memes_android_jwt";
const USER_KEY = "memes_android_user";

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  token: null,
  loading: true,
  signInWithGoogle: async () => {},
  signOut: async () => {},
  deleteAccount: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [request, response, promptAsync] = Google.useAuthRequest({
    clientId: CONFIG.GOOGLE_WEB_CLIENT_ID,
    webClientId: CONFIG.GOOGLE_WEB_CLIENT_ID,
    iosClientId: CONFIG.GOOGLE_IOS_CLIENT_ID,
    androidClientId: CONFIG.GOOGLE_ANDROID_CLIENT_ID,
  });

  useEffect(() => {
    (async () => {
      try {
        const [savedToken, savedUser] = await Promise.all([
          AsyncStorage.getItem(TOKEN_KEY),
          AsyncStorage.getItem(USER_KEY),
        ]);
        if (savedToken && savedUser) {
          setToken(savedToken);
          setUser(JSON.parse(savedUser) as AuthUser);
        }
      } catch {
        // Ignore corrupt storage
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (response?.type === "success") {
      const idToken = response.authentication?.idToken;
      const accessToken = response.authentication?.accessToken;
      (async () => {
        try {
          const auth = await signInWithGoogleTokens({ idToken, accessToken });
          setToken(auth.token);
          setUser(auth.user);
          await Promise.all([
            AsyncStorage.setItem(TOKEN_KEY, auth.token),
            AsyncStorage.setItem(USER_KEY, JSON.stringify(auth.user)),
          ]);
        } catch (err) {
          Alert.alert(
            "Sign-In Failed",
            err instanceof Error ? err.message : "Could not complete Google Sign-In."
          );
        }
      })();
    }
  }, [response]);

  const signInWithGoogle = useCallback(async () => {
    if (!request) {
      Alert.alert(
        "Google Sign-In Setup",
        "Add your Google OAuth Client IDs in src/config.ts first."
      );
      return;
    }
    await promptAsync();
  }, [request, promptAsync]);

  const signOut = useCallback(async () => {
    setToken(null);
    setUser(null);
    await Promise.all([
      AsyncStorage.removeItem(TOKEN_KEY),
      AsyncStorage.removeItem(USER_KEY),
    ]);
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!token) return;
    await deleteMyAccount(token);
    await signOut();
  }, [token, signOut]);

  return (
    <AuthContext.Provider
      value={{ user, token, loading, signInWithGoogle, signOut, deleteAccount }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
