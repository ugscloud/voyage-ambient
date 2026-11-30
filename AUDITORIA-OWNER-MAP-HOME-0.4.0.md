# Auditoria — Voyage Ambient 0.4.0 (mapa de LEDs e Home)

## Alterações aplicadas

1. Mapa técnico separado das fotografias de ambiente: diagrama abstrato com regiões dianteira, central, traseira e porta-malas.
2. Cada marcador apresenta a localização lógica (ex.: MOTORISTA / PÉS MOTORISTA) e, separadamente, o índice físico (LED 1..5).
3. O índice físico continua fixo na ordem elétrica WS2812B; o proprietário pode reatribuir a localização, renomear e arrastar o ponto no diagrama.
4. Cor editada no editor de um pixel é enviada somente ao pixel físico selecionado. O controle Cores por Área continua podendo colorir todos os pixels atribuídos a uma área.
5. Prévia de ambiente usa coordenadas visuais próprias por área lógica; as coordenadas do diagrama técnico não são reutilizadas sobre a foto em perspectiva.
6. Home refinada com hierarquia de cartões, status mais legível e mensagem/rodapé mais claros. A saudação continua temporizada em três segundos.
7. Animação visual de conexão do aplicativo percorre os cinco indicadores em ordem física.
8. Firmware privado Voyage Core 0.5.5 acrescenta sequência física de boas-vindas ao iniciar e conectar; `POWER=0`, scanner e teste interrompem a sequência.
9. Delegação de clique do testador consolidada em um único listener.

## Limites explícitos

- O hardware desta versão tem cinco pixels físicos no GPIO 12. O mapa não cria LEDs adicionais.
- A localização é um cadastro definido pelo proprietário; o ESP32 não detecta sozinho se um pixel está no motorista, passageiro ou porta-malas.
- A fotografia de ambiente é uma prévia visual. O mapa técnico não usa fotografia e seus pontos são estáticos.
- A sequência física de boot/conexão requer gravar o firmware privado 0.5.5. O aplicativo 0.4.0 sozinho anima apenas a prévia de tela.

## Validações executadas neste ambiente

- `npm test`: 67 testes aprovados, 0 falhas.
- `node --check` em todos os arquivos JavaScript de `src`: aprovado.
- Contagem estrutural de chaves CSS em `experience.css`: 771 pares de chaves.
- Firmware 0.5.5: verificação sintática C++ com stubs das interfaces Arduino, BLE, NeoPixel e Preferences: aprovada.

## Validações ainda necessárias no equipamento

- `npm run build` real do Vite: não executado porque Vite não está instalado no ambiente e `npm install` expirou ao tentar baixar dependências.
- Compilação real no Arduino IDE com o pacote de placas e bibliotecas instalados no PC do proprietário.
- Teste físico da sequência LED 1 → LED 5 e conferência dos pontos instalados no veículo.
