/**
 * Lê o Id de um documento da NFS-e pela estrutura, sem DOM: declaração XML
 * opcional, a raiz e logo o primeiro filho, com os atributos consumidos um a
 * um. Um Id em comentário, em outro elemento ou dentro do valor de outro
 * atributo (`data-Id="..."`) não casa.
 *
 * Só o começo do documento é lido, então o custo não depende do tamanho do XML.
 */
const ATRIBUTO = String.raw`[\w:.-]+[ \t\r\n]*=[ \t\r\n]*(?:"[^"]*"|'[^']*')`;
const ESPACO = String.raw`[ \t\r\n]`;
const INICIO = 4096;
const cache = new Map<string, RegExp>();

/** O Id de `<raiz ...><filho ... Id="...">`, ou undefined (só letras e dígitos, até 80). */
export function idDoElemento(xml: string, raiz: string, filho: string): string | undefined {
  const k = `${raiz}/${filho}`;
  let re = cache.get(k);
  if (!re) {
    re = new RegExp(
      String.raw`^\uFEFF?${ESPACO}*(?:<\?xml${ESPACO}[^?]*\?>${ESPACO}*)?<${raiz}(?:${ESPACO}+${ATRIBUTO})*${ESPACO}*>${ESPACO}*` +
        String.raw`<${filho}(?:${ESPACO}+${ATRIBUTO})*?${ESPACO}+Id="([0-9A-Za-z]{1,80})"`,
    );
    cache.set(k, re);
  }
  return re.exec(xml.slice(0, INICIO))?.[1];
}

/** Os 50 caracteres da chave no Id de `<raiz><filho Id="{prefixo}{chave}{sufixo numérico}">`, ou undefined. */
export function chaveDoId(xml: string, raiz: string, filho: string, prefixo: string, sufixo = 0): string | undefined {
  const id = idDoElemento(xml, raiz, filho);
  if (!id?.startsWith(prefixo) || id.length !== prefixo.length + 50 + sufixo) return undefined;
  const chave = id.slice(prefixo.length, prefixo.length + 50);
  return /^[0-9A-Z]{50}$/.test(chave) && /^[0-9]*$/.test(id.slice(prefixo.length + 50)) ? chave : undefined;
}

/**
 * true se o XML não tem comentário, CDATA, DOCTYPE nem instrução de
 * processamento além da declaração. Nesse caso, todo "<" do texto abre uma tag
 * de verdade (XML bem formado não permite "<" em valor de atributo), e uma
 * busca por "<infDPS" acha só elementos, nunca um trecho escondido. Os
 * documentos da SEFIN e do ADN não usam nada disso.
 */
export function marcacaoSimples(xml: string): boolean {
  if (xml.includes('<!')) return false;
  const pi = xml.indexOf('<?');
  return pi < 0 || (xml.indexOf('<?', pi + 2) < 0 && /^\uFEFF?[ \t\r\n]*$/.test(xml.slice(0, pi)) && xml.startsWith('<?xml', pi));
}

/** Quantas vezes a tag aparece (abertura), para exigir elemento único. */
export function ocorrencias(xml: string, tag: string): number {
  let n = 0;
  for (let i = xml.indexOf(`<${tag}`); i >= 0; i = xml.indexOf(`<${tag}`, i + 1)) if (/[ \t\r\n/>]/.test(xml[i + tag.length + 1] ?? '')) n++;
  return n;
}
