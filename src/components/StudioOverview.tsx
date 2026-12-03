import { ArrowRight, BookOpen, Mic, Volume2 } from 'lucide-react';
import { CefrLevel, PracticeStats, ReadingBrief, SpeakingScenario } from '../types';

interface StudioOverviewProps {
  level: CefrLevel;
  onChangeLevel: (level: CefrLevel) => void;
  arabicCoach: boolean;
  onToggleArabicCoach: () => void;
  stats: PracticeStats;
  scenarios: SpeakingScenario[];
  briefs: ReadingBrief[];
  onSelectScenario: (scenarioId: string) => void;
  onSelectBrief: (briefId: string) => void;
  onGoToSpeaking: () => void;
  onGoToReading: () => void;
}

const LEVEL_DESCRIPTIONS: Record<CefrLevel, { label: string; arabic: string; focus: string }> = {
  B1: {
    label: 'B1 Threshold',
    arabic: 'المستوى المتوسط: تقارير ميدانية واجتماعات الفريق اليومية',
    focus: 'Clear field updates, community interviews, and practical problem-solving.',
  },
  B2: {
    label: 'B2 Vantage',
    arabic: 'المستوى فوق المتوسط: تنسيق المانحين وحل خلافات أصحاب المصلحة',
    focus: 'Donor briefings, risk mitigation, and diplomatic stakeholder mediation.',
  },
  C1: {
    label: 'C1 Operational',
    arabic: 'المستوى المتقدم: الدفاع عن المنح والسياسات وبناء التحالفات',
    focus: 'Policy defense, safeguarding frameworks, and cross-sector coalition negotiation.',
  },
};

export function StudioOverview({
  level,
  onChangeLevel,
  arabicCoach,
  onToggleArabicCoach,
  stats,
  scenarios,
  briefs,
  onSelectScenario,
  onSelectBrief,
  onGoToSpeaking,
  onGoToReading,
}: StudioOverviewProps) {
  const levelScenarios = scenarios.filter((s) => s.level === level);
  const levelBriefs = briefs.filter((b) => b.level === level);

  const totalMinutes = stats.speakingMinutes + stats.readingMinutes + stats.lexiconMinutes;
  const speakingShare = totalMinutes > 0 ? Math.round((stats.speakingMinutes / totalMinutes) * 100) : 60;
  const readingShare = totalMinutes > 0 ? Math.round((stats.readingMinutes / totalMinutes) * 100) : 30;
  const lexiconShare = totalMinutes > 0 ? Math.max(0, 100 - speakingShare - readingShare) : 10;

  return (
    <div className="space-y-10">
      {/* Workspace Toolbar: Level Switcher + Arabic Coaching Helper */}
      <section
        aria-label="Practice configuration"
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {(['B1', 'B2', 'C1'] as CefrLevel[]).map((lvl) => {
              const active = level === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => onChangeLevel(lvl)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-teal-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {LEVEL_DESCRIPTIONS[lvl].label}
                </button>
              );
            })}
          </div>
          <div className="text-sm text-slate-600">
            <span>{LEVEL_DESCRIPTIONS[level].focus}</span>
            {arabicCoach && (
              <p className="text-xs text-teal-800 mt-1" dir="rtl">
                {LEVEL_DESCRIPTIONS[level].arabic}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleArabicCoach}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto ${
            arabicCoach
              ? 'bg-teal-50 border-teal-200 text-teal-900'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Arabic Coaching Notes: {arabicCoach ? 'On' : 'Off'}
        </button>
      </section>

      {/* Hero Split: Balanced 2-Column Editorial Overview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <p className="text-xs font-mono text-slate-500 tracking-wide">
              CEFR B1 to C1 · Development &amp; Community Practice
            </p>
            <h1 className="font-editorial text-3xl sm:text-4xl lg:text-[2.65rem] font-semibold leading-[1.15] text-slate-900 max-w-2xl [text-wrap:balance]">
              Speak and read with authority across community and NGO workspaces.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Train directly on real-world workplace interactions—from neighborhood needs assessments and donor briefings to safeguarding panels—structured around 60% active speaking and 30% analytical reading.
            </p>
            {arabicCoach && (
              <p className="text-sm text-teal-900 bg-teal-50/70 border border-teal-100 rounded-lg px-4 py-3 leading-relaxed" dir="rtl">
                مساحة تدريبية تفاعلية لتطوير الإنجليزية المهنية في مجال التنمية والعمل المجتمعي من B1 إلى C1، مع تركيز 60% على التحدث الفعلي و30% على قراءة التقارير وموجزات السياسات.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onGoToSpeaking}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              Enter Speaking Studio (60%)
            </button>
            <button
              type="button"
              onClick={onGoToReading}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              Open Reading Briefs (30%)
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-full bg-slate-100">
          <img
            src="/src/assets/images/hero_community_workshop_1796336280477.jpg"
            alt="Community development facilitators and neighborhood leaders reviewing local planning maps in a workshop"
            referrerPolicy="no-referrer"
            className="w-full h-full lg:h-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-900/65 via-slate-900/15 to-transparent"
          />
          <div className="absolute bottom-4 left-4 right-4 text-white">
            <p className="text-xs font-mono text-slate-200">
              Active Track · {level} Practitioners
            </p>
            <p className="text-sm font-medium mt-0.5">
              Voice roleplay, instant transcription, and policy reading briefs
            </p>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Practice Balance Strip */}
      <section aria-label="Training allocation and progress" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-xs text-slate-500 font-medium">Speaking Focus Target</p>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-teal-800 tabular-nums">60%</span>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Current: {speakingShare}% · {stats.speakingMinutes}m
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-teal-700" style={{ width: `${Math.min(100, speakingShare)}%` }} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-xs text-slate-500 font-medium">Reading Focus Target</p>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-blue-700 tabular-nums">30%</span>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Current: {readingShare}% · {stats.readingMinutes}m
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-blue-700" style={{ width: `${Math.min(100, readingShare)}%` }} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-xs text-slate-500 font-medium">Applied Workplace Lexicon</p>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-800 tabular-nums">10%</span>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Current: {lexiconShare}% · {stats.lexiconMinutes}m
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-slate-700" style={{ width: `${Math.min(100, lexiconShare)}%` }} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-xs text-slate-500 font-medium">Completed Practice Turns</p>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {stats.speakingTurnsCompleted + stats.drillsCompleted}
            </span>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {stats.briefsCompleted} briefs read
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Track progress across B1, B2, and C1 modules
          </p>
        </div>
      </section>

      {/* Active Level Speaking Scenarios (60% Spotlight) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-xs font-mono text-teal-800">Primary Track · 60% Speaking</p>
            <h2 className="font-editorial text-2xl font-semibold text-slate-900 mt-1">
              {level} Workplace Speaking Scenarios
            </h2>
          </div>
          <button
            type="button"
            onClick={onGoToSpeaking}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-800 hover:text-teal-900 cursor-pointer whitespace-nowrap shrink-0"
          >
            View all scenarios &amp; shadowing drills
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {levelScenarios.map((scenario) => (
            <article
              key={scenario.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-slate-300 transition-colors"
            >
              {scenario.imageUrl ? (
                <div className="aspect-[16/9] w-full bg-slate-100 overflow-hidden">
                  <img
                    src={scenario.imageUrl}
                    alt={scenario.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="aspect-[16/9] w-full bg-slate-100 flex items-center justify-center border-b border-slate-200 px-6">
                  <div className="text-center space-y-1.5">
                    <Volume2 className="w-6 h-6 text-teal-700 mx-auto" />
                    <p className="text-xs font-mono text-slate-600">{scenario.rolePartner}</p>
                    <p className="text-xs text-slate-500 max-w-xs">{scenario.userRole}</p>
                  </div>
                </div>
              )}

              <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                    <span>{scenario.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{scenario.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>Roleplay</span>
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900">{scenario.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{scenario.summary}</p>
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                  <span className="text-xs text-slate-500 truncate">
                    With {scenario.rolePartner}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectScenario(scenario.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Practice Aloud
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Active Level Reading Briefs (30% Spotlight) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-xs font-mono text-blue-700">Secondary Track · 30% Reading</p>
            <h2 className="font-editorial text-2xl font-semibold text-slate-900 mt-1">
              {level} Field Reports &amp; Policy Briefs
            </h2>
          </div>
          <button
            type="button"
            onClick={onGoToReading}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            Open Reading Lab
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {levelBriefs.map((brief) => (
            <article
              key={brief.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6"
            >
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                  <span>{brief.level}</span>
                  <span aria-hidden="true">·</span>
                  <span>{brief.docType}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{brief.readMinutes} min read</span>
                </div>
                <h3 className="text-lg font-semibold text-slate-900">{brief.title}</h3>
                <p className="text-sm text-slate-600 line-clamp-2">{brief.paragraphs[0]}</p>
              </div>

              <button
                type="button"
                onClick={() => onSelectBrief(brief.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-center"
              >
                <BookOpen className="w-4 h-4 text-blue-700" />
                Read &amp; Summarize Aloud
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
