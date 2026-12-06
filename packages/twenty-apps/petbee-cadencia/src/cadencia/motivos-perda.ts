// Motivos de perda que a régua oferece no botão Perdido. A régua GRAVA o valor no
// campo "Motivo de Lost" (motivoLost) do negócio, então o valor tem que existir no
// CRM: valor que não existe é recusado e o card não fecha.
//
// Renomear uma opção no CRM troca o VALOR junto. Em 08/10/2026 "Concorrente" virou
// CONCORRENTE_JA_TEM_PLANO e "Pet desqualificado - QF" virou
// PET_DOENTE_DESQUALIFICADO; "Pet 10+" (PET_10) saiu, e hoje existe também
// PET_FALECEU. A régua seguiu com os três valores velhos até 01/12/2026, e escolher
// um deles dava erro ao salvar.
//
// Mudou o campo no CRM? Atualize MOTIVOS_DO_CRM (lida do /metadata, campo
// motivoLost) e a lista da régua. O tipo recusa valor fora da lista oficial, e o
// teste (regua.test.ts, bloco "motivos") confere que a régua oferece todas as opções.

// As 17 opções do campo no CRM, na ordem do CRM. As 16 primeiras foram lidas do
// /metadata em 01/12/2026; CARENCIA ("Carência") entrou no fim em 05/12/2026,
// decisão do dono (a inbox ganhou o mesmo motivo no petbee-wpp#294, código 112).
export const MOTIVOS_DO_CRM = [
  'FALTA_DE_RETORNO_QF',
  'REGIAO_NAO_ATENDIDA_QF',
  'LEAD_DESQUALIFICADO_QF',
  'NUMERO_INVALIDO_QF',
  'PET_DOENTE_DESQUALIFICADO',
  'PAROU_DE_RESPONDER',
  'NAO_GOSTOU_SEM_INTERESSE',
  'BUDGET_FORA_DO_ORCAMENTO',
  'TIMING_VAI_FECHAR_PRA_FRENTE',
  'CONCORRENTE_JA_TEM_PLANO',
  'FALTA_DE_COBERTURA_ESPECIFICA',
  'FORMA_DE_PAGAMENTO',
  'CLINICA',
  'JA_E_CLIENTE_FECHOU_COM_OUTRO_NOME',
  'SEM_INTERESSE_JA_TEM_PLANO_OT',
  'PET_FALECEU',
  'CARENCIA',
] as const;

export type MotivoDoCrm = (typeof MOTIVOS_DO_CRM)[number];

// O que a régua mostra no menu, na ordem do menu. O rótulo é amigável, para o
// vendedor; o VALOR é o do CRM.
export const MOTIVOS: readonly { valor: MotivoDoCrm; rotulo: string }[] = [
  { valor: 'PAROU_DE_RESPONDER', rotulo: 'Parou de responder' },
  { valor: 'NAO_GOSTOU_SEM_INTERESSE', rotulo: 'Não gostou / sem interesse' },
  { valor: 'BUDGET_FORA_DO_ORCAMENTO', rotulo: 'Fora do orçamento' },
  { valor: 'TIMING_VAI_FECHAR_PRA_FRENTE', rotulo: 'Timing — fecha mais pra frente' },
  { valor: 'CONCORRENTE_JA_TEM_PLANO', rotulo: 'Concorrente / já tem plano' },
  { valor: 'SEM_INTERESSE_JA_TEM_PLANO_OT', rotulo: 'Já tem outro plano' },
  { valor: 'FALTA_DE_COBERTURA_ESPECIFICA', rotulo: 'Falta de cobertura específica' },
  // Colada em "Falta de cobertura", como no Perdido da inbox (05/12/2026).
  { valor: 'CARENCIA', rotulo: 'Carência' },
  { valor: 'FORMA_DE_PAGAMENTO', rotulo: 'Forma de pagamento' },
  // A inbox grava CLINICA quando uma clínica quer ser parceira (credenciamento), e
  // o painel não conta esse motivo como lead perdido (01/12/2026). O rótulo antigo,
  // "Preferiu clínica", convidava a usá-lo numa perda de venda.
  { valor: 'CLINICA', rotulo: 'Clínica (credenciamento)' },
  { valor: 'PET_FALECEU', rotulo: 'Pet faleceu' },
  { valor: 'JA_E_CLIENTE_FECHOU_COM_OUTRO_NOME', rotulo: 'Já é cliente / outro nome' },
  { valor: 'FALTA_DE_RETORNO_QF', rotulo: 'Falta de retorno (qualificação)' },
  { valor: 'REGIAO_NAO_ATENDIDA_QF', rotulo: 'Região não atendida' },
  { valor: 'PET_DOENTE_DESQUALIFICADO', rotulo: 'Pet doente / desqualificado' },
  { valor: 'LEAD_DESQUALIFICADO_QF', rotulo: 'Lead desqualificado' },
  { valor: 'NUMERO_INVALIDO_QF', rotulo: 'Número inválido' },
];
