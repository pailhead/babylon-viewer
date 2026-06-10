import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/instancedMesh"; // side-effect: registers Mesh.createInstance factory (throws until loaded)
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { groupMeshesBySignature } from "./signature";
import type { InstancingStats } from "../../state/store";

/** Collapses geometrically-identical, same-material meshes into InstancedMesh groups. Reversible. */
export class InstancingPass {
  applied = false;
  private records: { instance: InstancedMesh; original: Mesh }[] = [];

  apply(meshes: Mesh[], hashes: number[]): InstancingStats {
    if (this.applied) return { groupsInstanced: 0, instancesCreated: this.records.length };
    let groupsInstanced = 0;
    let instancesCreated = 0;
    for (const group of groupMeshesBySignature(meshes, hashes)) {
      if (group.length < 2) continue;
      groupsInstanced++;
      const source = group[0];
      for (let i = 1; i < group.length; i++) {
        const original = group[i];
        const instance = source.createInstance(`${original.name}__inst`);
        instance.rotationQuaternion = instance.rotationQuaternion ?? new Quaternion();
        original.computeWorldMatrix(true).decompose(instance.scaling, instance.rotationQuaternion, instance.position);
        original.setEnabled(false);
        this.records.push({ instance, original });
        instancesCreated++;
      }
    }
    this.applied = true;
    return { groupsInstanced, instancesCreated };
  }

  revert(): void {
    for (const { instance, original } of this.records) {
      instance.dispose();
      original.setEnabled(true);
    }
    this.records = [];
    this.applied = false;
  }
}
