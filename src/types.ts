export type CefrLevel = 'B1' | 'B2' | 'C1';

export type WorkspaceSection = 'studio' | 'speaking' | 'reading' | 'glossary';

export interface LexiconItem {
  id: string;
  term: string;
  level: CefrLevel;
  category: string;
  definition: string;
  arabic: string;
  example: string;
}

export interface SpeakingScenario {
  id: string;
  level: CefrLevel;
  category: string;
  title: string;
  summary: string;
  rolePartner: string;
  userRole: string;
  context: string;
  openingLine: string;
  voiceName: 'Kore' | 'Charon' | 'Puck' | 'Fenrir' | 'Zephyr';
  imageUrl?: string;
  targetObjectives: string[];
  starterPhrases: string[];
}

export interface ShadowDrill {
  id: string;
  level: CefrLevel;
  contextLabel: string;
  phrase: string;
  focusNote: string;
  arabicHint: string;
}

export interface CoachFeedback {
  registerNote: string;
  grammarUpgrade: string;
  upgradedPhrase: string;
  scoreFluency: number;
  scoreRegister: number;
  scoreClarity: number;
  arabicTip?: string;
  keyVocabulary: Array<{
    term: string;
    definition: string;
    arabic: string;
    example: string;
  }>;
}

export interface ConversationTurn {
  id: string;
  role: 'partner' | 'user';
  text: string;
  timestamp: string;
  feedback?: CoachFeedback;
}

export interface ReadingQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ReadingBrief {
  id: string;
  level: CefrLevel;
  docType: string;
  title: string;
  readMinutes: number;
  paragraphs: string[];
  lexicon: Array<{
    term: string;
    definition: string;
    arabic: string;
    example: string;
  }>;
  questions: ReadingQuestion[];
  speakingSummaryPrompt: string;
}

export interface PracticeStats {
  speakingMinutes: number;
  readingMinutes: number;
  lexiconMinutes: number;
  speakingTurnsCompleted: number;
  briefsCompleted: number;
  drillsCompleted: number;
}
