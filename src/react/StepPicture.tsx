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
}

const PAD = 6;
const DEFAULTS: StepPictureMessages = { notThis: 'Not this' };

/**
 * A DNS host's page at one step: everything but the place to act dimmed, that place ringed,
 * what to leave alone marked, and the reader's own values written where the host shows them.
 */
export function StepPicture({ picture, alt, messages, className }: StepPictureProps) {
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

  return (
    <figure className={['dw-picture', className].filter(Boolean).join(' ')}>
      <img src={picture.src} alt={alt} width={W} height={H} />
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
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
