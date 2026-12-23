import './HeroGlobe.css';

/** Decorative, lightweight SVG globe for the homepage hero. */
export default function HeroGlobe() {
  return (
    <div className="frpd-globe" aria-label="FRPD global research network">
      <div className="frpd-globe-halo" />
      <svg className="frpd-globe-svg" viewBox="0 0 240 240" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="frpdEarthOcean" cx="34%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#56c7f2" />
            <stop offset="48%" stopColor="#1264ad" />
            <stop offset="100%" stopColor="#071c45" />
          </radialGradient>
          <radialGradient id="frpdEarthShade" cx="30%" cy="25%" r="78%">
            <stop offset="48%" stopColor="#001b3d" stopOpacity="0" />
            <stop offset="100%" stopColor="#001027" stopOpacity=".72" />
          </radialGradient>
          <linearGradient id="frpdLand" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#b8e7d0" />
            <stop offset="100%" stopColor="#4d9f88" />
          </linearGradient>
          <clipPath id="frpdGlobeClip"><circle cx="120" cy="120" r="91" /></clipPath>
          <filter id="frpdPakistanGlow" x="-250%" y="-250%" width="600%" height="600%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <circle cx="120" cy="120" r="96" fill="#3ab9f0" opacity=".12" />
        <circle cx="120" cy="120" r="91" fill="url(#frpdEarthOcean)" stroke="#a9e8ff" strokeOpacity=".65" strokeWidth="1.4" />
        <g clipPath="url(#frpdGlobeClip)">
          <g className="frpd-globe-map">
            {/* Simplified continent silhouettes, intentionally stylized. */}
            <path className="frpd-globe-land" d="M39 67 48 52 67 45 79 50 86 62 80 73 67 77 61 91 48 91 43 81Z" />
            <path className="frpd-globe-land" d="M76 96 91 91 105 101 108 118 99 135 94 157 83 169 76 151 80 132 70 115Z" />
            <path className="frpd-globe-land" d="M107 54 119 46 137 48 146 58 161 58 171 69 165 81 150 84 145 96 133 100 124 88 111 84 103 70Z" />
            <path className="frpd-globe-land" d="M132 101 147 91 162 96 174 109 171 127 159 135 151 151 139 145 135 128 125 117Z" />
            <path className="frpd-globe-land" d="M169 151 185 147 195 157 188 170 173 171 164 162Z" />
            <path className="frpd-globe-land" d="M185 77 195 73 203 82 197 91 187 89Z" />
            {/* Subtle latitude and longitude lines */}
            <ellipse cx="120" cy="120" rx="88" ry="31" fill="none" stroke="#bceaff" strokeOpacity=".25" strokeWidth=".8" />
            <ellipse cx="120" cy="120" rx="88" ry="61" fill="none" stroke="#bceaff" strokeOpacity=".2" strokeWidth=".8" />
            <ellipse cx="120" cy="120" rx="39" ry="89" fill="none" stroke="#bceaff" strokeOpacity=".22" strokeWidth=".8" />
            <ellipse cx="120" cy="120" rx="70" ry="89" fill="none" stroke="#bceaff" strokeOpacity=".18" strokeWidth=".8" />
            {/* International research routes */}
            <path d="M67 91 Q113 39 151 103 Q177 137 191 108" fill="none" stroke="#e4f8ff" strokeOpacity=".72" strokeWidth="1.1" strokeDasharray="3 4" />
            <path d="M89 151 Q124 113 151 103 Q174 83 190 93" fill="none" stroke="#f7b65b" strokeOpacity=".8" strokeWidth="1" />
            <circle cx="67" cy="91" r="2.8" fill="#e9fbff" />
            <circle cx="191" cy="108" r="2.8" fill="#e9fbff" />
            <circle cx="89" cy="151" r="2.5" fill="#e9fbff" />
            {/* Pakistan marker: warm highlight near South Asia */}
            <circle cx="151" cy="103" r="8" fill="#ffbd59" opacity=".25" filter="url(#frpdPakistanGlow)" />
            <circle cx="151" cy="103" r="4.2" fill="#ffc45e" stroke="#fff5d8" strokeWidth="1.2" />
          </g>
          <circle cx="120" cy="120" r="91" fill="url(#frpdEarthShade)" />
          <path d="M50 67 Q80 30 126 31" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="5" strokeLinecap="round" />
        </g>
        <circle cx="120" cy="120" r="91" fill="none" stroke="#c7f1ff" strokeOpacity=".55" strokeWidth="1" />
      </svg>
      <span className="frpd-globe-orbit frpd-globe-orbit-one" />
      <span className="frpd-globe-orbit frpd-globe-orbit-two" />
      <span className="frpd-globe-caption"><i /> GLOBAL RESEARCH NETWORK</span>
    </div>
  );
}
