const NAVY = "#123653";
const RED = "#b8433a";

// The passport's button on the globe home page: one frame of film holding a
// mountain view, for the travels it keeps.
function PassportIcon() {
  return (
    <svg className="menu-toggle-stamp" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke={NAVY} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="7" width="38" height="34" rx="4" />
      {/* Sprocket holes. */}
      <path d="M12 12h.1M20 12h.1M28 12h.1M36 12h.1M12 36h.1M20 36h.1M28 36h.1M36 36h.1" />
      <path d="M11 31 20 20l6 7 4-4 7 8z" fill={RED} stroke={RED} strokeWidth="2" />
    </svg>
  );
}

export default PassportIcon;
