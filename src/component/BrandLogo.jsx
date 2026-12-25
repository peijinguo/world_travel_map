import { useId } from "react";

// The site logo: a folded map with a route across it, from a start dot to a
// location pin. On load the map unfolds, the route draws itself and the two
// ends drop in; after that they take turns to hop now and then, and hovering
// the brand makes them both hop. The animation is in _custom.scss (.brand-logo).

const INK = "#1f3a5a";

// A map pin whose tip is at 0,0.
const PIN = "M0 0C-1.2-3.4-6-6.6-6-11.4a6 6 0 0 1 12 0C6-6.6 1.2-3.4 0 0z";

const ROUTE = "M10 31c4-12 14 3 20-7s6-6 7-7";

function BrandLogo() {
  const maskId = useId();
  return (
    <svg className="brand-logo" viewBox="0 0 48 48" aria-hidden="true">
      <g className="brand-logo-map">
        <path
          fill="#fff"
          stroke={INK}
          strokeWidth="2.6"
          strokeLinejoin="round"
          d="M4 12 16 8l16 4 12-4v28l-12 4-16-4-12 4z"
        />
        <g fill="#93c07f">
          <path d="M9 20c2-3 6-4 9-3 3 0 4 2 3 4s-4 2-5 4c0 3-2 6-5 5-2-1-1-4-2-6s-1-3 0-4z" />
          <path d="M25 17c3-2 8-2 11 0 2 1 3 3 1 4-2 0-3 1-3 3s-2 4-4 5c-2 1-3-1-3-3s-3-2-3-4 0-4 1-5z" />
          <path d="M33 32c1-1 3-1 4 0s0 3-2 3-3-2-2-3z" />
        </g>
        <path fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" d="M16 8v28M32 12v28" />
      </g>
      {/* The dashes are uncovered from the start by a line drawn over them. */}
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
        <path className="brand-logo-route" fill="none" stroke="#fff" strokeWidth="6" pathLength="1" d={ROUTE} />
      </mask>
      <path
        mask={`url(#${maskId})`}
        fill="none"
        stroke="#e9776b"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeDasharray="3.5 4"
        d={ROUTE}
      />
      <g className="brand-logo-pin is-yellow">
        <circle fill="#efc24f" stroke={INK} strokeWidth="2" cx="10" cy="31" r="3" />
      </g>
      <g transform="translate(37 18) scale(.85)">
        <g className="brand-logo-pin is-red">
          <path fill="#e9776b" stroke={INK} strokeWidth="2.8" strokeLinejoin="round" d={PIN} />
          <circle fill="#fff" cx="0" cy="-11.4" r="2.4" />
        </g>
      </g>
    </svg>
  );
}

export default BrandLogo;
