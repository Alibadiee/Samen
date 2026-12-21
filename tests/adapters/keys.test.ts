import { DEFAULT_CONFIG, KeyStore, maskKey, seal, unseal, WrongPassphraseError, type ProviderConfig } from '../../src/adapters/keys';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), raw: m };
}
const cfg: ProviderConfig = { ...DEFAULT_CONFIG, anthropic: { apiKey: 'sk-ant-test-1234567890' }, tts: 'azure', azure: { key: 'azurekey12345', region: 'westeurope' } };

describe('key storage', () => {
  it('seals and unseals; a wrong passphrase fails cleanly', async () => {
    const s = await seal(cfg, 'correct horse');
    expect(JSON.stringify(s)).not.toContain('sk-ant');
    expect(await unseal(s, 'correct horse')).toEqual(cfg);
    await expect(unseal(s, 'wrong')).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('stores plain config without a passphrase', async () => {
    const mem = memory();
    const ks = new KeyStore(mem);
    expect(ks.config).toEqual(DEFAULT_CONFIG);
    await ks.save(cfg);
    expect(new KeyStore(mem).config).toEqual(cfg);
    expect(ks.isLocked).toBe(false);
  });

  it('locks with a passphrase: keys absent until unlocked', async () => {
    const mem = memory();
    await new KeyStore(mem).save(cfg, 'pass phrase');
    expect([...mem.raw.values()].join()).not.toContain('sk-ant');
    const ks = new KeyStore(mem);
    expect(ks.isLocked).toBe(true);
    expect(ks.config.anthropic).toBeUndefined();
    await expect(ks.save({ ...cfg, tts: 'off' })).rejects.toThrow(/Unlock/);
    await ks.unlock('pass phrase');
    expect(ks.config).toEqual(cfg);
    ks.lock();
    expect(ks.config.anthropic).toBeUndefined();
    await ks.removePassphrase('pass phrase');
    expect(new KeyStore(mem).config).toEqual(cfg);
  });

  it('exports an encrypted copy that imports elsewhere', async () => {
    const ks = new KeyStore(memory());
    await ks.save(cfg);
    await expect(ks.exportEncrypted('short')).rejects.toThrow(/8 characters/);
    const file = await ks.exportEncrypted('long enough');
    expect(file).not.toContain('sk-ant');
    expect(await new KeyStore(memory()).importEncrypted(file, 'long enough')).toEqual(cfg);
    await expect(new KeyStore(memory()).importEncrypted('{"format":"x"}', 'a')).rejects.toThrow(/not a Samen keys file/);
  });

  it('ignores corrupt storage and can forget everything', async () => {
    const mem = memory();
    mem.setItem('samen.providers.v1', '{oops');
    const ks = new KeyStore(mem);
    expect(ks.config).toEqual(DEFAULT_CONFIG);
    await ks.save(cfg);
    ks.forgetAll();
    expect(ks.config).toEqual(DEFAULT_CONFIG);
    expect(maskKey('sk-ant-abcdef123456')).toBe('sk-ant…3456');
    expect(maskKey(undefined)).toBe('not set');
  });
});
