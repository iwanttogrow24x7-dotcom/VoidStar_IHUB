/**
 * A segmented progress ring: one partition per unit of work, not a smooth arc.
 *
 * The partitions are the point — 5 of 10 rooms reads as five filled wedges you
 * can count, and each wedge is a specific room or a specific person rather than
 * an anonymous slice of a percentage. Segments are drawn in roster order, so
 * the same position always means the same entity across every chart on the page.
 */

const TAU = Math.PI * 2;

const point = (cx, cy, r, angle) => [
  cx + r * Math.cos(angle - Math.PI / 2),
  cy + r * Math.sin(angle - Math.PI / 2),
];

/** One wedge of the ring, from a0 to a1 radians, between radii r and R. */
function wedge(cx, cy, r, R, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = point(cx, cy, R, a0);
  const [x1, y1] = point(cx, cy, R, a1);
  const [x2, y2] = point(cx, cy, r, a1);
  const [x3, y3] = point(cx, cy, r, a0);
  return `M${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1} L${x2} ${y2} A${r} ${r} 0 ${large} 0 ${x3} ${y3} Z`;
}

/**
 * @param segments  [{ key, label, state: 'done' | 'active' | 'pending', weight? }]
 *                  weight defaults to 1, so the common case is N equal
 *                  partitions. A weighted segment stands in for a run of units
 *                  that are too numerous to draw individually.
 * @param size      outer diameter in px
 */
export function Donut({ segments, size = 132, thickness = 14, children }) {
  const drawn = segments.filter((s) => (s.weight ?? 1) > 0);
  const n = drawn.length;
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 - 1;
  const r = R - thickness;

  const total = drawn.reduce((sum, s) => sum + (s.weight ?? 1), 0);

  // Gaps make the partitions countable, but they have to shrink as the count
  // grows or a large roster turns the ring into dashes.
  const gap = n <= 1 ? 0 : Math.min(0.05, (TAU / n) * 0.18);

  let angle = 0;
  const arcs = drawn.map((seg) => {
    const span = (TAU * (seg.weight ?? 1)) / total;
    const arc = { seg, a0: angle, a1: angle + span };
    angle += span;
    return arc;
  });

  return (
    <svg
      className="donut"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
    >
      {n === 0 && (
        <circle cx={cx} cy={cy} r={(R + r) / 2} fill="none"
          strokeWidth={thickness} className="seg-pending-stroke" />
      )}
      {arcs.map(({ seg, a0, a1 }) => (
        <path
          key={seg.key}
          className={`seg seg-${seg.state}`}
          d={wedge(cx, cy, r, R, a0 + gap / 2, a1 - gap / 2)}
        >
          <title>{seg.label}</title>
        </path>
      ))}
      {children && (
        <foreignObject x="0" y="0" width={size} height={size}>
          <div className="donut-center" style={{ height: size }}>{children}</div>
        </foreignObject>
      )}
    </svg>
  );
}

/** Ring + the numbers that make it readable without relying on colour. */
export function DonutCard({ title, subtitle, segments, size }) {
  const weight = (s) => s.weight ?? 1;
  const done = segments.filter((s) => s.state === 'done').reduce((n, s) => n + weight(s), 0);
  const total = segments.reduce((n, s) => n + weight(s), 0);
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="donut-card">
      <Donut segments={segments} size={size}>
        <span className="donut-pct num">{pct}%</span>
        <span className="donut-frac num">{done}/{total}</span>
      </Donut>
      <div className="donut-label">
        <span className="donut-title">{title}</span>
        {subtitle && <span className="donut-sub">{subtitle}</span>}
      </div>
    </div>
  );
}
