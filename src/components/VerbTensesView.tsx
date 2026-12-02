import React, { useState, useMemo, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  XCircle,
  Volume2,
  Sparkles,
  Target,
  AlertTriangle,
  Lightbulb,
  HelpCircle,
  X,
  RotateCcw,
  Keyboard,
  ListChecks,
  Flame,
  Trophy,
  Award,
  GraduationCap,
} from 'lucide-react';
import { VERB_TENSE_MODULES } from '../data/verbTensesData';
import {
  VerbTenseId,
  VerbTenseModule,
  VerbTenseTier,
  SentenceForm,
  VerbExercise,
  VerbTensesProgressMap,
  FormulaBlock,
} from '../types/verbTenses';
import { LearnerMascot } from './LearnerMascot';
import { soundEffects, playTextToSpeech, stopAllAudio } from '../utils/audio';
import { Language } from '../utils/i18n';

interface VerbTensesViewProps {
  lang: Language;
  progress: VerbTensesProgressMap;
  onUpdateProgress: (moduleId: VerbTenseId, update: Partial<{ lessonRead: boolean; completedCount: number; bestAccuracy: number; lastPracticedAt: string }>) => void;
  onAwardXp: (xp: number) => void;
}

type ModuleTab = 'lesson' | 'practice';
type PracticeInputMode = 'choice' | 'type';

interface AnswerRecord {
  exercise: VerbExercise;
  userAnswer: string;
  isCorrect: boolean;
}

const TIER_META: Record<VerbTenseTier, { label: string; badgeClass: string }> = {
  fundacao: {
    label: 'Fundação',
    badgeClass:
      'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  essencial: {
    label: 'Essencial',
    badgeClass:
      'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  intermediario: {
    label: 'Intermediário',
    badgeClass:
      'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300 border-violet-200 dark:border-violet-800',
  },
};

const BLOCK_COLOR_CLASSES: Record<FormulaBlock['color'], string> = {
  emerald:
    'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200',
  sky: 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-200',
  amber:
    'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200',
  violet:
    'bg-violet-50 dark:bg-violet-950/60 border-violet-300 dark:border-violet-700 text-violet-900 dark:text-violet-200',
  rose: 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200',
  slate:
    'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200',
};

function normalizeAnswer(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.!?]+$/g, '')
    .replace(/\s+/g, ' ');
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const VerbTensesView: React.FC<VerbTensesViewProps> = ({
  progress,
  onUpdateProgress,
  onAwardXp,
}) => {
  const [selectedModuleId, setSelectedModuleId] = useState<VerbTenseId | null>(null);
  const [activeTab, setActiveTab] = useState<ModuleTab>('lesson');
  const [tierFilter, setTierFilter] = useState<'all' | VerbTenseTier>('all');

  // Lesson states
  const [formulaForm, setFormulaForm] = useState<SentenceForm>('affirmative');
  const [selectedVerbSetIdx, setSelectedVerbSetIdx] = useState<number>(0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  // Practice states
  const [inputMode, setInputMode] = useState<PracticeInputMode>('choice');
  const [exerciseIdx, setExerciseIdx] = useState<number>(0);
  const [shuffledOptionsMap, setShuffledOptionsMap] = useState<Record<string, string[]>>({});
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [typedAnswer, setTypedAnswer] = useState<string>('');
  const [hasAnswered, setHasAnswered] = useState<boolean>(false);
  const [isCurrentCorrect, setIsCurrentCorrect] = useState<boolean>(false);
  const [drillStreak, setDrillStreak] = useState<number>(0);
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const [practiceFinished, setPracticeFinished] = useState<boolean>(false);
  const [xpEarnedThisSession, setXpEarnedThisSession] = useState<number>(0);
  const [showCheatSheet, setShowCheatSheet] = useState<boolean>(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedModule: VerbTenseModule | null = useMemo(() => {
    if (!selectedModuleId) return null;
    return VERB_TENSE_MODULES.find((m) => m.id === selectedModuleId) || null;
  }, [selectedModuleId]);

  const filteredModules = useMemo(() => {
    if (tierFilter === 'all') return VERB_TENSE_MODULES;
    return VERB_TENSE_MODULES.filter((m) => m.tier === tierFilter);
  }, [tierFilter]);

  const masteredCount = useMemo(() => {
    return VERB_TENSE_MODULES.filter((m) => (progress[m.id]?.bestAccuracy || 0) >= 80).length;
  }, [progress]);

  // Stop audio on unmount or module change
  useEffect(() => {
    return () => {
      stopAllAudio();
    };
  }, [selectedModuleId]);

  // Focus text input when in typing mode and awaiting answer
  useEffect(() => {
    if (activeTab === 'practice' && inputMode === 'type' && !hasAnswered && !practiceFinished) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [activeTab, inputMode, exerciseIdx, hasAnswered, practiceFinished]);

  const speakText = (id: string, text: string) => {
    setSpeakingId(id);
    playTextToSpeech(text, 0.95, () => {
      setSpeakingId((prev) => (prev === id ? null : prev));
    });
  };

  const initPracticeForModule = (mod: VerbTenseModule) => {
    const map: Record<string, string[]> = {};
    mod.exercises.forEach((ex) => {
      map[ex.id] = shuffleArray(ex.options);
    });
    setShuffledOptionsMap(map);
    setExerciseIdx(0);
    setSelectedOption(null);
    setTypedAnswer('');
    setHasAnswered(false);
    setIsCurrentCorrect(false);
    setDrillStreak(0);
    setRecords([]);
    setPracticeFinished(false);
    setXpEarnedThisSession(0);
    setShowCheatSheet(false);
  };

  const openModule = (mod: VerbTenseModule, initialTab: ModuleTab) => {
    soundEffects.playTap();
    stopAllAudio();
    setSelectedModuleId(mod.id);
    setActiveTab(initialTab);
    setFormulaForm('affirmative');
    setSelectedVerbSetIdx(0);
    initPracticeForModule(mod);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToTrail = () => {
    soundEffects.playTap();
    stopAllAudio();
    setSelectedModuleId(null);
    setShowCheatSheet(false);
  };

  const handleStartPracticeFromLesson = () => {
    if (!selectedModule) return;
    soundEffects.playTap();
    stopAllAudio();
    onUpdateProgress(selectedModule.id, { lessonRead: true });
    initPracticeForModule(selectedModule);
    setActiveTab('practice');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentExercise: VerbExercise | null = useMemo(() => {
    if (!selectedModule) return null;
    return selectedModule.exercises[exerciseIdx] || null;
  }, [selectedModule, exerciseIdx]);

  const evaluateAnswer = (rawAnswer: string) => {
    if (!currentExercise || hasAnswered) return;
    const normalized = normalizeAnswer(rawAnswer);
    const isCorrect = currentExercise.acceptedAnswers.some(
      (acc) => normalizeAnswer(acc) === normalized
    );

    setHasAnswered(true);
    setIsCurrentCorrect(isCorrect);
    setRecords((prev) => [
      ...prev,
      { exercise: currentExercise, userAnswer: rawAnswer.trim(), isCorrect },
    ]);

    if (isCorrect) {
      soundEffects.playCorrect();
      setDrillStreak((s) => s + 1);
    } else {
      soundEffects.playIncorrect();
      setDrillStreak(0);
    }
  };

  const handleSelectOption = (opt: string) => {
    if (hasAnswered) return;
    setSelectedOption(opt);
    evaluateAnswer(opt);
  };

  const handleSubmitTyped = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedAnswer.trim() || hasAnswered) return;
    evaluateAnswer(typedAnswer);
  };

  const handleNextExercise = () => {
    if (!selectedModule) return;
    soundEffects.playTap();
    stopAllAudio();

    if (exerciseIdx + 1 < selectedModule.exercises.length) {
      setExerciseIdx((idx) => idx + 1);
      setSelectedOption(null);
      setTypedAnswer('');
      setHasAnswered(false);
      setIsCurrentCorrect(false);
    } else {
      // Finish practice session!
      const total = records.length;
      const correctCount = records.filter((r) => r.isCorrect).length;
      const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
      const earnedXp = 20 + correctCount * 5 + (accuracy === 100 ? 15 : 0);

      setXpEarnedThisSession(earnedXp);
      setPracticeFinished(true);

      const prev = progress[selectedModule.id];
      onUpdateProgress(selectedModule.id, {
        lessonRead: true,
        completedCount: (prev?.completedCount || 0) + 1,
        bestAccuracy: Math.max(prev?.bestAccuracy || 0, accuracy),
        lastPracticedAt: new Date().toISOString(),
      });
      onAwardXp(earnedXp);

      soundEffects.playFanfare();
      if (accuracy >= 70) {
        try {
          confetti({
            particleCount: 70,
            spread: 65,
            origin: { y: 0.6 },
          });
        } catch {
          // ignore confetti errors
        }
      }
    }
  };

  // =========================================================================
  // VIEW A: TRAIL / OVERVIEW OF ALL 8 MODULES
  // =========================================================================
  if (!selectedModule) {
    const masteryPct = Math.round((masteredCount / VERB_TENSE_MODULES.length) * 100);

    return (
      <div className="max-w-4xl mx-auto px-4 py-6 sm:py-8 pb-20">
        {/* Hero Card */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-5 sm:p-7 shadow-xs mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="flex-shrink-0 flex justify-center">
              <LearnerMascot mood="happy" size="sm" />
            </div>

            <div className="flex-1 text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-black mb-2">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Trilha de Tempos Verbais · Do Zero ao Fluente</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight mb-1.5">
                Domine a Conjugação em Inglês
              </h1>
              <p className="text-slate-600 dark:text-slate-300 text-sm font-medium leading-relaxed">
                Cada módulo traz uma <strong>mini-aula visual de 2 minutos</strong> (sem gramatiquês) seguida de{' '}
                <strong>exercícios práticos</strong> de conjugação, frases e transformações.
              </p>

              {/* Overall Mastery Progress Bar */}
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span className="text-slate-600 dark:text-slate-300">
                    Seu progresso na trilha
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-black">
                    {masteredCount}/{VERB_TENSE_MODULES.length} dominados ({masteryPct}%)
                  </span>
                </div>
                <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border border-slate-200/70 dark:border-slate-700">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                    style={{ width: `${masteryPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tier Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 mb-5">
          {(
            [
              { id: 'all', label: `Todos (${VERB_TENSE_MODULES.length})` },
              { id: 'fundacao', label: '1. Fundação (To Be)' },
              { id: 'essencial', label: '2. Essenciais' },
              { id: 'intermediario', label: '3. Intermediário' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                soundEffects.playTap();
                setTierFilter(item.id);
              }}
              className={`px-3.5 py-1.5 rounded-2xl text-xs font-black transition-all cursor-pointer border ${
                tierFilter === item.id
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Module Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredModules.map((mod) => {
            const modProgress = progress[mod.id];
            const bestAcc = modProgress?.bestAccuracy || 0;
            const isMastered = bestAcc >= 80;
            const tierInfo = TIER_META[mod.tier];

            return (
              <div
                key={mod.id}
                className={`bg-white dark:bg-slate-900 rounded-3xl border-2 p-5 transition-all flex flex-col justify-between ${
                  isMastered
                    ? 'border-emerald-300 dark:border-emerald-800 shadow-[0_4px_20px_rgba(16,185,129,0.08)]'
                    : 'border-slate-200/80 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700'
                }`}
              >
                <div>
                  {/* Top Row: Order + Tier + Status */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-black text-xs flex items-center justify-center border border-slate-200/70 dark:border-slate-700">
                        {String(mod.order).padStart(2, '0')}
                      </span>
                      <span
                        className={`text-[11px] font-black px-2.5 py-0.5 rounded-full border ${tierInfo.badgeClass}`}
                      >
                        {tierInfo.label}
                      </span>
                    </div>

                    {isMastered ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Dominado ({bestAcc}%)
                      </span>
                    ) : modProgress?.bestAccuracy ? (
                      <span className="text-[11px] font-black text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                        Melhor: {bestAcc}%
                      </span>
                    ) : modProgress?.lessonRead ? (
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        Aula lida ✓
                      </span>
                    ) : null}
                  </div>

                  {/* Title & Formula Badge */}
                  <h2 className="text-lg font-black text-slate-900 dark:text-white tracking-tight mb-1">
                    {mod.title}
                  </h2>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-extrabold mb-2.5 font-mono">
                    {mod.shortBadge}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed mb-4">
                    {mod.summaryPt}
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => openModule(mod, 'lesson')}
                    className="py-2.5 px-3 rounded-2xl btn-3d-slate text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Estudar Aula</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openModule(mod, 'practice')}
                    className="py-2.5 px-3 rounded-2xl btn-3d-green text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Target className="w-3.5 h-3.5" />
                    <span>Praticar ({mod.exercises.length})</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW B: MODULE DETAIL (LESSON + PRACTICE)
  // =========================================================================
  const activeVerbSet =
    selectedModule.verbExamples[selectedVerbSetIdx] || selectedModule.verbExamples[0];
  const currentFormulas = selectedModule.formulas[formulaForm];
  const nextModule =
    VERB_TENSE_MODULES.find((m) => m.order === selectedModule.order + 1) || null;

  return (
    <div className="max-w-4xl mx-auto px-4 py-5 sm:py-7 pb-24">
      {/* Top Module Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBackToTrail}
            className="w-10 h-10 rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors cursor-pointer flex-shrink-0"
            title="Voltar para a trilha"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Módulo {String(selectedModule.order).padStart(2, '0')}
              </span>
              <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                {selectedModule.shortBadge}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              {selectedModule.title}
            </h1>
          </div>
        </div>

        {/* Lesson vs Practice Segmented Switch */}
        <div className="grid grid-cols-2 gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-2xl border border-slate-200 dark:border-slate-700 sm:w-auto w-full">
          <button
            type="button"
            onClick={() => {
              soundEffects.playTap();
              stopAllAudio();
              setActiveTab('lesson');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'lesson'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Aula Rápida</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEffects.playTap();
              stopAllAudio();
              onUpdateProgress(selectedModule.id, { lessonRead: true });
              setActiveTab('practice');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'practice'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Target className="w-3.5 h-3.5 text-amber-500" />
            <span>Praticar ({selectedModule.exercises.length})</span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: MINI-AULA VISUAL                                             */}
      {/* =================================================================== */}
      {activeTab === 'lesson' && (
        <div className="space-y-5 animate-in fade-in">
          {/* 1. Quando usar + Ponte com o Português */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-500" />
              Quando usar na prática?
            </h2>
            <ul className="space-y-2 mb-4">
              {selectedModule.whenToUse.map((item, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 font-medium leading-relaxed"
                >
                  <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-black text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 p-4 flex items-start gap-3">
              <Lightbulb className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <span className="block text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-0.5">
                  Ponte com o Português
                </span>
                <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-100 font-medium leading-relaxed">
                  {selectedModule.ptComparison}
                </p>
              </div>
            </div>
          </div>

          {/* 2. Fórmula Visual em Bloquinhos */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                Fórmula Visual (Como montar a frase)
              </h2>

              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl self-start sm:self-auto">
                {(
                  [
                    { id: 'affirmative', label: 'Afirmativa (+)' },
                    { id: 'negative', label: 'Negativa (-)' },
                    { id: 'question', label: 'Pergunta (?)' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      soundEffects.playTap();
                      setFormulaForm(tab.id);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      formulaForm === tab.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 py-3">
              {currentFormulas.map((block, idx) => (
                <React.Fragment key={idx}>
                  <div
                    className={`px-4 py-3 rounded-2xl border-2 text-center min-w-[115px] ${BLOCK_COLOR_CLASSES[block.color]}`}
                  >
                    <span className="block text-[10px] font-black uppercase tracking-wider opacity-80 mb-0.5">
                      {block.label}
                    </span>
                    <span className="block text-base sm:text-lg font-black">
                      {block.example}
                    </span>
                  </div>
                  {idx < currentFormulas.length - 1 && (
                    <span className="text-slate-400 dark:text-slate-500 font-black text-lg">+</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* 3. Tabela Interativa de Conjugação com Áudio */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Tabela de Conjugação (toque no 🔊 para ouvir)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  {activeVerbSet.verbLabel} — {activeVerbSet.verbPt}
                </p>
              </div>

              {selectedModule.verbExamples.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedModule.verbExamples.map((vs, idx) => (
                    <button
                      key={vs.id}
                      type="button"
                      onClick={() => {
                        soundEffects.playTap();
                        setSelectedVerbSetIdx(idx);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                        selectedVerbSetIdx === idx
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {vs.verbLabel}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-slate-100 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3">Pronome</th>
                    <th className="py-2.5 px-3 text-emerald-700 dark:text-emerald-400">Afirmativa</th>
                    <th className="py-2.5 px-3 text-rose-600 dark:text-rose-400">Negativa</th>
                    <th className="py-2.5 px-3 text-amber-600 dark:text-amber-400">Pergunta</th>
                    <th className="py-2.5 pl-3">Exemplo com Áudio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {activeVerbSet.rows.map((row, idx) => {
                    const rowKey = `${activeVerbSet.id}-${idx}`;
                    const isPlaying = speakingId === rowKey;
                    return (
                      <tr key={rowKey} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 pr-3 align-top">
                          <span className="font-black text-slate-900 dark:text-white block">
                            {row.pronoun}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                            {row.pronounPt}
                          </span>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <span className="font-extrabold text-emerald-700 dark:text-emerald-300 block">
                            {row.affirmative}
                          </span>
                          {row.contraction && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                              ({row.contraction})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top font-bold text-rose-600 dark:text-rose-400">
                          {row.negative}
                        </td>
                        <td className="py-3 px-3 align-top font-bold text-amber-700 dark:text-amber-300">
                          {row.question}
                        </td>
                        <td className="py-3 pl-3 align-top">
                          <div className="flex items-start gap-2">
                            <button
                              type="button"
                              onClick={() => speakText(rowKey, row.audioExample)}
                              className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 transition-all cursor-pointer border ${
                                isPlaying
                                  ? 'bg-emerald-600 text-white border-emerald-600 scale-105'
                                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                              }`}
                              title="Ouvir pronúncia"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                            <div>
                              <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                                {row.audioExample}
                              </span>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                                {row.ptTranslation}
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {activeVerbSet.rows.map((row, idx) => {
                const rowKey = `${activeVerbSet.id}-m-${idx}`;
                const isPlaying = speakingId === rowKey;
                return (
                  <div
                    key={rowKey}
                    className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-3.5"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <span className="font-black text-slate-900 dark:text-white text-sm">
                          {row.pronoun}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 ml-1.5 font-medium">
                          ({row.pronounPt})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakText(rowKey, row.audioExample)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer border ${
                          isPlaying
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        }`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Ouvir</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-xs mb-2.5">
                      <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-200/60 dark:border-slate-700">
                        <span className="block text-[10px] font-bold text-slate-400">+ Afirm.</span>
                        <span className="font-black text-emerald-700 dark:text-emerald-300">
                          {row.affirmative}
                        </span>
                      </div>
                      <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-200/60 dark:border-slate-700">
                        <span className="block text-[10px] font-bold text-slate-400">- Neg.</span>
                        <span className="font-black text-rose-600 dark:text-rose-400">
                          {row.negative}
                        </span>
                      </div>
                      <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-200/60 dark:border-slate-700">
                        <span className="block text-[10px] font-bold text-slate-400">? Perg.</span>
                        <span className="font-black text-amber-700 dark:text-amber-300">
                          {row.question}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      "{row.audioExample}"
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      {row.ptTranslation}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Special Reference Table (Irregulars / Contractions / Modals Map) */}
          {selectedModule.specialReference && (
            <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-1">
                {selectedModule.specialReference.title}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mb-4">
                {selectedModule.specialReference.subtitle}
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b-2 border-slate-100 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3">{selectedModule.specialReference.headers[0]}</th>
                      <th className="py-2 px-3">{selectedModule.specialReference.headers[1]}</th>
                      <th className="py-2 pl-3">{selectedModule.specialReference.headers[2]}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedModule.specialReference.items.map((item, i) => (
                      <tr key={i}>
                        <td className="py-2.5 pr-3 font-bold text-slate-700 dark:text-slate-200">
                          {item.col1}
                        </td>
                        <td className="py-2.5 px-3 font-black text-emerald-700 dark:text-emerald-300">
                          {item.col2}
                        </td>
                        <td className="py-2.5 pl-3 font-medium text-slate-600 dark:text-slate-300">
                          {item.col3}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. Pegadinhas de Brasileiro */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              Pegadinhas Comuns (Fique de Olho!)
            </h2>
            <div className="space-y-3">
              {selectedModule.commonMistakes.map((m, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 mb-2">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-rose-600 dark:text-rose-400 line-through">
                      <XCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{m.wrong}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-sm font-black text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                      <span>{m.right}</span>
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
                    {m.explanation}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom CTA */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleStartPracticeFromLesson}
              className="w-full py-4 px-6 btn-3d-green text-white font-black text-sm sm:text-base rounded-2xl flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <span>Entendi a aula! Bora Praticar ({selectedModule.exercises.length} exercícios)</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: PRÁTICA INTERATIVA                                           */}
      {/* =================================================================== */}
      {activeTab === 'practice' && !practiceFinished && currentExercise && (
        <div className="space-y-4 animate-in fade-in">
          {/* Practice Header: Progress Bar + Mode Toggle + Cheat Sheet */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black text-slate-700 dark:text-slate-200">
                  Exercício {exerciseIdx + 1} de {selectedModule.exercises.length}
                </span>
                {drillStreak >= 2 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 text-[11px] font-black">
                    <Flame className="w-3 h-3" />
                    {drillStreak} seguidos!
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Input Mode Toggle */}
                <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      soundEffects.playTap();
                      setInputMode('choice');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer transition-all ${
                      inputMode === 'choice'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    <span>Opções</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEffects.playTap();
                      setInputMode('type');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer transition-all ${
                      inputMode === 'type'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    <span>Digitar</span>
                  </button>
                </div>

                {/* Cheat Sheet Button */}
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playTap();
                    setShowCheatSheet(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-black flex items-center gap-1 cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-950 transition-colors"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>Colinha</span>
                </button>
              </div>
            </div>

            <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                style={{
                  width: `${Math.round(
                    ((exerciseIdx + (hasAnswered ? 1 : 0)) / selectedModule.exercises.length) * 100
                  )}%`,
                }}
              />
            </div>
          </div>

          {/* Exercise Card */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-5 sm:p-7 shadow-xs">
            {/* Exercise Type Pill */}
            <div className="mb-3">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full border ${
                  currentExercise.type === 'conjugate'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : currentExercise.type === 'fill_blank'
                    ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                    : 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800'
                }`}
              >
                {currentExercise.type === 'conjugate' && '⚡ Conjugação Direta'}
                {currentExercise.type === 'fill_blank' && '✍️ Complete a Frase'}
                {currentExercise.type === 'transform' && '🔄 Transforme a Frase'}
              </span>
            </div>

            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-4">
              {currentExercise.promptPt}
            </h3>

            {/* Exercise Visual Prompt */}
            {currentExercise.type === 'conjugate' && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 bg-slate-50 dark:bg-slate-800/60 border-2 border-slate-200/70 dark:border-slate-700 rounded-2xl p-5 mb-6">
                <div className="px-4 py-2.5 rounded-xl bg-sky-100 dark:bg-sky-950/80 border border-sky-300 dark:border-sky-700 text-center">
                  <span className="block text-[10px] font-black uppercase text-sky-700 dark:text-sky-300">
                    Sujeito
                  </span>
                  <span className="text-lg sm:text-xl font-black text-sky-950 dark:text-white">
                    {currentExercise.subject}
                  </span>
                </div>
                <span className="text-slate-400 font-black text-lg">+</span>
                <div className="px-4 py-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700 text-center">
                  <span className="block text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300">
                    Verbo
                  </span>
                  <span className="text-lg sm:text-xl font-black text-emerald-950 dark:text-white">
                    {currentExercise.baseVerb}
                  </span>
                </div>
                <span className="text-slate-400 font-black text-lg">→</span>
                <div
                  className={`px-4 py-2.5 rounded-xl border text-center ${
                    currentExercise.targetForm === 'Negativa'
                      ? 'bg-rose-100 dark:bg-rose-950/80 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                      : currentExercise.targetForm === 'Pergunta'
                      ? 'bg-amber-100 dark:bg-amber-950/80 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                      : 'bg-violet-100 dark:bg-violet-950/80 border-violet-300 dark:border-violet-700 text-violet-900 dark:text-violet-200'
                  }`}
                >
                  <span className="block text-[10px] font-black uppercase opacity-80">
                    Forma
                  </span>
                  <span className="text-base sm:text-lg font-black">
                    {currentExercise.targetForm}
                  </span>
                </div>
              </div>
            )}

            {currentExercise.type === 'fill_blank' && (
              <div className="bg-slate-50 dark:bg-slate-800/60 border-2 border-slate-200/70 dark:border-slate-700 rounded-2xl p-5 mb-6 text-center">
                <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mb-2">
                  {currentExercise.sentence?.split('___').map((part, i, arr) => (
                    <React.Fragment key={i}>
                      {part}
                      {i < arr.length - 1 && (
                        <span
                          className={`inline-block min-w-[84px] mx-1.5 px-3 py-0.5 rounded-xl border-b-4 ${
                            hasAnswered
                              ? isCurrentCorrect
                                ? 'bg-emerald-100 dark:bg-emerald-900/60 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                                : 'bg-rose-100 dark:bg-rose-900/60 border-rose-500 text-rose-800 dark:text-rose-200'
                              : 'bg-white dark:bg-slate-900 border-sky-400 text-sky-600 dark:text-sky-300'
                          }`}
                        >
                          {hasAnswered ? currentExercise.displayAnswer : '______'}
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </p>
                {currentExercise.sentencePt && (
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
                    🇧🇷 {currentExercise.sentencePt}
                  </p>
                )}
              </div>
            )}

            {currentExercise.type === 'transform' && (
              <div className="bg-slate-50 dark:bg-slate-800/60 border-2 border-slate-200/70 dark:border-slate-700 rounded-2xl p-5 mb-6 text-center">
                <span className="inline-block text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1">
                  Frase original
                </span>
                <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white mb-2">
                  "{currentExercise.sentence}"
                </p>
                {currentExercise.sentencePt && (
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
                    🇧🇷 {currentExercise.sentencePt}
                  </p>
                )}
              </div>
            )}

            {/* Answer Input: Choice vs Typing */}
            {inputMode === 'choice' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(shuffledOptionsMap[currentExercise.id] || currentExercise.options).map((opt) => {
                  const isSelected = selectedOption === opt;
                  const isCorrectOpt = currentExercise.acceptedAnswers.some(
                    (a) => normalizeAnswer(a) === normalizeAnswer(opt)
                  );

                  let btnStyle =
                    'bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 border-b-4 hover:border-emerald-400 dark:hover:border-emerald-600 text-slate-800 dark:text-slate-100';

                  if (hasAnswered) {
                    if (isCorrectOpt) {
                      btnStyle =
                        'bg-emerald-50 dark:bg-emerald-950/60 border-2 border-emerald-500 text-emerald-800 dark:text-emerald-200';
                    } else if (isSelected && !isCorrectOpt) {
                      btnStyle =
                        'bg-rose-50 dark:bg-rose-950/60 border-2 border-rose-500 text-rose-800 dark:text-rose-200';
                    } else {
                      btnStyle =
                        'bg-slate-50 dark:bg-slate-900 border-2 border-slate-200/60 dark:border-slate-800 text-slate-400 dark:text-slate-600 opacity-60';
                    }
                  }

                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={hasAnswered}
                      onClick={() => handleSelectOption(opt)}
                      className={`p-4 rounded-2xl text-left font-black text-sm sm:text-base transition-all flex items-center justify-between gap-2 ${
                        hasAnswered ? 'cursor-default' : 'cursor-pointer active:translate-y-0.5'
                      } ${btnStyle}`}
                    >
                      <span>{opt}</span>
                      {hasAnswered && isCorrectOpt && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      )}
                      {hasAnswered && isSelected && !isCorrectOpt && (
                        <XCircle className="w-5 h-5 text-rose-500 flex-shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <form onSubmit={handleSubmitTyped} className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    ref={inputRef}
                    type="text"
                    value={typedAnswer}
                    disabled={hasAnswered}
                    onChange={(e) => setTypedAnswer(e.target.value)}
                    placeholder={
                      currentExercise.type === 'transform'
                        ? 'Digite a frase transformada em inglês...'
                        : 'Digite a conjugação em inglês...'
                    }
                    className="flex-1 px-4 py-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 focus:border-emerald-500 focus:outline-none text-base font-bold text-slate-900 dark:text-white disabled:opacity-60"
                  />
                  {!hasAnswered && (
                    <button
                      type="submit"
                      disabled={!typedAnswer.trim()}
                      className="px-6 py-3.5 rounded-2xl btn-3d-green text-white font-black text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Verificar
                    </button>
                  )}
                </div>
                {!hasAnswered && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                    Dica: aceita tanto forma contraída (ex: isn&apos;t, don&apos;t) quanto completa (is not, do not).
                  </p>
                )}
              </form>
            )}

            {/* Instant Feedback Panel */}
            {hasAnswered && (
              <div
                className={`mt-5 rounded-2xl border-2 p-4 sm:p-5 animate-in fade-in slide-in-from-bottom-2 ${
                  isCurrentCorrect
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700'
                    : 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5">
                      {isCurrentCorrect ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                      )}
                      <span
                        className={`font-black text-sm sm:text-base ${
                          isCurrentCorrect
                            ? 'text-emerald-800 dark:text-emerald-200'
                            : 'text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        {isCurrentCorrect
                          ? 'Mandou bem! Resposta correta!'
                          : `Quase! Resposta correta: "${currentExercise.displayAnswer}"`}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium leading-relaxed mb-3">
                      💡 {currentExercise.explanationPt}
                    </p>

                    <button
                      type="button"
                      onClick={() => speakText(`fb-${currentExercise.id}`, currentExercise.audioSentence)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-700 dark:text-slate-200 hover:border-emerald-400 cursor-pointer transition-colors"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Ouvir: &quot;{currentExercise.audioSentence}&quot;</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleNextExercise}
                    autoFocus
                    className="px-6 py-3 rounded-2xl btn-3d-green text-white font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer flex-shrink-0"
                  >
                    <span>
                      {exerciseIdx + 1 < selectedModule.exercises.length
                        ? 'Próximo'
                        : 'Ver Resultado'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2B: PRACTICE COMPLETION SUMMARY                                 */}
      {/* =================================================================== */}
      {activeTab === 'practice' && practiceFinished && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 text-center animate-in zoom-in-95">
          <div className="flex justify-center mb-3">
            <LearnerMascot
              mood={
                records.filter((r) => r.isCorrect).length / Math.max(1, records.length) >= 0.7
                  ? 'celebrate'
                  : 'happy'
              }
              size="sm"
            />
          </div>

          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight mb-1">
            Treino Concluído! 🎉
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 font-medium mb-6">
            Módulo: <strong>{selectedModule.title}</strong>
          </p>

          {/* Metrics Row */}
          <div className="grid grid-cols-3 gap-3 max-w-md mx-auto mb-6">
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3">
              <Trophy className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto mb-1" />
              <span className="block text-xl font-black text-emerald-800 dark:text-emerald-200">
                {Math.round(
                  (records.filter((r) => r.isCorrect).length / Math.max(1, records.length)) * 100
                )}
                %
              </span>
              <span className="text-[11px] font-bold text-emerald-700/80 dark:text-emerald-300/80">
                Precisão
              </span>
            </div>
            <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 p-3">
              <CheckCircle2 className="w-5 h-5 text-sky-600 dark:text-sky-400 mx-auto mb-1" />
              <span className="block text-xl font-black text-sky-800 dark:text-sky-200">
                {records.filter((r) => r.isCorrect).length}/{records.length}
              </span>
              <span className="text-[11px] font-bold text-sky-700/80 dark:text-sky-300/80">
                Acertos
              </span>
            </div>
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-3">
              <Award className="w-5 h-5 text-amber-600 dark:text-amber-400 mx-auto mb-1" />
              <span className="block text-xl font-black text-amber-800 dark:text-amber-200">
                +{xpEarnedThisSession}
              </span>
              <span className="text-[11px] font-bold text-amber-700/80 dark:text-amber-300/80">
                XP Ganho
              </span>
            </div>
          </div>

          {/* Mistakes Review (if any) */}
          {records.some((r) => !r.isCorrect) && (
            <div className="text-left max-w-xl mx-auto mb-6">
              <h3 className="text-sm font-black text-slate-900 dark:text-white mb-2.5">
                Pontos para revisar neste módulo:
              </h3>
              <div className="space-y-2.5">
                {records
                  .filter((r) => !r.isCorrect)
                  .map((rec, i) => (
                    <div
                      key={i}
                      className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 text-xs sm:text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="text-rose-600 dark:text-rose-400 font-bold line-through">
                          {rec.userAnswer}
                        </span>
                        <span className="text-slate-400">→</span>
                        <span className="text-emerald-700 dark:text-emerald-300 font-black">
                          {rec.exercise.displayAnswer}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 font-medium">
                        {rec.exercise.explanationPt}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                soundEffects.playTap();
                initPracticeForModule(selectedModule);
              }}
              className="w-full sm:w-auto px-5 py-3 rounded-2xl btn-3d-slate font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Praticar Novamente</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEffects.playTap();
                setActiveTab('lesson');
              }}
              className="w-full sm:w-auto px-5 py-3 rounded-2xl btn-3d-slate font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Rever Aula</span>
            </button>

            {nextModule && (
              <button
                type="button"
                onClick={() => openModule(nextModule, 'lesson')}
                className="w-full sm:w-auto px-6 py-3 rounded-2xl btn-3d-green text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Próximo: {nextModule.title}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* CHEAT SHEET MODAL ("COLINHA")                                       */}
      {/* =================================================================== */}
      {showCheatSheet && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border-2 border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Colinha Rápida
                </span>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {selectedModule.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCheatSheet(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Formulas */}
            <div className="space-y-2 mb-4 text-xs">
              {(
                [
                  { label: '+ Afirmativa', blocks: selectedModule.formulas.affirmative },
                  { label: '- Negativa', blocks: selectedModule.formulas.negative },
                  { label: '? Pergunta', blocks: selectedModule.formulas.question },
                ] as const
              ).map((f) => (
                <div
                  key={f.label}
                  className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-2.5 flex flex-wrap items-center gap-1.5"
                >
                  <span className="font-black text-slate-500 dark:text-slate-400 mr-1">
                    {f.label}:
                  </span>
                  {f.blocks.map((b, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-extrabold text-slate-800 dark:text-slate-100"
                    >
                      {b.example}
                    </span>
                  ))}
                </div>
              ))}
            </div>

            {/* Quick Conjugation Table */}
            <div className="overflow-x-auto mb-4">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 font-black">
                    <th className="py-1.5 pr-2">Pronome</th>
                    <th className="py-1.5 px-2 text-emerald-600">Afirm.</th>
                    <th className="py-1.5 px-2 text-rose-500">Neg.</th>
                    <th className="py-1.5 pl-2 text-amber-600">Perg.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedModule.verbExamples[0].rows.map((r, i) => (
                    <tr key={i}>
                      <td className="py-1.5 pr-2 font-black text-slate-800 dark:text-slate-100">
                        {r.pronoun}
                      </td>
                      <td className="py-1.5 px-2 font-bold text-emerald-700 dark:text-emerald-300">
                        {r.affirmative}
                      </td>
                      <td className="py-1.5 px-2 font-bold text-rose-600 dark:text-rose-400">
                        {r.negative}
                      </td>
                      <td className="py-1.5 pl-2 font-bold text-amber-700 dark:text-amber-300">
                        {r.question}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={() => setShowCheatSheet(false)}
              className="w-full py-3 rounded-2xl btn-3d-green text-white font-black text-xs cursor-pointer"
            >
              Voltar para o exercício
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
