import { useEffect, useRef } from "react";
import { Viewer } from "../engine/Viewer";

export function ViewportCanvas({ onReady }: { onReady?: (v: Viewer) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvasRef.current) return;
    const viewer = new Viewer(canvasRef.current);
    onReady?.(viewer);
    return () => viewer.dispose();
    // construct exactly one Viewer per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <canvas
      ref={canvasRef}
      style={{
        width: "100%",
        height: "100%",
        display: "block",
        outline: "none",
      }}
    />
  );
}
