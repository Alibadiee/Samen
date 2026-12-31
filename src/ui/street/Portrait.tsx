import { lookOf } from '../cast/look';

/** A drawn face in a circle. */
export function Portrait({ name, voice, size = 44 }: { name: string; voice?: 'female' | 'male'; size?: number }) {
  const l = lookOf(name, voice);
  return (
    <svg className="portrait" viewBox="0 0 200 200" width={size} height={size} aria-hidden="true" focusable="false">
      <clipPath id="face-clip">
        <circle cx={100} cy={100} r={100} />
      </clipPath>
      <circle cx={100} cy={100} r={100} fill={l.bg} />
      <g clipPath="url(#face-clip)">
        {l.style === 'long' && <path d="M48 92Q40 30 100 30Q160 30 152 92L160 168H40Z" fill={l.hair} />}
        {l.style === 'bun' && <circle cx={100} cy={30} r={20} fill={l.hair} />}
        <path d="M30 200Q34 146 100 144Q166 146 170 200Z" fill={l.top} stroke={l.top === '#ffffff' ? '#b9cbe0' : 'none'} strokeWidth={4} />
        <rect x={84} y={112} width={32} height={40} rx={14} fill={l.skin} />
        <rect x={84} y={118} width={32} height={16} fill="#000000" opacity={0.08} />
        <circle cx={100} cy={88} r={42} fill={l.skin} />
        {l.beard && <path d="M58 92Q60 134 100 134Q140 134 142 92Q134 112 118 108Q100 100 82 108Q66 112 58 92Z" fill={l.hair} />}
        {l.style === 'bald' ? (
          <path d="M58 92Q50 74 62 62Q64 78 62 92ZM142 92Q150 74 138 62Q136 78 138 92Z" fill={l.hair} />
        ) : l.style === 'bob' ? (
          <path d="M54 108Q40 32 100 34Q160 32 146 108Q142 66 112 58Q80 66 60 62Q60 86 54 108Z" fill={l.hair} />
        ) : (
          <path d="M56 86Q46 34 100 34Q154 34 144 86Q140 64 120 58Q90 66 66 60Q58 70 56 86Z" fill={l.hair} />
        )}
        <circle cx={84} cy={90} r={4} fill="#14264d" />
        <circle cx={116} cy={90} r={4} fill="#14264d" />
        {l.glasses && (
          <g fill="none" stroke="#14264d" strokeWidth={3}>
            <circle cx={84} cy={90} r={12} />
            <circle cx={116} cy={90} r={12} />
            <path d="M96 90h8" />
          </g>
        )}
        <path d="M86 110Q100 122 114 110" fill="none" stroke={l.beard ? '#f6d9c6' : '#a3413a'} strokeWidth={4} strokeLinecap="round" />
      </g>
    </svg>
  );
}
