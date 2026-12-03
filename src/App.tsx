import { useEffect, useState } from 'react';
import { TopBar } from './components/TopBar';
import { StudioOverview } from './components/StudioOverview';
import { SpeakingStudio } from './components/SpeakingStudio';
import { ReadingLab } from './components/ReadingLab';
import { FieldGlossary } from './components/FieldGlossary';
import {
  INITIAL_LEXICON,
  READING_BRIEFS,
  SHADOW_DRILLS,
  SPEAKING_SCENARIOS,
} from './data/curriculum';
import {
  CefrLevel,
  LexiconItem,
  PracticeStats,
  ReadingBrief,
  SpeakingScenario,
  WorkspaceSection,
} from './types';

const STORAGE_KEYS = {
  stats: 'civicvoice_stats_v1',
  lexicon: 'civicvoice_lexicon_v1',
  level: 'civicvoice_level_v1',
  arabicCoach: 'civicvoice_arabic_v1',
};

const DEFAULT_STATS: PracticeStats = {
  speakingMinutes: 0,
  readingMinutes: 0,
  lexiconMinutes: 0,
  speakingTurnsCompleted: 0,
  briefsCompleted: 0,
  drillsCompleted: 0,
};

function safeGetStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or iframe restrictions
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('studio');

  const [level, setLevel] = useState<CefrLevel>(() => {
    const saved = safeGetStorage(STORAGE_KEYS.level);
    return saved === 'B1' || saved === 'B2' || saved === 'C1' ? saved : 'B1';
  });

  const [arabicCoach, setArabicCoach] = useState<boolean>(() => {
    const saved = safeGetStorage(STORAGE_KEYS.arabicCoach);
    return saved ? saved === 'true' : true;
  });

  const [stats, setStats] = useState<PracticeStats>(() => {
    try {
      const raw = safeGetStorage(STORAGE_KEYS.stats);
      return raw ? { ...DEFAULT_STATS, ...JSON.parse(raw) } : DEFAULT_STATS;
    } catch {
      return DEFAULT_STATS;
    }
  });

  const [lexicon, setLexicon] = useState<LexiconItem[]>(() => {
    try {
      const raw = safeGetStorage(STORAGE_KEYS.lexicon);
      return raw ? JSON.parse(raw) : INITIAL_LEXICON;
    } catch {
      return INITIAL_LEXICON;
    }
  });

  const [scenarios, setScenarios] = useState<SpeakingScenario[]>(SPEAKING_SCENARIOS);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(SPEAKING_SCENARIOS[0].id);

  const [briefs, setBriefs] = useState<ReadingBrief[]>(READING_BRIEFS);
  const [selectedBriefId, setSelectedBriefId] = useState<string>(READING_BRIEFS[0].id);

  const [prefillPhrase, setPrefillPhrase] = useState<string | undefined>(undefined);

  useEffect(() => {
    safeSetStorage(STORAGE_KEYS.level, level);
  }, [level]);

  useEffect(() => {
    safeSetStorage(STORAGE_KEYS.arabicCoach, String(arabicCoach));
  }, [arabicCoach]);

  useEffect(() => {
    safeSetStorage(STORAGE_KEYS.stats, JSON.stringify(stats));
  }, [stats]);

  useEffect(() => {
    safeSetStorage(STORAGE_KEYS.lexicon, JSON.stringify(lexicon));
  }, [lexicon]);

  function handleChangeLevel(nextLevel: CefrLevel) {
    setLevel(nextLevel);
    const matchingScenario = scenarios.find((s) => s.level === nextLevel);
    if (matchingScenario) setSelectedScenarioId(matchingScenario.id);
    const matchingBrief = briefs.find((b) => b.level === nextLevel);
    if (matchingBrief) setSelectedBriefId(matchingBrief.id);
  }

  function handleSaveLexicon(item: Omit<LexiconItem, 'id'>) {
    setLexicon((prev) => {
      if (prev.some((existing) => existing.term.toLowerCase() === item.term.toLowerCase())) {
        return prev;
      }
      return [{ ...item, id: `lex-${Date.now()}` }, ...prev];
    });
    setStats((prev) => ({
      ...prev,
      lexiconMinutes: prev.lexiconMinutes + 1,
    }));
  }

  function handleSelectScenarioAndGo(scenarioId: string) {
    setSelectedScenarioId(scenarioId);
    setActiveSection('speaking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSelectBriefAndGo(briefId: string) {
    setSelectedBriefId(briefId);
    setActiveSection('reading');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeSection={activeSection}
        onNavigate={(sec) => {
          setActiveSection(sec);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onStartPrimary={() => {
          setActiveSection('speaking');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {activeSection === 'studio' && (
          <StudioOverview
            level={level}
            onChangeLevel={handleChangeLevel}
            arabicCoach={arabicCoach}
            onToggleArabicCoach={() => setArabicCoach((v) => !v)}
            stats={stats}
            scenarios={scenarios}
            briefs={briefs}
            onSelectScenario={handleSelectScenarioAndGo}
            onSelectBrief={handleSelectBriefAndGo}
            onGoToSpeaking={() => setActiveSection('speaking')}
            onGoToReading={() => setActiveSection('reading')}
          />
        )}

        {activeSection === 'speaking' && (
          <SpeakingStudio
            level={level}
            onChangeLevel={handleChangeLevel}
            arabicCoach={arabicCoach}
            onToggleArabicCoach={() => setArabicCoach((v) => !v)}
            scenarios={scenarios}
            selectedScenarioId={selectedScenarioId}
            onSelectScenario={setSelectedScenarioId}
            onAddCustomScenario={(sc) => setScenarios((prev) => [sc, ...prev])}
            drills={SHADOW_DRILLS}
            prefillPhrase={prefillPhrase}
            onClearPrefill={() => setPrefillPhrase(undefined)}
            onSaveLexicon={handleSaveLexicon}
            onRecordSpeakingTurn={(minutes) =>
              setStats((prev) => ({
                ...prev,
                speakingMinutes: prev.speakingMinutes + minutes,
                speakingTurnsCompleted: prev.speakingTurnsCompleted + 1,
              }))
            }
            onRecordDrill={(minutes) =>
              setStats((prev) => ({
                ...prev,
                speakingMinutes: prev.speakingMinutes + minutes,
                drillsCompleted: prev.drillsCompleted + 1,
              }))
            }
          />
        )}

        {activeSection === 'reading' && (
          <ReadingLab
            level={level}
            onChangeLevel={handleChangeLevel}
            arabicCoach={arabicCoach}
            onToggleArabicCoach={() => setArabicCoach((v) => !v)}
            briefs={briefs}
            selectedBriefId={selectedBriefId}
            onSelectBrief={setSelectedBriefId}
            onAddCustomBrief={(b) => setBriefs((prev) => [b, ...prev])}
            onSaveLexicon={handleSaveLexicon}
            onRecordReadingComplete={(minutes) =>
              setStats((prev) => ({
                ...prev,
                readingMinutes: prev.readingMinutes + minutes,
                briefsCompleted: prev.briefsCompleted + 1,
              }))
            }
            onRecordSpeakingSummary={(minutes) =>
              setStats((prev) => ({
                ...prev,
                speakingMinutes: prev.speakingMinutes + minutes,
                speakingTurnsCompleted: prev.speakingTurnsCompleted + 1,
              }))
            }
          />
        )}

        {activeSection === 'glossary' && (
          <FieldGlossary
            items={lexicon}
            arabicCoach={arabicCoach}
            onPracticeTerm={(term, termLevel) => {
              handleChangeLevel(termLevel);
              setPrefillPhrase(term);
              setActiveSection('speaking');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onLogLexiconActivity={(minutes) =>
              setStats((prev) => ({
                ...prev,
                lexiconMinutes: prev.lexiconMinutes + minutes,
              }))
            }
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1280px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>CivicVoice · Development &amp; Community Workplace English (B1–C1)</span>
          <span>60% Active Speaking · 30% Analytical Reading · 10% Field Lexicon</span>
        </div>
      </footer>
    </div>
  );
}
