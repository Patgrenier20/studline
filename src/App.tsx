import {
  formatDisplay as formatImperial,
  parseDisplay as parseImperial,
} from "./ui/units";
import {
  api,
  cloudEnabled,
  openCloud,
  useCloud,
  type ProjectSummary,
} from "./storage/cloud";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  PanelTop,
  Square,
  Grid2X2,
  Magnet,
  Undo2,
  Redo2,
  FolderOpen,
  Save,
  Plus,
  Box,
  Layers,
  Download,
  Settings2,
  Check,
  ArrowUpRight,
  FileJson,
  LayoutTemplate,
  CornerDownRight,
} from "lucide-react";
import { useEditor, type Tool } from "./state/store";
import { PlanCanvas } from "./ui/PlanCanvas";
import { Properties, DimensionField } from "./ui/Properties";
import { Modal } from "./ui/Modal";
import { SpecificationDialogs } from "./ui/SpecificationDialogs";
import { CadMenus } from "./ui/CadMenus";
import { createProject, rectangle, type Project } from "./core/model";
import { useWorkspace } from "./state/workspace";
import {
  ArchitecturalTools,
  ProjectBrowser,
  ContextToolbar,
  LayerPanel,
  ViewTabs,
  ResizeHandle,
} from "./ui/Workspace";
import { bounds } from "./core/geometry";
import { feet, inches } from "./core/units";
import { importProject, listProjects, serialize } from "./storage/projects";
import "./styles.css";
const ModelView = lazy(() => import("./ui/ModelView"));
type Dialog = "new" | "open" | "room" | "settings" | "help" | null;
function IconButton({
  label,
  onClick,
  children,
  disabled = false,
  active = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      className={`icon-button ${active ? "active" : ""}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function ProjectDialog({
  kind,
  close,
}: {
  kind: Exclude<Dialog, null>;
  close: () => void;
}) {
  const ws = useWorkspace();
  const s = useEditor(),
    [name, setName] = useState("Untitled residence"),
    [width, setWidth] = useState("20'"),
    [depth, setDepth] = useState("16'"),
    [projectType, setProjectType] = useState("New construction"),
    [location, setLocation] = useState(""),
    [notes, setNotes] = useState(""),
    [floorName, setFloorName] = useState("Ground floor"),
    [elevation, setElevation] = useState(0),
    [template, setTemplate] = useState("blank"),
    [cloudProjects, setCloudProjects] = useState<ProjectSummary[]>([]),
    [error, setError] = useState(""),
    [projects, setProjects] = useState<Project[]>([]),
    [newDefaults, setNewDefaults] = useState(s.defaults),
    upload = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (kind === "open") {
      if (cloudEnabled()) {
        void api<ProjectSummary[]>("projects").then(setCloudProjects, (e) =>
          setError(e.message),
        );
        return;
      }
      try {
        setProjects(listProjects());
      } catch {
        setError(
          "Browser storage could not be accessed. You can still import a JSON file.",
        );
      }
    }
  }, [kind]);
  const titles = {
    new: "Start a new project",
    open: "Your projects",
    room: "Add a precise room",
    settings: "Global workspace settings",
    help: "A little guidance",
  };
  return (
    <Modal title={titles[kind]} onClose={close}>
      {kind === "new" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (e.currentTarget.querySelector('[aria-invalid="true"]')) {
              setError(
                "Correct the wall dimensions before creating the project.",
              );
              return;
            }
            try {
              let project = createProject(name);
              project.floor.name = floorName.trim() || "Ground floor";
              project.floor.elevation = elevation;
              project.setup = {
                projectType,
                location: location.trim(),
                notes: notes.trim(),
                wallHeight: newDefaults.height,
                wallThickness: newDefaults.thickness,
              };
              if (template === "rectangle") {
                const w = parseImperial(width),
                  d = parseImperial(depth);
                if (
                  w < feet(1) ||
                  d < feet(1) ||
                  w > feet(1000) ||
                  d > feet(1000)
                )
                  throw new Error(
                    "Starter room dimensions must be 1–1,000 feet.",
                  );
                project = rectangle(project, w, d, { x: 0, y: 0 }, newDefaults);
              }
              if (!s.replace(project))
                throw new Error(useEditor.getState().notice);
            } catch (error) {
              setError((error as Error).message);
              return;
            }
            close();
          }}
        >
          <p className="modal-intro">
            An empty plan, ready for your next residential project. Your
            existing projects stay saved.
          </p>
          <label className="field">
            <span>Project name</span>
            <input
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="field-row">
            <label className="field">
              <span>Project type</span>
              <select
                value={projectType}
                onChange={(e) => setProjectType(e.target.value)}
              >
                <option>New construction</option>
                <option>Renovation</option>
                <option>Addition</option>
                <option>Existing conditions</option>
                <option>Concept study</option>
              </select>
            </label>
            <label className="field">
              <span>Site or location (optional)</span>
              <input
                maxLength={160}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </label>
          </div>
          <label className="field">
            <span>Scope or notes (optional)</span>
            <textarea
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <div className="field-row">
            <label className="field">
              <span>Floor name</span>
              <input
                required
                maxLength={120}
                value={floorName}
                onChange={(e) => setFloorName(e.target.value)}
              />
            </label>
            <DimensionField
              label="Floor elevation"
              value={elevation}
              onChange={(n) => {
                if (Math.abs(n) > feet(1000))
                  throw new Error("Use an elevation within ±1,000 feet.");
                setElevation(n);
              }}
            />
          </div>
          <label className="field">
            <span>Starting plan</span>
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            >
              <option value="blank">Blank plan</option>
              <option value="rectangle">Rectangular room</option>
            </select>
          </label>
          {template === "rectangle" && (
            <div className="field-row">
              <label className="field">
                <span>Room width</span>
                <input
                  required
                  value={width}
                  onChange={(e) => setWidth(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Room depth</span>
                <input
                  required
                  value={depth}
                  onChange={(e) => setDepth(e.target.value)}
                />
              </label>
            </div>
          )}
          <div className="field-row">
            <DimensionField
              label="New wall height"
              value={newDefaults.height}
              onChange={(n) => {
                if (n < feet(1) || n > feet(30))
                  throw new Error("Use 1–30 feet.");
                setNewDefaults({ ...newDefaults, height: n });
              }}
            />
            <DimensionField
              label="New wall thickness"
              value={newDefaults.thickness}
              onChange={(n) => {
                if (n < inches(0.25) || n > inches(48))
                  throw new Error("Use 1/4–48 inches.");
                setNewDefaults({ ...newDefaults, thickness: n });
              }}
            />
          </div>
          <button className="primary full" type="submit">
            Create project <ArrowUpRight size={16} />
          </button>
        </form>
      )}
      {kind === "room" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const w = parseImperial(width),
                d = parseImperial(depth);
              if (w < feet(1) || d < feet(1))
                throw new Error("Use room dimensions of at least one foot.");
              const b = bounds(s.project),
                origin = s.project.floor.walls.length
                  ? { x: b.maxX + feet(4), y: b.minY }
                  : { x: 0, y: 0 };
              const next = rectangle(s.project, w, d, origin, s.defaults);
              if (!s.commit(next, "Create rectangular room"))
                throw new Error(useEditor.getState().notice);
              s.set({
                fitToken: s.fitToken + 1,
                selected: null,
                tool: "select",
                view: "plan",
              });
              close();
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          <p className="modal-intro">
            Create four connected walls with exact centerline dimensions. New
            rooms are placed beside existing geometry.
          </p>
          <div className="field-row">
            <label className="field">
              <span>Room width</span>
              <input
                aria-label="Room width"
                value={width}
                onChange={(e) => setWidth(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Room depth</span>
              <input
                aria-label="Room depth"
                value={depth}
                onChange={(e) => setDepth(e.target.value)}
              />
            </label>
          </div>
          <p className="field-hint">Try 16′, 192″, or 16′ 3 1/2″.</p>
          <button className="primary full" type="submit">
            Create four walls <Square size={15} />
          </button>
        </form>
      )}
      {kind === "open" && (
        <>
          {cloudEnabled() && (
            <div className="project-list">
              {cloudProjects.map((p) => (
                <button
                  key={p.id}
                  onClick={() =>
                    void openCloud(p.id).then(
                      (project) => {
                        s.replace(project, false);
                        close();
                      },
                      (e) => setError(e.message),
                    )
                  }
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
          <p className="modal-intro">
            {cloudEnabled()
              ? "Projects are stored in your account."
              : "Projects saved in this browser."}{" "}
            Import a Studline JSON file to continue work from another device.
          </p>
          <div className="project-list">
            {cloudEnabled() ? null : projects.length ? (
              projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    if (!s.replace(p)) {
                      setError(useEditor.getState().notice);
                      return;
                    }
                    close();
                  }}
                >
                  <div className="project-tile">
                    <LayoutTemplate size={25} />
                  </div>
                  <div>
                    <strong>{p.name}</strong>
                    <span>
                      {p.floor.walls.length} walls ·{" "}
                      {new Date(p.modifiedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <ArrowUpRight size={17} />
                </button>
              ))
            ) : (
              <p className="field-hint">No saved projects yet.</p>
            )}
          </div>
          <input
            ref={upload}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                if (file.size > 5_000_000)
                  throw new Error("Choose a JSON file smaller than 5 MB.");
                if (!s.replace(importProject(await file.text()))) {
                  setError(useEditor.getState().notice);
                  return;
                }
                close();
              } catch (err) {
                setError((err as Error).message);
                e.target.value = "";
              }
            }}
          />
          <button
            className="secondary full"
            onClick={() => upload.current?.click()}
          >
            <FileJson size={17} /> Import project JSON
          </button>
        </>
      )}
      {kind === "settings" && (
        <>
          <p className="modal-intro">
            Choose your units and drafting preferences. Bare numerical input
            uses the selected unit. Explicit unit suffixes work in every mode.
            Preferences are retained in this browser.
          </p>
          <label className="field">
            <span>Workspace unit of measure</span>
            <select
              aria-label="Workspace unit of measure"
              value={ws.unit}
              onChange={(e) =>
                ws.set({ unit: e.target.value as typeof ws.unit })
              }
            >
              <option value="imperial">Feet and inches</option>
              <option value="inches">Decimal inches</option>
              <option value="mm">Millimeters</option>
              <option value="cm">Centimeters</option>
              <option value="m">Meters</option>
            </select>
          </label>
          <DimensionField
            label="Grid spacing"
            value={s.grid}
            onChange={(n) => {
              if (n < 1 || n > inches(1200))
                throw new Error(
                  "Grid spacing must be positive and no more than 100 feet.",
                );
              s.set({ grid: n });
            }}
          />
          <label className="field">
            <span>Default wall tool</span>
            <select
              value={s.wallType}
              aria-label="Default wall tool"
              onChange={(e) =>
                s.set({ wallType: e.target.value as typeof s.wallType })
              }
            >
              <option value="exterior">Exterior — drywall / cladding</option>
              <option value="interior">Interior — drywall both sides</option>
              <option value="divider">Room divider — invisible in 3D</option>
            </select>
          </label>
          {[
            ["showGrid", "Show drawing grid"],
            ["snap", "Snap to grid and endpoints"],
            ["ortho", "Draw orthogonal walls"],
            ["dimensions", "Show wall dimensions"],
          ].map(([key, label]) => (
            <label className="toggle-row" key={key}>
              <span>{label}</span>
              <input
                type="checkbox"
                checked={s[key as "showGrid" | "snap" | "ortho" | "dimensions"]}
                onChange={(e) => s.set({ [key]: e.target.checked })}
              />
            </label>
          ))}
          <p className="field-hint">
            The visible grid simplifies as you zoom out; snap spacing stays
            exact.
          </p>
        </>
      )}
      {kind === "help" && (
        <>
          <p className="modal-intro">
            Precision tools for the first lines of a home.
          </p>
          <div className="shortcut-list">
            {[
              ["W", "Draw connected walls"],
              ["D / N", "Place door / window in a wall"],
              ["Type / L", "Enter a draft length immediately"],
              ["Tab", "Move from draft length to angle"],
              ["V", "Select and edit"],
              ["H", "Pan the plan"],
              ["M", "Measure two points"],
              ["Esc", "Finish or cancel drawing"],
              ["Ctrl / ⌘ Z", "Undo"],
              ["Ctrl / ⌘ Shift Z", "Redo"],
              [
                "Ctrl / ⌘ S",
                cloudEnabled()
                  ? "Save to your account"
                  : "Save to this browser",
              ],
              ["Delete", "Delete selected wall or opening"],
            ].map(([key, label]) => (
              <div key={key}>
                <span>{label}</span>
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
          <p className="field-hint">
            Click and drag to draw, or click and type a length. Click a wall
            dimension to edit it. Select a wall, then choose Specifications;
            double-click inside a closed room to name it. Body drags move walls
            parallel by default. Bare numbers mean inches; ft, in, mm, cm and m
            suffixes are accepted.
          </p>
          <div className="help-note">
            <strong>Architectural workspace · 0.5</strong>
            <p>
              One floor, straight walls, two-wall corner joins, and synchronized
              3D with door and window apertures. Click Door or Window, then a
              wall; select the symbol to edit its size, sill and offset. Roofs,
              cloud sync, and AI assistance are future milestones. Drawings are
              preliminary and have no code or structural certification.
            </p>
          </div>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
export default function App({ startNew = false }: { startNew?: boolean }) {
  const s = useEditor(),
    [dialog, setDialog] = useState<Dialog>(startNew ? "new" : null),
    cloudStatus = useCloud((x) => x.status),
    ws = useWorkspace(),
    showProperties = ws.showInspector;
  const setShowProperties = (value: boolean) =>
    ws.set({ showInspector: value });
  useEffect(() => {
    if (!cloudEnabled()) return;
    return useEditor.subscribe((state, previous) => {
      if (state.project.id !== previous.project.id) {
        history.replaceState(
          null,
          "",
          "/workspace?project=" + encodeURIComponent(state.project.id),
        );
      }
    });
  }, []);
  useEffect(() => {
    if (!s.saveError) return;
    const preventLoss = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [s.saveError]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const editing = (e.target as HTMLElement).matches(
        "input,textarea,select",
      );
      if (dialog || editing || useEditor.getState().specification) return;
      const st = useEditor.getState(),
        mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        st.redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        st.save();
        return;
      }
      if (mod) return;
      const tool: Record<string, Tool> = {
        v: "select",
        w: "wall",
        d: "door",
        n: "window",
        h: "pan",
        m: "measure",
      };
      if (tool[e.key.toLowerCase()])
        st.set({ tool: tool[e.key.toLowerCase()], view: "plan" });
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        st.remove();
      }
      if (e.key === "Escape") st.set({ selected: null });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [dialog]);
  function exportJSON() {
    const data = serialize(s.project),
      url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${s.project.name.replace(/[^a-z0-9-]/gi, "-")}.studline.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    s.set({ notice: "Project JSON exported. Keep this file as a backup." });
  }
  return (
    <div className={`app-shell ${showProperties ? "" : "hide-properties"}`}>
      <header className="app-header">
        <a
          className="brand"
          href={cloudEnabled() ? "/dashboard" : "/"}
          aria-label="Studline home"
        >
          <img src="/mark.svg" alt="" />
          <span>
            studline<span className="brand-period">.</span>
          </span>
        </a>
        <div className="project-title">
          <span className="project-label">RESIDENTIAL STUDIO</span>
          <strong>{s.project.name}</strong>
        </div>
        <span className={`save-status ${s.saveError ? "warning" : ""}`}>
          <span className="tiny-dot" />
          {s.saveError
            ? "Save needs attention"
            : cloudEnabled()
              ? cloudStatus || "Account workspace"
              : "Saved in browser"}
        </span>
        <div className="header-actions">
          <button onClick={() => setDialog("new")}>
            <Plus size={15} />
            <span>New</span>
          </button>
          <button onClick={() => setDialog("open")}>
            <FolderOpen size={15} />
            <span>Open</span>
          </button>
          <button className="save-button" onClick={s.save}>
            <Save size={15} />
            <span>Save project</span>
          </button>
          <IconButton label="Export project JSON" onClick={exportJSON}>
            <Download size={16} />
          </IconButton>
        </div>
      </header>
      <CadMenus
        onDialog={setDialog}
        onExport={exportJSON}
        onProperties={() => setShowProperties(!showProperties)}
      />
      <ArchitecturalTools onRoom={() => setDialog("room")} />
      <div className="workspace-toolbar">
        <div className="history-tools">
          <IconButton
            label="Undo"
            onClick={s.undo}
            disabled={!s.history.past.length}
          >
            <Undo2 size={17} />
          </IconButton>
          <IconButton
            label="Redo"
            onClick={s.redo}
            disabled={!s.history.future.length}
          >
            <Redo2 size={17} />
          </IconButton>
        </div>
        <div className="toolbar-separator" />
        <div className="floor-indicator">
          <Layers size={15} />
          <span>Ground floor</span>
          <small>01</small>
        </div>
        <div className="view-switch">
          <button
            className={s.view === "plan" ? "active" : ""}
            onClick={() => s.set({ view: "plan" })}
          >
            <Grid2X2 size={14} /> 2D plan
          </button>
          <button
            className={s.view === "model" ? "active" : ""}
            onClick={() => s.set({ view: "model" })}
          >
            <Box size={15} /> 3D model
          </button>
        </div>
        <div className="drawing-controls">
          <button
            className={s.ortho ? "active" : ""}
            aria-pressed={s.ortho}
            title="Keep drawn walls orthogonal"
            onClick={() => s.set({ ortho: !s.ortho })}
          >
            <CornerDownRight size={15} />
            <span>Ortho</span>
          </button>
          <button
            className={s.showGrid ? "active" : ""}
            title="Show or hide the 2D drawing grid"
            aria-pressed={s.showGrid}
            onClick={() =>
              s.set({
                showGrid: !s.showGrid,
                view: "plan",
                notice: s.showGrid
                  ? "Drawing grid hidden."
                  : "Drawing grid visible.",
              })
            }
          >
            <Grid2X2 size={15} />
            <span>Grid</span>
          </button>
          <button
            className={s.snap ? "active" : ""}
            title="Toggle snapping"
            aria-pressed={s.snap}
            onClick={() => s.set({ snap: !s.snap })}
          >
            <Magnet size={15} />
            <span>Snap</span>
          </button>
          <select
            aria-label="Grid spacing"
            value={s.grid}
            onChange={(e) => s.set({ grid: Number(e.target.value) })}
          >
            {[
              ...new Set([
                s.grid,
                ...(ws.unit === "mm" || ws.unit === "cm" || ws.unit === "m"
                  ? [50, 100, 250, 500, 1000].map((n) =>
                      Math.round((n / 25.4) * 64),
                    )
                  : [1, 3, 6, 12, 24].map(inches)),
              ]),
            ]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {formatImperial(n)}
                </option>
              ))}
          </select>
          <IconButton
            label="Global workspace settings"
            onClick={() => setDialog("settings")}
          >
            <Settings2 size={16} />
          </IconButton>
          <IconButton
            label="Toggle properties panel"
            active={showProperties}
            onClick={() => setShowProperties(!showProperties)}
          >
            <PanelTop size={16} />
          </IconButton>
        </div>
      </div>
      <div className="work-area">
        {ws.showBrowser && (
          <>
            <ProjectBrowser onOpen={() => setDialog("open")} />
            <ResizeHandle side="left" />
          </>
        )}
        <main className="drawing-area cad-drawing-area">
          <ViewTabs />
          <ContextToolbar />
          <div className={`view-panes ${ws.split ? "split" : ""}`}>
            {(s.view === "plan" || ws.split) && (
              <div className="view-pane">
                <PlanCanvas />
              </div>
            )}
            {(s.view !== "plan" || ws.split) && (
              <div className="view-pane">
                <Suspense
                  fallback={
                    <div className="scene-error">Preparing 3D model…</div>
                  }
                >
                  <ModelView orthographic={s.view === "overview"} />
                </Suspense>
              </div>
            )}
          </div>
        </main>
        {showProperties && (
          <>
            <ResizeHandle side="right" />
            <div className="inspector-dock" style={{ width: ws.rightWidth }}>
              <Properties />
              <LayerPanel />
            </div>
          </>
        )}
      </div>
      {s.saveError && (
        <div className="storage-warning" role="alert">
          {s.saveError}
          <button onClick={exportJSON}>Export JSON now</button>
        </div>
      )}
      <footer className="status-bar">
        <div>
          <span className="status-indicator" />
          {s.view !== "plan"
            ? "3D orbit"
            : s.tool === "select"
              ? "Select tool"
              : s.tool === "wall"
                ? "Wall tool"
                : s.tool === "door" || s.tool === "window"
                  ? `${s.tool === "door" ? "Door" : "Window"} tool`
                  : s.tool === "pan"
                    ? "Pan tool"
                    : "Measure tool"}
          <span className="status-notice" role="status">
            {s.notice}
          </span>
        </div>
        <div>
          <span className="coordinates">
            X {formatImperial(s.cursor.x)}
            <i />Y {formatImperial(s.cursor.y)}
          </span>
          <span className="status-divider" />
          <span>
            {ws.unit === "imperial"
              ? "Feet & inches"
              : ws.unit === "inches"
                ? "Inches"
                : ws.unit}
          </span>
          <span className={`snap-status ${s.snap ? "on" : ""}`}>
            {s.snap ? <Check size={12} /> : null}{" "}
            {s.snap ? "Snap on" : "Snap off"}
          </span>
        </div>
      </footer>
      <SpecificationDialogs />
      {dialog && (
        <ProjectDialog
          key={dialog}
          kind={dialog}
          close={() => setDialog(null)}
        />
      )}
    </div>
  );
}
