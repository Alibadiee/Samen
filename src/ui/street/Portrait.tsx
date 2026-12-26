/** Drawn faces for the people in the course. Anyone not listed gets a look based on their name. */

interface Look {
  bg: string;
  skin: string;
  hair: string;
  style: 'short' | 'long' | 'bob' | 'bun' | 'bald';
  top: string;
  glasses?: boolean;
  beard?: boolean;
}

const CAST: Record<string, Look> = {
  Negar: { bg: '#fde6ea', skin: '#e9b48f', hair: '#2a1d1a', style: 'long', top: '#2f8a6f' },
  Ali: { bg: '#e4f0f8', skin: '#dba27c', hair: '#2a1d1a', style: 'short', top: '#c94a34', beard: true },
  Marieke: { bg: '#fff2cc', skin: '#f1bf9f', hair: '#e9e6e1', style: 'bob', top: '#2f6f73', glasses: true },
  Daan: { bg: '#e3f1e6', skin: '#f3c7a6', hair: '#d9a441', style: 'short', top: '#1f4fa3' },
  'Dokter Jansen': { bg: '#e4f0f8', skin: '#f0bd9c', hair: '#8c8c8c', style: 'bald', top: '#ffffff', glasses: true },
  'De Vries': { bg: '#fde6ea', skin: '#f3c7a6', hair: '#7a4a2a', style: 'bun', top: '#46507a' },
  Karin: { bg: '#e3f1e6', skin: '#8d5a3b', hair: '#1d1512', style: 'bun', top: '#d98a3d' },
};
const HAIR = ['#2a1d1a', '#7a4a2a', '#d9a441', '#a3512b'];
const SKIN = ['#f3c7a6', '#e9b48f', '#b97a52', '#8d5a3b'];
const TOP = ['#1f4fa3', '#7a2f3b', '#2f6f73', '#46507a'];
const BG = ['#e4f0f8', '#fde6ea', '#fff2cc', '#e3f1e6'];

function lookOf(name: string, voice?: 'female' | 'male'): Look {
  if (CAST[name]) return CAST[name];
  let n = 0;
  for (const c of name) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return { bg: BG[n % 4]!, skin: SKIN[(n >> 2) % 4]!, hair: HAIR[(n >> 4) % 4]!, style: voice === 'male' ? 'short' : n % 2 ? 'bob' : 'long', top: TOP[(n >> 6) % 4]! };
}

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
