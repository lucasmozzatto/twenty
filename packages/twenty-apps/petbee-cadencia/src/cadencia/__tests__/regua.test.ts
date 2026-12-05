import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  horarioSP,
  numeroFechamentoDe,
  perdidoAntesDoCorte,
  PADRAO_DECISAO,
  proximas,
  proximoHorarioFechamento,
  tardeDoDia,
  tituloFechamentoDe,
  zapDe,
} from '../regua.ts';
import { MOTIVOS, MOTIVOS_DO_CRM } from '../motivos-perda.ts';

// 2026-08-19 10:00 em São Paulo (13:00 UTC).
const MANHA_SP = new Date('2026-08-19T13:00:00.000Z');
// 2026-08-19 17:00 em São Paulo (20:00 UTC).
const FIM_DE_TARDE_SP = new Date('2026-08-19T20:00:00.000Z');

test('FUP 1 vence no instante da qualificação', () => {
  const [toque] = proximas('Luc Test', 0, MANHA_SP);

  assert.equal(toque.titulo, 'FUP 1 (mensagem, abordar agora) — Luc Test');
  assert.equal(toque.dueAt, MANHA_SP.toISOString());
});

test('FUP 2 vence 1h30 depois da conclusão da FUP 1', () => {
  const [toque] = proximas('Luc Test', 1, MANHA_SP);

  assert.equal(toque.titulo, 'FUP 2 (ligação, ~1h30 depois) — Luc Test');
  assert.equal(toque.dueAt, '2026-08-19T14:30:00.000Z');
});

test('FUP 3 vence na manhã seguinte às 9h30 de São Paulo', () => {
  const [toque] = proximas('Luc Test', 2, MANHA_SP);

  assert.equal(toque.dueAt, '2026-08-20T12:30:00.000Z');
});

test('FUP 4 concluída de manhã vence hoje às 16h de São Paulo', () => {
  const [toque] = proximas('Luc Test', 3, MANHA_SP);

  assert.equal(toque.dueAt, '2026-08-19T19:00:00.000Z');
});

test('FUP 4 concluída após as 16h empurra para amanhã às 16h', () => {
  assert.equal(tardeDoDia(FIM_DE_TARDE_SP), '2026-08-20T19:00:00.000Z');
});

test('FUP 8 vence no dia seguinte às 16h; FUP 9 na manhã seguinte', () => {
  assert.equal(proximas('X', 7, MANHA_SP)[0].dueAt, '2026-08-20T19:00:00.000Z');
  assert.equal(proximas('X', 8, MANHA_SP)[0].dueAt, '2026-08-20T12:30:00.000Z');
});

test('depois da FUP 9 a régua não agenda mais toques', () => {
  assert.deepEqual(proximas('X', 9, MANHA_SP), []);
  assert.deepEqual(proximas('X', 12, MANHA_SP), []);
});

test('virada de mês: manhã seguinte de 31/08 é 01/09', () => {
  const fimDeMes = new Date('2026-08-31T13:00:00.000Z');

  assert.equal(horarioSP(fimDeMes, 1, 9, 30), '2026-09-01T12:30:00.000Z');
});

test('FUP final do Break cai 25 dias depois às 11h de São Paulo', () => {
  assert.equal(horarioSP(MANHA_SP, 25, 11, 0), '2026-09-13T14:00:00.000Z');
});

test('zapDe aceita número real e rejeita vazio ou lixo', () => {
  const zap = zapDe('+55 41 99999-8888');

  assert.ok(zap);
  assert.equal(zap.label, '+55 41 99999-8888');
  // Link fundo: leva o telefone no `?tel=` pra abrir direto na conversa.
  assert.equal(zap.url, 'https://wpp.petbeetools.com.br/?tel=5541999998888');
  assert.ok(zap.markdown.includes('abrir conversa'));
  assert.equal(zapDe(''), null);
  assert.equal(zapDe('abc'), null);
  assert.equal(zapDe(null), null);
});

test('régua de Fechamento: próximo horário entre 8h, 14h e 17h de São Paulo', () => {
  // 07h SP → 8h do mesmo dia.
  assert.deepEqual(proximoHorarioFechamento(new Date('2026-08-19T10:00:00.000Z')), {
    dueAt: '2026-08-19T11:00:00.000Z',
    rotulo: 'manhã',
  });
  // 10h SP → 14h.
  assert.deepEqual(proximoHorarioFechamento(MANHA_SP), {
    dueAt: '2026-08-19T17:00:00.000Z',
    rotulo: 'tarde',
  });
  // 14h em ponto → 17h (estritamente depois).
  assert.deepEqual(proximoHorarioFechamento(new Date('2026-08-19T17:00:00.000Z')), {
    dueAt: '2026-08-19T20:00:00.000Z',
    rotulo: 'fim do dia',
  });
  // 17h SP → 8h do dia seguinte.
  assert.deepEqual(proximoHorarioFechamento(FIM_DE_TARDE_SP), {
    dueAt: '2026-08-20T11:00:00.000Z',
    rotulo: 'manhã',
  });
  // 23h SP (02h UTC do dia seguinte) → 8h do dia seguinte em SP.
  assert.deepEqual(proximoHorarioFechamento(new Date('2026-08-20T02:00:00.000Z')), {
    dueAt: '2026-08-20T11:00:00.000Z',
    rotulo: 'manhã',
  });
});

test('título do toque de Fechamento e leitura do número', () => {
  const titulo = tituloFechamentoDe(4, 'tarde', 'Luc Test');

  assert.equal(titulo, 'Fechamento 4/30 (tarde) — Luc Test');
  assert.equal(numeroFechamentoDe(titulo), 4);
  assert.equal(numeroFechamentoDe('Fechamento do contrato com o cliente'), null);
  assert.equal(PADRAO_DECISAO.test('Decidir: Ganho, Break ou Perdido? — Luc Test'), true);
  assert.equal(PADRAO_DECISAO.test('Decidir: Break ou Perdido? — Luc Test'), true);
  assert.equal(PADRAO_DECISAO.test('Decidir: o que fazer com o cliente'), false);
});

test('link da inbox: Vendas sem frente (igual a antes), Referidos com &frente=referidos', () => {
  const vendas = zapDe('+55 41 99999-8888');
  const referidos = zapDe('+55 41 99999-8888', 'referidos');

  assert.deepEqual(vendas, {
    label: '+55 41 99999-8888',
    url: 'https://wpp.petbeetools.com.br/?tel=5541999998888',
    markdown: '**WhatsApp:** +55 41 99999-8888 — [abrir conversa](https://wpp.petbeetools.com.br/?tel=5541999998888)',
  });
  assert.equal(referidos?.url, 'https://wpp.petbeetools.com.br/?tel=5541999998888&frente=referidos');
  assert.equal(
    referidos?.markdown,
    '**WhatsApp:** +55 41 99999-8888 — [abrir conversa](https://wpp.petbeetools.com.br/?tel=5541999998888&frente=referidos)',
  );
});

test('corte da guarda de motivo: 01/09/2026 00h de São Paulo', () => {
  assert.equal(perdidoAntesDoCorte('2026-09-01T02:59:59.000Z'), true);
  assert.equal(perdidoAntesDoCorte('2026-09-01T03:00:00.000Z'), false);
  assert.equal(perdidoAntesDoCorte('2024-09-11T12:00:00.000Z'), true);
  assert.equal(perdidoAntesDoCorte(null), false);
});

// Motivos do botão Perdido do painel Régua Petbee (src/cadencia/motivos-perda.ts).

const valoresDaRegua = MOTIVOS.map((m) => m.valor as string);
const oficiais = new Set<string>(MOTIVOS_DO_CRM);

test('motivos: todo valor da régua existe no CRM (valor velho é recusado ao salvar)', () => {
  const fora = valoresDaRegua.filter((valor) => !oficiais.has(valor));

  assert.deepEqual(fora, []);
});

test('motivos: a régua oferece todas as opções do CRM, sem repetir', () => {
  assert.equal(new Set(valoresDaRegua).size, valoresDaRegua.length);
  assert.deepEqual([...valoresDaRegua].sort(), [...MOTIVOS_DO_CRM].sort());
});

test('motivos: os valores renomeados em 08/10/2026 não voltam', () => {
  const todos = new Set<string>([...valoresDaRegua, ...MOTIVOS_DO_CRM]);

  for (const velho of ['CONCORRENTE', 'PET_10', 'PET_DESQUALIFICADO_QF']) {
    assert.equal(todos.has(velho), false, `${velho} não existe mais no CRM`);
  }
});

test('motivos: "Carência" (05/12/2026) existe no CRM e fica logo depois de "Falta de cobertura" no menu', () => {
  assert.equal(oficiais.has('CARENCIA'), true);

  const cobertura = valoresDaRegua.indexOf('FALTA_DE_COBERTURA_ESPECIFICA');

  assert.equal(valoresDaRegua[cobertura + 1], 'CARENCIA');
  assert.equal(MOTIVOS.find((m) => m.valor === 'CARENCIA')?.rotulo, 'Carência');
});

test('motivos: todo motivo tem rótulo para o vendedor', () => {
  assert.deepEqual(
    MOTIVOS.filter((m) => m.rotulo.trim() === '').map((m) => m.valor),
    [],
  );
});
