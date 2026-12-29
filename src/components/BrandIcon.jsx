function detectBrand(name = '', category = '') {
  const s = String(name).toLowerCase();
  if (s.includes('gopay')) return 'gopay';
  if (s.includes('spay') || s.includes('shopee')) return 'spay';
  if (s.includes('kredivo')) return 'kredivo';
  if (s.includes('tiktok')) return 'tiktok';
  if (s.includes('ukt') || s.includes('kuliah') || s.includes('kampus')) return 'ukt';
  if (s.includes('wifi') || s.includes('internet')) return 'wifi';
  if (s.includes('claude') || s.includes('agy') || /\bai\b/.test(s)) return 'ai';
  if (s.includes('gym') || s.includes('fitness')) return 'gym';
  if (s.includes('bensin') || s.includes('bbm')) return 'fuel';
  if (s.includes('ayam') || s.includes('makan') || s.includes('protein')) return 'food';
  if (s.includes('oli') || s.includes('servis') || s.includes('motor')) return 'motor';
  if (s.includes('laundry') || s.includes('cuci')) return 'laundry';
  if (s.includes('darurat') || s.includes('jajan')) return 'emergency';
  if (s.includes('adryan') || s.includes('teman') || s.includes('pinjaman')) return 'person';
  if (category === 'Utang & Cicilan') return 'debt';
  if (category === 'Rutin Wajib') return 'rutin';
  if (category === 'Biaya Hidup') return 'living';
  return 'other';
}

const BRAND_STYLE = {
  gopay: { bg: 'linear-gradient(135deg, #00AED6, #00AA5B)', color: '#ffffff' },
  spay: { bg: 'linear-gradient(135deg, #FF6533, #EE4D2D)', color: '#ffffff' },
  kredivo: { bg: 'linear-gradient(135deg, #1EB2F0, #0B78C2)', color: '#ffffff' },
  tiktok: { bg: '#111317', color: '#ffffff', border: '1px solid rgba(255,255,255,0.16)' },
  ukt: { bg: 'rgba(245, 158, 11, 0.18)', color: '#fbbf24' },
  wifi: { bg: 'rgba(20, 184, 166, 0.18)', color: '#2dd4bf' },
  ai: { bg: 'rgba(167, 139, 250, 0.18)', color: '#c4b5fd' },
  gym: { bg: 'rgba(16, 185, 129, 0.18)', color: '#34d399' },
  fuel: { bg: 'rgba(245, 158, 11, 0.18)', color: '#fbbf24' },
  food: { bg: 'rgba(34, 197, 94, 0.18)', color: '#4ade80' },
  motor: { bg: 'rgba(251, 146, 60, 0.18)', color: '#fb923c' },
  laundry: { bg: 'rgba(56, 189, 248, 0.18)', color: '#38bdf8' },
  emergency: { bg: 'rgba(244, 63, 94, 0.18)', color: '#fb7185' },
  person: { bg: 'rgba(139, 92, 246, 0.18)', color: '#a78bfa' },
  debt: { bg: 'rgba(248, 113, 113, 0.16)', color: '#f87171' },
  rutin: { bg: 'rgba(245, 158, 11, 0.16)', color: '#fbbf24' },
  living: { bg: 'rgba(52, 211, 153, 0.16)', color: '#34d399' },
  other: { bg: 'rgba(148, 163, 184, 0.16)', color: '#cbd5e1' }
};

function BrandGlyph({ kind, iconSize }) {
  const strokeProps = {
    width: iconSize,
    height: iconSize,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round'
  };

  switch (kind) {
    case 'gopay':
      return (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <rect x="3" y="6" width="18" height="12" rx="3.5" stroke="#fff" strokeWidth="2.1" />
          <circle cx="15.5" cy="12" r="2.2" fill="#fff" />
          <path d="M7 10.2h4" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'spay':
      return (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <path d="M6 8h12l-1 11.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5L6 8z" stroke="#fff" strokeWidth="2" />
          <path d="M9 8V6.5a3 3 0 0 1 6 0V8" stroke="#fff" strokeWidth="2" />
          <path d="M14.2 12.2c-.4-.6-1.2-.9-2.2-.9-1.2 0-2 .6-2 1.4 0 .9.8 1.2 2.1 1.5 1.3.3 2.1.7 2.1 1.6 0 1-.9 1.6-2.2 1.6-1.1 0-1.9-.4-2.3-1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'kredivo':
      return (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <path d="M7 5v14M16.5 5L9.5 12l7 7" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <path d="M14.8 4.5v9.8a3.8 3.8 0 1 1-2.8-3.6" stroke="#25F4EE" strokeWidth="2.2" strokeLinecap="round" transform="translate(-0.7 -0.4)" />
          <path d="M14.8 4.5c.8 2 2.4 3.4 4.4 3.7" stroke="#FE2C55" strokeWidth="2.2" strokeLinecap="round" transform="translate(0.6 0.4)" />
          <path d="M14.8 4.5v9.8a3.8 3.8 0 1 1-2.8-3.6M14.8 4.5c.8 2 2.4 3.4 4.4 3.7" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'ukt':
      return (
        <svg {...strokeProps}>
          <path d="M2 10l10-5 10 5-10 5-10-5z" />
          <path d="M6 12v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5" />
        </svg>
      );
    case 'wifi':
      return (
        <svg {...strokeProps}>
          <path d="M5 12.5a10 10 0 0 1 14 0" />
          <path d="M8.5 16a5 5 0 0 1 7 0" />
          <circle cx="12" cy="19" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'ai':
      return (
        <svg {...strokeProps}>
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
          <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
        </svg>
      );
    case 'gym':
      return (
        <svg {...strokeProps}>
          <path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12" />
        </svg>
      );
    case 'fuel':
      return (
        <svg {...strokeProps}>
          <path d="M4 20V6a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v14" />
          <path d="M3 20h13M7 8h5v4H7zM15 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0v-6l-2-2" />
        </svg>
      );
    case 'food':
      return (
        <svg {...strokeProps}>
          <path d="M7 3v7a2 2 0 0 1-2 2v9M5 3v4M9 3v4M16 3v18M16 3c2.2 0 3.5 2 3.5 5s-1.3 4.5-3.5 4.5" />
        </svg>
      );
    case 'motor':
      return (
        <svg {...strokeProps}>
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3-3a5 5 0 0 1-6.9 6.9l-6.6 6.6a2 2 0 0 1-2.8-2.8l6.6-6.6a5 5 0 0 1 6.9-6.9l-3.2 2.8z" />
        </svg>
      );
    case 'laundry':
      return (
        <svg {...strokeProps}>
          <rect x="4" y="3" width="16" height="18" rx="2.5" />
          <circle cx="12" cy="13.5" r="4" />
          <path d="M8 7h.01M11 7h.01" />
        </svg>
      );
    case 'person':
      return (
        <svg {...strokeProps}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20a7 7 0 0 1 14 0" />
        </svg>
      );
    default:
      return (
        <svg {...strokeProps}>
          <rect x="3" y="6" width="18" height="12" rx="2.5" />
          <path d="M3 10h18" />
        </svg>
      );
  }
}

export const ICON_OPTIONS = [
  { id: '', label: 'Auto' },
  { id: 'gopay', label: 'GoPay' },
  { id: 'spay', label: 'SPay' },
  { id: 'kredivo', label: 'Kredivo' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'person', label: 'Teman' },
  { id: 'ukt', label: 'Kuliah' },
  { id: 'wifi', label: 'WiFi' },
  { id: 'ai', label: 'AI' },
  { id: 'gym', label: 'Gym' },
  { id: 'fuel', label: 'Bensin' },
  { id: 'food', label: 'Makan' },
  { id: 'motor', label: 'Motor' },
  { id: 'laundry', label: 'Laundry' },
  { id: 'emergency', label: 'Darurat' },
  { id: 'debt', label: 'Tagihan' }
];

export function BrandIcon({ name, category, icon = '', size = 30 }) {
  const kind = icon && BRAND_STYLE[icon] ? icon : detectBrand(name, category);
  const st = BRAND_STYLE[kind] || BRAND_STYLE.other;
  const iconSize = Math.round(size * 0.56);
  return (
    <span
      class="brand-badge"
      style={`width:${size}px;height:${size}px;background:${st.bg};color:${st.color};${st.border ? `border:${st.border}` : ''}`}
      aria-hidden="true"
    >
      <BrandGlyph kind={kind} iconSize={iconSize} />
    </span>
  );
}

export function IconPicker({ value = '', onChange, name = '', category = '' }) {
  return (
    <div class="field">
      <label>Ikon</label>
      <div class="icon-picker-grid">
        {ICON_OPTIONS.map((opt) => {
          const active = (value || '') === opt.id;
          return (
            <button
              key={opt.id || 'auto'}
              type="button"
              class={`icon-pick-btn ${active ? 'active' : ''}`}
              onClick={() => onChange(opt.id)}
              title={opt.label}
            >
              <BrandIcon name={name} category={category} icon={opt.id} size={24} />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
