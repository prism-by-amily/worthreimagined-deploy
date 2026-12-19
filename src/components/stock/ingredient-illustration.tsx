// Decorative food motifs; the ingredient name remains the source of identity.
export function IngredientIllustration({ name }: { name: string }) {
  const dairy = /milk|cream|yog[uh]urt|juice|oil|vinegar/i.test(name);
  const grain = /flour|rice|grain|oat|wheat|sugar|salt|pasta/i.test(name);
  const egg = /egg/i.test(name);
  const pasta = /pasta|penne|noodle|spaghetti/i.test(name);
  const salt = /salt|sugar/i.test(name);
  const poultry = !egg && /chicken|turkey|duck/i.test(name);
  const meat = /beef|pork|lamb|bacon|\bham\b|sausage|mince|steak|veal/i.test(name);
  const fish = /fish|salmon|tuna|\bcod\b|haddock|trout|mackerel|sea ?bass/i.test(name);
  const bread = /bread|loaf|loaves|\bbuns?\b|\brolls?\b|bagel|baguette|croissant|sourdough/i.test(name);
  const leaf = /spinach|lettuce|salad|kale|rocket|basil|parsley|coriander|cabbage/i.test(name);
  return <svg viewBox="0 0 140 120" fill="none" aria-hidden="true" focusable="false">
    <circle cx="70" cy="59" r="52" fill={dairy || fish ? "#e5eff0" : poultry || meat || bread || grain ? "#f3ead8" : "#e8efdf"}/>
    <ellipse cx="71" cy="105" rx="36" ry="5" fill="#244e3d" opacity=".1"/>
    <path d="m21 37 3-7m94 40 6 2m-8-46 4-5" stroke="#b4bc98" strokeWidth="2" strokeLinecap="round"/>
    {dairy ? <>
      <path d="M54 29h32v15l9 17v37a6 6 0 0 1-6 6H51a6 6 0 0 1-6-6V61l9-17V29Z" fill="#fffdf5" stroke="#315744" strokeWidth="2"/>
      <rect x="52" y="22" width="36" height="11" rx="3" fill="#315744"/>
      <path d="M46 65h48v25H46z" fill="#b8cbb1"/><path d="M62 80c1-11 12-14 18-12-1 10-10 17-18 12Z" fill="#456d49"/>
      <path d="M60 43v13" stroke="#cdd8ca" strokeWidth="3" strokeLinecap="round"/>
    </> : poultry ? <>
      <path d="M58 80 40 97" stroke="#8f6f4c" strokeWidth="13" strokeLinecap="round"/><path d="M58 80 40 97" stroke="#fffaf0" strokeWidth="9" strokeLinecap="round"/>
      <circle cx="34" cy="95" r="6.5" fill="#fffaf0" stroke="#8f6f4c" strokeWidth="2"/><circle cx="42" cy="103" r="6.5" fill="#fffaf0" stroke="#8f6f4c" strokeWidth="2"/><path d="m36 99 8-8" stroke="#fffaf0" strokeWidth="8"/>
      <path d="M103 34c15 14 12 36-3 47-13 10-34 14-44 4-10-11-5-30 6-42 12-13 30-19 41-9Z" fill="#d08e58" stroke="#8f5530" strokeWidth="2"/>
      <path d="M69 51c7-8 15-12 23-12" stroke="#f0c79d" strokeWidth="4" strokeLinecap="round"/>
    </> : meat ? <>
      <path d="M33 69c-5-20 15-38 42-37 24 1 38 14 35 31-2 12-13 13-20 20-8 9-13 18-29 17-15-1-25-15-28-31Z" fill="#fff1e2" stroke="#8f5530" strokeWidth="2"/>
      <path d="M41 68c-3-14 13-28 34-27 18 1 28 10 26 21-2 8-11 9-18 16-7 8-11 14-22 13-11-2-18-12-20-23Z" fill="#c9695a"/>
      <circle cx="60" cy="62" r="7" fill="#fff1e2" stroke="#8f5530" strokeWidth="2"/><path d="M78 53c6 0 10 2 12 5M72 78c4-2 7-5 9-8" stroke="#eab3a3" strokeWidth="3" strokeLinecap="round"/>
    </> : fish ? <>
      <path d="M24 64c14-21 45-28 68-8l19-14c-4 15-4 29 0 44L92 73c-23 20-54 12-68-9Z" fill="#9dbcc6" stroke="#3f6270" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M50 47c7 11 7 23 0 34" stroke="#3f6270" strokeWidth="2" strokeLinecap="round"/><circle cx="38" cy="60" r="3.5" fill="#22383f"/>
      <path d="M62 57c4 4 4 10 0 14m12-14c4 4 4 10 0 14" stroke="#dcebf0" strokeWidth="3" strokeLinecap="round"/>
    </> : bread ? <>
      <path d="M37 69c-14-7-12-36 33-36s47 29 33 36v28a6 6 0 0 1-6 6H43a6 6 0 0 1-6-6V69Z" fill="#dca765" stroke="#8f6230" strokeWidth="2"/>
      <path d="M45 66c-11-6-7-25 25-25s36 19 25 25v25a4 4 0 0 1-4 4H49a4 4 0 0 1-4-4V66Z" fill="#fbe6c4"/>
      <path d="m57 59 5 5m13-9 5 5M59 79l5 5m13-9 5 5" stroke="#dcb179" strokeWidth="3" strokeLinecap="round"/>
    </> : leaf ? <>
      <path d="M67 101C39 97 27 76 34 49c24 4 36 25 33 52Z" fill="#7d9f63" stroke="#315744" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M74 101c28-4 40-25 33-52-24 4-36 25-33 52Z" fill="#6c9153" stroke="#315744" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M70 103C49 79 50 45 70 24c20 21 21 55 0 79Z" fill="#8fb372" stroke="#315744" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M70 99V42m0 42 10-11M70 72 60 61" stroke="#d6e5c6" strokeWidth="2.5" strokeLinecap="round"/>
    </> : pasta ? <>
      <path d="M30 72h80c-3 24-19 33-40 33S34 96 30 72Z" fill="#fffaf0" stroke="#315744" strokeWidth="2"/>
      <ellipse cx="70" cy="72" rx="40" ry="10" fill="#ead4a3" stroke="#315744" strokeWidth="2"/>
      <g fill="#e1b565" stroke="#a47a35" strokeWidth="1.5">
        <path d="m41 65 10-22 10 5-10 22Z"/><path d="m62 70 4-27 11 2-4 27Z"/><path d="m80 68 12-23 10 6-12 23Z"/>
        <path d="m51 72 9-17 9 5-8 17Z"/>
      </g>
      <path d="M85 42c-8-9-5-18 4-23 6 9 5 18-4 23Z" fill="#60854b"/>
      <path d="M43 86c3 6 6 9 12 11" stroke="#d7dfcf" strokeWidth="3" strokeLinecap="round"/>
    </> : salt ? <>
      <rect x="44" y="34" width="53" height="70" rx="10" fill="#dfe9de" stroke="#315744" strokeWidth="2"/>
      <path d="M46 64c15-8 30 6 49-2v31a9 9 0 0 1-9 9H55a9 9 0 0 1-9-9V64Z" fill="#fffdf6"/>
      <rect x="42" y="24" width="57" height="15" rx="4" fill="#64805a" stroke="#315744" strokeWidth="2"/>
      <rect x="53" y="70" width="35" height="22" rx="4" fill="#e6dcc4"/>
      <path d="m67 77 5-3 5 3v7l-5 3-5-3v-7Z" stroke="#9b855c" strokeWidth="1.5"/>
      <path d="m34 94 3-3 3 3-3 3-3-3Zm67 9 3-3 3 3-3 3-3-3Z" fill="#fdfaf0" stroke="#c4cbbb"/>
    </> : grain ? <>
      <path d="m45 33 6-11h39l7 11-6 13 12 50a7 7 0 0 1-7 9H44a7 7 0 0 1-7-9l12-50-4-13Z" fill="#f7e6c6" stroke="#73613e" strokeWidth="2"/>
      <path d="M49 44h42M49 33h42" stroke="#b59b6a" strokeWidth="2"/>
      <rect x="49" y="56" width="43" height="34" rx="5" fill="#fffaf0"/>
      <path d="M70 83V61m0 7c-10 0-11-7-11-7 10-1 11 7 11 7Zm0 7c10 0 12-8 12-8-10-1-12 8-12 8Zm0 5c-10 0-12-8-12-8 10-1 12 8 12 8Z" stroke="#597345" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </> : egg ? <>
      <path d="M80 76c0 19-13 29-29 29S25 95 25 78c0-18 16-44 27-44 12 0 28 25 28 42Z" fill="#e3ba8c" stroke="#937052" strokeWidth="2"/>
      <path d="M112 77c0 19-13 28-28 28S57 96 57 79c0-18 16-44 28-44s27 25 27 42Z" fill="#fff7e7" stroke="#b6a58c" strokeWidth="2"/>
      <path d="M73 66c2-7 5-12 9-16" stroke="white" strokeWidth="4" strokeLinecap="round"/>
    </> : <>
      <path d="M69 66c-18-22-38-17-38 2 0 17 16 35 36 35 20 0 39-17 39-35 0-18-20-24-37-2Z" fill="#cd7654" stroke="#9e583f" strokeWidth="2"/>
      <path d="m68 69 1-26m0 15c-19 0-25-14-24-25 19-1 29 12 24 25Zm2-8c-1-20 12-29 27-27 1 18-12 29-27 27Z" fill="#5c7b4d" stroke="#315744" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M42 76c1 7 4 11 8 14" stroke="#edb194" strokeWidth="3" strokeLinecap="round"/>
    </>}
  </svg>;
}
