"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatCompact, formatShortDate } from "@/utils/money";
import { categoryValue, type Group, type Milestone, type Point, type RangeKey } from "./model";
import { useHideAmounts } from "./HideAmounts";

const PAD_TOP = 30;
const PAD_BOTTOM = 40;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type ChartMode = "line" | "category";

interface NetWorthChartProps {
  points: Point[];
  groups: Group[];
  start: Date;
  end: Date;
  range: RangeKey;
  mode: ChartMode;
  selected: Group | null;
  currency: string;
  hoverIndex: number | null;
  onHover: (index: number | null) => void;
  milestones?: Milestone[];
}

interface DotLabel {
  y: number;
  text: string;
  color: string;
}

function placeLabels(items: DotLabel[], top: number, bottom: number) {
  const gap = 17;
  const sorted = items.map((it) => ({ ...it, ly: it.y })).sort((a, b) => a.y - b.y);
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].ly - sorted[i - 1].ly < gap) sorted[i].ly = sorted[i - 1].ly + gap;
    }
    const over = sorted.length ? sorted[sorted.length - 1].ly - (bottom - 6) : 0;
    if (over > 0) sorted.forEach((it) => (it.ly -= over));
    if (sorted.length && sorted[0].ly < top) sorted.forEach((it, i) => (it.ly = Math.max(it.ly, top + i * gap)));
  }
  return sorted;
}

function pathFor(values: number[], x: (i: number) => number, y: (v: number) => number) {
  return values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
}

export function NetWorthChart({
  points,
  groups,
  start,
  end,
  range,
  mode,
  selected,
  currency,
  hoverIndex,
  onHover,
  milestones = [],
}: NetWorthChartProps) {
  const { hidden } = useHideAmounts();
  const gradientId = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const W = width;
  const HEIGHT = W > 0 && W < 520 ? 220 : 300;
  const BASE = HEIGHT - 30;
  const t0 = start.getTime();
  const t1 = end.getTime();
  const x = (date: Date) => (t1 === t0 ? W : ((date.getTime() - t0) / (t1 - t0)) * W);
  const xs = points.map((p) => x(p.date));
  const xi = (i: number) => xs[i];

  let max = 0;
  let min = 0;
  points.forEach((p) => {
    max = Math.max(max, p.netWorth);
    min = Math.min(min, p.netWorth);
    groups.forEach((g) => (max = Math.max(max, categoryValue(p, g.key))));
  });
  max = max * 1.04 || 1;
  min = min < 0 ? min * 1.08 : 0;
  const y = (v: number) => PAD_TOP + (1 - (v - min) / (max - min)) * (HEIGHT - PAD_TOP - PAD_BOTTOM);

  const active = hoverIndex ?? points.length - 1;
  const hovering = hoverIndex !== null;
  const ax = xs[active] ?? W;
  const grid = [0.25, 0.5, 0.75].map((f) => PAD_TOP + f * (HEIGHT - PAD_TOP - PAD_BOTTOM));

  const ticks: { x: number; label: string | null }[] = [];
  if (W > 0) {
    const narrow = W < 520;
    const years = (t1 - t0) / (365 * 86400000);
    const every =
      range === "3M"
        ? 1
        : range === "1Y" || (range === "All" && years <= 1.5)
          ? narrow ? 4 : 2
          : range === "All" && years > 4
            ? 12
            : narrow ? 12 : W < 760 ? 6 : 4;
    const edge = 105;
    const cursor = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    while (cursor.getTime() < t1) {
      const tx = x(cursor);
      const mo = cursor.getMonth();
      ticks.push({
        x: tx,
        label: mo % every === 0 && tx > edge && tx < W - edge ? `${MONTHS[mo]} ${cursor.getFullYear()}` : null,
      });
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }

  const shown = mode === "line" ? [] : selected ? [selected] : groups;
  const labelItems: DotLabel[] =
    mode === "line"
      ? points.length
        ? [{ y: y(points[active].netWorth), text: formatCompact(points[active].netWorth, currency), color: "#2F8DB3" }]
        : []
      : shown.map((g) => {
          const v = categoryValue(points[active], g.key);
          return { y: y(v), text: formatCompact(g.type === "Liabilities" ? -v : v, currency), color: g.color };
        });
  const placed = hidden ? [] : placeLabels(labelItems, PAD_TOP, BASE);

  const shownMilestones: (Milestone & { mx: number; my: number; showLabel: boolean })[] = [];
  if (mode === "line" && W > 0) {
    let lastLabelX = -Infinity;
    milestones.forEach((m) => {
      const mx = xs[m.index];
      if (mx === undefined) return;
      const showLabel = mx - lastLabelX > 96;
      if (showLabel) lastLabelX = mx;
      shownMilestones.push({ ...m, mx, my: y(points[m.index].netWorth), showLabel });
    });
  }
  const labelLeft = ax > W - 110;
  const labelX = labelLeft ? ax - 10 : ax + 10;

  const hoverDate = points[active]?.date;
  const chipText = hoverDate ? `${MONTHS[hoverDate.getMonth()]} ${hoverDate.getFullYear()}` : "";
  const chipW = chipText.length * 6.6 + 16;
  const chipX = Math.max(chipW / 2, Math.min(W - chipW / 2, ax));

  const handlePointer = (event: React.PointerEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    let nearest = 0;
    xs.forEach((cx, i) => {
      if (Math.abs(cx - px) < Math.abs(xs[nearest] - px)) nearest = i;
    });
    onHover(nearest);
  };

  const label =
    mode === "line"
      ? "Net worth over time"
      : selected
        ? `${selected.name} value over time`
        : "Value of each category over time, one line per category";

  const linePath = (values: number[]) => pathFor(values, xi, y);
  const firstX = xs[0] ?? 0;
  const lastX = xs[xs.length - 1] ?? W;
  const areaPath = (values: number[]) => `${linePath(values)}L${lastX} ${BASE}L${firstX} ${BASE}Z`;

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={label}
      data-testid="networth-chart"
      className="mt-4 block w-full cursor-crosshair touch-pan-y overflow-visible"
      style={{ height: HEIGHT }}
      viewBox={`0 0 ${Math.max(W, 1)} ${HEIGHT}`}
      onPointerMove={handlePointer}
      onPointerDown={handlePointer}
      onPointerLeave={() => onHover(null)}
    >
      {W > 0 && points.length > 0 && (
        <>
          {grid.map((gy) => (
            <line key={gy} x1={0} x2={W} y1={gy} y2={gy} stroke="#CFE4EB" strokeWidth={1} strokeDasharray="2 5" />
          ))}

          {mode === "line" && (
            <>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#2F8DB3" stopOpacity="0.28" />
                  <stop offset="1" stopColor="#2F8DB3" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={areaPath(points.map((p) => p.netWorth))} fill={`url(#${gradientId})`} />
              <path
                d={linePath(points.map((p) => p.netWorth))}
                fill="none"
                stroke="#2F8DB3"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}

          {mode === "category" &&
            groups.map((g) => {
              const values = points.map((p) => categoryValue(p, g.key));
              const isSelected = selected?.key === g.key;
              const faded = selected !== null && !isSelected;
              return (
                <g key={g.key}>
                  {isSelected && (
                    <>
                      <defs>
                        <linearGradient id={`${gradientId}-${g.key.replace(/\W/g, "")}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor={g.color} stopOpacity="0.3" />
                          <stop offset="1" stopColor={g.color} stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <path d={areaPath(values)} fill={`url(#${gradientId}-${g.key.replace(/\W/g, "")})`} />
                    </>
                  )}
                  <path
                    d={linePath(values)}
                    fill="none"
                    stroke={g.color}
                    strokeOpacity={faded ? 0.22 : 1}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={g.type === "Liabilities" ? "6 3" : undefined}
                  />
                </g>
              );
            })}

          {shownMilestones.map((m) => {
            const text = `${hidden ? "" : `${formatCompact(m.amount, currency).replace(".00", "")} · `}${MONTHS[m.date.getMonth()]} ${m.date.getFullYear()}`;
            const anchor = m.mx < 60 ? "start" : m.mx > W - 60 ? "end" : "middle";
            return (
              <g key={m.amount} data-testid="milestone">
                <line x1={m.mx} x2={m.mx} y1={m.my - 6} y2={m.my - 16} stroke="#C98612" strokeWidth={1} />
                <circle cx={m.mx} cy={m.my} r={4} fill="#F2A114" stroke="#F7FDFE" strokeWidth={1.5} />
                {m.showLabel && (
                  <text
                    x={m.mx}
                    y={m.my - 21}
                    textAnchor={anchor}
                    className="fill-[#8A5A00] text-[11px] font-semibold tabular-nums"
                    style={{ paintOrder: "stroke", stroke: "#F7FDFE", strokeWidth: 4, strokeLinejoin: "round" }}
                  >
                    {text}
                  </text>
                )}
              </g>
            );
          })}

          {hovering && <line x1={ax} x2={ax} y1={PAD_TOP - 8} y2={BASE} stroke="#111B33" strokeOpacity={0.5} strokeWidth={1} />}

          {mode === "line" ? (
            <circle cx={ax} cy={y(points[active].netWorth)} r={5} fill="#F7FDFE" stroke="#2F8DB3" strokeWidth={2.5} />
          ) : (
            shown.map((g) => (
              <circle
                key={g.key}
                cx={ax}
                cy={y(categoryValue(points[active], g.key))}
                r={selected ? 4.5 : 3.5}
                fill="#F7FDFE"
                stroke={g.color}
                strokeWidth={2.5}
              />
            ))
          )}

          {placed.map((it, i) => (
            <g key={i}>
              {Math.abs(it.ly - it.y) > 3 && (
                <line
                  x1={ax}
                  y1={it.y}
                  x2={labelLeft ? labelX + 2 : labelX - 2}
                  y2={it.ly}
                  stroke={it.color}
                  strokeOpacity={0.6}
                  strokeWidth={1}
                />
              )}
              <text
                x={labelX}
                y={it.ly + 4}
                textAnchor={labelLeft ? "end" : "start"}
                className="fill-fj-ink text-[12px] font-bold tabular-nums"
                style={{ paintOrder: "stroke", stroke: "#F7FDFE", strokeWidth: 4, strokeLinejoin: "round" }}
              >
                {it.text}
              </text>
            </g>
          ))}

          {hovering && chipText && (
            <g>
              <rect x={chipX - chipW / 2} y={0} width={chipW} height={20} rx={2} className="fill-fj-ink" />
              <text x={chipX} y={14} textAnchor="middle" className="fill-fj-bg text-[11.5px] font-semibold">
                {chipText}
              </text>
            </g>
          )}
        </>
      )}

      {W > 0 && (
        <g>
          <line x1={0} x2={W} y1={BASE} y2={BASE} stroke="#CFE4EB" strokeWidth={1} />
          {ticks.map((t) => (
            <g key={t.x}>
              <line x1={t.x} x2={t.x} y1={BASE} y2={BASE + 4} stroke="#CFE4EB" strokeWidth={1} />
              {t.label && (
                <text x={t.x} y={BASE + 18} textAnchor="middle" className="fill-fj-muted text-[11.5px] tabular-nums">
                  {t.label}
                </text>
              )}
            </g>
          ))}
          <text x={0} y={BASE + 18} className="fill-fj-ink text-[11.5px] font-semibold tabular-nums">
            {formatShortDate(start)}
          </text>
          <text x={W} y={BASE + 18} textAnchor="end" className="fill-fj-ink text-[11.5px] font-semibold tabular-nums">
            {formatShortDate(end)}
          </text>
        </g>
      )}
    </svg>
  );
}
