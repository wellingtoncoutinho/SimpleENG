import React, { useState, useEffect } from 'react';
import {
  Calendar,
  PlusCircle,
  Zap,
  BookOpen,
  Sun,
  Moon,
  Award,
  User as UserIcon,
  LogIn,
  UserPlus,
} from 'lucide-react';
import { LessonPayload } from './types/lesson';
import { UserProfile, DEFAULT_USER } from './types/user';
import { WeeklyPlan, LessonBlock } from './types/weeklyPlan';
import { VerbTenseId, VerbTensesProgressMap } from './types/verbTenses';
import { BENCHMARK_DATING_LESSON } from './data/presetLessons';
import { buildWeeklyPlan, isPlanDeprecated, upgradePlanExercises } from './utils/curriculumBuilder';
import { WeeklyPlannerView } from './components/WeeklyPlannerView';
import { WeeklyPlanCreator } from './components/WeeklyPlanCreator';
import { LessonGenerator } from './components/LessonGenerator';
import { LessonPlayer } from './components/LessonPlayer';
import { TellYourDayView } from './components/TellYourDayView';
import { VerbTensesView } from './components/VerbTensesView';
import { LearnerMascot } from './components/LearnerMascot';
import { BrandLogo } from './components/BrandLogo';
import { StreakBadge } from './components/StreakBadge';
import { UserProfileModal } from './components/UserProfileModal';
import { AuthModal } from './components/AuthModal';
import { LoginScreen } from './components/LoginScreen';
import { OnboardingTour } from './components/OnboardingTour';
import { soundEffects } from './utils/audio';
import { Language, translations } from './utils/i18n';
import {
  logoutUser,
  subscribeToAuthChanges,
  saveUserProfileToCloud,
  saveWeeklyPlanToCloud,
  loadWeeklyPlanFromCloud,
} from './services/authService';

type AppView = 'weekly_planner' | 'weekly_creator' | 'generator' | 'verb_tenses' | 'player' | 'tell_your_day';

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('talktune_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.appLanguage) return parsed.appLanguage;
      }
    } catch {
      // ignore
    }
    return 'pt';
  });
  const [currentView, setCurrentView] = useState<AppView>('weekly_planner');
  const [activeLesson, setActiveLesson] = useState<LessonPayload | null>(null);
  const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(false);
  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [showTour, setShowTour] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [activeBlockContext, setActiveBlockContext] = useState<{
    dayIndex: number;
    blockId: string;
  } | null>(null);

  // Verb Tenses Study Progress (persisted in localStorage)
  const [verbTensesProgress, setVerbTensesProgress] = useState<VerbTensesProgressMap>(() => {
    try {
      const saved = localStorage.getItem('simpleeng_verb_tenses_progress');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {};
  });

  const handleUpdateVerbProgress = (
    moduleId: VerbTenseId,
    update: Partial<{
      lessonRead: boolean;
      completedCount: number;
      bestAccuracy: number;
      lastPracticedAt: string;
    }>
  ) => {
    setVerbTensesProgress((prev) => {
      const current = prev[moduleId] || {
        lessonRead: false,
        completedCount: 0,
        bestAccuracy: 0,
      };
      const next: VerbTensesProgressMap = {
        ...prev,
        [moduleId]: {
          ...current,
          ...update,
        },
      };
      try {
        localStorage.setItem('simpleeng_verb_tenses_progress', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Dark Mode State
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const savedTheme = localStorage.getItem('simpleeng_theme');
      if (savedTheme) return savedTheme === 'dark';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      if (isDark) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('simpleeng_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('simpleeng_theme', 'light');
      }
    } catch {
      // ignore
    }
  }, [isDark]);

  const toggleDarkMode = () => {
    soundEffects.playTap();
    setIsDark((prev) => !prev);
  };

  // User Profile State (persisted in localStorage with cloud sync)
  const [user, setUser] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem('simpleeng_user') || localStorage.getItem('talktune_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.email) {
          if ((parsed.lessonsCompleted || 0) === 0) {
            parsed.streakDays = 0;
          }
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_USER;
  });

  // Weekly Plan State (Clean default: starts null if user never created one!)
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlan | null>(() => {
    try {
      const saved =
        localStorage.getItem('simpleeng_weekly_plan') ||
        localStorage.getItem('talktune_weekly_plan');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.days && parsed.days.length > 0 && parsed.days[0].shortDayName) {
          if (isPlanDeprecated(parsed)) {
            const upgraded = upgradePlanExercises(parsed);
            try {
              localStorage.setItem('simpleeng_weekly_plan', JSON.stringify(upgraded));
              localStorage.setItem('talktune_weekly_plan', JSON.stringify(upgraded));
            } catch {}
            return upgraded;
          }
          return parsed;
        }
        if (parsed && parsed.topic && parsed.parsedItems && parsed.parsedItems.length > 0) {
          const fresh = buildWeeklyPlan(
            parsed.topic,
            parsed.cefrLevel || 'B2',
            parsed.parsedItems || [],
            parsed.classDay || 'Quarta-feira',
            parsed.dailyMinutesGoal || 20,
            parsed.rawNotes || ''
          );
          try {
            localStorage.setItem('simpleeng_weekly_plan', JSON.stringify(fresh));
            localStorage.setItem('talktune_weekly_plan', JSON.stringify(fresh));
          } catch {}
          return fresh;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  // Sync authentication state from Firebase (or localStorage fallback)
  useEffect(() => {
    const unsubscribe = subscribeToAuthChanges(async (loggedUser) => {
      if (loggedUser) {
        setUser(loggedUser);
        if (loggedUser.appLanguage) {
          setLang(loggedUser.appLanguage);
        }
        // Load user's saved weekly plan from Firestore cloud (or local backup)
        if (loggedUser.id) {
          try {
            const cloudPlan = await loadWeeklyPlanFromCloud(loggedUser.id);
            if (cloudPlan) {
              let activePlan = cloudPlan;
              if (isPlanDeprecated(cloudPlan)) {
                activePlan = upgradePlanExercises(cloudPlan);
                saveWeeklyPlanToCloud(loggedUser.id, activePlan);
              }
              setWeeklyPlan(activePlan);
            } else {
              // If cloudPlan is null, check if current state has a valid plan and sync it up to the cloud!
              setWeeklyPlan((currentPlan) => {
                if (currentPlan && currentPlan.days && currentPlan.days.length > 0) {
                  let activePlan = currentPlan;
                  if (isPlanDeprecated(currentPlan)) {
                    activePlan = upgradePlanExercises(currentPlan);
                  }
                  saveWeeklyPlanToCloud(loggedUser.id!, activePlan);
                  return activePlan;
                }
                return null;
              });
            }
          } catch (err) {
            console.warn('Error fetching plan from cloud:', err);
          }
        }
      } else {
        // If logged out
        setUser((prev) => (prev.isAuthenticated ? DEFAULT_USER : prev));
      }
    });

    return () => unsubscribe();
  }, []);

  const openLoginModal = () => {
    soundEffects.playTap();
    setAuthModalMode('login');
    setShowAuthModal(true);
  };

  const openRegisterModal = () => {
    soundEffects.playTap();
    setAuthModalMode('register');
    setShowAuthModal(true);
  };

  const handleUpdateUser = (updated: UserProfile) => {
    const sanitized: UserProfile = {
      ...updated,
      streakDays: (updated.lessonsCompleted || 0) === 0 ? 0 : (updated.streakDays || 0),
    };
    setUser(sanitized);
    if (sanitized.appLanguage && sanitized.appLanguage !== lang) {
      setLang(sanitized.appLanguage);
    }
    try {
      localStorage.setItem('simpleeng_user', JSON.stringify(sanitized));
      localStorage.setItem('talktune_user', JSON.stringify(sanitized));
      if (sanitized.id && sanitized.isAuthenticated) {
        saveUserProfileToCloud(sanitized.id, sanitized);
      }
    } catch {
      // ignore
    }
  };

  const toggleLanguage = () => {
    soundEffects.playTap();
    const nextLang: Language = lang === 'pt' ? 'en' : 'pt';
    setLang(nextLang);
    handleUpdateUser({
      ...user,
      appLanguage: nextLang,
    });
  };

  const handleUpgradeWeeklyPlan = () => {
    if (!weeklyPlan) return;
    soundEffects.playFanfare();
    const upgraded = upgradePlanExercises(weeklyPlan);
    setWeeklyPlan(upgraded);
    try {
      localStorage.setItem('simpleeng_weekly_plan', JSON.stringify(upgraded));
      localStorage.setItem('talktune_weekly_plan', JSON.stringify(upgraded));
    } catch {
      // ignore
    }
    if (user?.id) {
      saveWeeklyPlanToCloud(user.id, upgraded);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    setUser(DEFAULT_USER);
    setWeeklyPlan(null);
    try {
      localStorage.removeItem('simpleeng_user');
      localStorage.removeItem('talktune_user');
      localStorage.removeItem('simpleeng_weekly_plan');
      localStorage.removeItem('talktune_weekly_plan');
    } catch {
      // ignore
    }
    setShowProfileModal(false);
  };

  const handleAuthSuccess = (authenticatedUser: UserProfile) => {
    handleUpdateUser(authenticatedUser);
    if (authenticatedUser.appLanguage) {
      setLang(authenticatedUser.appLanguage);
    }
    setShowAuthModal(false);

    // Only show tour once right after user registers/logs in if they haven't seen it yet
    try {
      const tourSeenLocal =
        localStorage.getItem('simpleeng_tour_seen') === 'true' ||
        (authenticatedUser.id && localStorage.getItem('simpleeng_tour_seen_' + authenticatedUser.id) === 'true');
      if (!authenticatedUser.hasSeenTour && !tourSeenLocal) {
        setShowTour(true);
      }
    } catch {
      // ignore
    }
  };

  const handleUpdateWeeklyPlan = (updatedPlan: WeeklyPlan | null) => {
    setWeeklyPlan(updatedPlan);
    try {
      if (updatedPlan) {
        const serialized = JSON.stringify(updatedPlan);
        localStorage.setItem('simpleeng_weekly_plan', serialized);
        localStorage.setItem('talktune_weekly_plan', serialized);
        if (user.id) {
          localStorage.setItem('simpleeng_weekly_plan_' + user.id, serialized);
        }
      } else {
        localStorage.removeItem('simpleeng_weekly_plan');
        localStorage.removeItem('talktune_weekly_plan');
        if (user.id) {
          localStorage.removeItem('simpleeng_weekly_plan_' + user.id);
        }
      }
      if (user.id && user.isAuthenticated) {
        saveWeeklyPlanToCloud(user.id, updatedPlan);
      }
    } catch {
      // ignore
    }
  };

  const t = translations[lang];

  // Start single lesson from quick generator
  const handleStartLesson = (lesson: LessonPayload) => {
    setActiveLesson(lesson);
    setActiveBlockContext(null);
    setWelcomeDismissed(false);
    setCurrentView('player');
    soundEffects.playTap();
  };

  // Start a specific 5-minute block from the Weekly Planner
  const handleStartWeeklyBlock = (block: LessonBlock, dayIndex: number) => {
    setActiveLesson(block.lesson);
    setActiveBlockContext({ dayIndex, blockId: block.id });
    setWelcomeDismissed(false);
    setCurrentView('player');
    soundEffects.playTap();
  };

  // Called when user completes the lesson / block
  const handleLessonComplete = (stats: { xpEarned: number; correctCount: number }) => {
    const newXp = (user.totalXp || 0) + stats.xpEarned;
    const newLessonsCount = (user.lessonsCompleted || 0) + 1;

    let updatedUser = {
      ...user,
      totalXp: newXp,
      lessonsCompleted: newLessonsCount,
    };

    if (activeBlockContext && weeklyPlan) {
      const { dayIndex, blockId } = activeBlockContext;
      const updatedDays = weeklyPlan.days.map((day, dIdx) => {
        if (dIdx !== dayIndex) return day;

        const updatedBlocks = day.blocks.map((b) => {
          if (b.id !== blockId) return b;
          return {
            ...b,
            isCompleted: true,
            completedAt: new Date().toISOString(),
            xpEarned: stats.xpEarned,
          };
        });

        const isDayNowComplete = updatedBlocks.every((b) => b.isCompleted);
        return {
          ...day,
          blocks: updatedBlocks,
          isCompleted: isDayNowComplete,
        };
      });

      const updatedPlan: WeeklyPlan = {
        ...weeklyPlan,
        days: updatedDays,
      };

      handleUpdateWeeklyPlan(updatedPlan);

      const currentDay = updatedDays[dayIndex];
      if (currentDay && currentDay.isCompleted) {
        updatedUser = {
          ...updatedUser,
          streakDays: Math.max(1, (user.streakDays || 0) + 1),
        };
      }
    }

    // If user completes their first activity, ignite streak to 1
    if ((updatedUser.streakDays || 0) === 0) {
      updatedUser = {
        ...updatedUser,
        streakDays: 1,
      };
    }

    handleUpdateUser(updatedUser);
  };

  const handleExitLesson = () => {
    setCurrentView('weekly_planner');
    soundEffects.playTap();
  };

  const handlePlanCreated = (newPlan: WeeklyPlan) => {
    handleUpdateWeeklyPlan(newPlan);
    setCurrentView('weekly_planner');
    soundEffects.playCorrect();
  };

  // Mandatory Authentication: User can only access the app after logging in
  if (!user.isAuthenticated) {
    return <LoginScreen onSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200 overflow-x-hidden max-w-full w-full">
      {/* Top Global Navigation Bar - Modern, Duolingo aesthetic */}
      <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b-2 border-slate-200/80 dark:border-slate-800 sticky top-0 z-30 shadow-2xs">
        <div className="max-w-4xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3 w-full">
          {/* Brand Logo */}
          <div onClick={() => setCurrentView('weekly_planner')} className="cursor-pointer">
            <BrandLogo size="sm" />
          </div>

          {/* Desktop Central Navigation Tabs (hidden in lesson player) */}
          {currentView !== 'player' && (
            <nav className="hidden md:flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl border border-slate-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playTap();
                  setCurrentView('weekly_planner');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'weekly_planner'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{t.navWeeklyPlan}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEffects.playTap();
                  setCurrentView('weekly_creator');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'weekly_creator'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <PlusCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{t.navNewLesson}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEffects.playTap();
                  setCurrentView('generator');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'generator'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <span>{t.navQuickPractice}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEffects.playTap();
                  setCurrentView('verb_tenses');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'verb_tenses'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 text-violet-500" />
                <span>{t.navVerbTenses}</span>
              </button>

              {!user.isAuthenticated && (
                <button
                  type="button"
                  onClick={openLoginModal}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  <LogIn className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.navLoginTab}</span>
                </button>
              )}
            </nav>
          )}

          {/* Right Header Navigation: Streak, Dark Mode & User Profile */}
          <div className="flex items-center gap-2">
            {/* Interactive Motivational Streak Badge */}
            <StreakBadge
              streakDays={(user.lessonsCompleted || 0) === 0 ? 0 : (user.streakDays || 0)}
              lessonsCompleted={user.lessonsCompleted || 0}
              onStartLesson={() => {
                soundEffects.playTap();
                setCurrentView('generator');
              }}
            />

            {/* Dark Mode Switcher Button */}
            <button
              type="button"
              onClick={toggleDarkMode}
              className="w-9 h-9 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              title={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>

            {/* User Profile / Auth Pill */}
            {user.isAuthenticated ? (
              <button
                type="button"
                onClick={() => {
                  soundEffects.playTap();
                  setShowProfileModal(true);
                }}
                className="flex items-center gap-2 pl-1.5 pr-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 rounded-2xl transition-all cursor-pointer group"
                title="Editar meu perfil"
              >
                <div className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-xs shadow-2xs">
                  {user.name ? user.name.charAt(0).toUpperCase() : 'U'}
                </div>

                <div className="text-left hidden sm:block">
                  <span className="text-xs font-black text-slate-900 dark:text-white leading-none block truncate max-w-[90px]">
                    {user.name}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 leading-none">
                    {t.levelLabel} {user.level}
                  </span>
                </div>

                <span className="sm:hidden text-xs font-black text-emerald-600 dark:text-emerald-400">
                  {user.level}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={openLoginModal}
                  className="px-2.5 sm:px-3 py-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition-colors cursor-pointer flex items-center gap-1.5"
                  title="Acessar minha conta"
                >
                  <LogIn className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.navLogin}</span>
                </button>

                <button
                  type="button"
                  onClick={openRegisterModal}
                  className="px-3 sm:px-3.5 py-1.5 btn-3d-green text-white font-black text-xs rounded-2xl cursor-pointer flex items-center gap-1.5 shadow-xs"
                  title="Criar nova conta"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{t.navRegister}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Sub-Navigation Bar */}
      {currentView !== 'player' && (
        <div className="md:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b-2 border-slate-200/80 dark:border-slate-800 px-3 py-2 sticky top-14 z-20">
          <nav className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl border border-slate-200/70 dark:border-slate-700">
            <button
              type="button"
              onClick={() => {
                soundEffects.playTap();
                setCurrentView('weekly_planner');
              }}
              className={`py-1.5 px-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                currentView === 'weekly_planner'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="truncate">{t.navWeeklyPlanShort}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEffects.playTap();
                setCurrentView('weekly_creator');
              }}
              className={`py-1.5 px-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                currentView === 'weekly_creator'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="truncate">{t.navNewLesson}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEffects.playTap();
                setCurrentView('generator');
              }}
              className={`py-1.5 px-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                currentView === 'generator'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
              <span className="truncate">{t.navQuickPracticeShort}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEffects.playTap();
                setCurrentView('verb_tenses');
              }}
              className={`py-1.5 px-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                currentView === 'verb_tenses'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-violet-500 flex-shrink-0" />
              <span className="truncate">{t.navVerbTensesShort}</span>
            </button>
          </nav>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1">
        {/* VIEW 1: Weekly Planner Calendar & 4 Daily Blocks */}
        {currentView === 'weekly_planner' && (
          <WeeklyPlannerView
            plan={weeklyPlan}
            user={user}
            lang={lang}
            onStartBlock={handleStartWeeklyBlock}
            onOpenNewPlanCreator={() => setCurrentView('weekly_creator')}
            onUpgradePlan={handleUpgradeWeeklyPlan}
            onOpenAuth={(mode) => {
              if (mode === 'login') openLoginModal();
              else openRegisterModal();
            }}
          />
        )}

        {/* VIEW 2: Creator for New Class Notes */}
        {currentView === 'weekly_creator' && (
          <WeeklyPlanCreator
            user={user}
            lang={lang}
            onPlanCreated={handlePlanCreated}
            onCancel={() => setCurrentView('weekly_planner')}
          />
        )}

        {/* VIEW 3: Fast Single Workout Generator */}
        {currentView === 'generator' && (
          <LessonGenerator
            user={user}
            onStartLesson={handleStartLesson}
            onOpenProfile={() => setShowProfileModal(true)}
            onSwitchToWeeklyPlanner={() => setCurrentView('weekly_planner')}
            lang={lang}
          />
        )}

        {/* VIEW 3.2: Verb Tenses Study & Conjugation Practice */}
        {currentView === 'verb_tenses' && (
          <VerbTensesView
            lang={lang}
            progress={verbTensesProgress}
            onUpdateProgress={handleUpdateVerbProgress}
            onAwardXp={(earned) => {
              handleUpdateUser({
                ...user,
                totalXp: (user.totalXp || 0) + earned,
                lessonsCompleted: (user.lessonsCompleted || 0) + 1,
                streakDays: Math.max(1, user.streakDays || 0),
              });
            }}
          />
        )}

        {/* VIEW 3.5: Tell Your Day Continuous Speaking Studio */}
        {currentView === 'tell_your_day' && (
          <TellYourDayView
            user={user}
            targetWords={weeklyPlan?.parsedItems?.map((i) => i.english) || []}
            lang={lang}
            onBack={() => setCurrentView('weekly_planner')}
            onAwardXp={(earned) => {
              handleUpdateUser({
                ...user,
                totalXp: (user.totalXp || 0) + earned,
                lessonsCompleted: (user.lessonsCompleted || 0) + 1,
                streakDays: Math.max(1, user.streakDays || 0),
              });
            }}
          />
        )}

        {/* VIEW 4: Interactive Exercise Player */}
        {currentView === 'player' && activeLesson && (
          <>
            {/* Mascot Welcome Overlay on Lesson Start */}
            {!welcomeDismissed && activeLesson.mascotWelcome && (
              <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
                <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 sm:p-8 text-center shadow-2xl border-2 border-slate-200 dark:border-slate-800 animate-in zoom-in-95">
                  <div className="mb-4">
                    <LearnerMascot mood="speaking" size="sm" />
                  </div>
                  <div className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold rounded-full mb-3 border border-emerald-200 dark:border-emerald-800">
                    <Award className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      Nível {activeLesson.moduleMeta.targetLevel} · {activeLesson.moduleMeta.topic}
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mb-2">
                    {activeLesson.mascotWelcome.greeting}
                  </h3>
                  <p className="text-slate-600 dark:text-slate-300 text-xs sm:text-sm font-medium leading-relaxed mb-6">
                    {activeLesson.mascotWelcome.topicIntro}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      soundEffects.playTap();
                      setWelcomeDismissed(true);
                    }}
                    autoFocus
                    className="w-full py-4 px-6 btn-3d-green text-white font-black text-sm rounded-2xl tracking-wider cursor-pointer"
                  >
                    Bora Praticar!
                  </button>
                </div>
              </div>
            )}

            <LessonPlayer
              lesson={activeLesson}
              lang={lang}
              onExit={handleExitLesson}
              onComplete={handleLessonComplete}
            />
          </>
        )}
      </main>

      {/* Floating Mascot Bubble ("Como foi seu dia?") - ONLY on the Home Page (weekly_planner) */}
      {currentView === 'weekly_planner' && (
        <div className="fixed bottom-5 right-4 sm:bottom-7 sm:right-6 z-40 flex flex-col items-end animate-in fade-in slide-in-from-bottom-4">
          <button
            type="button"
            onClick={() => {
              soundEffects.playTap();
              setCurrentView('tell_your_day');
            }}
            className="group relative flex items-center gap-3 pl-3 pr-4 py-2.5 rounded-full bg-white dark:bg-slate-900 border-2 border-emerald-400 dark:border-emerald-600 shadow-[0_8px_25px_rgba(16,185,129,0.28)] hover:shadow-[0_10px_30px_rgba(16,185,129,0.42)] hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
            title="Conte como foi seu dia em inglês!"
          >
            {/* Pulsing active indicator dot */}
            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-white dark:border-slate-900" />
            </span>

            {/* Mini Leo Mascot Avatar */}
            <div className="w-11 h-11 rounded-full bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center overflow-hidden flex-shrink-0 group-hover:scale-105 transition-transform">
              <div className="scale-[0.55] origin-center">
                <LearnerMascot mood="speaking" size="sm" />
              </div>
            </div>

            {/* Speech Bubble Text */}
            <div className="text-left">
              <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 leading-none mb-0.5">
                Fala Ativa · 🎙️
              </span>
              <span className="block text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                {lang === 'pt' ? 'Como foi seu dia?' : 'How was your day?'}
              </span>
            </div>
          </button>
        </div>
      )}

      {/* User Profile Modal */}
      <UserProfileModal
        user={user}
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        onUpdateUser={handleUpdateUser}
        onLogout={handleLogout}
        onOpenTour={() => {
          setShowProfileModal(false);
          setShowTour(true);
        }}
      />

      {/* Auth Modal (Register / Login) */}
      <AuthModal
        isOpen={showAuthModal}
        initialMode={authModalMode}
        onClose={() => setShowAuthModal(false)}
        onSuccess={handleAuthSuccess}
      />

      {/* Interactive Onboarding Tour (Shows once on registration & re-openable from profile) */}
      <OnboardingTour
        isOpen={showTour}
        onClose={() => {
          setShowTour(false);
          try {
            localStorage.setItem('simpleeng_tour_seen', 'true');
            if (user.id) {
              localStorage.setItem('simpleeng_tour_seen_' + user.id, 'true');
              saveUserProfileToCloud(user.id, { hasSeenTour: true });
            }
          } catch {
            // ignore
          }
          setUser((prev) => ({ ...prev, hasSeenTour: true }));
        }}
      />
    </div>
  );
}
