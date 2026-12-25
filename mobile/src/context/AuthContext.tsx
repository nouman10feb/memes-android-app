import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as WebBrowser from "expo-web-browser";
import * as AuthSession from "expo-auth-session";
import { Alert } from "react-native";
import { CONFIG } from "../config";
import type { AuthUser } from "../types";
import { deleteMyAccount, signInWithGoogleTokens } from "../services/api";

WebBrowser.maybeCompleteAuthSession();

const TOKEN_KEY = "memes_android_jwt";
const USER_KEY = "memes_android_user";

const GOOGLE_DISCOVERY = {
  authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenEndpoint: "https://oauth2.googleapis.com/token",
};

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
  loading: false,
  signInWithGoogle: async () => {},
  signOut: async () => {},
  deleteAccount: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
        // Ignore storage read errors
      }
    })();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setLoading(true);
    try {
      const redirectUri = AuthSession.makeRedirectUri({
        scheme: "memesclips",
      });
      const request = new AuthSession.AuthRequest({
        clientId: CONFIG.GOOGLE_WEB_CLIENT_ID,
        scopes: ["openid", "profile", "email"],
        responseType: AuthSession.ResponseType.Token,
        redirectUri,
      });
      const result = await request.promptAsync(GOOGLE_DISCOVERY);
      if (result.type === "success") {
        const accessToken =
          result.authentication?.accessToken || result.params?.access_token;
        if (!accessToken) {
          throw new Error("No Google access token returned.");
        }
        const auth = await signInWithGoogleTokens({ accessToken });
        setToken(auth.token);
        setUser(auth.user);
        await Promise.all([
          AsyncStorage.setItem(TOKEN_KEY, auth.token),
          AsyncStorage.setItem(USER_KEY, JSON.stringify(auth.user)),
        ]);
      }
    } catch (err) {
      Alert.alert(
        "Sign-In Failed",
        err instanceof Error ? err.message : "Could not complete Google Sign-In."
      );
    } finally {
      setLoading(false);
    }
  }, []);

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
