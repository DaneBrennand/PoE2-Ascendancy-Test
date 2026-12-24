// (24 Dec 13:03) the phone build: a touch-first device (Android / iPhone / iPad, a coarse pointer, no fine one) or
// ?mobile runs the mobile profile - lighter rendering (main.js), halved textures (texload.js) and the touch controls
// (touch.js). ?desktop forces the PC profile on any device.
const q = new URLSearchParams(location.search);
const touchFirst = (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches)
  || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
export const MOBILE = !q.has('desktop') && (q.has('mobile') || touchFirst);
