import { closeSync, openSync, readSync, fstatSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

/**
 * Leitor mínimo de .zip do servidor (sem dependência): lê o diretório central e extrai cada arquivo, com ou sem
 * compressão (store e deflate). Serve para o .zip de materiais do favorito e para o texto de .pptx/.docx.
 * Sem ZIP64 (até 4 GB e 65 535 arquivos). Não confia em nada do arquivo: tamanhos e nomes vêm validados.
 */
export interface ZipFileEntry {
  /** Caminho dentro do .zip, com "/" (nunca começa com "/" nem tem ".."). */
  name: string;
  compressedSize: number;
  size: number;
  method: number;
  /** Posição do cabeçalho local no arquivo. */
  offset: number;
  isDirectory: boolean;
}

export class ZipError extends Error {}

/** Fonte de bytes com leitura aleatória (arquivo em disco ou Buffer em memória). */
export interface ByteSource {
  size: number;
  read(position: number, length: number): Buffer;
  close(): void;
}

export function fileSource(path: string): ByteSource {
  const fd = openSync(path, 'r');
  const size = fstatSync(fd).size;
  return {
    size,
    read(position, length) {
      const buf = Buffer.alloc(length);
      const n = readSync(fd, buf, 0, length, position);
      return n === length ? buf : buf.subarray(0, n);
    },
    close: () => closeSync(fd),
  };
}

export function bufferSource(data: Uint8Array): ByteSource {
  const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return { size: buf.length, read: (p, l) => buf.subarray(p, p + l), close: () => {} };
}

/** Nome seguro: separadores "/", sem raiz, sem ".." e sem caracteres de controle. `null` = entrada perigosa. */
export function safeEntryName(raw: string): string | null {
  const name = raw.replace(/\\/g, '/');
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name) || /[\u0000-\u001f]/.test(name)) return null;
  const parts = name.split('/').filter((p) => p !== '' && p !== '.');
  if (parts.some((p) => p === '..')) return null;
  return parts.join('/') + (name.endsWith('/') ? '/' : '');
}

/** Lista as entradas do .zip pelo diretório central. */
export function listZip(src: ByteSource, maxEntries = 5000): ZipFileEntry[] {
  const tailLen = Math.min(src.size, 22 + 0xffff);
  const tail = src.read(src.size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError('não é um arquivo .zip válido');
  const count = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOffset = tail.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new ZipError('.zip grande demais (ZIP64 não é aceito)');
  if (count > maxEntries) throw new ZipError(`arquivos demais no .zip (máximo ${maxEntries})`);
  if (cdOffset + cdSize > src.size) throw new ZipError('.zip corrompido');
  const cd = src.read(cdOffset, cdSize);
  const out: ZipFileEntry[] = [];
  let p = 0;
  const decoder = new TextDecoder('utf-8');
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw new ZipError('.zip corrompido');
    const method = cd.readUInt16LE(p + 10);
    const compressedSize = cd.readUInt32LE(p + 20);
    const size = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    const offset = cd.readUInt32LE(p + 42);
    const raw = decoder.decode(cd.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const name = safeEntryName(raw);
    if (name === null) throw new ZipError(`nome perigoso no .zip: ${raw.slice(0, 80)}`);
    out.push({ name, compressedSize, size, method, offset, isDirectory: name.endsWith('/') });
  }
  return out;
}

/** Extrai uma entrada (store ou deflate). `maxSize` protege contra .zip-bomba. */
export function readZipEntry(src: ByteSource, e: ZipFileEntry, maxSize = 500 * 1024 * 1024): Buffer {
  if (e.size > maxSize) throw new ZipError(`${e.name}: grande demais`);
  const local = src.read(e.offset, 30);
  if (local.length < 30 || local.readUInt32LE(0) !== 0x04034b50) throw new ZipError(`${e.name}: cabeçalho inválido`);
  const start = e.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  const data = src.read(start, e.compressedSize);
  if (e.method === 0) return data;
  if (e.method === 8) {
    const out = inflateRawSync(data, { maxOutputLength: Math.max(e.size, 1) });
    if (out.length !== e.size) throw new ZipError(`${e.name}: tamanho não confere`);
    return out;
  }
  throw new ZipError(`${e.name}: compressão não suportada (${e.method})`);
}
