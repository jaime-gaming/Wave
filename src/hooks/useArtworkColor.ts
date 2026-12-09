import { artworkColor } from '../domain/palette';
import { useEffect, useState, type CSSProperties } from 'react';
import { availableArtwork, useOnlineFeatures } from '../ui/network';

export function useArtworkColor(artwork?: string) {
  const source = availableArtwork(artwork, useOnlineFeatures());
  const [sample, setSample] = useState<{ artwork: string; hue: number; saturation: number } | null>(
    null,
  );
  useEffect(() => {
    if (!source) return;
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 24;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(image, 0, 0, 24, 24);
        const pixels = context.getImageData(0, 0, 24, 24).data;
        setSample({ artwork: source, ...artworkColor(pixels) });
      } catch {}
    };
    image.onerror = () => {
      if (active) setSample({ artwork: source, hue: 226, saturation: 24 });
    };
    if (/^https?:/iu.test(source)) image.crossOrigin = 'anonymous';
    image.src = source;
    return () => {
      active = false;
      image.onload = null;
      image.onerror = null;
      image.removeAttribute('src');
    };
  }, [source]);
  return (
    sample && sample.artwork === source
      ? { '--art-hue': sample.hue, '--art-saturation': `${sample.saturation}%` }
      : {}
  ) as CSSProperties;
}
