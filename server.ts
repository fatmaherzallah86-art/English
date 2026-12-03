import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.DEFAULT_APP_PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function extractErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return String(parsed.error.message);
  } catch {
    // Keep raw message if not JSON
  }
  return raw;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const rawMsg = e?.message || 'An unexpected error occurred with the AI service.';
  const msg = extractErrorMessage(rawMsg);

  if (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    !process.env.GEMINI_API_KEY
  ) {
    return {
      status: 400,
      message: 'Gemini API key is missing or invalid. Please check Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || e?.status === 429) {
    return {
      status: 429,
      message: 'Rate limit reached. Please wait a few seconds and try again.',
    };
  }
  if (msg.includes('high demand') || msg.includes('UNAVAILABLE') || e?.status === 503) {
    return {
      status: 503,
      message: 'The AI service is temporarily busy. Please try again in a moment.',
    };
  }
  return { status: e?.status || 500, message: msg };
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const e = err as { status?: number; message?: string };
      const msg = e?.message || '';
      const isTransient =
        e?.status === 503 ||
        e?.status === 429 ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * attempt));
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Transcribe spoken audio via gemini-3.5-transcribe (v1beta) with gemini-4-hydrogen fallback
  app.post('/api/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as { audioBase64?: string; mimeType?: string };
      if (!audioBase64 || !mimeType) {
        res.status(400).json({ error: 'Missing audioBase64 or mimeType.' });
        return;
      }

      const audioContents = {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
          {
            text: 'Transcribe the spoken English accurately and verbatim. Return only the clean transcript text without extra commentary.',
          },
        ],
      };

      let response;
      try {
        response = await withRetry(() =>
          ttsAi.models.generateContent({
            model: 'gemini-3.5-transcribe',
            contents: audioContents,
          })
        );
      } catch (primaryErr) {
        const msg = (primaryErr as { message?: string })?.message || '';
        if (msg.includes('NOT_FOUND') || msg.includes('404') || msg.includes('not supported')) {
          response = await withRetry(() =>
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: audioContents,
            })
          );
        } else {
          throw primaryErr;
        }
      }

      const transcript = (response.text ?? '').trim();
      res.json({ transcript });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Text-to-Speech via gemini-3.8-flash-lite-tts (WAV unary output)
  app.post('/api/tts', async (req, res) => {
    try {
      const { text, voiceName, style } = req.body as {
        text?: string;
        voiceName?: string;
        style?: string;
      };
      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const selectedVoice = voiceName && allowedVoices.includes(voiceName) ? voiceName : 'Kore';

      const response = await withRetry(() =>
        ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: text.trim().slice(0, 1400),
                  speechMetadata: {
                    style: style || 'Clear, warm, articulate development practitioner',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
          },
        })
      );

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio returned by speech model.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Interactive Speaking Roleplay Turn + Coaching Feedback
  app.post('/api/speaking/respond', async (req, res) => {
    try {
      const { scenario, level, history, userMessage, arabicCoach } = req.body as {
        scenario: {
          title: string;
          rolePartner: string;
          userRole: string;
          context: string;
          targetObjectives: string[];
        };
        level: 'B1' | 'B2' | 'C1';
        history: Array<{ role: 'partner' | 'user'; text: string }>;
        userMessage: string;
        arabicCoach?: boolean;
      };

      if (!scenario || !userMessage?.trim()) {
        res.status(400).json({ error: 'Scenario and userMessage are required.' });
        return;
      }

      const levelGuidance: Record<'B1' | 'B2' | 'C1', string> = {
        B1: 'Partner uses clear, direct workplace English (short-to-medium sentences, practical NGO/community vocabulary). Coaching elevates simple phrasing into confident B1+/B2 professional language.',
        B2: 'Partner uses natural, nuanced NGO & donor meeting English (diplomatic hedging, operational terminology). Coaching refines register, collocations, and persuasive clarity toward C1.',
        C1: 'Partner uses executive policy, grant-defense, and coalition-negotiation English (subtle diplomatic pushback, institutional precision). Coaching focuses on C1 rhetoric, strategic framing, and exact terminology.',
      };

      const formattedHistory = (history || [])
        .map((m) => `${m.role === 'partner' ? scenario.rolePartner : scenario.userRole}: ${m.text}`)
        .join('\n');

      const prompt = `
Scenario: ${scenario.title}
Context: ${scenario.context}
Partner Role: ${scenario.rolePartner}
Learner Role: ${scenario.userRole}
CEFR Target Level: ${level} (${levelGuidance[level]})
Scenario Objectives: ${scenario.targetObjectives.join('; ')}

Conversation so far:
${formattedHistory || '(Opening turn)'}

Learner just spoke/wrote:
"${userMessage.trim()}"

Respond in JSON with:
1. counterpartReply: A realistic, engaging 2-4 sentence spoken response in character as ${scenario.rolePartner}, ending with a natural follow-up question or point that keeps the learner speaking.
2. registerNote: Brief feedback on workplace tone, diplomacy, and appropriateness for development/community work.
3. grammarUpgrade: One concise correction or structural improvement based on what the learner actually said (or praise + micro-polish if error-free).
4. upgradedPhrase: Rewrite the learner's main sentence into an exemplary ${level} (or next-tier) workplace sentence for this sector.
5. scoreFluency: Integer 1-100 assessing communicative flow & completeness.
6. scoreRegister: Integer 1-100 assessing professional tone & sector fit.
7. scoreClarity: Integer 1-100 assessing precision & grammar control.
8. arabicTip: ${arabicCoach ? 'Provide a clear, practical 1-2 sentence coaching tip in Arabic explaining how to sound more natural and confident in this exact workplace moment.' : 'Return an empty string "".'}
9. keyVocabulary: 1 to 2 useful development/community English expressions triggered by this exchange, each with term, definition (English), arabic (concise Arabic meaning), and example (short workplace sentence).
`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are a senior workplace English coach specializing in international development, NGOs, humanitarian coordination, and community organizing (CEFR B1 to C1). Never invent fake scores disconnected from the learner input; give specific, actionable feedback grounded in the learner utterance.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                counterpartReply: { type: Type.STRING },
                registerNote: { type: Type.STRING },
                grammarUpgrade: { type: Type.STRING },
                upgradedPhrase: { type: Type.STRING },
                scoreFluency: { type: Type.INTEGER },
                scoreRegister: { type: Type.INTEGER },
                scoreClarity: { type: Type.INTEGER },
                arabicTip: { type: Type.STRING },
                keyVocabulary: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      term: { type: Type.STRING },
                      definition: { type: Type.STRING },
                      arabic: { type: Type.STRING },
                      example: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Pronunciation & Shadowing Drill Evaluator
  app.post('/api/speaking/shadow', async (req, res) => {
    try {
      const { targetPhrase, spokenTranscript, level, arabicCoach } = req.body as {
        targetPhrase: string;
        spokenTranscript: string;
        level: 'B1' | 'B2' | 'C1';
        arabicCoach?: boolean;
      };

      if (!targetPhrase || !spokenTranscript?.trim()) {
        res.status(400).json({ error: 'targetPhrase and spokenTranscript are required.' });
        return;
      }

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `
Target workplace phrase (${level}): "${targetPhrase}"
Learner's spoken transcript: "${spokenTranscript.trim()}"

Compare the spoken transcript against the target phrase. Evaluate word accuracy, dropped/substituted words, stress/rhythm guidance for delivering this in a development or community meeting, and give an accuracy score (0-100).
${arabicCoach ? 'Also include a concise Arabic delivery tip.' : 'Set arabicTip to empty string "".'}
`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                accuracyScore: { type: Type.INTEGER },
                deliveryFeedback: { type: Type.STRING },
                stressGuide: { type: Type.STRING },
                arabicTip: { type: Type.STRING },
              },
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Generate Custom Speaking Scenario
  app.post('/api/speaking/custom-scenario', async (req, res) => {
    try {
      const { topic, level } = req.body as { topic: string; level: 'B1' | 'B2' | 'C1' };
      if (!topic?.trim()) {
        res.status(400).json({ error: 'Topic is required.' });
        return;
      }

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Create a realistic workplace speaking roleplay scenario for a practitioner in development or community work at CEFR level ${level}.
User requested situation: "${topic.trim()}".
Include a natural opening line from the stakeholder/colleague, clear objectives, 3 key workplace phrases to try, and suggested voice ('Kore', 'Charon', or 'Puck').`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                rolePartner: { type: Type.STRING },
                userRole: { type: Type.STRING },
                context: { type: Type.STRING },
                openingLine: { type: Type.STRING },
                voiceName: { type: Type.STRING },
                targetObjectives: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                starterPhrases: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 6. Generate Custom Reading Brief (30% Module)
  app.post('/api/reading/generate', async (req, res) => {
    try {
      const { topic, level } = req.body as { topic: string; level: 'B1' | 'B2' | 'C1' };
      if (!topic?.trim()) {
        res.status(400).json({ error: 'Topic is required.' });
        return;
      }

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Write an authentic workplace reading document for development and community practitioners at CEFR ${level} on: "${topic.trim()}".
Format it as a realistic NGO brief, field assessment summary, community charter, or donor memo (220-320 words across 3 clear paragraphs).
Extract 4 key workplace terms that actually appear verbatim inside the paragraphs (exact casing match preferred) with English definitions, Arabic meanings, and workplace examples.
Write 3 multiple-choice comprehension & register questions (4 options each, 0-based correctIndex, and concise explanation).
Provide 1 speakingSummaryPrompt asking the reader to summarize a key takeaway aloud.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                docType: { type: Type.STRING },
                readMinutes: { type: Type.INTEGER },
                paragraphs: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                lexicon: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      term: { type: Type.STRING },
                      definition: { type: Type.STRING },
                      arabic: { type: Type.STRING },
                      example: { type: Type.STRING },
                    },
                  },
                },
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      prompt: { type: Type.STRING },
                      options: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      correctIndex: { type: Type.INTEGER },
                      explanation: { type: Type.STRING },
                    },
                  },
                },
                speakingSummaryPrompt: { type: Type.STRING },
              },
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 7. Evaluate Spoken/Written Summary of a Reading Brief (30% Reading -> 60% Speaking Bridge)
  app.post('/api/reading/evaluate-summary', async (req, res) => {
    try {
      const { briefTitle, briefText, summaryPrompt, userSummary, level, arabicCoach } = req.body as {
        briefTitle: string;
        briefText: string;
        summaryPrompt: string;
        userSummary: string;
        level: 'B1' | 'B2' | 'C1';
        arabicCoach?: boolean;
      };

      if (!briefText || !userSummary?.trim()) {
        res.status(400).json({ error: 'Brief text and userSummary are required.' });
        return;
      }

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `
Reading Brief: "${briefTitle}"
Source Text: ${briefText}
Task Prompt (${level}): ${summaryPrompt}
Learner's Spoken Summary: "${userSummary.trim()}"

Evaluate how accurately the learner captured key facts, how natural their workplace delivery is at CEFR ${level}, and offer one stronger executive phrasing upgrade.
${arabicCoach ? 'Include a concise Arabic coaching note.' : 'Set arabicTip to "".'}
`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                comprehensionScore: { type: Type.INTEGER },
                speakingDeliveryScore: { type: Type.INTEGER },
                feedback: { type: Type.STRING },
                modelSummary: { type: Type.STRING },
                arabicTip: { type: Type.STRING },
              },
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicVoice server listening on http://localhost:${PORT}`);
  });
}

startServer();
