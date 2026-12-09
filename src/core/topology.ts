import {
  clone,
  length,
  uid,
  validateProject,
  wallPoints,
  type Project,
  type Point,
  type Wall,
} from "./model";
import { exteriorSide } from "./wallEditing";
import { inches } from "./units";

/** Split intersecting centerlines into shared junctions in one reversible model transaction. */
export function connectIntersections(project: Project): Project {
  const next = clone(project);
  const splits = new Map<string, { t: number; point: Point }[]>();
  const add = (wall: Wall, t: number, point: Point) => {
    if (t > 1e-8 && t < 1 - 1e-8)
      splits.set(wall.id, [...(splits.get(wall.id) || []), { t, point }]);
  };
  const walls = project.floor.walls;
  for (let i = 0; i < walls.length; i++)
    for (let j = i + 1; j < walls.length; j++) {
      const [a, b] = wallPoints(project, walls[i]),
        [c, d] = wallPoints(project, walls[j]);
      const rx = b.x - a.x,
        ry = b.y - a.y,
        sx = d.x - c.x,
        sy = d.y - c.y,
        cross = rx * sy - ry * sx;
      if (Math.abs(cross) < 1e-8) {
        // Coincident endpoints are welded below. Overlapping runs are rejected.
        if (Math.abs((c.x - a.x) * ry - (c.y - a.y) * rx) > 1) continue;
        const t0 = ((c.x - a.x) * rx + (c.y - a.y) * ry) / (rx * rx + ry * ry);
        const t1 = ((d.x - a.x) * rx + (d.y - a.y) * ry) / (rx * rx + ry * ry);
        if (
          Math.min(1, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) >
          1e-8
        )
          throw new Error(
            "Walls overlap along the same line. Trim or remove the duplicate run.",
          );
        continue;
      }
      const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / cross;
      const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / cross;
      if (t < -1e-8 || t > 1 + 1e-8 || u < -1e-8 || u > 1 + 1e-8) continue;
      const point = {
        x: Math.round(a.x + t * rx),
        y: Math.round(a.y + t * ry),
      };
      add(walls[i], t, point);
      add(walls[j], u, point);
    }
  const nodes = new Map(next.floor.nodes.map((n) => [`${n.x},${n.y}`, n]));
  const node = (point: Point) => {
    const key = `${point.x},${point.y}`;
    let n = nodes.get(key);
    if (!n) {
      n = { id: uid(), ...point };
      nodes.set(key, n);
    }
    return n.id;
  };
  const pieces: Wall[] = [];
  const replacements = new Map<string, string[]>();
  for (const wall of walls) {
    const [a, b] = wallPoints(project, wall);
    const points = [
      { t: 0, point: a },
      ...(splits.get(wall.id) || []).sort((x, y) => x.t - y.t),
      { t: 1, point: b },
    ].filter(
      (x, i, array) => i === 0 || length(x.point, array[i - 1].point) > 1,
    );
    if (points.length > 2 && wall.locked)
      throw new Error(
        "Unlock the affected wall before joining this intersection.",
      );
    const parts: Wall[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      if (length(points[i].point, points[i + 1].point) < inches(1))
        throw new Error(
          "Intersection would create a wall shorter than one inch.",
        );
      const part = {
        ...wall,
        id: i === 0 ? wall.id : uid(),
        start: node(points[i].point),
        end: node(points[i + 1].point),
      };
      if (splits.size > 0 && part.exteriorSide === undefined) part.exteriorSide = exteriorSide(project, wall);
      parts.push(part);
      const start = length(a, points[i].point),
        end = length(a, points[i + 1].point);
      for (const opening of next.floor.openings.filter(
        (o) => o.wallId === wall.id,
      )) {
        const original = project.floor.openings.find(
          (o) => o.id === opening.id,
        )!;
        if (
          original.offset >= start &&
          original.offset + original.width <= end
        ) {
          opening.wallId = part.id;
          opening.offset = Math.round(original.offset - start);
        } else if (
          original.offset < end &&
          original.offset + original.width > start
        )
          throw new Error(
            "Intersection crosses an opening. Move the opening or wall before connecting.",
          );
      }
    }
    replacements.set(
      wall.id,
      parts.map((w) => w.id),
    );
    pieces.push(...parts);
  }
  next.floor.walls = pieces;
  const used = new Set(pieces.flatMap((w) => [w.start, w.end]));
  next.floor.nodes = [...nodes.values()].filter((n) => used.has(n.id));
  next.floor.rooms = next.floor.rooms?.map((r) => ({
    ...r,
    boundaryWallIds: r.boundaryWallIds.flatMap(
      (id) => replacements.get(id) || [id],
    ),
  }));
  validateProject(next);
  return next;
}
