// Trava de isolamento entre as réguas, conferida ANTES de qualquer escrita no CRM.
// O plano de cada régua já é separado (plan.ts e plan-referidos.ts); esta trava é a
// segunda linha: se um erro de código fizer uma régua gerar operação no funil ou na
// task da outra, a operação é recusada, registrada no log e entra no alerta.
// Módulo puro, testado em __tests__/isolamento.test.ts.
import { PADRAO_REFERIDOS } from './regua-referidos.ts';
import { type PlanOp } from './plan.ts';

export type Regua = 'VENDAS' | 'REFERIDOS';

export type Recusada = { op: PlanOp; motivo: string };

export type ContextoIsolamento = {
  // Título de toda task que as leituras trouxeram, por id.
  tituloDaTask: Map<string, string>;
  // Cards em que esta régua pode criar task (e, em Vendas, mexer no fupNumero).
  cardsDaRegua: Set<string>;
};

const ehDoReferidos = (titulo: string): boolean => PADRAO_REFERIDOS.test(titulo);

function motivoDeRecusa(op: PlanOp, regua: Regua, ctx: ContextoIsolamento): string | null {
  const querReferidos = regua === 'REFERIDOS';

  // O campo Funil da task, quando a op o escreve, tem que ser o da própria régua.
  if (op.kind === 'createTask' || op.kind === 'updateTask') {
    const funil = (op.data as { funnel?: unknown }).funnel;

    if (funil !== undefined && funil !== regua) return `funil "${String(funil)}" na régua ${regua}`;
  }

  if (op.kind === 'createTask') {
    if (!ctx.cardsDaRegua.has(op.oppId)) return `card ${op.oppId} não é do funil ${regua}`;
    if (ehDoReferidos(op.data.title) !== querReferidos) {
      return `título "${op.data.title}" não é da régua ${regua}`;
    }

    return null;
  }

  if (op.kind === 'updateOpportunity') {
    if (querReferidos) return 'a régua do Referidos não altera card';
    if (!ctx.cardsDaRegua.has(op.oppId)) return `card ${op.oppId} não é do funil ${regua}`;

    return null;
  }

  const titulo = ctx.tituloDaTask.get(op.taskId);

  if (titulo === undefined) return `task ${op.taskId} desconhecida`;
  if (ehDoReferidos(titulo) !== querReferidos) {
    return `task "${titulo}" não é da régua ${regua}`;
  }

  return null;
}

export function separarPorIsolamento(
  ops: PlanOp[],
  regua: Regua,
  ctx: ContextoIsolamento,
): { aceitas: PlanOp[]; recusadas: Recusada[] } {
  const aceitas: PlanOp[] = [];
  const recusadas: Recusada[] = [];

  for (const op of ops) {
    const motivo = motivoDeRecusa(op, regua, ctx);

    if (motivo) recusadas.push({ op, motivo });
    else aceitas.push(op);
  }

  return { aceitas, recusadas };
}
