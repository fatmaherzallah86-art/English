export interface ActiveRecorder {
  stop: () => Promise<{ base64: string; mimeType: string; durationSec: number }>;
  getBars: () => number[];
  cancel: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export async function startMicRecorder(): Promise<ActiveRecorder> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Microphone capture is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : 'audio/mp4';

  const mediaRecorder = new MediaRecorder(stream, { mimeType: preferredMime });
  const chunks: BlobPart[] = [];
  const startedAt = Date.now();

  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let freqData: Uint8Array<ArrayBuffer> | null = null;

  try {
    audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    source.connect(analyser);
    freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
  } catch {
    // Waveform metering is optional; recording still proceeds.
  }

  mediaRecorder.start(200);

  const cleanup = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (audioCtx && audioCtx.state !== 'closed') {
      void audioCtx.close();
    }
  };

  return {
    getBars: () => {
      if (!analyser || !freqData) {
        return Array.from({ length: 16 }, () => 0.25);
      }
      analyser.getByteFrequencyData(freqData);
      const bars: number[] = [];
      for (let i = 0; i < 16; i++) {
        const val = freqData[i] ?? 0;
        bars.push(Math.max(0.12, Math.min(1, val / 190)));
      }
      return bars;
    },
    stop: () =>
      new Promise((resolve, reject) => {
        mediaRecorder.onstop = async () => {
          try {
            const cleanMime = preferredMime.split(';')[0] || 'audio/webm';
            const blob = new Blob(chunks, { type: cleanMime });
            const base64 = await blobToBase64(blob);
            const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
            cleanup();
            resolve({ base64, mimeType: cleanMime, durationSec });
          } catch (err) {
            cleanup();
            reject(err);
          }
        };
        mediaRecorder.onerror = () => {
          cleanup();
          reject(new Error('Audio recording encountered an error.'));
        };
        if (mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        }
      }),
    cancel: () => {
      if (mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
      }
      cleanup();
    },
  };
}

let activeAudioEl: HTMLAudioElement | null = null;

export function stopActiveAudio(): void {
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.currentTime = 0;
    activeAudioEl = null;
  }
}

export async function playBase64Wav(
  audioBase64: string,
  playbackRate = 1.0,
  onEnded?: () => void
): Promise<void> {
  stopActiveAudio();
  const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
  audio.playbackRate = playbackRate;
  activeAudioEl = audio;
  audio.onended = () => {
    if (activeAudioEl === audio) {
      activeAudioEl = null;
    }
    onEnded?.();
  };
  await audio.play();
}
