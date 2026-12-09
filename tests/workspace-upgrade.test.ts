import { describe, it, expect } from "vitest";
import {
  addWall,
  createProject,
  rectangle,
  DEFAULT_WALL,
  wallPoints,
  validateProject,
  length,
} from "../src/core/model";
import { connectIntersections } from "../src/core/topology";
import { detectRooms } from "../src/core/rooms";
import { addOpening } from "../src/core/openings";
import { feet, parseLength, formatLength } from "../src/core/units";
import { defaultFinishes } from "../src/core/materials";
import { wallFootprint } from "../src/core/geometry";
import { serialize, deserialize } from "../src/storage/projects";
const point = (x: number, y: number) => ({ x: feet(x), y: feet(y) });
describe("connected architectural walls", () => {
  it("splits a T junction and partitions an enclosure with an invisible boundary", () => {
    const shell = rectangle(createProject(), feet(20), feet(16));
    const p = connectIntersections(
      addWall(shell, point(10, 0), point(10, 16), {
        ...DEFAULT_WALL,
        ...{ wallType: "divider" as const },
      }),
    );
    expect(p.floor.walls).toHaveLength(7);
    expect(detectRooms(p)).toHaveLength(2);
    expect(detectRooms(p).map((r) => r.area)).toEqual([
      9.75 * 15.5,
      9.75 * 15.5,
    ]);
    expect(deserialize(serialize(p))).toEqual(p);
    expect(() =>
      addOpening(
        p,
        p.floor.walls.find((w) => w.wallType === "divider")!.id,
        "door",
        feet(2),
      ),
    ).toThrow(/dividers/);
  });
  it("welds an X intersection and remains idempotent", () => {
    let p = addWall(createProject(), point(0, 5), point(10, 5), DEFAULT_WALL);
    p = connectIntersections(
      addWall(p, point(5, 0), point(5, 10), DEFAULT_WALL),
    );
    expect(p.floor.walls).toHaveLength(4);
    const node = p.floor.nodes.find((n) => n.x === feet(5) && n.y === feet(5))!;
    expect(
      p.floor.walls.filter((w) => w.start === node.id || w.end === node.id),
    ).toHaveLength(4);
    expect(connectIntersections(p)).toEqual(p);
  });
  it("preserves an opening's world location when its host splits", () => {
    let p = addWall(createProject(), point(0, 0), point(20, 0), DEFAULT_WALL);
    p = addOpening(p, p.floor.walls[0].id, "door", feet(12));
    p = connectIntersections(
      addWall(p, point(10, 0), point(10, 10), DEFAULT_WALL),
    );
    const opening = p.floor.openings[0],
      host = p.floor.walls.find((w) => w.id === opening.wallId)!;
    expect(wallPoints(p, host)[0].x + opening.offset).toBe(feet(12));
    expect(() => validateProject(p)).not.toThrow();
  });
  it("rejects joins through openings without mutating the input", () => {
    let p = addWall(createProject(), point(0, 0), point(20, 0), DEFAULT_WALL);
    p = addOpening(p, p.floor.walls[0].id, "door", feet(9));
    const next = addWall(p, point(10, 0), point(10, 10), DEFAULT_WALL),
      raw = serialize(next);
    expect(() => connectIntersections(next)).toThrow(/opening/);
    expect(serialize(next)).toBe(raw);
  });
  it("miters unequal exterior and interior walls at their shared corner", () => {
    let p = addWall(createProject(), point(0, 0), point(10, 0), DEFAULT_WALL);
    p = connectIntersections(
      addWall(p, point(10, 0), point(10, 10), {
        ...DEFAULT_WALL,
        thickness: feet(0.375),
      }),
    );
    const a = wallFootprint(p, p.floor.walls[0]),
      b = wallFootprint(p, p.floor.walls[1]);
    expect(length(a[1], b[0])).toBeLessThan(0.01);
    expect(length(a[2], b[3])).toBeLessThan(0.01);
  });
  it("applies drywall and cladding defaults by type", () => {
    expect(defaultFinishes("interior").interior.kind).toBe("drywall");
    expect(defaultFinishes("interior").exterior.kind).toBe("drywall");
    expect(defaultFinishes("exterior").exterior.kind).toBe("siding");
  });
});
describe("workspace measurement units", () => {
  it("parses bare metric input in the selected unit and accepts explicit imperial dimensions", () => {
    expect(parseLength("1000", "mm")).toBe(parseLength("1 m"));
    expect(parseLength("12", "inches")).toBe(feet(1));
    expect(parseLength("2 ft", "mm")).toBe(feet(2));
    expect(formatLength(feet(1), "mm")).toBe("304.8 mm");
  });
});

import { useEditor } from "../src/state/store";
import { emptyHistory } from "../src/core/history";
import { vi } from "vitest";
it("keeps joined geometry reversible and saved through editor commits", () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i],
    getItem: (k: string) => data.get(k) || null,
    setItem: (k: string, v: string) => data.set(k, v),
  });
  try {
    const p = rectangle(createProject(), feet(20), feet(16));
    useEditor.setState({
      project: p,
      history: emptyHistory(),
      saveError: null,
    });
    const next = addWall(p, point(10, 0), point(10, 16), {
      ...DEFAULT_WALL,
      ...{ wallType: "divider" as const },
    });
    expect(useEditor.getState().commit(next, "Add divider")).toBe(true);
    const joined = useEditor.getState().project;
    expect(detectRooms(joined)).toHaveLength(2);
    useEditor.getState().undo();
    expect(useEditor.getState().project).toEqual(p);
    useEditor.getState().redo();
    expect(useEditor.getState().project).toEqual(joined);
    expect(JSON.parse(data.get("studline.project." + p.id)!)).toEqual(joined);
  } finally {
    vi.unstubAllGlobals();
  }
});
