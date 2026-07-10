import { useEffect, useState, type CSSProperties } from 'react';

const getViewportStyle = (): CSSProperties => {
  const viewport = window.visualViewport;
  if (!viewport) return {};

  return {
    height: `${viewport.height}px`,
    top: `${viewport.offsetTop}px`,
    bottom: 'auto',
  };
};

export function useVisualViewportStyle() {
  const [style, setStyle] = useState<CSSProperties>(() =>
    typeof window === 'undefined' ? {} : getViewportStyle(),
  );

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const update = () => setStyle(getViewportStyle());
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);

    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return style;
}
