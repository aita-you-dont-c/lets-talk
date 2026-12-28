/*
 * The Sartha curl: one line that unwinds into a letter.
 * curlPath('kn', 0) is the curl at rest, curlPath('kn', 1) the letter. The path is centred on 0,0 and
 * about 100 units tall. `turn` rotates the curl in degrees (a listener's curl uses 120).
 * Browser only: it measures the letters with SVG.
 */

export type CurlScript = 'en' | 'hi' | 'mr' | 'kn' | 'ta' | 'te' | 'ml' | 'bn' | 'or' | 'gu' | 'pa';

type Point = [number, number];
type Step = [angle: number, length: number];

/** Centre lines, hand drawn: s or sa in each script. */
const LETTERS: Record<Exclude<CurlScript, 'mr'>, string[]> = {
  en: ['M205 88C196 52 165 37 122 37C75 37 47 62 47 95C47 130 75 140 122 151C175 163 206 178 206 212C206 250 172 272 122 272C75 272 45 250 37 206'],
  hi: ['M333 33H567','M425 33V112C425 135 408 143 388 143L364 143L434 238','M425 122C435 140 490 142 520 138','M520 33V240'],
  kn: ['M625 92H775C800 92 812 81 812 60C812 38 804 23 790 14','M712 148h.5','M776 146C800 160 812 190 812 222C812 268 795 292 766 292C735 292 722 270 700 235C683 208 675 202 660 202C638 202 626 220 626 244C626 266 634 282 645 294'],
  ta: ['M1122 36H990V111','M1122 111H1000C960 111 938 130 938 160C938 195 962 213 1000 213C1042 213 1065 190 1065 150V36'],
  te: ['M1251 60L1286 93Q1295 101 1304 93L1367 29','M1366 100C1415 112 1438 152 1438 192C1438 242 1418 274 1387 274C1355 274 1342 252 1322 222C1303 194 1298 183 1278 183C1250 183 1236 205 1236 230C1236 252 1243 266 1252 275'],
  ml: ['M57 466C38 450 27 430 27 405C27 370 45 347 72 347C98 347 117 365 117 392V468','M117 392C117 365 132 347 158 347C182 347 192 365 192 395V425C192 455 205 470 228 470C258 470 273 445 273 412C273 385 262 362 243 346'],
  bn: ['M333 355H567','M377 355C382 378 392 388 405 402C425 425 431 440 431 468C431 495 412 510 386 510C368 510 354 502 346 488','M431 470C450 465 460 441 486 441C500 441 510 444 519 449','M519 355V562'],
  or: ['M681 520C655 505 639 480 639 445C639 390 675 357 730 357C775 357 800 378 825 396','M825 352V592L672 552C676 540 680 530 690 517L738 476'],
  gu: ['M954 378C964 371 975 370 990 370C1035 370 1051 385 1051 420V452C1030 462 1005 464 975 464H944','M973 464V490C973 530 990 548 1025 548C1045 548 1060 543 1070 533','M1051 452C1075 464 1110 467 1150 462','M1150 355V562'],
  pa: ['M1238 357H1458','M1284 357C1292 390 1302 420 1302 468L1274 508','M1302 468H1427','M1427 357V556'],
};

const TAU = Math.PI * 2;
const NS = 'http://www.w3.org/2000/svg';
const cache = new Map<CurlScript, { sizes: number[]; from: Step[]; to: Step[] }>();
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function bounds(points: Point[]) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { x: Math.min(...xs), x2: Math.max(...xs), y: Math.min(...ys), y2: Math.max(...ys) };
}

function centre(points: Point[]): Point[] {
  const { x, x2, y, y2 } = bounds(points);
  const k = Math.min(1, 100 / Math.max(x2 - x, y2 - y));
  return points.map((p) => [(p[0] - (x + x2) / 2) * k, (p[1] - (y + y2) / 2) * k]);
}

function restingCurl(count: number): Point[] {
  return centre(
    Array.from({ length: count }, (_, i): Point => {
      const u = i / (count - 1);
      const r = 56 - 47 * u;
      const a = u * 7.07 - 1.1;
      return [r * Math.cos(a), r * Math.sin(a)];
    })
  );
}

function toSteps(points: Point[]): Step[] {
  let previous = 0;
  return points.slice(1).map((p, i) => {
    const x = p[0] - points[i][0];
    const y = p[1] - points[i][1];
    let angle = Math.atan2(y, x);
    if (i) angle += Math.round((previous - angle) / TAU) * TAU;
    previous = angle;
    return [angle, Math.hypot(x, y)];
  });
}

function letter(script: CurlScript) {
  const known = cache.get(script);
  if (known) return known;
  const paths = LETTERS[script === 'mr' ? 'hi' : script].map((d) => {
    const el = document.createElementNS(NS, 'path');
    el.setAttribute('d', d);
    return el;
  });
  const lengths = paths.map((el) => el.getTotalLength());
  const total = lengths.reduce((a, b) => a + b, 0);
  const strokes = paths.map((el, i) => {
    const n = Math.max(3, Math.round((90 * lengths[i]) / total));
    return Array.from({ length: n }, (_, j): Point => {
      const q = el.getPointAtLength((lengths[i] * j) / (n - 1));
      return [q.x, q.y];
    });
  });
  const flat = strokes.flat();
  const { y, y2 } = bounds(flat);
  const k = 100 / (y2 - y);
  const points = flat.map((p): Point => [p[0] * k, p[1] * k]);
  const from = toSteps(restingCurl(points.length));
  const to = toSteps(points);
  const mean = (steps: Step[]) => steps.reduce((a, [angle]) => a + angle, 0) / steps.length;
  const turn = Math.round((mean(from) - mean(to)) / TAU) * TAU; // unwind the short way round
  const made = {
    sizes: strokes.map((s) => s.length),
    from,
    to: to.map(([angle, length]): Step => [angle + turn, length]),
  };
  cache.set(script, made);
  return made;
}

export function curlPath(script: CurlScript, open: number, turn = 0): string {
  const { sizes, from, to } = letter(script);
  const w = (turn * Math.PI) / 180;
  const z = 1 - 0.8 * open * (1 - open);
  let x = 0;
  let y = 0;
  const points = centre([
    [0, 0],
    ...from.map(([angle, length], i): Point => {
      const h = mix(angle, to[i][0], open) + w;
      const d = mix(length, to[i][1], open);
      return [(x += d * Math.cos(h)), (y += d * Math.sin(h))];
    }),
  ]);
  let at = 0;
  return sizes
    .map((n) => {
      const part = points.slice(at, (at += n));
      return 'M' + part.map((p) => `${(p[0] * z).toFixed(1)} ${(p[1] * z).toFixed(1)}`).join('L');
    })
    .join('');
}

export const ease = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
