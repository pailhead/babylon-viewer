# Environment Intensity Design

## Goal

Add an environment-map intensity control to the existing Environment disclosure. The slider ranges from `0` to `2`, defaults to `1`, and affects both the visible skybox and the model's image-based lighting/reflections.

## Architecture

The feature follows the current environment data flow:

`SceneToolbar` slider -> `App` handler -> Zustand store -> `Viewer` API -> `EnvironmentController`.

`EnvironmentController` owns the Babylon-specific behavior. It stores the current intensity, clamps it to `0..2`, applies it to `scene.environmentIntensity` and `scene.iblIntensity`, and applies the same value to the generated skybox PBR material. The controller reapplies the value after environment map swaps, matching the existing blur behavior.

## UI

The existing Environment disclosure keeps its map selector and blur slider. A new `Intensity` slider appears in the same disclosure, using the shared `Slider` component with:

- `min=0`
- `max=2`
- `step=0.01`
- default displayed value `1.00`

## Testing

Automated tests cover:

- Store default/reset behavior for `environmentIntensity`.
- `EnvironmentController` applies default intensity when an environment first loads.
- `EnvironmentController.setIntensity()` clamps and updates both scene and skybox values.
- `Viewer` exposes `setEnvironmentIntensity` for the UI.
- Environment disclosure markup includes the Intensity slider controls.
