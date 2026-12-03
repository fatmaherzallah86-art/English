import { useMemo, useState } from 'react';
import { Mic, Search, Volume2 } from 'lucide-react';
import { CefrLevel, LexiconItem } from '../types';
import { playBase64Wav } from '../utils/audio';

interface FieldGlossaryProps {
  items: LexiconItem[];
  arabicCoach: boolean;
  onPracticeTerm: (term: string, level: CefrLevel) => void;
  onLogLexiconActivity: (minutes: number) => void;
}

export function FieldGlossary({
  items,
  arabicCoach,
  onPracticeTerm,
  onLogLexiconActivity,
}: FieldGlossaryProps) {
  const [filterLevel, setFilterLevel] = useState<'ALL' | CefrLevel>('ALL');
  const [query, setQuery] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const levelMatch = filterLevel === 'ALL' || item.level === filterLevel;
      const queryMatch =
        !q ||
        item.term.toLowerCase().includes(q) ||
        item.definition.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.arabic.includes(q);
      return levelMatch && queryMatch;
    });
  }, [items, filterLevel, query]);

  async function handlePronounce(item: LexiconItem) {
    setAudioError(null);
    setPlayingId(item.id);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `${item.term}. ${item.example}`,
          voiceName: 'Kore',
          style: 'Clear, natural workplace English pronunciation',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not synthesize audio.');
      }
      onLogLexiconActivity(1);
      await playBase64Wav(data.audioBase64, 1.0, () => setPlayingId(null));
    } catch (err) {
      setPlayingId(null);
      setAudioError(err instanceof Error ? err.message : 'Audio playback error.');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2">
          <p className="text-xs font-mono text-slate-500">10% Applied Support · NGO &amp; Community Lexicon</p>
          <h1 className="font-editorial text-3xl font-semibold text-slate-900">
            Field Lexicon &amp; Saved Expressions
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Every development term you save during Speaking roleplays or Reading briefs appears here with spoken pronunciation and workplace context.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
          {filtered.length} of {items.length} terms shown
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(['ALL', 'B1', 'B2', 'C1'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setFilterLevel(lvl)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterLevel === lvl
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lvl === 'ALL' ? 'All Levels' : lvl}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by term, sector, or Arabic..."
            className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
          />
        </div>
      </div>

      {audioError && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3">
          {audioError}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-base font-medium text-slate-900">No matching workplace terms found</p>
          <p className="text-sm text-slate-500">
            Try clearing your search filter or save new expressions during Speaking and Reading sessions.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const isPlaying = playingId === item.id;
            return (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                      <span className="font-semibold text-teal-800">{item.level}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePronounce(item)}
                      disabled={isPlaying}
                      aria-label={`Listen to ${item.term}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-teal-700" />
                      {isPlaying ? 'Playing...' : 'Hear'}
                    </button>
                  </div>

                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">{item.term}</h2>
                    {arabicCoach && (
                      <p className="text-sm text-teal-900 mt-0.5" dir="rtl">
                        {item.arabic}
                      </p>
                    )}
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{item.definition}</p>

                  <div className="bg-slate-50 border border-slate-100 rounded-lg p-3">
                    <p className="text-xs font-mono text-slate-500 mb-1">Workplace Usage</p>
                    <p className="text-xs text-slate-800 leading-relaxed">“{item.example}”</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onPracticeTerm(item.term, item.level)}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  Use in Speaking Studio
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
