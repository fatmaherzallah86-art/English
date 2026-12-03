import { Fragment, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Mic,
  Plus,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import { CefrLevel, LexiconItem, ReadingBrief } from '../types';
import { ActiveRecorder, playBase64Wav, startMicRecorder, stopActiveAudio } from '../utils/audio';

interface ReadingLabProps {
  level: CefrLevel;
  onChangeLevel: (level: CefrLevel) => void;
  arabicCoach: boolean;
  onToggleArabicCoach: () => void;
  briefs: ReadingBrief[];
  selectedBriefId: string;
  onSelectBrief: (id: string) => void;
  onAddCustomBrief: (brief: ReadingBrief) => void;
  onSaveLexicon: (item: Omit<LexiconItem, 'id'>) => void;
  onRecordReadingComplete: (minutes: number) => void;
  onRecordSpeakingSummary: (minutes: number) => void;
}

interface SummaryEvaluation {
  comprehensionScore: number;
  speakingDeliveryScore: number;
  feedback: string;
  modelSummary: string;
  arabicTip?: string;
}

export function ReadingLab({
  level,
  onChangeLevel,
  arabicCoach,
  onToggleArabicCoach,
  briefs,
  selectedBriefId,
  onSelectBrief,
  onAddCustomBrief,
  onSaveLexicon,
  onRecordReadingComplete,
  onRecordSpeakingSummary,
}: ReadingLabProps) {
  const levelBriefs = briefs.filter((b) => b.level === level);
  const activeBrief = briefs.find((b) => b.id === selectedBriefId) || levelBriefs[0] || briefs[0];

  const [selectedTerm, setSelectedTerm] = useState(activeBrief.lexicon[0] || null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [savedTerms, setSavedTerms] = useState<Record<string, boolean>>({});
  const [completedBriefs, setCompletedBriefs] = useState<Record<string, boolean>>({});

  // Custom Brief Generator
  const [showGenerator, setShowGenerator] = useState(false);
  const [customTopic, setCustomTopic] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  // Audio playback
  const [isPlayingBrief, setIsPlayingBrief] = useState(false);
  const [isPlayingTerm, setIsPlayingTerm] = useState(false);

  // 60/30 Bridge: Spoken Summary
  const [summaryDraft, setSummaryDraft] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isEvaluatingSummary, setIsEvaluatingSummary] = useState(false);
  const [summaryEval, setSummaryEval] = useState<SummaryEvaluation | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<ActiveRecorder | null>(null);
  const secTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSelectedTerm(activeBrief.lexicon[0] || null);
    setAnswers({});
    setSummaryDraft('');
    setSummaryEval(null);
    stopActiveAudio();
    setIsPlayingBrief(false);
  }, [activeBrief.id]);

  useEffect(() => {
    return () => {
      stopActiveAudio();
      recorderRef.current?.cancel();
      if (secTimerRef.current) window.clearInterval(secTimerRef.current);
    };
  }, []);

  function handleSelectAnswer(qIdx: number, optIdx: number) {
    const next = { ...answers, [qIdx]: optIdx };
    setAnswers(next);

    if (
      Object.keys(next).length === activeBrief.questions.length &&
      !completedBriefs[activeBrief.id]
    ) {
      setCompletedBriefs((prev) => ({ ...prev, [activeBrief.id]: true }));
      onRecordReadingComplete(activeBrief.readMinutes || 4);
    }
  }

  async function handleReadAloudBrief() {
    if (isPlayingBrief) {
      stopActiveAudio();
      setIsPlayingBrief(false);
      return;
    }
    setErrorMsg(null);
    setIsPlayingBrief(true);
    try {
      const fullText = `${activeBrief.title}. ${activeBrief.paragraphs.join(' ')}`;
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: fullText.slice(0, 1400),
          voiceName: 'Charon',
          style: 'Clear, measured policy briefing narrator',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not synthesize audio.');
      await playBase64Wav(data.audioBase64, 1.0, () => setIsPlayingBrief(false));
    } catch (err) {
      setIsPlayingBrief(false);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to play brief audio.');
    }
  }

  async function handlePronounceTerm(text: string) {
    setErrorMsg(null);
    setIsPlayingTerm(true);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceName: 'Kore',
          style: 'Crisp workplace pronunciation',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Speech error.');
      await playBase64Wav(data.audioBase64, 1.0, () => setIsPlayingTerm(false));
    } catch (err) {
      setIsPlayingTerm(false);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to pronounce term.');
    }
  }

  async function handleStartSummaryRec() {
    setErrorMsg(null);
    stopActiveAudio();
    setIsPlayingBrief(false);
    try {
      const rec = await startMicRecorder();
      recorderRef.current = rec;
      setIsRecording(true);
      setRecordingSec(0);
      secTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message} You can type your summary directly below.`
          : 'Microphone unavailable. Type your summary below.'
      );
    }
  }

  async function handleStopSummaryRec() {
    if (!recorderRef.current) return;
    if (secTimerRef.current) window.clearInterval(secTimerRef.current);
    setIsRecording(false);
    try {
      const { base64, mimeType } = await recorderRef.current.stop();
      recorderRef.current = null;
      setIsTranscribing(true);

      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: base64, mimeType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Transcription error.');
      if (data.transcript) {
        setSummaryDraft((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to transcribe summary.');
    } finally {
      setIsTranscribing(false);
    }
  }

  async function handleEvaluateSummary() {
    if (!summaryDraft.trim() || isEvaluatingSummary) return;
    setIsEvaluatingSummary(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/reading/evaluate-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          briefTitle: activeBrief.title,
          briefText: activeBrief.paragraphs.join('\n\n'),
          summaryPrompt: activeBrief.speakingSummaryPrompt,
          userSummary: summaryDraft.trim(),
          level: activeBrief.level,
          arabicCoach,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Summary evaluation failed.');
      setSummaryEval(data);
      onRecordSpeakingSummary(2);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to evaluate summary.');
    } finally {
      setIsEvaluatingSummary(false);
    }
  }

  async function handleGenerateBrief(e: React.FormEvent) {
    e.preventDefault();
    if (!customTopic.trim() || isGenerating) return;
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/reading/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: customTopic.trim(), level }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate reading brief.');

      const newBrief: ReadingBrief = {
        id: `brief-${Date.now()}`,
        level,
        docType: data.docType || 'Field Brief',
        title: data.title || customTopic.trim(),
        readMinutes: Number(data.readMinutes) || 4,
        paragraphs: Array.isArray(data.paragraphs) ? data.paragraphs : [],
        lexicon: Array.isArray(data.lexicon) ? data.lexicon : [],
        questions: Array.isArray(data.questions) ? data.questions : [],
        speakingSummaryPrompt:
          data.speakingSummaryPrompt || 'Summarize the key takeaways aloud in 45 seconds.',
      };
      onAddCustomBrief(newBrief);
      onSelectBrief(newBrief.id);
      setCustomTopic('');
      setShowGenerator(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate brief.');
    } finally {
      setIsGenerating(false);
    }
  }

  function renderHighlightedParagraph(paragraph: string) {
    if (!activeBrief.lexicon.length) return paragraph;
    const escapedTerms = activeBrief.lexicon
      .map((l) => l.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .filter(Boolean);
    if (!escapedTerms.length) return paragraph;

    const regex = new RegExp(`(${escapedTerms.join('|')})`, 'gi');
    const parts = paragraph.split(regex);

    return parts.map((part, idx) => {
      const match = activeBrief.lexicon.find(
        (l) => l.term.toLowerCase() === part.toLowerCase()
      );
      if (!match) return <Fragment key={idx}>{part}</Fragment>;

      const isSelected = selectedTerm?.term.toLowerCase() === match.term.toLowerCase();
      return (
        <button
          key={idx}
          type="button"
          onClick={() => setSelectedTerm(match)}
          className={`inline font-medium px-1 rounded underline decoration-2 underline-offset-4 transition-colors cursor-pointer ${
            isSelected
              ? 'bg-blue-100 text-blue-950 decoration-blue-700'
              : 'bg-blue-50/70 text-slate-900 decoration-blue-400 hover:bg-blue-100'
          }`}
        >
          {part}
        </button>
      );
    });
  }

  return (
    <div className="space-y-6">
      {/* Reading Sub-Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['B1', 'B2', 'C1'] as CefrLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onChangeLevel(lvl)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  level === lvl
                    ? 'bg-white text-blue-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lvl} Briefs
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto">
            {levelBriefs.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBrief(b.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  b.id === activeBrief.id
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {b.docType}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onToggleArabicCoach}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              arabicCoach
                ? 'bg-teal-50 border-teal-200 text-teal-900'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Arabic Notes: {arabicCoach ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => setShowGenerator((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Generate Brief
          </button>
        </div>
      </div>

      {showGenerator && (
        <form
          onSubmit={handleGenerateBrief}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <input
            type="text"
            value={customTopic}
            onChange={(e) => setCustomTopic(e.target.value)}
            placeholder={`Enter a ${level} development topic (e.g., "Community climate adaptation grants")`}
            className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700"
          />
          <button
            type="submit"
            disabled={isGenerating || !customTopic.trim()}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGenerating ? 'Writing Brief...' : `Create ${level} Brief`}
          </button>
        </form>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3">
          {errorMsg}
        </div>
      )}

      {/* Main Split: Editorial Brief + Interactive Comprehension & 60/30 Spoken Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (65%): Reading Brief */}
        <article className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-3 border-b border-slate-200 pb-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                <span className="font-semibold text-blue-800">{activeBrief.level}</span>
                <span aria-hidden="true">·</span>
                <span>{activeBrief.docType}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{activeBrief.readMinutes} min read</span>
              </div>

              <button
                type="button"
                onClick={handleReadAloudBrief}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isPlayingBrief ? (
                  <>
                    <Square className="w-3 h-3 fill-current text-blue-700" />
                    Stop Audio
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-blue-700" />
                    Listen to Brief
                  </>
                )}
              </button>
            </div>

            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-slate-900 leading-tight [text-wrap:balance]">
              {activeBrief.title}
            </h1>
            <p className="text-xs text-slate-500">
              Click any underlined expression to inspect its workplace meaning and save it to your Field Glossary.
            </p>
          </div>

          <div className="space-y-5 max-w-[68ch] text-[16px] leading-[1.75] text-slate-800">
            {activeBrief.paragraphs.map((para, idx) => (
              <p key={idx}>{renderHighlightedParagraph(para)}</p>
            ))}
          </div>

          {/* 60/30 Bridge: Speak Your Summary */}
          <div className="pt-6 border-t border-slate-200 space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-mono text-teal-800">
                30% Reading → 60% Speaking Bridge
              </p>
              <h2 className="text-lg font-semibold text-slate-900">
                Briefing Summary Aloud
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {activeBrief.speakingSummaryPrompt}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={handleStartSummaryRec}
                  disabled={isTranscribing || isEvaluatingSummary}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  {isTranscribing ? 'Transcribing...' : 'Record Spoken Summary'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopSummaryRec}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop Recording ({recordingSec}s)
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <textarea
                rows={3}
                value={summaryDraft}
                onChange={(e) => setSummaryDraft(e.target.value)}
                placeholder="Your spoken summary transcript appears here (or type a 2–3 sentence workplace summary)..."
                className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 resize-none"
              />
              <button
                type="button"
                onClick={handleEvaluateSummary}
                disabled={!summaryDraft.trim() || isEvaluatingSummary || isTranscribing}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {isEvaluatingSummary ? 'Evaluating...' : 'Evaluate Summary'}
              </button>
            </div>

            {summaryEval && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <p className="text-xs text-slate-500">Reading Comprehension</p>
                    <p className="font-mono text-xl font-semibold text-blue-700 tabular-nums">
                      {summaryEval.comprehensionScore}%
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <p className="text-xs text-slate-500">Spoken Delivery</p>
                    <p className="font-mono text-xl font-semibold text-teal-800 tabular-nums">
                      {summaryEval.speakingDeliveryScore}%
                    </p>
                  </div>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{summaryEval.feedback}</p>
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                  <p className="text-xs font-mono text-teal-800">Model {activeBrief.level} Summary</p>
                  <p className="text-sm text-slate-900">“{summaryEval.modelSummary}”</p>
                </div>
                {arabicCoach && summaryEval.arabicTip && (
                  <p className="text-sm text-teal-900" dir="rtl">
                    {summaryEval.arabicTip}
                  </p>
                )}
              </div>
            )}
          </div>
        </article>

        {/* RIGHT COLUMN (35%): Lexicon Inspector & Comprehension Check */}
        <aside className="lg:col-span-5 space-y-5">
          {/* Selected Lexicon Inspector */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">Field Lexicon Inspector</h2>
              <span className="text-xs font-mono text-slate-500">{activeBrief.lexicon.length} terms</span>
            </div>

            {selectedTerm ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{selectedTerm.term}</h3>
                    <p className="text-sm text-teal-900 mt-0.5" dir="rtl">
                      {selectedTerm.arabic}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handlePronounceTerm(`${selectedTerm.term}. ${selectedTerm.example}`)
                      }
                      disabled={isPlayingTerm}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-blue-700" />
                      {isPlayingTerm ? '...' : 'Hear'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSaveLexicon({
                          term: selectedTerm.term,
                          level: activeBrief.level,
                          category: activeBrief.docType,
                          definition: selectedTerm.definition,
                          arabic: selectedTerm.arabic,
                          example: selectedTerm.example,
                        });
                        setSavedTerms((prev) => ({ ...prev, [selectedTerm.term]: true }));
                      }}
                      disabled={savedTerms[selectedTerm.term]}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 disabled:opacity-60 cursor-pointer"
                    >
                      {savedTerms[selectedTerm.term] ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Saved
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          Save
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">{selectedTerm.definition}</p>
                <div className="bg-slate-50 border border-slate-100 rounded-lg p-3">
                  <p className="text-xs font-mono text-slate-500 mb-1">Workplace Example</p>
                  <p className="text-xs text-slate-800">“{selectedTerm.example}”</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Select any underlined expression in the brief to inspect its definition and pronunciation.
              </p>
            )}
          </div>

          {/* Comprehension Questions */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">Comprehension &amp; Nuance Check</h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {Object.keys(answers).length}/{activeBrief.questions.length} answered
              </span>
            </div>

            <div className="space-y-5">
              {activeBrief.questions.map((q, qIdx) => {
                const chosen = answers[qIdx];
                const isAnswered = chosen !== undefined;
                const isCorrect = chosen === q.correctIndex;
                return (
                  <div key={qIdx} className="space-y-2.5">
                    <p className="text-sm font-medium text-slate-900">
                      <span className="font-mono text-xs text-slate-500 mr-1.5 tabular-nums">
                        0{qIdx + 1}.
                      </span>
                      {q.prompt}
                    </p>
                    <div className="space-y-1.5">
                      {q.options.map((opt, optIdx) => {
                        const selected = chosen === optIdx;
                        const rightOption = optIdx === q.correctIndex;
                        let styleClass =
                          'bg-white border-slate-200 text-slate-700 hover:bg-slate-50';
                        if (isAnswered) {
                          if (rightOption) {
                            styleClass = 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium';
                          } else if (selected && !rightOption) {
                            styleClass = 'bg-red-50 border-red-300 text-red-900';
                          } else {
                            styleClass = 'bg-slate-50 border-slate-200 text-slate-500';
                          }
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => handleSelectAnswer(qIdx, optIdx)}
                            className={`w-full text-left px-3.5 py-2 text-xs rounded-lg border transition-colors cursor-pointer ${styleClass}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    {isAnswered && (
                      <p
                        className={`text-xs leading-relaxed ${
                          isCorrect ? 'text-emerald-800' : 'text-slate-600'
                        }`}
                      >
                        {isCorrect ? 'Correct — ' : 'Review — '}
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
