// Shared by the slide drawings (slide-art.js, slide-scenes.js, slide-figures.js).
export const INK = '#1d2b33';
export const TEAL = '#0f6b6a';
export const svg = (w, h, inner) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${inner}</svg>`;
export const text = (x, y, t, { size = 20, fill = INK, anchor = 'middle', weight = 600 } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}">${t}</text>`;
export const glow = (x, y, r, colour) =>
  `<g class="blink"><circle cx="${x}" cy="${y}" r="${r * 2.6}" fill="${colour}" opacity=".16"/><circle cx="${x}" cy="${y}" r="${r * 1.7}" fill="${colour}" opacity=".28"/><circle cx="${x}" cy="${y}" r="${r}" fill="${colour}"/></g>`;
