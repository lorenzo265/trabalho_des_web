import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 as nodeCrc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { asciiFileName, crc32, safeName, zipStore } from './zip';

const bytes = (s: string) => new TextEncoder().encode(s);
const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

/** Lê o diretório central do .zip (o que um descompactador usa para listar). */
function readZip(zip: Uint8Array) {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(dv.getUint32(end, true)).toBe(0x06054b50);
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  const files: { name: string; data: Uint8Array; crc: number }[] = [];
  for (let i = 0; i < count; i++) {
    expect(dv.getUint32(p, true)).toBe(0x02014b50);
    const crc = dv.getUint32(p + 16, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen));
    expect(dv.getUint32(local, true)).toBe(0x04034b50);
    const lName = dv.getUint16(local + 26, true);
    const start = local + 30 + lName + dv.getUint16(local + 28, true);
    files.push({ name, data: zip.subarray(start, start + size), crc });
    p += 46 + nameLen;
  }
  return files;
}

describe('zip sem compressão (favorito)', () => {
  it('CRC-32 igual ao do zlib', () => {
    for (const s of ['', 'a', 'EduMind ← LEX', 'x'.repeat(10_000)]) expect(crc32(bytes(s))).toBe(nodeCrc32(Buffer.from(s)));
  });

  it('gera um .zip válido, com pastas e nomes acentuados', () => {
    const zip = concat(
      zipStore([
        { name: 'Desenvolvimento Móvel/Semana 1/Aula 1.pdf', data: bytes('%PDF-1.4 conteúdo') },
        { name: 'Desenvolvimento Móvel/LEIA-ME.txt', data: bytes('olá') },
      ]),
    );
    const files = readZip(zip);
    expect(files.map((f) => f.name)).toEqual(['Desenvolvimento Móvel/Semana 1/Aula 1.pdf', 'Desenvolvimento Móvel/LEIA-ME.txt']);
    expect(new TextDecoder().decode(files[1]!.data)).toBe('olá');
    for (const f of files) expect(f.crc).toBe(nodeCrc32(Buffer.from(f.data)));
  });

  it('o unzip do sistema abre o pacote (quando existir na máquina)', () => {
    let has = true;
    try {
      execFileSync('unzip', ['-v'], { stdio: 'ignore' });
    } catch {
      has = false;
    }
    if (!has) return;
    const dir = mkdtempSync(join(tmpdir(), 'edumind-zip-'));
    try {
      writeFileSync(join(dir, 't.zip'), concat(zipStore([{ name: 'Pasta/Aula ç.pdf', data: bytes('abc') }])));
      const out = execFileSync('unzip', ['-t', join(dir, 't.zip')], { encoding: 'utf8' });
      expect(out).toMatch(/No errors detected/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('nome do .zip baixado sem acentos (o navegador ignora nome sugerido com acento)', () => {
    expect(asciiFileName('DESENVOLVIMENTO PARA DISPOSITIVOS MÓVEIS')).toBe('DESENVOLVIMENTO PARA DISPOSITIVOS MOVEIS');
    expect(asciiFileName('Programação: Orientação a Objetos')).toBe('Programacao Orientacao a Objetos');
    expect(asciiFileName('日本語')).toBe('materiais');
  });

  it('nomes seguros para Windows, Mac e Linux', () => {
    expect(safeName('Aula 1: Introdução / Parte "A"?')).toBe('Aula 1 Introdução Parte A');
    expect(safeName('  ..oculto.  ')).toBe('oculto');
    expect(safeName('', 'arquivo')).toBe('arquivo');
    expect(safeName('x'.repeat(300)).length).toBe(120);
  });
});
