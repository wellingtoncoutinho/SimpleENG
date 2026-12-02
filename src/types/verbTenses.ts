export type VerbTenseId =
  | 'to_be_present'
  | 'to_be_past'
  | 'simple_present'
  | 'present_continuous'
  | 'simple_past'
  | 'future_will_going'
  | 'present_perfect'
  | 'modals';

export type VerbTenseTier = 'fundacao' | 'essencial' | 'intermediario';

export type SentenceForm = 'affirmative' | 'negative' | 'question';

export interface FormulaBlock {
  label: string;
  example: string;
  color: 'emerald' | 'sky' | 'amber' | 'violet' | 'rose' | 'slate';
}

export interface ConjugationRow {
  pronoun: string;
  pronounPt: string;
  affirmative: string;
  negative: string;
  question: string;
  contraction?: string;
  audioExample: string;
  ptTranslation: string;
}

export interface VerbExampleSet {
  id: string;
  verbLabel: string;
  verbPt: string;
  rows: ConjugationRow[];
}

export interface CommonMistake {
  wrong: string;
  right: string;
  explanation: string;
}

export interface SpecialReferenceItem {
  col1: string;
  col2: string;
  col3: string;
}

export interface SpecialReferenceSection {
  title: string;
  subtitle: string;
  headers: [string, string, string];
  items: SpecialReferenceItem[];
}

export interface VerbExercise {
  id: string;
  type: 'conjugate' | 'fill_blank' | 'transform';
  promptPt: string;
  subject?: string;
  baseVerb?: string;
  targetForm?: 'Afirmativa' | 'Negativa' | 'Pergunta';
  sentence?: string;
  sentencePt?: string;
  options: string[];
  acceptedAnswers: string[];
  displayAnswer: string;
  audioSentence: string;
  explanationPt: string;
}

export interface VerbTenseModule {
  id: VerbTenseId;
  order: number;
  tier: VerbTenseTier;
  title: string;
  englishTitle: string;
  shortBadge: string;
  summaryPt: string;
  whenToUse: string[];
  ptComparison: string;
  formulas: {
    affirmative: FormulaBlock[];
    negative: FormulaBlock[];
    question: FormulaBlock[];
  };
  verbExamples: VerbExampleSet[];
  specialReference?: SpecialReferenceSection;
  commonMistakes: CommonMistake[];
  exercises: VerbExercise[];
}

export interface VerbTenseModuleProgress {
  lessonRead: boolean;
  completedCount: number;
  bestAccuracy: number;
  lastPracticedAt?: string;
}

export type VerbTensesProgressMap = Partial<Record<VerbTenseId, VerbTenseModuleProgress>>;
