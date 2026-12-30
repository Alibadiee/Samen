import type { ReactNode } from 'react';
import type { Decoration, HouseState } from '../../learn/street';

/** Drawn canal scenery. Fixed paint colours live here; sky, water and light follow the time of day through CSS. */

const WALL = ['#b8432f', '#1f4fa3', '#e7ddcf', '#7a2f3b', '#2f6f73', '#d98a3d', '#46507a', '#f2efe8'];
const SHADE = ['#93311f', '#163b7d', '#cbbfad', '#5c202b', '#22565a', '#b56e29', '#343c60', '#d5d1c6'];
const FLOWER = ['#ff6f91', '#ffffff', '#ff6f91', '#ffd25e'];

export type TimeOfDay = 'day' | 'dusk' | 'night';
export function timeOfDay(d: Date): TimeOfDay {
  const h = d.getHours();
  return h < 7 || h >= 20 ? 'night' : h >= 17 ? 'dusk' : 'day';
}
export const isWinter = (d: Date) => [11, 0, 1].includes(d.getMonth());

/** Outline of the gable, from the left eave to the right one. */
function gable(kind: number, x: number, t: number, w: number): string {
  const m = x + w / 2;
  const s = w / 8;
  switch (kind) {
    case 0:
      return `M${x} ${t}V${t - 16}H${x + s}V${t - 34}H${x + 2 * s}V${t - 52}H${x + 3 * s}V${t - 70}H${x + 5 * s}V${t - 52}H${x + 6 * s}V${t - 34}H${x + 7 * s}V${t - 16}H${x + w}V${t}`;
    case 1:
      return `M${x} ${t}Q${x + w * 0.24} ${t - 4} ${x + w * 0.26} ${t - 44}H${x + w * 0.3}V${t - 58}Q${m} ${t - 84} ${x + w * 0.7} ${t - 58}V${t - 44}H${x + w * 0.74}Q${x + w * 0.76} ${t - 4} ${x + w} ${t}`;
    case 2:
      return `M${x} ${t}C${x + w * 0.3} ${t - 6} ${x + w * 0.12} ${t - 58} ${m} ${t - 66}C${x + w * 0.88} ${t - 58} ${x + w * 0.7} ${t - 6} ${x + w} ${t}`;
    default:
      return `M${x} ${t}L${m - 9} ${t - 58}V${t - 70}H${m + 9}V${t - 58}L${x + w} ${t}`;
  }
}

/** One canal house standing on `base`. `fresh` is the window (0 to 5) or door (6) that has just been lit. */
export function House({ h, x, base, w = 124, snow = false, fresh, onClick }: { h: HouseState; x: number; base: number; w?: number; snow?: boolean; fresh?: number; onClick?: () => void }) {
  const k = h.number - 1;
  const height = (170 + ((k * 37) % 50)) * (w / 124);
  const t = base - height;
  const m = x + w / 2;
  const colour = (k * 3 + Math.floor(k / 8)) % 8;
  const outline = gable((k * 3 + Math.floor(k / 4)) % 4, x, t, w);
  if (!h.built) {
    return (
      <g className="plot" onClick={onClick}>
        <path d={`${outline}V${base}H${x}Z`} />
      </g>
    );
  }
  const trim = colour === 2 || colour === 7 ? '#8b7d68' : '#ffffff';
  const ww = w * 0.25;
  const rh = (height - 62) / 3;
  const wh = rh - 16;
  const dw = w * 0.22;
  const pane = (i: number) => (h.skipped ? 'pane curtain' : h.windows[i] === 'dark' || !h.windows[i] ? 'pane' : `pane ${h.windows[i]}${fresh === i ? ' fresh' : ''}`);
  return (
    <g onClick={onClick}>
      <path d={`${outline}Z`} fill={WALL[colour]} />
      <rect x={x} y={t - 1} width={w} height={height + 1} fill={WALL[colour]} />
      <rect x={x + w * 0.86} y={t} width={w * 0.14} height={height} fill={SHADE[colour]} />
      <rect x={x - 3} y={t - 3} width={w + 6} height={6} rx={2} fill={trim} />
      {snow && <path d={outline} fill="none" stroke="#ffffff" strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />}
      <circle cx={m} cy={t - 30} r={8} className={`pane${h.lantern ? ` lit${fresh === 7 ? ' fresh' : ''}` : ''}`} stroke={trim} strokeWidth={3} />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const wx = x + w * (i % 2 ? 0.56 : 0.15);
        const wy = t + 14 + (2 - Math.floor(i / 2)) * rh;
        return (
          <g key={i}>
            <rect x={wx} y={wy} width={ww} height={wh} rx={2} className={pane(i)} stroke={trim} strokeWidth={3} />
            <path d={`M${wx + ww / 2} ${wy}v${wh}M${wx} ${wy + wh / 2}h${ww}`} stroke={trim} strokeWidth={2} />
            {h.flowers && (i === 2 || i === 3) && (
              <>
                <rect x={wx - 3} y={wy + wh + 2} width={ww + 6} height={6} fill="#5b3a26" />
                {FLOWER.map((c, j) => (
                  <circle key={j} cx={wx + 2 + (j * ww) / 3} cy={wy + wh} r={4} fill={c} />
                ))}
              </>
            )}
          </g>
        );
      })}
      <rect x={m - dw / 2 - 3} y={base - 42} width={dw + 6} height={42} fill={trim} />
      <rect x={m - dw / 2} y={base - 38} width={dw} height={38} className={h.windows[6] && h.windows[6] !== 'dark' ? pane(6) : 'door'} />
    </g>
  );
}

const HAIR = {
  short: 'M13 -80Q12 -93 25 -92Q36 -91 35 -82Q28 -87 20 -85Q18 -80 13 -80Z',
  long: 'M34 -84Q34 -93 23 -92Q11 -91 11 -78Q11 -64 4 -60Q18 -58 20 -70Q18 -82 34 -84Z',
};
export interface RiderLook {
  shirt: string;
  hair: keyof typeof HAIR;
}
/** The learner on this computer rides in red, the partner in green. */
export const riderLook = (name: string, partner: boolean): RiderLook => ({ shirt: partner ? '#2f8a6f' : '#c94a34', hair: /^negar/i.test(name.trim()) || (partner && !/^ali/i.test(name.trim())) ? 'long' : 'short' });

export function Rider({ x, y, look, scale = 1, arrive = false }: { x: number; y: number; look: RiderLook; scale?: number; arrive?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className={arrive ? 'arrive' : undefined}>
        <g className="bike" fill="none" strokeWidth={4} strokeLinecap="round">
          <circle r={17} />
          <circle cx={52} r={17} />
          <path d="M0 0L14 -24H42L24 0H0M24 0L12 -32M42 -24L52 0M42 -24L39 -38L48 -40" />
        </g>
        <path d="M12 -34L24 -16L26 2" fill="none" stroke="#2b3a63" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 -36Q8 -68 22 -68Q32 -66 26 -34Z" fill={look.shirt} />
        <path d="M22 -60L42 -42" stroke={look.shirt} strokeWidth={7} strokeLinecap="round" />
        <circle cx={24} cy={-79} r={11} fill="#e9b48f" />
        <path d={HAIR[look.hair]} fill="#2a1d1a" />
      </g>
    </g>
  );
}

export function Tree({ x, y, scale = 1, winter = false }: { x: number; y: number; scale?: number; winter?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x={-4} y={-62} width={8} height={62} fill="#5b3a26" />
      {winter ? (
        <path d="M0 -58V-120M0 -70L-22 -100M0 -82L20 -110M-12 -86L-26 -88M10 -96L26 -98" stroke="#5b3a26" strokeWidth={5} strokeLinecap="round" fill="none" />
      ) : (
        <>
          <circle cy={-88} r={36} fill="#5d9c59" />
          <path d="M8 -122A36 36 0 0 1 8 -54A46 46 0 0 0 8 -122Z" fill="#437a45" />
        </>
      )}
    </g>
  );
}

function Boat({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="bob">
        <path d="M0 0H128L112 26H18Z" fill="#7a2f3b" />
        <path d="M0 0H128L125 6H4Z" fill="#f2efe8" />
        <path d="M34 0V-24H88L98 0Z" fill="#f2efe8" />
        <path d="M42 -6V-18H58V-6ZM66 -6V-18H82L87 -6Z" className="pane lit" />
      </g>
    </g>
  );
}

function Swan({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s} 1)`}>
      <g className="bob">
        <path d="M0 0Q4 -20 26 -16Q34 -14 40 -4Q36 6 18 6Q4 6 0 0Z" fill="#ffffff" />
        <path d="M34 -4Q46 -14 38 -28Q36 -36 44 -36" fill="none" stroke="#ffffff" strokeWidth={6} strokeLinecap="round" />
        <path d="M46 -39L55 -34L46 -33Z" fill="#e8822a" />
      </g>
    </g>
  );
}

/** The canal, quay and sky. Children stand on the quay at `height - 110`. */
export function Scene({ width, height, now, decor = [], className = '', align = 'xMidYMax slice', children, front }: { width: number; height: number; now: Date; decor?: readonly Decoration[]; className?: string; align?: string; children: ReactNode; front?: ReactNode }) {
  const q = height - 120;
  const far = Array.from({ length: Math.floor(width / 150) + 2 }, (_, i) => i);
  const ripples = Array.from({ length: Math.floor(width / 70) }, (_, i) => i);
  const lamps = decor.includes('lamps') ? Array.from({ length: Math.floor(width / 302) }, (_, i) => 183 + i * 302) : [];
  return (
    <svg className={`scene ${className}`} data-time={timeOfDay(now)} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={align} aria-hidden="true" focusable="false">
      <rect width={width} height={height} className="sky" />
      <rect y={height * 0.3} width={width} height={height * 0.5} className="glow" />
      <circle cx={width * 0.8} cy={height * 0.2} r={36} className="sun" />
      {far.map((i) => {
        const y = q - 150 - ((i * 53) % 60);
        return <path key={i} className="far" d={`M${i * 150 - 40} ${q}V${y}L${i * 150 + 36} ${y - 46}L${i * 150 + 112} ${y}V${q}Z`} />;
      })}
      {decor.includes('bunting') &&
        Array.from({ length: Math.ceil(width / 160) }, (_, i) => (
          <g key={i} transform={`translate(${i * 160} 34)`}>
            <path d="M0 0Q80 44 160 0" fill="none" stroke="#ffffff" strokeWidth={2} />
            {[24, 52, 80, 108, 136].map((x, j) => (
              <path key={j} d={`M${x - 9} ${(x * (160 - x)) / 291 - 1}h18l-9 20z`} fill={['#e8650c', '#ffffff', '#1f4fa3', '#ffd25e', '#c94a34'][j]} />
            ))}
          </g>
        ))}
      {children}
      <rect y={q} width={width} height={26} className="quay" />
      <rect y={q} width={width} height={7} className="kerb" />
      <rect y={q + 26} width={width} height={94} className="water" />
      <rect y={q + 26} width={width} height={12} className="water-edge" />
      <g className="ripples">
        {ripples.map((i) => (
          <path key={i} d={`M${(i * 173) % width} ${q + 52 + ((i * 19) % 62)}h${50 + ((i * 13) % 60)}`} strokeWidth={4} strokeLinecap="round" />
        ))}
      </g>
      {lamps.map((x) => (
        <g key={x}>
          <path d={`M${x} ${q + 4}V${q - 92}`} stroke="#1c2a4a" strokeWidth={5} />
          <path d={`M${x - 9} ${q - 92}h18l-4 -20h-10z`} className="pane lit" stroke="#1c2a4a" strokeWidth={3} />
        </g>
      ))}
      {decor.includes('boat') && <Boat x={width * 0.62} y={q + 62} />}
      {decor.includes('swans') && (
        <>
          <Swan x={width * 0.3} y={q + 74} />
          <Swan x={width * 0.3 + 116} y={q + 82} s={-1} />
        </>
      )}
      {front}
    </svg>
  );
}

/** The garden: one tulip for each word that used to be trouble. */
export function Garden({ flowers }: { flowers: { cardId: string; open: boolean }[] }) {
  const shown = flowers.slice(0, 24);
  const w = Math.max(6, shown.length) * 34 + 20;
  return (
    <svg className="garden" viewBox={`0 0 ${w} 84`} style={{ maxWidth: `${w * 1.2}px` }} role="img" aria-label={`${flowers.length} tulips, ${flowers.filter((f) => f.open).length} open`}>
      <rect y={70} width={w} height={14} rx={6} fill="#5b3a26" />
      {shown.map((f, i) => {
        const x = 27 + i * 34;
        const c = ['#e8506f', '#ffb52e', '#b45bd0', '#ff7a3d'][i % 4]!;
        return (
          <g key={f.cardId}>
            <path d={`M${x} 72V36M${x} 66Q${x - 13} 60 ${x - 11} 44M${x} 66Q${x + 13} 60 ${x + 11} 48`} stroke="#3f8a4a" strokeWidth={4} strokeLinecap="round" fill="none" />
            {f.open ? <path d={`M${x - 12} 14L${x - 5} 22L${x} 10L${x + 5} 22L${x + 12} 14Q${x + 15} 38 ${x} 38Q${x - 15} 38 ${x - 12} 14Z`} fill={c} /> : <path d={`M${x} 14Q${x + 9} 26 ${x} 38Q${x - 9} 26 ${x} 14Z`} fill={c} />}
          </g>
        );
      })}
    </svg>
  );
}
