import { useState } from 'react';
import { DEFAULT_CONFIG, maskKey, type ProviderConfig } from '../../adapters/keys';
import { useApp } from '../context';

/** Own keys for Claude and speech. Stored only on this computer. */
export function KeysPanel() {
  const { keys, reloadAdapters, adapters } = useApp();
  const [cfg, setCfg] = useState<ProviderConfig>(() => keys.config);
  const [anthropic, setAnthropic] = useState('');
  const [azureKey, setAzureKey] = useState('');
  const [openai, setOpenai] = useState('');
  const [pass, setPass] = useState('');
  const [unlockPass, setUnlockPass] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [locked, setLocked] = useState(keys.isLocked);

  const save = async () => {
    setErr(null);
    setMsg(null);
    try {
      const next: ProviderConfig = {
        ...cfg,
        anthropic: anthropic.trim() ? { apiKey: anthropic.trim() } : cfg.anthropic,
        azure: azureKey.trim() ? { key: azureKey.trim(), region: (cfg.azure?.region ?? 'westeurope').trim() } : cfg.azure,
        openai: openai.trim() ? { apiKey: openai.trim() } : cfg.openai,
      };
      await keys.save(next, pass || undefined);
      setCfg(keys.config);
      setAnthropic('');
      setAzureKey('');
      setOpenai('');
      setPass('');
      await reloadAdapters();
      setMsg(keys.hasPassphrase ? 'Saved and locked with your passphrase.' : 'Saved on this computer.');
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const download = async () => {
    const p = window.prompt('Choose a passphrase for the keys file (at least 8 characters):');
    if (!p) return;
    try {
      const text = await keys.exportEncrypted(p);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = 'samen-keys.json';
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (locked) {
    return (
      <fieldset>
        <legend>AI and speech keys</legend>
        <p>Your keys are locked. Enter the passphrase to use them this session.</p>
        <label>
          Passphrase
          <input type="password" value={unlockPass} onChange={(e) => setUnlockPass(e.target.value)} />
        </label>
        <button
          type="button"
          className="primary"
          onClick={async () => {
            try {
              await keys.unlock(unlockPass);
              setLocked(false);
              setCfg(keys.config);
              await reloadAdapters();
            } catch (e) {
              setErr((e as Error).message);
            }
          }}
        >
          Unlock
        </button>
        {err && <p role="alert" className="feedback bad">{err}</p>}
      </fieldset>
    );
  }

  return (
    <fieldset>
      <legend>AI and speech keys (optional)</legend>
      <p className="small muted">
        Everything works without keys. Keys stay on this computer only: not synced, not in backups. See docs/BYOK.md for what each one adds and what it costs.
      </p>
      <p className="small">
        Now using: AI <strong>{adapters.llm.name === 'anthropic' ? 'Claude' : 'offline checker'}</strong> · voice <strong>{adapters.tts.name}</strong>
        {!adapters.tts.available() && adapters.tts.name === 'webspeech' && ' (no Dutch voice found in this browser)'} · recognition <strong>{adapters.stt.name}</strong>
      </p>
      <label>
        Anthropic API key <span className="small muted">({maskKey(cfg.anthropic?.apiKey)})</span>
        <input type="password" autoComplete="off" placeholder="sk-ant-…" value={anthropic} onChange={(e) => setAnthropic(e.target.value)} />
      </label>
      <label className="row">
        <input type="checkbox" checked={cfg.aiEnabled} onChange={(e) => setCfg({ ...cfg, aiEnabled: e.target.checked })} style={{ width: 'auto' }} /> Use Claude when a key is set
      </label>
      <label>
        Daily AI call limit
        <input type="number" min={0} max={2000} value={cfg.dailyAiCallLimit} onChange={(e) => setCfg({ ...cfg, dailyAiCallLimit: Number(e.target.value) || 0 })} />
      </label>
      <label>
        Azure Speech key <span className="small muted">({maskKey(cfg.azure?.key)})</span>
        <input type="password" autoComplete="off" value={azureKey} onChange={(e) => setAzureKey(e.target.value)} />
      </label>
      <label>
        Azure region
        <input type="text" value={cfg.azure?.region ?? 'westeurope'} onChange={(e) => setCfg({ ...cfg, azure: { key: cfg.azure?.key ?? '', region: e.target.value.trim().toLowerCase() } })} />
      </label>
      <label>
        OpenAI API key <span className="small muted">({maskKey(cfg.openai?.apiKey)})</span>
        <input type="password" autoComplete="off" value={openai} onChange={(e) => setOpenai(e.target.value)} />
      </label>
      <div className="grid">
        <label>
          Voice (listening)
          <select value={cfg.tts} onChange={(e) => setCfg({ ...cfg, tts: e.target.value as ProviderConfig['tts'] })}>
            <option value="webspeech">Browser voice (free)</option>
            <option value="azure">Azure neural voices</option>
            <option value="openai">OpenAI voices</option>
            <option value="off">Off (show text)</option>
          </select>
        </label>
        <label>
          Speech recognition (speaking)
          <select value={cfg.stt} onChange={(e) => setCfg({ ...cfg, stt: e.target.value as ProviderConfig['stt'] })}>
            <option value="webspeech">Browser (free, Chrome/Edge)</option>
            <option value="azure">Azure, with pronunciation scores</option>
            <option value="openai">OpenAI transcription</option>
            <option value="off">Off (self-rate)</option>
          </select>
        </label>
      </div>
      <label>
        Passphrase to lock the keys (optional{keys.hasPassphrase ? ', required to save changes' : ''})
        <input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />
      </label>
      <div className="row">
        <button type="button" className="primary" onClick={() => void save()}>
          Save keys
        </button>
        <button type="button" onClick={() => void download()}>
          Export keys (encrypted)
        </button>
        <label className="btn" style={{ margin: 0 }}>
          Import keys
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const p = window.prompt('Passphrase of the keys file:');
              if (!p) return;
              try {
                const imported = await keys.importEncrypted(await f.text(), p);
                await keys.save(imported, keys.hasPassphrase ? p : undefined);
                setCfg(keys.config);
                await reloadAdapters();
                setMsg('Keys imported.');
              } catch (er) {
                setErr((er as Error).message);
              }
            }}
          />
        </label>
        <button
          type="button"
          className="danger"
          onClick={async () => {
            if (!window.confirm('Remove all keys from this computer?')) return;
            keys.forgetAll();
            setCfg(DEFAULT_CONFIG);
            await reloadAdapters();
            setMsg('Keys removed.');
          }}
        >
          Remove keys
        </button>
      </div>
      {msg && <p className="feedback good">{msg}</p>}
      {err && <p role="alert" className="feedback bad">{err}</p>}
    </fieldset>
  );
}
