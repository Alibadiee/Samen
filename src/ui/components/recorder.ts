import { useCallback, useEffect, useRef, useState } from 'react';
import { downsample, encodeWav } from '../../adapters/speech';

/**
 * Record from the microphone into a 16 kHz mono WAV (for Azure/OpenAI recognition) and keep a playable copy.
 * Uses MediaRecorder for capture and the Web Audio API to decode and resample.
 */
export function useRecorder(maxMs = 20_000) {
  const [state, setState] = useState<'idle' | 'recording' | 'processing' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [wav, setWav] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const supported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

  const start = useCallback(async () => {
    setError(null);
    setWav(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const chunks: Blob[] = [];
      const mr = new MediaRecorder(stream);
      rec.current = mr;
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setState('processing');
        try {
          const raw = new Blob(chunks, { type: mr.mimeType });
          const ctx = new AudioContext();
          const audio = await ctx.decodeAudioData(await raw.arrayBuffer());
          await ctx.close();
          const blob = encodeWav(downsample(audio.getChannelData(0), audio.sampleRate), 16000);
          setWav(blob);
          setUrl((old) => {
            if (old) URL.revokeObjectURL(old);
            return URL.createObjectURL(blob);
          });
          setState('idle');
        } catch (e) {
          setError(`Could not process the recording: ${(e as Error).message}`);
          setState('error');
        }
      };
      mr.start();
      setState('recording');
      timer.current = setTimeout(() => mr.state === 'recording' && mr.stop(), maxMs);
    } catch (e) {
      const name = (e as DOMException).name;
      setError(name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser address bar.' : `Microphone not available: ${(e as Error).message}`);
      setState('error');
    }
  }, [maxMs]);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (rec.current?.state === 'recording') rec.current.stop();
  }, []);

  return { supported, state, error, wav, url, start, stop };
}
