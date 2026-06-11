import { describe, it, expect, afterEach } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Observable } from "@babylonjs/core/Misc/observable";
import { TransmissionBackdrop } from "./TransmissionBackdrop";

let engine: NullEngine | null = null;

afterEach(() => {
  engine?.dispose();
  engine = null;
});

/** Stand-in for the transmission opaque target — the backdrop only touches its two bind observables,
 *  its setRenderingOrder, and its samples. */
function makeFakeTarget() {
  return {
    samples: 4,
    setRenderingOrder: () => {},
    onBeforeBindObservable: new Observable<unknown>(),
    onAfterUnbindObservable: new Observable<unknown>(),
  };
}

function setup(target?: ReturnType<typeof makeFakeTarget>) {
  engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new ArcRotateCamera("cam", 0, 0, 10, Vector3.Zero(), scene);
  if (target) {
    (scene as unknown as { _transmissionHelper: unknown })._transmissionHelper = {
      getOpaqueTarget: () => target,
    };
  }
  return { scene, camera };
}

const backdrops = (scene: Scene) => scene.meshes.filter((m) => m.name === "transmissionEnvBackdrop");

describe("TransmissionBackdrop", () => {
  it("creates no backdrop until a transmissive material exists", () => {
    const { scene, camera } = setup();
    const backdrop = new TransmissionBackdrop(scene, camera);

    backdrop.refresh();

    expect(backdrops(scene)).toHaveLength(0);
    expect(() => backdrop.dispose()).not.toThrow();
  });

  it("creates a depth-write-free, initially-hidden backdrop and drops the target MSAA", () => {
    const target = makeFakeTarget();
    const { scene, camera } = setup(target);
    const backdrop = new TransmissionBackdrop(scene, camera);

    backdrop.refresh();

    const [box] = backdrops(scene);
    expect(box).toBeTruthy();
    expect(box.isVisible).toBe(false); // never drawn in the main pass
    expect(box.material?.disableDepthWrite).toBe(true);
    expect(backdrop.isBackdropMesh(box)).toBe(true);
    expect(target.samples).toBe(1);
  });

  it("shows the backdrop only while the transmission target renders", () => {
    const target = makeFakeTarget();
    const { scene, camera } = setup(target);
    const backdrop = new TransmissionBackdrop(scene, camera);
    backdrop.refresh();
    const [box] = backdrops(scene);

    target.onBeforeBindObservable.notifyObservers(target);
    expect(box.isVisible).toBe(true); // on for the target pass

    target.onAfterUnbindObservable.notifyObservers(target);
    expect(box.isVisible).toBe(false); // off again for the main pass
  });

  it("is idempotent across loads — one backdrop, no duplicate observers", () => {
    const target = makeFakeTarget();
    const { scene, camera } = setup(target);
    const backdrop = new TransmissionBackdrop(scene, camera);

    backdrop.refresh();
    backdrop.refresh();

    expect(backdrops(scene)).toHaveLength(1);
    expect(target.onBeforeBindObservable.observers).toHaveLength(1);
  });

  it("dispose removes the backdrop and stops toggling it", () => {
    const target = makeFakeTarget();
    const { scene, camera } = setup(target);
    const backdrop = new TransmissionBackdrop(scene, camera);
    backdrop.refresh();

    backdrop.dispose();

    expect(backdrops(scene)).toHaveLength(0);
    expect(() => target.onBeforeBindObservable.notifyObservers(target)).not.toThrow();
  });
});
