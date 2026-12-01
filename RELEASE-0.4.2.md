# Voyage Ambient 0.4.2 — correção estrutural da Home e zonas

## Home / Land Rover
- Saudação “Boa viagem” voltou ao fluxo normal do layout, sem posicionamento absoluto sobre os cards e sem desaparecer após três segundos.
- Home mantém três atalhos principais: Iluminação ambiente, Câmera frontal e Veículo.
- Removidos os indicadores de paginação decorativos, que não tinham navegação implementada.
- Desktop mantém o acesso de desenvolvedor; o acesso DEV é ocultado em telas móveis.
- Grade responsiva reorganizada: iluminação em largura total no celular e os outros dois atalhos lado a lado.

## Iluminação / zonas
- Cores por área tornam-se a interface visível principal para evitar duplicidade com controles gerais dianteira/traseira.
- As preferências legadas dianteira/traseira permanecem no DOM/configuração para compatibilidade e migração, mas ficam ocultas da interface.
- A cor por área continua atualizando somente os pixels associados àquela área e usa `LC=índice,r,g,b` apenas quando o firmware anuncia `LED_COLOR`.
- Mantidos os oito efeitos já implementados no Voyage Core 0.5.5: SOLID, BREATHE, PULSE, WAVE, CHASE, CASCADE, TWINKLE e RAINBOW. Nenhum efeito fictício foi adicionado ao app sem suporte no firmware.
- Firmware e UUIDs BLE não foram alterados.

## Validação
- `node --test`: 67 testes aprovados.
- `node --check`: arquivos JavaScript verificados sem erro.
- Build Vite não foi concluído nesta sessão porque a instalação das dependências excedeu o tempo limite; validar no GitHub Actions antes de publicar.
