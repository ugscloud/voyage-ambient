// Transporte BLE do Voyage Ambient.
// Mantém os UUIDs públicos e o protocolo legado; requestInfo() lê a característica
// após o comando INFO para não depender exclusivamente de notificações BLE.
export const BLE_SERVICE_UUID = '7b9e0001-7a3d-4f5b-9c2a-6e1d0a5b0001';
export const BLE_CHARACTERISTIC_UUID = '7b9e0002-7a3d-4f5b-9c2a-6e1d0a5b0001';
export const BLE_DEVICE_NAME = 'Voyage Ambient';
export const BLE_COMMANDS = ['POWER', 'COLOR', 'BRIGHTNESS', 'EFFECT', 'SPEED', 'PING', 'INFO', 'LED_TEST', 'LC', 'SCAN'];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class VoyageBleClient {
  constructor(callbacks = {}) {
    this.device = null;
    this.server = null;
    this.characteristic = null;
    this.callbacks = callbacks;
    this.queue = Promise.resolve();
    this.decoder = new TextDecoder();
    this.lastInfoMessage = null;
    this.lastInfoAt = 0;
  }

  get connected() {
    return Boolean(this.server?.connected && this.characteristic);
  }

  #dispatchMessage(rawMessage) {
    const message = String(rawMessage || '').trim();
    if (!message) return;
    if (message.toUpperCase().startsWith('INFO=')) {
      this.lastInfoMessage = message;
      this.lastInfoAt = Date.now();
    }
    this.callbacks.onMessage?.(message);
  }

  async connect() {
    if (!navigator.bluetooth) throw new Error('Este navegador não oferece Web Bluetooth.');
    if (!window.isSecureContext) throw new Error('Bluetooth exige uma página HTTPS ou localhost.');

    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [BLE_SERVICE_UUID] }],
      optionalServices: [BLE_SERVICE_UUID],
    });
    this.device.addEventListener('gattserverdisconnected', () => this.#handleDisconnect());
    this.server = await this.device.gatt.connect();
    const service = await this.server.getPrimaryService(BLE_SERVICE_UUID);
    this.characteristic = await service.getCharacteristic(BLE_CHARACTERISTIC_UUID);

    if (this.characteristic.properties.notify) {
      await this.characteristic.startNotifications();
      this.characteristic.addEventListener('characteristicvaluechanged', (event) => {
        this.#dispatchMessage(this.decoder.decode(event.target.value));
      });
    }
    this.callbacks.onConnectionChange?.(true, this.device.name || BLE_DEVICE_NAME);
    return { name: this.device.name || BLE_DEVICE_NAME };
  }

  send(command) {
    if (!this.connected) return Promise.resolve(false);
    if (typeof command !== 'string' || command.length > 96) throw new Error('Comando BLE inválido.');
    this.queue = this.queue.then(async () => {
      const data = new TextEncoder().encode(command);
      if (this.characteristic.writeValueWithResponse) await this.characteristic.writeValueWithResponse(data);
      else if (this.characteristic.writeValueWithoutResponse) await this.characteristic.writeValueWithoutResponse(data);
      else await this.characteristic.writeValue(data);
      return true;
    });
    return this.queue;
  }

  // Faz handshake em duas vias: notificação (quando disponível) e leitura GATT.
  // A leitura é importante em navegadores BLE que às vezes não entregam o notify.
  async requestInfo({ timeoutMs = 900 } = {}) {
    if (!this.connected) throw new Error('Conecte o Voyage Core antes de verificar o firmware.');
    this.lastInfoMessage = null;
    this.lastInfoAt = 0;
    await this.send('INFO');

    if (this.characteristic?.properties?.read && typeof this.characteristic.readValue === 'function') {
      await wait(70);
      try {
        const value = await this.characteristic.readValue();
        const message = this.decoder.decode(value).trim();
        if (message.toUpperCase().startsWith('INFO=')) this.#dispatchMessage(message);
      } catch (error) {
        // Bluefy/algumas pilhas BLE podem recusar readValue; a notificação continua válida.
        this.callbacks.onDiagnostic?.(`Leitura GATT indisponível: ${error.message}`);
      }
    }

    const deadline = Date.now() + timeoutMs;
    while (!this.lastInfoMessage && Date.now() < deadline) await wait(40);
    return this.lastInfoMessage;
  }

  disconnect() {
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    else this.#handleDisconnect();
  }

  #handleDisconnect() {
    this.server = null;
    this.characteristic = null;
    this.lastInfoMessage = null;
    this.lastInfoAt = 0;
    this.callbacks.onConnectionChange?.(false, this.device?.name || BLE_DEVICE_NAME);
  }
}
