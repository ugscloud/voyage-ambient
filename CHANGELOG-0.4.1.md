# Voyage Ambient 0.4.1 — Home e consistência móvel

## Alterações
- Saudação “Boa viagem” confinada à composição da Home; não disputa camada com pop-ups.
- Pop-ups do aplicativo elevados para uma camada global, com rolagem interna e limite de altura em telas pequenas.
- Home móvel reorganizada em linhas explícitas para evitar que a saudação cubra cartões e diálogos.
- Entrada do modo desenvolvedor/editor escondida no celular; acesso direto também é bloqueado em telas de até 760 px.
- Celular usa a interface embarcada no build e ignora layouts locais do editor, evitando diferenças de Home entre aparelhos causadas pelo localStorage.
- Versão do aplicativo atualizada para 0.4.1.

## Compatibilidade e limites
- Nenhuma alteração no firmware Voyage Core 0.5.5, UUIDs ou comandos BLE.
- Personalizações feitas no editor continuam locais ao navegador/desktop; para distribuí-las entre dispositivos, devem ser incorporadas ao código do tema e publicadas.
- O modo de edição permanece disponível em telas de computador.

## Validação
- `node --check` nos arquivos JavaScript alterados: aprovado.
- `npm test`: 67 testes aprovados, 0 falhas.
- Build Vite não executado: dependência Vite não está instalada neste ambiente.
