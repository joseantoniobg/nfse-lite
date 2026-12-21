/**
 * Leitor mínimo de planilhas .xlsx (zip + SpreadsheetML) para a geração de
 * código. Não é usado em runtime. Lê texto e números; ignora estilos e fórmulas
 * (usa o valor calculado gravado no arquivo).
 */
import { inflateRawSync } from 'node:zlib';
import { parseXml, type XmlNode } from './xsd-codegen/xml.ts';

/** Arquivos de um zip (só os métodos 0 = sem compressão e 8 = deflate). */
export function lerZip(buf: Buffer): Map<string, Buffer> {
  // End of Central Directory: assinatura 0x06054b50, nos últimos 64 KB.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('não é um arquivo zip');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('diretório central corrompido');
    const metodo = buf.readUInt16LE(p + 10);
    const comprimido = buf.readUInt32LE(p + 20);
    const lenNome = buf.readUInt16LE(p + 28);
    const lenExtra = buf.readUInt16LE(p + 30);
    const lenComent = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.toString('utf8', p + 46, p + 46 + lenNome);
    p += 46 + lenNome + lenExtra + lenComent;
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`cabeçalho local corrompido: ${nome}`);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(inicio, inicio + comprimido);
    if (metodo === 0) out.set(nome, dados);
    else if (metodo === 8) out.set(nome, inflateRawSync(dados));
    else throw new Error(`método de compressão ${metodo} não suportado: ${nome}`);
  }
  return out;
}

function filhos(n: XmlNode, nome: string): XmlNode[] {
  return n.children.filter((c) => c.name === nome || c.name.endsWith(':' + nome));
}
function texto(n: XmlNode): string {
  return n.text + n.children.map(texto).join('');
}

/** Coluna "AB" -> índice 27 (base 0). */
function coluna(ref: string): number {
  const letras = /^[A-Z]+/.exec(ref)?.[0] ?? '';
  let n = 0;
  for (const c of letras) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

export interface Planilha {
  nome: string;
  /** Linhas com as células na coluna certa (vazias = ''). */
  linhas: string[][];
}

export function lerXlsx(buf: Buffer): Planilha[] {
  const zip = lerZip(buf);
  const arq = (nome: string) => {
    const b = zip.get(nome);
    if (!b) throw new Error(`xlsx sem ${nome}`);
    return b.toString('utf8');
  };

  // Textos compartilhados: <si><t>..</t></si> ou rich text <si><r><t>..</t></r>...</si>.
  const compartilhados = zip.has('xl/sharedStrings.xml')
    ? filhos(parseXml(arq('xl/sharedStrings.xml')), 'si').map((si) =>
        filhos(si, 't').length ? filhos(si, 't').map(texto).join('') : filhos(si, 'r').flatMap((r) => filhos(r, 't').map(texto)).join(''),
      )
    : [];

  const rels = new Map(
    filhos(parseXml(arq('xl/_rels/workbook.xml.rels')), 'Relationship').map((r) => [r.attrs.Id!, r.attrs.Target!] as const),
  );
  const pastas = filhos(parseXml(arq('xl/workbook.xml')), 'sheets')[0];
  if (!pastas) throw new Error('xlsx sem planilhas');

  return filhos(pastas, 'sheet').map((s) => {
    const alvo = rels.get(s.attrs['r:id']!)!.replace(/^\//, '');
    const caminho = alvo.startsWith('xl/') ? alvo : `xl/${alvo}`;
    const dados = filhos(parseXml(arq(caminho)), 'sheetData')[0];
    const linhas: string[][] = [];
    for (const row of dados ? filhos(dados, 'row') : []) {
      const linha: string[] = [];
      for (const c of filhos(row, 'c')) {
        const i = c.attrs.r ? coluna(c.attrs.r) : linha.length;
        const v = filhos(c, 'v')[0];
        let valor = '';
        if (c.attrs.t === 's' && v) valor = compartilhados[Number(texto(v))] ?? '';
        else if (c.attrs.t === 'inlineStr') valor = filhos(c, 'is').map(texto).join('');
        else if (v) valor = texto(v);
        while (linha.length < i) linha.push('');
        linha[i] = valor.trim();
      }
      const n = row.attrs.r ? Number(row.attrs.r) - 1 : linhas.length;
      while (linhas.length < n) linhas.push([]);
      linhas[n] = linha;
    }
    return { nome: s.attrs.name!, linhas };
  });
}
