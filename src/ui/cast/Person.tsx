import type { Item, Mood, Pose, Wear } from '../../content/stories';
import { Thing } from './Thing';
import type { Speaking } from './live';
import { lookOf, nameHash } from './look';
import { useMouth } from './useMouth';

const INK = '#14264d';

/** Angles of an arm away from the body: at the shoulder, and then at the elbow. */
type Arm = [number, number];
const REST: Arm = [10, -6];
/** The arm on the side someone looks to, and the other arm. */
const POSES: Record<Pose, { near: Arm; far: Arm }> = {
  rest: { near: REST, far: REST },
  wave: { near: [112, 52], far: REST },
  point: { near: [82, 6], far: REST },
  explain: { near: [26, 74], far: [14, -20] },
  shrug: { near: [30, 88], far: [30, 88] },
  hips: { near: [46, -104], far: [46, -104] },
  think: { near: [40, -188], far: [30, -118] },
  hold: { near: [16, 62], far: REST },
  give: { near: [58, 34], far: REST },
  eat: { near: [54, -202], far: REST },
  cheer: { near: [138, 18], far: [138, 18] },
  phone: { near: [22, -122], far: REST },
};

/** An umbrella is held up over the head. */
const OVERHEAD = { near: [14, 152] as Arm, far: REST };

const BROWS: Record<Mood, [string, string]> = {
  happy: ['M74 72Q84 65 93 70', 'M107 70Q116 65 126 72'],
  neutral: ['M75 73Q84 69 93 72', 'M107 72Q116 69 125 73'],
  surprised: ['M73 65Q84 56 94 63', 'M106 63Q116 56 127 65'],
  angry: ['M74 69L93 77', 'M107 77L126 69'],
  sad: ['M74 75Q84 71 93 67', 'M107 67Q116 71 126 75'],
  sly: ['M75 76Q84 74 93 76', 'M107 68Q117 61 126 68'],
};
const LIPS: Record<Mood, string> = {
  happy: 'M85 109Q100 124 115 109',
  neutral: 'M89 113Q100 117 111 113',
  surprised: 'M95 114a5 6 0 1 0 10 0a5 6 0 1 0 -10 0Z',
  angry: 'M88 117Q100 108 112 117',
  sad: 'M88 118Q100 109 112 118',
  sly: 'M90 114Q104 118 115 108',
};

function OneArm({ side, angles, sleeve, skin, wave, hold }: { /** -1 for the arm on the left of the drawing. */ side: -1 | 1; angles: Arm; sleeve: string; skin: string; wave?: boolean; hold?: Item }) {
  const x = 100 + side * 31;
  // Turning clockwise takes a hanging arm to the left.
  const [a, b] = [-side * angles[0], -side * angles[1]];
  return (
    <g className="limb" style={{ transform: `rotate(${a}deg)`, transformOrigin: `${x}px 154px` }}>
      <path d={`M${x} 154V196`} stroke={sleeve} strokeWidth={21} />
      <g className="limb" style={{ transform: `rotate(${b}deg)`, transformOrigin: `${x}px 196px` }}>
        <g className={wave ? 'waving' : undefined} style={{ transformOrigin: `${x}px 196px` }}>
          <path d={`M${x} 196V232`} stroke={sleeve} strokeWidth={18} />
          <circle cx={x} cy={242} r={11.5} fill={skin} stroke="none" />
          {hold && (
            <g className="limb" style={{ transform: `rotate(${-a - b}deg)`, transformOrigin: `${x}px 242px` }}>
              <Thing kind={hold} x={x} y={242} />
              <circle cx={x} cy={246} r={8} fill={skin} stroke="none" />
            </g>
          )}
        </g>
      </g>
    </g>
  );
}

export interface PersonProps {
  name: string;
  voice?: 'female' | 'male';
  pose?: Pose;
  mood?: Mood;
  look?: number;
  hold?: Item;
  wear?: Wear;
  walking?: boolean;
  /** The line this person is saying now. */
  line?: Speaking | null;
}

/** One of the characters from head to toe, drawn 200 wide with the feet at (100, 350). Moves by itself: blinks, breathes, talks. */
export function Person({ name, voice, pose = 'rest', mood = 'happy', look = 0, hold, wear, walking, line = null }: PersonProps) {
  const l = lookOf(name, voice);
  const { lips, teeth } = useMouth(line, 100, 113);
  const side = look < 0 ? -1 : 1;
  const { near, far } = hold === 'umbrella' && pose === 'hold' ? OVERHEAD : POSES[pose];
  const coat = wear === 'raincoat' ? '#f2c230' : l.top;
  // Not everyone blinks and breathes together.
  const beat = `-${(nameHash(name) % 40) / 10}s`;
  const lid = mood === 'sly' ? 6 : mood === 'angry' ? 4 : 0;
  const lipLine = l.beard ? '#f6d9c6' : '#a3413a';
  const outline = coat === '#ffffff' ? '#b9cbe0' : 'none';
  return (
    <g className={`person${walking ? ' walking' : ''}${line ? ' talking' : ''}`} style={{ animationDelay: beat }}>
      <g className="leg" style={{ transformOrigin: '86px 246px' }}>
        <path d="M86 246V334" stroke={l.skirt ? l.skin : l.legs} strokeWidth={l.skirt ? 15 : 24} strokeLinecap="round" />
        <path d="M70 350q0-15 15-15h12v15z" fill="#3b2a24" />
      </g>
      <g className="leg other" style={{ transformOrigin: '114px 246px' }}>
        <path d="M114 246V334" stroke={l.skirt ? l.skin : l.legs} strokeWidth={l.skirt ? 15 : 24} strokeLinecap="round" />
        <path d="M130 350q0-15 -15-15h-12v15z" fill="#3b2a24" />
      </g>
      <g className="breathing" style={{ animationDelay: beat, transformOrigin: '100px 260px' }}>
        {l.style === 'long' && <path d="M50 92Q42 32 100 32Q158 32 150 92L156 176Q100 192 44 176Z" fill={l.hair} />}
        {l.skirt && <path d="M68 236H132L146 296Q100 306 54 296Z" fill={l.legs} />}
        <path d={wear === 'raincoat' ? 'M62 168Q62 136 100 136Q138 136 138 168L146 286Q100 296 54 286Z' : 'M64 168Q64 136 100 136Q136 136 136 168V244Q136 256 124 256H76Q64 256 64 244Z'} fill={coat} stroke={outline} strokeWidth={3} />
        {wear === 'raincoat' && <path d="M100 142V288" stroke="#c4951a" strokeWidth={3} />}
        {wear === 'apron' && <path d="M80 136V172M120 136V172M74 172H126L132 268Q100 276 68 268Z" fill="#f7f3ea" stroke="#d9d0bd" strokeWidth={3} />}
        <rect x={87} y={118} width={26} height={30} rx={13} fill={l.skin} />
        <rect x={87} y={124} width={26} height={12} fill="#000000" opacity={0.09} />
        <g className="head" style={{ transformOrigin: '100px 136px', transform: `rotate(${look * 3}deg)` }}>
          <g className="nod" style={{ transformOrigin: '100px 136px' }}>
            {l.style === 'bun' && <circle cx={100 - look * 5} cy={34} r={19} fill={l.hair} />}
            <circle cx={59 + look * 2} cy={94} r={8} fill={l.skin} />
            <circle cx={141 + look * 2} cy={94} r={8} fill={l.skin} />
            <circle cx={100} cy={88} r={42} fill={l.skin} />
            <g className="face" style={{ transform: `translateX(${look * 6}px)` }}>
              {l.beard && <path d="M60 94Q62 134 100 134Q138 134 140 94Q132 104 118 101Q100 95 82 101Q68 104 60 94Z" fill={l.hair} />}
              {!l.beard && (
                <g fill="#e8604c" opacity={0.22}>
                  <circle cx={71} cy={105} r={8} />
                  <circle cx={129} cy={105} r={8} />
                </g>
              )}
              <g className="eyes" style={{ transformOrigin: '100px 88px', animationDelay: beat }}>
                {[84, 116].map((x) => (
                  <g key={x}>
                    <ellipse cx={x} cy={88} rx={9} ry={mood === 'surprised' ? 12 : 10} fill="#ffffff" />
                    <circle className="pupil" cx={x} cy={89} r={mood === 'surprised' ? 4 : 5.2} fill={INK} style={{ transform: `translateX(${look * 3}px)` }} />
                    {lid > 0 && <rect x={x - 10} y={76} width={20} height={lid + 3} fill={l.skin} />}
                  </g>
                ))}
              </g>
              <path d={BROWS[mood].join('')} fill="none" stroke={l.hair === '#e9e6e1' ? '#a8a29a' : l.hair} strokeWidth={4.5} strokeLinecap="round" />
              {l.glasses && (
                <g fill="none" stroke={INK} strokeWidth={3}>
                  <circle cx={84} cy={89} r={14} />
                  <circle cx={116} cy={89} r={14} />
                  <path d="M98 88q2-2 4 0" />
                </g>
              )}
              <path d={`M${100 + look * 2} 95q${look < 0 ? -5 : 5} 5 0 7`} fill="none" stroke="#000000" strokeOpacity={0.28} strokeWidth={3} strokeLinecap="round" />
              {line ? (
                <>
                  <path ref={lips} d="M89 113H111" fill="#7a2320" stroke={lipLine} strokeWidth={3} strokeLinejoin="round" />
                  <path ref={teeth} fill="#ffffff" />
                </>
              ) : (
                <path d={LIPS[mood]} fill={mood === 'surprised' ? '#7a2320' : 'none'} stroke={lipLine} strokeWidth={4} strokeLinecap="round" />
              )}
            </g>
            {l.style === 'bald' ? (
              <path d="M58 92Q50 74 62 62Q64 78 62 92ZM142 92Q150 74 138 62Q136 78 138 92Z" fill={l.hair} />
            ) : l.style === 'bob' ? (
              <path d="M52 112Q38 34 100 34Q162 34 148 112Q140 108 142 84Q132 70 112 60Q84 70 60 68Q62 96 52 112Z" fill={l.hair} />
            ) : (
              <path d="M57 84Q46 35 100 35Q154 35 143 84Q140 66 120 59Q90 67 66 61Q59 70 57 84Z" fill={l.hair} />
            )}
            {wear === 'raincoat' && <path d="M50 104Q38 26 100 24Q162 26 150 104Q148 52 100 50Q52 52 50 104Z" fill="#f2c230" stroke="#c4951a" strokeWidth={3} />}
            {wear === 'headphones' && (
              <g>
                <path d="M46 84Q42 20 100 20Q158 20 154 84" fill="none" stroke={INK} strokeWidth={7} strokeLinecap="round" />
                <rect x={36} y={70} width={19} height={34} rx={9} fill="#e0503a" />
                <rect x={145} y={70} width={19} height={34} rx={9} fill="#e0503a" />
              </g>
            )}
            {wear === 'helmet' && (
              <g>
                <path d="M50 70Q50 22 100 22Q150 22 150 70Q100 56 50 70Z" fill="#e0503a" />
                <path d="M78 28Q74 44 74 60M100 23V58M122 28Q126 44 126 60" fill="none" stroke="#ffffff" strokeWidth={5} />
                <path d="M57 70Q62 128 100 133Q138 128 143 70" fill="none" stroke={INK} strokeWidth={3} />
              </g>
            )}
            {wear === 'partyhat' && (
              <g>
                <path d="M100 -14L124 44Q100 52 76 44Z" fill="#7a5fc0" />
                <path d="M89 14L111 14M82 30L118 30" stroke="#ffd25e" strokeWidth={5} />
                <circle cx={100} cy={-14} r={8} fill="#ff6f91" />
              </g>
            )}
          </g>
        </g>
        <g fill="none" strokeLinecap="round">
          {([-1, 1] as const).map((k) => (
            <OneArm key={k} side={k} angles={k === side ? near : far} sleeve={coat} skin={l.skin} {...(k === side && { wave: pose === 'wave', hold })} />
          ))}
        </g>
      </g>
    </g>
  );
}
