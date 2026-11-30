import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  computePlanReferidos,
  type OppReferido,
  type PlanReferidosInput,
} from '../plan-referidos.ts';
import { type PlanOp } from '../plan.ts';

const LUCAS = '795ba4af-c84a-4e6f-a0b9-1ce0e7bb47a1';
// 01/12/2026 10h em São Paulo.
const AGORA = new Date('2026-12-01T13:00:00.000Z');
const LINK = 'https://wpp.petbeetools.com.br/?tel=5541999998888&frente=referidos';
const LINK_SEM_FRENTE = 'https://wpp.petbeetools.com.br/?tel=5541999998888';
const ZAP = { primaryLinkUrl: LINK };

function entrada(parcial: Partial<PlanReferidosInput>): PlanReferidosInput {
  return { agora: AGORA, funil: [], abertas: [], foraDoFunil: {}, ...parcial };
}

function cardDe(parcial: Partial<OppReferido>): OppReferido {
  return {
    id: 'r1',
    name: 'Indi Test',
    stage: 'EM_QUALIFICACAO',
    createdAt: '2026-12-01T12:00:00.000Z',
    whatsapp: '+55 41 99999-8888',
    tarefas: [],
    ...parcial,
  };
}

function criacoes(ops: PlanOp[]): Extract<PlanOp, { kind: 'createTask' }>[] {
  return ops.filter((op): op is Extract<PlanOp, { kind: 'createTask' }> => op.kind === 'createTask');
}

const feito = (dia: number, dueAt = '2026-11-30T20:00:00.000Z') => ({
  id: `d${dia}`,
  title: `Referido D${dia} (ligação) — Indi Test`,
  status: 'DONE',
  dueAt,
});

test('indicado novo ganha o D0 (ligação, 17h, link da conversa); sem dono, vai para o Lucas', () => {
  const [op] = criacoes(computePlanReferidos(entrada({ funil: [cardDe({})] })));

  assert.equal(op.oppId, 'r1');
  assert.equal(op.data.title, 'Referido D0 (ligação) — Indi Test');
  assert.equal(op.data.dueAt, '2026-12-01T20:00:00.000Z');
  assert.equal(op.data.assigneeId, LUCAS);
  assert.equal(op.data.whatsapp?.primaryLinkUrl, LINK);
});

test('com dono, a tarefa é do dono do card', () => {
  const [op] = criacoes(computePlanReferidos(entrada({ funil: [cardDe({ ownerId: 'vendedora' })] })));

  assert.equal(op.data.assigneeId, 'vendedora');
});

test('um dos 21 cards antigos entra com UMA tarefa, vencendo agora', () => {
  const ops = computePlanReferidos(
    entrada({ funil: [cardDe({ createdAt: '2026-10-20T22:45:00.000Z' })] }),
  );

  assert.equal(ops.length, 1);
  assert.equal(criacoes(ops)[0].data.title, 'Referido D0 (ligação) — Indi Test');
  assert.equal(criacoes(ops)[0].data.dueAt, AGORA.toISOString());
});

test('D0 concluído cria o D1; com o D1 aberto nada muda', () => {
  const card = cardDe({ tarefas: [feito(0)] });
  const [op] = criacoes(computePlanReferidos(entrada({ funil: [card] })));

  assert.equal(op.data.title, 'Referido D1 (ligação) — Indi Test');
  assert.equal(op.data.dueAt, '2026-12-02T20:00:00.000Z');

  const aberto = { id: 'a1', title: op.data.title, status: 'TODO', dueAt: op.data.dueAt, assigneeId: LUCAS, whatsapp: ZAP };

  assert.deepEqual(
    computePlanReferidos(entrada({ funil: [cardDe({ tarefas: [feito(0), aberto] })] })),
    [],
  );
});

test('trocou o dono: a tarefa aberta passa para o novo dono', () => {
  const aberto = { id: 'a1', title: 'Referido D1 (ligação) — Indi Test', status: 'TODO', assigneeId: LUCAS, whatsapp: ZAP };

  assert.deepEqual(
    computePlanReferidos(
      entrada({ funil: [cardDe({ ownerId: 'vendedora', tarefas: [feito(0), aberto] })] }),
    ),
    [{ kind: 'updateTask', taskId: 'a1', data: { assigneeId: 'vendedora' } }],
  );
});

test('duplicata aberta do mesmo toque é apagada', () => {
  const t = (id: string) => ({ id, title: 'Referido D1 (ligação) — Indi Test', status: 'TODO', assigneeId: LUCAS, whatsapp: ZAP });

  assert.deepEqual(
    computePlanReferidos(entrada({ funil: [cardDe({ tarefas: [feito(0), t('a'), t('b')] })] })),
    [{ kind: 'deleteTask', taskId: 'b' }],
  );
});

test('depois do D16 nasce Confirmar Perdido, uma vez só', () => {
  const todos = [0, 1, 2, 4, 6, 10, 16].map((dia) => feito(dia));
  const [op] = criacoes(computePlanReferidos(entrada({ funil: [cardDe({ tarefas: todos })] })));

  assert.equal(op.data.title, 'Confirmar Perdido (Referidos) — Indi Test');
  assert.equal(op.data.dueAt, '2026-12-01T20:00:00.000Z');
  assert.match(op.data.bodyV2?.markdown ?? '', /nunca marca Perdido sozinho/);
  assert.match(op.data.bodyV2?.markdown ?? '', /abrir conversa/);

  const confirmar = (status: string) => ({ id: 'c1', title: op.data.title, status, assigneeId: LUCAS, whatsapp: ZAP });

  // Aberta: fica.
  assert.deepEqual(computePlanReferidos(entrada({ funil: [cardDe({ tarefas: [...todos, confirmar('TODO')] })] })), []);
  // Concluída sem mover o card: não é perdido, a régua termina; nada renasce.
  assert.deepEqual(computePlanReferidos(entrada({ funil: [cardDe({ tarefas: [...todos, confirmar('DONE')] })] })), []);
});

test('Break: toques abertos somem e nasce o Retomar na data gravada no card', () => {
  const card = cardDe({
    stage: 'BREAK',
    proximoContato: '2027-01-08T12:44:00.000Z',
    tarefas: [feito(0), { id: 'a1', title: 'Referido D1 (ligação) — Indi Test', status: 'TODO', whatsapp: ZAP }],
  });
  const ops = computePlanReferidos(entrada({ funil: [card] }));

  assert.deepEqual(ops.filter((op) => op.kind === 'deleteTask'), [{ kind: 'deleteTask', taskId: 'a1' }]);
  assert.equal(criacoes(ops)[0].data.title, 'Retomar indicado (Referidos) — Indi Test');
  assert.equal(criacoes(ops)[0].data.dueAt, '2027-01-08T12:44:00.000Z');
});

test('Break: a inbox muda a data e o Retomar aberto acompanha', () => {
  const card = cardDe({
    stage: 'BREAK',
    proximoContato: '2027-02-01T15:00:00.000Z',
    tarefas: [{ id: 'rt', title: 'Retomar indicado (Referidos) — Indi Test', status: 'TODO', dueAt: '2027-01-08T12:44:00.000Z', assigneeId: LUCAS, whatsapp: ZAP }],
  });

  assert.deepEqual(computePlanReferidos(entrada({ funil: [card] })), [
    { kind: 'updateTask', taskId: 'rt', data: { dueAt: '2027-02-01T15:00:00.000Z' } },
  ]);
});

test('Break sem data no card: Retomar em 30 dias, às 17h', () => {
  const [op] = criacoes(computePlanReferidos(entrada({ funil: [cardDe({ stage: 'BREAK' })] })));

  assert.equal(op.data.dueAt, '2026-12-31T20:00:00.000Z');
});

test('Break: Retomar concluído na data do card não renasce até a inbox gravar outra data', () => {
  const card = cardDe({
    stage: 'BREAK',
    proximoContato: '2026-11-25T15:00:00.000Z',
    tarefas: [{ id: 'rt', title: 'Retomar indicado (Referidos) — Indi Test', status: 'DONE', dueAt: '2026-11-25T15:00:00.000Z' }],
  });

  assert.deepEqual(computePlanReferidos(entrada({ funil: [card] })), []);
  assert.equal(
    criacoes(computePlanReferidos(entrada({ funil: [{ ...card, proximoContato: '2026-12-20T15:00:00.000Z' }] })))[0].data.dueAt,
    '2026-12-20T15:00:00.000Z',
  );
});

test('saiu do Break: o Retomar aberto some e a régua segue de onde parou', () => {
  const card = cardDe({
    tarefas: [feito(0), feito(1), { id: 'rt', title: 'Retomar indicado (Referidos) — Indi Test', status: 'TODO', whatsapp: ZAP }],
  });
  const ops = computePlanReferidos(entrada({ funil: [card] }));

  assert.deepEqual(ops.filter((op) => op.kind === 'deleteTask'), [{ kind: 'deleteTask', taskId: 'rt' }]);
  assert.equal(criacoes(ops)[0].data.title, 'Referido D2 (ligação) — Indi Test');
});

test('card ganho, perdido ou levado para Vendas: a tarefa aberta do Referidos some', () => {
  const abertas = [
    { id: 'g', title: 'Referido D2 (ligação) — A', targetOpportunityId: 'won' },
    { id: 'p', title: 'Confirmar Perdido (Referidos) — B', targetOpportunityId: 'lost' },
    { id: 'v', title: 'Referido D4 (ligação) — C', targetOpportunityId: 'vendas' },
  ];
  const ops = computePlanReferidos(
    entrada({
      abertas,
      foraDoFunil: {
        won: { id: 'won', stage: 'WON', funnel: 'REFERIDOS' },
        lost: { id: 'lost', stage: 'LOST', funnel: 'REFERIDOS' },
        vendas: { id: 'vendas', stage: 'EM_NEGOCIACAO', funnel: 'VENDAS' },
      },
    }),
  );

  assert.deepEqual(ops.map((op) => (op.kind === 'deleteTask' ? op.taskId : op.kind)), ['g', 'p', 'v']);
});

test('a régua do Referidos nunca toca task de Vendas, nem no próprio card', () => {
  const card = cardDe({
    tarefas: [
      feito(0),
      { id: 'fup', title: 'FUP 3 (mensagem + ligação, manhã) — Indi Test', status: 'TODO', whatsapp: ZAP },
      { id: 'man', title: 'Ligar de novo amanhã', status: 'TODO' },
    ],
  });
  const ops = computePlanReferidos(
    entrada({
      funil: [card],
      abertas: [{ id: 'fup2', title: 'FUP 1 (mensagem, abordar agora) — Z', targetOpportunityId: 'x' }],
      foraDoFunil: { x: { id: 'x', stage: 'WON', funnel: 'VENDAS' } },
    }),
  );

  assert.deepEqual(ops.map((op) => op.kind), ['createTask']);
});

test('link da task do Referidos leva &frente=referidos, também no texto', () => {
  const [op] = criacoes(computePlanReferidos(entrada({ funil: [cardDe({})] })));

  assert.equal(op.data.whatsapp?.primaryLinkUrl, LINK);
  assert.match(op.data.bodyV2?.markdown ?? '', /\?tel=5541999998888&frente=referidos\)/);
});

test('task aberta com o link antigo (sem a frente) é curada na reconciliação seguinte', () => {
  const antigo = { primaryLinkUrl: LINK_SEM_FRENTE };
  const toque = { id: 'a1', title: 'Referido D1 (ligação) — Indi Test', status: 'TODO', assigneeId: LUCAS, whatsapp: antigo };
  const [op] = computePlanReferidos(entrada({ funil: [cardDe({ tarefas: [feito(0), toque] })] }));

  assert.equal(op.kind, 'updateTask');
  assert.deepEqual(op.kind === 'updateTask' ? op.data.whatsapp : null, {
    primaryLinkLabel: '+55 41 99999-8888',
    primaryLinkUrl: LINK,
  });

  // Confirmar Perdido: o link muda e o texto próprio da task continua.
  const todos = [0, 1, 2, 4, 6, 10, 16].map((dia) => feito(dia));
  const confirmar = { id: 'c1', title: 'Confirmar Perdido (Referidos) — Indi Test', status: 'TODO', assigneeId: LUCAS, whatsapp: antigo };
  const [cura] = computePlanReferidos(entrada({ funil: [cardDe({ tarefas: [...todos, confirmar] })] }));
  const data = cura.kind === 'updateTask' ? cura.data : {};

  assert.deepEqual(data.whatsapp, { primaryLinkLabel: '+55 41 99999-8888', primaryLinkUrl: LINK });
  assert.match(JSON.stringify(data.bodyV2), /nunca marca Perdido sozinho/);
  assert.match(JSON.stringify(data.bodyV2), /frente=referidos/);

  // Já com o link novo: nada a fazer.
  assert.deepEqual(
    computePlanReferidos(entrada({ funil: [cardDe({ tarefas: [feito(0), { ...toque, whatsapp: ZAP }] })] })),
    [],
  );
});

test('campo Funil: task nova do Referidos nasce com REFERIDOS; a aberta vazia é marcada', () => {
  const [op] = criacoes(computePlanReferidos(entrada({ funil: [cardDe({})] })));

  assert.equal(op.data.funnel, 'REFERIDOS');

  const toque = { id: 'a1', title: 'Referido D1 (ligação) — Indi Test', status: 'TODO', assigneeId: LUCAS, whatsapp: { primaryLinkUrl: LINK_SEM_FRENTE }, funnel: null };
  const ops = computePlanReferidos(entrada({ funil: [cardDe({ tarefas: [feito(0), toque] })] }));

  // Link novo e funil na mesma op.
  assert.equal(ops.length, 1);
  assert.equal(ops[0].kind === 'updateTask' ? ops[0].data.funnel : null, 'REFERIDOS');
  assert.equal(
    ops[0].kind === 'updateTask' ? (ops[0].data.whatsapp as { primaryLinkUrl: string }).primaryLinkUrl : null,
    LINK,
  );
});
