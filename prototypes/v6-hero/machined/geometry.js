import { Geometry } from '/vendor/ogl/index.js';

function signedArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

function pointInTri(px, py, ax, ay, bx, by, cx, cy) {
  const c1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const c2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const c3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  return c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7;
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// Bridge a CW hole into a CCW outer loop using Eberly's horizontal +X ray visibility test.
function bridgeHole(outer, hole) {
  let hi = 0;
  for (let i = 1; i < hole.length; i++) {
    if (hole[i][0] > hole[hi][0]) hi = i;
  }
  const mx = hole[hi][0];
  const my = hole[hi][1];

  let bestX = Infinity;
  let bestEdge = -1;
  let exactVert = -1;

  for (let i = 0, n = outer.length; i < n; i++) {
    const a = outer[i];
    const b = outer[(i + 1) % n];
    if (Math.abs(a[1] - my) < 1e-6 && a[0] >= mx - 1e-6 && a[0] < bestX) {
      bestX = a[0];
      exactVert = i;
      bestEdge = i;
      continue;
    }
    if ((a[1] <= my && b[1] > my) || (b[1] <= my && a[1] > my)) {
      const t = (my - a[1]) / (b[1] - a[1]);
      const ix = a[0] + t * (b[0] - a[0]);
      if (ix >= mx - 1e-6 && ix < bestX) {
        bestX = ix;
        bestEdge = i;
        exactVert = -1;
      }
    }
  }

  let bridgeIdx = exactVert;
  if (bridgeIdx === -1) {
    if (bestEdge === -1) {
      // Fallback: nearest vertex to hole[hi]
      let minD = Infinity;
      for (let i = 0; i < outer.length; i++) {
        const d = Math.hypot(outer[i][0] - mx, outer[i][1] - my);
        if (d < minD) { minD = d; bridgeIdx = i; }
      }
    } else {
      const aIdx = bestEdge;
      const bIdx = (bestEdge + 1) % outer.length;
      const pIdx = outer[aIdx][0] >= outer[bIdx][0] ? aIdx : bIdx;
      const px = outer[pIdx][0], py = outer[pIdx][1];
      const ix = bestX, iy = my;

      // Orient search triangle (M, I, P) CCW
      let ax = mx, ay = my, bx = ix, by = iy, cx = px, cy = py;
      if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0) {
        [bx, cx] = [cx, bx];
        [by, cy] = [cy, by];
      }

      let bestReflex = -1;
      let bestAngle = Infinity;
      let bestDist = Infinity;

      for (let i = 0, n = outer.length; i < n; i++) {
        if (i === pIdx) continue;
        const prev = outer[(i - 1 + n) % n];
        const curr = outer[i];
        const next = outer[(i + 1) % n];
        // Reflex in CCW polygon has cross < 0
        const cross = (curr[0] - prev[0]) * (next[1] - curr[1]) - (curr[1] - prev[1]) * (next[0] - curr[0]);
        if (cross >= 1e-7) continue;
        if (pointInTri(curr[0], curr[1], ax, ay, bx, by, cx, cy)) {
          const dx = curr[0] - mx;
          const dy = curr[1] - my;
          const dist = Math.hypot(dx, dy);
          const ang = Math.abs(Math.atan2(dy, dx));
          if (ang < bestAngle - 1e-5 || (Math.abs(ang - bestAngle) <= 1e-5 && dist < bestDist)) {
            bestAngle = ang;
            bestDist = dist;
            bestReflex = i;
          }
        }
      }
      bridgeIdx = bestReflex !== -1 ? bestReflex : pIdx;
    }
  }

  const merged = [];
  for (let i = 0; i <= bridgeIdx; i++) merged.push(outer[i]);
  for (let i = 0; i < hole.length; i++) merged.push(hole[(hi + i) % hole.length]);
  merged.push(hole[hi]);
  for (let i = bridgeIdx; i < outer.length; i++) merged.push(outer[i]);
  return merged;
}

// Deterministic ear-clipping triangulation for a CCW simple polygon (possibly with zero-width hole bridges).
function earClip(poly) {
  const n = poly.length;
  if (n < 3) return [];
  const idx = [];
  for (let i = 0; i < n; i++) idx.push(i);
  const tris = [];
  let guard = n * n + 64;

  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    const len = idx.length;
    for (let i = 0; i < len; i++) {
      const i0 = idx[(i - 1 + len) % len];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % len];
      const a = poly[i0], b = poly[i1], c = poly[i2];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross <= 1e-8) continue;

      let empty = true;
      for (let j = 0; j < len; j++) {
        const ij = idx[j];
        if (ij === i0 || ij === i1 || ij === i2) continue;
        const p = poly[ij];
        if ((Math.abs(p[0] - a[0]) < 1e-6 && Math.abs(p[1] - a[1]) < 1e-6) ||
            (Math.abs(p[0] - b[0]) < 1e-6 && Math.abs(p[1] - b[1]) < 1e-6) ||
            (Math.abs(p[0] - c[0]) < 1e-6 && Math.abs(p[1] - c[1]) < 1e-6)) continue;
        if (pointInTri(p[0], p[1], a[0], a[1], b[0], b[1], c[0], c[1])) {
          empty = false;
          break;
        }
      }
      if (empty) {
        tris.push(i0, i1, i2);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
    }

    if (!clipped) {
      // Remove any zero-area / degenerate collinear vertex first
      let removed = false;
      for (let i = 0; i < idx.length; i++) {
        const i0 = idx[(i - 1 + idx.length) % idx.length];
        const i1 = idx[i];
        const i2 = idx[(i + 1) % idx.length];
        const a = poly[i0], b = poly[i1], c = poly[i2];
        const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
        if (cross <= 1e-6) {
          idx.splice(i, 1);
          removed = true;
          break;
        }
      }
      if (!removed) {
        // Fallback: clip smallest positive-area ear
        let bestI = 0, bestA = Infinity;
        for (let i = 0; i < idx.length; i++) {
          const a = poly[idx[(i - 1 + idx.length) % idx.length]];
          const b = poly[idx[i]];
          const c = poly[idx[(i + 1) % idx.length]];
          const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
          if (cr > 0 && cr < bestA) { bestA = cr; bestI = i; }
        }
        const len2 = idx.length;
        tris.push(idx[(bestI - 1 + len2) % len2], idx[bestI], idx[(bestI + 1) % len2]);
        idx.splice(bestI, 1);
      }
    }
  }
  if (idx.length === 3) tris.push(idx[0], idx[1], idx[2]);
  return tris;
}

// Inset a contour INTO the solid by distance `bevel` using clamped miter bisectors.
// Because outer contours are CCW and hole contours are CW, the LEFT edge normal (-dy, dx)
// ALWAYS points into the solid!
function insetContour(pts, bevel) {
  const n = pts.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    let dx0 = curr[0] - prev[0], dy0 = curr[1] - prev[1];
    let dx1 = next[0] - curr[0], dy1 = next[1] - curr[1];
    const l0 = Math.hypot(dx0, dy0) || 1;
    const l1 = Math.hypot(dx1, dy1) || 1;
    dx0 /= l0; dy0 /= l0;
    dx1 /= l1; dy1 /= l1;

    // Left (inward into solid) normals
    const n0x = -dy0, n0y = dx0;
    const n1x = -dy1, n1y = dx1;
    let bx = n0x + n1x;
    let by = n0y + n1y;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-4) {
      bx = n0x; by = n0y;
    } else {
      bx /= bl; by /= bl;
    }
    const dot = Math.max(0.45, bx * n0x + by * n0y);
    const miter = Math.min(bevel / dot, bevel * 1.55);
    out[i] = [curr[0] + bx * miter, curr[1] + by * miter];
  }
  return out;
}

function parseContours(glyph, cx, cy, scale) {
  return glyph.contours.map((c) => {
    const pts = [];
    for (let i = 0; i < c.pts.length; i += 2) {
      pts.push([(c.pts[i] - cx) * scale, (c.pts[i + 1] - cy) * scale]);
    }
    return { hole: c.hole, pts };
  });
}

// Group outer loops with their enclosed holes.
function groupShapes(contours) {
  const outers = contours.filter((c) => !c.hole).map((c) => ({ outer: c.pts, holes: [] }));
  const holes = contours.filter((c) => c.hole);
  for (const h of holes) {
    const p = h.pts[0];
    let parent = outers[0];
    for (const o of outers) {
      if (pointInPoly(p[0], p[1], o.outer)) { parent = o; break; }
    }
    if (parent) parent.holes.push(h.pts);
  }
  return outers;
}

// Build CNC-milled beveled 3D letter geometry + perimeter edge samples for punch spark emission.
export function buildGlyphGeometry(gl, glyph, {
  scale = 1.0,
  depth = 0.28,
  bevel = 0.010,
} = {}) {
  const [minX, minY, maxX, maxY] = glyph.bbox;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const w = Math.max(1e-4, (maxX - minX) * scale);
  const h = Math.max(1e-4, (maxY - minY) * scale);
  const halfD = depth * 0.5;
  const bev = Math.min(bevel * scale, depth * 0.16);
  const bevZ = bev * 1.5;

  const contours = parseContours(glyph, cx, cy, scale);
  const insetContours = contours.map((c) => ({ hole: c.hole, pts: insetContour(c.pts, bev) }));

  const pos = [];
  const nor = [];
  const uv = [];
  const part = [];
  const indices = [];

  const pushVert = (x, y, z, nx, ny, nz, u, v, p) => {
    const id = pos.length / 3;
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    uv.push(u, v);
    part.push(p);
    return id;
  };

  const toU = (x) => x / w + 0.5;
  const toV = (y) => y / h + 0.5;

  // 1) Front (+Z, part=0) and Back (-Z, part=3) beveled flat faces from inset contours
  const shapes = groupShapes(insetContours);
  for (const shape of shapes) {
    let poly = shape.outer.slice();
    // Sort holes rightmost first for clean sequential bridging
    const sortedHoles = shape.holes.slice().sort((a, b) => {
      const ma = Math.max(...a.map((p) => p[0]));
      const mb = Math.max(...b.map((p) => p[0]));
      return mb - ma;
    });
    for (const hole of sortedHoles) {
      poly = bridgeHole(poly, hole);
    }
    const tris = earClip(poly);

    // Front face (+Z)
    const fBase = pos.length / 3;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      pushVert(p[0], p[1], halfD, 0, 0, 1, toU(p[0]), toV(p[1]), 0.0);
    }
    for (let i = 0; i < tris.length; i += 3) {
      indices.push(fBase + tris[i], fBase + tris[i + 1], fBase + tris[i + 2]);
    }

    // Back face (-Z, reversed winding)
    const bBase = pos.length / 3;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      pushVert(p[0], p[1], -halfD, 0, 0, -1, toU(p[0]), toV(p[1]), 3.0);
    }
    for (let i = 0; i < tris.length; i += 3) {
      indices.push(bBase + tris[i], bBase + tris[i + 2], bBase + tris[i + 1]);
    }
  }

  // 2) Front 45° Chamfer (part=1), Milled Sidewall (part=2), Rear 45° Chamfer (part=1)
  const CREASE_COS = 0.85; // ~31° threshold: smooth curves, sharp corners!
  const edgeSamples = [];

  for (let cIdx = 0; cIdx < contours.length; cIdx++) {
    const outer = contours[cIdx].pts;
    const inner = insetContours[cIdx].pts;
    const isHole = contours[cIdx].hole;
    const n = outer.length;

    // Edge outward 2D normals: right normal (dy, -dx) ALWAYS points outward into air
    const eNorm = new Array(n);
    const eLen = new Array(n);
    let perim = 0;
    for (let i = 0; i < n; i++) {
      const a = outer[i];
      const b = outer[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1e-5;
      eNorm[i] = [dy / l, -dx / l];
      eLen[i] = l;
      perim += l;
    }

    // Collect spark emission samples along outer contours
    if (!isHole) {
      const sampleCount = Math.max(12, Math.min(36, Math.round(perim * 18)));
      let acc = 0;
      let target = 0;
      const step = perim / sampleCount;
      for (let i = 0; i < n; i++) {
        const a = outer[i], b = outer[(i + 1) % n];
        const l = eLen[i];
        while (target <= acc + l && edgeSamples.length < 48) {
          const t = l > 1e-5 ? (target - acc) / l : 0;
          edgeSamples.push({
            x: a[0] + (b[0] - a[0]) * t,
            y: a[1] + (b[1] - a[1]) * t,
            nx: eNorm[i][0],
            ny: eNorm[i][1],
          });
          target += step;
        }
        acc += l;
      }
    }

    let uAcc = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const pPrev = eNorm[(i - 1 + n) % n];
      const pCurr = eNorm[i];
      const pNext = eNorm[j];

      // Smooth vertex normals only when crease angle is gentle
      let n0x = pCurr[0], n0y = pCurr[1];
      if (pPrev[0] * pCurr[0] + pPrev[1] * pCurr[1] > CREASE_COS) {
        n0x = pPrev[0] + pCurr[0]; n0y = pPrev[1] + pCurr[1];
        const nl = Math.hypot(n0x, n0y) || 1;
        n0x /= nl; n0y /= nl;
      }
      let n1x = pCurr[0], n1y = pCurr[1];
      if (pCurr[0] * pNext[0] + pCurr[1] * pNext[1] > CREASE_COS) {
        n1x = pCurr[0] + pNext[0]; n1y = pCurr[1] + pNext[1];
        const nl = Math.hypot(n1x, n1y) || 1;
        n1x /= nl; n1y /= nl;
      }

      const u0 = uAcc;
      const u1 = uAcc + eLen[i];
      uAcc = u1;

      const oi = outer[i], oj = outer[j];
      const ii = inner[i], ij = inner[j];

      // Helper to push quad (a0, a1 -> b0, b1) with outward winding
      const addStrip = (ax0, ay0, az0, ax1, ay1, az1, bx0, by0, bz0, bx1, by1, bz1, sn0x, sn0y, sn0z, sn1x, sn1y, sn1z, v0, v1, pId) => {
        const k0 = pushVert(ax0, ay0, az0, sn0x, sn0y, sn0z, u0, v0, pId);
        const k1 = pushVert(ax1, ay1, az1, sn1x, sn1y, sn1z, u1, v0, pId);
        const k2 = pushVert(bx1, by1, bz1, sn1x, sn1y, sn1z, u1, v1, pId);
        const k3 = pushVert(bx0, by0, bz0, sn0x, sn0y, sn0z, u0, v1, pId);
        // Check outward normal alignment: edge (a0->a1) is CCW tangent, (a0->b0) goes -Z,
        // so tangent × (-Z) = (dx, dy, 0) × (0, 0, -1) = (-dy, dx, 0) = INWARD!
        // Therefore outward-facing winding is (k0, k2, k1) and (k0, k3, k2)!
        indices.push(k0, k2, k1, k0, k3, k2);
      };

      const invSqrt2 = 0.70710678;
      // Front machined chamfer: inner @ +halfD -> outer @ +(halfD - bevZ)
      addStrip(
        ii[0], ii[1], halfD,
        ij[0], ij[1], halfD,
        oi[0], oi[1], halfD - bevZ,
        oj[0], oj[1], halfD - bevZ,
        n0x * 0.78, n0y * 0.78, 0.625,
        n1x * 0.78, n1y * 0.78, 0.625,
        1.0, 0.9, 1.0
      );

      // Milled Sidewall: outer @ +(halfD - bevZ) -> outer @ -(halfD - bevZ)
      addStrip(
        oi[0], oi[1], halfD - bevZ,
        oj[0], oj[1], halfD - bevZ,
        oi[0], oi[1], -(halfD - bevZ),
        oj[0], oj[1], -(halfD - bevZ),
        n0x, n0y, 0,
        n1x, n1y, 0,
        0.9, 0.1, 2.0
      );

      // Rear machined chamfer: outer @ -(halfD - bevZ) -> inner @ -halfD
      addStrip(
        oi[0], oi[1], -(halfD - bevZ),
        oj[0], oj[1], -(halfD - bevZ),
        ii[0], ii[1], -halfD,
        ij[0], ij[1], -halfD,
        n0x * invSqrt2, n0y * invSqrt2, -invSqrt2,
        n1x * invSqrt2, n1y * invSqrt2, -invSqrt2,
        0.1, 0.0, 1.0
      );
    }
  }

  const geometry = new Geometry(gl, {
    position: { size: 3, data: new Float32Array(pos) },
    normal: { size: 3, data: new Float32Array(nor) },
    uv: { size: 2, data: new Float32Array(uv) },
    aPart: { size: 1, data: new Float32Array(part) },
    index: { data: new Uint16Array(indices) },
  });

  return {
    geometry,
    width: w,
    height: h,
    centerOffset: [cx * scale, cy * scale],
    edgeSamples,
    vertCount: pos.length / 3,
    triCount: indices.length / 3,
  };
}

// Flat glyph silhouette mesh for recessed platen die cavities & live projected contact shadows.
export function buildGlyphShadowGeometry(gl, glyph, { scale = 1.0 } = {}) {
  const [minX, minY, maxX, maxY] = glyph.bbox;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const w = Math.max(1e-4, (maxX - minX) * scale);
  const h = Math.max(1e-4, (maxY - minY) * scale);

  const contours = parseContours(glyph, cx, cy, scale);
  const shapes = groupShapes(contours);
  const pos = [];
  const uv = [];
  const indices = [];

  for (const shape of shapes) {
    let poly = shape.outer.slice();
    const sortedHoles = shape.holes.slice().sort((a, b) =>
      Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0]))
    );
    for (const hole of sortedHoles) poly = bridgeHole(poly, hole);
    const tris = earClip(poly);
    const base = pos.length / 3;
    for (let i = 0; i < poly.length; i++) {
      pos.push(poly[i][0], poly[i][1], 0);
      uv.push(poly[i][0] / w + 0.5, poly[i][1] / h + 0.5);
    }
    for (let i = 0; i < tris.length; i += 3) {
      indices.push(base + tris[i], base + tris[i + 1], base + tris[i + 2]);
    }
  }

  return new Geometry(gl, {
    position: { size: 3, data: new Float32Array(pos) },
    uv: { size: 2, data: new Float32Array(uv) },
    index: { data: new Uint16Array(indices) },
  });
}

// CNC lathe-turned orange machined rivet (.) with 45° crown bevel and turned collar.
export function buildRivetGeometry(gl, { radius = 0.115, depth = 0.28, radialSegs = 36 } = {}) {
  const halfD = depth * 0.5;
  // Lathe profile: [r, z, nr, nz, part]
  const profile = [
    [0.0,         -halfD,         0,    -1,   3.0],
    [radius*0.86, -halfD,         0,    -1,   3.0],
    [radius*0.86, -halfD,         0.71, -0.71, 1.0],
    [radius,      -halfD + 0.022, 0.71, -0.71, 1.0],
    [radius,      -halfD + 0.022, 1,     0,   2.0],
    [radius,       halfD - 0.032, 1,     0,   2.0],
    [radius,       halfD - 0.032, 0.71,  0.71, 1.0],
    [radius*0.82,  halfD,         0.71,  0.71, 1.0],
    [radius*0.82,  halfD,         0.08,  0.996, 0.0],
    [radius*0.42,  halfD + 0.012, 0.04,  0.999, 0.0],
    [0.0,          halfD + 0.015, 0,     1,   0.0],
  ];

  const pos = [];
  const nor = [];
  const uv = [];
  const part = [];
  const indices = [];

  for (let s = 0; s <= radialSegs; s++) {
    const a = (s / radialSegs) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let k = 0; k < profile.length; k++) {
      const [r, z, nr, nz, pId] = profile[k];
      pos.push(ca * r, sa * r, z);
      nor.push(ca * nr, sa * nr, nz);
      uv.push(s / radialSegs, k / (profile.length - 1));
      part.push(pId);
    }
  }

  const stride = profile.length;
  for (let s = 0; s < radialSegs; s++) {
    for (let k = 0; k < stride - 1; k++) {
      const a = s * stride + k;
      const b = (s + 1) * stride + k;
      const c = (s + 1) * stride + k + 1;
      const d = s * stride + k + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  const edgeSamples = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    edgeSamples.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius, nx: Math.cos(a), ny: Math.sin(a) });
  }

  return {
    geometry: new Geometry(gl, {
      position: { size: 3, data: new Float32Array(pos) },
      normal: { size: 3, data: new Float32Array(nor) },
      uv: { size: 2, data: new Float32Array(uv) },
      aPart: { size: 1, data: new Float32Array(part) },
      index: { data: new Uint16Array(indices) },
    }),
    edgeSamples,
  };
}

// Flat disc shadow silhouette for the circular rivet.
export function buildDiscShadowGeometry(gl, radius = 0.115, segs = 28) {
  const pos = [0, 0, 0];
  const uv = [0.5, 0.5];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pos.push(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
    if (i > 0) indices.push(0, i, i + 1);
  }
  return new Geometry(gl, {
    position: { size: 3, data: new Float32Array(pos) },
    uv: { size: 2, data: new Float32Array(uv) },
    index: { data: new Uint16Array(indices) },
  });
}

// Sculpted 3D chamfered aluminum hardware panel (rounded corners, 45° machined bevel, brushed sides).
// Front face (+Z) has clean [0..1] UV mapped to the crisp high-DPI split-flap / project card texture!
export function buildPanelGeometry(gl, {
  width = 1.62,
  height = 1.18,
  depth = 0.085,
  radius = 0.055,
  bevel = 0.018,
  cornerSegs = 6,
} = {}) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const halfD = depth * 0.5;
  const rOut = Math.min(radius, hw * 0.3, hh * 0.3);
  const rIn = Math.max(0.008, rOut - bevel * 0.7);

  // Build CCW rounded-rectangle ring helper
  const makeRing = (rx, ry, r) => {
    const pts = [];
    const corners = [
      [ rx - r, -ry + r, -Math.PI * 0.5, 0],
      [ rx - r,  ry - r,  0,             Math.PI * 0.5],
      [-rx + r,  ry - r,  Math.PI * 0.5, Math.PI],
      [-rx + r, -ry + r,  Math.PI,       Math.PI * 1.5],
    ];
    for (const [cx, cy, a0, a1] of corners) {
      for (let s = 0; s <= cornerSegs; s++) {
        const a = a0 + ((a1 - a0) * s) / cornerSegs;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
      }
    }
    return pts;
  };

  const outer = makeRing(hw, hh, rOut);
  const inner = makeRing(hw - bevel, hh - bevel, rIn);
  const n = outer.length;

  const pos = [];
  const nor = [];
  const uv = [];
  const part = [];
  const indices = [];

  const pushVert = (x, y, z, nx, ny, nz, u, v, pId) => {
    const id = pos.length / 3;
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    uv.push(u, v);
    part.push(pId);
    return id;
  };

  // Front textured display/plate face (+Z, part=0) as triangle fan from center
  const fCenter = pushVert(0, 0, halfD, 0, 0, 1, 0.5, 0.5, 0.0);
  const fRing = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = inner[i];
    fRing.push(pushVert(x, y, halfD, 0, 0, 1, x / width + 0.5, y / height + 0.5, 0.0));
  }
  for (let i = 0; i < n; i++) {
    indices.push(fCenter, fRing[i], fRing[(i + 1) % n]);
  }

  // Back machined anodized chassis face (-Z, part=3)
  const bCenter = pushVert(0, 0, -halfD, 0, 0, -1, 0.5, 0.5, 3.0);
  const bRing = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = inner[i];
    bRing.push(pushVert(x, y, -halfD, 0, 0, -1, 1.0 - (x / width + 0.5), y / height + 0.5, 3.0));
  }
  for (let i = 0; i < n; i++) {
    indices.push(bCenter, bRing[(i + 1) % n], bRing[i]);
  }

  // Front chamfer (part=1), Sidewall (part=2), Rear chamfer (part=1)
  const invS2 = 0.70710678;
  const addLoopStrip = (ringA, zA, ringB, zB, nzA, nzB, scaleXY, pId) => {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const k = i % n;
      const a = ringA[k], b = ringB[k];
      const nx = a[2] * scaleXY, ny = a[3] * scaleXY;
      pushVert(a[0], a[1], zA, nx, ny, nzA, i / n, 1.0, pId);
      pushVert(b[0], b[1], zB, nx, ny, nzB, i / n, 0.0, pId);
    }
    for (let i = 0; i < n; i++) {
      const k0 = base + i * 2;
      const k1 = base + (i + 1) * 2;
      const k2 = k1 + 1;
      const k3 = k0 + 1;
      indices.push(k0, k2, k1, k0, k3, k2);
    }
  };

  addLoopStrip(inner, halfD, outer, halfD - bevel, invS2, invS2, invS2, 1.0);
  addLoopStrip(outer, halfD - bevel, outer, -(halfD - bevel), 0, 0, 1.0, 2.0);
  addLoopStrip(outer, -(halfD - bevel), inner, -halfD, -invS2, -invS2, invS2, 1.0);

  return new Geometry(gl, {
    position: { size: 3, data: new Float32Array(pos) },
    normal: { size: 3, data: new Float32Array(nor) },
    uv: { size: 2, data: new Float32Array(uv) },
    aPart: { size: 1, data: new Float32Array(part) },
    index: { data: new Uint16Array(indices) },
  });
}
