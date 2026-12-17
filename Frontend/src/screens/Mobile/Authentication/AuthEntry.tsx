import { useEffect, useState } from "react";
import { View, Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import styles from "./styles/AuthEntry";
import * as SecureStore from "expo-secure-store";
import { AUTH_ROLE_KEY, AUTH_TOKEN_KEY, AUTH_REFRESH_TOKEN_KEY, FullScreenOverlay, getStoredAuthRole, clearAuthMicroCache, parseJwtPayload, getActiveApiBase, refreshMobileAuthToken, type AuthRole } from "./authShared";
import { db, clearFirebaseClientCaches } from "../../../services/firebaseClient";
import { doc, getDoc } from "firebase/firestore";
import { LoginScreen } from "./LoginScreen";
import { PasswordResetScreen } from "./PasswordResetScreen";
import { SignupScreen } from "./SignupScreen";
import { AthleteHomePage } from "../Athlete/Dashboard/AthleteHomePage";
import { CoachMainPage } from "../Coach/Dashboard/CoachMainPage";
import { clearDiscoveryMemoryCache } from "../Coach/Discovery/DiscoveryContext";
import { clearCoachesMemoryCache } from "../Athlete/Teams/Teams";
import { CacheManager } from "../../../utils/cacheManager";
import { verifyCoachApprovalRealtime, isCoachAccountApproved } from "./coachVerification";
import { useAccount } from "../../../context/AccountContext";

let NativeGoogleSignin: any = null;
try {
  NativeGoogleSignin = require("@react-native-google-signin/google-signin")?.GoogleSignin;
} catch (e) {
  // Native module not linked in current binary
}

type ScreenMode = "login" | "signup" | "reset";

async function getStoredSessionToken() {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      SecureStore.getItemAsync(AUTH_TOKEN_KEY).catch(() => null),
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), 1500);
      })
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export function AuthEntry() {
  const [screen, setScreen] = useState<ScreenMode>("login");
  const [booting, setBooting] = useState(true);
  const [activeRole, setActiveRole] = useState<AuthRole | null>(null);
  const [socialSignupData, setSocialSignupData] = useState<any | null>(null);
  const { refreshAccount, setAccount } = useAccount();

  const handleLogout = async () => {
    clearAuthMicroCache();
    clearFirebaseClientCaches();
    clearDiscoveryMemoryCache();
    clearCoachesMemoryCache();
    await CacheManager.clearAll().catch(() => null);
    setAccount(null);
    try {
      await AsyncStorage.clear();
    } catch (_) {
      try {
        const allKeys = await AsyncStorage.getAllKeys();
        if (allKeys.length > 0) {
          await AsyncStorage.multiRemove(allKeys);
        }
      } catch (__) {}
    }
    if (NativeGoogleSignin && typeof NativeGoogleSignin.signOut === "function") {
      await NativeGoogleSignin.signOut().catch(() => null);
    }
    await Promise.all([
      SecureStore.deleteItemAsync(AUTH_TOKEN_KEY).catch(() => null),
      SecureStore.deleteItemAsync(AUTH_REFRESH_TOKEN_KEY).catch(() => null),
      SecureStore.deleteItemAsync(AUTH_ROLE_KEY).catch(() => null),
    ]);
    setActiveRole(null);
    setScreen("login");
  };

  useEffect(() => {
    let mounted = true;

    (async () => {
      const startTime = Date.now();
      const [token, storedRole] = await Promise.all([
        getStoredSessionToken(),
        getStoredAuthRole(),
        getActiveApiBase().catch(() => null),
      ]);
      const elapsed = Date.now() - startTime;
      if (elapsed < 1200) {
        await new Promise((resolve) => setTimeout(resolve, 1200 - elapsed));
      }
      if (mounted) {
        if (token) {
          let activeToken = token;
          let payload = parseJwtPayload(activeToken);

          // Check expiration: If access token has expired, attempt silent token refresh
          if (payload?.exp && Date.now() / 1000 > payload.exp) {
            try {
              const freshToken = await refreshMobileAuthToken();
              activeToken = freshToken;
              payload = parseJwtPayload(freshToken);
            } catch {
              await handleLogout();
              setBooting(false);
              return;
            }
          }

          // Authoritative role from token payload first, then fallback to storedRole
          const tokenRole = payload?.role ? String(payload.role).toLowerCase() : "";
          const resolvedRole: AuthRole | null =
            tokenRole === "coach" ? "coach" : tokenRole === "athlete" ? "athlete" : (storedRole || null);

          if (resolvedRole === "coach") {
            const rawUid = payload?.uid ? String(payload.uid).replace(/^coach_/, "") : "";
            if (rawUid) {
              try {
                const realtimeCheck = await verifyCoachApprovalRealtime(rawUid);
                const tokenApproved = isCoachAccountApproved(payload);
                const payloadStatus = String(payload?.status || payload?.account_status || "").toLowerCase();
                const isDeclined =
                  realtimeCheck.status === "rejected" ||
                  realtimeCheck.status === "declined" ||
                  payloadStatus === "rejected" ||
                  payloadStatus === "declined";
                if (!realtimeCheck.isApproved && !tokenApproved && !isDeclined) {
                  await handleLogout();
                  Alert.alert(
                    "Pending Verification",
                    "Your account is currently pending System Admin verification."
                  );
                  setBooting(false);
                  return;
                }
              } catch (fErr) {
                console.warn("AuthEntry routing interceptor note:", fErr);
              }
            }
          }

          if (resolvedRole) {
            setActiveRole(resolvedRole);
          } else {
            await handleLogout();
          }
        }
        setBooting(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  if (booting) {
    return <FullScreenOverlay />;
  }

  if (activeRole === "athlete") return <AthleteHomePage onLogout={handleLogout} />;
  if (activeRole === "coach") return <CoachMainPage onLogout={handleLogout} />;

  return (
    <View style={styles.container}>
      {screen === "login" && (
        <LoginScreen
          onGoSignup={(data) => {
            setSocialSignupData(data || null);
            setScreen("signup");
          }}
          onGoReset={() => setScreen("reset")}
          onAuthenticated={async (role, loginUser) => {
            try {
              const refreshed = await refreshAccount(true);
              const lStatus = String(loginUser?.status || loginUser?.account_status || "").toLowerCase();
              if (loginUser && (lStatus === "rejected" || lStatus === "declined")) {
                setAccount((prev) => ({
                  ...(prev || refreshed || {}),
                  ...loginUser,
                  status: "rejected",
                  account_status: "Rejected",
                  rejection_reason: loginUser.rejection_reason || (prev || refreshed)?.rejection_reason || "",
                } as any));
              }
            } catch (e) {
              console.warn("Account pre-hydration notice:", e);
            }
            setActiveRole(role);
          }}
        />
      )}
      {screen === "signup" && (
        <SignupScreen
          onGoLogin={() => {
            setSocialSignupData(null);
            setScreen("login");
          }}
          initialSocialData={socialSignupData}
          onAuthenticated={async (role: AuthRole) => {
            try {
              await refreshAccount(true);
            } catch (e) {
              console.warn("Account pre-hydration notice:", e);
            }
            setActiveRole(role);
          }}
        />
      )}
      {screen === "reset" && <PasswordResetScreen onGoLogin={() => setScreen("login")} />}
    </View>
  );
}


