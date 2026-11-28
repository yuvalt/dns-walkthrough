import { useId } from 'react';
import type { PlannedPicture } from '../plan.ts';

/** The words the picture draws itself, for translating. */
export interface StepPictureMessages {
  /** On something to leave alone. */
  notThis: string;
}

/** Props of `StepPicture`. */
export interface StepPictureProps {
  /** The step's picture, from `plan()`. */
  picture: PlannedPicture;
  /** What the picture shows, for screen readers. */
  alt: string;
  /** Its own words; English by default. */
  messages?: Partial<StepPictureMessages>;
  /** Extra class on the outer element. */
  className?: string;
  /**
   * Show only the part of the page around what the step rings, so it can be read at a small
   * size; true by default. False shows the whole page, as a larger view would.
   */
  crop?: boolean;
}

/** Room between a ringed place and its ring, in the picture's pixels: the ring sits outside it. */
const PAD = 12;

/** Room the crop keeps around the ringed places, as a share of their own size on each side. */
const ROOM = 0.35;

/** The narrowest crop, as a share of the page's width, so a small button keeps its context. */
const MIN_WIDTH = 0.45;

/** The flattest crop, as its height over its width. */
const MIN_ASPECT = 0.45;

const DEFAULTS: StepPictureMessages = { notThis: 'Not this' };

/** A rectangle in the picture's own pixels. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The part of the page to show: the ringed places with room around them, kept inside the page.
 * A place to leave alone does not count, so a large one never widens the crop back to the page.
 */
function cropAround(boxes: Box[], W: number, H: number): Box {
  if (boxes.length === 0) return { x: 0, y: 0, w: W, h: H };

  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));

  const w = Math.min(W, Math.max((right - left) * (1 + 2 * ROOM), W * MIN_WIDTH));
  const h = Math.min(H, Math.max((bottom - top) * (1 + 2 * ROOM), w * MIN_ASPECT));

  // Centred on the ringed places, then pushed back inside the page.
  const x = Math.min(Math.max((left + right) / 2 - w / 2, 0), W - w);
  const y = Math.min(Math.max((top + bottom) / 2 - h / 2, 0), H - h);
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

/**
 * A DNS host's page at one step: everything but the place to act dimmed, that place ringed,
 * what to leave alone marked, and the reader's own values written where the host shows them.
 */
export function StepPicture({ picture, alt, messages, className, crop = true }: StepPictureProps) {
  // useId's colons are not safe inside url(#…), on the server or in the browser.
  const maskId = `dw-mask${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const words = { ...DEFAULTS, ...messages };
  const W = picture.width;
  const H = picture.height;

  // Highlights in the picture's own pixels, with a little room around each.
  const boxes = picture.highlights.map((h) => ({
    kind: h.kind,
    label: h.label,
    x: h.rect[0] * W - PAD,
    y: h.rect[1] * H - PAD,
    w: h.rect[2] * W + 2 * PAD,
    h: h.rect[3] * H + 2 * PAD,
  }));
  const holes = boxes.filter((b) => b.kind !== 'ignore');
  const view = crop ? cropAround(holes, W, H) : { x: 0, y: 0, w: W, h: H };

  // The page is drawn at the scale that fits the crop to the frame, shifted so the crop shows.
  const placed = {
    width: `${(W / view.w) * 100}%`,
    left: `${(-view.x / view.w) * 100}%`,
    top: `${(-view.y / view.h) * 100}%`,
  };

  return (
    <figure
      className={['dw-picture', className].filter(Boolean).join(' ')}
      style={{ aspectRatio: `${view.w} / ${view.h}` }}
    >
      <img src={picture.src} alt={alt} width={W} height={H} style={placed} />
      <svg
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {picture.slots.map((s, i) => (
          <text
            key={i}
            x={s.at[0] * W}
            y={s.at[1] * H}
            className="dw-slot"
            fontSize={s.size}
            fontWeight={s.weight}
            style={s.color ? { fill: s.color } : undefined}
            dominantBaseline="central"
          >
            {s.text}
          </text>
        ))}

        {holes.length > 0 && (
          <>
            <defs>
              <mask id={maskId}>
                <rect width={W} height={H} fill="white" />
                {holes.map((b, i) => (
                  <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="black" />
                ))}
              </mask>
            </defs>
            <rect width={W} height={H} className="dw-dim" mask={`url(#${maskId})`} />
          </>
        )}

        {boxes.map((b, i) => {
          if (b.kind === 'ignore') {
            const label = b.label ? words[b.label] : '';
            return (
              <g key={i}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} className="dw-ignore" />
                {label && (
                  <g className="dw-ignore-label">
                    <rect x={b.x} y={b.y - 36} width={22 + label.length * 12} height={32} rx={6} />
                    <text x={b.x + 11} y={b.y - 13}>{label}</text>
                  </g>
                )}
              </g>
            );
          }
          if (b.kind === 'row') return <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={10} className="dw-row" />;
          return (
            <g key={i}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} className="dw-do" />
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} className="dw-do-inner" />
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
