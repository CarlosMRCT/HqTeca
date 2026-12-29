import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';

const outputDir = new URL('../tests/fixtures/', import.meta.url);

const PAGE_WIDTH = 600;
const PAGE_HEIGHT = 900;
const DIGIT_SCALE = 40;
const DIGIT_COLUMNS = 5;
const DIGIT_ROWS = 7;

// 5x7 bitmap font, one string per row.
const DIGITS = [
  ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
];

function pngChunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

/** Draws the page number in black, centered on a white page. */
function createPagePng(pageNumber: number): Buffer {
  const digits = [...String(pageNumber)].map((digit) => DIGITS[Number(digit)]!);
  // Each digit takes one extra column of spacing, except the last one.
  const columns = digits.length * (DIGIT_COLUMNS + 1) - 1;
  const left = Math.floor((PAGE_WIDTH - columns * DIGIT_SCALE) / 2);
  const top = Math.floor((PAGE_HEIGHT - DIGIT_ROWS * DIGIT_SCALE) / 2);

  // 8-bit grayscale. Every row starts with a filter byte, 0 for "none".
  const stride = PAGE_WIDTH + 1;
  const pixels = Buffer.alloc(stride * PAGE_HEIGHT, 0xff);
  for (let y = 0; y < PAGE_HEIGHT; y++) {
    pixels[y * stride] = 0;
    const row = Math.floor((y - top) / DIGIT_SCALE);
    for (let x = 0; x < PAGE_WIDTH; x++) {
      const column = Math.floor((x - left) / DIGIT_SCALE);
      const digit = digits[Math.floor(column / (DIGIT_COLUMNS + 1))];
      if (digit?.[row]?.[column % (DIGIT_COLUMNS + 1)] === '1') pixels[y * stride + 1 + x] = 0;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(PAGE_WIDTH, 0);
  header.writeUInt32BE(PAGE_HEIGHT, 4);
  header[8] = 8; // Bit depth. The remaining bytes stay 0: grayscale, default methods.

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels)),
    pngChunk('IEND', new Uint8Array()),
  ]);
}

type Entry = [path: string, content: Uint8Array];

function createPages(count: number, folder = ''): Entry[] {
  return Array.from({ length: count }, (_, index): Entry => {
    const pageNumber = index + 1;
    return [`${folder}page${pageNumber}.png`, createPagePng(pageNumber)];
  });
}

async function createZip(entries: Entry[]): Promise<Uint8Array> {
  // Fixed date, so every run generates the same bytes.
  const writer = new ZipWriter(new Uint8ArrayWriter(), {
    lastModDate: new Date(2026, 0, 1),
    useWebWorkers: false,
  });
  // Stored as page1, page10, page11... so a reader that skips sorting fails the tests.
  const stored = entries.toSorted(([a], [b]) => (a < b ? -1 : 1));
  for (const [path, content] of stored) await writer.add(path, new Uint8ArrayReader(content));
  return writer.close();
}

const text = (content: string): Uint8Array => Buffer.from(content, 'utf8');
const comicInfo = text('<?xml version="1.0"?>\n<ComicInfo><Title>Fixture</Title></ComicInfo>\n');

const valid = await createZip(createPages(12));

const fixtures: Record<string, Uint8Array> = {
  'valid.cbz': valid,
  'nested.cbz': await createZip([
    ...createPages(3, 'Comic/'),
    // macOS metadata: has an image extension, but is not a page.
    ['__MACOSX/Comic/._page1.png', text('macOS metadata, not an image')],
    ['ComicInfo.xml', comicInfo],
    ['notes.txt', text('Not a page.\n')],
  ]),
  'empty.cbz': await createZip([
    ['ComicInfo.xml', comicInfo],
    ['notes.txt', text('No images here.\n')],
  ]),
  // Cut in half: the zip central directory, at the end of the file, is lost.
  'corrupted.cbz': valid.subarray(0, Math.floor(valid.length / 2)),
  // RAR 5 signature followed by filler bytes.
  'fake.cbz': Buffer.concat([Buffer.from('Rar!\x1a\x07\x01\x00', 'latin1'), Buffer.alloc(1024)]),
  'broken-page.cbz': await createZip(
    createPages(5).map(([path, content]): Entry =>
      path === 'page3.png' ? [path, text('This is not a PNG.')] : [path, content],
    ),
  ),
};

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });
for (const [name, content] of Object.entries(fixtures)) {
  await writeFile(new URL(name, outputDir), content);
}
console.log(`${Object.keys(fixtures).length} fixtures written to ${fileURLToPath(outputDir)}`);
