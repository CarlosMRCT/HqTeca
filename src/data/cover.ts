const COVER_WIDTH = 400;

/** Makes a small cover from the first page. Returns null when the image cannot be decoded. */
export async function createCover(page: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(page);
    const width = Math.min(COVER_WIDTH, bitmap.width);
    const height = Math.round((bitmap.height * width) / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  } catch {
    return null;
  }
}
