import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { describe, expect, it } from 'vitest';
import { selectPages, titleFromFileName } from '../../src/core/cbz';
import { openCbz } from '../../src/data/cbz-reader';

async function zipOf(paths: string[], options: { password?: string } = {}): Promise<Blob> {
  const writer = new ZipWriter(new BlobWriter('application/zip'), options);
  for (const path of paths) await writer.add(path, new TextReader(`content of ${path}`));
  return writer.close();
}

describe('selectPages', () => {
  it('keeps only visible images, in reading order', () => {
    expect(
      selectPages([
        'HQ/page10.JPG',
        'HQ/page2.png',
        'HQ/ComicInfo.xml',
        'HQ/leia-me.txt',
        '__MACOSX/HQ/._page2.png',
        'HQ/.thumb.jpg',
      ]),
    ).toEqual(['HQ/page2.png', 'HQ/page10.JPG']);
  });
});

describe('titleFromFileName', () => {
  it('turns a file name into a readable title', () => {
    expect(titleFromFileName('Turma_do_Bairro__012.CBZ')).toBe('Turma do Bairro 012');
  });

  it('keeps dots that are part of the title', () => {
    expect(titleFromFileName('Dr. Silva vol.2.cbz')).toBe('Dr. Silva vol.2');
  });
});

describe('openCbz', () => {
  it('reads each page on demand, in reading order', async () => {
    const comic = await openCbz(await zipOf(['p10.jpg', 'p2.webp', 'p1.jpg']));
    expect(comic.pageCount).toBe(3);
    const second = await comic.readPage(1);
    expect(second.type).toBe('image/webp');
    expect(await second.text()).toBe('content of p2.webp');
  });

  it('rejects a RAR renamed to .cbz', async () => {
    await expect(openCbz(new Blob(['Rar!\x1a\x07\x00 rest']))).rejects.toMatchObject({ kind: 'rar' });
  });

  it('rejects a file that is not a zip, including an empty one', async () => {
    await expect(openCbz(new Blob(['%PDF-1.7']))).rejects.toMatchObject({ kind: 'not-zip' });
    await expect(openCbz(new Blob([]))).rejects.toMatchObject({ kind: 'not-zip' });
  });

  it('rejects a truncated zip', async () => {
    const whole = await zipOf(['1.jpg', '2.jpg']);
    const truncated = whole.slice(0, Math.floor(whole.size / 2));
    await expect(openCbz(truncated)).rejects.toMatchObject({ kind: 'corrupted' });
  });

  it('rejects a zip without images', async () => {
    const zip = await zipOf(['leia-me.txt']);
    await expect(openCbz(zip)).rejects.toMatchObject({ kind: 'no-pages' });
  });

  it('rejects a zip with a password', async () => {
    const zip = await zipOf(['1.jpg'], { password: 'x' });
    await expect(openCbz(zip)).rejects.toMatchObject({ kind: 'encrypted' });
  });
});
