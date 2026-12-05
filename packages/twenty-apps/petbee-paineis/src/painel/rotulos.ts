// Rótulos copiados dos metadados do workspace em 16/09/2026. Opção nova que
// não estiver aqui aparece com o valor "legível" (CHATGPT → Chatgpt), então
// esquecer de atualizar aqui não quebra a tela.

const ORIGEM: Record<string, string> = {
  INDICACAO_CLINICA: 'Indicação - Clínica',
  INDICACAO_CLIENTE: 'Indicação - Cliente',
  GOOGLE_ADS: 'Google Ads',
  FACEBOOK_ADS: 'Facebook Ads',
  INSTAGRAM_ADS: 'Instagram Ads',
  CLIENTE: 'Cliente',
  CADASTRO_DIRETO: 'Cadastro Direto',
  INFLUENCER: 'Influencer',
  CORRETOR: 'Corretor',
  ROLETA_DA_SORTE: 'Roleta da Sorte',
  ORGANIC_SEARCH: 'Organic Search',
  ORGANIC_SOCIAL: 'Organic Social',
  TOUR: 'Tour',
  PARCEIROS: 'Parceiros',
  FUP_AUTO: 'FUP_auto',
  OUTROS: 'Outros',
  PV: 'PV',
  CHATGPT: 'ChatGPT',
};

const CANAL: Record<string, string> = {
  WHATSAPP: 'WhatsApp',
  WHATSAPP_CLIENTES: 'WhatsApp Clientes',
  ONBOARDING: 'Onboarding',
  INDICACAO: 'Indicação',
  FORMULARIO: 'Formulário',
  INSTAGRAM: 'Instagram',
  OUTBOUND: 'Outbound',
  OUTROS: 'Outros',
};

const ETAPA: Record<string, string> = {
  NOVO_LEAD: 'Novo Lead',
  EM_QUALIFICACAO: 'Em qualificação',
  EM_NEGOCIACAO: 'Em negociação',
  FECHAMENTO: 'Fechamento',
  BREAK: 'Break',
  WON: 'Ganho',
  LOST: 'Perdido',
};

// As 17 opções do campo "Motivo de Lost" (motivoLost), na ordem do CRM. As 16
// primeiras foram lidas do /metadata em 01/12/2026; "Carência" (CARENCIA) entrou
// no fim em 05/12/2026. O rótulo é cópia exata da opção, a mesma regra da
// inbox (LOST_REASONS no petbee-wpp): o painel mostra o texto que está no card.
// Renomear uma opção no CRM troca o VALOR junto: em 08/10/2026 "Concorrente"
// virou CONCORRENTE_JA_TEM_PLANO e o painel parou de contar essas perdas sem
// aviso nenhum. Mudou lá, mude aqui; o typecheck recusa em MOTIVOS_COM_CONVERSA
// um valor que não esteja nesta lista.
const MOTIVO_LOST = {
  FALTA_DE_RETORNO_QF: 'Falta de Retorno - QF',
  REGIAO_NAO_ATENDIDA_QF: 'Região não atendida - QF',
  LEAD_DESQUALIFICADO_QF: 'Lead desqualificado - QF',
  NUMERO_INVALIDO_QF: 'Numero inválido - QF',
  PET_DOENTE_DESQUALIFICADO: 'Pet doente/desqualificado',
  PAROU_DE_RESPONDER: 'Parou de responder',
  NAO_GOSTOU_SEM_INTERESSE: 'Não gostou/Sem interesse',
  BUDGET_FORA_DO_ORCAMENTO: 'Budget/Fora do orçamento',
  TIMING_VAI_FECHAR_PRA_FRENTE: 'Timing/Vai fechar pra frente',
  CONCORRENTE_JA_TEM_PLANO: 'Concorrente/Já tem plano',
  FALTA_DE_COBERTURA_ESPECIFICA: 'Falta de cobertura específica',
  FORMA_DE_PAGAMENTO: 'Forma de pagamento',
  CLINICA: 'Clínica',
  JA_E_CLIENTE_FECHOU_COM_OUTRO_NOME: 'Já é cliente/Fechou com outro nome',
  SEM_INTERESSE_JA_TEM_PLANO_OT: 'Sem interesse/já tem plano - OT',
  PET_FALECEU: 'Pet faleceu',
  CARENCIA: 'Carência',
};

type MotivoLost = keyof typeof MOTIVO_LOST;

// Etapas em aberto, na ordem do funil. Fora daqui ficam só Ganho e Perdido.
export const ETAPAS_ABERTAS = [
  'NOVO_LEAD',
  'EM_QUALIFICACAO',
  'EM_NEGOCIACAO',
  'FECHAMENTO',
  'BREAK',
] as const;

// Etapas que contam como "qualificado": alguém conversou de verdade.
export const ETAPAS_EM_NEGOCIACAO = ['EM_NEGOCIACAO', 'FECHAMENTO'];

// Só os motivos que implicam conversa real. Os motivos "QF" (qualificação) e
// "já é cliente" ficam fora: ali nunca houve contato. Os do pet também ficam
// fora, como o antigo "Pet 10+": "Pet doente/desqualificado" é a saída da
// qualificação, e em "Pet faleceu" o lead saiu por causa do pet, não da venda.
// "Clínica" saiu em 01/12/2026, decisão do dono do painel: a inbox grava esse
// motivo quando uma clínica quer ser parceira (credenciamento), e clínica
// parceira não é lead que se perdeu.
// "Carência" entrou em 05/12/2026: o lead conversou e desistiu por causa do prazo
// de carência, como acontece com "Falta de cobertura específica".
export const MOTIVOS_COM_CONVERSA: readonly string[] = [
  'BUDGET_FORA_DO_ORCAMENTO',
  'CONCORRENTE_JA_TEM_PLANO',
  'NAO_GOSTOU_SEM_INTERESSE',
  'TIMING_VAI_FECHAR_PRA_FRENTE',
  'FALTA_DE_COBERTURA_ESPECIFICA',
  'CARENCIA',
  'PAROU_DE_RESPONDER',
  'FORMA_DE_PAGAMENTO',
  'SEM_INTERESSE_JA_TEM_PLANO_OT',
] satisfies MotivoLost[];

const legivel = (valor: string): string =>
  valor
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (letra) => letra.toUpperCase());

const traduzir =
  (mapa: Record<string, string>, vazio: string) =>
  (chave: string | null): string =>
    chave === null ? vazio : (mapa[chave] ?? legivel(chave));

export const rotuloOrigem = traduzir(ORIGEM, 'Sem origem');
export const rotuloCanal = traduzir(CANAL, 'Sem canal');
export const rotuloEtapa = traduzir(ETAPA, 'Sem etapa');
export const rotuloMotivoLost = traduzir(MOTIVO_LOST, 'Sem motivo');
