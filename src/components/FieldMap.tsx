"use client";

import { useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import { fields as defaultFields } from "@/mocks";
import type { FieldPlot } from "@/mocks/types";

export type PlotRect = {
  mapX: number;
  mapY: number;
  mapWidth: number;
  mapHeight: number;
};

const SVG_WIDTH = 520;
const SVG_HEIGHT = 400;
const MIN_X = 16;
const MIN_Y = 38;
const MAX_X = 504;
const MAX_Y = 362;
const MIN_W = 72;
const MIN_H = 54;
const GRID = 4;

const DEFAULT_RECTS: Record<string, PlotRect> = {
  "field-a": { mapX: 48, mapY: 50, mapWidth: 204, mapHeight: 148 },
  "field-b": { mapX: 280, mapY: 52, mapWidth: 184, mapHeight: 150 },
  "field-c": { mapX: 68, mapY: 222, mapWidth: 204, mapHeight: 132 },
};

const FALLBACK_SLOTS: PlotRect[] = [
  { mapX: 306, mapY: 232, mapWidth: 96, mapHeight: 62 },
  { mapX: 408, mapY: 232, mapWidth: 88, mapHeight: 62 },
  { mapX: 306, mapY: 300, mapWidth: 96, mapHeight: 58 },
  { mapX: 408, mapY: 300, mapWidth: 88, mapHeight: 58 },
  { mapX: 48, mapY: 54, mapWidth: 188, mapHeight: 140 },
  { mapX: 262, mapY: 54, mapWidth: 188, mapHeight: 140 },
  { mapX: 48, mapY: 214, mapWidth: 188, mapHeight: 136 },
];

function snap(value: number) {
  return Math.round(value / GRID) * GRID;
}

function clampRect(rect: PlotRect): PlotRect {
  const width = Math.max(MIN_W, Math.min(MAX_X - MIN_X, snap(rect.mapWidth)));
  const height = Math.max(MIN_H, Math.min(MAX_Y - MIN_Y, snap(rect.mapHeight)));
  const x = Math.max(MIN_X, Math.min(MAX_X - width, snap(rect.mapX)));
  const y = Math.max(MIN_Y, Math.min(MAX_Y - height, snap(rect.mapY)));
  return { mapX: x, mapY: y, mapWidth: width, mapHeight: height };
}

function getPlotRect(field: FieldPlot, index: number): PlotRect {
  if (
    typeof field.mapX === "number" &&
    typeof field.mapY === "number" &&
    typeof field.mapWidth === "number" &&
    typeof field.mapHeight === "number"
  ) {
    return clampRect({
      mapX: field.mapX,
      mapY: field.mapY,
      mapWidth: field.mapWidth,
      mapHeight: field.mapHeight,
    });
  }
  if (DEFAULT_RECTS[field.id]) {
    return DEFAULT_RECTS[field.id];
  }
  return FALLBACK_SLOTS[index % FALLBACK_SLOTS.length];
}

function moistureFill(pct: number, selected: boolean) {
  if (pct < 35) {
    return selected ? "rgba(200, 62, 43, 0.28)" : "rgba(200, 62, 43, 0.16)";
  }
  if (pct < 45) {
    return selected ? "rgba(184, 137, 46, 0.28)" : "rgba(184, 137, 46, 0.16)";
  }
  return selected ? "rgba(35, 79, 50, 0.30)" : "rgba(35, 79, 50, 0.16)";
}

function moistureStroke(pct: number, selected: boolean) {
  if (selected) return "var(--ink)";
  if (pct < 35) return "var(--vermilion)";
  return "rgba(22, 21, 20, 0.55)";
}

function displayName(
  field: FieldPlot,
  t: (key: string, vars?: Record<string, string | number>) => string,
) {
  const defaultField = defaultFields.find((d) => d.id === field.id);
  if (defaultField && field.name !== defaultField.name) {
    return field.name;
  }
  const key = `field.${field.id}.name`;
  const value = t(key);
  return value === key ? field.name : value;
}

function displayCrop(
  field: FieldPlot,
  t: (key: string, vars?: Record<string, string | number>) => string,
) {
  const defaultField = defaultFields.find((d) => d.id === field.id);
  if (defaultField && field.crop !== defaultField.crop) {
    return field.crop;
  }
  const key = `field.${field.id}.crop`;
  const value = t(key);
  return value === key ? field.crop : value;
}

type DragSession = {
  id: string;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  origin: PlotRect;
};

export function FieldMap({
  fields,
  selectedId,
  onSelect,
  onUpdateGeometry,
}: {
  fields: FieldPlot[];
  selectedId: string;
  onSelect: (id: string) => void;
  onUpdateGeometry?: (id: string, rect: PlotRect) => void;
}) {
  const { t } = useLocale();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const [liveDrag, setLiveDrag] = useState<{ id: string; rect: PlotRect } | null>(
    null,
  );

  function toSvgPoint(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * SVG_WIDTH,
      y: ((clientY - rect.top) / rect.height) * SVG_HEIGHT,
    };
  }

  function startDrag(
    event: React.PointerEvent<Element>,
    id: string,
    mode: "move" | "resize",
    origin: PlotRect,
  ) {
    event.stopPropagation();
    onSelect(id);
    if (!onUpdateGeometry) return;

    const pt = toSvgPoint(event.clientX, event.clientY);
    dragRef.current = { id, mode, startX: pt.x, startY: pt.y, origin };
    setLiveDrag({ id, rect: origin });
    svgRef.current?.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const session = dragRef.current;
    if (!session) return;
    const pt = toSvgPoint(event.clientX, event.clientY);
    const dx = pt.x - session.startX;
    const dy = pt.y - session.startY;

    const next =
      session.mode === "move"
        ? clampRect({
            ...session.origin,
            mapX: session.origin.mapX + dx,
            mapY: session.origin.mapY + dy,
          })
        : clampRect({
            ...session.origin,
            mapWidth: session.origin.mapWidth + dx,
            mapHeight: session.origin.mapHeight + dy,
          });

    setLiveDrag({ id: session.id, rect: next });
  }

  function finishDrag(event: React.PointerEvent<SVGSVGElement>) {
    const session = dragRef.current;
    if (!session) return;
    dragRef.current = null;
    try {
      svgRef.current?.releasePointerCapture?.(event.pointerId);
    } catch {
      // Ignore if pointer capture wasn't active.
    }

    const finalRect =
      liveDrag && liveDrag.id === session.id ? liveDrag.rect : session.origin;
    setLiveDrag(null);

    if (
      onUpdateGeometry &&
      (finalRect.mapX !== session.origin.mapX ||
        finalRect.mapY !== session.origin.mapY ||
        finalRect.mapWidth !== session.origin.mapWidth ||
        finalRect.mapHeight !== session.origin.mapHeight)
    ) {
      onUpdateGeometry(session.id, finalRect);
    }
  }

  return (
    <div className="space-y-3">
      <div className="border border-[var(--ink)] bg-[var(--parchment)]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={t("field.mapLabel")}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        >
          <defs>
            <pattern id="mapDots" width="12" height="12" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.8" fill="rgba(22,21,20,0.08)" />
            </pattern>
            <pattern id="cropRows" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M0 9 H10" stroke="rgba(35,79,50,0.18)" strokeWidth="1" />
            </pattern>
          </defs>

          <rect x="0" y="0" width="520" height="400" fill="var(--newsprint)" />
          <rect x="0" y="0" width="520" height="400" fill="url(#mapDots)" />

          <path
            d="M20 390 L300 372 L500 382"
            fill="none"
            stroke="rgba(22,21,20,0.35)"
            strokeWidth="10"
            strokeLinecap="square"
          />
          <path
            d="M20 390 L300 372 L500 382"
            fill="none"
            stroke="rgba(243,239,230,0.7)"
            strokeWidth="2"
            strokeDasharray="6 8"
          />

          <path
            d="M300 40 L312 370"
            fill="none"
            stroke="rgba(56, 120, 160, 0.45)"
            strokeWidth="7"
          />
          <path
            d="M300 40 L312 370"
            fill="none"
            stroke="rgba(56, 120, 160, 0.75)"
            strokeWidth="2"
            strokeDasharray="4 6"
          />

          {fields.map((field, index) => {
            const baseRect = getPlotRect(field, index);
            const rect =
              liveDrag && liveDrag.id === field.id ? liveDrag.rect : baseRect;
            const selected = selectedId === field.id;
            const cx = rect.mapX + rect.mapWidth / 2;
            const cy = rect.mapY + rect.mapHeight / 2;
            const name = displayName(field, t);
            const crop = displayCrop(field, t);
            const compact = rect.mapWidth < 120 || rect.mapHeight < 86;
            const maxChars = Math.max(8, Math.floor(rect.mapWidth / 9));
            const label =
              name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;

            return (
              <g key={field.id}>
                <rect
                  x={rect.mapX}
                  y={rect.mapY}
                  width={rect.mapWidth}
                  height={rect.mapHeight}
                  fill={moistureFill(field.moisturePct, selected)}
                  stroke={moistureStroke(field.moisturePct, selected)}
                  strokeWidth={selected ? 2.75 : 1.75}
                  style={{ cursor: onUpdateGeometry ? "grab" : "pointer" }}
                  onPointerDown={(e) => startDrag(e, field.id, "move", rect)}
                />
                <rect
                  x={rect.mapX}
                  y={rect.mapY}
                  width={rect.mapWidth}
                  height={rect.mapHeight}
                  fill="url(#cropRows)"
                  opacity={0.55}
                  pointerEvents="none"
                />
                <text
                  x={cx}
                  y={compact ? cy - 6 : cy - 12}
                  textAnchor="middle"
                  className="fill-[var(--ink)]"
                  style={{
                    fontSize: compact ? 10 : 12.5,
                    fontWeight: 700,
                    fontFamily: "var(--font-body)",
                    pointerEvents: "none",
                  }}
                >
                  {label}
                </text>
                {!compact ? (
                  <text
                    x={cx}
                    y={cy + 4}
                    textAnchor="middle"
                    className="fill-[var(--muted)]"
                    style={{
                      fontSize: 10,
                      fontFamily: "var(--font-mono)",
                      pointerEvents: "none",
                    }}
                  >
                    {crop}
                  </text>
                ) : null}
                <rect
                  x={cx - 24}
                  y={compact ? cy + 4 : cy + 12}
                  width="48"
                  height="17"
                  fill={selected ? "var(--ink)" : "var(--newsprint)"}
                  stroke="var(--ink)"
                  strokeWidth="1.25"
                  pointerEvents="none"
                />
                <text
                  x={cx}
                  y={compact ? cy + 16 : cy + 24}
                  textAnchor="middle"
                  fill={selected ? "var(--newsprint)" : "var(--ink)"}
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    fontFamily: "var(--font-mono)",
                    pointerEvents: "none",
                  }}
                >
                  {field.moisturePct}%
                </text>

                {selected && onUpdateGeometry ? (
                  <g
                    style={{ cursor: "nwse-resize" }}
                    onPointerDown={(e) => startDrag(e, field.id, "resize", rect)}
                  >
                    <rect
                      x={rect.mapX + rect.mapWidth - 14}
                      y={rect.mapY + rect.mapHeight - 14}
                      width="14"
                      height="14"
                      fill="var(--ink)"
                      stroke="var(--newsprint)"
                      strokeWidth="1"
                    />
                    <path
                      d={`M${rect.mapX + rect.mapWidth - 10} ${rect.mapY + rect.mapHeight - 4} L${rect.mapX + rect.mapWidth - 4} ${rect.mapY + rect.mapHeight - 10}`}
                      stroke="var(--newsprint)"
                      strokeWidth="1.5"
                      pointerEvents="none"
                    />
                  </g>
                ) : null}
              </g>
            );
          })}

          <g transform="translate(458, 28)">
            <rect x="0" y="0" width="44" height="44" fill="var(--newsprint)" stroke="var(--ink)" />
            <polygon points="22,8 26,22 22,20 18,22" fill="var(--vermilion)" />
            <polygon points="22,36 26,22 22,24 18,22" fill="rgba(22,21,20,0.35)" />
            <text
              x="22"
              y="14"
              textAnchor="middle"
              fill="var(--ink)"
              style={{ fontSize: 8, fontWeight: 700, fontFamily: "var(--font-mono)" }}
            >
              N
            </text>
          </g>

          <text
            x="24"
            y="28"
            className="fill-[var(--ink)]"
            style={{ fontSize: 10, letterSpacing: "0.12em", fontFamily: "var(--font-mono)" }}
          >
            {t("field.mapLegendTitle")}
          </text>
        </svg>
      </div>

      <div className="flex flex-wrap gap-3 text-xs font-semibold text-[var(--ink)]">
        <span className="inline-flex items-center gap-2 border border-[var(--ink)] bg-[var(--newsprint)] px-2 py-1">
          <span className="inline-block h-3 w-3 border border-[var(--ink)] bg-[rgba(35,79,50,0.25)]" />
          {t("field.legendOk")}
        </span>
        <span className="inline-flex items-center gap-2 border border-[var(--ink)] bg-[var(--newsprint)] px-2 py-1">
          <span className="inline-block h-3 w-3 border border-[var(--ink)] bg-[rgba(184,137,46,0.28)]" />
          {t("field.legendWatch")}
        </span>
        <span className="inline-flex items-center gap-2 border border-[var(--ink)] bg-[var(--newsprint)] px-2 py-1">
          <span className="inline-block h-3 w-3 border border-[var(--ink)] bg-[rgba(200,62,43,0.25)]" />
          {t("field.legendDry")}
        </span>
        <span className="inline-flex items-center gap-2 border border-[var(--ink)] bg-[var(--newsprint)] px-2 py-1">
          <span className="inline-block h-1.5 w-5 bg-[rgba(56,120,160,0.7)]" />
          {t("field.legendCanal")}
        </span>
      </div>
      <p className="text-xs text-[var(--muted)]">
        {onUpdateGeometry ? t("field.mapDragHint") : t("field.mapHint")}
      </p>
    </div>
  );
}
