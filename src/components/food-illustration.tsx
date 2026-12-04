export function FoodIllustration() {
  return (
    <svg viewBox="0 0 520 520" fill="none" aria-hidden="true" className="home-illustration">
      <circle cx="260" cy="260" r="218" stroke="#cad0b8" strokeWidth="1" />
      <circle cx="260" cy="260" r="187" stroke="#d8ddca" strokeWidth="1" strokeDasharray="2 8" />
      <path d="M280 420C255 350 243 271 280 158" stroke="#244e3d" strokeWidth="3" strokeLinecap="round" />
      <path d="M260 318C181 328 117 279 123 217C196 207 252 250 260 318Z" fill="#456d49" />
      <path d="M257 292C206 264 171 247 143 233" stroke="#ced4a6" strokeWidth="1.5" />
      <path d="M260 254C266 178 322 122 386 138C381 213 331 252 260 254Z" fill="#204f3b" />
      <path d="M271 237L365 157" stroke="#a4bb8b" strokeWidth="1.5" />
      <path d="M273 190C216 167 195 115 219 77C274 95 295 139 273 190Z" fill="#7c935c" />
      <path d="M274 185L228 98" stroke="#d8dfb1" strokeWidth="1.5" />
      <path d="M270 371C299 299 357 278 407 307C380 374 328 397 270 371Z" fill="#a0ad72" />
      <path d="M283 365L387 318" stroke="#eef0d1" strokeWidth="1.5" />
      <circle cx="152" cy="372" r="59" fill="#ce734d" />
      <circle cx="152" cy="372" r="46" stroke="#f4c4a2" strokeWidth="1.5" />
      <circle cx="152" cy="372" r="5" fill="#f4c4a2" />
      {[0, 60, 120, 180, 240, 300].map((angle) => <path key={angle} d="M152 362L152 333" stroke="#f4c4a2" strokeWidth="1.5" strokeLinecap="round" transform={`rotate(${angle} 152 372)`} />)}
      <ellipse cx="383" cy="238" rx="9" ry="15" transform="rotate(30 383 238)" fill="#bca777" />
      <ellipse cx="400" cy="260" rx="6" ry="10" transform="rotate(-25 400 260)" fill="#bca777" />
      <circle cx="117" cy="159" r="5" fill="#bca777" />
      <circle cx="336" cy="423" r="4" fill="#bca777" />
    </svg>
  );
}

