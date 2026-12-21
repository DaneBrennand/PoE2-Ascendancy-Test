// Filigree divider (SVG): a hairline that fades out to both sides, a heavier inner rule, and a mirrored centrepiece of
// scrolls around a spearhead finial - the menu-screen ornament style. Pure vector, crisp at any size.
let uid = 0;
export function ornament({ w = 600, h = 40, color = '#cfc6d8', glow = null, wide = false } = {}) {
  const id = 'orn' + (uid++); const cx = w / 2, cy = h / 2;
  // one side of the centrepiece (right half), mirrored for the left
  const half = `
    <path d="M${cx + 6} ${cy} C ${cx + 16} ${cy - 12}, ${cx + 34} ${cy - 12}, ${cx + 40} ${cy - 3} C ${cx + 44} ${cy + 4}, ${cx + 36} ${cy + 9}, ${cx + 30} ${cy + 4}
             C ${cx + 26} ${cy + 1}, ${cx + 29} ${cy - 4}, ${cx + 33} ${cy - 2}" fill="none" stroke="${color}" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M${cx + 8} ${cy + 3} C ${cx + 20} ${cy + 13}, ${cx + 44} ${cy + 12}, ${cx + 58} ${cy + 2} C ${cx + 64} ${cy - 2}, ${cx + 72} ${cy - 1}, ${cx + 78} ${cy + 1}"
          fill="none" stroke="${color}" stroke-width="1.05" stroke-linecap="round" opacity=".85"/>
    <path d="M${cx + 46} ${cy - 1} C ${cx + 54} ${cy - 9}, ${cx + 66} ${cy - 9}, ${cx + 70} ${cy - 3}" fill="none" stroke="${color}" stroke-width=".9" opacity=".75"/>
    <circle cx="${cx + 86}" cy="${cy + 1}" r="1.6" fill="${color}" opacity=".8"/>`;
  const rule = wide ? `
    <rect x="0" y="${cy + 0.4}" width="${w}" height="1.2" fill="url(#${id}f)"/>
    <rect x="${cx - w * 0.22}" y="${cy}" width="${w * 0.44}" height="2" fill="url(#${id}g)"/>` : `
    <rect x="0" y="${cy + 0.5}" width="${w}" height="1" fill="url(#${id}f)"/>`;   // rects, not lines: a gradient on a zero-height line's bbox renders nothing
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="${id}f" x1="0" x2="1"><stop offset="0" stop-color="${color}" stop-opacity="0"/><stop offset=".25" stop-color="${color}" stop-opacity=".55"/><stop offset=".5" stop-color="${color}" stop-opacity=".9"/><stop offset=".75" stop-color="${color}" stop-opacity=".55"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>
      <linearGradient id="${id}g" x1="0" x2="1"><stop offset="0" stop-color="${glow || color}" stop-opacity="0"/><stop offset=".5" stop-color="${glow || color}" stop-opacity=".95"/><stop offset="1" stop-color="${glow || color}" stop-opacity="0"/></linearGradient>
      ${glow ? `<filter id="${id}b" x="-50%" y="-400%" width="200%" height="900%"><feGaussianBlur stdDeviation="9"/></filter>` : ''}
    </defs>
    ${glow ? `<rect x="${cx - w * 0.2}" y="${cy - 1}" width="${w * 0.4}" height="4" fill="${glow}" opacity=".55" filter="url(#${id}b)"/>` : ''}
    ${rule}
    <rect x="${cx - 0.5}" y="0" width="1" height="${h}" fill="none"/>
    <g>${half}</g><g transform="translate(${2 * cx} 0) scale(-1 1)">${half}</g>
    <path d="M${cx} ${cy - 17} L ${cx + 3.2} ${cy - 3} L ${cx} ${cy + 1} L ${cx - 3.2} ${cy - 3} Z" fill="${color}"/>
    <path d="M${cx} ${cy + 3} L ${cx + 2.4} ${cy + 9} L ${cx} ${cy + 16} L ${cx - 2.4} ${cy + 9} Z" fill="${color}" opacity=".85"/>
    <circle cx="${cx}" cy="${cy - 20}" r="1.4" fill="${color}"/>
  </svg>`;
}
