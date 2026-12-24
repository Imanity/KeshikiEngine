import { afterEach, describe, expect, it } from 'vitest';
import { angleBetween, RAD } from '../core/math/vec3.ts';
import { cameraView } from '../core/optics/camera.ts';
import { ndcToDirection } from '../core/optics/projection.ts';
import { fakeScene } from '../state/fake-scene.ts';
import type { Host } from '../state/host.ts';
import { SkyControls } from './sky-controls.ts';
import { createTransition, viewFrom, viewpointOf } from './viewpoint.ts';

const [WIDTH, HEIGHT] = [1600, 900];
const SIZE = { width: WIDTH, height: HEIGHT };
const element = document.createElement('div');
element.style.cssText = `position:fixed;inset:0;width:${WIDTH}px;height:${HEIGHT}px`;
// 合成事件没有真实指针可供捕获
element.setPointerCapture = () => {};
document.body.append(element);
const taps: [number, number][] = [];
/** 按在画框的把手上时，记录指针经过的位置 */
let dragged: [number, number][] | null = null;
const { scene, host: camera } = fakeScene();
const { camera: CAMERA, aims } = camera.shots();
let movable = true;
const host: Host = { ...camera, shots: () => ({ ...camera.shots(), movable }) };
const controls = new SkyControls(element, scene, host, () => {}, {
  tap: (point) => taps.push(point),
  grab: () => dragged && ((point) => dragged?.push(point)),
  hover: () => {},
});

/** 光标处的天空方向，以及画面 */
const skyAt = (x: number, y: number) => {
  const frame = viewFrom(viewpointOf(scene.getState(), host, SIZE), SIZE);
  return { direction: ndcToDirection((x / WIDTH) * 2 - 1, 1 - (y / HEIGHT) * 2, frame), frame };
};

const settle = () => {
  let now = 0;
  while (controls.step(now, 16)) now += 16;
};

const pointer = (type: string, pointerId: number, x: number, y: number) =>
  element.dispatchEvent(new PointerEvent(type, { pointerId, clientX: x, clientY: y }));

const setViewfinder = (viewfinder: boolean) => scene.setState({ viewfinder });

afterEach(() => {
  movable = true;
  scene.setState(scene.getInitialState());
  host.changeCamera(CAMERA);
  host.changeAim(aims[0]);
});

it('滚轮缩放时，光标下的天空保持不动', () => {
  scene.setState({ pointing: { azimuth: 0.01, altitude: 60 * RAD, fov: 60 * RAD } });
  const cursor = [1200, 250] as const;
  const before = skyAt(...cursor).direction;
  element.dispatchEvent(
    new WheelEvent('wheel', { deltaY: -2500, clientX: cursor[0], clientY: cursor[1] }),
  );
  settle();

  const { direction, frame } = skyAt(...cursor);
  expect(frame.fov / RAD).toBeLessThan(2);
  expect(angleBetween(before, direction) / frame.pixelAngle).toBeLessThan(0.5);
});

it('双指张开时放大，且两指始终压住原来的天空', () => {
  scene.setState({ pointing: { azimuth: 3, altitude: 0.5, fov: 60 * RAD } });
  pointer('pointerdown', 1, 700, 450);
  pointer('pointerdown', 2, 900, 450);
  const before = skyAt(800, 450).direction;
  pointer('pointermove', 1, 600, 400);
  pointer('pointermove', 2, 1000, 400);

  const { direction, frame } = skyAt(800, 400);
  expect(frame.fov / RAD).toBeCloseTo(4 * (Math.atan(Math.tan(15 * RAD) / 2) / RAD), 6);
  expect(angleBetween(before, direction) / frame.pixelAngle).toBeLessThan(0.5);
  pointer('pointerup', 1, 600, 400);
  pointer('pointerup', 2, 1000, 400);
});

it('原地按下抬起为点击，拖动与双指不算', () => {
  taps.length = 0;
  pointer('pointerdown', 1, 700, 450);
  pointer('pointermove', 1, 703, 452);
  pointer('pointerup', 1, 703, 452);
  expect(taps).toEqual([[700, 450]]);

  pointer('pointerdown', 1, 700, 450);
  pointer('pointermove', 1, 760, 450);
  pointer('pointerup', 1, 700, 450);
  pointer('pointerdown', 1, 700, 450);
  pointer('pointerdown', 2, 900, 450);
  pointer('pointerup', 2, 900, 450);
  pointer('pointerup', 1, 700, 450);
  expect(taps).toHaveLength(1);
});

it('方向键转动视线，焦点在输入框时不响应', () => {
  const { azimuth } = scene.getState().pointing;
  const press = (target: EventTarget, type: string) =>
    target.dispatchEvent(new KeyboardEvent(type, { key: 'ArrowRight', bubbles: true }));

  const input = document.body.appendChild(document.createElement('input'));
  press(input, 'keydown');
  settle();
  expect(scene.getState().pointing.azimuth).toBe(azimuth);
  input.remove();

  press(document.body, 'keydown');
  controls.step(0, 16);
  press(document.body, 'keyup');
  settle();
  expect(scene.getState().pointing.azimuth).toBeGreaterThan(azimuth);
});

it('飞行结束时准确到达目标', () => {
  const destination = { azimuth: 4.65, altitude: -0.5, fov: 0.2 };
  scene.setState({ destination });
  settle();

  const { pointing } = scene.getState();
  expect(pointing.azimuth).toBeCloseTo(destination.azimuth, 9);
  expect(pointing.altitude).toBeCloseTo(destination.altitude, 9);
  expect(pointing.fov).toBeCloseTo(destination.fov, 9);
  expect(scene.getState().destination).toBeNull();
});

it('按在画框上拖动时，天空不动；第二指按下后恢复缩放', () => {
  const { pointing } = scene.getState();
  dragged = [];
  pointer('pointerdown', 1, 700, 450);
  pointer('pointermove', 1, 760, 430);
  expect(dragged).toEqual([[760, 430]]);
  expect(scene.getState().pointing).toEqual(pointing);

  pointer('pointerdown', 2, 900, 430);
  pointer('pointermove', 2, 1000, 430);
  expect(dragged).toHaveLength(1);
  expect(scene.getState().pointing.fov).toBeLessThan(pointing.fov);
  pointer('pointerup', 1, 760, 430);
  pointer('pointerup', 2, 1000, 430);
  dragged = null;
});

describe('取景器中', () => {
  it('照片可以占满与它同宽高比的窗口', () => {
    scene.setState({ viewfinder: true, finderFill: 1 });
    const size = { width: 900, height: 600 };
    const view = viewFrom(viewpointOf(scene.getState(), host, size), size);
    const photo = cameraView(CAMERA, aims[0]);
    expect(view.halfExtent[0]).toBeCloseTo(photo.halfExtent[0], 12);
    expect(view.halfExtent[1]).toBeCloseTo(photo.halfExtent[1], 12);
  });

  const shot = () => {
    const { camera, aims } = host.shots();
    return { camera, aim: aims[0] };
  };
  const wheel = (deltaY: number) => {
    element.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: 1200, clientY: 250 }));
    settle();
  };

  it('照片完整显示在窗口中，占宽或高的 76%', () => {
    setViewfinder(true);
    for (const portrait of [false, true]) {
      host.changeCamera({ portrait });
      const photo = cameraView(shot().camera, shot().aim).halfExtent;
      const { halfExtent } = skyAt(0, 0).frame;
      expect(Math.max(photo[0] / halfExtent[0], photo[1] / halfExtent[1])).toBeCloseTo(0.76, 9);
    }
  });

  it('滚轮改变焦距而不改变指向，且不超出范围', () => {
    setViewfinder(true);
    const { aim } = shot();
    wheel(-600);
    expect(shot().camera.focalLengthMm).toBeGreaterThan(40);
    wheel(-20_000);
    expect(shot().camera.focalLengthMm).toBeCloseTo(1200, 3);
    wheel(40_000);
    expect(shot().camera.focalLengthMm).toBeCloseTo(8, 3);
    expect(shot().aim).toEqual(aim);
  });

  it('相机倾斜时拖动，手指仍压住原来的天空', () => {
    setViewfinder(true);
    host.changeAim({ altitude: 0.6, roll: 0.5 });
    const before = skyAt(700, 450).direction;
    pointer('pointerdown', 1, 700, 450);
    pointer('pointermove', 1, 780, 380);
    const { direction, frame } = skyAt(780, 380);
    expect(angleBetween(before, direction) / frame.pixelAngle).toBeLessThan(0.5);
    expect(shot().aim.roll).toBe(0.5);
    pointer('pointerup', 1, 780, 380);
  });

  it('由求解得出的指向不能拖动', () => {
    movable = false;
    setViewfinder(true);
    const before = shot().aim;
    pointer('pointerdown', 1, 700, 450);
    pointer('pointermove', 1, 780, 380);
    pointer('pointerup', 1, 780, 380);
    settle();
    expect(shot().aim).toEqual(before);
  });
});

it('进出取景器时画面连续变化，可中途折返', () => {
  const transition = createTransition(host);
  const show = (now: number) => transition(scene.getState(), SIZE, now).viewpoint;
  const browsing = show(0);
  setViewfinder(true);
  expect(show(100)).toEqual(browsing);
  expect(show(450).k).toBeCloseTo(0.5, 9);
  setViewfinder(false);
  expect(show(460).k).toBeCloseTo(0.5, 9);
  expect(show(1500)).toEqual({ ...scene.getState().pointing, k: 1, roll: 0, finder: 0 });
});
