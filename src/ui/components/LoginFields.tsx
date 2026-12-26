import { useState } from 'react';

export function UsernameField({ value, onChange, hint, someoneElse }: { value: string; onChange: (v: string) => void; hint?: boolean; someoneElse?: boolean }) {
  return (
    <label>
      Username
      <input type="text" value={value} maxLength={30} onChange={(e) => onChange(e.target.value)} autoComplete={someoneElse ? 'off' : 'username'} autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
      {hint && <span className="small muted">3 or more English letters or numbers, such as ali.</span>}
    </label>
  );
}

interface PasswordProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Being chosen now, not typed from memory. */
  isNew?: boolean;
  optional?: boolean;
}

export function PasswordField({ label, value, onChange, isNew, optional }: PasswordProps) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label>
        {label}
        <input
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={isNew ? 'new-password' : 'current-password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required={!optional}
          {...(isNew && { minLength: 8, maxLength: 72 })}
        />
        {isNew && <span className="small muted">At least 8 characters.</span>}
      </label>
      <label className="row small">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> Show it
      </label>
    </div>
  );
}
