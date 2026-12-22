import type { Unit } from '../content/schema';
import { AnthropicLlm, CallBudget, createAnthropicClient, type AiUnavailableError, type MessagesParser } from './anthropicLlm';
import type { ProviderConfig } from './keys';
import { OfflineLlm, type LlmAdapter, type LlmTask } from './llm';
import { loadRecordings, RecordedTts } from './recorded';
import { AzureStt, AzureTts, browserAudioPlayer, NoStt, OpenAiStt, OpenAiTts, SilentTts, WebSpeechStt, WebSpeechTts, type AudioPlayer, type SttAdapter, type TtsAdapter } from './speech';

export interface Adapters {
  llm: LlmAdapter;
  tts: TtsAdapter;
  stt: SttAdapter;
}

export interface AdapterDeps {
  units: readonly Unit[];
  storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  today?: () => string;
  fetchFn?: typeof fetch;
  player?: AudioPlayer;
  anthropicClient?: (key: string) => Promise<MessagesParser>;
  onAiFallback?: (task: LlmTask, err: AiUnavailableError) => void;
}

/** Build the adapters for the current settings. Anything missing falls back: offline marking, browser voices, self-rating. */
export async function buildAdapters(cfg: ProviderConfig, deps: AdapterDeps): Promise<Adapters> {
  const today = deps.today ?? (() => new Date().toISOString().slice(0, 10));
  const fetchFn = deps.fetchFn;
  let llm: LlmAdapter = new OfflineLlm();
  if (cfg.aiEnabled && cfg.anthropic?.apiKey) {
    const client = await (deps.anthropicClient ?? createAnthropicClient)(cfg.anthropic.apiKey);
    llm = new AnthropicLlm(client, { units: deps.units, budget: new CallBudget(cfg.dailyAiCallLimit, deps.storage, today), onFallback: deps.onAiFallback });
  }
  const player = () => deps.player ?? browserAudioPlayer();
  let tts: TtsAdapter;
  if (cfg.tts === 'azure' && cfg.azure) tts = new AzureTts(cfg.azure, player(), fetchFn);
  else if (cfg.tts === 'openai' && cfg.openai) tts = new OpenAiTts(cfg.openai.apiKey, player(), fetchFn);
  else if (cfg.tts === 'off') tts = new SilentTts();
  else tts = new WebSpeechTts();
  // The course's own recordings come first; the chosen voice covers anything not recorded (free conversation).
  if (cfg.tts !== 'off') {
    const recordings = await loadRecordings(fetchFn);
    if (recordings.size) tts = new RecordedTts(recordings, tts, player(), fetchFn);
  }
  let stt: SttAdapter;
  if (cfg.stt === 'azure' && cfg.azure) stt = new AzureStt(cfg.azure, fetchFn);
  else if (cfg.stt === 'openai' && cfg.openai) stt = new OpenAiStt(cfg.openai.apiKey, fetchFn);
  else if (cfg.stt === 'off') stt = new NoStt();
  else stt = new WebSpeechStt();
  return { llm, tts, stt };
}
