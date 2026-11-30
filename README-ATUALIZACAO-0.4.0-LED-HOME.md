# Atualização 0.4.0 — Refinamento de Home e Mapeamento LED

Esta atualização mantém o aplicativo na versão 0.4.0 e preserva os UUIDs BLE existentes.

## O que mudou

- Mapa técnico abstrato sem fotografia de veículo.
- Pontos estáticos com identificação da área e do índice físico LED 1..5.
- Associação livre entre cada pixel físico e uma área lógica do veículo.
- Prévia fotográfica de Ambiente posiciona os pontos conforme a área lógica escolhida.
- Cor editada no desenvolvedor altera somente o pixel físico selecionado; a ferramenta Cores por área continua aplicando em grupo.
- Testador e lista de LEDs exibem a localização e o índice físico separadamente.
- Home refinada com hierarquia, cartões e status mais claros.
- A animação visual de conexão percorre os cinco indicadores na ordem física.

## Firmware

O firmware privado Voyage Core 0.5.5 adiciona a sequência física no boot e na conexão Bluetooth. O aplicativo 0.4.0 continua compatível com os UUIDs existentes.

## Limite do hardware atual

Há cinco pixels WS2812B no GPIO 12. O mapa pode atribuir cada um a uma das áreas disponíveis, mas não pode criar pixels físicos adicionais. Para ampliar o número de LEDs, é necessário aumentar o hardware e atualizar `NUM_LEDS` no firmware.
