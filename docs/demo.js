// A small, fictitious trail planner, loaded entirely from this page.
window.exampleFiles = {
  "src/route.ts": `import { distance, type Point } from "./geo";
import { ascent } from "./elevation";
import { duration } from "./pace";

export function describeTrail(points: Point[]) {
  let km = 0;
  for (let i = 1; i < points.length; i++) {
    km += distance(points[i - 1], points[i]);
  }
  const climb = ascent(points);
  return {
    distanceKm: Number(km.toFixed(2)),
    elevationM: climb,
    minutes: duration(km, climb),
  };
}
`,
  "src/geo.ts": `export type Point = {
  lat: number;
  lon: number;
  elevation: number;
};

const radiusKm = 6371;
const radians = (v: number) => v * Math.PI / 180;

// Great-circle distance between two trail markers.
export function distance(a: Point, b: Point) {
  const dLat = radians(b.lat - a.lat);
  const dLon = radians(b.lon - a.lon);
  const k = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat))
    * Math.sin(dLon / 2) ** 2;
  return 2 * radiusKm * Math.asin(Math.min(1, Math.sqrt(k)));
}
`,
  "src/elevation.ts": `import type { Point } from "./geo";

// Only uphill steps count towards cumulative ascent.
export function ascent(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const delta = points[i].elevation - points[i - 1].elevation;
    total += Math.max(0, delta);
  }
  return Math.round(total);
}
`,
  "src/pace.ts": `// Estimate walk time from distance and ascent.
// Allow one hour for each 5 km plus one for every 600 m climbed.
export function duration(km: number, climb: number) {
  if (km < 0 || climb < 0) {
    throw new RangeError("Trail measurements must be positive");
  }
  const hours = km / 5 + climb / 600;
  return Math.ceil(hours * 60);
}
`,
  "data/ridge.json": `[
  { "lat": 46.517, "lon": 10.126, "elevation": 1600 },
  { "lat": 46.525, "lon": 10.129, "elevation": 1745 },
  { "lat": 46.529, "lon": 10.137, "elevation": 1718 },
  { "lat": 46.531, "lon": 10.142, "elevation": 1802 }
]
`,
  "README.md": `# Trail kit

A compact TypeScript toolkit for planning walks.

## Input

Pass a list of map points in route order. Coordinates use decimal degrees.
Elevations are measured in metres above sea level.

## Output

- Surface distance, in kilometres
- Total positive elevation change, in metres
- Estimated walking time, in minutes

For steep terrain, account for breaks, weather and visibility separately.
`,
  "tests/pace.test.ts": `import assert from "node:assert/strict";
import test from "node:test";
import { duration } from "../src/pace";

test("level ground", () => {
  assert.equal(duration(5, 0), 60);
});

test("walking uphill", () => {
  assert.equal(duration(5, 600), 120);
});

test("reject negative distance", () => {
  assert.throws(() => duration(-2, 0), RangeError);
});
`,
  "ui/map.css": `.trail-map {
  display: grid;
  min-height: 400px;
  border-radius: 12px;
  background: #f8f5ef;
}

.trail-map .marker {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background-color: #24784c;
  border: 2px solid white;
}
`,
  "package.json": `{
  "name": "trail-kit",
  "private": true,
  "type": "module",
  "version": "1.0.0",
  "description": "Route summaries for day hikes"
}
`,
  ".env.local": "# Example only. This file is intentionally excluded.\n",
};
