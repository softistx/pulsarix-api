// Where a field placed on the page as a reader sees it falls in PDF space.
// A field is in fractions of the displayed page (rotation applied, crop box
// respected), origin top left; PDF space is unrotated, origin bottom left.

export interface PageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type QuarterTurn = 0 | 90 | 180 | 270;

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function quarterTurn(angle: number): QuarterTurn {
  const turn = ((Math.round(angle / 90) % 4) + 4) % 4;
  return ([0, 90, 180, 270] as const)[turn] ?? 0;
}

// One displayed point, as fractions, in PDF space.
function pointOf(box: PageBox, turn: QuarterTurn, u: number, v: number) {
  const { x, y, width, height } = box;
  if (turn === 90) return { x: x + v * width, y: y + u * height };
  if (turn === 180) return { x: x + width - u * width, y: y + v * height };
  if (turn === 270) {
    return { x: x + width - v * width, y: y + height - u * height };
  }
  return { x: x + u * width, y: y + height - v * height };
}

// The rectangle a field covers, in PDF space.
export function pdfRect(box: PageBox, turn: QuarterTurn, area: Area) {
  const a = pointOf(box, turn, area.x, area.y);
  const b = pointOf(box, turn, area.x + area.width, area.y + area.height);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

// What pdf-lib's `addToPage` takes for a widget that covers `rect` and reads
// upright on a page displayed turned by `turn`: its size as displayed, and the
// corner it rotates around.
export function widgetPlacement(rect: Area, turn: QuarterTurn) {
  const { x, y, width, height } = rect;
  if (turn === 90) {
    return { x: x + width, y, width: height, height: width };
  }
  if (turn === 180) return { x: x + width, y: y + height, width, height };
  if (turn === 270) {
    return { x, y: y + height, width: height, height: width };
  }
  return { x, y, width, height };
}

// The part of the media box a reader shows: the crop box within it.
export function shownBox(media: PageBox, crop: PageBox): PageBox {
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const right = Math.min(media.x + media.width, crop.x + crop.width);
  const top = Math.min(media.y + media.height, crop.y + crop.height);
  return right > x && top > y
    ? { x, y, width: right - x, height: top - y }
    : media;
}
