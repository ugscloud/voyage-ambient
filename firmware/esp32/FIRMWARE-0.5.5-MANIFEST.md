# Voyage Core 0.5.5 — Manifesto de firmware

**Placa:** ESP32-S3 Dev Module (N16R8)  
**LEDs:** 5 pixels WS2812B em cadeia  
**Pino de dados:** GPIO 12  
**Transporte de controle:** Bluetooth Low Energy (BLE)  
**Nome anunciado:** Voyage Ambient

## Compatibilidade BLE

Mantém os UUIDs e os comandos já utilizados pelo Voyage Ambient 0.4.0:

- `INFO`
- `POWER=0/1`
- `COLOR=r,g,b`
- `BRIGHTNESS=n`
- `EFFECT=...`
- `SPEED=n`
- `PING`
- `LC=index,r,g,b`
- `LED_TEST=index`
- `SCAN=START/NEXT/STOP`

## Novidade 0.5.5

- Sequência de boas-vindas física ao ligar o controlador e ao conectar via BLE.
- A sequência percorre os pixels na ordem elétrica LED 1 → LED 5, um por vez.
- Tom champagne discreto, com 165 ms entre pixels.
- A sequência é cancelada por scanner/teste individual e quando o comando `POWER=0` é recebido.
- Se a iluminação estiver salva como desligada, a sequência não inicia.

## Importante

O índice físico LED 1..5 é a posição do pixel na cadeia WS2812B e não deve ser renumerado no aplicativo. O proprietário escolhe a área lógica atendida por cada pixel (motorista, passageiro, painel, pés, console, portas, bancos ou porta-malas). O mapa e os nomes são gravados pelo aplicativo; a cor pode ser aplicada individualmente por pixel.

Este manifesto é público. O fonte `.ino` é fornecido em um pacote separado e privado; não publique o fonte no repositório público.

Antes de gravar em hardware, selecione `ESP32S3 Dev Module` e a porta serial correta no Arduino IDE, instale o pacote Espressif e Adafruit NeoPixel, clique em Verify e só então faça Upload. A compilação real no Arduino IDE do proprietário ainda é a verificação final de hardware.
