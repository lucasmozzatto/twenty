// Lê a fotografia do CRM, calcula o plano (plan.ts) e — fora do modo sombra — executa.
// Toda entrada do motor (cron ou evento) passa por aqui; falhas disparam o alerta.
//
// As chamadas usam GraphQL cru (fetch + token do app) em vez do cliente tipado:
// o validador do twenty-client-sdk não enxerga o campo custom `whatsapp` da Task
// aninhada via taskTargets, e estas queries são as mesmas já provadas no motor n8n.
import {
  INICIO_GUARDA_MOTIVO,
  PADRAO_DECISAO,
  PADRAO_FECHAMENTO,
  PADRAO_FUP,
  PADRAO_MOTIVO,
} from './regua.ts';
import { ETAPAS_DA_REGUA_REFERIDOS, PADRAO_REFERIDOS } from './regua-referidos.ts';
import { computePlanReferidos, type OppReferido } from './plan-referidos.ts';
import { separarPorIsolamento, type Recusada, type Regua } from './isolamento.ts';
import {
  computePlan,
  type OppDoFunil,
  type OppForaDoFunil,
  type PlanOp,
  type TaskAberta,
  type TaskDoFunil,
} from './plan.ts';
import { comTentativas, descreverErro, RespostaSemJson } from './rede.ts';

type Edge<T> = { node: T };
type Conexao<T> = { edges: Edge<T>[] } | null | undefined;
type Pagina<T> =
  | { edges: Edge<T>[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string | null } }
  | null
  | undefined;

function nodesDe<T>(conexao: Conexao<T>): T[] {
  return (conexao?.edges ?? []).map((edge) => edge.node);
}

// Falha passageira de rede não vira alerta de primeira: até 3 tentativas, com as
// regras de rede.ts (escrita só repete quando o pedido nem chegou ao CRM).
async function gql<TData>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<TData> {
  const leitura = !/^\s*mutation\b/.test(query);

  return comTentativas(() => gqlUmaVez<TData>(query, variables), leitura);
}

async function gqlUmaVez<TData>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<TData> {
  const url = `${process.env.TWENTY_API_URL}/graphql`;
  const resposta = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${process.env.TWENTY_APP_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({ query, variables }),
  });

  const texto = await resposta.text();
  let corpo: { data?: TData; errors?: { message: string }[] };

  try {
    corpo = JSON.parse(texto);
  } catch {
    throw new RespostaSemJson(resposta.status, texto);
  }

  if (corpo.errors?.length) {
    throw new Error(`GraphQL: ${corpo.errors[0].message}`);
  }
  if (!corpo.data) {
    throw new Error(`GraphQL sem data (HTTP ${resposta.status})`);
  }

  return corpo.data;
}

// Lê todas as páginas de uma consulta (a query recebe $after). Até 30/11/2026 as
// leituras paravam em 200 cards e 300 tasks: passando disso, a guarda de motivo
// se duplicava e tasks ficavam sem limpeza, sem aviso nenhum.
const LIMITE_DE_PAGINAS = 20;

async function paginar<TNo>(
  query: string,
  campo: string,
  variables: Record<string, unknown> = {},
): Promise<TNo[]> {
  const nos: TNo[] = [];
  let after: string | null = null;

  for (let pagina = 0; pagina < LIMITE_DE_PAGINAS; pagina += 1) {
    const dados: Record<string, Pagina<TNo>> = await gql<Record<string, Pagina<TNo>>>(
      query,
      { ...variables, after },
    );
    const conexao = dados[campo];

    nos.push(...nodesDe(conexao));

    const proxima = conexao?.pageInfo;

    if (!proxima?.hasNextPage || !proxima.endCursor) return nos;
    after = proxima.endCursor;
  }

  throw new Error(`leitura de ${campo} passou de ${LIMITE_DE_PAGINAS} páginas`);
}

const GERENCIADA = (titulo: string): boolean =>
  PADRAO_FUP.test(titulo) ||
  PADRAO_DECISAO.test(titulo) ||
  PADRAO_MOTIVO.test(titulo) ||
  PADRAO_FECHAMENTO.test(titulo);

const CAMPOS_DA_TASK = 'id title status dueAt assigneeId funnel whatsapp { primaryLinkUrl }';

async function carregarFunil(): Promise<OppDoFunil[]> {
  const cards = await paginar<{
    id: string;
    name: string;
    stage: string;
    fupNumero?: number | null;
    whatsapp?: string | null;
    ownerId?: string | null;
    taskTargets: Conexao<{ task: TaskDoFunil | null }>;
  }>(
    // Só o funil Vendas: a régua é do time de inbound. O funil Referidos tem régua
    // própria (plan-referidos.ts), lida em carregarFunilReferidos.
    // Fechamento entrou no funil vivo em 12/11/2026 (régua de 3 toques por dia).
    `query F($after: String) { opportunities(filter: {and: [{funnel: {eq: "VENDAS"}}, {or: [{stage: {eq: "EM_NEGOCIACAO"}}, {stage: {eq: "FECHAMENTO"}}, {stage: {eq: "BREAK"}}]}]}, first: 100, after: $after) { pageInfo { hasNextPage endCursor } edges { node { id name stage fupNumero whatsapp ownerId taskTargets { edges { node { task { ${CAMPOS_DA_TASK} } } } } } } } }`,
    'opportunities',
  );

  return cards.map((opp) => ({
    id: opp.id,
    name: opp.name,
    stage: opp.stage,
    fupNumero: opp.fupNumero,
    whatsapp: opp.whatsapp,
    ownerId: opp.ownerId,
    tarefas: nodesDe(opp.taskTargets)
      .map((alvo) => alvo.task)
      .filter((task): task is TaskDoFunil => task != null),
  }));
}

// Cards do funil Referidos que a régua dele acompanha (abertos e Break).
async function carregarFunilReferidos(): Promise<OppReferido[]> {
  const etapas = ETAPAS_DA_REGUA_REFERIDOS.map((etapa) => `{stage: {eq: "${etapa}"}}`).join(', ');
  const cards = await paginar<{
    id: string;
    name: string;
    stage: string;
    createdAt: string;
    whatsapp?: string | null;
    ownerId?: string | null;
    proximoContato?: string | null;
    taskTargets: Conexao<{ task: TaskDoFunil | null }>;
  }>(
    `query R($after: String) { opportunities(filter: {and: [{funnel: {eq: "REFERIDOS"}}, {or: [${etapas}]}]}, first: 100, after: $after) { pageInfo { hasNextPage endCursor } edges { node { id name stage createdAt whatsapp ownerId proximoContato taskTargets { edges { node { task { ${CAMPOS_DA_TASK} } } } } } } } }`,
    'opportunities',
  );

  return cards.map((opp) => ({
    id: opp.id,
    name: opp.name,
    stage: opp.stage,
    createdAt: opp.createdAt,
    whatsapp: opp.whatsapp,
    ownerId: opp.ownerId,
    proximoContato: opp.proximoContato,
    tarefas: nodesDe(opp.taskTargets)
      .map((alvo) => alvo.task)
      .filter((task): task is TaskDoFunil => task != null),
  }));
}

async function carregarAbertas(): Promise<TaskAberta[]> {
  const tasks = await paginar<{
    id: string;
    title: string;
    assigneeId?: string | null;
    funnel?: string | null;
    taskTargets: Conexao<{ targetOpportunityId: string | null }>;
  }>(
    'query T($after: String) { tasks(filter: {status: {eq: "TODO"}}, first: 200, after: $after) { pageInfo { hasNextPage endCursor } edges { node { id title assigneeId funnel taskTargets { edges { node { targetOpportunityId } } } } } } }',
    'tasks',
  );

  return tasks.map((task) => ({
    id: task.id,
    title: task.title,
    assigneeId: task.assigneeId,
    funnel: task.funnel,
    targetOpportunityId:
      nodesDe(task.taskTargets)[0]?.targetOpportunityId ?? null,
  }));
}

// Perdidos sem motivo a partir de 01/09/2026 (INICIO_GUARDA_MOTIVO). Até 30/11/2026 a
// leitura não tinha corte de data e parava em 50: os 481 perdidos sem motivo da
// migração do Bitrix entravam 50 por vez na lista do Lucas. Agora é paginada e só
// traz a operação no Twenty.
async function carregarPerdidasSemMotivo(): Promise<
  { id: string; name: string; ownerId?: string | null; closeDate?: string | null }[]
> {
  return paginar<{ id: string; name: string; ownerId?: string | null; closeDate?: string | null }>(
    `query P($after: String) { opportunities(filter: {funnel: {eq: "VENDAS"}, stage: {eq: "LOST"}, motivoLost: {is: NULL}, closeDate: {gte: "${INICIO_GUARDA_MOTIVO}"}}, first: 100, after: $after) { pageInfo { hasNextPage endCursor } edges { node { id name ownerId closeDate } } } }`,
    'opportunities',
  );
}

// Cards que são alvo de task gerenciada aberta mas não estão no funil vivo da régua
// dona da task. Traz o funil, para a limpeza saber quando o card mudou de funil.
// referidos = null quando a régua do Referidos não foi lida: aí as tasks dela não
// entram (ficam intocadas).
async function carregarForaDoFunil(
  abertas: TaskAberta[],
  idsVendas: Set<string>,
  idsReferidos: Set<string> | null,
): Promise<Record<string, OppForaDoFunil>> {
  const candidatas = new Set<string>();

  for (const task of abertas) {
    const alvo = task.targetOpportunityId;

    if (!alvo) continue;
    if (GERENCIADA(task.title) && !idsVendas.has(alvo)) candidatas.add(alvo);
    if (idsReferidos && PADRAO_REFERIDOS.test(task.title) && !idsReferidos.has(alvo)) {
      candidatas.add(alvo);
    }
  }

  const ids = [...candidatas];
  const mapa: Record<string, OppForaDoFunil> = {};

  for (let i = 0; i < ids.length; i += 100) {
    const dados = await gql<{ opportunities: Conexao<OppForaDoFunil> }>(
      'query L($f: OpportunityFilterInput) { opportunities(filter: $f, first: 100) { edges { node { id stage motivoLost funnel closeDate } } } }',
      { f: { id: { in: ids.slice(i, i + 100) } } },
    );

    for (const opp of nodesDe(dados.opportunities)) mapa[opp.id] = opp;
  }

  return mapa;
}

async function executarOp(op: PlanOp): Promise<void> {
  if (op.kind === 'createTask') {
    const criada = await gql<{ createTask: { id: string } }>(
      'mutation C($data: TaskCreateInput!) { createTask(data: $data) { id } }',
      { data: op.data },
    );

    await gql(
      'mutation V($data: TaskTargetCreateInput!) { createTaskTarget(data: $data) { id } }',
      { data: { taskId: criada.createTask.id, targetOpportunityId: op.oppId } },
    );

    return;
  }

  if (op.kind === 'updateTask') {
    await gql(
      `mutation A($data: TaskUpdateInput!) { updateTask(id: "${op.taskId}", data: $data) { id } }`,
      { data: op.data },
    );

    return;
  }

  if (op.kind === 'deleteTask') {
    await gql(`mutation { deleteTask(id: "${op.taskId}") { id } }`);

    return;
  }

  await gql(
    `mutation O($data: OpportunityUpdateInput!) { updateOpportunity(id: "${op.oppId}", data: $data) { id } }`,
    { data: op.data },
  );
}

function resumoDe(op: PlanOp): string {
  if (op.kind === 'createTask') return `createTask: ${op.data.title}`;
  if (op.kind === 'updateTask') return `updateTask ${op.taskId}: ${JSON.stringify(op.data)}`;
  if (op.kind === 'deleteTask') return `deleteTask ${op.taskId}`;

  return `updateOpportunity ${op.oppId}: fupNumero=${op.data.fupNumero}`;
}

async function avisarFalha(erro: unknown, onde = 'reconciliação'): Promise<void> {
  const webhook = (process.env.CADENCIA_ALERT_WEBHOOK_URL ?? '').trim();

  if (!webhook) return;

  const mensagem = descreverErro(erro);

  try {
    await fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text: `🚨 Cadência Petbee (app): falha na ${onde} — ${mensagem}`,
      }),
    });
  } catch {
    // O alerta nunca pode mascarar o erro original.
  }
}

// O funil do negócio, para quando o evento não trouxe o campo: a trava do
// Perdido só vale para Vendas, e sem saber o funil ela não pode devolver.
export async function funilDoNegocio(oppId: string): Promise<string | null> {
  const dados = await gql<{ opportunity: { funnel: string | null } | null }>(
    'query F($f: OpportunityFilterInput) { opportunity(filter: $f) { funnel } }',
    { f: { id: { eq: oppId } } },
  );

  return dados.opportunity?.funnel ?? null;
}

// Trava do Perdido: restaura a etapa anterior do negócio (arrasto humano sem motivo).
export async function devolverEtapa(oppId: string, etapa: string): Promise<void> {
  await gql(
    `mutation O($data: OpportunityUpdateInput!) { updateOpportunity(id: "${oppId}", data: $data) { id } }`,
    { data: { stage: etapa } },
  );
}

// Régua do Referidos (30/11/2026): "desligada" (padrão: nem lê o funil), "sombra"
// (calcula e loga, não escreve) ou "ligada". CADENCIA_DRY_RUN continua valendo por cima.
export type ModoReferidos = 'desligada' | 'sombra' | 'ligada';

export function modoReferidosDe(valor: string | undefined): ModoReferidos {
  const modo = (valor ?? '').trim().toLowerCase();

  return modo === 'ligada' || modo === 'sombra' ? modo : 'desligada';
}

export type ResultadoReconcile = {
  gatilho: string;
  dryRun: boolean;
  totalOps: number;
  executadas: number;
  ops: string[];
  recusadas: string[];
  referidos: {
    modo: ModoReferidos;
    totalOps: number;
    executadas: number;
    ops: string[];
    recusadas: string[];
    falha?: string;
  };
};

function descreverRecusas(recusadas: Recusada[]): string[] {
  return recusadas.map((r) => `${resumoDe(r.op)} (${r.motivo})`);
}

async function executarTodas(ops: PlanOp[]): Promise<number> {
  let executadas = 0;

  for (const op of ops) {
    await executarOp(op);
    executadas += 1;
  }

  return executadas;
}

function isolar(
  ops: PlanOp[],
  regua: Regua,
  tituloDaTask: Map<string, string>,
  cardsDaRegua: Set<string>,
): { aceitas: PlanOp[]; recusadas: Recusada[] } {
  const resultado = separarPorIsolamento(ops, regua, { tituloDaTask, cardsDaRegua });

  if (resultado.recusadas.length) {
    console.error(
      `[cadencia] trava de isolamento recusou ${resultado.recusadas.length} op(s) da régua ${regua}: ${JSON.stringify(descreverRecusas(resultado.recusadas))}`,
    );
  }

  return resultado;
}

export async function reconcile(gatilho: string): Promise<ResultadoReconcile> {
  // Sombra por padrão: só escreve quando a variável for exatamente "false".
  const dryRun = (process.env.CADENCIA_DRY_RUN ?? 'true').trim() !== 'false';
  const modoReferidos = modoReferidosDe(process.env.CADENCIA_REFERIDOS);
  const agora = new Date();

  try {
    const funil = await carregarFunil();
    const abertas = await carregarAbertas();
    const perdidasSemMotivo = await carregarPerdidasSemMotivo();

    // O Referidos é lido num bloco à parte: se a leitura dele falhar, Vendas segue.
    let funilReferidos: OppReferido[] | null = null;
    let falhaReferidos: string | undefined;

    if (modoReferidos !== 'desligada') {
      try {
        funilReferidos = await carregarFunilReferidos();
      } catch (erro) {
        falhaReferidos = descreverErro(erro);
        await avisarFalha(erro, 'leitura da régua do Referidos');
      }
    }

    const foraDoFunil = await carregarForaDoFunil(
      abertas,
      new Set(funil.map((opp) => opp.id)),
      funilReferidos ? new Set(funilReferidos.map((opp) => opp.id)) : null,
    );

    const tituloDaTask = new Map<string, string>();

    for (const task of abertas) tituloDaTask.set(task.id, task.title);
    for (const opp of [...funil, ...(funilReferidos ?? [])]) {
      for (const task of opp.tarefas) tituloDaTask.set(task.id, task.title);
    }

    const vendas = isolar(
      computePlan({ agora, funil, abertas, perdidasSemMotivo, foraDoFunil }),
      'VENDAS',
      tituloDaTask,
      new Set([...funil, ...perdidasSemMotivo].map((opp) => opp.id)),
    );

    let referidos = { aceitas: [] as PlanOp[], recusadas: [] as Recusada[] };

    if (funilReferidos) {
      try {
        referidos = isolar(
          computePlanReferidos({ agora, funil: funilReferidos, abertas, foraDoFunil }),
          'REFERIDOS',
          tituloDaTask,
          new Set(funilReferidos.map((opp) => opp.id)),
        );
      } catch (erro) {
        falhaReferidos = descreverErro(erro);
        await avisarFalha(erro, 'régua do Referidos');
      }
    }

    const executadas = dryRun ? 0 : await executarTodas(vendas.aceitas);

    // Escrita do Referidos por último e protegida: uma falha nela não desfaz nem
    // interrompe o que Vendas já escreveu.
    let executadasReferidos = 0;

    if (!dryRun && modoReferidos === 'ligada') {
      try {
        executadasReferidos = await executarTodas(referidos.aceitas);
      } catch (erro) {
        falhaReferidos = descreverErro(erro);
        await avisarFalha(erro, 'escrita da régua do Referidos');
      }
    }

    const recusadas = [...vendas.recusadas, ...referidos.recusadas];

    if (recusadas.length) {
      await avisarFalha(
        new Error(`trava de isolamento recusou ${recusadas.length} op(s): ${descreverRecusas(recusadas).join('; ')}`),
        'trava de isolamento',
      );
    }

    const resultado: ResultadoReconcile = {
      gatilho,
      dryRun,
      totalOps: vendas.aceitas.length,
      executadas,
      ops: vendas.aceitas.map(resumoDe),
      recusadas: descreverRecusas(vendas.recusadas),
      referidos: {
        modo: modoReferidos,
        totalOps: referidos.aceitas.length,
        executadas: executadasReferidos,
        ops: referidos.aceitas.map(resumoDe),
        recusadas: descreverRecusas(referidos.recusadas),
        ...(falhaReferidos ? { falha: falhaReferidos } : {}),
      },
    };

    console.log(`[cadencia] ${JSON.stringify(resultado)}`);

    return resultado;
  } catch (erro) {
    await avisarFalha(erro);
    throw erro;
  }
}
