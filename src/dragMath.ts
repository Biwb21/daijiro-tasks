export function computeTargetIndex(
  pointerY: number,
  mids: number[],
  fromIndex: number
): number {
  if (mids.length === 0) return 0;
  let countBefore = 0;
  for (let i = 0; i < mids.length; i++) {
    if (i === fromIndex) continue;
    if (pointerY > mids[i]) {
      countBefore += 1;
    }
  }
  return Math.max(0, Math.min(mids.length - 1, countBefore));
}

export function computeShiftOffsets(
  fromIndex: number,
  toIndex: number,
  heights: number[],
  gap: number
): number[] {
  const offsets = new Array<number>(heights.length).fill(0);
  if (
    fromIndex < 0 ||
    fromIndex >= heights.length ||
    toIndex < 0 ||
    toIndex >= heights.length ||
    fromIndex === toIndex
  ) {
    return offsets;
  }

  const draggedSpan = heights[fromIndex] + gap;

  if (toIndex > fromIndex) {
    let fromShift = 0;
    for (let i = fromIndex + 1; i <= toIndex; i++) {
      offsets[i] = -draggedSpan;
      fromShift += heights[i] + gap;
    }
    offsets[fromIndex] = fromShift;
  } else {
    let fromShift = 0;
    for (let i = toIndex; i < fromIndex; i++) {
      offsets[i] = draggedSpan;
      fromShift -= heights[i] + gap;
    }
    offsets[fromIndex] = fromShift;
  }

  return offsets;
}
