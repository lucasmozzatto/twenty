import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  dataDeRetomar,
  diaDoToque,
  PADRAO_REFERIDOS,
  proximoDia,
  tituloConfirmarPerdidoDe,
  tituloRetomarDe,
  tituloToqueReferidoDe,
  vencimentoConfirmar,
  vencimentoRetomarPadrao,
  vencimentoToque,
} from '../regua-referidos.ts';
import {
  PADRAO_DECISAO,
  PADRAO_FECHAMENTO,
  PADRAO_FUP,
  PADRAO_MOTIVO,
} from '../regua.ts';

// São Paulo = UTC-3: 17h SP = 20:00 UTC.
const CHEGADA_10H = new Date('2026-12-01T13:00:00.000Z');

test('D0 vence às 17h do dia da chegada', () => {
  assert.equal(vencimentoToque(CHEGADA_10H, 0, CHEGADA_10H, null), '2026-12-01T20:00:00.000Z');
});

test('D0 de quem chega depois das 17h vence na hora', () => {
  const chegada = new Date('2026-12-01T21:30:00.000Z');

  assert.equal(vencimentoToque(chegada, 0, chegada, null), '2026-12-01T21:30:00.000Z');
});

test('card antigo entra na régua com o D0 vencendo agora, sem empilhar', () => {
  const agora = new Date('2026-12-01T13:00:00.000Z');

  assert.equal(
    vencimentoToque(new Date('2026-11-10T15:00:00.000Z'), 0, agora, null),
    agora.toISOString(),
  );
});

test('toque no prazo: o seguinte vence às 17h do dia previsto pela chegada', () => {
  const concluiuD0 = new Date('2026-12-01T15:00:00.000Z');

  assert.equal(vencimentoToque(CHEGADA_10H, 1, concluiuD0, 0), '2026-12-02T20:00:00.000Z');
  assert.equal(
    vencimentoToque(CHEGADA_10H, 4, new Date('2026-12-03T15:00:00.000Z'), 2),
    '2026-12-05T20:00:00.000Z',
  );
});

test('quem atrasa reancora: o próximo respeita o intervalo contado da conclusão', () => {
  const chegadaAntiga = new Date('2026-11-10T15:00:00.000Z');

  // D0 feito hoje: o D1 é amanhã às 17h, não "agora" de novo.
  assert.equal(
    vencimentoToque(chegadaAntiga, 1, new Date('2026-12-01T13:00:00.000Z'), 0),
    '2026-12-02T20:00:00.000Z',
  );
  // D2 feito às 18h de 03/12: o D4 é dali a 2 dias, às 17h.
  assert.equal(
    vencimentoToque(chegadaAntiga, 4, new Date('2026-12-03T21:00:00.000Z'), 2),
    '2026-12-05T20:00:00.000Z',
  );
  // Concluído às 23h de São Paulo (02h UTC do dia seguinte): conta o dia de São Paulo.
  assert.equal(
    vencimentoToque(chegadaAntiga, 2, new Date('2026-12-02T02:00:00.000Z'), 1),
    '2026-12-02T20:00:00.000Z',
  );
});

test('a sequência de toques é 0, 1, 2, 4, 6, 10, 16 e acaba', () => {
  const sequencia: number[] = [];
  let dia = proximoDia(null);

  while (dia !== null) {
    sequencia.push(dia);
    dia = proximoDia(dia);
  }
  assert.deepEqual(sequencia, [0, 1, 2, 4, 6, 10, 16]);
});

test('Confirmar Perdido vence às 17h, ou na hora se já passou', () => {
  assert.equal(vencimentoConfirmar(CHEGADA_10H), '2026-12-01T20:00:00.000Z');
  assert.equal(
    vencimentoConfirmar(new Date('2026-12-01T21:00:00.000Z')),
    '2026-12-01T21:00:00.000Z',
  );
});

test('retomar: data do card quando válida; sem ela, 30 dias às 17h', () => {
  assert.equal(dataDeRetomar('2027-01-08T12:44:00.000Z'), '2027-01-08T12:44:00.000Z');
  assert.equal(dataDeRetomar(null), null);
  assert.equal(dataDeRetomar('lixo'), null);
  assert.equal(vencimentoRetomarPadrao(CHEGADA_10H), '2026-12-31T20:00:00.000Z');
});

test('títulos do Referidos: formato exato e leitura do dia', () => {
  assert.equal(tituloToqueReferidoDe(4, 'Indi'), 'Referido D4 (ligação) — Indi');
  assert.equal(tituloConfirmarPerdidoDe('Indi'), 'Confirmar Perdido (Referidos) — Indi');
  assert.equal(tituloRetomarDe('Indi'), 'Retomar indicado (Referidos) — Indi');
  assert.equal(diaDoToque('Referido D16 (ligação) — Indi'), 16);
  assert.equal(diaDoToque('FUP 1 (mensagem, abordar agora) — Indi'), null);
});

test('os padrões das duas réguas não se cruzam', () => {
  const referidos = [
    tituloToqueReferidoDe(0, 'X'),
    tituloConfirmarPerdidoDe('X'),
    tituloRetomarDe('X'),
  ];
  const vendas = [
    'FUP 1 (mensagem, abordar agora) — X',
    'FUP final (antes do lost) — X',
    'Fechamento 4/30 (tarde) — X',
    'Decidir: Break ou Perdido? — X',
    'Decidir: Ganho, Break ou Perdido? — X',
    'Preencher motivo da perda — X',
  ];
  const padroesVendas = [PADRAO_FUP, PADRAO_FECHAMENTO, PADRAO_DECISAO, PADRAO_MOTIVO];

  for (const titulo of referidos) {
    assert.equal(PADRAO_REFERIDOS.test(titulo), true, titulo);
    assert.equal(padroesVendas.some((p) => p.test(titulo)), false, titulo);
  }
  for (const titulo of vendas) {
    assert.equal(PADRAO_REFERIDOS.test(titulo), false, titulo);
  }
  assert.equal(PADRAO_REFERIDOS.test('Ligar para o Referido amanhã'), false);
});
