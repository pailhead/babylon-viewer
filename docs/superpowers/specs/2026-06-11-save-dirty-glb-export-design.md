# Save Dirty GLB Export Design

## Goal

Add a real Save control to the viewer toolbar. The button is disabled until the loaded model has user-made scene edits, then exports the modified scene as a `.glb` download and clears the unsaved state after a successful save.

## Current Context

- `SceneToolbar` already owns the right-side icon button stack and supports disabled buttons.
- `useViewerStore` tracks load, selection, hierarchy, and environment state, but has no dirty flag.
- `Viewer` owns the loaded `AssetContainer`, selection/gizmo, hierarchy hide/delete mutations, and scene rendering.
- Gizmo transforms are currently applied directly through Babylon node transforms. The current implementation re-parents selected meshes to a pivot while selected, then restores parents on detach/selection change.
- `@babylonjs/serializers` is not installed yet. A real `.glb` export needs it.

## Behavior

- A Save icon button appears in the existing toolbar.
- Save is disabled when:
  - no model is ready,
  - there are no unsaved model edits,
  - or a save is already in progress.
- Loading a preset/custom model resets unsaved changes.
- A successful save resets unsaved changes.
- Failed saves leave unsaved changes intact.
- View-only operations do not mark the model dirty:
  - camera frame,
  - environment visibility/blur/intensity/map changes,
  - wireframe toggle,
  - selection changes.

## Dirty Sources

The first implementation marks the model dirty for scene mutations that change the exported model:

- Gizmo transform edits, reported when a gizmo drag ends.
- Hierarchy hide-subtree actions.
- Hierarchy delete-subtree actions.

Future material/property editors should reuse the same store action.

## Export

Add `@babylonjs/serializers` and expose `Viewer.saveGlb(fileName?: string): Promise<void>`.

The export must:

- temporarily ensure the gizmo pivot is detached so selected mesh transforms are baked onto the original scene nodes before export,
- exclude environment skybox/background meshes,
- export the current model scene to GLB using Babylon's `GLTF2Export.GLBAsync`,
- trigger a browser download,
- avoid changing selection as a side effect.

The downloaded filename defaults to `modified-model.glb`.

## UI

Use the toolbar's existing `ToolButton` pattern and add a save/download icon. The tooltip communicates the current action or disabled reason through the accessible label, while keeping the UI icon-only.

The button visually follows existing toolbar disabled styling. No new panel is needed.

## State

Extend the Zustand store with:

- `hasUnsavedChanges: boolean`
- `saveInProgress: boolean`
- `markUnsavedChanges(): void`
- `clearUnsavedChanges(): void`
- `setSaveInProgress(on: boolean): void`

Reset `hasUnsavedChanges` and `saveInProgress` on load/reset paths.

## Testing

- Store tests:
  - dirty starts false,
  - `markUnsavedChanges` sets it true,
  - `clearUnsavedChanges` resets it false,
  - load/reset paths clear dirty and save-in-progress state.
- Toolbar tests:
  - Save renders disabled when clean,
  - Save renders enabled when dirty and ready,
  - Save renders disabled while saving.
- Viewer API test:
  - `Viewer.prototype.saveGlb` exists.

Manual verification should confirm:

- Save starts disabled after loading.
- Moving selected geometry with the gizmo enables Save.
- Hiding/deleting from the hierarchy enables Save.
- Saving downloads a `.glb` and disables Save again.
