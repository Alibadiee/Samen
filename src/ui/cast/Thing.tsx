import type { Item } from '../../content/stories';

/** Something in a hand at (x, y). Drawn upright, whatever the arm does. */
export function Thing({ kind, x, y }: { kind: Item; x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="none">
      {draw(kind)}
    </g>
  );
}

function draw(kind: Item) {
  switch (kind) {
    case 'wafels':
      return (
        <>
          <rect x={-20} y={-44} width={40} height={52} rx={7} fill="#1f4fa3" />
          <rect x={-20} y={-34} width={40} height={30} fill="#ffffff" />
          <circle cx={0} cy={-19} r={13} fill="#d98a3d" />
          <path d="M-9 -24L4 -8M-4 -30L10 -14M9 -24L-4 -8M4 -30L-10 -14" stroke="#a85f1c" strokeWidth={2} />
        </>
      );
    case 'cheese':
      return (
        <>
          <path d="M-18 -4L18 -20V2H-18Z" fill="#ffd25e" />
          <path d="M-18 -4L18 -20L8 -23L-18 -8Z" fill="#ffe59a" />
          <circle cx={6} cy={-6} r={3.5} fill="#e0a92a" />
          <circle cx={-7} cy={-2} r={2.5} fill="#e0a92a" />
        </>
      );
    case 'phone':
      return (
        <>
          <rect x={-12} y={-38} width={24} height={44} rx={5} fill="#14264d" />
          <rect x={-9} y={-33} width={18} height={31} rx={2} fill="#9fd4f2" />
        </>
      );
    case 'fries':
      return (
        <>
          <g fill="#ffd25e" stroke="#e0a92a" strokeWidth={1}>
            <rect x={-15} y={-44} width={7} height={34} rx={2} transform="rotate(-10 -11 -20)" />
            <rect x={-7} y={-50} width={7} height={38} rx={2} />
            <rect x={2} y={-46} width={7} height={36} rx={2} />
            <rect x={9} y={-42} width={7} height={32} rx={2} transform="rotate(12 12 -20)" />
          </g>
          <path d="M-20 -26H20L6 14H-6Z" fill="#ffffff" stroke="#d5d1c6" strokeWidth={2} />
          <path d="M-14 -10H14L10 2H-10Z" fill="#c94a34" />
          <path d="M-13 -28q6 -13 13 -6q8 -9 13 6z" fill="#fff7e0" />
        </>
      );
    case 'umbrella':
      return (
        <>
          <path d="M0 14V-150" stroke="#46507a" strokeWidth={5} strokeLinecap="round" />
          <path d="M-92 -138Q-84 -212 0 -216Q84 -212 92 -138Q69 -156 46 -138Q23 -156 0 -138Q-23 -156 -46 -138Q-69 -156 -92 -138Z" fill="#c94a34" />
          <path d="M-46 -138Q-34 -200 0 -216Q34 -200 46 -138Q23 -156 0 -138Q-23 -156 -46 -138Z" fill="#a83a27" />
        </>
      );
    case 'brokenUmbrella':
      return (
        <>
          <path d="M0 14V-140" stroke="#46507a" strokeWidth={5} strokeLinecap="round" />
          <path d="M0 -122Q-30 -132 -66 -196Q-46 -186 -36 -204Q-16 -184 0 -200Q18 -182 34 -206Q46 -188 68 -194Q30 -132 0 -122Z" fill="#c94a34" />
          <path d="M0 -122L-36 -204M0 -122L0 -200M0 -122L34 -206" stroke="#46507a" strokeWidth={3} />
        </>
      );
    case 'cake':
      return (
        <>
          <ellipse cx={0} cy={2} rx={25} ry={6} fill="#ffffff" stroke="#cddbe9" strokeWidth={2} />
          <path d="M-14 -2V-22L16 -16V-1Z" fill="#fff0c9" />
          <path d="M-14 -12L16 -8" stroke="#ff6f91" strokeWidth={4} />
          <path d="M-14 -22L16 -16L14 -25L-10 -29Z" fill="#ffffff" />
          <circle cx={1} cy={-28} r={5} fill="#c94a34" />
        </>
      );
    case 'tin':
      return (
        <>
          <rect x={-25} y={-26} width={50} height={32} rx={5} fill="#1f4fa3" />
          <rect x={-28} y={-34} width={56} height={11} rx={5} fill="#163b7d" />
          <path d="M-8 -10a8 8 0 1 1 16 0a8 8 0 1 1 -16 0" fill="#ffd25e" />
        </>
      );
    case 'cup':
      return (
        <>
          <path d="M13 -18q13 0 10 10q-3 7 -12 6" fill="none" stroke="#ffffff" strokeWidth={5} />
          <path d="M-15 -24H15L11 5H-11Z" fill="#ffffff" stroke="#cddbe9" strokeWidth={2} />
          <ellipse cx={0} cy={-24} rx={15} ry={4} fill="#7a4a2a" />
          <path className="steam" d="M-4 -34q-5 -7 0 -13t0 -13M6 -34q-5 -7 0 -13t0 -13" fill="none" stroke="#ffffff" strokeOpacity={0.7} strokeWidth={3} strokeLinecap="round" />
        </>
      );
    case 'bitterbal':
      return (
        <>
          <path d="M0 6V-14" stroke="#e7ddcf" strokeWidth={3} />
          <circle cx={0} cy={-20} r={13} fill="#a85f1c" />
          <path d="M-7 -24l3 3M2 -29l3 3M4 -16l3 3M-5 -14l3 2" stroke="#d98a3d" strokeWidth={3} strokeLinecap="round" />
        </>
      );
    case 'flowers':
      return (
        <>
          <path d="M0 14L-14 -30M0 14V-38M0 14L14 -30" stroke="#2f8a6f" strokeWidth={4} />
          {[
            [-15, -36, '#ff6f91'],
            [0, -46, '#ffd25e'],
            [15, -36, '#c94a34'],
          ].map(([x, y, c]) => (
            <path key={c} d={`M${Number(x) - 9} ${Number(y) - 8}l5 5l4 -7l4 7l5 -5v12q-9 10 -18 0z`} fill={String(c)} />
          ))}
          <path d="M-12 -8H12L5 16H-5Z" fill="#fff0c9" />
        </>
      );
  }
}

/** The gull: 120 wide, feet at (60, 100). */
export function Gull({ mood = 'neutral', look = 0, flying, hold }: { mood?: string; look?: number; flying?: boolean; hold?: Item }) {
  const loud = mood === 'surprised' || mood === 'angry';
  return (
    <g className={`gull${flying ? ' flying' : ''}`} style={{ transform: look < 0 ? 'scaleX(-1)' : undefined, transformOrigin: '60px 0px' }}>
      {!flying && <path d="M54 80V98h9M68 80V98h9" fill="none" stroke="#e8902c" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />}
      <path d="M4 62Q28 78 40 82Q78 92 90 58Q96 36 86 26Q70 14 60 30Q54 46 34 50Q16 52 4 62Z" fill="#ffffff" stroke="#c3d0de" strokeWidth={2} />
      <g className="wing" style={{ transformOrigin: '62px 52px' }}>
        <path d={flying ? 'M70 56Q50 6 4 -14Q14 26 40 62Z' : 'M70 48Q60 72 14 66Q36 62 46 50Q58 40 70 48Z'} fill="#9fb0c4" />
        <path d={flying ? 'M4 -14Q8 4 16 16L22 4Z' : 'M14 66L4 63L18 60Z'} fill="#14264d" />
      </g>
      <circle cx={78} cy={34} r={4} fill="#14264d" />
      <path d={mood === 'sly' || mood === 'angry' ? 'M71 25L84 31' : 'M72 27L82 26'} stroke="#14264d" strokeWidth={3} strokeLinecap="round" />
      <path d={loud ? 'M88 32Q108 24 116 30Q104 36 90 40Z' : 'M88 34Q106 34 114 44Q102 46 90 44Z'} fill="#ffb52e" />
      {loud && <path d="M90 42Q104 46 110 56Q96 56 88 48Z" fill="#e8902c" />}
      {hold && <Thing kind={hold} x={112} y={62} />}
    </g>
  );
}
