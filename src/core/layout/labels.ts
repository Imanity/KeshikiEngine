export interface LabelRequest {
  /** 同一标注在相邻帧中保持不变，用于沿用原来的位置 */
  id: string;
  /** 被标注的点，像素 */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 文字与该点的距离；null 表示文字以该点为中心 */
  gap: number | null;
  /** 越小越优先 */
  priority: number;
}

/** 像素坐标的矩形 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LabelPlacement {
  id: string;
  left: number;
  top: number;
  slot: number;
}

/** 文字相对标注点的方位（横、纵），依次尝试 */
const SLOTS = [
  [1, -1],
  [1, 0],
  [1, 1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
] as const;
/** 文字之间至少留出的空隙，像素 */
const MARGIN = 3;
/** 标注点重合（例如双星、星团与其中的星云）时只标更重要的一个，像素 */
const SAME_POINT = 7;

function position({ x, y, width, height, gap }: LabelRequest, slot: number) {
  if (gap === null) return { left: x - width / 2, top: y - height / 2 };
  const [across, down] = SLOTS[slot];
  const diagonal = across !== 0 && down !== 0;
  const reach = diagonal ? gap * Math.SQRT1_2 : gap;
  const left = across > 0 ? x + reach : across < 0 ? x - reach - width : x - width / 2;
  // 斜向时文字中线对准标注点的对角，左右时居中，上下时整体让开
  const shift = across === 0 ? reach + height / 2 : diagonal ? Math.max(reach, height * 0.4) : 0;
  return { left, top: y + down * shift - height / 2 };
}

/**
 * 按重要性依次放置，放不下的舍去，保证文字互不重叠且完整落在画面内。
 * 优先沿用上一帧的方位，避免平移时文字来回跳动。obstacles 为界面占用、不能放文字的区域。
 */
export function arrangeLabels(
  requests: LabelRequest[],
  width: number,
  height: number,
  previous: ReadonlyMap<string, LabelPlacement>,
  obstacles: readonly Box[] = [],
): Map<string, LabelPlacement> {
  const placed = new Map<string, LabelPlacement>();
  const boxes = [...obstacles];
  const anchors: LabelRequest[] = [];

  const fits = (left: number, top: number, right: number, bottom: number) =>
    left >= 0 &&
    top >= 0 &&
    right <= width &&
    bottom <= height &&
    boxes.every(
      (box) =>
        left >= box.right + MARGIN ||
        right <= box.left - MARGIN ||
        top >= box.bottom + MARGIN ||
        bottom <= box.top - MARGIN,
    );

  for (const request of requests.toSorted((a, b) => a.priority - b.priority)) {
    const { id, x, y, gap } = request;
    if (placed.has(id)) continue;
    if (gap !== null && anchors.some((other) => Math.hypot(other.x - x, other.y - y) < SAME_POINT))
      continue;
    const last = previous.get(id)?.slot ?? 0;
    const slots = gap === null ? [0] : [last, ...SLOTS.map((_, slot) => slot)];
    for (const slot of slots) {
      const { left, top } = position(request, slot);
      const [right, bottom] = [left + request.width, top + request.height];
      if (!fits(left, top, right, bottom)) continue;
      boxes.push({ left, top, right, bottom });
      if (gap !== null) anchors.push(request);
      placed.set(id, { id, left, top, slot });
      break;
    }
  }
  return placed;
}
