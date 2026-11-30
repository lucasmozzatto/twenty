import assert from 'node:assert/strict';
import { test } from 'node:test';

import { separarPorIsolamento } from '../isolamento.ts';
import { computePlan, type OppDoFunil, type PlanOp, type TaskAberta } from '../plan.ts';
import { computePlanReferidos, type OppReferido } from '../plan-referidos.ts';

const AGORA = new Date('2026-12-01T13:00:00.000Z');
const ZAP = { primaryLinkUrl: 'https://wpp.petbeetools.com.br/?tel=5541999998888' };

const ctx = (titulos: Record<string, string>, cards: string[]) => ({
  tituloDaTask: new Map(Object.entries(titulos)),
  cardsDaRegua: new Set(cards),
});

const criar = (oppId: string, title: string): PlanOp => ({
  kind: 'createTask',
  oppId,
  data: { title, status: 'TODO', dueAt: AGORA.toISOString(), assigneeId: 'm' },
});

test('trava: Vendas não cria task no card do Referidos nem com título do Referidos', () => {
  const c = ctx({}, ['v1']);
  const { aceitas, recusadas } = separarPorIsolamento(
    [criar('v1', 'FUP 1 (mensagem, abordar agora) — A'), criar('r1', 'FUP 1 (mensagem, abordar agora) — B'), criar('v1', 'Referido D0 (ligação) — C')],
    'VENDAS',
    c,
  );

  assert.equal(aceitas.length, 1);
  assert.equal(recusadas.length, 2);
});

test('trava: cada régua só altera ou apaga task do próprio padrão', () => {
  const c = ctx({ fup: 'FUP 2 (ligação, ~1h30 depois) — A', ref: 'Referido D1 (ligação) — B' }, ['v1', 'r1']);
  const ops: PlanOp[] = [
    { kind: 'deleteTask', taskId: 'fup' },
    { kind: 'deleteTask', taskId: 'ref' },
    { kind: 'updateTask', taskId: 'desconhecida', data: { status: 'DONE' } },
  ];

  assert.deepEqual(
    separarPorIsolamento(ops, 'VENDAS', c).aceitas,
    [{ kind: 'deleteTask', taskId: 'fup' }],
  );
  assert.deepEqual(
    separarPorIsolamento(ops, 'REFERIDOS', c).aceitas,
    [{ kind: 'deleteTask', taskId: 'ref' }],
  );
});

test('trava: a régua do Referidos nunca altera o card', () => {
  const { recusadas } = separarPorIsolamento(
    [{ kind: 'updateOpportunity', oppId: 'r1', data: { fupNumero: 1 } }],
    'REFERIDOS',
    ctx({}, ['r1']),
  );

  assert.equal(recusadas.length, 1);
});

// Um retrato com as duas réguas ao mesmo tempo, como a reconciliação vê.
const vendas: OppDoFunil[] = [
  {
    id: 'v1',
    name: 'Vendas A',
    stage: 'EM_NEGOCIACAO',
    fupNumero: 1,
    whatsapp: '+55 41 98888-7777',
    ownerId: 'vitoria',
    tarefas: [{ id: 'vf1', title: 'FUP 1 (mensagem, abordar agora) — Vendas A', status: 'DONE' }],
  },
  { id: 'v2', name: 'Vendas B', stage: 'FECHAMENTO', whatsapp: '+55 41 97777-6666', tarefas: [] },
];
const referidos: OppReferido[] = [
  { id: 'r1', name: 'Indi A', stage: 'EM_QUALIFICACAO', createdAt: '2026-11-20T12:00:00.000Z', whatsapp: '+55 41 96666-5555', tarefas: [] },
  {
    id: 'r2',
    name: 'Indi B',
    stage: 'BREAK',
    createdAt: '2026-11-01T12:00:00.000Z',
    proximoContato: '2026-12-15T15:00:00.000Z',
    tarefas: [{ id: 'rd', title: 'Referido D2 (ligação) — Indi B', status: 'TODO', whatsapp: ZAP }],
  },
];
const abertasReferidos: TaskAberta[] = [
  { id: 'rd', title: 'Referido D2 (ligação) — Indi B', targetOpportunityId: 'r2' },
  { id: 'rw', title: 'Referido D4 (ligação) — Indi C', targetOpportunityId: 'r3' },
];
const foraReferidos = { r3: { id: 'r3', stage: 'WON', funnel: 'REFERIDOS' } };

test('o plano de Vendas é o mesmo com ou sem as tasks e cards do Referidos no retrato', () => {
  const sem = computePlan({ agora: AGORA, funil: vendas, abertas: [], perdidasSemMotivo: [], foraDoFunil: {} });
  const com = computePlan({
    agora: AGORA,
    funil: vendas,
    abertas: abertasReferidos,
    perdidasSemMotivo: [],
    foraDoFunil: foraReferidos,
  });

  assert.ok(sem.length > 0);
  assert.deepEqual(com, sem);
});

test('com as duas réguas juntas, a trava não recusa nada: cada uma fica no seu funil', () => {
  const abertas = abertasReferidos;
  const titulos: Record<string, string> = {};

  for (const t of abertas) titulos[t.id] = t.title;
  for (const opp of [...vendas, ...referidos]) for (const t of opp.tarefas) titulos[t.id] = t.title;

  const opsVendas = computePlan({ agora: AGORA, funil: vendas, abertas, perdidasSemMotivo: [], foraDoFunil: foraReferidos });
  const opsReferidos = computePlanReferidos({ agora: AGORA, funil: referidos, abertas, foraDoFunil: foraReferidos });

  assert.ok(opsReferidos.length >= 3);
  assert.deepEqual(separarPorIsolamento(opsVendas, 'VENDAS', ctx(titulos, ['v1', 'v2'])).recusadas, []);
  assert.deepEqual(separarPorIsolamento(opsReferidos, 'REFERIDOS', ctx(titulos, ['r1', 'r2'])).recusadas, []);
});

test('nenhuma task de Vendas leva a frente do Referidos, e toda task do Referidos leva', () => {
  const opsVendas = computePlan({ agora: AGORA, funil: vendas, abertas: [], perdidasSemMotivo: [], foraDoFunil: {} });
  const opsReferidos = computePlanReferidos({ agora: AGORA, funil: referidos, abertas: [], foraDoFunil: {} });
  const links = (ops: PlanOp[]) =>
    ops.flatMap((op) => (op.kind === 'createTask' && op.data.whatsapp ? [op.data.whatsapp.primaryLinkUrl] : []));

  assert.ok(links(opsVendas).length > 0 && links(opsReferidos).length > 0);
  assert.ok(links(opsVendas).every((url) => !url.includes('frente=')));
  assert.ok(links(opsReferidos).every((url) => url.endsWith('&frente=referidos')));
});

test('trava: uma régua não escreve o funil da outra no campo da task', () => {
  const c = ctx({ fup: 'FUP 2 (ligação, ~1h30 depois) — A' }, ['v1']);
  const ops: PlanOp[] = [
    { kind: 'updateTask', taskId: 'fup', data: { funnel: 'REFERIDOS' } },
    { kind: 'createTask', oppId: 'v1', data: { title: 'FUP 1 (mensagem, abordar agora) — A', status: 'TODO', dueAt: AGORA.toISOString(), assigneeId: 'm', funnel: 'REFERIDOS' } },
    { kind: 'updateTask', taskId: 'fup', data: { funnel: 'VENDAS' } },
  ];
  const { aceitas, recusadas } = separarPorIsolamento(ops, 'VENDAS', c);

  assert.equal(recusadas.length, 2);
  assert.deepEqual(aceitas, [{ kind: 'updateTask', taskId: 'fup', data: { funnel: 'VENDAS' } }]);
});

test('com as duas réguas, cada task criada leva o funil da sua régua', () => {
  const opsVendas = computePlan({ agora: AGORA, funil: vendas, abertas: [], perdidasSemMotivo: [], foraDoFunil: {} });
  const opsReferidos = computePlanReferidos({ agora: AGORA, funil: referidos, abertas: [], foraDoFunil: {} });
  const funis = (ops: PlanOp[]) => ops.flatMap((op) => (op.kind === 'createTask' ? [op.data.funnel] : []));

  assert.ok(funis(opsVendas).length > 0 && funis(opsVendas).every((f) => f === 'VENDAS'));
  assert.ok(funis(opsReferidos).length > 0 && funis(opsReferidos).every((f) => f === 'REFERIDOS'));
});
