import {
  clone,
  length,
  uid,
  validateProject,
  type Point,
  type Project,
  type RoomSettings,
  wallPoints,
} from "./model";
import { signedArea, segmentsIntersect } from "./geometry";
import { FT } from "./units";
export interface RoomRegion {
  key: string;
  wallIds: string[];
  boundary: Point[];
  labelPoint: Point;
  area: number;
  perimeter: number;
  settings?: RoomSettings;
}
export const roomKey = (wallIds: string[]) =>
  JSON.stringify([...wallIds].sort());
export function pointInRoom(point: Point, boundary: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const a = boundary[i],
      b = boundary[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
/** A scanline point inside the polygon, even when a concave room's bounds center is outside. */
export function roomLabelPoint(boundary: Point[]): Point {
  const ys = [...new Set(boundary.map((p) => p.y))].sort((a, b) => a - b);
  let best = boundary[0],
    score = -1;
  for (let k = 0; k < ys.length - 1; k++) {
    const y = (ys[k] + ys[k + 1]) / 2,
      xs: number[] = [];
    boundary.forEach((a, i) => {
      const b = boundary[(i + 1) % boundary.length];
      if (a.y > y !== b.y > y)
        xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
    });
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const roomScore = Math.min(xs[i + 1] - xs[i], ys[k + 1] - ys[k]);
      if (roomScore > score) {
        score = roomScore;
        best = { x: (xs[i] + xs[i + 1]) / 2, y };
      }
    }
  }
  return best;
}
/** Walk directed edges around bounded faces of the connected planar wall graph. */
export function detectRooms(project: Project): RoomRegion[] {
  for (let i = 0; i < project.floor.walls.length; i++)
    for (let j = i + 1; j < project.floor.walls.length; j++) {
      const a = project.floor.walls[i],
        b = project.floor.walls[j];
      if ([a.start, a.end].some((id) => id === b.start || id === b.end))
        continue;
      if (
        segmentsIntersect(...wallPoints(project, a), ...wallPoints(project, b))
      )
        return [];
    }
  const rays = new Map<
    string,
    { wall: (typeof project.floor.walls)[number]; to: string; angle: number }[]
  >();
  for (const wall of project.floor.walls)
    for (const [from, to] of [
      [wall.start, wall.end],
      [wall.end, wall.start],
    ]) {
      const a = project.floor.nodes.find((n) => n.id === from)!,
        b = project.floor.nodes.find((n) => n.id === to)!;
      rays.set(from, [
        ...(rays.get(from) || []),
        { wall, to, angle: Math.atan2(b.y - a.y, b.x - a.x) },
      ]);
    }
  for (const list of rays.values()) list.sort((a, b) => a.angle - b.angle);
  const visited = new Set<string>(),
    rooms: RoomRegion[] = [];
  for (const wall of project.floor.walls)
    for (const start of [wall.start, wall.end]) {
      let from = start,
        current = wall;
      const points: Point[] = [],
        edges: typeof project.floor.walls = [],
        keys = new Set<string>();
      const initial = current.id + ":" + from;
      while (true) {
        const key = current.id + ":" + from;
        if (keys.has(key) || visited.has(key)) break;
        keys.add(key);
        visited.add(key);
        points.push(project.floor.nodes.find((n) => n.id === from)!);
        edges.push(current);
        const to = current.start === from ? current.end : current.start,
          list = rays.get(to)!;
        const reverse = list.findIndex((r) => r.wall.id === current.id);
        current = list[(reverse - 1 + list.length) % list.length].wall;
        from = to;
      }
      if (
        current.id + ":" + from !== initial ||
        points.length < 3 ||
        signedArea(points) <= 0
      )
        continue;
      if (new Set(edges.map((w) => w.id)).size !== edges.length) continue;
      const offset = edges.map((w, i) => {
        const a = points[i],
          b = points[(i + 1) % points.length],
          span = length(a, b),
          t = w.wallType === "divider" ? 0 : w.thickness / 2;
        return {
          a: {
            x: a.x - ((b.y - a.y) / span) * t,
            y: a.y + ((b.x - a.x) / span) * t,
          },
          d: { x: (b.x - a.x) / span, y: (b.y - a.y) / span },
        };
      });
      const boundary = offset.map((e, i) => {
        const prev = offset[(i - 1 + offset.length) % offset.length],
          cross = prev.d.x * e.d.y - prev.d.y * e.d.x;
        if (Math.abs(cross) < 1e-8) return e.a;
        const t =
          ((e.a.x - prev.a.x) * e.d.y - (e.a.y - prev.a.y) * e.d.x) / cross;
        return { x: prev.a.x + t * prev.d.x, y: prev.a.y + t * prev.d.y };
      });
      if (signedArea(boundary) <= 0) continue;
      const wallIds = edges.map((w) => w.id),
        key = roomKey(wallIds);
      rooms.push({
        key,
        wallIds,
        boundary,
        labelPoint: roomLabelPoint(boundary),
        area: signedArea(boundary) / FT ** 2,
        perimeter:
          boundary.reduce(
            (sum, a, i) => sum + length(a, boundary[(i + 1) % boundary.length]),
            0,
          ) / FT,
        settings: project.floor.rooms?.find(
          (r) => roomKey(r.boundaryWallIds) === key,
        ),
      });
    }
  return rooms;
}
export function updateRoom(
  project: Project,
  key: string,
  values: Pick<RoomSettings, "name" | "roomType" | "showLabel" | "notes">,
): Project {
  const room = detectRooms(project).find((r) => r.key === key);
  if (!room)
    throw new Error(
      "This room is no longer enclosed. Reconnect its walls before editing room settings.",
    );
  const next = clone(project),
    settings: RoomSettings = {
      id: room.settings?.id || uid(),
      boundaryWallIds: room.wallIds,
      ...values,
      name: values.name.trim(),
      roomType: values.roomType.trim(),
    };
  next.floor.rooms = [
    ...(next.floor.rooms || []).filter(
      (r) => roomKey(r.boundaryWallIds) !== key,
    ),
    settings,
  ];
  validateProject(next);
  return next;
}
