/**
 * VeriRoute Desk — Smooth Neutral Maritime Coastlines & Tension-Bounded Corridor Geometry.
 *
 * Strictly zero political borders (natural continental & island shorelines only).
 * Pure ES Module with zero DOM side effects so both browser SVG rendering and
 * automated Node 22+ zero-land-crossing regression tests share identical geometry.
 */

// Single pass of Chaikin corner-smoothing yields organic cartographic coastlines
// while preserving narrow navigable straits (Malacca, Bab el-Mandeb, Suez, Gibraltar, Dover).
function chaikinClosedRing(ring, iterations = 1) {
  let pts = ring;
  for (let iter = 0; iter < iterations; iter += 1) {
    const next = [];
    const n = pts.length;
    for (let i = 0; i < n; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      next.push([
        Number((0.75 * a[0] + 0.25 * b[0]).toFixed(2)),
        Number((0.75 * a[1] + 0.25 * b[1]).toFixed(2)),
      ]);
      next.push([
        Number((0.25 * a[0] + 0.75 * b[0]).toFixed(2)),
        Number((0.25 * a[1] + 0.75 * b[1]).toFixed(2)),
      ]);
    }
    pts = next;
  }
  return pts;
}

// Raw mid-resolution natural shorelines [lon, lat] (zero political borders).
const RAW_COASTLINE_RINGS = [
  // Africa (carefully shaped around Gibraltar, Tunisia, Suez, Red Sea, Horn, Cape, Gulf of Guinea, Dakar)
  [
    [-5.8, 35.7], [-2.0, 35.1], [3.0, 36.8], [8.5, 36.9], [10.8, 37.0], [11.2, 35.0],
    [11.5, 33.4], [15.5, 32.3], [20.0, 32.6], [25.0, 31.6], [31.5, 31.4], [32.1, 30.0],
    [33.0, 27.8], [35.0, 24.5], [37.4, 21.0], [39.4, 16.5], [41.8, 13.8], [43.0, 12.1],
    [43.4, 11.4], [47.0, 11.1], [51.2, 11.8], [49.8, 7.2], [45.0, 2.0], [41.2, -1.8],
    [39.6, -6.5], [40.5, -11.5], [40.6, -15.2], [35.2, -19.8], [35.0, -24.0], [32.6, -26.5],
    [30.5, -30.5], [27.8, -33.2], [23.0, -34.1], [20.0, -34.7], [18.5, -34.0], [18.0, -32.2],
    [16.5, -28.5], [14.5, -22.5], [12.0, -15.5], [12.2, -8.5], [12.0, -5.0], [9.2, 0.8],
    [8.8, 4.4], [5.0, 4.8], [1.5, 6.2], [-3.5, 5.2], [-7.8, 4.4], [-11.5, 6.8],
    [-13.8, 9.5], [-16.6, 12.5], [-17.4, 14.7], [-16.3, 18.5], [-16.8, 21.0], [-14.2, 26.2],
    [-11.0, 28.8], [-9.8, 30.4], [-9.2, 32.5], [-6.8, 34.0],
  ],
  // Madagascar
  [
    [49.3, -12.1], [50.4, -15.4], [49.4, -18.8], [47.2, -25.1], [44.2, -25.2],
    [43.5, -21.2], [44.4, -17.4], [47.3, -14.5],
  ],
  // Continental Europe + Asia (clean Iberia, Biscay/Brittany, Channel, Med, Red Sea, Arabia, India, Malay, East Asia)
  [
    [-9.0, 37.0], [-9.4, 38.8], [-8.9, 41.8], [-9.2, 43.1], [-7.2, 43.6], [-2.0, 43.4],
    [-1.4, 46.2], [-4.5, 48.0], [-4.6, 48.5], [-2.0, 48.7], [-1.7, 49.6], [0.2, 49.6],
    [1.6, 50.8], [3.4, 51.3], [4.55, 51.92], [5.2, 53.1], [8.5, 54.0], [8.3, 56.5],
    [10.2, 57.7], [11.0, 56.0], [12.6, 55.5], [14.5, 54.0], [19.0, 54.5], [21.2, 56.2],
    [24.0, 57.5], [28.0, 60.0], [136.0, 60.0], [136.0, 43.0], [130.5, 42.2], [129.0, 35.3],
    [126.4, 35.0], [126.5, 37.6], [124.2, 39.8], [121.2, 38.9], [118.2, 38.8], [122.3, 37.3],
    [120.4, 34.4], [121.6, 31.3], [121.7, 29.6], [120.8, 27.6], [119.5, 25.2], [116.5, 23.0],
    [113.8, 22.2], [110.2, 20.5], [108.0, 21.3], [106.5, 18.0], [109.2, 13.0], [107.0, 10.4],
    [104.8, 8.8], [103.5, 10.6], [100.6, 13.5], [100.0, 9.2], [102.2, 6.2], [104.0, 1.8],
    [103.3, 1.4], [101.6, 2.8], [100.2, 5.4], [98.5, 8.0], [98.2, 11.8], [97.0, 16.5],
    [94.4, 16.2], [93.5, 19.5], [91.5, 21.8], [88.5, 21.9], [85.5, 19.6], [82.0, 16.5],
    [80.2, 13.0], [79.0, 9.2], [77.5, 8.1], [75.8, 11.0], [73.8, 15.5], [72.7, 19.2],
    [70.0, 21.0], [68.8, 22.8], [67.0, 24.9], [61.5, 25.2], [56.8, 26.8], [50.2, 29.8],
    [51.4, 25.6], [56.2, 25.8], [59.6, 22.5], [57.8, 19.2], [54.0, 17.0], [49.0, 14.8],
    [45.0, 12.9], [43.5, 12.9], [42.6, 15.2], [40.8, 18.5], [39.0, 22.0], [36.8, 25.8],
    [34.8, 28.1], [33.8, 27.8], [32.8, 29.9], [32.7, 31.3], [34.5, 31.8], [35.6, 33.8],
    [36.0, 36.7], [32.5, 36.2], [27.2, 36.8], [26.4, 39.8], [23.8, 40.5], [22.8, 37.5],
    [22.4, 36.5], [20.5, 38.8], [19.4, 41.2], [15.5, 44.0], [13.6, 45.5], [12.3, 44.4],
    [16.2, 41.6], [18.4, 40.1], [15.8, 38.0], [13.4, 41.2], [10.4, 43.8], [8.8, 44.4],
    [5.2, 43.3], [3.2, 42.3], [0.8, 40.8], [-0.4, 38.4], [-2.2, 36.8], [-5.3, 36.1],
    [-6.6, 37.0],
  ],
  // Great Britain
  [
    [-5.5, 50.1], [-4.4, 51.1], [-3.2, 51.5], [-5.0, 52.0], [-4.2, 53.3], [-3.3, 54.8],
    [-5.4, 55.5], [-5.6, 58.4], [-3.0, 58.6], [-1.8, 57.6], [-2.8, 56.2], [-1.4, 55.0],
    [0.2, 53.4], [1.7, 52.6], [1.4, 51.4], [0.6, 50.9], [-1.5, 50.7], [-3.6, 50.2],
  ],
  // Ireland
  [
    [-10.2, 51.8], [-9.8, 54.3], [-7.5, 55.2], [-5.9, 55.1], [-6.1, 52.2], [-8.5, 51.5],
  ],
  // Scandinavia (southern extent visible up to 60N)
  [
    [5.2, 60.0], [5.8, 58.4], [8.5, 58.1], [11.2, 59.0], [12.6, 56.2],
    [16.0, 56.2], [18.5, 59.5], [19.0, 60.0],
  ],
  // Corsica & Sardinia
  [
    [8.4, 41.2], [9.6, 41.1], [9.7, 39.2], [8.4, 39.1], [8.2, 40.3],
  ],
  // Sicily
  [
    [12.5, 37.9], [15.5, 38.2], [15.1, 36.7], [13.5, 37.1],
  ],
  // Crete
  [
    [23.6, 35.5], [26.2, 35.3], [26.1, 35.0], [23.6, 35.2],
  ],
  // Sri Lanka
  [
    [80.0, 9.7], [81.8, 7.8], [80.6, 6.0], [79.8, 7.2],
  ],
  // Taiwan
  [
    [120.2, 22.0], [121.0, 22.8], [121.9, 25.1], [121.2, 25.1], [120.1, 23.2],
  ],
  // Hainan
  [
    [108.7, 19.3], [110.2, 20.0], [111.0, 19.6], [109.6, 18.2],
  ],
  // Sumatra (leaves clean Malacca & Andaman navigable channel on NE/NW!)
  [
    [95.4, 5.4], [98.2, 3.8], [100.6, 1.8], [103.5, -0.5], [105.6, -5.8],
    [103.8, -5.5], [101.2, -2.5], [98.6, 1.0], [95.8, 3.8],
  ],
  // Java
  [
    [105.8, -6.2], [114.4, -7.8], [114.0, -8.6], [106.5, -7.2],
  ],
  // Borneo
  [
    [109.2, 1.5], [114.5, 4.8], [117.6, 6.8], [118.8, 4.5], [117.5, 0.5],
    [116.0, -3.5], [111.5, -3.2], [109.0, -1.2],
  ],
  // Sulawesi
  [
    [119.5, 0.8], [125.0, 1.5], [122.8, -4.5], [119.2, -5.2],
  ],
  // Philippines (Luzon + Mindanao)
  [
    [120.0, 18.4], [122.4, 18.0], [123.8, 13.0], [121.0, 13.8], [119.8, 15.8],
  ],
  [
    [123.0, 9.6], [126.2, 9.2], [125.5, 6.0], [122.0, 7.0],
  ],
  // Japan (Honshu/Kyushu)
  [
    [130.0, 31.5], [132.5, 33.0], [136.0, 34.0], [136.0, 37.5], [133.0, 35.6], [129.8, 33.4],
  ],
  // Australia (NW tip visible in SE corner of Eurasia–Africa viewport)
  [
    [113.5, -22.0], [122.5, -17.5], [130.5, -12.0], [136.0, -12.0], [136.0, -35.0],
    [128.0, -32.0], [115.0, -34.2], [113.5, -26.0],
  ],
  // North America Eastern Seaboard (for North Atlantic viewport)
  [
    [-84.0, 60.0], [-64.0, 60.0], [-56.0, 52.5], [-59.0, 50.0], [-65.0, 48.0],
    [-60.2, 46.2], [-63.6, 44.5], [-66.5, 44.8], [-70.2, 43.5], [-70.0, 41.7],
    [-72.0, 41.35], [-74.15, 40.92], [-74.35, 40.20], [-75.15, 38.5], [-75.6, 35.2], [-79.8, 32.8],
    [-80.2, 25.5], [-81.8, 25.0], [-82.8, 28.0], [-84.0, 30.0],
  ],
  // Newfoundland
  [
    [-59.2, 47.6], [-56.0, 51.6], [-52.7, 47.6], [-53.2, 46.7], [-56.0, 47.5],
  ],
  // Cuba / Bahamas (south edge of North Atlantic viewport)
  [
    [-84.0, 22.5], [-74.5, 20.2], [-77.5, 21.8], [-82.5, 23.2],
  ],
  // Greenland southern tip
  [
    [-48.0, 60.0], [-44.0, 59.8], [-42.0, 60.0],
  ],
];

export const COASTLINE_POLYGONS = Object.freeze(
  RAW_COASTLINE_RINGS.map((ring) => Object.freeze(chaikinClosedRing(ring, 1))),
);

export const REFERENCE_ISLANDS = Object.freeze([
  { lat: 38.5, lon: -28.0, r: 2.2 },
  { lat: 37.8, lon: -25.6, r: 2.0 },
  { lat: 28.3, lon: -16.6, r: 2.1 },
  { lat: 28.0, lon: -15.5, r: 1.8 },
  { lat: 16.0, lon: -23.8, r: 1.8 },
]);

/**
 * Compute low-tension (default 0.25) Catmull-Rom to Cubic Bezier segments.
 * Low tension yields smooth maritime curves without overshooting narrow straits into land.
 */
export function catmullRomToCubicSegments(points, tension = 0.25) {
  if (!Array.isArray(points) || points.length < 2) return [];
  const segs = [];
  const n = points.length;
  const k = tension / 3;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];
    const cp1 = [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k];
    const cp2 = [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
    segs.push({ p1, cp1, cp2, p2 });
  }
  return segs;
}

/**
 * Build an SVG `<path d="...">` string for a smooth low-tension maritime corridor curve.
 */
export function buildSmoothRoutePath(projectedPoints, tension = 0.25) {
  if (!Array.isArray(projectedPoints) || projectedPoints.length === 0) return "";
  if (projectedPoints.length === 1) return `M ${projectedPoints[0][0]} ${projectedPoints[0][1]}`;
  const segs = catmullRomToCubicSegments(projectedPoints, tension);
  const parts = [`M ${segs[0].p1[0]} ${segs[0].p1[1]}`];
  for (const s of segs) {
    parts.push(
      `C ${s.cp1[0].toFixed(1)} ${s.cp1[1].toFixed(1)}, ${s.cp2[0].toFixed(1)} ${s.cp2[1].toFixed(1)}, ${s.p2[0].toFixed(1)} ${s.p2[1].toFixed(1)}`,
    );
  }
  return parts.join(" ");
}

/**
 * Sample N intermediate points along each cubic Bezier segment in [lon, lat] space.
 */
export function sampleCorridorCurve(waypoints, stepsPerSegment = 20, tension = 0.25) {
  const pts = waypoints.map((w) => [w.lon, w.lat]);
  const segs = catmullRomToCubicSegments(pts, tension);
  const samples = [];
  for (let idx = 0; idx < segs.length; idx += 1) {
    const { p1, cp1, cp2, p2 } = segs[idx];
    const isFirstSeg = idx === 0;
    const isLastSeg = idx === segs.length - 1;
    const tStart = isFirstSeg ? 0.12 : 0;
    const tEnd = isLastSeg ? 0.88 : 1;
    for (let s = 1; s < stepsPerSegment; s += 1) {
      const u = s / stepsPerSegment;
      const t = tStart + (tEnd - tStart) * u;
      const mt = 1 - t;
      const lon =
        mt * mt * mt * p1[0] +
        3 * mt * mt * t * cp1[0] +
        3 * mt * t * t * cp2[0] +
        t * t * t * p2[0];
      const lat =
        mt * mt * mt * p1[1] +
        3 * mt * mt * t * cp1[1] +
        3 * mt * t * t * cp2[1] +
        t * t * t * p2[1];
      samples.push({
        segmentIndex: idx,
        from: waypoints[idx].name,
        to: waypoints[idx + 1].name,
        t: Number(t.toFixed(3)),
        lon,
        lat,
      });
    }
  }
  return samples;
}

/**
 * Ray-casting point-in-polygon check in [lon, lat] space.
 */
export function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Returns true if [lon, lat] lies inside any neutral coastline landmass polygon.
 */
export function isPointOnLand(lon, lat, polygons = COASTLINE_POLYGONS) {
  for (const ring of polygons) {
    if (pointInRing(lon, lat, ring)) return true;
  }
  return false;
}
