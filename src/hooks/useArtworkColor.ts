import { artworkColor } from '../domain/palette';
import { useEffect, useState, type CSSProperties } from 'react';
import { availableArtwork, useOnlineFeatures } from '../ui/network';

/** Load a canvas sample for an image source; `null` until decoded or on failure. */
export function useArtworkSample(source?: string): {
  artwork: string;
  hue: number;
  saturation: number;
} | null {
  const available = availableArtwork(source, useOnlineFeatures());
  const [sample, setSample] = useState<{ artwork: string; hue: number; saturation: number } | null>(
    null,
  );
  useEffect(() => {
    if (!available) return;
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
        setSample({ artwork: available, ...artworkColor(pixels) });
      } catch {}
    };
    image.onerror = () => {
      if (active) setSample({ artwork: available, hue: 226, saturation: 24 });
    };
    if (/^https?:/iu.test(available)) image.crossOrigin = 'anonymous';
    image.src = available;
    return () => {
      active = false;
      image.onload = null;
      image.onerror = null;
      image.removeAttribute('src');
    };
  }, [available]);
  return sample && sample.artwork === available ? sample : null;
}

/** The palette a cover imposes on Wave's surfaces; `{}` while decoding or for none. */
export function useArtworkColor(artwork?: string): CSSProperties {
  const sample = useArtworkSample(artwork);
  return (
    sample ? { '--art-hue': sample.hue, '--art-saturation': `${sample.saturation}%` } : {}
  ) as CSSProperties;
}
