const INK = "#283033";

// The passport's button on the globe home page: a perforated stamp holding
// the world and a plane, for every country the passport covers.
function PassportIcon() {
  return (
    <svg className="menu-toggle-stamp" viewBox="0 0 48 48" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
      <path
        fill="#fffdf6"
        stroke={INK}
        strokeWidth="1.8"
        d="M6 6q3 3 6 0t6 0 6 0 6 0 6 0 6 0q-3 3 0 6t0 6 0 6 0 6 0 6 0 6q-3-3-6 0t-6 0-6 0-6 0-6 0-6 0q3-3 0-6t0-6 0-6 0-6 0-6 0-6z"
      />
      <rect x="10" y="10" width="28" height="28" rx="3" fill="#f6dfa4" />
      <circle cx="23" cy="26" r="10.5" fill="#78b4d4" stroke={INK} strokeWidth="2" />
      <path
        fill="#5f9a50"
        d="M15.1 20.75q5.25 -5.25 9.45 -2.1q1.05 5.25 -3.15 6.3q-1.05 5.25 -4.2 3.15zM24.6 27.05q6.3 -2.1 7.35 1.6q-1.05 5.8 -4.7 6.8q-3.2 -3.2 -2.65 -8.4z"
      />
      <path
        transform="translate(33 15) rotate(45) scale(.7)"
        fill="#fff"
        stroke={INK}
        strokeWidth="1.7"
        d="M0-9c1.3 0 2 1.2 2 3v3.5l7 4.5v2.5L2 2.3v4.2l2.5 2V10L0 9l-4.5 1V8.5l2.5-2V2.3l-7 2.2V2l7-4.5V-6c0-1.8.7-3 2-3z"
      />
    </svg>
  );
}

export default PassportIcon;
