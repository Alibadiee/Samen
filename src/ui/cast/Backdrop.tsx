import type { ReactNode } from 'react';
import type { Place } from '../../content/stories';

/** Where a conversation happens, 640 by 400. People stand at y 384. Painted flat, with room in the middle for them. */
const PLACES: Record<Place, () => ReactNode> = {
  supermarket: () => (
    <>
      <rect width={640} height={400} fill="#dff0ea" />
      <rect y={318} width={640} height={82} fill="#c4d8d2" />
      <path d="M0 318H640M90 400L130 318M320 400V318M550 400L510 318" stroke="#b1c8c1" strokeWidth={3} />
      <rect x={170} y={18} width={300} height={40} rx={8} fill="#1f4fa3" />
      <text x={320} y={46} textAnchor="middle" fontSize={25} fontWeight={800} fill="#ffffff">
        KOEK &amp; SNOEP
      </text>
      <rect x={40} y={74} width={560} height={226} rx={6} fill="#a9743f" />
      {[84, 156, 228].map((y, r) => (
        <g key={y}>
          <rect x={52} y={y} width={536} height={62} fill="#7f5328" />
          {r === 1 ? null : Array.from({ length: 13 }, (_, i) => (
            <rect key={i} x={60 + i * 40.5} y={y + 14 + ((i * 5) % 3) * 4} width={32} height={48 - ((i * 5) % 3) * 4} rx={4} fill={['#c94a34', '#ffd25e', '#2f8a6f', '#7a5fc0', '#e8902c'][(i + r) % 5]} />
          ))}
          <rect x={46} y={y + 62} width={548} height={9} fill="#c68d52" />
        </g>
      ))}
      <rect x={272} y={222} width={96} height={18} rx={3} fill="#ffffff" />
      <text x={320} y={236} textAnchor="middle" fontSize={13} fontWeight={700} fill="#14264d">
        stroopwafels
      </text>
    </>
  ),
  cheese: () => (
    <>
      <rect width={640} height={400} fill="#fdeeca" />
      <path d="M0 0H640V26H0Z" fill="#8a5a2b" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <path key={i} d={`M${i * 80} 26h80v24q-20 20 -40 0q-20 20 -40 0z`} fill={i % 2 ? '#ffffff' : '#c94a34'} />
      ))}
      {[118, 196].map((y, r) => (
        <g key={y}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <g key={i}>
              <ellipse cx={74 + i * 82} cy={y - 22} rx={32} ry={22} fill={['#f2b632', '#ffd25e', '#d9542f'][(i + r) % 3]} />
              <ellipse cx={74 + i * 82} cy={y - 30} rx={24} ry={10} fill="#ffffff" opacity={0.25} />
            </g>
          ))}
          <rect x={28} y={y} width={584} height={10} fill="#a9743f" />
        </g>
      ))}
      <rect y={330} width={640} height={70} fill="#d9b27c" />
    </>
  ),
  cafe: () => (
    <>
      <rect width={640} height={400} fill="#6d3f2c" />
      <rect y={230} width={640} height={100} fill="#54301f" />
      <path d="M0 230H640" stroke="#8f5a3d" strokeWidth={7} />
      <rect x={196} y={40} width={248} height={148} rx={8} fill="#bfe0f4" stroke="#3b2118" strokeWidth={9} />
      <path d="M200 150h40v-54l14 -16l14 16v54h20v-70h34v70h16v-46l20 -22l20 22v46h62v34H200z" fill="#8fb1c9" />
      <path d="M320 40V188" stroke="#3b2118" strokeWidth={7} />
      <rect x={34} y={58} width={112} height={128} rx={6} fill="#22302b" stroke="#a9743f" strokeWidth={7} />
      <text x={90} y={92} textAnchor="middle" fontSize={17} fontWeight={700} fill="#fff7e0">
        Vandaag
      </text>
      <path d="M54 110H126M54 130H112M54 150H120" stroke="#cbbfad" strokeWidth={4} strokeLinecap="round" />
      {[500, 580].map((x) => (
        <g key={x}>
          <path d={`M${x} 0V74`} stroke="#22150f" strokeWidth={4} />
          <path d={`M${x - 28} 100Q${x - 24} 72 ${x} 72Q${x + 24} 72 ${x + 28} 100Z`} fill="#2f8a6f" />
          <circle cx={x} cy={102} r={9} fill="#ffe59a" />
          <circle cx={x} cy={104} r={46} fill="#ffd766" opacity={0.13} />
        </g>
      ))}
      <rect y={330} width={640} height={70} fill="#8a6246" />
    </>
  ),
  street: () => (
    <>
      <rect width={640} height={400} fill="#b9c9d8" />
      <g fill="#dbe4ec">
        <path d="M20 66q8 -30 40 -24q20 -30 52 -8q34 -4 34 32z" />
        <path d="M420 54q8 -28 38 -22q20 -26 48 -6q30 -2 30 28z" />
      </g>
      {[
        [10, 116, '#b8432f'],
        [104, 92, '#46507a'],
        [198, 126, '#e7ddcf'],
        [292, 100, '#2f6f73'],
        [386, 120, '#d98a3d'],
        [480, 94, '#7a2f3b'],
        [574, 112, '#1f4fa3'],
      ].map(([x, y, c], i) => (
        <g key={x}>
          <path d={i % 2 ? `M${x} ${y}h14v-16h14v-14h14v-12h12v12h14v14h14v16h12V300H${x}z` : `M${x} ${y}L${Number(x) + 40} ${Number(y) - 44}h14L${Number(x) + 94} ${y}V300H${x}z`} fill={String(c)} />
          {[0, 1, 2].map((r) => (
            <g key={r} fill={(i + r) % 3 ? '#4d6884' : '#ffd766'} stroke="#ffffff" strokeWidth={4}>
              <rect x={Number(x) + 16} y={Number(y) + 14 + r * 54} width={22} height={34} />
              <rect x={Number(x) + 56} y={Number(y) + 14 + r * 54} width={22} height={34} />
            </g>
          ))}
        </g>
      ))}
      <rect y={296} width={640} height={16} fill="#cfc4b6" />
      <rect y={312} width={640} height={88} fill="#9c9084" />
      <path d="M0 338H640M0 368H640" stroke="#8a7f74" strokeWidth={3} strokeDasharray="34 6" />
    </>
  ),
  bikes: () => (
    <>
      <rect width={640} height={400} fill="#cfe8f6" />
      <rect y={60} width={640} height={190} fill="#c96f4a" />
      <path d="M0 98H640M0 136H640M0 174H640M0 212H640" stroke="#b55f3c" strokeWidth={3} />
      <rect y={46} width={640} height={18} fill="#ffffff" />
      <rect x={228} y={82} width={184} height={46} rx={6} fill="#1f4fa3" />
      <text x={320} y={114} textAnchor="middle" fontSize={28} fontWeight={800} fill="#ffffff">
        STATION
      </text>
      <rect y={250} width={640} height={150} fill="#b9b2a8" />
      {Array.from({ length: 15 }, (_, i) => (
        <g key={i} transform={`translate(${-34 + i * 45} ${i % 2 ? 208 : 222})`} fill="none" stroke="#1b2233" strokeWidth={4.5} strokeLinejoin="round" strokeLinecap="round">
          <circle cx={24} cy={62} r={22} />
          <circle cx={84} cy={62} r={22} />
          <path d="M24 62L38 30H70L84 62M38 30L54 62H24M54 62L70 30L66 16H78M30 26H46" />
        </g>
      ))}
    </>
  ),
  home: () => (
    <>
      <rect width={640} height={400} fill="#f8dcd3" />
      <path d="M0 0H640V10H0Z" fill="#e9bfb2" />
      <rect x={210} y={104} width={210} height={120} fill="#bfe0f4" stroke="#ffffff" strokeWidth={10} />
      <path d="M315 104V224" stroke="#ffffff" strokeWidth={7} />
      <path d="M226 224v-20h24v20zM380 224v-20h24v20z" fill="#c96f4a" />
      <path d="M238 204q-18 -10 -14 -26q14 4 14 20q0 -24 14 -28q4 22 -14 34M392 204q-18 -10 -14 -26q14 4 14 20q0 -24 14 -28q4 22 -14 34" fill="#2f8a6f" />
      <rect x={470} y={110} width={74} height={90} fill="#fff7e0" stroke="#a9743f" strokeWidth={7} />
      <path d="M480 190l20 -36l14 20l10 -12l12 28z" fill="#7fb2cc" />
      <rect y={324} width={640} height={76} fill="#c99a6b" />
      <path d="M0 324H640" stroke="#ffffff" strokeWidth={9} />
      <path d="M70 324v-96q0 -22 22 -22h70q22 0 22 22v96z" fill="#2f6f73" />
      <path d="M52 330v-58q0 -14 14 -14t14 14v18h94v-18q0 -14 14 -14t14 14v58z" fill="#22565a" />
    </>
  ),
  party: () => (
    <>
      {PLACES.home()}
      {Array.from({ length: 11 }, (_, i) => (
        <path key={i} d={`M${i * 60 - 10} ${26 + Math.abs(5 - i) * -3 + 12}h52l-26 40z`} fill={['#c94a34', '#ffffff', '#1f4fa3', '#ffd25e'][i % 4]} />
      ))}
    </>
  ),
  office: () => (
    <>
      <rect width={640} height={400} fill="#dce9e4" />
      <rect x={44} y={56} width={190} height={130} fill="#bfe0f4" stroke="#ffffff" strokeWidth={10} />
      <path d="M50 180v-44h30v-26h26v36h24v-52h34v42h30v-22h34v66z" fill="#8fb1c9" />
      <path d="M139 56V186" stroke="#ffffff" strokeWidth={7} />
      <circle cx={318} cy={92} r={32} fill="#ffffff" stroke="#46507a" strokeWidth={6} />
      <path d="M318 74V92L331 100" fill="none" stroke="#46507a" strokeWidth={5} strokeLinecap="round" />
      <rect x={410} y={52} width={176} height={14} fill="#a9743f" />
      <rect x={410} y={128} width={176} height={14} fill="#a9743f" />
      {['#c94a34', '#1f4fa3', '#ffd25e', '#2f8a6f', '#7a5fc0', '#c94a34', '#e7ddcf'].map((c, i) => (
        <rect key={i} x={420 + i * 17} y={78 + (i % 3) * 5} width={15} height={50 - (i % 3) * 5} fill={c} />
      ))}
      <path d="M545 128v-18h28v18z" fill="#c96f4a" />
      <path d="M559 112q-26 -8 -20 -34q18 6 20 28q0 -28 18 -34q8 26 -18 40" fill="#2f8a6f" />
      <rect y={322} width={640} height={78} fill="#b9a68e" />
      <path d="M0 322H640" stroke="#ffffff" strokeWidth={8} />
    </>
  ),
  beach: () => (
    <>
      <rect width={640} height={400} fill="#aee0f5" />
      <circle cx={92} cy={72} r={34} fill="#fff3c4" />
      <g fill="#ffffff">
        <path d="M330 70q8 -24 34 -18q18 -24 42 -6q28 -2 28 24z" />
      </g>
      <rect y={206} width={640} height={60} fill="#4f97b8" />
      <path d="M20 226q12 -8 24 0t24 0M210 240q12 -8 24 0t24 0M330 224q12 -8 24 0t24 0" fill="none" stroke="#9fd0e4" strokeWidth={4} strokeLinecap="round" />
      <path d="M170 206l8 14h54l10 -14zM204 202v-52l28 46z" fill="#ffffff" />
      <rect y={262} width={640} height={138} fill="#f0dba6" />
      <g>
        <rect x={430} y={132} width={190} height={196} fill="#ffffff" />
        <rect x={446} y={176} width={158} height={74} fill="#46507a" />
        <rect x={438} y={250} width={174} height={14} fill="#a9743f" />
        {[0, 1, 2, 3, 4].map((i) => (
          <path key={i} d={`M${420 + i * 42} 128h42v26q-21 20 -42 0z`} fill={i % 2 ? '#ffffff' : '#c94a34'} />
        ))}
        <rect x={462} y={88} width={126} height={38} rx={8} fill="#ffd25e" />
        <text x={525} y={116} textAnchor="middle" fontSize={26} fontWeight={800} fill="#83291a">
          FRITES
        </text>
      </g>
    </>
  ),
  train: () => (
    <>
      <rect width={640} height={400} fill="#e6e9ef" />
      <rect width={640} height={36} fill="#ffc917" />
      <rect x={30} y={62} width={580} height={150} rx={18} fill="#bfe3f5" />
      <clipPath id="train-window">
        <rect x={30} y={62} width={580} height={150} rx={18} />
      </clipPath>
      <g clipPath="url(#train-window)">
        <g className="passing">
          {[0, 640].map((dx) => (
            <g key={dx} transform={`translate(${dx} 0)`}>
              <rect y={160} width={641} height={60} fill="#7dbb6a" />
              <path d="M0 182H640" stroke="#5a93b4" strokeWidth={8} />
              <path d="M120 160l10 -56h20l10 56z" fill="#8a5a2b" />
              <path d="M100 72l80 60M180 72l-80 60" stroke="#ffffff" strokeWidth={6} />
              <g fill="#ffffff">
                <path d="M300 176v-14q0 -8 8 -8h26l8 -6v10l-6 4v14h-5v-10h-20v10z" />
                <path d="M430 178v-14q0 -8 8 -8h26l8 -6v10l-6 4v14h-5v-10h-20v10z" />
              </g>
              <path d="M530 160v-24M530 140q-20 0 -20 -18q0 -20 20 -20t20 20q0 18 -20 18" stroke="#3f7d4a" strokeWidth={6} fill="#3f7d4a" />
            </g>
          ))}
        </g>
      </g>
      <path d="M320 62V212" stroke="#e6e9ef" strokeWidth={16} />
      <rect x={314} y={222} width={152} height={34} rx={6} fill="#1f4fa3" />
      <text x={390} y={245} textAnchor="middle" fontSize={19} fontWeight={700} fill="#ffffff">
        Stilte · Silence
      </text>
      <rect y={330} width={640} height={70} fill="#7c879c" />
      {[60, 500].map((x) => (
        <path key={x} d={`M${x} 334V262q0 -18 18 -18h44q18 0 18 18V334z`} fill="#1f4fa3" />
      ))}
    </>
  ),
};

/** Things that stand in front of people's legs. */
const FRONT: Partial<Record<Place, () => ReactNode>> = {
  cheese: () => (
    <>
      <rect x={322} y={282} width={330} height={118} fill="#a9743f" />
      <rect x={312} y={270} width={340} height={16} rx={4} fill="#c68d52" />
      <path d="M346 270q0 -30 38 -30t38 30zM440 270v-18l52 -14v32z" fill="#ffd25e" />
      <circle cx={474} cy={258} r={4} fill="#e0a92a" />
      <path d="M560 270v-30h40v30z" fill="#d9542f" />
    </>
  ),
  cafe: () => (
    <>
      <ellipse cx={320} cy={300} rx={92} ry={17} fill="#a9743f" />
      <ellipse cx={320} cy={295} rx={92} ry={17} fill="#d9a066" />
      <path d="M320 312V392M284 394H356" stroke="#54301f" strokeWidth={11} strokeLinecap="round" />
      <ellipse cx={320} cy={292} rx={32} ry={7} fill="#ffffff" />
      <circle cx={308} cy={284} r={9} fill="#a85f1c" />
      <circle cx={326} cy={283} r={9} fill="#a85f1c" />
      <path d="M258 292v-26h20v26zM372 290v-26h20v26z" fill="#ffc94d" />
      <path d="M258 268h20v-6h-20zM372 266h20v-6h-20z" fill="#ffffff" />
    </>
  ),
};

export const Backdrop = ({ place }: { place: Place }) => <g className="backdrop">{PLACES[place]()}</g>;
export const Foreground = ({ place }: { place: Place }) => <g>{FRONT[place]?.()}</g>;

/** Falling rain, over everything. */
export function Rain() {
  return (
    <g className="rain" stroke="#eaf6fb" strokeWidth={3} strokeLinecap="round" opacity={0.75}>
      {Array.from({ length: 46 }, (_, i) => {
        const x = (i * 97) % 700;
        const y = ((i * 61) % 400) - 400;
        return <path key={i} d={`M${x} ${y}l-7 24M${x} ${y + 400}l-7 24`} />;
      })}
    </g>
  );
}
