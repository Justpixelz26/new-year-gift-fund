import { useEffect, useRef } from "react";
/** For devices without WebGL: the same regions on a flat map, drawn once per midnight. */
export function FlatMap({ passed }: { passed: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const c = ref.current; if (!c) return;
      const x = c.getContext("2d", { willReadFrequently: true })!; x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, img.width, img.height * 0.83, 0, 0, c.width, c.height); // Everything north of 60°S
      const d = x.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const m = d.data[i] - 1, [r, g, b, a] = m < 0 ? [0, 0, 0, 0] : m < passed ? [255, 190, 100, 255] : m === passed ? [255, 232, 196, 255] : [58, 80, 140, 255];
        d.data[i] = r; d.data[i + 1] = g; d.data[i + 2] = b; d.data[i + 3] = a;
      }
      x.putImageData(d, 0, 0);
    };
    img.src = `${import.meta.env.BASE_URL}tex/zones.png`;
  }, [passed]);
  return <canvas ref={ref} id="flat" width={1440} height={598} role="img" aria-label="World map. Gold regions are already in 2027." />;
}
