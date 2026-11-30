# Cadência Petbee (Twenty App)

Motor da régua comercial dentro do próprio Twenty, como aplicativo nativo
(`twenty-sdk`). Porte 1:1 do workflow n8n "Cadência Twenty (nativa)" v10 —
mesma régua, mesmas guardas, mesmo algoritmo de reconciliação.

## O que ele faz

- **Régua v2 (9 toques)**: concluir a FUP N cria a FUP N+1, com prazo ancorado
  na conclusão real (manhã 9h30 / tarde 16h em São Paulo; FUP 2 = +1h30;
  conclusão da "tarde" após as 16h empurra pra amanhã).
- **Guarda pós-FUP 9**: card parado em Em Negociação com os 9 toques feitos
  ganha a task "Decidir: Break ou Perdido? — [nome]" até alguém mover o card.
- **Fechamento** (desde 12/11/2026, pedido do dono do painel): 3 toques por dia,
  às 8h, 14h e 17h de São Paulo, 30 toques no total ("Fechamento N/30 (manhã) —
  [nome]"). Um toque aberto por vez: o card entra na etapa e ganha o toque 1 no
  próximo horário; concluir o toque N cria o N+1 no horário seguinte ao vencimento
  do N ou a agora, o que vier depois (adiantar não empilha toques, atrasar pula
  para o próximo horário livre). Conta por número de toques, não pelo calendário:
  no horário, são 10 dias; quem atrasa estica a régua. Fim de semana conta normal.
  Depois do toque 30, "Decidir: Ganho, Break ou Perdido? — [nome]" até mover o card.
  As FUPs de negociação abertas somem quando o card entra em Fechamento, e os toques
  de Fechamento abertos somem quando ele sai.
- **Break**: agenda a "FUP final (antes do lost)" pra +25 dias, 11h.
- **Responsável = dono do card** (desde 30/09/2026; antes toda task ia para a Vitoria):
  vale para FUPs, decisão, FUP final e guarda de motivo. Card sem dono cai na Vitoria,
  para nenhuma task ficar sem responsável. Trocou o dono, as tasks abertas do card mudam
  de responsável na reconciliação seguinte; concluída não é tocada.
- **Perdido sem motivo**: task-guarda "Preencher motivo da perda" até o motivo entrar.
  Só para card perdido a partir de 01/09/2026, quando a operação passou para o Twenty
  (decisão do Lucas, 30/11/2026). Os 481 perdidos sem motivo de antes vieram assim da
  migração do Bitrix e entravam 50 por vez na lista dele; a leitura agora é paginada.
- **Ganhou/Perdido/fora do funil**: tasks de régua abertas somem; manuais nunca são tocadas.
- **Régua de Vendas só no funil Vendas** (desde 30/09/2026): a régua, a guarda do motivo
  e a trava do Perdido ignoram card de outro funil. Quando o evento não traz o campo
  funil, a trava pergunta ao CRM antes de devolver. Desde 30/11/2026 a limpeza também
  olha o funil: card que vai de Vendas para o Referidos sem mudar de etapa perde as tasks
  de Vendas abertas (antes elas ficavam para sempre).
- **Régua do Referidos** (30/11/2026, decisões do Lucas; desligada por padrão, ver
  `CADENCIA_REFERIDOS`): só cards do funil REFERIDOS, isolada da de Vendas.
  - 7 ligações contadas da chegada do indicado (criação do card): D0, D1, D2, D4, D6,
    D10 e D16, todas às 17h de São Paulo. O D0 vence às 17h do dia da chegada, ou na hora
    se o indicado chegou depois das 17h.
  - Uma tarefa aberta por vez. Concluir cria a seguinte; quem atrasa reancora (o
    próximo nunca vence antes do intervalo previsto contado da conclusão), então card
    antigo não despeja os toques todos no mesmo dia.
  - Depois do D16, "Confirmar Perdido", uma vez só. A vendedora move o card para Perdido
    (a task some) ou conclui a task (não é perdido: a régua termina e nada renasce). O
    app nunca move o card.
  - Card em Break: sai da régua e ganha UMA tarefa "Retomar indicado", vencendo no
    `proximoContato` do card (a inbox grava a data escolhida pela vendedora); sem data,
    30 dias às 17h. Se a inbox muda a data, a tarefa acompanha.
  - Responsável = dono do card (quem está com a conversa na inbox); sem dono, Lucas.
  - Link da task: `https://wpp.petbeetools.com.br/?tel={número}&frente=referidos` (desde
    30/11/2026; sem a frente, a inbox procura a conversa só em Vendas). As tasks de Vendas
    seguem sem o parâmetro. Task aberta com o link antigo é curada na reconciliação
    seguinte: a cura do Referidos compara o link exato, não só a presença do `?tel=`.
    O botão "abrir conversa" do painel do card também leva a frente em card do Referidos.
  - Títulos exatos: `Referido D{dia} (ligação) — {nome}`,
    `Confirmar Perdido (Referidos) — {nome}` e `Retomar indicado (Referidos) — {nome}`.
  - **Isolamento**, em três camadas: (1) planos separados (`plan.ts` para Vendas,
    `plan-referidos.ts` para o Referidos), cada um com padrões de título que o outro não
    aceita; (2) trava antes de escrever (`isolamento.ts`): operação de uma régua em card
    ou task da outra é recusada, logada e alertada; (3) blocos separados na
    reconciliação: falha de leitura, cálculo ou escrita do Referidos não para Vendas.
    Os testes provam que o plano de Vendas sai idêntico com e sem o Referidos no retrato.
- **Campo Funil na task** (30/11/2026, pedido do Lucas, para filtrar a aba Tarefas):
  campo `funnel` (rótulo "Funil", opções Vendas e Referidos, mesmos valores do negócio),
  criado pelo próprio app (`src/fields/task-funnel.field.ts`). Toda task que a régua cria
  leva o funil dela; task aberta da régua com o campo vazio ganha o valor na reconciliação
  seguinte (`marcarFunil`, em `plan.ts`). Tasks concluídas antes disso e tasks criadas à
  mão ficam vazias. A trava de isolamento recusa uma régua escrevendo o funil da outra.
- **Autocura**: dedup de corrida, self-heal do link do WhatsApp (wa.me → inbox),
  fupNumero sincronizado, órfãs removidas. Vencimento editado à mão é respeitado.

## Arquitetura

```
src/cadencia/regua.ts      → régua pura (datas, títulos, padrões)   [testada]
src/cadencia/plan.ts       → computePlan: estado desejado → ops     [testada]
src/cadencia/regua-referidos.ts → régua do Referidos (datas, títulos, padrões) [testada]
src/cadencia/plan-referidos.ts  → computePlanReferidos, separado do de Vendas  [testada]
src/cadencia/isolamento.ts → trava: uma régua não escreve no funil da outra [testada]
src/cadencia/reconcile.ts  → lê o CRM (CoreApiClient), executa o plano, alerta falha
src/cadencia/rede.ts       → até 3 tentativas em falha passageira; causa real no alerta [testada]
src/logic-functions/
  tick.ts                    → cron */5min (rede de segurança)
  on-opportunity-created.ts  → campainha: negócio novo
  on-opportunity-updated.ts  → campainha: stage/fupNumero/motivo/whatsapp/funil/proximoContato mudou
  on-task-updated.ts         → campainha: status de task mudou (done → próxima FUP)
```

Todo gatilho chama a MESMA reconciliação: ler o funil inteiro → calcular o que
deveria existir → criar/concluir/apagar a diferença. Evento dá velocidade,
cron dá verdade.

## Variáveis do app

| Variável | Padrão | Papel |
|---|---|---|
| `CADENCIA_DRY_RUN` | `"true"` | **Modo sombra**: calcula e loga o plano, não escreve nada. Só vire `"false"` com o motor n8n desligado. |
| `CADENCIA_ALERT_WEBHOOK_URL` | vazio | Webhook (Slack) avisado quando a reconciliação falha. |
| `CADENCIA_REFERIDOS` | `"desligada"` | Régua do Referidos: `"desligada"` nem lê o funil; `"sombra"` calcula e loga (campo `referidos` do log) sem escrever; `"ligada"` escreve, se `CADENCIA_DRY_RUN` for `"false"`. Ligar: primeiro sombra por alguns dias, conferindo no log que as ops de Vendas não mudaram. |

As leituras do CRM são paginadas (desde 30/11/2026). Antes paravam em 200 cards e 300
tasks abertas sem aviso; passando disso, a guarda de motivo se duplicava.

## Testes

```bash
yarn test        # testes do núcleo puro (réguas de Vendas e Referidos, planos, isolamento, rede)
```

## Deploy (sempre pela VPS)

Depois do merge na `main`, a Action `deploy-prod` já deixa `/opt/twenty-repo` na versão nova.
Na VPS 2:

```bash
/opt/twenty-repo/petbee/deploy/publicar-cadencia.sh         # plano: mostra o que mudaria
/opt/twenty-repo/petbee/deploy/publicar-cadencia.sh apply   # publica no CRM
```

O script roda os testes, usa a chave do CRM que já está na VPS e mostra o commit que vai publicar.

**Não publique de um clone local.** Em 18/11/2026 um `yarn twenty apply` feito de um clone de
setembro, num computador, pôs a versão velha no ar por ~13 h: tarefas com link da inbox V1
(aposentada), FUP em cards do funil Referidos e régua de Fechamento parada. Se for mesmo preciso
publicar de fora da VPS, use um clone NOVO da `main` e confira `git log -1` antes. No `plan`,
mudança em algo que o PR não tocou (o `frontComponent "regua-petbee"`, por exemplo) é sinal de
versão errada: pare antes do `apply`.

Acompanhar as rodadas: `yarn twenty dev:function:logs -n cadencia-tick` (precisa do remote do CRM
configurado na máquina).

## Plano de adoção (sem risco)

1. **Sombra** (`CADENCIA_DRY_RUN=true`, padrão): o app roda em paralelo ao motor
   n8n e apenas LOGA o plano que executaria. Como o n8n mantém o estado
   reconciliado, o esperado no log é `totalOps: 0` em regime — qualquer op
   não-vazia persistente é divergência a investigar.
2. **Paridade provada** (alguns dias de logs limpos): desligar o motor n8n
   (despublicar o workflow "Cadência Twenty (nativa)" e apagar o webhook
   campainha do Twenty) e virar `CADENCIA_DRY_RUN=false`.
3. **Rollback**: virar `CADENCIA_DRY_RUN=true` de volta e republicar o workflow
   n8n. Os dois nunca escrevem ao mesmo tempo.

## Regra de ouro

Enquanto o n8n for o motor ativo, **qualquer mudança de régua vale nos dois**
(no jsCode do "Plano de cadência" e em `src/cadencia/`). Depois da adoção, este
app vira a única fonte da verdade.
