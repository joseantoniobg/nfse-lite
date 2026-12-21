// Os testes usam o @nfse-lite/mock, que só confia na CA dos certificados de
// cliente das fixtures: sem certificado válido, a conexão é recusada.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { iniciarMock, type Mock } from '../../mock/src/index.ts';

export type { Distribuido, Falha } from '../../mock/src/index.ts';
export type Simulador = Mock;

const caClientes = readFileSync(join(import.meta.dirname, 'fixtures', 'generated', 'ca.crt'));

export const iniciarSimulador = (): Promise<Mock> => iniciarMock({ caClientes });
