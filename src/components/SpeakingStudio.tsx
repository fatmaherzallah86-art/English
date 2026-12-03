import { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Mic,
  Plus,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CefrLevel,
  CoachFeedback,
  ConversationTurn,
  LexiconItem,
  ShadowDrill,
  SpeakingScenario,
} from '../types';
import { ActiveRecorder, playBase64Wav, startMicRecorder, stopActiveAudio } from '../utils/audio';

interface SpeakingStudioProps {
  level: CefrLevel;
  onChangeLevel: (level: CefrLevel) => void;
  arabicCoach: boolean;
  onToggleArabicCoach: () => void;
  scenarios: SpeakingScenario[];
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  onAddCustomScenario: (scenario: SpeakingScenario) => void;
  drills: ShadowDrill[];
  prefillPhrase?: string;
  onClearPrefill?: () => void;
  onSaveLexicon: (item: Omit<LexiconItem, 'id'>) => void;
  onRecordSpeakingTurn: (minutes: number) => void;
  onRecordDrill: (minutes: number) => void;
}

interface ShadowEvaluation {
  accuracyScore: number;
  deliveryFeedback: string;
  stressGuide: string;
  arabicTip?: string;
}

export function SpeakingStudio({
  level,
  onChangeLevel,
  arabicCoach,
  onToggleArabicCoach,
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  onAddCustomScenario,
  drills,
  prefillPhrase,
  onClearPrefill,
  onSaveLexicon,
  onRecordSpeakingTurn,
  onRecordDrill,
}: SpeakingStudioProps) {
  const [mode, setMode] = useState<'roleplay' | 'shadow'>('roleplay');

  const levelScenarios = scenarios.filter((s) => s.level === level);
  const activeScenario =
    scenarios.find((s) => s.id === selectedScenarioId) || levelScenarios[0] || scenarios[0];

  const levelDrills = drills.filter((d) => d.level === level);
  const [selectedDrillId, setSelectedDrillId] = useState<string>(levelDrills[0]?.id || drills[0].id);
  const activeDrill = levelDrills.find((d) => d.id === selectedDrillId) || levelDrills[0] || drills[0];

  // Conversation state per scenario
  const [turnsByScenario, setTurnsByScenario] = useState<Record<string, ConversationTurn[]>>({});
  const currentTurns: ConversationTurn[] = turnsByScenario[activeScenario.id] || [
    {
      id: `init-${activeScenario.id}`,
      role: 'partner',
      text: activeScenario.openingLine,
      timestamp: 'Opening prompt',
    },
  ];

  const latestFeedback: CoachFeedback | undefined = [...currentTurns]
    .reverse()
    .find((t) => t.role === 'user' && t.feedback)?.feedback;

  const [draftText, setDraftText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [bars, setBars] = useState<number[]>(Array.from({ length: 16 }, () => 0.16));
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [playingTurnId, setPlayingTurnId] = useState<string | null>(null);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.85 | 1.0>(1.0);
  const [autoSpeakReply, setAutoSpeakReply] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedTerms, setSavedTerms] = useState<Record<string, boolean>>({});

  // Custom scenario builder
  const [showCustomBuilder, setShowCustomBuilder] = useState(false);
  const [customTopic, setCustomTopic] = useState('');
  const [isGeneratingScenario, setIsGeneratingScenario] = useState(false);

  // Shadowing state
  const [shadowTranscript, setShadowTranscript] = useState('');
  const [shadowEval, setShadowEval] = useState<ShadowEvaluation | null>(null);
  const [isShadowEvaluating, setIsShadowEvaluating] = useState(false);

  const recorderRef = useRef<ActiveRecorder | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const secTimerRef = useRef<number | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (prefillPhrase) {
      setMode('roleplay');
      setDraftText((prev) =>
        prev ? `${prev} ${prefillPhrase}` : `In our current project, ${prefillPhrase}...`
      );
      onClearPrefill?.();
    }
  }, [prefillPhrase, onClearPrefill]);

  useEffect(() => {
    if (!levelDrills.some((d) => d.id === selectedDrillId) && levelDrills[0]) {
      setSelectedDrillId(levelDrills[0].id);
      setShadowTranscript('');
      setShadowEval(null);
    }
  }, [level, levelDrills, selectedDrillId]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [currentTurns.length]);

  useEffect(() => {
    return () => {
      stopActiveAudio();
      recorderRef.current?.cancel();
      if (meterTimerRef.current) window.clearInterval(meterTimerRef.current);
      if (secTimerRef.current) window.clearInterval(secTimerRef.current);
    };
  }, []);

  async function synthesizeAndPlay(text: string, voiceName: string, turnId: string) {
    try {
      setErrorMsg(null);
      setPlayingTurnId(turnId);
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceName,
          style: 'Natural, supportive development workplace colleague',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Speech playback failed.');
      }
      await playBase64Wav(data.audioBase64, playbackSpeed, () => {
        setPlayingTurnId(null);
      });
    } catch (err) {
      setPlayingTurnId(null);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to play voice audio.');
    }
  }

  function handleStopPlayback() {
    stopActiveAudio();
    setPlayingTurnId(null);
  }

  async function handleStartRecording() {
    setErrorMsg(null);
    handleStopPlayback();
    try {
      const rec = await startMicRecorder();
      recorderRef.current = rec;
      setIsRecording(true);
      setRecordingSec(0);

      meterTimerRef.current = window.setInterval(() => {
        if (recorderRef.current) {
          setBars(recorderRef.current.getBars());
        }
      }, 90);

      secTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message} You can also type your spoken response directly below.`
          : 'Microphone access unavailable. You can type your response directly below.'
      );
    }
  }

  async function handleStopRecording(target: 'roleplay' | 'shadow') {
    if (!recorderRef.current) return;
    if (meterTimerRef.current) window.clearInterval(meterTimerRef.current);
    if (secTimerRef.current) window.clearInterval(secTimerRef.current);
    setIsRecording(false);
    setBars(Array.from({ length: 16 }, () => 0.16));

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
      if (!res.ok) {
        throw new Error(data.error || 'Transcription failed.');
      }

      const transcript = (data.transcript || '').trim();
      if (!transcript) {
        setErrorMsg('No clear speech detected. Please speak closer to the microphone or type below.');
        return;
      }

      if (target === 'roleplay') {
        setDraftText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      } else {
        setShadowTranscript(transcript);
        await evaluateShadowDelivery(transcript);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process recording.');
    } finally {
      setIsTranscribing(false);
    }
  }

  async function handleSendTurn(overrideText?: string) {
    const message = (overrideText ?? draftText).trim();
    if (!message || isSubmitting) return;

    setErrorMsg(null);
    setIsSubmitting(true);

    const userTurnId = `user-${Date.now()}`;
    const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const historySnapshot = currentTurns.map((t) => ({ role: t.role, text: t.text }));

    try {
      const res = await fetch('/api/speaking/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario: {
            title: activeScenario.title,
            rolePartner: activeScenario.rolePartner,
            userRole: activeScenario.userRole,
            context: activeScenario.context,
            targetObjectives: activeScenario.targetObjectives,
          },
          level: activeScenario.level,
          history: historySnapshot,
          userMessage: message,
          arabicCoach,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate speaking response.');
      }

      const feedback: CoachFeedback = {
        registerNote: data.registerNote || '',
        grammarUpgrade: data.grammarUpgrade || '',
        upgradedPhrase: data.upgradedPhrase || '',
        scoreFluency: Number(data.scoreFluency) || 0,
        scoreRegister: Number(data.scoreRegister) || 0,
        scoreClarity: Number(data.scoreClarity) || 0,
        arabicTip: data.arabicTip || '',
        keyVocabulary: Array.isArray(data.keyVocabulary) ? data.keyVocabulary : [],
      };

      const partnerTurnId = `partner-${Date.now() + 1}`;
      const partnerReply = data.counterpartReply || 'Thank you—could you elaborate on your next step?';

      const updatedTurns: ConversationTurn[] = [
        ...currentTurns,
        { id: userTurnId, role: 'user', text: message, timestamp: timeLabel, feedback },
        { id: partnerTurnId, role: 'partner', text: partnerReply, timestamp: timeLabel },
      ];

      setTurnsByScenario((prev) => ({ ...prev, [activeScenario.id]: updatedTurns }));
      if (!overrideText) setDraftText('');
      onRecordSpeakingTurn(2);

      if (autoSpeakReply) {
        void synthesizeAndPlay(partnerReply, activeScenario.voiceName, partnerTurnId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send turn.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function evaluateShadowDelivery(spokenText: string) {
    if (!spokenText.trim()) return;
    setIsShadowEvaluating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/speaking/shadow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetPhrase: activeDrill.phrase,
          spokenTranscript: spokenText,
          level: activeDrill.level,
          arabicCoach,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Evaluation failed.');
      }
      setShadowEval(data);
      onRecordDrill(1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not evaluate delivery.');
    } finally {
      setIsShadowEvaluating(false);
    }
  }

  async function handleGenerateCustomScenario(e: React.FormEvent) {
    e.preventDefault();
    if (!customTopic.trim() || isGeneratingScenario) return;
    setIsGeneratingScenario(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/speaking/custom-scenario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: customTopic.trim(), level }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate scenario.');
      }
      const allowedVoices = ['Kore', 'Charon', 'Puck', 'Fenrir', 'Zephyr'] as const;
      const voice = allowedVoices.includes(data.voiceName) ? data.voiceName : 'Kore';

      const newScenario: SpeakingScenario = {
        id: `custom-${Date.now()}`,
        level,
        category: data.category || 'Custom Workplace',
        title: data.title || customTopic.trim(),
        summary: data.context || '',
        rolePartner: data.rolePartner || 'Colleague',
        userRole: data.userRole || 'Development Practitioner',
        context: data.context || '',
        openingLine: data.openingLine || 'Let us review the key priorities for this initiative.',
        voiceName: voice,
        targetObjectives: Array.isArray(data.targetObjectives) ? data.targetObjectives : [],
        starterPhrases: Array.isArray(data.starterPhrases) ? data.starterPhrases : [],
      };
      onAddCustomScenario(newScenario);
      onSelectScenario(newScenario.id);
      setCustomTopic('');
      setShowCustomBuilder(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build custom scenario.');
    } finally {
      setIsGeneratingScenario(false);
    }
  }

  function handleResetConversation() {
    handleStopPlayback();
    setTurnsByScenario((prev) => {
      const next = { ...prev };
      delete next[activeScenario.id];
      return next;
    });
    setDraftText('');
  }

  function handleSaveVocabTerm(v: { term: string; definition: string; arabic: string; example: string }) {
    onSaveLexicon({
      term: v.term,
      level: activeScenario.level,
      category: activeScenario.category,
      definition: v.definition,
      arabic: v.arabic,
      example: v.example,
    });
    setSavedTerms((prev) => ({ ...prev, [v.term]: true }));
  }

  return (
    <div className="space-y-6">
      {/* Studio Sub-Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('roleplay')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'roleplay'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Workplace Roleplay
            </button>
            <button
              type="button"
              onClick={() => setMode('shadow')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'shadow'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Shadow &amp; Delivery Drills
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['B1', 'B2', 'C1'] as CefrLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onChangeLevel(lvl)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  level === lvl
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <span>Voice Speed:</span>
            <button
              type="button"
              onClick={() => setPlaybackSpeed(playbackSpeed === 1.0 ? 0.85 : 1.0)}
              className="px-2.5 py-1 font-mono bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md cursor-pointer tabular-nums"
            >
              {playbackSpeed}x
            </button>
          </div>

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

          {mode === 'roleplay' && (
            <button
              type="button"
              onClick={() => setShowCustomBuilder((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Custom Scenario
            </button>
          )}
        </div>
      </div>

      {showCustomBuilder && mode === 'roleplay' && (
        <form
          onSubmit={handleGenerateCustomScenario}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <input
            type="text"
            value={customTopic}
            onChange={(e) => setCustomTopic(e.target.value)}
            placeholder={`Describe a ${level} development or community scenario (e.g., "Negotiating volunteer stipends with local youth leaders")`}
            className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
          />
          <button
            type="submit"
            disabled={isGeneratingScenario || !customTopic.trim()}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGeneratingScenario ? 'Building Scenario...' : `Generate ${level} Scenario`}
          </button>
        </form>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3">
          {errorMsg}
        </div>
      )}

      {mode === 'roleplay' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT STAGE (65%): Scenario Switcher, Dialogue & Voice Recorder */}
          <div className="lg:col-span-8 space-y-4">
            {/* Scenario Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {scenarios
                .filter((s) => s.level === level)
                .map((sc) => {
                  const active = sc.id === activeScenario.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        handleStopPlayback();
                        onSelectScenario(sc.id);
                      }}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {sc.title}
                    </button>
                  );
                })}
            </div>

            {/* Active Stage Card */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {/* Scenario Context Header */}
              <div className="p-5 sm:p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                    <span className="font-semibold text-teal-800">{activeScenario.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeScenario.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>Your Role: {activeScenario.userRole}</span>
                  </div>
                  <h1 className="font-editorial text-2xl font-semibold text-slate-900">
                    {activeScenario.title}
                  </h1>
                  <p className="text-sm text-slate-600 leading-relaxed">{activeScenario.context}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAutoSpeakReply((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {autoSpeakReply ? (
                      <Volume2 className="w-3.5 h-3.5 text-teal-700" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    Auto-Voice: {autoSpeakReply ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetConversation}
                    title="Restart scenario"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                </div>
              </div>

              {/* Conversation Thread */}
              <div className="p-5 sm:p-6 space-y-5 max-h-[420px] overflow-y-auto bg-slate-50/50">
                {currentTurns.map((turn) => {
                  const isPartner = turn.role === 'partner';
                  const isPlayingThis = playingTurnId === turn.id;
                  return (
                    <div
                      key={turn.id}
                      className={`flex flex-col ${isPartner ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl p-4 border ${
                          isPartner
                            ? 'bg-white border-slate-200 text-slate-900'
                            : 'bg-teal-700 border-teal-700 text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 mb-1.5">
                          <span
                            className={`text-xs font-mono ${
                              isPartner ? 'text-slate-500' : 'text-teal-100'
                            }`}
                          >
                            {isPartner ? activeScenario.rolePartner : activeScenario.userRole} ·{' '}
                            {turn.timestamp}
                          </span>

                          {isPartner && (
                            <button
                              type="button"
                              onClick={() =>
                                isPlayingThis
                                  ? handleStopPlayback()
                                  : synthesizeAndPlay(turn.text, activeScenario.voiceName, turn.id)
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:text-teal-900 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              {isPlayingThis ? (
                                <>
                                  <Square className="w-3 h-3 fill-current" />
                                  Stop
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3.5 h-3.5" />
                                  Listen
                                </>
                              )}
                            </button>
                          )}
                        </div>
                        <p className="text-[15px] leading-relaxed">{turn.text}</p>
                      </div>
                    </div>
                  );
                })}
                <div ref={transcriptEndRef} />
              </div>

              {/* Voice Input & Live Waveform Console */}
              <div className="p-5 sm:p-6 border-t border-slate-200 bg-white space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {!isRecording ? (
                      <button
                        type="button"
                        onClick={handleStartRecording}
                        disabled={isTranscribing || isSubmitting}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Mic className="w-4 h-4" />
                        {isTranscribing ? 'Transcribing Voice...' : 'Record Spoken Reply'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleStopRecording('roleplay')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Square className="w-4 h-4 fill-current" />
                        Stop Recording ({Math.floor(recordingSec / 60)}:
                        {String(recordingSec % 60).padStart(2, '0')})
                      </button>
                    )}

                    {/* Real-time Audio Waveform */}
                    <div
                      className="flex items-center gap-1 h-8 px-2"
                      aria-label={isRecording ? 'Live microphone audio level' : 'Microphone idle'}
                    >
                      {bars.map((height, idx) => (
                        <span
                          key={idx}
                          className={`w-1 rounded-full transition-transform duration-75 ${
                            isRecording ? 'bg-red-600' : 'bg-slate-200'
                          }`}
                          style={{
                            height: '24px',
                            transform: `scaleY(${isRecording ? height : 0.2})`,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <span className="text-xs text-slate-500">
                    Speak naturally, review transcript, then submit for coaching
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <textarea
                    rows={2}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder="Your spoken English transcript appears here (or type your response if testing without a mic)..."
                    className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSendTurn()}
                    disabled={!draftText.trim() || isSubmitting || isTranscribing}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    {isSubmitting ? 'Coaching...' : 'Deliver Reply'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT DECK (35%): Objectives, Starter Phrases & Live AI Coaching */}
          <aside className="lg:col-span-4 space-y-5">
            {/* Live Coaching Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-semibold text-slate-900">Workplace Speaking Coach</h2>
                <span className="text-xs font-mono text-slate-500">{activeScenario.level} Rubric</span>
              </div>

              {latestFeedback ? (
                <div className="space-y-4">
                  {/* Three grounded speaking rubric metrics */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-slate-50 border border-slate-100 rounded-lg py-2 px-1">
                      <p className="text-[11px] text-slate-500">Fluency</p>
                      <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                        {latestFeedback.scoreFluency}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-100 rounded-lg py-2 px-1">
                      <p className="text-[11px] text-slate-500">Register</p>
                      <p className="font-mono text-base font-semibold text-teal-800 tabular-nums">
                        {latestFeedback.scoreRegister}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-100 rounded-lg py-2 px-1">
                      <p className="text-[11px] text-slate-500">Clarity</p>
                      <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                        {latestFeedback.scoreClarity}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs font-mono text-slate-500">Tone &amp; Register</p>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {latestFeedback.registerNote}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs font-mono text-slate-500">Grammar &amp; Structure</p>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {latestFeedback.grammarUpgrade}
                    </p>
                  </div>

                  <div className="bg-teal-50/80 border border-teal-200 rounded-lg p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-mono text-teal-900">Stronger Workplace Phrasing</p>
                      <button
                        type="button"
                        onClick={() =>
                          synthesizeAndPlay(
                            latestFeedback.upgradedPhrase,
                            'Kore',
                            'coach-upgrade'
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:text-teal-900 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        Hear
                      </button>
                    </div>
                    <p className="text-sm font-medium text-slate-900 leading-relaxed">
                      “{latestFeedback.upgradedPhrase}”
                    </p>
                  </div>

                  {arabicCoach && latestFeedback.arabicTip && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1" dir="rtl">
                      <p className="text-xs font-semibold text-teal-900">ملاحظة المدرب بالعربية</p>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {latestFeedback.arabicTip}
                      </p>
                    </div>
                  )}

                  {latestFeedback.keyVocabulary.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <p className="text-xs font-mono text-slate-500">Vocabulary to Save</p>
                      {latestFeedback.keyVocabulary.map((vocab) => {
                        const isSaved = savedTerms[vocab.term];
                        return (
                          <div
                            key={vocab.term}
                            className="border border-slate-200 rounded-lg p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                {vocab.term}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleSaveVocabTerm(vocab)}
                                disabled={isSaved}
                                className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:text-teal-900 disabled:text-slate-400 cursor-pointer"
                              >
                                {isSaved ? (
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
                            <p className="text-xs text-slate-600">{vocab.definition}</p>
                            {arabicCoach && (
                              <p className="text-xs text-teal-900" dir="rtl">
                                {vocab.arabic}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-600 leading-relaxed">
                  Deliver your first spoken response to receive targeted feedback on workplace diplomacy, grammar precision, and higher-level phrasing.
                </p>
              )}
            </div>

            {/* Scenario Objectives & Starter Expressions */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Meeting Objectives</h3>
                <ul className="space-y-1.5 text-sm text-slate-600">
                  {activeScenario.targetObjectives.map((obj, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="font-mono text-xs text-teal-700 mt-0.5 tabular-nums">
                        0{idx + 1}.
                      </span>
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Useful Starter Expressions</h3>
                <p className="text-xs text-slate-500">Click any phrase to insert into your draft:</p>
                <div className="space-y-2">
                  {activeScenario.starterPhrases.map((phrase, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setDraftText((prev) => (prev ? `${prev} ${phrase}` : phrase))
                      }
                      className="w-full text-left text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg p-2.5 transition-colors cursor-pointer leading-relaxed"
                    >
                      “{phrase}”
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        /* SHADOW & DELIVERY DRILLS MODE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-mono text-slate-500">
                  {activeDrill.level} · {activeDrill.contextLabel}
                </p>
                <h2 className="font-editorial text-2xl font-semibold text-slate-900 mt-1">
                  Shadow &amp; Repeat Drill
                </h2>
              </div>

              <div className="flex items-center gap-1.5">
                {levelDrills.map((d, i) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setSelectedDrillId(d.id);
                      setShadowTranscript('');
                      setShadowEval(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-mono rounded-md cursor-pointer ${
                      d.id === activeDrill.id
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Drill 0{i + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
              <p className="font-editorial text-xl sm:text-2xl text-slate-900 leading-snug">
                “{activeDrill.phrase}”
              </p>
              <p className="text-sm text-slate-600">{activeDrill.focusNote}</p>
              {arabicCoach && (
                <p className="text-sm text-teal-900" dir="rtl">
                  {activeDrill.arabicHint}
                </p>
              )}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => synthesizeAndPlay(activeDrill.phrase, 'Kore', `shadow-${activeDrill.id}`)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Volume2 className="w-4 h-4 text-teal-700" />
                  {playingTurnId === `shadow-${activeDrill.id}` ? 'Playing Model...' : 'Listen to Model Delivery'}
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    disabled={isTranscribing || isShadowEvaluating}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    {isTranscribing ? 'Transcribing...' : 'Record Your Shadowing'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStopRecording('shadow')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    Stop &amp; Evaluate ({recordingSec}s)
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={shadowTranscript}
                  onChange={(e) => setShadowTranscript(e.target.value)}
                  placeholder="Your spoken attempt transcript appears here..."
                  className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-teal-700"
                />
                <button
                  type="button"
                  onClick={() => evaluateShadowDelivery(shadowTranscript)}
                  disabled={!shadowTranscript.trim() || isShadowEvaluating}
                  className="px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isShadowEvaluating ? 'Checking...' : 'Check Delivery'}
                </button>
              </div>
            </div>
          </div>

          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
              Pronunciation &amp; Rhythm Feedback
            </h3>
            {shadowEval ? (
              <div className="space-y-4">
                <div className="bg-slate-50 border border-slate-100 rounded-lg p-3 flex items-baseline justify-between">
                  <span className="text-xs text-slate-600">Word &amp; Phrase Match</span>
                  <span className="font-mono text-2xl font-semibold text-teal-800 tabular-nums">
                    {shadowEval.accuracyScore}%
                  </span>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-mono text-slate-500">Clarity Assessment</p>
                  <p className="text-sm text-slate-700 leading-relaxed">{shadowEval.deliveryFeedback}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-mono text-slate-500">Stress &amp; Pacing</p>
                  <p className="text-sm text-slate-700 leading-relaxed">{shadowEval.stressGuide}</p>
                </div>
                {arabicCoach && shadowEval.arabicTip && (
                  <div className="bg-teal-50/70 border border-teal-100 rounded-lg p-3" dir="rtl">
                    <p className="text-xs font-semibold text-teal-900 mb-1">نصيحة النطق</p>
                    <p className="text-sm text-slate-800">{shadowEval.arabicTip}</p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-600 leading-relaxed">
                Listen to the model recording first, then record yourself matching the executive rhythm and key word stress.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
