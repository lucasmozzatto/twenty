import { defineField, FieldType, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS } from 'twenty-sdk/define';

import { TASK_FUNNEL_FIELD_UNIVERSAL_IDENTIFIER } from 'src/constants/universal-identifiers';

// Funil da task (30/11/2026, pedido do Lucas): coluna para filtrar e agrupar na aba
// Tarefas as tasks de Vendas e as do Referidos. Mesmos valores do campo funnel do
// negócio. O motor preenche em toda task de régua que cria, e cura as abertas que
// estão sem; task criada à mão fica vazia até alguém preencher.
export default defineField({
  universalIdentifier: TASK_FUNNEL_FIELD_UNIVERSAL_IDENTIFIER,
  objectUniversalIdentifier: STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS.task.universalIdentifier,
  type: FieldType.SELECT,
  name: 'funnel',
  label: 'Funil',
  description: 'Funil do negócio da task (preenchido pelo motor de cadência).',
  icon: 'IconFilter',
  options: [
    { id: 'e18fbc80-44f2-4a5a-a356-c4ed01807c64', value: 'VENDAS', label: 'Vendas', color: 'blue', position: 0 },
    { id: '062dc6a5-3185-4b4d-899d-eec6f141027a', value: 'REFERIDOS', label: 'Referidos', color: 'purple', position: 1 },
  ],
});
