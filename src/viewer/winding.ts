import type { BufferGeometry } from "three";

/** Volume enclosed by a mesh, summed about a point: negative when its faces point inwards. */
export function signedVolume(geometry: BufferGeometry, about: [number, number, number] = [0, 0, 0]): number {
  const p = geometry.getAttribute("position"), ix = geometry.getIndex();
  const n = ix ? ix.count : p.count;
  const [ox, oy, oz] = about;
  let sum = 0;
  for (let i = 0; i + 2 < n; i += 3) {
    const [a, b, c] = ix ? [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)] : [i, i + 1, i + 2];
    const ax = p.getX(a) - ox, ay = p.getY(a) - oy, az = p.getZ(a) - oz;
    const bx = p.getX(b) - ox, by = p.getY(b) - oy, bz = p.getZ(b) - oz;
    const cx = p.getX(c) - ox, cy = p.getY(c) - oy, cz = p.getZ(c) - oz;
    sum += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return sum / 6;
}

/**
 * Turns an inside-out structure the right way round. Its pieces (one per material) are judged together, because a
 * single piece is an open patch whose own sign means nothing. The atlas makes the left side by mirroring the right, which reverses
 * the faces; drawn front side only, such a structure shows its far inner wall instead of its outside.
 */
export function turnOutwards(pieces: BufferGeometry[]): boolean {
  if (!pieces.length || pieces.some((g) => !g.getIndex())) return false;
  pieces[0].computeBoundingSphere();
  const c = pieces[0].boundingSphere!.center;
  if (pieces.reduce((sum, g) => sum + signedVolume(g, [c.x, c.y, c.z]), 0) >= 0) return false;
  pieces.forEach(flip);
  return true;
}

function flip(geometry: BufferGeometry) {
  // The left and right of a structure can share one index buffer in the file, so turn a copy.
  const ix = geometry.getIndex()!.clone();
  for (let i = 0; i + 2 < ix.count; i += 3) {
    const b = ix.getX(i + 1);
    ix.setX(i + 1, ix.getX(i + 2));
    ix.setX(i + 2, b);
  }
  geometry.setIndex(ix);
  const n = geometry.getAttribute("normal");
  if (n) {
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    n.needsUpdate = true;
  }
}
