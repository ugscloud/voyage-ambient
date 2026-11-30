# Atualização Scanner BLE — Voyage Ambient 0.4.0

Esta atualização não altera a versão do aplicativo nem os UUIDs Bluetooth.

## O que mudou
- O app pede `INFO` e tenta receber a resposta por notificação **e** por leitura GATT (`readValue`).
- Botão `VERIFICAR FIRMWARE` disponível no painel de mapeamento para repetir a identificação.
- Teste individual e scanner repetem a consulta de capacidades uma vez antes de informar incompatibilidade.
- Parser reconhece códigos curtos e longos de recursos.
- Firmware 0.5.4 responde ao `INFO` por notificação e também por callback de leitura.
- Scanner permanece sequencial: o ESP pisca um pixel, aguarda a confirmação do usuário e passa ao próximo.

## Aplicação
- Enviar os arquivos do pacote UpdateOnly para os mesmos caminhos do repositório GitHub.
- Não enviar o firmware `.ino` para o repositório público.
- O ESP32 deve receber o firmware separado, via USB, após `Verify` bem-sucedido no Arduino IDE.
