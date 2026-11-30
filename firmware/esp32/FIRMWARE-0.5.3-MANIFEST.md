# Voyage Core 0.5.3 — Firmware privado (ESP32-S3, 5 pixels)

Hardware-alvo desta entrega: ESP32-S3, cinco WS2812B em cadeia, DIN no GPIO 12.

## BLE
- Serviço: `7b9e0001-7a3d-4f5b-9c2a-6e1d0a5b0001`
- Característica: `7b9e0002-7a3d-4f5b-9c2a-6e1d0a5b0001`
- Nome anunciado: `Voyage Ambient`
- Identificação compacta: `INFO=0.5.3,5,T,C,F,S` (20 bytes)
- `T`: teste individual; `C`: cor por pixel; `F`: efeitos; `S`: scanner guiado.

## Comandos preservados e novos
- `POWER=0|1`
- `COLOR=r,g,b`
- `BRIGHTNESS=0..100`
- `SPEED=1..100`
- `EFFECT=SOLID|BREATHE|PULSE|WAVE|CHASE|CASCADE|TWINKLE|RAINBOW`
- `LC=índice,r,g,b`
- `LED_TEST=índice` e `LED_TEST=0`
- `SCAN=START`, `SCAN=NEXT`, `SCAN=STOP`
- `INFO`, `PING`, `SAVE`

## Scanner guiado
1. O app envia `SCAN=START`.
2. O ESP notifica `SCAN_LED=n` e pisca apenas o pixel n quatro vezes.
3. O ESP notifica `SCAN_READY=n` e aguarda o app confirmar a posição física.
4. O app salva nome/área no perfil local e envia `SCAN=NEXT`.
5. Depois do quinto pixel o ESP notifica `SCAN_DONE=5`.

O ESP identifica o índice físico da cadeia; a posição física (motorista, passageiro, porta, etc.) é confirmada visualmente pelo usuário e salva no perfil do app.

## Persistência
Cores, efeito, brilho e velocidade são guardados na NVS usando Preferences. O mapeamento semântico (nome e área do LED) fica no app; não é adivinhado pelo ESP32.

## Instalação
Selecione `ESP32S3 Dev Module`, porta serial USB correta, GPIO 12, e use Adafruit NeoPixel. Compile com Verify antes de Upload. Este pacote ainda precisa ser compilado no Arduino IDE com o core e bibliotecas reais do usuário.
