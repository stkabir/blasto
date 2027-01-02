// =====================================================
// La imagen que el jugador sube para usarla de avatar.
// Aquí se recorta al centro y se reduce. Al dibujarla de
// nuevo se pierden los datos de la foto original, como el
// lugar donde se tomó.
// =====================================================

/** Lo que aceptan la API y el panel. */
const SIDE = 400;
const MAX_BYTES = 300 * 1024;
const BACK = '#0b1017';

/** null si el archivo no es una imagen que este dispositivo pueda abrir. */
export async function squarePhoto(file: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const g = canvas.getContext('2d')!;
    g.fillStyle = BACK;
    g.fillRect(0, 0, SIDE, SIDE);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIDE, SIDE);
    for (const quality of [0.85, 0.6, 0.4]) {
      let blob = await toBlob(canvas, 'image/webp', quality);
      // Safari no crea WebP y entrega un PNG, que pesa mucho más.
      if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

export const dataUrl = (blob: Blob): Promise<string | null> => new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => resolve(null);
  reader.readAsDataURL(blob);
});
