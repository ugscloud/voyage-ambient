# Voyage Core 0.5.4 — ESP32-S3 / 5 pixels

## Hardware coberto
- ESP32-S3 N16R8 (placa selecionada como `ESP32S3 Dev Module`).
- Cinco pixels WS2812B em cadeia serial de dados.
- Pino de dados GPIO 12.
- Alimentação dos pixels em 5 V e GND comum com o ESP32.

## BLE (compatibilidade mantida)
- Nome: `Voyage Ambient`
- Service UUID: `7b9e0001-7a3d-4f5b-9c2a-6e1d0a5b0001`
- Characteristic UUID: `7b9e0002-7a3d-4f5b-9c2a-6e1d0a5b0001`
- Comandos legados: `POWER=`, `COLOR=`, `BRIGHTNESS=`, `EFFECT=`, `SPEED=`, `PING`, `INFO`.
- Recursos: `LC=`, `LED_TEST=`, `SCAN=START/NEXT/STOP`.

## Correção do handshake
- `INFO` responde `INFO=0.5.4,5,T,C,F,S` (20 bytes, adequado ao payload BLE padrão).
- A característica continua com READ, WRITE, WRITE_NR e NOTIFY.
- Ao ler a característica, o callback `onRead()` coloca novamente a string `INFO` no valor. Isso permite que navegadores BLE que percam uma notificação recuperem as capacidades com `readValue()`.
- `T` = teste individual; `C` = cor por pixel; `F` = efeitos; `S` = scanner guiado.

## Scanner
1. `SCAN=START`: apaga a cadeia, começa no pixel 1 e envia `SCAN_STARTED=5` / `SCAN_LED=1`.
2. O firmware pulsa um único pixel quatro vezes e envia `SCAN_READY=n`.
3. O app pede ao operador para nomear/associar a área e envia `SCAN=NEXT`.
4. Após o quinto pixel, envia `SCAN_DONE=5`.
5. `SCAN=STOP` encerra imediatamente; timeout de inatividade: 60 segundos.

## Recursos
- Cinco cores independentes persistidas em Preferences/NVS.
- Brilho, velocidade, estado ligado/desligado e efeito persistidos.
- Efeitos: SOLID, BREATHE, PULSE, WAVE, CHASE, CASCADE, TWINKLE e RAINBOW.
- Teste individual e scanner sequencial.

## Requisitos de compilação Arduino IDE
- Boards Manager: `esp32 by Espressif Systems` **3.3.12**, baseado em ESP-IDF **5.5.5**.
- Board: `ESP32S3 Dev Module`.
- Library Manager: `Adafruit NeoPixel`.
- O arquivo `.ino` precisa ser verificado (`Verify`) no Arduino IDE com o pacote de placa e bibliotecas reais antes de gravar. A verificação C++ simulada não substitui a compilação real da placa.

## Limitações
- O firmware está dimensionado para cinco pixels físicos, conforme o hardware atual. Para expandir a quantidade, será necessário alterar `NUM_LEDS`, o protocolo anunciado e o mapeamento do app, além de confirmar alimentação e distribuição de corrente.
- Não inclui OTA Wi-Fi nem módulos de relés/sensores futuros.
