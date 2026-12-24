import { type Aim, type CameraSetup, limitCamera, normalizeAim } from '../core/optics/camera.ts';
import { ACCENT, type Host, type ShotList } from './host.ts';
import type { SceneStore } from './scene.ts';

/** 只有一台相机、拍一张照片的应用 */
export function singleCamera(scene: SceneStore, camera: CameraSetup, aim: Aim): Host {
  let shots: ShotList = {
    group: 'single',
    camera,
    aims: [aim],
    selected: 0,
    colors: [ACCENT],
    labels: ['1'],
    route: false,
    movable: true,
  };
  const change = (next: Partial<ShotList>) => {
    shots = { ...shots, ...next };
    scene.setState({});
  };
  return {
    shots: () => shots,
    selectShot: () => {},
    changeAim: (next) => change({ aims: [normalizeAim({ ...shots.aims[0], ...next })] }),
    changeCamera: (next) => change({ camera: limitCamera({ ...shots.camera, ...next }) }),
    meteors: () => null,
  };
}
