// RÉGUA DO REFERIDOS (decisões do Lucas, 30/11/2026). Isolada da régua de Vendas:
// só cards do funil REFERIDOS, e títulos com prefixo que nenhum padrão de Vendas aceita.
//
// - Toques contados da CHEGADA do indicado (data de criação do card), nos dias
//   0, 1, 2, 4, 6, 10 e 16. Todos são LIGAÇÃO ("a mensagem é só apoio").
// - Todos vencem às 17h de São Paulo do dia previsto. O D0 vence às 17h do dia da
//   chegada, ou na hora se o indicado chegar depois das 17h.
// - Uma tarefa aberta por vez: concluir um toque cria o seguinte. Quem atrasa
//   reancora, igual à régua de Vendas: o próximo nunca vence antes do intervalo
//   previsto contado da conclusão. Assim um card antigo não despeja todos os toques
//   no mesmo dia.
// - Depois do D16, "Confirmar Perdido", uma vez só: a vendedora move o card para
//   Perdido (a task some) ou conclui a task (não é perdido; a régua termina ali).
//   O app nunca move o card.
// - Card em BREAK sai da régua e ganha UMA tarefa de retomar, na data que a vendedora
//   gravou na inbox (campo proximoContato do card); sem data, 30 dias.
// Módulo puro: nada de rede nem relógio próprio.
import { horarioSP } from './regua.ts';

export const DIAS_REFERIDOS: readonly number[] = [0, 1, 2, 4, 6, 10, 16];
export const HORA_REFERIDOS = 17;
export const DIAS_PADRAO_RETOMAR = 30;

// Etapas em que a régua roda. BREAK tem tratamento próprio (tarefa de retomar).
export const ETAPAS_ABERTAS_REFERIDOS = [
  'NOVO_LEAD',
  'EM_QUALIFICACAO',
  'EM_NEGOCIACAO',
  'FECHAMENTO',
];
export const ETAPAS_DA_REGUA_REFERIDOS = [...ETAPAS_ABERTAS_REFERIDOS, 'BREAK'];

// Card do Referidos sem dono: hoje os 118 cards são do Lucas, então a tarefa cai nele.
export const LUCAS_WORKSPACE_MEMBER_ID = '795ba4af-c84a-4e6f-a0b9-1ce0e7bb47a1';

export const PADRAO_TOQUE_REFERIDO = /^Referido D(\d+) \(ligação\) — /;
export const PADRAO_CONFIRMAR_PERDIDO = /^Confirmar Perdido \(Referidos\) — /;
export const PADRAO_RETOMAR = /^Retomar indicado \(Referidos\) — /;
// Qualquer task gerenciada pela régua do Referidos.
export const PADRAO_REFERIDOS =
  /^(Referido D\d+ \(ligação\)|Confirmar Perdido \(Referidos\)|Retomar indicado \(Referidos\)) — /;

export function tituloToqueReferidoDe(dia: number, nome: string): string {
  return `Referido D${dia} (ligação) — ${nome}`;
}

export function tituloConfirmarPerdidoDe(nome: string): string {
  return `Confirmar Perdido (Referidos) — ${nome}`;
}

export function tituloRetomarDe(nome: string): string {
  return `Retomar indicado (Referidos) — ${nome}`;
}

export function diaDoToque(titulo: string): number | null {
  const m = titulo.match(PADRAO_TOQUE_REFERIDO);

  return m ? parseInt(m[1], 10) : null;
}

// O toque que vem depois do último concluído; null quando os 7 já foram feitos.
export function proximoDia(ultimoFeito: number | null): number | null {
  if (ultimoFeito === null) return DIAS_REFERIDOS[0];

  return DIAS_REFERIDOS.find((dia) => dia > ultimoFeito) ?? null;
}

function maisTarde(a: string, b: string): string {
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

// Vencimento do toque D{dia}: 17h do dia previsto (contado da chegada), nunca antes
// de agora e, depois do D0, nunca antes do intervalo previsto contado de agora (que é
// o momento em que o toque anterior foi concluído).
export function vencimentoToque(
  chegada: Date,
  dia: number,
  agora: Date,
  ultimoFeito: number | null,
): string {
  const previsto = horarioSP(chegada, dia, HORA_REFERIDOS, 0);

  if (ultimoFeito === null) return maisTarde(previsto, agora.toISOString());

  return maisTarde(previsto, horarioSP(agora, dia - ultimoFeito, HORA_REFERIDOS, 0));
}

// Confirmar Perdido: 17h do dia em que o último toque foi concluído (ou agora, se já
// passou das 17h). Nasce uma vez só (ver plan-referidos.ts).
export function vencimentoConfirmar(agora: Date): string {
  return maisTarde(horarioSP(agora, 0, HORA_REFERIDOS, 0), agora.toISOString());
}

// A data de retomar que a inbox gravou no card, se for uma data válida.
export function dataDeRetomar(proximoContato: string | null | undefined): string | null {
  if (!proximoContato) return null;

  const t = Date.parse(proximoContato);

  return isNaN(t) ? null : new Date(t).toISOString();
}

export function vencimentoRetomarPadrao(agora: Date): string {
  return horarioSP(agora, DIAS_PADRAO_RETOMAR, HORA_REFERIDOS, 0);
}
