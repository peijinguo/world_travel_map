const NAVY = "#123653";

// The passport's button on the globe home page: a roll of film with its strip
// pulled out, for the travels it keeps.
function PassportIcon() {
  return (
    <svg className="menu-toggle-stamp" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke={NAVY} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      {/* The canister and the spool on top of it. */}
      <path d="M12 12V7h8v5" />
      <rect x="7" y="12" width="18" height="30" rx="4" />
      <path d="M7 20h18M7 34h18" stroke="#b8433a" />
      {/* The strip, with its sprocket holes. */}
      <path d="M25 18h18v18H25" />
      <path d="M31 23h.1M37 23h.1M31 31h.1M37 31h.1" strokeWidth="3.6" />
    </svg>
  );
}

export default PassportIcon;
