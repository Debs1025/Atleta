import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import styles from "./styles/AthleteProfilePage";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import { AthleteProfile, EligibleDocument } from "../Dashboard/HomeAnalyticsPage";
import { AthleteProfilePageSkeleton } from "../Dashboard/AthleteSkeletons";
import {
  WorkloadWarningModal,
  AddDocumentModal,
  CategoryPickerModal,
  LogoutConfirmModal,
  DatePickerModal,
} from "./AthleteProfileModals";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAccount } from "../../../../context/AccountContext";
import { requestAuthenticatedJson, requestMultipart, getStoredAuthToken } from "../../Authentication/authShared";
import { getSportsOfflineFirst, db, storage } from "../../../../services/firebaseClient";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { buildPastTeamCardModel, isPastTeamSameSport } from "../../../../utils/pastTeamStats";

export interface DailySessionLog {
  date: string; // "YYYY-MM-DD"
  duration_minutes: number;
  srpe: number; // Scale 1 - 10
}

export interface WorkloadAnalyticsData {
  acute_load_7day_avg: number;
  chronic_load_28day_avg: number;
  weekly_logs: DailySessionLog[];
}

export interface AthleteProfilePageProps {
  profile: AthleteProfile;
  onUpdateProfile: (updatedProfile: AthleteProfile) => void;
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<void> | void;
  onLogout?: () => void;
  loading?: boolean;
  categoriesList?: Array<AthleteProfile["category"]>;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

const DEFAULT_CATEGORIES: Array<AthleteProfile["category"]> = [
  "BASKETBALL",
  "SWIMMING",
  "TRACK AND FIELD",
];

const DEFAULT_WORKLOAD_DATA: WorkloadAnalyticsData = {
  acute_load_7day_avg: 0,
  chronic_load_28day_avg: 0,
  weekly_logs: [],
};

const MONTH_NAMES = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
];

const DAYS_OF_WEEK = ["S", "M", "T", "W", "T", "F", "S"];
const YEARS_LIST = Array.from({ length: 57 }, (_, i) => 1970 + i);

const REQUIRED_DOCUMENT_SLOTS: Array<{
  id: string;
  title: string;
  category: EligibleDocument["category"];
}> = [
  { id: "doc_psa", title: "PSA Birth Certificate", category: "BIRTH_CERTIFICATE" },
  { id: "doc_residency", title: "Proof of Residency", category: "OTHER" },
  { id: "doc_medical", title: "Medical Clearance", category: "MEDICAL_CLEARANCE" },
  { id: "doc_school_id", title: "Valid School / Student ID", category: "SCHOOL_ID" },
];

function normalizeDocuments(input: any): EligibleDocument[] {
  const existingList: EligibleDocument[] = [];

  if (Array.isArray(input)) {
    input.forEach((item: any, idx: number) => {
      if (!item) return;
      existingList.push({
        id: item.id || `doc_${idx}`,
        title: item.title || item.name || "Uploaded Document",
        category: item.category || "OTHER",
        fileName: item.name || item.fileName || item.file_name,
        fileUri: item.url || item.fileUri || item.uri,
        status: String(item.status || "PENDING").toUpperCase() as any,
        uploadedAt: item.uploaded_at || item.uploadedAt,
      });
    });
  } else if (input && typeof input === "object") {
    Object.keys(input).forEach((key) => {
      const item = input[key];
      if (!item) return;
      existingList.push({
        id: item.id || `doc_${key}`,
        title: item.title || (key === "psa_birth_certificate" ? "PSA Birth Certificate" : key === "proof_of_residency" ? "Proof of Residency" : String(key).replace(/_/g, " ").toUpperCase()),
        category: item.category || (key === "psa_birth_certificate" ? "BIRTH_CERTIFICATE" : "OTHER"),
        fileName: item.name || item.fileName || item.file_name,
        fileUri: item.url || item.fileUri || item.uri,
        status: String(item.status || "PENDING").toUpperCase() as any,
        uploadedAt: item.uploaded_at || item.uploadedAt,
      });
    });
  }

  // Merge with REQUIRED_DOCUMENT_SLOTS so all required options always remain visible
  const result: EligibleDocument[] = [];

  REQUIRED_DOCUMENT_SLOTS.forEach((slot) => {
    const matched = existingList.find(
      (doc) =>
        doc.id === slot.id ||
        doc.category === slot.category ||
        doc.title.toLowerCase().includes(slot.title.toLowerCase()) ||
        slot.title.toLowerCase().includes(doc.title.toLowerCase())
    );

    if (matched) {
      result.push({
        ...slot,
        ...matched,
        id: matched.id || slot.id,
        title: matched.title || slot.title,
      });
    } else {
      result.push({
        id: slot.id,
        title: slot.title,
        category: slot.category,
        status: "PENDING",
      });
    }
  });

  // Append any extra custom uploaded documents
  existingList.forEach((doc) => {
    const alreadyInResult = result.some((r) => r.id === doc.id || (doc.fileName && r.fileName === doc.fileName));
    if (!alreadyInResult) {
      result.push(doc);
    }
  });

  return result;
}

export function AthleteProfilePage({
  profile,
  onUpdateProfile,
  onChangePassword,
  onLogout,
  loading = false,
  categoriesList = DEFAULT_CATEGORIES,
  onRefresh,
  isRefreshing,
}: AthleteProfilePageProps) {
  const { account, updateAccount } = useAccount();

  // Edit Mode state
  const [isEditing, setIsEditing] = useState(false);

  // Profile form local state
  const resolvedInitialFirst = profile.first_name || account?.first_name || "";
  const resolvedInitialLast = profile.last_name || account?.last_name || "";
  const initialFullName = `${resolvedInitialFirst} ${resolvedInitialLast}`.trim() || profile.full_name || account?.full_name || "";
  const [fullName, setFullName] = useState(initialFullName);
  const [firstName, setFirstName] = useState(resolvedInitialFirst);
  const [lastName, setLastName] = useState(resolvedInitialLast);
  const [birthdate, setBirthdate] = useState(profile.birthdate || account?.birthdate || "");
  const [gender, setGender] = useState(profile.gender || account?.gender || "");
  const [province, setProvince] = useState((profile.province || account?.province || "").replace(/,\s*PH(ILIPPINES)?$/i, "").trim());
  const [category, setCategory] = useState<AthleteProfile["category"]>(profile.category || (account?.category as any) || "BASKETBALL");
  const [selectedSports, setSelectedSports] = useState<string[]>(() => {
    const initial = Array.isArray(profile.sports) && profile.sports.length > 0
      ? profile.sports
      : Array.isArray(account?.sports) && account.sports.length > 0
        ? account.sports
        : [profile.category || (account?.category as any) || "BASKETBALL"];
    return Array.from(new Set(initial.map((s) => String(s || "").toUpperCase().trim()).filter(Boolean)));
  });

  const toggleAdditionalSport = (sportName: string) => {
    const norm = String(sportName || "").toUpperCase().trim();
    if (!norm) return;
    if (!isEditing) setIsEditing(true);
    setSelectedSports((prev) => {
      const primaryNorm = String(category || "").toUpperCase().trim();
      const exists = prev.some((s) => s.toUpperCase().trim() === norm);
      if (exists) {
        // Keep primary sport always selected
        if (norm === primaryNorm || prev.length <= 1) return prev;
        return prev.filter((s) => s.toUpperCase().trim() !== norm);
      }
      return Array.from(new Set([...prev, norm]));
    });
  };
  const [contactNumber, setContactNumber] = useState(profile.contact_number || (profile as any).phone || account?.contact_number || account?.phoneNumber || "");
  const [contactNumberError, setContactNumberError] = useState("");
  const activeTeamId = (profile as any)?.team_id || (profile as any)?.current_affiliation?.team_id || (profile as any)?.teamId || null;
  const [hasActiveTeam, setHasActiveTeam] = useState<boolean>(Boolean(activeTeamId));

  React.useEffect(() => {
    const currentTeam = (profile as any)?.team_id || (profile as any)?.current_affiliation?.team_id;
    if (currentTeam) {
      setHasActiveTeam(true);
      return;
    }
    const cleanId = (profile as any)?.athlete_id || (profile as any)?.user_id || (profile as any)?.id;
    if (cleanId) {
      requestAuthenticatedJson("/athletes/team")
        .then((res: any) => {
          if (res && (res.team_id || res.team?.team_id)) {
            setHasActiveTeam(true);
          }
        })
        .catch(() => {});
    }
  }, [profile]);

  const [dynamicCategories, setDynamicCategories] = useState<string[]>(
    categoriesList && categoriesList.length > 0 ? categoriesList : (DEFAULT_CATEGORIES as string[])
  );

  React.useEffect(() => {
    let isMounted = true;
    getSportsOfflineFirst()
      .then((sports: any[]) => {
        if (!isMounted || !Array.isArray(sports) || sports.length === 0) return;
        const seen = new Set<string>();
        const mapped: string[] = [];
        sports.forEach((s: any) => {
          const raw = String(s.sport_name || s.name || s.id || "").trim();
          if (!raw) return;
          const upper = raw.toUpperCase().replace(/&/g, "AND").replace(/\s+/g, " ");
          if (seen.has(upper)) return;
          seen.add(upper);
          mapped.push(upper);
        });
        if (profile.category) {
          const pNorm = profile.category.toUpperCase().replace(/&/g, "AND").replace(/\s+/g, " ");
          if (!seen.has(pNorm)) {
            seen.add(pNorm);
            mapped.push(pNorm);
          }
        }
        if (mapped.length > 0) {
          setDynamicCategories(mapped);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [profile.category]);

  const [heightCm, setHeightCm] = useState(profile.height_cm);
  const [weightKg, setWeightKg] = useState(profile.weight_kg);
  const [wingspanCm, setWingspanCm] = useState(profile.wingspan_cm);
  const [avatarUri, setAvatarUri] = useState<string | undefined>(profile.avatar_url || (profile as any).avatar_uri);

  // Eligible documents state
  const [documents, setDocuments] = useState<EligibleDocument[]>(
    normalizeDocuments(profile.eligible_documents || (profile as any).documents)
  );

  React.useEffect(() => {
    if (isEditing) return;
    const effFirst = profile.first_name || account?.first_name || "";
    const effLast = profile.last_name || account?.last_name || "";
    const effBirthdate = profile.birthdate || account?.birthdate || "";
    const effGender = profile.gender || account?.gender || "";
    const effProvince = (profile.province || account?.province || "").replace(/,\s*PH(ILIPPINES)?$/i, "").trim();
    const effCategory = profile.category || (account?.category as any) || "BASKETBALL";
    const effContact = profile.contact_number || (profile as any).phone || account?.contact_number || account?.phoneNumber || "";
    const effHeight = profile.height_cm ?? account?.height_cm ?? 0;
    const effWeight = profile.weight_kg ?? account?.weight_kg ?? 0;
    const effWingspan = profile.wingspan_cm ?? account?.wingspan_cm ?? 0;
    const effAvatar = profile.avatar_url || (profile as any).avatar_uri || account?.avatar_url || "";

    setFirstName(effFirst);
    setLastName(effLast);
    setBirthdate(effBirthdate);
    setGender(effGender);
    setProvince(effProvince);
    if (effCategory) setCategory(effCategory);
    setContactNumber(effContact);
    setContactNumberError("");
    setHeightCm(effHeight);
    setWeightKg(effWeight);
    setWingspanCm(effWingspan);
    setAvatarUri(effAvatar);

    const norm = normalizeDocuments(profile.eligible_documents || (profile as any).documents || account?.eligible_documents);
    const hasUploadedInProfile = norm.some((d) => d.status === "UPLOADED" || d.fileUri);
    if (hasUploadedInProfile) {
      setDocuments(norm);
    } else {
      const athleteUid = profile.athlete_id || (profile as any).user_id || (profile as any).id || account?.uid;
      const cleanId = athleteUid ? String(athleteUid).replace(/^ath_/, "") : "";
      AsyncStorage.getItem(`atleta_offline_eligible_docs_${cleanId}`)
        .then((cachedStr) => {
          if (cachedStr) {
            const parsed = JSON.parse(cachedStr);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setDocuments(normalizeDocuments(parsed));
              return;
            }
          }
          setDocuments(norm);
        })
        .catch(() => setDocuments(norm));
    }
  }, [profile, isEditing, account]);

  // UI state
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [docsDrawerOpen, setDocsDrawerOpen] = useState(false);
  const [pastTeamsDrawerOpen, setPastTeamsDrawerOpen] = useState(true);
  const [pastTeamsList, setPastTeamsList] = useState<any[]>(
    Array.isArray(profile.past_teams) ? profile.past_teams : []
  );

  React.useEffect(() => {
    if (Array.isArray(profile.past_teams)) {
      setPastTeamsList(profile.past_teams);
    }
  }, [profile.past_teams]);

  React.useEffect(() => {
    // Zero-quota optimization: reuse profile.past_teams from parent if available, only fetch if empty or user explicitly pulled to refresh
    if (isRefreshing || !Array.isArray(profile.past_teams) || profile.past_teams.length === 0) {
      requestAuthenticatedJson("/athletes/past-teams")
        .then((res: any) => {
          if (res && Array.isArray(res.past_teams)) {
            setPastTeamsList(res.past_teams);
          }
        })
        .catch(() => {});
    }
  }, [isRefreshing]);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Add Document 
  const [showAddDocModal, setShowAddDocModal] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newDocAsset, setNewDocAsset] = useState<{ name: string; uri: string } | null>(null);
  const [addDocError, setAddDocError] = useState("");
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isSavingNewDoc, setIsSavingNewDoc] = useState<boolean>(false);

  // Password change
  const [passwordDrawerOpen, setPasswordDrawerOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccessMsg, setPasswordSuccessMsg] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Logout
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // Calendar Birthdate Picker modal state
  const [showDatePickerModal, setShowDatePickerModal] = useState(false);
  const [pickerYear, setPickerYear] = useState(2004);
  const [pickerMonth, setPickerMonth] = useState(9);
  const [calendarMode, setCalendarMode] = useState<"DAYS" | "MONTHS" | "YEARS">("DAYS");

  // Workload Analytics State
  const [workloadData, setWorkloadData] = useState<WorkloadAnalyticsData>(
    (profile as any).workload_analytics || DEFAULT_WORKLOAD_DATA
  );
  const [workloadDrawerOpen, setWorkloadDrawerOpen] = useState(true);

  // Target Weekly Workload assigned by coach
  const [targetWeeklyWorkload, setTargetWeeklyWorkload] = useState<number | null>(() => {
    const fromProfile =
      (profile as any)?.workload_target?.target_7day_effort_pts ??
      (profile as any)?.workload_analytics?.target_7day_effort_pts ??
      (profile as any)?.workload?.target_7day_effort_pts ??
      (profile as any)?.target_weekly_workload;
    return fromProfile !== undefined && fromProfile !== null ? Number(fromProfile) : null;
  });

  // Interactive Daily Workout Log State
  const [logDuration, setLogDuration] = useState("60");
  const [logHardness, setLogHardness] = useState(7);
  const [logSuccessToast, setLogSuccessToast] = useState("");
  const [showWarningModal, setShowWarningModal] = useState(false);

  // Sync / fetch coach-provided workload logs and target for the athlete
  React.useEffect(() => {
    if ((profile as any).workload_analytics) {
      setWorkloadData((profile as any).workload_analytics);
    } else {
      setWorkloadData(DEFAULT_WORKLOAD_DATA);
    }

    const rawId = (profile as any)?.athlete_id || (profile as any)?.user_id || (profile as any)?.id;
    if (!rawId) return;
    const cleanId = String(rawId).replace(/^ath_/, "");
    const possibleDocIds = [cleanId, `ath_${cleanId}`];

    // Fetch live target directly from Firestore Athlete_Profiles
    Promise.all(possibleDocIds.map((id) => getDoc(doc(db, "Athlete_Profiles", id)).catch(() => null)))
      .then((snaps) => {
        for (const snap of snaps) {
          if (snap && snap.exists()) {
            const data = snap.data();
            const targetVal =
              data?.workload_target?.target_7day_effort_pts ??
              data?.workload_analytics?.target_7day_effort_pts ??
              data?.workload?.target_7day_effort_pts ??
              data?.target_weekly_workload;
            if (targetVal !== undefined && targetVal !== null) {
              setTargetWeeklyWorkload(Number(targetVal));
              return;
            }
          }
        }
      })
      .catch(() => {});

    // Also fetch via API endpoint /athletes/workload
    requestAuthenticatedJson("/athletes/workload")
      .then((res: any) => {
        const targetVal =
          res?.workload_target?.target_7day_effort_pts ??
          res?.target_7day_effort_pts ??
          res?.workload_analytics?.target_7day_effort_pts;
        if (targetVal !== undefined && targetVal !== null) {
          setTargetWeeklyWorkload(Number(targetVal));
        }
      })
      .catch(() => {});
  }, [profile]);

  if (loading) {
    return <ProfileSkeletonLoader />;
  }

  // Calculate BMI & Ape Index dynamically using mathematical formulas:
  // BMI = weight_kg / (height_cm / 100)^2
  // Ape Index = wingspan_cm / height_cm
  const heightM = heightCm > 0 ? heightCm / 100 : 0;
  const bmiVal = heightM > 0 && weightKg > 0 ? weightKg / (heightM * heightM) : 0;
  const bmi = bmiVal > 0 && !isNaN(bmiVal) ? bmiVal.toFixed(1) : "0.0";

  const apeRatioVal = heightCm > 0 && wingspanCm > 0 ? wingspanCm / heightCm : 0;
  const apeIndex = apeRatioVal > 0 && !isNaN(apeRatioVal) ? apeRatioVal.toFixed(2) : "0.00";
  const apeDiff = heightCm > 0 && wingspanCm > 0 ? wingspanCm - heightCm : 0;

  // Dynamic Client-side Formulas for Workload Indicators:
  // Session Load (Arbitrary Units AU) = duration_minutes * sRPE (scale 1-10)
  // Acute Load = Total 7-day session load sum
  const logsList = workloadData?.weekly_logs || [];
  const acuteLoadSum = logsList.reduce(
    (acc, log) => acc + (log?.duration_minutes || 0) * (log?.srpe || 0),
    0
  );
  const chronicLoad = workloadData?.chronic_load_28day_avg || 380;
  // ACWR (Acute:Chronic Workload Ratio) = Acute Load / Chronic Load
  const acwrRatio = chronicLoad > 0 ? acuteLoadSum / chronicLoad : 1.0;

  // Workout Routine Score (Monotony) & Total Body Stress (Strain)
  const dailyLoads = logsList.map((l) => (l?.duration_minutes || 0) * (l?.srpe || 0));
  const meanDailyLoad = dailyLoads.reduce((a, b) => a + b, 0) / (dailyLoads.length || 1);
  const variance = dailyLoads.reduce((sq, n) => sq + Math.pow(n - meanDailyLoad, 2), 0) / (dailyLoads.length || 1);
  const stdDevLoad = Math.sqrt(variance);
  const routineScore = stdDevLoad > 0 ? Number((meanDailyLoad / stdDevLoad).toFixed(2)) : 1.25;
  const totalBodyStress = Math.round(acuteLoadSum * routineScore);

  // Latest workout score
  const latestLog = logsList.find((l) => l && l.duration_minutes > 0) || logsList[0];
  const latestWorkoutScore = (latestLog?.duration_minutes || 0) * (latestLog?.srpe || 0);

  // API Request: log daily workout session (POST /api/athlete/workload/log)
  const handleLogWorkout = () => {
    const duration = parseInt(logDuration, 10);
    if (isNaN(duration) || duration <= 0) {
      return;
    }

    const todayStr = new Date().toISOString().split("T")[0].slice(5);
    const updatedLogs = [...logsList];
    const existingIndex = updatedLogs.findIndex((l) => l && (l.date === todayStr || l.date === "TODAY"));

    if (existingIndex !== -1) {
      updatedLogs[existingIndex] = {
        ...updatedLogs[existingIndex],
        duration_minutes: (updatedLogs[existingIndex].duration_minutes || 0) + duration,
        srpe: Math.max(updatedLogs[existingIndex].srpe || 0, logHardness),
      };
    } else {
      updatedLogs.push({ date: todayStr, duration_minutes: duration, srpe: logHardness });
    }

    setWorkloadData({
      ...workloadData,
      weekly_logs: updatedLogs,
    });

    // API Request: persist workload session (POST /api/v1/athletes/workload)
    const targetAthleteId = profile.athlete_id || (profile as any).user_id;
    requestAuthenticatedJson("/athletes/workload", "POST", {
      athlete_id: targetAthleteId,
      session_duration_mins: duration,
      srpe_score: logHardness,
      entry_date: new Date().toISOString().split("T")[0],
    }).catch(() => null);

    setLogSuccessToast(`Logged ${duration} mins | Intensity ${logHardness}/10!`);
    setTimeout(() => setLogSuccessToast(""), 3000);

    const nextAcute = updatedLogs.reduce((acc, log) => acc + log.duration_minutes * log.srpe, 0);
    const nextRatio = chronicLoad > 0 ? nextAcute / chronicLoad : 1.0;
    if (nextRatio > 1.5 || routineScore > 2.0) {
      setShowWarningModal(true);
    }
  };

  // Workload Risk Zone Status
  let acwrStatus = "OPTIMAL ZONE";
  let statusBadgeBg = "#064E3B";
  let statusBadgeColor = "#34D399";
  let acwrDesc = "Optimal training load — progressive fitness gains with minimal injury risk.";

  if (acwrRatio < 0.8) {
    acwrStatus = "UNDERLOAD";
    statusBadgeBg = "#451A03";
    statusBadgeColor = "#FBBF24";
    acwrDesc = "Underload zone — potential fitness loss or detraining risk.";
  } else if (acwrRatio > 1.5) {
    acwrStatus = "POOR PERFORMANCE";
    statusBadgeBg = "#450A0A";
    statusBadgeColor = "#F87171";
    acwrDesc = "High fatigue & workload spike detected — increased risk of poor performance.";
  } else if (acwrRatio > 1.3) {
    acwrStatus = "HIGH LOAD";
    statusBadgeBg = "#431407";
    statusBadgeColor = "#FB923C";
    acwrDesc = "Elevated workload — monitor athlete fatigue and recovery closely.";
  }

  // Handler to pick/upload avatar image
  const handlePickAvatarImage = async () => {
    try {
      try {
        await ImagePicker.requestMediaLibraryPermissionsAsync().catch(() => null);
      } catch {}

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const pickedAsset = result.assets[0];

        // Compress and resize to 300x300 square using ImageManipulator (~30KB clean payload)
        const manipResult = await ImageManipulator.manipulateAsync(
          pickedAsset.uri,
          [{ resize: { width: 300, height: 300 } }],
          { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true }
        );

        const finalDataUri = `data:image/jpeg;base64,${manipResult.base64}`;
        setAvatarUri(finalDataUri);

        const updated: AthleteProfile = {
          ...profile,
          avatar_url: finalDataUri,
          profile_image: finalDataUri,
        };
        onUpdateProfile(updated);

        // Upload to users/avatar endpoint & sync Firestore
        try {
          const res: any = await requestAuthenticatedJson("/users/avatar", "POST", {
            avatar_url: finalDataUri,
          }).catch(async () => {
            const formData = new FormData();
            formData.append("avatar_url", finalDataUri);
            return await requestMultipart("/athletes/profile", formData);
          });

          if (res?.avatar_url || res?.athlete?.avatar_url) {
            const serverUrl = res?.avatar_url || res?.athlete?.avatar_url;
            setAvatarUri(serverUrl);
            onUpdateProfile({
              ...updated,
              avatar_url: serverUrl,
              profile_image: serverUrl,
            });
          }
        } catch (syncErr) {
          console.warn("Avatar sync note:", syncErr);
        }

        // Also persist to Athlete_Profiles document in Firestore
        const athleteUid = profile.athlete_id || (profile as any).user_id;
        if (athleteUid) {
          const cleanId = String(athleteUid).replace(/^ath_/, "");
          const canonicalId = String(athleteUid).startsWith("ath_") ? athleteUid : `ath_${cleanId}`;
          const avatarPayload = {
            avatar_url: finalDataUri,
            profile_image: finalDataUri,
            updated_at: new Date().toISOString(),
          };
          await Promise.all([
            setDoc(doc(db, "Athlete_Profiles", canonicalId), avatarPayload, { merge: true }).catch(() => null),
            setDoc(doc(db, "Athlete_Profiles", cleanId), avatarPayload, { merge: true }).catch(() => null),
            setDoc(doc(db, "Users", cleanId), avatarPayload, { merge: true }).catch(() => null),
          ]);
        }
      }
    } catch (error) {
      console.log("Error picking avatar image:", error);
    }
  };

  // Helper to strip undefined values so Firestore setDoc never rejects them
  const sanitizeForFirestore = (val: any): any => {
    if (val === undefined || val === null) return null;
    if (Array.isArray(val)) {
      return val.map(sanitizeForFirestore).filter((v) => v !== undefined);
    }
    if (typeof val === "object" && !(val instanceof Date)) {
      const res: Record<string, any> = {};
      for (const [k, v] of Object.entries(val)) {
        if (v !== undefined) {
          const cleaned = sanitizeForFirestore(v);
          if (cleaned !== undefined) {
            res[k] = cleaned;
          }
        }
      }
      return res;
    }
    return val;
  };

  // Helper to persist documents across Firestore and parent state
  const syncDocumentsToStorage = async (updatedDocs: EligibleDocument[]) => {
    try {
      let athleteUid = profile.athlete_id || (profile as any).user_id || (profile as any).id;
      if (!athleteUid || athleteUid === "ath_me") {
        try {
          const token = await getStoredAuthToken();
          if (token && token.includes(".")) {
            const base64Url = token.split(".")[1];
            const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
            const decoded = typeof atob === "function" ? atob(base64) : ((globalThis as any).Buffer ? (globalThis as any).Buffer.from(base64, "base64").toString("utf-8") : "");
            const payload = JSON.parse(decoded);
            athleteUid = payload.uid || payload.user_id || payload.sub || "";
          }
        } catch (_) {}
      }

      if (athleteUid) {
        const cleanId = String(athleteUid).replace(/^ath_/, "");
        const canonicalId = String(athleteUid).startsWith("ath_") ? athleteUid : `ath_${cleanId}`;
        const docPayload = sanitizeForFirestore({
          eligible_documents: updatedDocs,
          documents: updatedDocs,
          updated_at: new Date().toISOString(),
        });

        // 1. Direct AsyncStorage cache for instant retrieval on refresh
        await Promise.all([
          AsyncStorage.setItem(`atleta_offline_eligible_docs_${cleanId}`, JSON.stringify(updatedDocs)).catch(() => null),
          AsyncStorage.setItem(`atleta_offline_eligible_docs_${canonicalId}`, JSON.stringify(updatedDocs)).catch(() => null),
          AsyncStorage.setItem("atleta_offline_eligible_docs_me", JSON.stringify(updatedDocs)).catch(() => null),
        ]);

        // 2. Direct Firestore writes
        try {
          await Promise.all([
            setDoc(doc(db, "Athlete_Profiles", canonicalId), docPayload, { merge: true }).catch(() => null),
            setDoc(doc(db, "Athlete_Profiles", cleanId), docPayload, { merge: true }).catch(() => null),
            setDoc(doc(db, "Users", cleanId), sanitizeForFirestore({ eligible_documents: updatedDocs, updated_at: new Date().toISOString() }), { merge: true }).catch(() => null),
          ]);
        } catch (fErr) {
          console.warn("syncDocumentsToStorage setDoc notice:", fErr);
        }
      }
    } catch (_) {}
  };

  // Client-side image compression to reduce payload sizes and ensure instant uploads
  const compressImageIfNeeded = async (
    uri: string,
    mimeType?: string
  ): Promise<{ uri: string; mime: string }> => {
    const isPdf = uri.toLowerCase().endsWith(".pdf") || mimeType?.includes("pdf");
    if (isPdf) {
      return { uri, mime: "application/pdf" };
    }

    try {
      // Compress with hardware acceleration to max width 1200px at 0.72 quality (~150KB-250KB clean payload)
      const manip = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: 1200 } }],
        { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG }
      );
      return { uri: manip.uri, mime: "image/jpeg" };
    } catch (e) {
      console.warn("Client compression fallback:", e);
      return { uri, mime: mimeType || "image/jpeg" };
    }
  };

  // Helper to reliably convert file URI to uploadable Blob without blocking UI thread
  const convertUriToBlobOrBytes = async (uri: string): Promise<Blob> => {
    try {
      const res = await fetch(uri);
      const blob = await res.blob();
      if (blob && (blob.size > 0 || (blob as any)._data)) {
        return blob;
      }
    } catch (_) {}

    return new Promise<Blob>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.onload = () => resolve(xhr.response);
      xhr.onerror = () => reject(new TypeError("Blob conversion failed"));
      xhr.responseType = "blob";
      xhr.open("GET", uri, true);
      xhr.send(null);
    });
  };

  // Handler to replace/upload existing document file
  // API Request: upload document (POST /api/v1/athletes/documents/upload)
  const handlePickDocument = async (docId: string) => {
    try {
      setUploadingDocId(docId);
      setUploadProgress(15);
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*", "*/*"],
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const isPdf = asset.name?.toLowerCase().endsWith(".pdf") || asset.mimeType?.includes("pdf");
        const rawMime = asset.mimeType || (isPdf ? "application/pdf" : "image/jpeg");

        // Compress image on client-side before upload to reduce payload sizes drastically
        setUploadProgress(30);
        const compressed = await compressImageIfNeeded(asset.uri, rawMime);
        const uploadUri = compressed.uri;
        const uploadMime = compressed.mime;

        let docType = "psa_birth_certificate";
        const targetDoc = documents.find((d) => d.id === docId);
        if (targetDoc) {
          if (targetDoc.category === "BIRTH_CERTIFICATE" || targetDoc.title.toLowerCase().includes("psa") || targetDoc.title.toLowerCase().includes("birth")) {
            docType = "psa_birth_certificate";
          } else if (targetDoc.title.toLowerCase().includes("residency") || targetDoc.title.toLowerCase().includes("proof")) {
            docType = "proof_of_residency";
          } else if (targetDoc.category === "MEDICAL_CLEARANCE" || targetDoc.title.toLowerCase().includes("medical")) {
            docType = "medical_clearance";
          } else if (targetDoc.category === "SCHOOL_ID" || targetDoc.title.toLowerCase().includes("school") || targetDoc.title.toLowerCase().includes("id")) {
            docType = "school_id";
          } else {
            docType = targetDoc.title.toLowerCase().replace(/[^a-z0-9]+/g, "_");
          }
        }

        let persistentUri = uploadUri;
        try {
          const athleteUid = profile.athlete_id || (profile as any).user_id || "athlete";
          const cleanId = String(athleteUid).replace(/^ath_/, "");
          const fileData = await convertUriToBlobOrBytes(uploadUri);
          const fileExt = isPdf ? "pdf" : "jpg";
          const safeName = (asset.name || `${docType}.${fileExt}`).replace(/[^a-zA-Z0-9._-]/g, "_");
          const storagePath = `documents/${cleanId}/${Date.now()}_${safeName}`;
          const storageRef = ref(storage, storagePath);

          // Accurate progress tracking on client-side upload pipeline
          const uploadTask = uploadBytesResumable(storageRef, fileData as any, { contentType: uploadMime });
          uploadTask.on(
            "state_changed",
            (snapshot) => {
              if (snapshot.totalBytes > 0) {
                const pct = 30 + Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 60);
                setUploadProgress(Math.min(pct, 95));
              }
            },
            (err) => console.warn("Storage upload progress note:", err)
          );

          // Enforce 15s timeout guard so upload promise resolves quickly without hanging indefinitely
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Storage upload timed out")), 15000)
          );

          await Promise.race([uploadTask, timeoutPromise]);
          const dlUrl = await getDownloadURL(storageRef).catch(() => null);
          if (dlUrl) persistentUri = dlUrl;
          setUploadProgress(100);
        } catch (storageErr) {
          console.warn("Storage upload notice (falling back to local/cached URI):", storageErr);
        }

        const updatedDocs = (documents || []).map((doc) =>
          doc.id === docId
            ? {
                ...doc,
                fileName: asset.name,
                fileUri: persistentUri,
                status: "UPLOADED" as const,
                uploadedAt: new Date().toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                }).toUpperCase(),
              }
            : doc
        );
        setDocuments(updatedDocs);
        onUpdateProfile({ ...profile, eligible_documents: updatedDocs });
        await syncDocumentsToStorage(updatedDocs);

        // Upload lightweight compressed payload to backend asynchronously
        if (uploadUri) {
          const formData = new FormData();
          formData.append("document", {
            uri: uploadUri,
            name: asset.name ? (isPdf ? asset.name : asset.name.replace(/\.[^.]+$/, ".jpg")) : (isPdf ? "document.pdf" : "document.jpg"),
            type: uploadMime,
          } as any);
          formData.append("doc_type", docType);
          formData.append("document_type", docType.toUpperCase());
          requestMultipart("/athletes/documents", formData).catch(() => null);
        }

        Alert.alert(
          "Upload Successful",
          `"${asset.name}" has been uploaded and attached to ${targetDoc?.title || "your eligible documents"}.`
        );
      }
    } catch (error) {
      console.log("Error picking document:", error);
      Alert.alert("Upload Error", "Could not complete document upload. Please try again.");
    } finally {
      setUploadingDocId(null);
      setUploadProgress(0);
    }
  };

  // Handler to pick file inside Add Document
  const handlePickModalDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*", "*/*"],
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setNewDocAsset({ name: asset.name, uri: asset.uri });
        setAddDocError("");
      }
    } catch (error) {
      console.log("Error picking modal document:", error);
    }
  };

  // Handler to save new document 
  // API Request: save new document record (POST /api/v1/athletes/documents)
  const handleSaveNewDocument = async () => {
    if (!newDocTitle.trim()) {
      setAddDocError("Please enter a document name.");
      return;
    }

    const isDuplicate = documents.some(
      (d) =>
        d.title.trim().toLowerCase() === newDocTitle.trim().toLowerCase() ||
        (newDocAsset && d.fileName && d.fileName.toLowerCase() === newDocAsset.name.toLowerCase())
    );

    if (isDuplicate) {
      setAddDocError("A document with this name or file has already been added.");
      return;
    }

    try {
      setIsSavingNewDoc(true);
      setUploadProgress(15);

      const isPdf = newDocAsset?.name?.toLowerCase().endsWith(".pdf");
      const rawMime = isPdf ? "application/pdf" : "image/jpeg";

      let persistentUri = newDocAsset?.uri;
      let uploadUri = newDocAsset?.uri;
      let uploadMime = rawMime;

      if (newDocAsset?.uri) {
        setUploadProgress(30);
        // Client-side image compression
        const compressed = await compressImageIfNeeded(newDocAsset.uri, rawMime);
        uploadUri = compressed.uri;
        uploadMime = compressed.mime;

        try {
          const athleteUid = profile.athlete_id || (profile as any).user_id || "athlete";
          const cleanId = String(athleteUid).replace(/^ath_/, "");
          const fileData = await convertUriToBlobOrBytes(uploadUri);
          const fileExt = isPdf ? "pdf" : "jpg";
          const cleanType = newDocTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
          const safeName = (newDocAsset.name || `${cleanType}.${fileExt}`).replace(/[^a-zA-Z0-9._-]/g, "_");
          const storagePath = `documents/${cleanId}/${Date.now()}_${safeName}`;
          const storageRef = ref(storage, storagePath);

          // Upload with progress tracking
          const uploadTask = uploadBytesResumable(storageRef, fileData as any, { contentType: uploadMime });
          uploadTask.on(
            "state_changed",
            (snapshot) => {
              if (snapshot.totalBytes > 0) {
                const pct = 30 + Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 60);
                setUploadProgress(Math.min(pct, 95));
              }
            },
            (err) => console.warn("Modal storage upload progress note:", err)
          );

          // 15s timeout guard
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Storage upload timed out")), 15000)
          );

          await Promise.race([uploadTask, timeoutPromise]);
          const dlUrl = await getDownloadURL(storageRef).catch(() => null);
          if (dlUrl) persistentUri = dlUrl;
          setUploadProgress(100);
        } catch (storageErr) {
          console.warn("Modal storage upload notice:", storageErr);
        }
      }

      const newDoc: EligibleDocument = {
        id: `doc_${Date.now()}`,
        title: newDocTitle.trim(),
        category: "OTHER",
        fileName: newDocAsset?.name,
        fileUri: persistentUri,
        status: newDocAsset ? "UPLOADED" : "PENDING",
        uploadedAt: newDocAsset
          ? new Date().toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          }).toUpperCase()
          : undefined,
      };

      const updated = [...documents, newDoc];
      setDocuments(updated);
      onUpdateProfile({ ...profile, eligible_documents: updated });
      await syncDocumentsToStorage(updated);

      if (uploadUri) {
        const formData = new FormData();
        formData.append("document", {
          uri: uploadUri,
          name: newDocAsset?.name ? (isPdf ? newDocAsset.name : newDocAsset.name.replace(/\.[^.]+$/, ".jpg")) : (isPdf ? "document.pdf" : "document.jpg"),
          type: uploadMime,
        } as any);
        const cleanType = newDocTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
        formData.append("doc_type", cleanType);
        formData.append("document_type", cleanType.toUpperCase());
        requestMultipart("/athletes/documents", formData).catch(() => null);
      }

      setNewDocTitle("");
      setNewDocAsset(null);
      setAddDocError("");
      setShowAddDocModal(false);

      Alert.alert(
        "Document Added",
        `"${newDoc.title}" has been successfully added to your eligible documents list.`
      );
    } catch (err: any) {
      console.warn("handleSaveNewDocument error:", err);
      Alert.alert("Upload Notice", "Document saved to profile. Background sync in progress.");
    } finally {
      setIsSavingNewDoc(false);
      setUploadProgress(0);
    }
  };

  const openCalendar = () => {
    const parts = (birthdate || "").split("-");
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      if (!isNaN(y) && y >= 1950 && y <= 2030) setPickerYear(y);
      if (!isNaN(m) && m >= 0 && m <= 11) setPickerMonth(m);
    }
    setCalendarMode("DAYS");
    if (!isEditing) setIsEditing(true);
    setShowDatePickerModal(true);
  };

  const handlePrevMonth = () => {
    if (pickerMonth === 0) {
      setPickerMonth(11);
      setPickerYear((y) => y - 1);
    } else {
      setPickerMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (pickerMonth === 11) {
      setPickerMonth(0);
      setPickerYear((y) => y + 1);
    } else {
      setPickerMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (dayNum: number) => {
    const yyyy = pickerYear;
    const mm = String(pickerMonth + 1).padStart(2, "0");
    const dd = String(dayNum).padStart(2, "0");
    setBirthdate(`${yyyy}-${mm}-${dd}`);
    setShowDatePickerModal(false);
  };

  const handleChangePassword = async () => {
    if (!newPassword || newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }

    try {
      setPasswordLoading(true);
      setPasswordError("");
      if (onChangePassword) {
        await onChangePassword(currentPassword, newPassword);
      } else {
        await requestAuthenticatedJson("/users/change-password", "POST", { password: newPassword });
      }
      setPasswordSuccessMsg("Password changed successfully!");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setTimeout(() => setPasswordSuccessMsg(""), 3000);
    } catch (err: any) {
      setPasswordError(err?.message || "Failed to change password.");
    } finally {
      setPasswordLoading(false);
    }
  };

  // API Request: save profile updates (PATCH /api/v1/athletes/profile)
  const handleSave = async () => {
    const cleanFullName = (fullName || `${firstName} ${lastName}`).trim();
    const nameParts = cleanFullName.split(" ");
    const resolvedFirst = nameParts[0] || firstName.trim();
    const resolvedLast = nameParts.slice(1).join(" ") || lastName.trim();
    const resolvedFullName = cleanFullName || `${resolvedFirst} ${resolvedLast}`.trim();

    if (!resolvedFirst) {
      Alert.alert("Validation Error", "First name is required. Please enter your first name.");
      return;
    }

    const parsedHeight = Number(heightCm);
    const parsedWeight = Number(weightKg);
    const parsedWingspan = Number(wingspanCm);

    const safeHeight = !isNaN(parsedHeight) && parsedHeight >= 0 ? parsedHeight : (profile.height_cm ?? 0);
    const safeWeight = !isNaN(parsedWeight) && parsedWeight >= 0 ? parsedWeight : (profile.weight_kg ?? 0);
    const safeWingspan = !isNaN(parsedWingspan) && parsedWingspan >= 0 ? parsedWingspan : (profile.wingspan_cm ?? 0);

    const safeBirthdate = (birthdate || profile.birthdate || "").trim();

    const rawContact = (contactNumber || "").trim();
    let cleanedContact = "";
    if (rawContact) {
      cleanedContact = rawContact.replace(/[\s\-_()]/g, "");
      if (cleanedContact.startsWith("+63")) cleanedContact = "0" + cleanedContact.slice(3);
      else if (cleanedContact.startsWith("63") && cleanedContact.length === 12) cleanedContact = "0" + cleanedContact.slice(2);
      else if (cleanedContact.length === 10 && cleanedContact.startsWith("9")) cleanedContact = "0" + cleanedContact;

      if (!/^09\d{9}$/.test(cleanedContact)) {
        setContactNumberError("Contact number must be 11 digits starting with 09 (e.g. 09123456789).");
        Alert.alert("Invalid Contact Number", "Contact number must be 11 digits starting with 09 (e.g. 09123456789).");
        return;
      }
    }

    const updated: AthleteProfile = {
      ...profile,
      first_name: resolvedFirst,
      last_name: resolvedLast,
      full_name: resolvedFullName,
      birthdate: safeBirthdate,
      gender: gender,
      province: province,
      category: category,
      sports: Array.from(new Set([String(category || "BASKETBALL").toUpperCase().trim(), ...selectedSports].filter(Boolean))),
      contact_number: cleanedContact,
      phone: cleanedContact,
      height_cm: safeHeight,
      weight_kg: safeWeight,
      wingspan_cm: safeWingspan,
      avatar_url: avatarUri,
      eligible_documents: documents,
    };

    setIsSavingProfile(true);

    try {
      // 1. Resolve UID with all fallbacks
      let athleteUid = profile.athlete_id || (profile as any).user_id || account?.uid;
      if (!athleteUid) {
        try {
          const token = await getStoredAuthToken();
          if (token && token.includes(".")) {
            const parts = token.split(".");
            const decodedStr = (globalThis as any).atob ? (globalThis as any).atob(parts[1]) : "";
            if (decodedStr) {
              const parsed = JSON.parse(decodedStr);
              athleteUid = parsed.uid || parsed.user_id || "";
            }
          }
        } catch (_) {}
      }

      const cleanId = String(athleteUid || account?.cleanUid || "").replace(/^ath_/, "");
      const canonicalId = cleanId ? `ath_${cleanId}` : "";

      // 2. Immediate optimistic state update & close edit mode
      try {
        onUpdateProfile(updated);
      } catch (parentErr) {
        console.warn("onUpdateProfile notice:", parentErr);
      }
      setIsEditing(false);
      setContactNumberError("");
      setSaveSuccessMsg(true);
      setTimeout(() => setSaveSuccessMsg(false), 2500);

      // 3. Persist local AccountContext state + cache without launching duplicate PATCH calls
      updateAccount(
        {
          first_name: resolvedFirst,
          last_name: resolvedLast,
          full_name: resolvedFullName,
          contact_number: cleanedContact || undefined,
          phoneNumber: cleanedContact || undefined,
          height_cm: safeHeight,
          weight_kg: safeWeight,
          wingspan_cm: safeWingspan,
          category: category,
          sport_type: category,
          sports: Array.from(new Set([String(category || "BASKETBALL").toUpperCase().trim(), ...selectedSports].filter(Boolean))),
          gender: gender,
          province: province,
          birthdate: safeBirthdate,
          avatar_url: avatarUri,
          eligible_documents: documents,
        },
        { skipApiSync: true }
      ).catch((accErr) => {
        console.warn("updateAccount notice:", accErr);
      });

      // 4. Fire client Firestore sync non-blocking alongside single authoritative REST PATCH
      if (cleanId) {
        const firestorePayload = sanitizeForFirestore({
          first_name: resolvedFirst,
          last_name: resolvedLast,
          full_name: resolvedFullName,
          birthdate: safeBirthdate,
          gender: gender || "",
          province: province || "",
          category: category || "BASKETBALL",
          sport_type: category || "BASKETBALL",
          sports_type: category || "BASKETBALL",
          sports: Array.from(new Set([String(category || "BASKETBALL").toUpperCase().trim(), ...selectedSports].filter(Boolean))),
          position: category || "BASKETBALL",
          contact_number: cleanedContact || null,
          phoneNumber: cleanedContact || null,
          height_cm: safeHeight,
          weight_kg: safeWeight,
          wingspan_cm: safeWingspan,
          avatar_url: avatarUri || "",
          eligible_documents: documents || [],
          documents: documents || [],
          updated_at: new Date().toISOString(),
        });

        const userPayload = sanitizeForFirestore({
          first_name: resolvedFirst,
          last_name: resolvedLast,
          full_name: resolvedFullName,
          category: category || "BASKETBALL",
          sport_type: category || "BASKETBALL",
          sports: Array.from(new Set([String(category || "BASKETBALL").toUpperCase().trim(), ...selectedSports].filter(Boolean))),
          contact_number: cleanedContact || null,
          phoneNumber: cleanedContact || null,
          avatar_url: avatarUri || "",
          profile_image: avatarUri || "",
          updated_at: new Date().toISOString(),
        });

        Promise.all([
          setDoc(doc(db, "Athlete_Profiles", canonicalId), firestorePayload, { merge: true }).catch(() => null),
          setDoc(doc(db, "Athlete_Profiles", cleanId), firestorePayload, { merge: true }).catch(() => null),
          setDoc(doc(db, "Users", cleanId), userPayload, { merge: true }).catch(() => null),
        ]).catch(() => null);
      }

      // 5. Persist to AsyncStorage non-blocking
      AsyncStorage.setItem("atleta_offline_athlete_profile_cache", JSON.stringify(updated)).catch(() => null);

      // 6. Single authoritative backend REST API PATCH
      try {
        await requestAuthenticatedJson("/athletes/profile", "PATCH", {
          first_name: resolvedFirst,
          last_name: resolvedLast,
          full_name: resolvedFullName,
          contact_number: cleanedContact || undefined,
          phoneNumber: cleanedContact || undefined,
          height_cm: safeHeight,
          weight_kg: safeWeight,
          wingspan_cm: safeWingspan,
          position: category,
          sport_type: category,
          sports_type: category,
          sports: Array.from(new Set([String(category || "BASKETBALL").toUpperCase().trim(), ...selectedSports].filter(Boolean))),
          category: category,
          gender: gender,
          province: province,
          birthdate: safeBirthdate,
          avatar_url: avatarUri,
          eligible_documents: documents,
        });
      } catch (apiErr: any) {
        const errMsg = String(apiErr?.message || "").toLowerCase();
        if (errMsg.includes("phone number") || errMsg.includes("already registered")) {
          setContactNumberError("This phone number is already registered to another account.");
          Alert.alert("Invalid Phone Number", "This phone number is already registered to another account.");
          return;
        }
      }

      Alert.alert("Profile Updated", "Your athlete credentials and profile details have been saved successfully.");
    } catch (saveErr: any) {
      console.warn("Athlete profile save error:", saveErr);
      const errMsg = saveErr?.message || String(saveErr || "Failed to save profile changes. Please try again.");
      Alert.alert("Save Error", errMsg);
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Cancel Edit
  const handleCancelEdit = () => {
    setFirstName(profile.first_name);
    setLastName(profile.last_name);
    setFullName(`${profile.first_name || ""} ${profile.last_name || ""}`.trim() || profile.full_name || "");
    setBirthdate(profile.birthdate);
    setGender(profile.gender || "");
    setProvince(profile.province || "");
    setCategory(profile.category);
    setContactNumber(profile.contact_number || (profile as any).phone || "");
    setContactNumberError("");
    setHeightCm(profile.height_cm);
    setWeightKg(profile.weight_kg);
    setWingspanCm(profile.wingspan_cm);
    setAvatarUri(profile.avatar_url || (profile as any).avatar_uri);
    setDocuments(normalizeDocuments(profile.eligible_documents || (profile as any).documents));
    setIsEditing(false);
  };

  const selectCategoryOption = (selected: AthleteProfile["category"]) => {
    if (hasActiveTeam && selected !== category) {
      setShowCategoryPicker(false);
      Alert.alert(
        "Sport Change Blocked",
        "You cannot change your primary sport while actively recruited into a team. You must leave your current team first."
      );
      return;
    }
    setCategory(selected);
    setShowCategoryPicker(false);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      nestedScrollEnabled={true}
      overScrollMode="never"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!isRefreshing}
            onRefresh={onRefresh}
            tintColor="#00C8FF"
            colors={["#00C8FF"]}
          />
        ) : undefined
      }
    >
      {/* Section Heading & Edit Button Bar */}
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionHeadingContainer}>
          <Text style={styles.mainTitle}>MY PROFILE</Text>
          <View style={styles.activeUnderline} />
        </View>

        {/* Top Header Edit Toggle Button */}
        <Pressable
          style={[
            styles.headerEditButton,
            isEditing ? styles.headerEditButtonActive : styles.headerEditButtonInactive,
          ]}
          onPress={() => {
            if (isEditing) {
              handleCancelEdit();
            } else {
              setIsEditing(true);
            }
          }}
        >
          <Ionicons
            name={isEditing ? "close-circle-outline" : "create-outline"}
            size={16}
            color={isEditing ? "#FF4D4D" : "#38BDF8"}
          />
          <Text
            style={[
              styles.headerEditButtonText,
              { color: isEditing ? "#FF4D4D" : "#38BDF8" },
            ]}
          >
            {isEditing ? "CANCEL EDIT" : "EDIT PROFILE"}
          </Text>
        </Pressable>
      </View>

      {/* Mode Indicator Banner */}
      {isEditing && (
        <View style={styles.editingBanner}>
          <Ionicons name="create" size={16} color="#080F21" />
          <Text style={styles.editingBannerText}>
            EDITING MODE — Modify fields below & tap save
          </Text>
        </View>
      )}

      {/* Main Dark Card Container */}
      <View style={styles.profileMainCard}>
        {/* Avatar Header */}
        <View style={styles.avatarContainer}>
          <View style={styles.avatarBox}>
            {avatarUri ? (
              <Image
                source={{ uri: avatarUri }}
                style={styles.avatarPhoto}
                resizeMode="cover"
              />
            ) : (
              <Image
                source={require("../../../../assets/profile.png")}
                style={styles.avatarPlaceholderImage}
                resizeMode="contain"
              />
            )}
            {/* Blue Camera Badge Icon on bottom-right */}
            <Pressable
              style={styles.cameraBadge}
              onPress={handlePickAvatarImage}
            >
              <Ionicons name="camera" size={16} color="#080F21" />
            </Pressable>
          </View>
        </View>

        {/* Full Name Input */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>FULL NAME</Text>
          <View
            style={[
              styles.inputWrapper,
              isEditing && styles.inputWrapperEditable,
            ]}
          >
            <TextInput
              style={styles.textInput}
              value={fullName}
              editable={isEditing}
              onChangeText={(text) => {
                setFullName(text);
                const parts = text.trimStart().split(" ");
                setFirstName(parts[0] || "");
                setLastName(parts.slice(1).join(" ") || "");
              }}
              placeholder="Enter full name"
              placeholderTextColor="#64748B"
              autoCapitalize="words"
            />
            {isEditing && (
              <Ionicons name="pencil-sharp" size={14} color="#38BDF8" />
            )}
          </View>
        </View>

        {/* Birthdate & Category Row */}
        <View style={styles.rowTwoFields}>
          {/* Field 1: Birthdate Dropdown Picker */}
          <View style={[styles.fieldGroup, { flex: 1 }]}>
            <Text style={styles.fieldLabel}>BIRTHDATE</Text>
            <Pressable
              style={[
                styles.dropdownWrapper,
                isEditing && styles.inputWrapperEditable,
              ]}
              onPress={openCalendar}
            >
              <Text style={styles.dropdownText}>{birthdate || "YYYY-MM-DD"}</Text>
              <Ionicons name="calendar-outline" size={18} color="#38BDF8" />
            </Pressable>
          </View>

          {/* Field 2: Category Dropdown Picker */}
          <View style={[styles.fieldGroup, { flex: 1 }]}>
            <Text style={styles.fieldLabel}>CATEGORY</Text>
            <Pressable
              style={[
                styles.dropdownWrapper,
                isEditing && styles.inputWrapperEditable,
              ]}
              onPress={() => {
                if (hasActiveTeam) {
                  Alert.alert(
                    "Sport Change Blocked",
                    "You cannot change your primary sport while actively recruited into a team. You must leave your current team first."
                  );
                  return;
                }
                if (isEditing) {
                  setShowCategoryPicker(true);
                } else {
                  setIsEditing(true);
                  setShowCategoryPicker(true);
                }
              }}
            >
              <Text style={styles.dropdownText}>{category}</Text>
              <Ionicons name="chevron-down" size={18} color="#38BDF8" />
            </Pressable>
          </View>
        </View>

        {/* Multi-Sport Selection */}
        <View style={[styles.fieldGroup, { marginTop: -4, marginBottom: 14 }]}>
          <Text style={styles.fieldLabel}>ALL SPORTS PLAYED (MULTI-SPORT)</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
            {dynamicCategories.map((spOption: string) => {
              const normOpt = String(spOption || "").toUpperCase().trim();
              const isPrimary = normOpt === String(category || "").toUpperCase().trim();
              const isSelected = isPrimary || selectedSports.some((s) => s.toUpperCase().trim() === normOpt);
              return (
                <Pressable
                  key={spOption}
                  onPress={() => toggleAdditionalSport(spOption)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 18,
                    borderWidth: 1,
                    borderColor: isSelected ? "#00C8FF" : "rgba(255,255,255,0.12)",
                    backgroundColor: isSelected ? "rgba(0,200,255,0.16)" : "#0B162C",
                  }}
                >
                  <Text
                    style={{
                      color: isSelected ? "#00C8FF" : "#94A3B8",
                      fontSize: 12,
                      fontWeight: isSelected ? "700" : "500",
                    }}
                  >
                    {spOption}{isPrimary ? " ★" : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Gender & Province Row */}
        <View style={[styles.rowTwoFields, { marginTop: -8 }]}>
          {/* Field 1: Gender */}
          <View style={[styles.fieldGroup, { flex: 1 }]}>
            <Text style={styles.fieldLabel}>GENDER</Text>
            <View
              style={[
                styles.inputWrapper,
                isEditing && styles.inputWrapperEditable,
              ]}
            >
              <TextInput
                style={styles.textInput}
                value={gender}
                editable={isEditing}
                onChangeText={(text) => setGender(text)}
                placeholder="MALE"
                placeholderTextColor="#64748B"
                autoCapitalize="characters"
              />
              {isEditing && (
                <Ionicons name="pencil-sharp" size={14} color="#38BDF8" />
              )}
            </View>
          </View>

          {/* Field 2: Province */}
          <View style={[styles.fieldGroup, { flex: 1 }]}>
            <Text style={styles.fieldLabel}>PROVINCE</Text>
            <View
              style={[
                styles.inputWrapper,
                isEditing && styles.inputWrapperEditable,
              ]}
            >
              <TextInput
                style={styles.textInput}
                value={province}
                editable={isEditing}
                onChangeText={(text) => setProvince(text)}
                placeholder="CAMARINES SUR"
                placeholderTextColor="#64748B"
                autoCapitalize="characters"
              />
              {isEditing && (
                <Ionicons name="pencil-sharp" size={14} color="#38BDF8" />
              )}
            </View>
          </View>
        </View>

        {/* Contact Number Field */}
        <View style={[styles.fieldGroup, { marginTop: -4 }]}>
          <Text style={styles.fieldLabel}>CONTACT NUMBER</Text>
          <View
            style={[
              styles.inputWrapper,
              isEditing && styles.inputWrapperEditable,
              contactNumberError ? { borderColor: "#EF4444" } : null,
            ]}
          >
            <TextInput
              style={styles.textInput}
              value={contactNumber}
              editable={isEditing}
              onChangeText={(text) => {
                setContactNumber(text);
                if (contactNumberError) setContactNumberError("");
              }}
              placeholder="09XXXXXXXXX"
              placeholderTextColor="#64748B"
              keyboardType="phone-pad"
            />
            {isEditing && (
              <Ionicons name="pencil-sharp" size={14} color="#38BDF8" />
            )}
          </View>
          {contactNumberError ? (
            <Text style={{ color: "#EF4444", fontSize: 12, marginTop: 4 }}>
              {contactNumberError}
            </Text>
          ) : null}
        </View>

        {/* Physical Stats Section Header */}
        <View style={styles.physicalStatsHeaderRow}>
          <View style={styles.cyanAccentBar} />
          <Text style={styles.physicalStatsTitle}>PHYSICAL STATS</Text>
          <View style={styles.horizontalDivider} />
        </View>

        {/* 3 Equal Cards in a Row bound to state */}
        <View style={styles.statsRow}>
          {/* HEIGHT CARD */}
          <View
            style={[
              styles.statBox,
              isEditing && styles.statBoxEditable,
            ]}
          >
            <Text style={styles.statBoxLabel}>HEIGHT</Text>
            <View style={styles.statBoxValueRow}>
              <TextInput
                style={styles.statBoxValueInput}
                value={String(heightCm)}
                editable={isEditing}
                onChangeText={(val) => setHeightCm(Number(val.replace(/[^0-9]/g, "")) || 0)}
                keyboardType="numeric"
              />
              <Text style={styles.statBoxUnit}>CM</Text>
            </View>
          </View>

          {/* WEIGHT CARD */}
          <View
            style={[
              styles.statBox,
              isEditing && styles.statBoxEditable,
            ]}
          >
            <Text style={styles.statBoxLabel}>WEIGHT</Text>
            <View style={styles.statBoxValueRow}>
              <TextInput
                style={styles.statBoxValueInput}
                value={String(weightKg)}
                editable={isEditing}
                onChangeText={(val) => setWeightKg(Number(val.replace(/[^0-9]/g, "")) || 0)}
                keyboardType="numeric"
              />
              <Text style={styles.statBoxUnit}>KG</Text>
            </View>
          </View>

          {/* WINGSPAN CARD */}
          <View
            style={[
              styles.statBox,
              isEditing && styles.statBoxEditable,
            ]}
          >
            <Text style={styles.statBoxLabel}>WINGSPAN</Text>
            <View style={styles.statBoxValueRow}>
              <TextInput
                style={styles.statBoxValueInput}
                value={String(wingspanCm)}
                editable={isEditing}
                onChangeText={(val) => setWingspanCm(Number(val.replace(/[^0-9]/g, "")) || 0)}
                keyboardType="numeric"
              />
              <Text style={styles.statBoxUnit}>CM</Text>
            </View>
          </View>
        </View>

        {/* Physical Metrics Display Hook (BMI & Ape Index) */}
        <View style={styles.drawerContainer}>
          <Pressable
            style={styles.drawerHeader}
            onPress={() => setDrawerOpen(!drawerOpen)}
          >
            <View style={styles.drawerTitleRow}>
              <Ionicons name="analytics-outline" size={16} color="#38BDF8" />
              <Text style={styles.drawerTitleText}>
                Physical Metrics (BMI & Ape Index)
              </Text>
            </View>
            <Ionicons
              name={drawerOpen ? "chevron-up" : "chevron-down"}
              size={18}
              color="#38BDF8"
            />
          </Pressable>

          {drawerOpen && (
            <View style={styles.drawerContent}>
              <View style={styles.calculatedItem}>
                <Text style={styles.calcLabel}>BMI (Body Mass Index)</Text>
                <Text style={styles.calcValue}>
                  {bmi} <Text style={styles.calcUnit}>kg/m²</Text>
                </Text>
              </View>

              <View style={styles.calculatedItem}>
                <Text style={styles.calcLabel}>Ape Index (Reach Ratio)</Text>
                <Text style={styles.calcValue}>
                  {apeIndex}{" "}
                  <Text style={styles.calcUnit}>
                    ({heightCm > 0 && wingspanCm > 0 ? (apeDiff >= 0 ? `+${apeDiff}` : apeDiff) : 0} cm reach)
                  </Text>
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Workload Analytics & Training Load Section */}
        <View style={styles.drawerContainer}>
          <Pressable
            style={styles.drawerHeader}
            onPress={() => setWorkloadDrawerOpen(!workloadDrawerOpen)}
          >
            <View style={styles.drawerTitleRow}>
              <Ionicons name="fitness-outline" size={16} color="#38BDF8" />
              <Text style={styles.drawerTitleText}>
                Workload Analytics & Training Load
              </Text>
            </View>
            <Ionicons
              name={workloadDrawerOpen ? "chevron-up" : "chevron-down"}
              size={18}
              color="#38BDF8"
            />
          </Pressable>

          {workloadDrawerOpen && (
            <View style={styles.drawerContent}>
              {/* ACWR & Risk Zone Status Card */}
              <View style={styles.workloadAcwrCard}>
                <View style={styles.workloadAcwrHeader}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.workloadSubLabel}>
                      ACWR (Acute:Chronic Workload Ratio)
                    </Text>
                    <Text style={styles.workloadAcwrValue}>
                      {acwrRatio.toFixed(2)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.workloadStatusBadge,
                      { backgroundColor: statusBadgeBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.workloadStatusText,
                        { color: statusBadgeColor },
                      ]}
                    >
                      {acwrStatus}
                    </Text>
                  </View>
                </View>

                {/* Subtitle / Formula description */}
                <Text style={styles.workloadDescText}>{acwrDesc}</Text>

                {/* Visual Fatigue Gauge Meter */}
                <View style={{ marginTop: 12, marginBottom: 14 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                    <Text style={{ color: "#34D399", fontSize: 10, fontWeight: "800" }}>SAFE (0.80 - 1.30)</Text>
                    <Text style={{ color: "#F87171", fontSize: 10, fontWeight: "800" }}>DANGER (&gt; 1.50)</Text>
                  </View>
                  <View style={{ height: 8, backgroundColor: "#1E293B", borderRadius: 4, flexDirection: "row", overflow: "hidden" }}>
                    <View style={{ flex: 1.3, backgroundColor: "#34D399" }} />
                    <View style={{ flex: 0.2, backgroundColor: "#FB923C" }} />
                    <View style={{ flex: 0.5, backgroundColor: "#F87171" }} />
                  </View>
                  <View style={{ position: "absolute", top: 16, left: `${Math.min(95, Math.max(2, (acwrRatio / 2.0) * 100))}%` }}>
                    <Text style={{ color: statusBadgeColor, fontSize: 10, fontWeight: "900" }}>▲</Text>
                  </View>
                </View>

                {/* Target Weekly Workload Card */}
                <View style={{
                  backgroundColor: "#16233E",
                  borderRadius: 12,
                  padding: 12,
                  borderWidth: 1,
                  borderColor: "#38BDF8",
                  marginTop: 10,
                  marginBottom: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between"
                }}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={{ color: "#38BDF8", fontSize: 11, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase" }}>
                      Target Weekly Workload
                    </Text>
                    <Text style={{ color: "#94A3B8", fontSize: 11, marginTop: 2 }}>
                      Assigned by coach from performance tracking
                    </Text>
                  </View>
                  <View style={{ backgroundColor: "rgba(56, 189, 248, 0.15)", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}>
                    <Text style={{ color: "#38BDF8", fontSize: 15, fontWeight: "900" }}>
                      {targetWeeklyWorkload !== null && targetWeeklyWorkload > 0
                        ? `${targetWeeklyWorkload} Effort Pts`
                        : "400 Effort Pts"}
                    </Text>
                  </View>
                </View>

                {/* Acute vs Chronic Load Progress comparison */}
                <View style={styles.loadComparisonRow}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.loadBoxLabel}>7-Day Acute Load</Text>
                    <Text style={styles.loadBoxValue}>{Math.round(acuteLoadSum)} Effort Pts</Text>
                  </View>
                  <View style={styles.loadVerticalDivider} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <Text style={styles.loadBoxLabel}>28-Day Baseline Load</Text>
                    <Text style={styles.loadBoxValue}>{Math.round(chronicLoad)} Baseline Pts</Text>
                  </View>
                </View>

                {/* Easy Metrics Breakdown Cards */}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
                  <View style={{ flex: 1, minWidth: "45%", backgroundColor: "#16233E", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#223354" }}>
                    <Text style={{ color: "#64748B", fontSize: 10, fontWeight: "800", textTransform: "uppercase" }}>WORKOUT SCORE</Text>
                    <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "900", marginTop: 4 }}>{latestWorkoutScore} pts</Text>
                    <Text style={{ color: "#94A3B8", fontSize: 10, marginTop: 2 }}>{latestLog?.duration_minutes || 0}m | Intensity {latestLog?.srpe || 0}/10</Text>
                  </View>

                  <View style={{ flex: 1, minWidth: "45%", backgroundColor: "#16233E", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#223354" }}>
                    <Text style={{ color: "#64748B", fontSize: 10, fontWeight: "800", textTransform: "uppercase" }}>FATIGUE METER</Text>
                    <Text style={{ color: statusBadgeColor, fontSize: 15, fontWeight: "900", marginTop: 4 }}>{acwrRatio.toFixed(2)}</Text>
                    <Text style={{ color: "#94A3B8", fontSize: 10, marginTop: 2 }}>Acute ÷ Chronic</Text>
                  </View>

                  <View style={{ flex: 1, minWidth: "45%", backgroundColor: "#16233E", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#223354" }}>
                    <Text style={{ color: "#64748B", fontSize: 10, fontWeight: "800", textTransform: "uppercase" }}>ROUTINE SCORE</Text>
                    <Text style={{ color: routineScore > 2.0 ? "#F87171" : "#38BDF8", fontSize: 15, fontWeight: "900", marginTop: 4 }}>{routineScore}</Text>
                    <Text style={{ color: "#94A3B8", fontSize: 10, marginTop: 2 }}>Consistency Rating</Text>
                  </View>

                  <View style={{ flex: 1, minWidth: "45%", backgroundColor: "#16233E", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#223354" }}>
                    <Text style={{ color: "#64748B", fontSize: 10, fontWeight: "800", textTransform: "uppercase" }}>BODY STRESS</Text>
                    <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "900", marginTop: 4 }}>{totalBodyStress} pts</Text>
                    <Text style={{ color: "#94A3B8", fontSize: 10, marginTop: 2 }}>Load × Routine</Text>
                  </View>
                </View>

                {/* Daily Workout Log Box */}
                <View style={{ backgroundColor: "#16233E", borderRadius: 14, padding: 12, borderWidth: 1, borderColor: "#223354", marginTop: 14 }}>
                  <Text style={{ color: "#38BDF8", fontSize: 11, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 8 }}>LOG TODAY'S WORKOUT</Text>
                  <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: "#94A3B8", fontSize: 10, fontWeight: "700", marginBottom: 4 }}>DURATION (MINS)</Text>
                      <View style={{ backgroundColor: "#111C35", borderRadius: 10, borderWidth: 1, borderColor: "#223354", paddingHorizontal: 12, paddingVertical: 8 }}>
                        <TextInput
                          style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800", padding: 0 }}
                          value={logDuration}
                          onChangeText={setLogDuration}
                          keyboardType="numeric"
                          placeholder="60"
                          placeholderTextColor="#64748B"
                        />
                      </View>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: "#94A3B8", fontSize: 10, fontWeight: "700", marginBottom: 4 }}>INTENSITY (1 - 10)</Text>
                      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => (
                          <Pressable
                            key={val}
                            onPress={() => setLogHardness(val)}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 8,
                              borderRadius: 8,
                              backgroundColor: logHardness === val ? "#38BDF8" : "#111C35",
                              borderWidth: 1,
                              borderColor: "#223354"
                            }}
                          >
                            <Text style={{ color: logHardness === val ? "#080F21" : "#FFFFFF", fontSize: 12, fontWeight: "900" }}>{val}</Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  </View>
                  <Pressable
                    onPress={handleLogWorkout}
                    style={{ backgroundColor: "#38BDF8", borderRadius: 10, paddingVertical: 10, alignItems: "center", marginTop: 12 }}
                  >
                    <Text style={{ color: "#080F21", fontSize: 12, fontWeight: "900", letterSpacing: 0.5 }}>LOG WORKOUT SESSION</Text>
                  </Pressable>
                  {logSuccessToast ? (
                    <Text style={{ color: "#34D399", fontSize: 11, fontWeight: "700", marginTop: 6, textAlign: "center" }}>{logSuccessToast}</Text>
                  ) : null}
                </View>
              </View>

              {/* 7-Day Session Log Summary */}
              <View style={styles.weeklyLogSection}>
                <View style={styles.weeklyLogHeaderRow}>
                  <Text style={styles.weeklyLogTitle}>7-DAY TRAINING LOG</Text>
                  <View style={styles.coachBadgeTag}>
                    <Ionicons name="person-outline" size={12} color="#38BDF8" />
                    <Text style={styles.coachBadgeText}>COACH ASSIGNED</Text>
                  </View>
                </View>

                {/* Horizontal scrollable daily log cards for clear mobile visibility */}
                <ScrollView
                  horizontal
                  nestedScrollEnabled={true}
                  overScrollMode="never"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.dailyLogsScrollContent}
                >
                  {(workloadData?.weekly_logs || []).map((log, index) => {
                    const sessionLoad = (log?.duration_minutes || 0) * (log?.srpe || 0);
                    return (
                      <View key={index} style={styles.dailyLogCard}>
                        <Text style={styles.dailyLogDate}>{log.date}</Text>
                        <Text style={styles.dailyLogDuration}>
                          {log.duration_minutes > 0 ? `${log.duration_minutes}m` : "Rest"}
                        </Text>
                        {log.duration_minutes > 0 ? (
                          <View style={styles.srpeTag}>
                            <Text style={styles.srpeTagText}>Intensity {log.srpe}/10</Text>
                          </View>
                        ) : (
                          <View style={[styles.srpeTag, { backgroundColor: "#111C35" }]}>
                            <Text style={[styles.srpeTagText, { color: "#64748B" }]}>Off</Text>
                          </View>
                        )}
                        <Text style={styles.dailyLoadText}>{sessionLoad} pts</Text>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          )}
        </View>

        {/* Current Affiliation Card */}
        <View style={styles.affiliationSection}>
          <Text style={styles.fieldLabel}>CURRENT AFFILIATION</Text>
          <View style={styles.affiliationCard}>
            <View style={styles.affiliationLeft}>
              <View style={[styles.shieldIconWrapper, (!hasActiveTeam || !profile.current_affiliation?.team_id || profile.current_affiliation?.team_name?.toLowerCase().includes("unassigned")) && { backgroundColor: "rgba(100, 116, 139, 0.15)" }]}>
                <Ionicons
                  name="shield-outline"
                  size={22}
                  color={hasActiveTeam && profile.current_affiliation?.team_id && !profile.current_affiliation?.team_name?.toLowerCase().includes("unassigned") ? "#38BDF8" : "#64748B"}
                />
              </View>
              <View style={styles.affiliationTextGroup}>
                <Text style={styles.teamNameText}>
                  {hasActiveTeam && profile.current_affiliation?.team_id && !profile.current_affiliation?.team_name?.toLowerCase().includes("unassigned")
                    ? profile.current_affiliation.team_name
                    : "No Team Assigned"}
                </Text>
                <Text style={styles.sportTagText}>
                  {hasActiveTeam && profile.current_affiliation?.team_id && !profile.current_affiliation?.team_name?.toLowerCase().includes("unassigned")
                    ? `${profile.current_affiliation.sport_type || profile.category || "ATHLETIC"} TEAM`
                    : `FREE AGENT • ${profile.category || "ATHLETE"}`}
                </Text>
              </View>
            </View>

            {hasActiveTeam && profile.current_affiliation?.team_id && !profile.current_affiliation?.team_name?.toLowerCase().includes("unassigned") && profile.current_affiliation.is_verified && (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark-circle" size={22} color="#38BDF8" />
              </View>
            )}
          </View>
        </View>

        {/* Past Teams History Section (same sport only) */}
        {(() => {
          const sameSportPastTeams = pastTeamsList.filter((pt) =>
            isPastTeamSameSport(pt, category || profile.category || profile.sport_type)
          );
          return (
        <View style={styles.drawerContainer}>
          <Pressable
            style={styles.drawerHeader}
            onPress={() => setPastTeamsDrawerOpen(!pastTeamsDrawerOpen)}
          >
            <View style={styles.drawerTitleRow}>
              <Ionicons name="time-outline" size={16} color="#EF4444" />
              <Text style={styles.drawerTitleText}>
                Past Teams History ({sameSportPastTeams.length} Team{sameSportPastTeams.length === 1 ? "" : "s"})
              </Text>
            </View>
            <Ionicons
              name={pastTeamsDrawerOpen ? "chevron-up" : "chevron-down"}
              size={18}
              color="#EF4444"
            />
          </Pressable>

          {pastTeamsDrawerOpen && (
            <View style={styles.drawerContent}>
              <Text style={{ color: "#94A3B8", fontSize: 11, marginBottom: 12 }}>
                Historical record of your stats, averages, and accomplishments from teams you were terminated or released from.
              </Text>

              {sameSportPastTeams.length === 0 ? (
                <View
                  style={{
                    alignItems: "center",
                    paddingVertical: 20,
                    paddingHorizontal: 16,
                    backgroundColor: "#161B26",
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: "#1E293B",
                  }}
                >
                  <Ionicons name="time-outline" size={32} color="#64748B" style={{ marginBottom: 8 }} />
                  <Text style={{ color: "#F8FAFC", fontSize: 13, fontWeight: "700", marginBottom: 4 }}>
                    No Past Teams Recorded
                  </Text>
                  <Text style={{ color: "#94A3B8", fontSize: 11, textAlign: "center", lineHeight: 16 }}>
                    When you are transferred, released, or terminated from an athletic team roster, your complete historical game stats, tenure, and records with that team will be preserved here.
                  </Text>
                </View>
              ) : (
                sameSportPastTeams.map((pastTeam, idx) => {
                  const isSuspended = String(pastTeam.status || "").toLowerCase() === "suspended";
                  const badgeColor = isSuspended ? "#F59E0B" : "#EF4444";
                  const { coachDisplay, tiles } = buildPastTeamCardModel(
                    pastTeam,
                    profile.category,
                    profile.match_progression || []
                  );
                  return (
                  <View
                    key={pastTeam.team_id || idx}
                    style={{
                      backgroundColor: "#161B26",
                      borderRadius: 14,
                      padding: 14,
                      borderWidth: 1,
                      borderColor: badgeColor,
                      marginBottom: 12,
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
                          <View style={{ backgroundColor: badgeColor, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                            <Text style={{ color: "#FFFFFF", fontSize: 9, fontWeight: "900" }}>
                              {pastTeam.status ? String(pastTeam.status).toUpperCase() : "SUSPENDED"}
                            </Text>
                          </View>
                          <Text style={{ color: "#94A3B8", fontSize: 11, fontWeight: "700" }}>
                            {pastTeam.sport_type || profile.category || "ATHLETIC"}
                          </Text>
                        </View>
                        <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "900" }}>
                          {pastTeam.team_name}
                        </Text>
                        <Text style={{ color: "#94A3B8", fontSize: 11, marginTop: 2 }}>
                          {coachDisplay} • #{pastTeam.jersey_number ?? "--"} • {pastTeam.position || "Player"}
                        </Text>
                        <Text style={{ color: "#64748B", fontSize: 10, marginTop: 2 }}>
                          Tenure: {pastTeam.joined_at ? new Date(pastTeam.joined_at).toLocaleDateString() : "N/A"} - {pastTeam.terminated_at ? new Date(pastTeam.terminated_at).toLocaleDateString() : "N/A"}
                        </Text>
                      </View>
                    </View>

                    {/* Sport-Specific Stats Grid */}
                    <View style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      backgroundColor: "#0D1321",
                      borderRadius: 10,
                      padding: 10,
                      marginTop: 10,
                      borderWidth: 1,
                      borderColor: "#1E293B",
                    }}>
                      {tiles.map((tile) => (
                        <View key={tile.label} style={{ alignItems: "center" }}>
                          <Text style={{ color: "#64748B", fontSize: 9, fontWeight: "800" }}>{tile.label}</Text>
                          <Text style={{ color: tile.color, fontSize: 13, fontWeight: "900", marginTop: 2 }}>
                            {tile.value}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                );
              })
              )}
            </View>
          )}
        </View>
          );
        })()}

        {/* Upload Eligible Documents */}
        <View style={styles.drawerContainer}>
          <Pressable
            style={styles.drawerHeader}
            onPress={() => setDocsDrawerOpen(!docsDrawerOpen)}
          >
            <View style={styles.drawerTitleRow}>
              <Ionicons name="folder-open-outline" size={16} color="#38BDF8" />
              <Text style={styles.drawerTitleText}>
                Eligible Documents ({(documents || []).length} Files)
              </Text>
            </View>
            <Ionicons
              name={docsDrawerOpen ? "chevron-up" : "chevron-down"}
              size={18}
              color="#38BDF8"
            />
          </Pressable>

          {docsDrawerOpen && (
            <View style={styles.drawerContent}>
              <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#0F172A", padding: 10, borderRadius: 8, marginBottom: 12, borderWidth: 1, borderColor: "#1E293B" }}>
                <Ionicons name="shield-checkmark-outline" size={14} color="#38BDF8" style={{ marginRight: 6 }} />
                <Text style={{ color: "#94A3B8", fontSize: 11, flex: 1 }}>
                  Upload official verification documents (PSA Birth Certificate, Medical Clearance, School ID) for league eligibility.
                </Text>
              </View>

              <View style={styles.documentsHeaderRow}>
                <Text style={styles.documentsSubtitleText}>
                  Official verification documents for league eligibility.
                </Text>
                <Pressable
                  style={styles.addDocButton}
                  onPress={() => {
                    setNewDocTitle("");
                    setNewDocAsset(null);
                    setAddDocError("");
                    setShowAddDocModal(true);
                  }}
                >
                  <Ionicons name="add-circle-outline" size={14} color="#38BDF8" />
                  <Text style={styles.addDocButtonText}>Add Document</Text>
                </Pressable>
              </View>

              <View style={styles.documentsCardList}>
                {(documents || []).length === 0 ? (
                  <View style={{ padding: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#0F172A", borderRadius: 12, borderWidth: 1, borderColor: "#1E293B" }}>
                    <Ionicons name="cloud-upload-outline" size={28} color="#64748B" />
                    <Text style={{ color: "#94A3B8", fontSize: 13, marginTop: 8, fontWeight: "700", letterSpacing: 0.3 }}>
                      No File Uploaded Yet
                    </Text>
                    <Pressable
                      style={[styles.addDocButton, { marginTop: 12 }]}
                      onPress={() => {
                        setNewDocTitle("");
                        setNewDocAsset(null);
                        setAddDocError("");
                        setShowAddDocModal(true);
                      }}
                    >
                      <Ionicons name="add-circle-outline" size={14} color="#38BDF8" />
                      <Text style={styles.addDocButtonText}>Upload Eligible Document</Text>
                    </Pressable>
                  </View>
                ) : (
                  (documents || []).map((doc) => (
                    <View key={doc.id} style={styles.documentItemCard}>
                      <View style={styles.docHeaderRow}>
                        <View style={styles.docTitleGroup}>
                          <Ionicons
                            name={
                              doc.category === "BIRTH_CERTIFICATE"
                                ? "ribbon-outline"
                                : doc.category === "MEDICAL_CLEARANCE"
                                  ? "medical-outline"
                                  : doc.category === "SCHOOL_ID"
                                    ? "card-outline"
                                    : "document-text-outline"
                            }
                            size={18}
                            color="#38BDF8"
                          />
                          {/* Document Title */}
                          <TextInput
                            style={[styles.docTitleInput, !isEditing && { color: "#CBD5E1" }]}
                            value={doc.title}
                            editable={isEditing}
                            onChangeText={(newTitle) => {
                              setDocuments((prevDocs) =>
                                (prevDocs || []).map((d) =>
                                  d.id === doc.id ? { ...d, title: newTitle } : d
                                )
                              );
                            }}
                            placeholder="Enter document name"
                            placeholderTextColor="#64748B"
                          />
                          {isEditing && <Ionicons name="pencil-sharp" size={12} color="#38BDF8" />}
                        </View>

                        {/* Delete Button */}
                        <Pressable
                          style={styles.deleteDocButton}
                          onPress={() => {
                            const updatedDocs = (documents || []).filter((d) => d.id !== doc.id);
                            setDocuments(updatedDocs);
                            onUpdateProfile({ ...profile, eligible_documents: updatedDocs });
                            syncDocumentsToStorage(updatedDocs);
                          }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="trash-outline" size={15} color="#FF4D4D" />
                        </Pressable>
                      </View>

                      {/* File Detail Row */}
                      <View style={styles.docFileDetailsRow}>
                        {doc.fileName ? (
                          <View style={styles.docFileMeta}>
                            <Ionicons name="document-attach" size={14} color="#38BDF8" />
                            <Text style={styles.docFileNameText} numberOfLines={1}>
                              {doc.fileName}
                            </Text>
                            {doc.uploadedAt && (
                              <Text style={styles.docUploadedAtText}>• {doc.uploadedAt}</Text>
                            )}
                          </View>
                        ) : (
                          <Text style={styles.docNoFileText}>
                            No File Uploaded Yet
                          </Text>
                        )}

                        {/* Upload / Replace Action Button */}
                        <Pressable
                          style={[
                            styles.uploadDocActionButton,
                            uploadingDocId === doc.id && { backgroundColor: "#0284C7", borderColor: "#38BDF8" }
                          ]}
                          disabled={uploadingDocId === doc.id}
                          onPress={() => handlePickDocument(doc.id)}
                        >
                          {uploadingDocId === doc.id ? (
                            <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 4 }} />
                          ) : (
                            <Ionicons
                              name={doc.fileName ? "refresh-outline" : "cloud-upload-outline"}
                              size={14}
                              color="#38BDF8"
                              style={{ marginRight: 4 }}
                            />
                          )}
                          <Text style={[styles.uploadDocActionButtonText, uploadingDocId === doc.id && { color: "#FFFFFF", fontWeight: "700" }]}>
                            {uploadingDocId === doc.id
                              ? `${uploadProgress}%`
                              : doc.fileName
                                ? "Replace"
                                : "Upload"}
                          </Text>
                        </Pressable>
                      </View>

                      {/* Accurate Progress Bar */}
                      {uploadingDocId === doc.id && (
                        <View style={{ height: 3, backgroundColor: "#0F172A", borderRadius: 2, marginTop: 8, overflow: "hidden" }}>
                          <View style={{ width: `${Math.max(uploadProgress, 10)}%`, height: "100%", backgroundColor: "#38BDF8" }} />
                        </View>
                      )}
                    </View>
                  ))
                )}
              </View>
            </View>
          )}
        </View>

        {/* Security & Password Drawer */}
        <View style={styles.drawerContainer}>
          <Pressable
            style={styles.drawerHeader}
            onPress={() => setPasswordDrawerOpen(!passwordDrawerOpen)}
          >
            <View style={styles.drawerTitleRow}>
              <Ionicons name="lock-closed-outline" size={16} color="#38BDF8" />
              <Text style={styles.drawerTitleText}>Security & Password</Text>
            </View>
            <Ionicons
              name={passwordDrawerOpen ? "chevron-up" : "chevron-down"}
              size={18}
              color="#38BDF8"
            />
          </Pressable>

          {passwordDrawerOpen && (
            <View style={styles.drawerContent}>
              {!isEditing && (
                <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#0F172A", padding: 10, borderRadius: 8, marginBottom: 12, borderWidth: 1, borderColor: "#1E293B" }}>
                  <Ionicons name="lock-closed-outline" size={14} color="#38BDF8" style={{ marginRight: 6 }} />
                  <Text style={{ color: "#94A3B8", fontSize: 11, flex: 1 }}>Security settings are in read-only mode. Tap "Edit Athlete Profile" below to change password.</Text>
                </View>
              )}

              {(() => {
                const providerStr = String(profile.auth_provider || (profile as any).provider || "").toLowerCase();
                const isSocialUser = providerStr === "google" || providerStr === "facebook";

                if (isSocialUser) {
                  return (
                    <View style={{ backgroundColor: "#0F172A", padding: 18, borderRadius: 12, borderWidth: 1, borderColor: "#1E293B", alignItems: "center" }}>
                      <Ionicons name={providerStr.includes("facebook") ? "logo-facebook" : "logo-google"} size={26} color="#38BDF8" style={{ marginBottom: 6 }} />
                      <Text style={{ color: "#F8FAFC", fontSize: 14, fontWeight: "700", textAlign: "center", marginBottom: 6 }}>
                        Signed in via {providerStr.includes("facebook") ? "Facebook" : "Google"}
                      </Text>
                      <Text style={{ color: "#94A3B8", fontSize: 12, textAlign: "center", lineHeight: 18 }}>
                        Password management is handled directly by your OAuth provider. Password changes for social accounts cannot be performed inside the app.
                      </Text>
                    </View>
                  );
                }

                return (
                  <>
                    {/* Current Password Field */}
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>CURRENT PASSWORD</Text>
                      <View style={[styles.inputWrapper, isEditing ? styles.inputWrapperEditable : { opacity: 0.6 }]}>
                        <TextInput
                          style={styles.textInput}
                          value={currentPassword}
                          editable={isEditing}
                          onChangeText={(val) => {
                            setCurrentPassword(val);
                            setPasswordError("");
                          }}
                          secureTextEntry={!showCurrentPassword}
                          placeholder="Enter current password"
                          placeholderTextColor="#64748B"
                        />
                        <Pressable onPress={() => setShowCurrentPassword(!showCurrentPassword)}>
                          <Ionicons
                            name={showCurrentPassword ? "eye-off" : "eye"}
                            size={16}
                            color="#38BDF8"
                          />
                        </Pressable>
                      </View>
                    </View>

                    {/* New Password Field */}
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>NEW PASSWORD</Text>
                      <View style={[styles.inputWrapper, isEditing ? styles.inputWrapperEditable : { opacity: 0.6 }]}>
                        <TextInput
                          style={styles.textInput}
                          value={newPassword}
                          editable={isEditing}
                          onChangeText={(val) => {
                            setNewPassword(val);
                            setPasswordError("");
                          }}
                          secureTextEntry={!showNewPassword}
                          placeholder="Enter new password"
                          placeholderTextColor="#64748B"
                        />
                        <Pressable onPress={() => setShowNewPassword(!showNewPassword)}>
                          <Ionicons
                            name={showNewPassword ? "eye-off" : "eye"}
                            size={16}
                            color="#38BDF8"
                          />
                        </Pressable>
                      </View>
                    </View>

                    {/* Confirm New Password Field */}
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>CONFIRM NEW PASSWORD</Text>
                      <View style={[styles.inputWrapper, isEditing ? styles.inputWrapperEditable : { opacity: 0.6 }]}>
                        <TextInput
                          style={styles.textInput}
                          value={confirmPassword}
                          editable={isEditing}
                          onChangeText={(val) => {
                            setConfirmPassword(val);
                            setPasswordError("");
                          }}
                          secureTextEntry={!showConfirmPassword}
                          placeholder="Re-enter new password"
                          placeholderTextColor="#64748B"
                        />
                        <Pressable onPress={() => setShowConfirmPassword(!showConfirmPassword)}>
                          <Ionicons
                            name={showConfirmPassword ? "eye-off" : "eye"}
                            size={16}
                            color="#38BDF8"
                          />
                        </Pressable>
                      </View>
                    </View>

                    {/* Password Validation Error */}
                    {passwordError ? (
                      <Text style={styles.modalErrorText}>{passwordError}</Text>
                    ) : null}

                    {/* Password Success Toast */}
                    {passwordSuccessMsg ? (
                      <View style={styles.successToast}>
                        <Ionicons name="checkmark-done-circle" size={18} color="#080F21" />
                        <Text style={styles.successToastText}>{passwordSuccessMsg}</Text>
                      </View>
                    ) : null}

                    {/* Submit Button */}
                    <Pressable
                      style={[
                        styles.updatePasswordButton,
                        !isEditing && { opacity: 0.4, backgroundColor: "#334155" },
                      ]}
                      onPress={handleChangePassword}
                      disabled={!isEditing || passwordLoading}
                    >
                      <Ionicons name="key-outline" size={16} color="#080F21" style={{ marginRight: 6 }} />
                      <Text style={styles.updatePasswordButtonText}>
                        {passwordLoading ? "UPDATING..." : "UPDATE PASSWORD"}
                      </Text>
                    </Pressable>
                  </>
                );
              })()}
            </View>
          )}
        </View>

        {/* Feedback Success Message */}
        {saveSuccessMsg && (
          <View style={styles.successToast}>
            <Ionicons name="checkmark-done-circle" size={18} color="#080F21" />
            <Text style={styles.successToastText}>Profile updated successfully!</Text>
          </View>
        )}

        {/* Action Buttons */}
        <View style={styles.actionButtonsGroup}>
          {isEditing ? (
            <>
              <TouchableOpacity
                style={[styles.updateButton, isSavingProfile && { opacity: 0.7 }]}
                onPress={handleSave}
                disabled={isSavingProfile}
                activeOpacity={0.8}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                {isSavingProfile ? (
                  <ActivityIndicator size="small" color="#080F21" style={{ marginRight: 6 }} />
                ) : (
                  <Ionicons name="checkmark-circle-outline" size={18} color="#080F21" style={{ marginRight: 6 }} />
                )}
                <Text style={styles.updateButtonText}>
                  {isSavingProfile ? "SAVING PROFILE..." : "SAVE ATHLETE PROFILE"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={handleCancelEdit}
                disabled={isSavingProfile}
                activeOpacity={0.8}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={styles.cancelButtonText}>CANCEL EDITING</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Pressable style={styles.updateButton} onPress={() => setIsEditing(true)}>
                <Ionicons name="create-outline" size={18} color="#080F21" style={{ marginRight: 6 }} />
                <Text style={styles.updateButtonText}>EDIT ATHLETE PROFILE</Text>
              </Pressable>

              {onLogout && (
                <Pressable style={styles.logoutButton} onPress={() => setShowLogoutModal(true)}>
                  <Text style={styles.logoutButtonText}>LOGOUT</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      </View>

      {/* Fatigue / Burnout Warning Alert Modal */}
      <WorkloadWarningModal
        visible={showWarningModal}
        onClose={() => setShowWarningModal(false)}
      />

      {/* Add Document Modal */}
      <AddDocumentModal
        visible={showAddDocModal}
        onClose={() => setShowAddDocModal(false)}
        newDocTitle={newDocTitle}
        setNewDocTitle={setNewDocTitle}
        newDocAsset={newDocAsset}
        addDocError={addDocError}
        setAddDocError={setAddDocError}
        onPickDocument={handlePickModalDocument}
        onSaveDocument={handleSaveNewDocument}
        isSaving={isSavingNewDoc}
        uploadProgress={uploadProgress}
      />

      {/* Category Selection Modal */}
      <CategoryPickerModal
        visible={showCategoryPicker}
        onClose={() => setShowCategoryPicker(false)}
        categoriesList={dynamicCategories as any}
        category={category}
        onSelectCategory={selectCategoryOption}
      />

      {/* Logout Confirmation Modal */}
      <LogoutConfirmModal
        visible={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirmLogout={onLogout}
      />

      {/* Birthdate Calendar Picker Modal */}
      <DatePickerModal
        visible={showDatePickerModal}
        onClose={() => setShowDatePickerModal(false)}
        pickerYear={pickerYear}
        pickerMonth={pickerMonth}
        calendarMode={calendarMode}
        setCalendarMode={setCalendarMode}
        setPickerMonth={setPickerMonth}
        setPickerYear={setPickerYear}
        birthdate={birthdate}
        onSelectDay={handleSelectDay}
        monthNames={MONTH_NAMES}
        daysOfWeek={DAYS_OF_WEEK}
        yearsList={YEARS_LIST}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
      />
    </ScrollView>
  );
}

function ProfileSkeletonLoader() {
  return <AthleteProfilePageSkeleton />;
}


