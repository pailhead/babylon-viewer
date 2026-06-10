# Decision — No Web Workers (Main-Thread Only)

> **Status: REJECTED — this phase is not built.** The viewer is main-thread only. This file
> records *why* there is no worker phase, so the decision is auditable next to the other plans.
> (It originally proposed a "Phase 2 — Worker Harness + Transferables"; that direction is dropped.)

**Decision:** The viewer does **no off-thread processing of its own**. Geometry handling,
optimization passes (honor-declared-instancing + merge-by-material), selection, and editing all
run on the main thread.

## Why

1. **The only off-thread candidate disappeared.** A worker was only ever justified by
   geometry-signature *hashing* — to detect duplicate geometry and group it for instancing. The
   current draw-call strategy ([draw-call-reduction plan](2026-06-10-phase-5-instancer.md), spec
   §6.1–6.2) **honors the instancing the glTF already declares and merges everything else by
   material**. Merging groups by *material id*, not geometry — **there is no hash to compute**, on
   or off the main thread.

2. **Even when hashing existed, the worker lost.** A benchmark (inline vs. transferred FNV-1a
   hashing) measured ~**2 ms** of compute against ~**80 ms** of `postMessage` round-trip for a
   heavy model. The transfer dominated; off-loading 2 ms of work behind 80 ms of plumbing is a net
   loss. (`postMessage(buf, [buf])` also *detaches* the sender's `ArrayBuffer`, forcing
   copy-then-transfer or `SharedArrayBuffer` + COOP/COEP headers — complexity with no payoff.)

3. **OffscreenCanvas is a non-goal** (spec §13). Running Babylon entirely in a worker fights the
   editing/picking UX, which is the bonus we care about.

4. **We already get the off-thread wins for free.** Babylon runs **KTX2 transcode** and
   **Draco/meshopt decode** in its own internal worker pools during load. That is the only
   off-thread work that helps this app, and it requires nothing from us.

## What this removes from the plan

- No `WorkerBridge`, no `geometryWorker`, no transferable harness, no `hashBench` store slice or
  `WorkerPanel`.
- No `SharedArrayBuffer`, no COOP/COEP cross-origin-isolation headers (so no special Vite
  `server.headers` / prod-header deployment note is needed).
- No "worker-side glb parse" stretch goal.

## Build-order impact

The revised, main-thread-only build order (spec §9) drops the worker slot entirely:
measurement spine → LogicalScene + hierarchy + selection → editing → **draw-call reduction
(honor instancing + merge)** → texture compression → culling → tail. Nothing here depends on a
worker.

**Reconsider only if** a future, genuinely heavy main-thread pass appears (e.g. CPU mesh
decimation for LOD over a multi-million-triangle asset) where the compute clearly exceeds the
transfer cost. Until then: main thread.
