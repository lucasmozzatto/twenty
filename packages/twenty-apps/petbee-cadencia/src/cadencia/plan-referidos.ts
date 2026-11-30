// Plano da régua do Referidos: fotografia dos cards do funil REFERIDOS + tasks abertas
// → operações. Função PURA, separada de computePlan (Vendas) de propósito: uma régua
// não lê nem escreve nada da outra. As regras estão em regua-referidos.ts.
import {
  dataDeRetomar,
  diaDoToque,
  ETAPAS_ABERTAS_REFERIDOS,
  ETAPAS_DA_REGUA_REFERIDOS,
  LUCAS_WORKSPACE_MEMBER_ID,
  PADRAO_CONFIRMAR_PERDIDO,
  PADRAO_REFERIDOS,
  PADRAO_RETOMAR,
  PADRAO_TOQUE_REFERIDO,
  proximoDia,
  tituloConfirmarPerdidoDe,
  tituloRetomarDe,
  tituloToqueReferidoDe,
  vencimentoConfirmar,
  vencimentoRetomarPadrao,
  vencimentoToque,
  DIAS_PADRAO_RETOMAR,
} from './regua-referidos.ts';
import { zapDe, type Zap } from './regua.ts';
import {
  marcarFunil,
  opCreate,
  type OppForaDoFunil,
  type PlanOp,
  type TaskAberta,
  type TaskDoFunil,
} from './plan.ts';

export type OppReferido = {
  id: string;
  name: string;
  stage: string;
  createdAt: string;
  whatsapp?: string | null;
  ownerId?: string | null;
  proximoContato?: string | null;
  tarefas: TaskDoFunil[];
};

export type PlanReferidosInput = {
  agora: Date;
  funil: OppReferido[];
  abertas: TaskAberta[];
  foraDoFunil: Record<string, OppForaDoFunil>;
};

// Responsável = dono do card, que é quem está com a conversa na inbox (Lucas, 30/11/2026).
export function responsavelReferidoDe(ownerId: string | null | undefined): string {
  return ownerId ?? LUCAS_WORKSPACE_MEMBER_ID;
}

function markdownConfirmar(zap: Zap | null): string {
  const corpo =
    '**Os 7 toques do Referidos foram feitos.** Se não houve retorno, mova o card para ' +
    '**Perdido** e preencha o motivo: a task some sozinha. Se a pessoa respondeu, conclua ' +
    'esta task e siga a conversa: a régua termina aqui e não cria mais nada.\n\n' +
    'O app nunca marca Perdido sozinho.';

  return zap ? `${corpo}\n\n${zap.markdown}` : corpo;
}

// Cura da task aberta do Referidos: link e responsável. Compara o link EXATO com o
// esperado, e não só "tem ?tel=" como a cura de Vendas (opCurar), para as tasks que
// nasceram antes do `&frente=referidos` ganharem o link novo na reconciliação seguinte.
// A mensagem da task é refeita junto, com o texto próprio quando ela tem um.
function curar(
  task: TaskDoFunil,
  zap: Zap | null,
  responsavel: string,
  markdown?: string,
): PlanOp | null {
  const data: Record<string, unknown> = {};

  if (zap && task.whatsapp?.primaryLinkUrl !== zap.url) {
    data.whatsapp = { primaryLinkLabel: zap.label, primaryLinkUrl: zap.url };
    data.bodyV2 = { markdown: markdown ?? zap.markdown };
  }
  if (task.assigneeId !== undefined && task.assigneeId !== responsavel) {
    data.assigneeId = responsavel;
  }

  return Object.keys(data).length ? { kind: 'updateTask', taskId: task.id, data } : null;
}

const apagar = (task: TaskDoFunil): PlanOp => ({ kind: 'deleteTask', taskId: task.id });

function planoAberto(
  opp: OppReferido,
  tarefas: TaskDoFunil[],
  agora: Date,
  zap: Zap | null,
  responsavel: string,
): PlanOp[] {
  const ops: PlanOp[] = [];
  const diasFeitos = tarefas
    .filter((t) => t.status === 'DONE')
    .map((t) => diaDoToque(t.title))
    .filter((dia): dia is number => dia !== null);
  const ultimoFeito = diasFeitos.length ? Math.max(...diasFeitos) : null;
  const proximo = proximoDia(ultimoFeito);

  for (const t of tarefas) {
    if (t.status !== 'DONE' && PADRAO_RETOMAR.test(t.title)) ops.push(apagar(t));
  }

  // Toques abertos: o esperado fica (só cura link e responsável); dia já alcançado vira
  // DONE; qualquer outro é apagado.
  let toqueAberto: TaskDoFunil | null = null;

  for (const t of tarefas) {
    const dia = diaDoToque(t.title);

    if (t.status === 'DONE' || dia === null) continue;
    if (dia === proximo) toqueAberto = t;
    else if (ultimoFeito !== null && dia <= ultimoFeito) {
      ops.push({ kind: 'updateTask', taskId: t.id, data: { status: 'DONE' } });
    } else ops.push(apagar(t));
  }

  if (proximo !== null && toqueAberto) {
    const cura = curar(toqueAberto, zap, responsavel);

    if (cura) ops.push(cura);
  } else if (proximo !== null) {
    const chegada = new Date(opp.createdAt);

    ops.push(
      opCreate(
        opp.id,
        responsavel,
        tituloToqueReferidoDe(proximo, opp.name),
        vencimentoToque(chegada, proximo, agora, ultimoFeito),
        zap,
      ),
    );
  }

  // Confirmar Perdido: só depois do último toque, e UMA vez. Concluir sem mover o card
  // quer dizer "não é perdido, sigo com ele": a régua acaba ali e nada renasce. Para
  // perder, a inbox move o card para Perdido, e a task some sozinha.
  const tituloConfirmar = tituloConfirmarPerdidoDe(opp.name);
  const confirmarAberto = tarefas.find(
    (t) => t.status !== 'DONE' && t.title === tituloConfirmar,
  );

  for (const t of tarefas) {
    if (t.status === 'DONE' || !PADRAO_CONFIRMAR_PERDIDO.test(t.title)) continue;
    if (proximo !== null || t.title !== tituloConfirmar) ops.push(apagar(t));
  }

  if (proximo === null && confirmarAberto) {
    const cura = curar(confirmarAberto, zap, responsavel, markdownConfirmar(zap));

    if (cura) ops.push(cura);
  } else if (
    proximo === null &&
    !tarefas.some((t) => t.status === 'DONE' && t.title === tituloConfirmar)
  ) {
    ops.push(
      opCreate(
        opp.id,
        responsavel,
        tituloConfirmar,
        vencimentoConfirmar(agora),
        zap,
        markdownConfirmar(zap),
      ),
    );
  }

  return ops;
}

function planoBreak(
  opp: OppReferido,
  tarefas: TaskDoFunil[],
  agora: Date,
  zap: Zap | null,
  responsavel: string,
): PlanOp[] {
  const ops: PlanOp[] = [];
  const tituloRetomar = tituloRetomarDe(opp.name);

  for (const t of tarefas) {
    if (t.status === 'DONE') continue;
    if (PADRAO_TOQUE_REFERIDO.test(t.title) || PADRAO_CONFIRMAR_PERDIDO.test(t.title)) {
      ops.push(apagar(t));
    } else if (PADRAO_RETOMAR.test(t.title) && t.title !== tituloRetomar) {
      ops.push(apagar(t));
    }
  }

  // A data vive no card (proximoContato), gravada pela inbox quando a vendedora
  // escolhe o Break. A task acompanha o card.
  const alvo = dataDeRetomar(opp.proximoContato);
  const aberta = tarefas.find((t) => t.status !== 'DONE' && t.title === tituloRetomar);
  const mesmaData = (t: TaskDoFunil) =>
    alvo !== null && !!t.dueAt && Date.parse(t.dueAt) === Date.parse(alvo);

  if (aberta) {
    const data: Record<string, unknown> = {};

    if (alvo !== null && !mesmaData(aberta)) data.dueAt = alvo;

    const cura = curar(aberta, zap, responsavel);

    if (cura && cura.kind === 'updateTask') Object.assign(data, cura.data);
    if (Object.keys(data).length) ops.push({ kind: 'updateTask', taskId: aberta.id, data });

    return ops;
  }

  const concluidas = tarefas.filter((t) => t.status === 'DONE' && t.title === tituloRetomar);

  if (alvo !== null) {
    // Já retomou nesta data: espera a inbox gravar uma data nova.
    if (concluidas.some(mesmaData)) return ops;
    ops.push(opCreate(opp.id, responsavel, tituloRetomar, alvo, zap));

    return ops;
  }

  // Sem data no card: 30 dias, a menos que uma retomada tenha vencido nesse intervalo.
  const limite = agora.getTime() - DIAS_PADRAO_RETOMAR * 86400000;
  const recente = concluidas.some((t) => !!t.dueAt && Date.parse(t.dueAt) >= limite);

  if (!recente) {
    ops.push(opCreate(opp.id, responsavel, tituloRetomar, vencimentoRetomarPadrao(agora), zap));
  }

  return ops;
}

export function computePlanReferidos(input: PlanReferidosInput): PlanOp[] {
  const abertasDoReferidos = input.funil.flatMap((opp) =>
    opp.tarefas.filter((t) => t.status !== 'DONE' && PADRAO_REFERIDOS.test(t.title)),
  );

  return marcarFunil(planoDoReferidos(input), 'REFERIDOS', abertasDoReferidos);
}

function planoDoReferidos(input: PlanReferidosInput): PlanOp[] {
  const { agora, funil, abertas, foraDoFunil } = input;
  const ops: PlanOp[] = [];

  for (const opp of funil) {
    // Dedup anti-corrida: segunda task do Referidos aberta com o mesmo toque (ou o mesmo
    // título) é apagada.
    const vistos: Record<string, boolean> = {};
    const tarefas: TaskDoFunil[] = [];

    for (const t of opp.tarefas) {
      const gerenciadaAberta = t.status !== 'DONE' && PADRAO_REFERIDOS.test(t.title);
      const dia = diaDoToque(t.title);
      const chave = dia !== null ? `toque:${dia}` : t.title;

      if (gerenciadaAberta && vistos[chave]) {
        ops.push(apagar(t));
        continue;
      }
      if (gerenciadaAberta) vistos[chave] = true;
      tarefas.push(t);
    }

    const zap = zapDe(opp.whatsapp, 'referidos');
    const responsavel = responsavelReferidoDe(opp.ownerId);

    if (ETAPAS_ABERTAS_REFERIDOS.includes(opp.stage)) {
      ops.push(...planoAberto(opp, tarefas, agora, zap, responsavel));
    } else if (opp.stage === 'BREAK') {
      ops.push(...planoBreak(opp, tarefas, agora, zap, responsavel));
    }
  }

  // Órfãs: task do Referidos aberta apontando para card que saiu da régua (Ganho,
  // Perdido) ou do funil Referidos.
  for (const t of abertas) {
    if (!PADRAO_REFERIDOS.test(t.title) || !t.targetOpportunityId) continue;

    const opp = foraDoFunil[t.targetOpportunityId];

    if (!opp) continue;
    const saiuDoReferidos = opp.funnel != null && opp.funnel !== 'REFERIDOS';

    if (saiuDoReferidos || !ETAPAS_DA_REGUA_REFERIDOS.includes(opp.stage)) {
      ops.push({ kind: 'deleteTask', taskId: t.id });
    }
  }

  return ops;
}
