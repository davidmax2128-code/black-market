"use client";

import { useState } from "react";

const STAGES = ["Placed", "Confirmed", "In progress", "In review", "Delivered"];

export function CustomerPortalScene({ stage = 0 }: { stage?: number }) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const stageLabel = STAGES[Math.max(0, Math.min(STAGES.length - 1, stage))] ?? "Placed";

  return (
    <div
      className="customer-css-monitor"
      onPointerMove={(event) => {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        setTilt({
          x: ((event.clientY - bounds.top) / bounds.height - 0.5) * -5,
          y: ((event.clientX - bounds.left) / bounds.width - 0.5) * 7,
        });
      }}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
      style={{
        transform: `perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
      }}
      aria-label={`Latest order stage: ${stageLabel}`}
    >
      <div className="customer-css-monitor-screen">
        <span className="customer-css-monitor-kicker">Latest order</span>
        <strong>{stageLabel}</strong>
        <div className="customer-css-monitor-progress" aria-hidden="true">
          {STAGES.map((item, index) => (
            <i key={item} className={index <= stage ? "is-active" : ""} />
          ))}
        </div>
      </div>
      <div className="customer-css-monitor-stand" aria-hidden="true" />
    </div>
  );
}
