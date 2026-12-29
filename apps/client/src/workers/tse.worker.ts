/// <reference lib="webworker" />

/**
 * Off-main-thread bitmap/sprite decoder returning transferable ImageBitmap objects
 * so main-thread WebGL2 frame pacing stays smooth.
 */
interface DecodeBitmapRequest {
  id: number;
  bytes: ArrayBuffer;
  mime?: string;
}

self.onmessage = async (event: MessageEvent<DecodeBitmapRequest>) => {
  const { id, bytes, mime = 'image/png' } = event.data;
  try {
    const blob = new Blob([bytes], { type: mime });
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'premultiply' });
    (self as unknown as Worker).postMessage({ id, ok: true, bitmap }, [bitmap]);
  } catch (err) {
    (self as unknown as Worker).postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
