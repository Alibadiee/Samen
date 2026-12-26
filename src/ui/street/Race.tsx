import { useState } from 'react';
import { House, isWinter, Rider, riderLook, Scene, Tree } from './Scene';

/** A game as a ride along the canal: each right step brings a rider closer to the lit house. */
export function Race({ riders }: { riders: { name: string; done: number; of: number }[] }) {
  const [now] = useState(() => new Date());
  const winter = isWinter(now);
  const home = { unitId: 'home', number: 1, lit: 7, lessons: 7, lantern: true, flowers: true, skipped: false, current: false, built: true };
  return (
    <div className="race">
      <Scene
        width={1000}
        height={250}
        align="xMidYMax meet"
        now={now}
        front={riders.map((r, k) => (
          <g key={r.name + k} className="racer" style={{ transform: `translate(${50 + (r.of ? r.done / r.of : 0) * 690 + k * 14}px, ${k * 12}px)` }}>
            <Rider x={0} y={176} look={riderLook(r.name, k === 1)} scale={0.85} />
          </g>
        ))}
      >
        <Tree x={180} y={170} winter={winter} scale={0.7} />
        <Tree x={430} y={170} winter={winter} scale={0.8} />
        <Tree x={680} y={170} winter={winter} scale={0.7} />
        <House h={home} x={850} base={170} w={84} snow={winter} />
      </Scene>
      <div className="between small">
        {riders.map((r, k) => (
          <span key={k}>
            {r.name}: {r.done} right
          </span>
        ))}
      </div>
    </div>
  );
}
