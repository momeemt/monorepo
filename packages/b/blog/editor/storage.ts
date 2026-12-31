import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { digest, readDocument, writeDocument } from './document.ts';
import { fail } from './errors.ts';
import type { ArticleSnapshot, Photo, Revision } from './types.ts';

export function saveArticle(path: string, assetSlug: string | undefined, edits: ArticleSnapshot): Revision {
  // No await between checking the revision and replacing the file.
  const current = readDocument(readFileSync(path, 'utf8'));
  if (edits.version !== current.version) {
    fail(409, '別の画面で更新されました。編集内容をコピーしてから再読み込みしてください。');
  }
  let source;
  try {
    source = writeDocument(current, edits, assetSlug);
  } catch (error) {
    console.error(error);
    fail(422, '保存できない書式が含まれています。直前の操作を取り消してください。');
  }
  if (current.source !== source) {
    const tmp = path + '.' + randomUUID() + '.tmp';
    try {
      writeFileSync(tmp, source, { flag: 'wx', mode: lstatSync(path).mode });
      renameSync(tmp, path);
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  return { version: digest(source) };
}

async function decodePhoto(input: Buffer) {
  // The prebuilt sharp binary lacks HEVC support for original iPhone photos.
  const heic = /^ftyp(?:heic|heix|mif1)/.test(input.toString('ascii', 4, 12));
  if (!heic || process.platform !== 'darwin') return input;
  const folder = await mkdtemp(join(tmpdir(), 'blog-photo-'));
  const original = join(folder, 'original.heic');
  const decoded = join(folder, 'photo.png');
  try {
    await writeFile(original, input);
    await promisify(execFile)('/usr/bin/sips',
      ['-s', 'format', 'png', '-Z', '2400', original, '--out', decoded], { timeout: 30000 });
    return await readFile(decoded);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export async function saveImage(input: Buffer, base: string, assetSlug?: string): Promise<Photo> {
  let image;
  try {
    const pipeline = sharp(await decodePhoto(input), { limitInputPixels: 64_000_000 });
    const { format } = await pipeline.metadata();
    if (!['jpeg', 'png', 'webp', 'avif', 'heif', 'gif'].includes(format)) throw new Error();
    image = await pipeline.rotate().resize({ width: 2400, height: 2400, fit: 'inside',
      withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
  } catch {
    fail(422, 'この画像を読み込めません。JPEG または PNG でお試しください。');
  }
  let directory = base;
  for (const part of assetSlug ? ['assets', assetSlug] : ['assets']) {
    const folder = join(directory, part);
    mkdirSync(folder, { recursive: true });
    if (realpathSync(folder) !== folder) fail(400, '不正な保存先です。');
    directory = folder;
  }
  const name = digest(image) + '.webp';
  try {
    writeFileSync(join(directory, name), image, { flag: 'wx' });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
  }
  return { src: './assets/' + (assetSlug ? assetSlug + '/' : '') + name };
}
