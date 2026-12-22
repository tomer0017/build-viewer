
export const THUMBNAIL = { width: 640, height: 420 } as const;

/** Photographs the model from outside, on a canvas nobody sees. */
export async function modelPicture(fragments: ArrayBuffer | Uint8Array, id: string): Promise<Blob | null> {
  const { ModelEngine } = await import('../viewer3d/engine.ts');
  const frame = document.createElement('div');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-3000px;top:0;width:${THUMBNAIL.width}px;height:${THUMBNAIL.height}px;pointer-events:none;opacity:0`;
  document.body.append(frame);
  const engine = new ModelEngine(frame);
  try {
    await engine.load(fragments, `picture-${id}`);
    await engine.setView('3d', null, false);
    await engine.settled();
    return await engine.capture(THUMBNAIL.width, THUMBNAIL.height);
  } finally {
    await engine.dispose();
    frame.remove();
  }
}

