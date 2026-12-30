import { useState } from 'react';
import type { ImportPreview } from '../../core/backup';
import type { SamenEvent } from '../../core/events';
import { useService } from '../useService';

export function BackupPanel() {
  const service = useService();
  const [pending, setPending] = useState<{ preview: ImportPreview; events: SamenEvent[] } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const doExport = async () => {
    const { fileName, json } = await service.exportBackup();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setMsg(`Saved ${fileName}.`);
  };

  const onFile = async (file: File) => {
    setMsg(null);
    try {
      setPending(await service.previewBackup(await file.text()));
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const apply = async (mode: 'merge' | 'replace') => {
    if (!pending) return;
    await service.importBackup(pending.events, mode);
    setPending(null);
    setMsg(mode === 'merge' ? 'Backup merged.' : 'This computer now matches the backup.');
  };

  return (
    <section aria-label="Backups">
      <h2>Backups</h2>
      <p>A backup holds both profiles and all progress. API keys are never included.</p>
      <button type="button" onClick={() => void doExport()}>
        Download backup
      </button>
      <label>
        Restore from a backup file
        <input type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} />
      </label>
      {pending && (
        <div role="dialog" aria-label="Import preview">
          <p>
            The file has {pending.preview.totalInFile} records: {pending.preview.newEvents} new, {pending.preview.alreadyPresent} already here.
          </p>
          <ul>
            {pending.preview.profiles.map((p) => (
              <li key={p.profileId}>
                {p.isNewProfile ? 'New profile' : 'Existing profile'}: {p.newEvents} new records
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void apply('merge')}>
            Merge into this computer
          </button>
          <button type="button" onClick={() => void apply('replace')}>
            Replace this computer's data
          </button>
          <p>
            <small>Replace only changes this computer. Your other devices keep their copy and bring it back; to undo progress everywhere, use Restore to a date.</small>
          </p>
          <button type="button" onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
