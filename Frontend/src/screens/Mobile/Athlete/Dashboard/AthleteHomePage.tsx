import React, { useCallback, useEffect, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import styles from "./styles/AthleteHomePage";
import { HomeAnalyticsPage, AthleteProfile, EligibleDocument } from "./HomeAnalyticsPage";
import { AthleteProfilePage } from "../Profile/AthleteProfilePage";
import { NotificationPage, NotificationItem } from "./Notification";
import { Teams } from "../Teams/Teams";
import { CoachesProvider } from "../Teams/CoachesContext";
import { TeamProfileScreen } from "./TeamProfile";
import { CoachProfileScreen } from "./CoachProfile";
import { requestAuthenticatedJson } from "../../Authentication/authShared";
import { AthleteHomePageSkeleton } from "./AthleteSkeletons";
import { getAthleteProfileOfflineFirst, db } from "../../../../services/firebaseClient";
import { doc, setDoc, getDoc } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AtletaAnimatedLogo } from "../../../../components/AtletaAnimatedLogo";
import { Ionicons } from "@expo/vector-icons";
import { useAccount } from "../../../../context/AccountContext";

const OFFLINE_ATHLETE_PROFILE_CACHE_KEY = "atleta_offline_athlete_profile_cache";

// Micro-caches to prevent redundant direct Firestore getDoc calls on every tab navigation
const directAthleteDocCache = new Map<string, { dData: any; uData: any; timestamp: number }>();
const directTeamDocCache = new Map<string, { data: any; timestamp: number }>();
const directCoachDocCache = new Map<string, { data: any; timestamp: number }>();
const FIRESTORE_LOOKUP_TTL_MS = 60000; // 60s microcache

const DEFAULT_ELIGIBLE_DOCS: EligibleDocument[] = [];

// Athlete Data Structure
export const initialAthleteProfile: AthleteProfile = {
  athlete_id: "",
  first_name: "",
  last_name: "",
  birthdate: "",
  gender: "MALE",
  province: "",
  category: "BASKETBALL",
  height_cm: 0,
  weight_kg: 0,
  wingspan_cm: 0,
  current_affiliation: {
    team_id: "",
    team_name: "Unassigned Team",
    sport_type: "BASKETBALL",
    division: "",
    head_coach: {
      coach_id: "",
      full_name: "No Coach Assigned",
      role_title: "Head Coach",
      years_experience: "0 Years",
      quote: "",
    },
    is_verified: false,
  },
  analytics: {
    points_per_game: 0,
    assists_per_game: 0,
    rebounds_per_game: 0,
    field_goal_percentage: 0,
    free_throw_percentage: 0,
    last_5_games_scores: [],
    best_time_formatted: "00.00s",
    split_time_formatted: "00.00s",
    total_distance_m: 0,
    lap_count: 0,
    turn_efficiency_pct: 0,
    stroke_efficiency_pct: 0,
    recent_swim_times: [],
    top_sprint_formatted: "00.00s",
    top_distance_m: 0,
    average_pace: "0:00",
    recent_track_marks: [],
  },
  eligible_documents: [],
};

type TabType = "HOME" | "COACHES" | "PROFILE";

interface AthleteHomePageProps {
  onLogout?: () => void;
}

function AthleteHomePageContent({ onLogout }: AthleteHomePageProps) {
  const [activeTab, setActiveTab] = useState<TabType>("HOME");
  const [dashboardScreen, setDashboardScreen] = useState<
    "HOME_MAIN" | "TEAM_PROFILE" | "COACH_PROFILE"
  >("HOME_MAIN");
  const [selectedCoachId, setSelectedCoachId] = useState<string | undefined>(undefined);
  const [profile, setProfile] = useState<AthleteProfile>(initialAthleteProfile);
  const [loading, setLoading] = useState(true);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [hideParentBars, setHideParentBars] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { account, updateAccount } = useAccount();

  useEffect(() => {
    if (account) {
      setProfile((prev) => ({
        ...prev,
        athlete_id: account.uid || prev.athlete_id,
        first_name: (account.first_name || prev.first_name || "").toUpperCase(),
        last_name: (account.last_name || prev.last_name || "").toUpperCase(),
        birthdate: account.birthdate || prev.birthdate,
        gender: (account.gender || prev.gender || "MALE").toUpperCase(),
        province: (account.province || prev.province || "CAMARINES SUR").replace(/,\s*PH(ILIPPINES)?$/i, "").trim().toUpperCase(),
        category: (account.category || prev.category || "BASKETBALL").toUpperCase() as any,
        sports: Array.isArray(account.sports) && account.sports.length > 0 ? account.sports : prev.sports,
        stats_by_sport: account.stats_by_sport || prev.stats_by_sport,
        avatar_url: account.avatar_url || prev.avatar_url,
        height_cm: account.height_cm !== undefined && account.height_cm !== null ? Number(account.height_cm) : prev.height_cm,
        weight_kg: account.weight_kg !== undefined && account.weight_kg !== null ? Number(account.weight_kg) : prev.weight_kg,
        wingspan_cm: account.wingspan_cm !== undefined && account.wingspan_cm !== null ? Number(account.wingspan_cm) : prev.wingspan_cm,
        vertical_cm: account.vertical_cm !== undefined && account.vertical_cm !== null ? Number(account.vertical_cm) : prev.vertical_cm,
        vertical_leap_in: account.vertical_leap_in !== undefined && account.vertical_leap_in !== null ? Number(account.vertical_leap_in) : prev.vertical_leap_in,
        eligible_documents: (account.eligible_documents && account.eligible_documents.length > 0)
          ? account.eligible_documents
          : prev.eligible_documents,
      }));
    }
  }, [account]);

  useEffect(() => {
    if (activeTab !== "HOME") {
      setDashboardScreen("HOME_MAIN");
    }
    if (activeTab !== "COACHES" && dashboardScreen === "HOME_MAIN") {
      setHideParentBars(false);
    }
  }, [activeTab, dashboardScreen]);

  const refreshAthleteData = useCallback(async (isInitialLoad = false) => {
    try {
      if (isInitialLoad) {
        setLoading(true);
      }
      const [homeRes, profileRes, statsRes, workloadRes, notifRes, inqRes, teamRes]: [any, any, any, any, any, any, any] = await Promise.all([
        requestAuthenticatedJson("/athletes/home").catch(() => null),
        requestAuthenticatedJson("/athletes/profile").catch(() => null),
        requestAuthenticatedJson("/athletes/stats/all").catch(() => null),
        requestAuthenticatedJson("/athletes/workload").catch(() => null),
        requestAuthenticatedJson("/notifications").catch(() => null),
        requestAuthenticatedJson("/inquiries").catch(() => null),
        requestAuthenticatedJson("/athletes/team").catch(() => null),
      ]);

      let homeData = homeRes;
      if (!homeData) {
        homeData = await getAthleteProfileOfflineFirst();
      }

      if (homeData || profileRes || statsRes || workloadRes || teamRes) {
        const raw = {
          ...(statsRes || {}),
          ...(profileRes || {}),
          ...(homeData || {}),
          stats: {
            ...(homeData?.stats || {}),
            ...(profileRes?.stats || {}),
            ...(statsRes?.stats || {}),
          },
          averages: {
            ...(homeData?.averages || {}),
            ...(profileRes?.averages || {}),
            ...(statsRes?.career_averages || {}),
          },
        };
        const stats = raw.stats || raw.analytics || raw;
        const phys = raw.physical_attributes || raw.physical_profile || raw;

        let finalWorkloadRes: any = workloadRes;
        if (!finalWorkloadRes || (!finalWorkloadRes.recent_entries?.length && !finalWorkloadRes.weekly_logs?.length)) {
          const targetId = raw.athlete_id || raw.user_id || raw.user?.uid;
          if (targetId) {
            const specificWl: any = await requestAuthenticatedJson(`/athletes/${targetId}/workload`).catch(() => null);
            if (specificWl && (specificWl.recent_entries?.length > 0 || specificWl.weekly_logs?.length > 0)) {
              finalWorkloadRes = specificWl;
            }
          }
        }

        const rawWorkload: any = (finalWorkloadRes && (finalWorkloadRes.recent_entries?.length > 0 || finalWorkloadRes.weekly_logs?.length > 0))
          ? finalWorkloadRes
          : (profileRes?.workload_analytics || profileRes?.workload || homeRes?.workload_summary || homeRes?.workload || finalWorkloadRes || {});
        
        const entriesList = rawWorkload.recent_entries || rawWorkload.weekly_logs || [];
        
        // Group multiple workout logs on the same date: sum total minutes, keep max intensity
        const groupedByDateMap = new Map<string, { date: string; duration_minutes: number; srpe: number }>();

        if (Array.isArray(entriesList)) {
          entriesList.forEach((entry: any) => {
            const dateStr = entry.entry_date ? String(entry.entry_date).slice(5) : (entry.date || "DAY");
            const duration = Number(entry.session_duration_mins || entry.duration_minutes || 0);
            const intensity = Number(entry.srpe_score || entry.srpe || 0);

            if (groupedByDateMap.has(dateStr)) {
              const existing = groupedByDateMap.get(dateStr)!;
              existing.duration_minutes += duration;
              existing.srpe = Math.max(existing.srpe, intensity);
            } else {
              groupedByDateMap.set(dateStr, {
                date: dateStr,
                duration_minutes: duration,
                srpe: intensity,
              });
            }
          });
        }

        const weeklyLogsGrouped = Array.from(groupedByDateMap.values()).slice(0, 7);

        const acwrRaw = Number(
          rawWorkload.acwr_ratio ??
          rawWorkload.calculated_acwr ??
          rawWorkload.acwr ??
          0
        );
        const acute7 = Number(
          rawWorkload.acute_load_7d ??
          rawWorkload.current_7day_acute_load ??
          rawWorkload.acute_load ??
          rawWorkload.acute_load_7day_avg ??
          0
        );
        const chronic28 = Number(
          rawWorkload.chronic_load_28d ??
          rawWorkload.current_28day_chronic_load ??
          rawWorkload.chronic_load ??
          rawWorkload.chronic_load_28day_avg ??
          0
        );
        const computedAcwr = acwrRaw > 0
          ? acwrRaw
          : (chronic28 > 0 && acute7 > 0 ? Number((acute7 / chronic28).toFixed(2)) : 0);

        const workloadAnalyticsObj = {
          ...rawWorkload,
          acute_load_7day_avg: acute7,
          chronic_load_28day_avg: chronic28,
          current_7day_acute_load: acute7,
          current_28day_chronic_load: chronic28,
          calculated_acwr: computedAcwr,
          acwr_ratio: computedAcwr,
          workout_score: Number(rawWorkload.workout_score ?? rawWorkload.latest_daily_load ?? acute7 ?? 0),
          fatigue_meter: Number(rawWorkload.fatigue_meter ?? computedAcwr ?? 0),
          routine_score: Number(rawWorkload.routine_score ?? rawWorkload.monotony ?? 0),
          body_stress_pts: Number(rawWorkload.body_stress_pts ?? rawWorkload.strain ?? 0),
          target_7day_effort_pts: Number(rawWorkload.target_7day_effort_pts ?? rawWorkload.weekly_target ?? 0),
          target_intensity: Number(rawWorkload.target_intensity ?? rawWorkload.target_srpe ?? 0),
          weekly_logs: weeklyLogsGrouped,
        };

        const sportCategory = (
          profileRes?.sport_type ||
          profileRes?.category ||
          homeData?.sport_type ||
          homeData?.sport_category ||
          homeData?.category ||
          raw.sport_type ||
          raw.category ||
          raw.sport_category ||
          raw.sport ||
          account?.category ||
          "BASKETBALL"
        ).toUpperCase();
        const isSwim = sportCategory.includes("SWIM");
        const isTrack = sportCategory.includes("TRACK") || sportCategory.includes("FIELD");

        let finishTime = "00.00s";
        if (stats.best_time_formatted) finishTime = String(stats.best_time_formatted);
        else if (stats.finish_time_ms) finishTime = `${(Number(stats.finish_time_ms) / 1000).toFixed(2)}s`;
        else if (stats.best_time) finishTime = `${stats.best_time}s`;
        else if (stats.finish_time) finishTime = `${stats.finish_time}s`;

        let splitTime = "00.00s";
        if (stats.split_time_formatted) splitTime = String(stats.split_time_formatted);
        else if (stats.split_times_ms) splitTime = `${(Number(stats.split_times_ms) / 1000).toFixed(2)}s`;
        else if (stats.split_time) splitTime = `${stats.split_time}s`;

        let sprintTime = "00.00s";
        if (stats.top_sprint_formatted) sprintTime = String(stats.top_sprint_formatted);
        else if (stats.finish_time_ms) sprintTime = `${(Number(stats.finish_time_ms) / 1000).toFixed(2)}s`;
        else if (stats.top_sprint_time) sprintTime = `${stats.top_sprint_time}s`;
        else if (stats.best_time) sprintTime = `${stats.best_time}s`;

        const swimDist = Number(stats.total_distance_m ?? stats.distance_meters ?? stats.distance ?? stats.total_distance ?? 0);
        const trackDist = Number(stats.top_distance_m ?? stats.distance_meters ?? stats.distance ?? 0);
        let pace = "0:00";
        if (stats.average_pace) pace = String(stats.average_pace);
        else if (stats.split_times_ms) pace = `${(Number(stats.split_times_ms) / 1000).toFixed(2)}s`;
        else if (stats.pace) pace = String(stats.pace);

        const turnEff = Number(stats.turn_efficiency_pct ?? stats.turn_efficiency ?? stats.efficiency ?? stats.fg_pct ?? 0);
        const strokeEff = Number(stats.stroke_efficiency_pct ?? stats.stroke_efficiency ?? stats.consistency ?? stats.ft_pct ?? 0);
        const swimHistory = stats.recent_swim_times || stats.recent_times || stats.last_races || stats.last_5_games_scores || [];
        const trackHistory = stats.recent_track_marks || stats.recent_marks || stats.last_events || stats.last_5_games_scores || [];

        const teamObj = teamRes?.team || {};
        const coachObj = teamRes?.coach || {};
        let docList = (raw.eligible_documents && raw.eligible_documents.length > 0)
          ? raw.eligible_documents
          : (raw.documents && raw.documents.length > 0)
            ? raw.documents
            : [];

        const targetId = raw.athlete_id || raw.user_id || raw.id;
        const cleanId = targetId ? String(targetId).replace(/^ath_/, "") : "";

        // Check local AsyncStorage cache for uploaded documents first
        if (cleanId) {
          try {
            const cachedDocsRaw = await AsyncStorage.getItem(`atleta_offline_eligible_docs_${cleanId}`);
            if (cachedDocsRaw) {
              const parsedDocs = JSON.parse(cachedDocsRaw);
              if (Array.isArray(parsedDocs) && parsedDocs.length > 0) {
                docList = parsedDocs;
              }
            }
          } catch (_) {}
        }

        let dData: any = null;
        let uData: any = null;
        if (cleanId) {
          const cachedAthleteDocs = directAthleteDocCache.get(cleanId);
          if (cachedAthleteDocs && Date.now() - cachedAthleteDocs.timestamp < FIRESTORE_LOOKUP_TTL_MS) {
            dData = cachedAthleteDocs.dData;
            uData = cachedAthleteDocs.uData;
          } else {
            try {
              const [d1, d2, uDocSnap] = await Promise.all([
                getDoc(doc(db, "Athlete_Profiles", `ath_${cleanId}`)).catch(() => null),
                getDoc(doc(db, "Athlete_Profiles", cleanId)).catch(() => null),
                getDoc(doc(db, "Users", cleanId)).catch(() => null),
              ]);
              dData = (d1 && d1.exists()) ? d1.data() : (d2 && d2.exists()) ? d2.data() : null;
              uData = (uDocSnap && uDocSnap.exists()) ? uDocSnap.data() : null;
              directAthleteDocCache.set(cleanId, { dData, uData, timestamp: Date.now() });
            } catch (_) {}
          }

          if (docList.length === 0) {
            if (dData?.eligible_documents && Array.isArray(dData.eligible_documents) && dData.eligible_documents.length > 0) {
              docList = dData.eligible_documents;
            } else if (dData?.documents && Array.isArray(dData.documents) && dData.documents.length > 0) {
              docList = dData.documents;
            }
          }
        }

        // Dynamically resolve athlete's assigned team ID from Firestore profile
        const athleteTeamId =
          dData?.team_id ||
          dData?.teamId ||
          dData?.current_affiliation?.team_id ||
          uData?.team_id ||
          uData?.teamId ||
          uData?.current_affiliation?.team_id ||
          raw.team_id ||
          raw.teamId ||
          raw.current_affiliation?.team_id ||
          teamObj.team_id ||
          teamRes?.team_id ||
          homeRes?.current_team_summary?.team_id ||
          "";

        // Query Firestore Teams collection dynamically for the live team document
        let dynamicTeamData: any = null;
        if (athleteTeamId) {
          const cachedTeam = directTeamDocCache.get(athleteTeamId);
          if (cachedTeam && Date.now() - cachedTeam.timestamp < FIRESTORE_LOOKUP_TTL_MS) {
            dynamicTeamData = cachedTeam.data;
          } else {
            try {
              const teamDocSnap = await getDoc(doc(db, "Teams", athleteTeamId)).catch(() => null);
              if (teamDocSnap && teamDocSnap.exists()) {
                dynamicTeamData = teamDocSnap.data();
                directTeamDocCache.set(athleteTeamId, { data: dynamicTeamData, timestamp: Date.now() });
              }
            } catch (tErr) {
              console.warn("Dynamic team fetch notice:", tErr);
            }
          }
        }

        const finalTeamId = athleteTeamId;
        const finalTeamName =
          dynamicTeamData?.team_name ||
          dynamicTeamData?.name ||
          teamObj.team_name ||
          teamRes?.team_name ||
          raw.current_affiliation?.team_name ||
          homeRes?.current_team_summary?.team_name ||
          (finalTeamId ? "Assigned Team" : "Unassigned Team");

        const finalSportType = (
          dynamicTeamData?.sport_type ||
          teamObj.sport_type ||
          raw.current_affiliation?.sport_type ||
          raw.sport_type ||
          sportCategory
        ).toUpperCase() as any;

        const finalDivision =
          dynamicTeamData?.division ||
          teamObj.division ||
          raw.current_affiliation?.division ||
          raw.division ||
          "";

        const finalLogoUrl =
          dynamicTeamData?.logo_url ||
          dynamicTeamData?.banner_url ||
          dynamicTeamData?.team_logo ||
          teamObj.logo_url ||
          teamObj.banner_url ||
          teamObj.team_logo ||
          raw.current_affiliation?.logo_url ||
          "";

        let coachId =
          dynamicTeamData?.head_coach?.coach_id ||
          dynamicTeamData?.coach_id ||
          coachObj.coach_id ||
          raw.current_affiliation?.head_coach?.coach_id ||
          "";

        let coachName =
          dynamicTeamData?.head_coach?.full_name ||
          coachObj.full_name ||
          raw.current_affiliation?.head_coach?.full_name ||
          homeRes?.current_team_summary?.coach_name ||
          "No Coach Assigned";

        let coachRole =
          dynamicTeamData?.head_coach?.role_title ||
          coachObj.current_institution ||
          raw.current_affiliation?.head_coach?.role_title ||
          "Head Coach";

        let coachExp =
          dynamicTeamData?.head_coach?.years_experience ||
          raw.current_affiliation?.head_coach?.years_experience ||
          "0 Years";

        let coachQuote =
          dynamicTeamData?.head_coach?.quote ||
          dynamicTeamData?.head_coach?.coachingPhilosophy ||
          raw.current_affiliation?.head_coach?.quote ||
          "";

        let coachAvatar =
          dynamicTeamData?.head_coach?.avatar_url ||
          coachObj.avatar_url ||
          coachObj.profile_image ||
          raw.current_affiliation?.head_coach?.avatar_url ||
          "";

        if (coachId) {
          const rawCid = String(coachId).replace(/^coach_/, "");
          const canonicalCid = String(coachId).startsWith("coach_") ? coachId : `coach_${rawCid}`;
          const cachedCoach = directCoachDocCache.get(canonicalCid);
          let liveCoach = (cachedCoach && Date.now() - cachedCoach.timestamp < FIRESTORE_LOOKUP_TTL_MS) ? cachedCoach.data : null;

          if (!liveCoach) {
            try {
              const [cDoc, uDocCoach] = await Promise.all([
                getDoc(doc(db, "Coach_Profiles", canonicalCid)).catch(() => null),
                getDoc(doc(db, "Users", rawCid)).catch(() => null),
              ]);
              liveCoach = (cDoc && cDoc.exists()) ? cDoc.data() : (uDocCoach && uDocCoach.exists()) ? uDocCoach.data() : null;
              if (liveCoach) {
                directCoachDocCache.set(canonicalCid, { data: liveCoach, timestamp: Date.now() });
              }
            } catch (_) {}
          }

          if (liveCoach) {
            coachName = (liveCoach.full_name || `${liveCoach.first_name || ""} ${liveCoach.last_name || ""}`.trim() || coachName).toUpperCase();
            coachRole = liveCoach.role_title || liveCoach.current_institution || coachRole;
            coachExp = liveCoach.years_experience || liveCoach.years_of_experience ? `${liveCoach.years_experience || liveCoach.years_of_experience} Years` : coachExp;
            coachQuote = liveCoach.coachingPhilosophy || liveCoach.coaching_philosophy || liveCoach.philosophy || liveCoach.quote || coachQuote;
            coachAvatar = liveCoach.avatar_url || liveCoach.profile_image || coachAvatar;
          }
        }

        const resolvedProvince = (raw.province || raw.location || raw.user?.province || raw.regional_affiliation || "").replace(/,\s*PH(ILIPPINES)?$/i, "").trim().toUpperCase() || "CAMARINES SUR";

        const mappedProfile: AthleteProfile = {
          athlete_id: raw.athlete_id || raw.user_id || "ath_me",
          first_name: (raw.first_name || raw.user?.first_name || "").toUpperCase(),
          last_name: (raw.last_name || raw.user?.last_name || "").toUpperCase(),
          birthdate: raw.birthdate || raw.birth_date || raw.user?.birthdate || "",
          gender: (raw.gender || raw.user?.gender || "").toUpperCase(),
          province: resolvedProvince,
          category: sportCategory as any,
          sport_type: sportCategory,
          height_cm: Number(phys.height_cm ?? phys.height ?? raw.height_cm ?? raw.height ?? 0),
          weight_kg: Number(phys.weight_kg ?? phys.weight ?? raw.weight_kg ?? raw.weight ?? 0),
          wingspan_cm: Number(phys.wingspan_cm ?? phys.wingspan ?? raw.wingspan_cm ?? raw.wingspan ?? 0),
          vertical_cm: Number(phys.vertical_cm ?? phys.vertical_jump_cm ?? raw.vertical_cm ?? raw.vertical_jump_cm ?? 0),
          vertical_leap_in: Number(phys.vertical_leap_in ?? raw.vertical_leap_in ?? raw.vertical_leap ?? (phys.vertical_cm ? Math.round(Number(phys.vertical_cm) / 2.54) : 0)),
          stats: raw.stats || {},
          averages: raw.averages || {},
          recruitment_status: raw.recruitment_status || "AVAILABLE",
          leaderboard_rank: raw.leaderboard_rank || "N/A",
          current_affiliation: {
            team_id: finalTeamId,
            team_name: finalTeamName,
            sport_type: finalSportType,
            division: finalDivision,
            logo_url: finalLogoUrl,
            head_coach: {
              coach_id: coachId,
              full_name: coachName.toUpperCase(),
              role_title: coachRole,
              years_experience: coachExp,
              quote: coachQuote,
              avatar_url: coachAvatar,
            },
            is_verified: Boolean(finalTeamId || (raw.current_affiliation?.is_verified ?? raw.is_verified)),
          },
          analytics: {
            points_per_game: Number(
              homeData?.personal_analytics?.ppg ||
              homeRes?.personal_analytics?.ppg ||
              statsRes?.career_averages?.ppg ||
              stats.points_per_game ||
              stats.ppg ||
              stats.points ||
              raw.averages?.ppg ||
              0
            ),
            assists_per_game: Number(
              homeData?.personal_analytics?.apg ||
              homeRes?.personal_analytics?.apg ||
              statsRes?.career_averages?.apg ||
              stats.assists_per_game ||
              stats.apg ||
              stats.assists ||
              stats.ast ||
              raw.averages?.apg ||
              raw.averages?.ast ||
              0
            ),
            rebounds_per_game: Number(
              homeData?.personal_analytics?.rpg ||
              homeRes?.personal_analytics?.rpg ||
              statsRes?.career_averages?.rpg ||
              stats.rebounds_per_game ||
              stats.rpg ||
              stats.rebounds ||
              stats.reb ||
              raw.averages?.rpg ||
              raw.averages?.reb ||
              0
            ),
            field_goal_percentage: Number(
              homeData?.shooting_efficiency?.fg_pct ||
              homeRes?.shooting_efficiency?.fg_pct ||
              statsRes?.shooting_accuracy_percentages?.fg_pct ||
              raw.shooting_efficiency?.fg_pct ||
              raw.averages?.fg_percentage ||
              raw.averages?.fg_pct ||
              stats.field_goal_percentage ||
              stats.fg_pct ||
              stats.fg_percentage ||
              0
            ),
            free_throw_percentage: Number(
              homeData?.shooting_efficiency?.ft_pct ||
              homeRes?.shooting_efficiency?.ft_pct ||
              statsRes?.shooting_accuracy_percentages?.ft_pct ||
              raw.shooting_efficiency?.ft_pct ||
              raw.averages?.ft_percentage ||
              raw.averages?.ft_pct ||
              stats.free_throw_percentage ||
              stats.ft_pct ||
              stats.ft_percentage ||
              0
            ),
            last_5_games_scores: (() => {
              const candidates = [
                homeData?.last_5_games_scores,
                homeData?.five_game_trend,
                homeRes?.last_5_games_scores,
                homeRes?.five_game_trend,
                statsRes?.last_5_games_scores,
                statsRes?.recent_scores,
              ];

              for (const candidate of candidates) {
                if (Array.isArray(candidate) && candidate.length > 0) {
                  const cleaned = candidate
                    .map(Number)
                    .filter((s) => typeof s === "number" && !isNaN(s) && s >= 0);
                  if (cleaned.length > 0) {
                    return cleaned.slice(-10);
                  }
                }
              }

              return [];
            })(),
            // Swimming
            best_time_formatted: finishTime,
            split_time_formatted: splitTime,
            total_distance_m: swimDist,
            lap_count: Number(stats.lap_count ?? 0),
            turn_efficiency_pct: turnEff,
            stroke_efficiency_pct: strokeEff,
            recent_swim_times: swimHistory,
            // Track & Field
            top_sprint_formatted: sprintTime,
            top_distance_m: trackDist,
            average_pace: pace,
            recent_track_marks: trackHistory,
          },
          avatar_url: raw.avatar_url || raw.user?.avatar_url || "",
          workload_analytics: workloadAnalyticsObj,
          eligible_documents: (docList && docList.length > 0)
            ? docList
            : (profile?.eligible_documents && profile.eligible_documents.length > 0)
              ? profile.eligible_documents
              : [],
          past_teams: (homeData?.past_teams && homeData.past_teams.length > 0)
            ? homeData.past_teams
            : (profileRes?.past_teams && profileRes.past_teams.length > 0)
              ? profileRes.past_teams
              : (raw.past_teams || []),
          advanced_coach_stats:
            homeData?.advanced_coach_stats ||
            profileRes?.advanced_coach_stats ||
            statsRes?.advanced_coach_stats ||
            raw.advanced_coach_stats ||
            undefined,
          match_progression:
            homeData?.match_progression ||
            profileRes?.match_progression ||
            statsRes?.match_progression ||
            raw.match_progression ||
            undefined,
          auth_provider: raw.provider || raw.auth_provider || raw.user?.provider || "password",
          sports: Array.isArray(homeData?.sports) && homeData.sports.length > 0
            ? homeData.sports
            : Array.isArray(profileRes?.sports) && profileRes.sports.length > 0
              ? profileRes.sports
              : Array.isArray(dData?.sports) && dData.sports.length > 0
                ? dData.sports
                : Array.isArray(uData?.sports) && uData.sports.length > 0
                  ? uData.sports
                  : Array.isArray(raw.sports) && raw.sports.length > 0
                    ? raw.sports
                    : undefined,
          stats_by_sport:
            homeData?.stats_by_sport ||
            profileRes?.stats_by_sport ||
            dData?.stats_by_sport ||
            uData?.stats_by_sport ||
            raw.stats_by_sport ||
            undefined,
        };
        setProfile(mappedProfile);
      }

      // Sync notification state if available
      const items: NotificationItem[] = [];
      const apiInquiries = inqRes?.inquiries || (Array.isArray(inqRes) ? inqRes : []);
      const apiNotifs = notifRes?.notifications || (Array.isArray(notifRes) ? notifRes : []);
      const processedInquiryIds = new Set<string>();

      // 1. Process API recruitment inquiries first
      apiInquiries.forEach((inq: any) => {
        const scoutId = inq.scout_id || inq.id;
        if (!scoutId || processedInquiryIds.has(scoutId)) return;
        processedInquiryIds.add(scoutId);

        const rawStatus = (inq.offer_status || "Sent").toUpperCase();
        const mappedStatus = rawStatus.includes("ACCEPT") ? "ACCEPTED" : rawStatus.includes("DECLIN") ? "DECLINED" : "PENDING";
        const isSentByAthlete = inq.initiated_by && (inq.initiated_by === inq.athlete_id || inq.initiated_by !== inq.coach_scout_id);
        if (isSentByAthlete && mappedStatus === "PENDING") return;

        const coachName = inq.coach_name || inq.sender_name || inq.sender?.name || inq.coach?.full_name || "Coach";
        const teamName = inq.current_institution || inq.team_name || inq.institution || "Varsity Program";
        const sportName = (inq.sport_type || "BASKETBALL").toUpperCase();

        items.push({
          id: scoutId,
          type: "RECRUITMENT_INQUIRY",
          date_group: "TODAY",
          read_status: mappedStatus !== "PENDING",
          sender: {
            name: coachName,
            role_category: `${sportName} Inquiry`,
          },
          title: isSentByAthlete ? `Inquiry ${mappedStatus}` : `Recruitment Inquiry from Coach ${coachName}`,
          message_body: inq.offer_message || inq.message || `Coach ${coachName} from ${teamName} sent you a recruitment inquiry.`,
          action_label: "View Inquiry",
          inquiry_details: {
            inquiry_id: scoutId,
            coach_id: inq.coach_scout_id || inq.coach_id || "",
            coach_name: coachName,
            role_title: "Head Coach",
            team_name: teamName,
            sport: sportName,
            message: inq.offer_message || inq.message || `Coach ${coachName} has sent you a formal recruitment proposal.`,
            status: mappedStatus,
            is_sent_by_me: Boolean(isSentByAthlete),
          },
        });
      });

      // 2. Process general notifications
      apiNotifs.forEach((n: any) => {
        const rawType = n.type || "ACTION_REQUIRED";
        const isRecruitment = rawType.includes("INQUIRY") || rawType.includes("RECRUITMENT");

        const specificScoutId = n.metadata?.scout_id || n.scout_id;
        if (isRecruitment && specificScoutId && processedInquiryIds.has(specificScoutId)) {
          return;
        }

        const notifId = n.notification_id || n.id || `notif_${Math.random()}`;
        if (processedInquiryIds.has(notifId)) return;
        processedInquiryIds.add(notifId);

        const coachName = n.sender_name || n.sender?.name || n.metadata?.coach_name || n.metadata?.sender_name || "Coach";
        const teamName = n.metadata?.current_institution || n.metadata?.team_name || "Varsity Program";
        const sportName = (n.metadata?.sport_type || "Basketball").toUpperCase();

        const rawTitleLower = String(n.title || "").toLowerCase();
        const rawMsgLower = String(n.message || n.message_body || "").toLowerCase();
        const isRosterUpdate = rawTitleLower.includes("roster") || rawMsgLower.includes("active roster") || rawMsgLower.includes("past teams");
        items.push({
          id: notifId,
          type: isRecruitment ? "RECRUITMENT_INQUIRY" : "ACTION_REQUIRED",
          date_group: "TODAY",
          read_status: Boolean(n.is_read),
          sender: isRecruitment ? {
            name: coachName,
            role_category: `${sportName} Inquiry`,
          } : undefined,
          title: n.title || (isRecruitment ? `Recruitment Inquiry from Coach ${coachName}` : "Action Required"),
          message_body: n.message || n.message_body || (isRecruitment ? `Coach ${coachName} sent you a recruitment inquiry.` : ""),
          action_label: isRecruitment ? "View Inquiry" : isRosterUpdate ? "View Past Teams" : "Upload Now",
          inquiry_details: isRecruitment ? {
            inquiry_id: n.metadata?.scout_id || notifId,
            coach_id: n.metadata?.coach_id || n.sender_id || "",
            coach_name: coachName,
            role_title: "Head Coach",
            team_name: teamName,
            sport: sportName,
            message: n.metadata?.message || n.message || `Coach ${coachName} has sent you a formal recruitment proposal.`,
            status: "PENDING",
            is_sent_by_me: false,
          } : undefined,
        });
      });

      setNotifications(items);
    } catch (error) {
      // Token authentication fallback
    } finally {
      setLoading(false);
    }
  }, []);

  const handleAthleteRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refreshAthleteData(false);
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshAthleteData]);

  useEffect(() => {
    // 1. Immediately hydrate cached profile so dashboard is responsive in <10ms
    (async () => {
      try {
        const cached = await getAthleteProfileOfflineFirst();
        if (cached && (cached.athlete_id || cached.first_name)) {
          setProfile((prev) => ({ ...prev, ...cached }));
          setLoading(false);
        }
      } catch (_) {}
    })();

    // 2. Fetch live athlete data
    refreshAthleteData(true);
  }, [refreshAthleteData]);

  useEffect(() => {
    if (activeTab === "HOME" || activeTab === "PROFILE") {
      refreshAthleteData(false);
    }
  }, [activeTab, refreshAthleteData]);

  const sanitizeFirestoreData = (val: any): any => {
    if (val === undefined || val === null) return null;
    if (Array.isArray(val)) {
      return val.map(sanitizeFirestoreData).filter((v) => v !== undefined);
    }
    if (typeof val === "object" && !(val instanceof Date)) {
      const res: Record<string, any> = {};
      for (const [k, v] of Object.entries(val)) {
        if (v !== undefined) {
          const cleaned = sanitizeFirestoreData(v);
          if (cleaned !== undefined) {
            res[k] = cleaned;
          }
        }
      }
      return res;
    }
    return val;
  };

  const handleUpdateProfile = (updatedProfile: AthleteProfile) => {
    setProfile(updatedProfile);
    AsyncStorage.setItem(OFFLINE_ATHLETE_PROFILE_CACHE_KEY, JSON.stringify(updatedProfile)).catch(() => null);

    const athleteUid = updatedProfile.athlete_id || (updatedProfile as any).user_id || account?.uid;
    const cleanId = athleteUid ? String(athleteUid).replace(/^ath_/, "") : "";

    // Update AccountContext locally without firing duplicate REST PATCHes or duplicate Firestore writes
    updateAccount(
      {
        first_name: updatedProfile.first_name,
        last_name: updatedProfile.last_name,
        birthdate: updatedProfile.birthdate,
        gender: updatedProfile.gender,
        province: updatedProfile.province,
        category: updatedProfile.category,
        sport_type: updatedProfile.category,
        height_cm: updatedProfile.height_cm,
        weight_kg: updatedProfile.weight_kg,
        wingspan_cm: updatedProfile.wingspan_cm,
        vertical_cm: updatedProfile.vertical_cm,
        avatar_url: updatedProfile.avatar_url,
        eligible_documents: updatedProfile.eligible_documents,
      },
      { skipApiSync: true }
    ).catch(() => null);

    if (cleanId) {
      directAthleteDocCache.delete(cleanId);
    }
  };

  const handleUploadDocumentFromNotification = (docInfo: {
    document_name: string;
    required_type: string;
    fileName: string;
    fileUri?: string;
  }) => {
    const todayStr = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).toUpperCase();

    const currentDocs = profile.eligible_documents || DEFAULT_ELIGIBLE_DOCS;
    let found = false;

    const updatedDocs = currentDocs.map((docItem) => {
      const isMatchCategory =
        docItem.category === docInfo.required_type ||
        (docInfo.required_type === "BIRTH_CERTIFICATE" && docItem.category === "BIRTH_CERTIFICATE");
      const isMatchTitle =
        docItem.title.toLowerCase().includes("psa") ||
        docItem.title.toLowerCase().includes("birth") ||
        docItem.title.toLowerCase().includes(docInfo.document_name.toLowerCase());

      if (isMatchCategory || isMatchTitle) {
        found = true;
        return {
          ...docItem,
          fileName: docInfo.fileName,
          fileUri: docInfo.fileUri,
          status: "UPLOADED" as const,
          uploadedAt: todayStr,
        };
      }
      return docItem;
    });

    if (!found) {
      updatedDocs.push({
        id: `doc_${Date.now()}`,
        title: docInfo.document_name,
        category: (docInfo.required_type as any) || "OTHER",
        fileName: docInfo.fileName,
        fileUri: docInfo.fileUri,
        status: "UPLOADED" as const,
        uploadedAt: todayStr,
      });
    }

    const updatedProfile: AthleteProfile = {
      ...profile,
      eligible_documents: updatedDocs,
    };

    setProfile(updatedProfile);
    AsyncStorage.setItem(OFFLINE_ATHLETE_PROFILE_CACHE_KEY, JSON.stringify(updatedProfile)).catch(() => null);

    const athleteUid = updatedProfile.athlete_id || (updatedProfile as any).user_id;
    if (athleteUid) {
      try {
        const cleanId = String(athleteUid).replace(/^ath_/, "");
        const canonicalId = String(athleteUid).startsWith("ath_") ? athleteUid : `ath_${cleanId}`;
        const payload = sanitizeFirestoreData({
          eligible_documents: updatedDocs,
          updated_at: new Date().toISOString(),
        });
        setDoc(doc(db, "Athlete_Profiles", canonicalId), payload, { merge: true }).catch(() => null);
      } catch (err) {
        console.warn("AthleteHomePage handleUploadDocumentFromNotification setDoc error:", err);
      }
    }

    refreshAthleteData(false);
  };

  const insets = useSafeAreaInsets();
  const headerTopPadding = Math.max(insets.top, 16) + 10;

  const unreadCount = notifications.filter((n) => !n.read_status).length;

  if (showNotifications) {
    return (
      <NotificationPage
        onBack={() => setShowNotifications(false)}
        notifications={notifications.length > 0 ? notifications : undefined}
        onNotificationsChange={setNotifications}
        onUploadDocumentSuccess={handleUploadDocumentFromNotification}
      />
    );
  }

  if (loading) {
    return <AthleteHomePageSkeleton />;
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Top Header Bar */}
      {!hideParentBars && (
        <View style={[styles.topHeaderBar, { paddingTop: headerTopPadding }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <AtletaAnimatedLogo size={30} showGlow={false} pulse={false} />
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 20,
                fontWeight: "900",
                letterSpacing: 2.5,
                includeFontPadding: false,
              }}
            >
              ATLETA
            </Text>
          </View>
          <Pressable
            style={styles.notificationButton}
            onPress={() => setShowNotifications(true)}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityLabel="Notifications"
          >
            <Image
              source={require("../../../../assets/notification.png")}
              style={styles.notificationIcon}
              resizeMode="contain"
            />
            {unreadCount > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      )}

      {/* Main Active Screen Body */}
      <View style={[styles.screenContainer, { paddingTop: !hideParentBars ? headerTopPadding + 74 : 0 }]}>
        {activeTab === "HOME" &&
          (dashboardScreen === "TEAM_PROFILE" ? (
            <TeamProfileScreen
              teamId={profile.current_affiliation?.team_id}
              onBack={() => {
                setDashboardScreen("HOME_MAIN");
                setHideParentBars(false);
              }}
              onViewCoachProfile={(coachId) => {
                if (coachId) setSelectedCoachId(coachId);
                setDashboardScreen("COACH_PROFILE");
                setHideParentBars(true);
              }}
            />
          ) : dashboardScreen === "COACH_PROFILE" ? (
            <CoachProfileScreen
              coachId={selectedCoachId || profile.current_affiliation?.head_coach?.coach_id}
              onBack={() => {
                setDashboardScreen("HOME_MAIN");
                setHideParentBars(false);
              }}
            />
          ) : loading ? (
            <AthleteHomePageSkeleton />
          ) : (
            <HomeAnalyticsPage
              profile={profile}
              loading={loading}
              onRefresh={handleAthleteRefresh}
              isRefreshing={isRefreshing}
              onNavigateToProfile={() => setActiveTab("PROFILE")}
              onNavigateToCoaches={() => setActiveTab("COACHES")}
              onNavigateToTeamProfile={() => {
                setDashboardScreen("TEAM_PROFILE");
                setHideParentBars(true);
              }}
              onViewCoachProfile={(coachId) => {
                if (coachId) setSelectedCoachId(coachId);
                setDashboardScreen("COACH_PROFILE");
                setHideParentBars(true);
              }}
            />
          ))}

        {activeTab === "PROFILE" && (
          <AthleteProfilePage
            profile={profile}
            onUpdateProfile={handleUpdateProfile}
            onLogout={onLogout}
            loading={loading}
            onRefresh={handleAthleteRefresh}
            isRefreshing={isRefreshing}
          />
        )}

        {activeTab === "COACHES" && (
          <Teams
            onNavigateTab={(tab) => setActiveTab(tab)}
            onScreenStateChange={(isSubScreen) => setHideParentBars(isSubScreen)}
            athleteCategory={profile.category}
            onRefresh={handleAthleteRefresh}
            isRefreshing={isRefreshing}
          />
        )}
      </View>

      {/* Bottom Navigation Bar */}
      {!hideParentBars && (
        <View style={styles.bottomTabBar}>
        {/* HOME TAB */}
        <Pressable
          style={styles.tabButton}
          onPress={() => setActiveTab("HOME")}
        >
          <Image
            source={require("../../../../assets/Home.png")}
            style={[
              styles.tabIcon,
              activeTab === "HOME" ? styles.tabIconActive : styles.tabIconInactive,
            ]}
            resizeMode="contain"
          />
          <Text
            style={[
              styles.tabLabel,
              activeTab === "HOME" ? styles.tabLabelActive : styles.tabLabelInactive,
            ]}
          >
            HOME
          </Text>
        </Pressable>

        {/* COACHES TAB */}
        <Pressable
          style={styles.tabButton}
          onPress={() => setActiveTab("COACHES")}
        >
          <Image
            source={require("../../../../assets/Coaches.png")}
            style={[
              styles.tabIcon,
              activeTab === "COACHES" ? styles.tabIconActive : styles.tabIconInactive,
            ]}
            resizeMode="contain"
          />
          <Text
            style={[
              styles.tabLabel,
              activeTab === "COACHES" ? styles.tabLabelActive : styles.tabLabelInactive,
            ]}
          >
            COACHES
          </Text>
        </Pressable>

        {/* PROFILE TAB */}
        <Pressable
          style={styles.tabButton}
          onPress={() => setActiveTab("PROFILE")}
        >
          <Image
            source={require("../../../../assets/profile.png")}
            style={[
              styles.tabIcon,
              activeTab === "PROFILE" ? styles.tabIconActive : styles.tabIconInactive,
            ]}
            resizeMode="contain"
          />
          <Text
            style={[
              styles.tabLabel,
              activeTab === "PROFILE" ? styles.tabLabelActive : styles.tabLabelInactive,
            ]}
          >
            PROFILE
          </Text>
        </Pressable>
      </View>
      )}
    </View>
  );
}

export function AthleteHomePage(props: AthleteHomePageProps) {
  return (
    <CoachesProvider>
      <AthleteHomePageContent {...props} />
    </CoachesProvider>
  );
}

export const AthleteMainPage = AthleteHomePage;

