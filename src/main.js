import './style.css';
import './editor/editor.css';
import './themes/land-rover/lighting-premium.css';
import { createEditorMarkup, initVisualEditor, openVisualEditor } from './editor/editor-ui.js';
import { loadConfig, saveConfig, updateConfig, validateBackup } from './core/config-store.js';
import { VoyageBleClient } from './core/ble-client.js';
import { THEMES } from './core/theme-registry.js';
import { createRelayModuleTemplate, normalizeOutput } from './core/module-registry.js';
import { createAutomationDraft } from './core/automation-store.js';
import { saveAsset, listAssets, deleteAsset } from './core/asset-library.js';
import { exportConfiguration, exportDeveloperPackage } from './core/developer-tools.js';
import { normalizeLedMap, makeLedTestCommand, makeLedColorCommand, makeLedScanCommand, parseFirmwareInfo, LED_AREAS, getLedArea, getLedAreaLabel, getLedAreaShortLabel, getLedAreaPosition, getLedScenePreviewPosition } from './core/led-mapping.js';

// A configuração é única e versionada. A migração preserva as preferências da versão anterior.
let appConfig = loadConfig();

// Paleta de 30 tons inspirada nas opções de iluminação Range Rover.
// Os códigos RGB são escolhas do Voyage Ambient, não códigos oficiais da fábrica.
const PALETTE = [
  ['Ice White', '#F1F7FF'], ['Moonlight', '#91B4D8'], ['Arctic Blue', '#70D8FF'],
  ['Electric Blue', '#087CFF'], ['Sapphire', '#1746D1'], ['Ocean', '#007FA8'],
  ['Turquoise', '#00D6C9'], ['Mint', '#64F0C1'], ['Jade', '#00B77A'],
  ['Flora', '#28C76F'], ['Emerald', '#009B55'], ['Lime', '#A8E600'],
  ['Golden', '#FFC247'], ['Amber', '#FF9D22'], ['Candle', '#FFD0A0'],
  ['Copper', '#CF743F'], ['Racing Red', '#FF0000'], ['Ruby', '#D90032'],
  ['Crimson', '#A8002A'], ['Coral', '#FF5A55'], ['Rose', '#FF6FAE'],
  ['Magenta', '#E000A8'], ['Pink', '#FF43D0'], ['Violet', '#9D4DFF'],
  ['Amethyst', '#7441C8'], ['Indigo', '#4936A8'], ['Lavender', '#B5A0FF'],
  ['Ice Green', '#B4FFD9'], ['Warm White', '#FFE6C7'], ['Deep Teal', '#006B68'],
].map(([name, color]) => ({ name, color }));

const SOFTWARE_EFFECTS = ['FRONT_BACK', 'BACK_FRONT', 'ALTERNATE', 'METEOR', 'CROSS_ZONE', 'COLOR_FLOW'];
let softwareEffectTimer = null;
let softwareEffectToken = 0;
let softwareEffectBusy = false;

const MOODS = [
  { id: 'flora', name: 'FLORA', subtitle: 'Verde natural e sereno', color: '#37D67A', frontColor: '#36D67A', rearColor: '#83F0A9', brightness: 58, speed: 5, effect: 'SOLID' },
  { id: 'sport', name: 'SPORT', subtitle: 'Vermelho intenso', color: '#FF0000', frontColor: '#FF0000', rearColor: '#D90018', brightness: 72, speed: 9, effect: 'SOLID' },
  { id: 'sport-pulse', name: 'SPORT PULSE', subtitle: 'Pulso vermelho discreto', color: '#FF1A1A', frontColor: '#FF1A1A', rearColor: '#980018', brightness: 68, speed: 5, effect: 'PULSE' },
  { id: 'moonlight', name: 'MOONLIGHT', subtitle: 'Azul frio e sofisticado', color: '#91B4D8', frontColor: '#91B4D8', rearColor: '#517CB2', brightness: 55, speed: 4, effect: 'SOLID' },
  { id: 'ocean', name: 'OCEAN', subtitle: 'Azul oceânico e tranquilo', color: '#00BBD4', frontColor: '#00BBD4', rearColor: '#007F9F', brightness: 58, speed: 4, effect: 'WAVE' },
  { id: 'aurora', name: 'AURORA', subtitle: 'Cores que fluem lentamente', color: '#8E5BFF', frontColor: '#8E5BFF', rearColor: '#13C6D8', brightness: 54, speed: 3, effect: 'COLOR_FLOW' },
  { id: 'sunset', name: 'SUNSET', subtitle: 'Âmbar e pôr do sol', color: '#FF8A42', frontColor: '#FF8A42', rearColor: '#FFC16C', brightness: 54, speed: 3, effect: 'BREATHE' },
  { id: 'relax', name: 'RELAX', subtitle: 'Branco quente e conforto', color: '#FFD6A0', frontColor: '#FFD6A0', rearColor: '#F4E4CD', brightness: 42, speed: 2, effect: 'BREATHE' },
  { id: 'country', name: 'COUNTRY BRASIL', subtitle: 'Dourado do cerrado e terra quente', color: '#E6A84A', frontColor: '#E6A84A', rearColor: '#A65D32', brightness: 50, speed: 2, effect: 'SOLID' },
  { id: 'travel', name: 'VIAGEM', subtitle: 'Azul profundo de presença', color: '#064BDB', frontColor: '#075BFF', rearColor: '#031F8F', brightness: 56, speed: 3, effect: 'SOLID' },
];

function loadSavedState() {
  return {
    connected: false,
    powered: appConfig.lighting.powered ?? true,
    color: appConfig.lighting.color || '#91B4D8',
    brightness: appConfig.lighting.brightness ?? 80,
    effect: appConfig.lighting.effect || 'SOLID',
    speed: appConfig.lighting.speed ?? 45,
    profile: appConfig.lighting.profile || 'MOONLIGHT',
    sceneId: appConfig.lighting.sceneId || (MOODS.find((mood) => mood.name === appConfig.lighting.profile)?.id || 'moonlight'),
    zones: {
      front: appConfig.lighting.zones?.front || appConfig.lighting.color || '#91B4D8',
      rear: appConfig.lighting.zones?.rear || appConfig.lighting.color || '#91B4D8',
      linked: Boolean(appConfig.lighting.zones?.linked ?? true),
    },
    areaColors: { ...(appConfig.lighting.areaColors || {}) },
    cameraPackage: appConfig.camera.frontPackage || '',
    ledMap: normalizeLedMap(appConfig.lighting.ledMap),
    firmwareVersion: 'Não identificado',
    firmwareFeatures: [],
    firmwareLedCount: 5,
  };
}

const state = loadSavedState();
state.zones ||= { front: state.color, rear: state.color, linked: true };
for (const area of LED_AREAS) state.areaColors[area.id] ||= area.group === 'rear' ? (state.zones.rear || state.color) : area.group === 'trunk' ? state.color : (state.zones.front || state.color);
let bleClient;
let toastTimer;
let selectedLedIndex = 1;
let ledTestSequenceAbort = false;
let ledScanActive = false;
let ledScanReadyIndex = null;

function ledSchematicMarkup(kind = 'neutral') {
  const markersId = kind === 'developer' ? 'ledMapMarkers' : 'lightingLedMarkers';
  return `
    <div class="led-schematic led-schematic-${kind}" aria-label="Diagrama técnico das posições de iluminação">
      <div class="led-map-direction led-map-direction-front"><span>FRENTE</span></div>
      <div class="led-map-canvas" aria-hidden="true">
        <section class="led-map-region led-map-region-front">
          <span class="led-map-region-title">ÁREA DIANTEIRA</span>
          <div class="led-map-region-labels"><span>MOTORISTA</span><span>PAINEL</span><span>PASSAGEIRO</span></div>
        </section>
        <section class="led-map-region led-map-region-center">
          <span class="led-map-region-title">CENTRO DO VEÍCULO</span>
          <span class="led-map-region-name">CONSOLE CENTRAL</span>
        </section>
        <section class="led-map-region led-map-region-rear">
          <span class="led-map-region-title">ÁREA TRASEIRA</span>
          <div class="led-map-region-labels"><span>ESQUERDO</span><span>DIREITO</span></div>
        </section>
        <section class="led-map-region led-map-region-trunk">
          <span class="led-map-region-title">PORTA-MALAS</span>
        </section>
      </div>
      <div class="led-map-direction led-map-direction-rear"><span>TRASEIRA</span></div>
      <div class="led-schematic-markers" id="${markersId}" aria-label="Pontos físicos de LED configurados"></div>
      <div class="led-map-help">CADA PONTO MOSTRA A ÁREA E O ÍNDICE FÍSICO • ARRASTE PARA AJUSTAR</div>
    </div>`;
}

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="pivi-shell">
    <header class="topbar">
      <div class="brand-lockup"><div class="brand-mark">V</div><div class="brand-copy"><b>VOYAGE</b><span>AMBIENT EXPERIENCE</span></div></div>
      <button class="mode-chip" data-view="modes"><span class="mode-dot"></span> LAND ROVER <span class="mode-chevron">⌄</span></button>
      <div class="top-meta"><div class="date-stack"><span id="dateLabel">SÁBADO, 21 NOV</span><b id="clock">00:00</b></div><div class="top-divider"></div><div class="ble-status" id="connectionPill"><i></i><span id="connectionText">ESP32 DESCONECTADO</span></div></div>
    </header>

    <aside class="left-rail" aria-label="Navegação principal">
      <button class="rail-button active" data-view="home" title="Início"><span class="icon">⌂</span><small>HOME</small></button>
      <button class="rail-button" data-view="apps" title="Aplicativos"><span class="icon">▦</span><small>APPS</small></button>
      <button class="rail-button" data-view="lighting" title="Iluminação"><span class="icon">✧</span><small>LUZES</small></button>
      <button class="rail-button" data-view="camera" title="Câmera frontal"><span class="icon">◉</span><small>CÂMERA</small></button>
      <div class="rail-spacer"></div>
      <button class="rail-button" data-view="settings" title="Configurações"><span class="icon">⚙</span><small>AJUSTES</small></button>
      <button class="rail-button developer-rail" data-view="developer" title="Desenvolvedor"><span class="icon">⌘</span><small>DEV</small></button>
    </aside>

    <main class="main-content">
      <section class="view active" id="view-home">
        <div class="home-hero" data-menu-style="1">
          <div class="home-hero-shade"></div>
          <div class="home-hero-topline">
            <div class="home-hero-brand"><span class="home-brand-mark">V</span><span><b>VOYAGE AMBIENT</b><small>PIVI-INSPIRED • VOYAGE AMBIENT</small></span></div>
            <div class="home-top-actions"><div class="home-hero-weather"><span>HORA DO VEÍCULO</span><b id="heroGreetingTime">—</b></div><div class="home-menu-wrap"><button class="home-menu-trigger" id="homeMenuTrigger" type="button" aria-expanded="false" aria-controls="homeMenuPanel">☰ <span>MENU</span></button><div class="home-menu-panel" id="homeMenuPanel" hidden><span>TEMA E IMAGEM DE FUNDO</span><button type="button" data-home-menu-style="1" class="active">Brasil · Cerrado</button><button type="button" data-home-menu-style="2">Brasil · Litoral</button><button type="button" data-home-menu-style="3">Brasil · Cidade</button><button type="button" data-home-menu-style="4">Brasil · Cachoeira</button></div></div></div>
          </div>
          <div class="home-welcome-wrap">
            <div class="home-welcome-rule"></div>
            <h1 id="homeGreetingTitle" class="home-greeting" aria-live="polite">Boa viagem</h1>
          </div>
          <div class="home-hero-spacer"></div>
          <div class="home-hero-cards home-dashboard" id="home-dashboard">
            <button class="home-feature-card home-feature-lighting" data-go="lighting">
              <span class="feature-card-icon">✧</span><span class="feature-card-copy"><small>VOYAGE LIGHTING</small><b>Iluminação ambiente</b><em id="homeMood">MOONLIGHT • AZUL NOTURNO</em></span><span class="feature-card-arrow">↗</span>
              <span class="feature-card-status"><i class="live-dot"></i><b id="homePowerText">ILUMINAÇÃO PRONTA</b><span id="homeBrightness">80%</span><i class="color-indicator" id="homeColorDot"></i></span><span id="homeGlow" class="feature-card-glow"></span>
            </button>
            <button class="home-feature-card home-feature-camera" data-go="camera">
              <span class="feature-card-icon">◉</span><span class="feature-card-copy"><small>VISÃO DO VEÍCULO</small><b>Câmera frontal</b><em>ACESSO RÁPIDO À CÂMERA</em></span><span class="feature-card-arrow">↗</span>
            </button>
            <button class="home-feature-card home-feature-vehicle" data-go="vehicle">
              <span class="feature-card-icon">⌁</span><span class="feature-card-copy"><small>INFORMAÇÕES</small><b>Veículo</b><em>STATUS E CONFIGURAÇÕES</em></span><span class="feature-card-arrow">↗</span>
            </button>
          </div>
          <div class="home-hero-footer"><span>VOYAGE AMBIENT <i>•</i> EXPERIÊNCIA DE BORDO</span><span class="home-hero-live"><i></i> <span id="homeConnectionLabel">CONTROLADOR PRONTO</span><small id="homeControllerState">VOYAGE CORE • AGUARDANDO CONEXÃO</small></span></div>
        </div>
      </section>

      <section class="view" id="view-apps">
        <div class="page-title-row"><div><div class="eyebrow">MENU PRINCIPAL</div><h1>Aplicativos</h1><p>Escolha uma função do Voyage Ambient.</p></div></div>
        <div class="apps-grid">
          <button class="app-tile" data-go="lighting"><span class="app-icon">✧</span><b>ILUMINAÇÃO</b><small>Cor, brilho e efeitos</small></button>
          <button class="app-tile" data-go="camera"><span class="app-icon">◉</span><b>CÂMERA FRONTAL</b><small>Visualização dianteira</small></button>
          <button class="app-tile" data-go="vehicle"><span class="app-icon">▱</span><b>DADOS DO VEÍCULO</b><small>OBD2 e sensores</small></button>
          <button class="app-tile" data-go="profiles"><span class="app-icon">◈</span><b>AMBIENTES</b><small>Cenas de iluminação</small></button>
          <button class="app-tile" data-go="modes"><span class="app-icon">◇</span><b>ESTILO VISUAL</b><small>Land Rover e outros</small></button>
          <button class="app-tile" data-go="settings"><span class="app-icon">⚙</span><b>CONFIGURAÇÕES</b><small>Conexões do sistema</small></button>
          <button class="app-tile developer-app-tile" data-go="developer"><span class="app-icon">⌘</span><b>DESENVOLVEDOR</b><small>Ferramentas e exportação</small></button>
          <div class="app-tile disabled"><span class="app-icon">♫</span><b>MÍDIA</b><small>Integração futura</small><em>EM BREVE</em></div>
          <div class="app-tile disabled"><span class="app-icon">♧</span><b>CONFORTO</b><small>Funções futuras</small><em>EM BREVE</em></div>
        </div>
      </section>

      <section class="view" id="view-lighting">
        <div class="ambient-console">
          <header class="ambient-console-head">
            <div class="ambient-title-group">
              <span class="eyebrow">VOYAGE AMBIENT • CABIN EXPERIENCE</span>
              <h1>Iluminação ambiente</h1>
              <p>Personalize a atmosfera do habitáculo com controle preciso.</p>
            </div>
            <div class="ambient-live-status">
              <span class="scene-dot" id="sceneDot"></span>
              <span><small>CENA ATIVA</small><b id="sceneName">MOONLIGHT</b></span>
              <button class="power-control on" id="lightingPower" aria-label="Ligar ou desligar iluminação"><span>⏻</span></button>
            </div>
          </header>

          <nav class="ambient-tabs" aria-label="Controles de iluminação">
            <button class="ambient-tab active" type="button" data-light-tab="ambiente"><span>◈</span>Ambiente</button>
            <button class="ambient-tab" type="button" data-light-tab="cor"><span>◉</span>Cor personalizada</button>
            <button class="ambient-tab" type="button" data-light-tab="efeitos"><span>∿</span>Efeitos</button>
            <button class="ambient-tab" type="button" data-light-tab="mapeamento"><span>⌖</span>Mapeamento</button>
            <button class="ambient-tab" type="button" data-light-tab="zonas"><span>⌗</span>Zonas</button>
          </nav>

          <div class="ambient-workspace">
            <section class="ambient-cabin-panel" id="ambientCabinPanel" aria-label="Prévia do habitáculo">
              <div class="ambient-cabin-photo"></div>
              <div class="ambient-cabin-vignette"></div>
              <div class="ambient-cabin-heading">
                <span class="eyebrow">AMBIENTE PERSONALIZÁVEL</span>
                <h2>Uma atmosfera.<br><em>Do seu jeito.</em></h2>
                <p>Escolha cores, zonas e efeitos para o interior.</p>
              </div>
              <div class="ambient-cabin-led-layer" id="ambientCabinLedMarkers" aria-hidden="true"></div>
              <div class="ambient-cabin-caption"><span><i class="live-dot" id="lightingStatusDot"></i><b id="lightingState">ILUMINAÇÃO ATIVA</b></span><small>VOYAGE AMBIENT • CABIN LIGHTING</small></div>
            </section>

            <div class="ambient-control-panel">
              <section class="ambient-tab-panel active" id="lighting-panel-ambiente" data-light-panel="ambiente">
                <div class="ambient-panel-heading"><div><span class="eyebrow">CENAS PREDEFINIDAS</span><h2>Temas de ambiente</h2><p>Selecione uma atmosfera pronta para o habitáculo.</p></div><span class="panel-counter">10 CENAS</span></div>
                <div class="ambient-theme-grid">
                  <button class="ambient-theme-card theme-flora" data-mood="flora" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Flora</b><small>Natural e sereno</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-sport" data-mood="sport" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Sport</b><small>Vermelho intenso</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-sport-pulse" data-mood="sport-pulse" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Sport Pulse</b><small>Pulso vermelho</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-moonlight" data-mood="moonlight" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Moonlight</b><small>Azul noturno</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-ocean" data-mood="ocean" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Ocean</b><small>Azul oceânico</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-aurora" data-mood="aurora" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Aurora</b><small>Ciclo imersivo</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-sunset" data-mood="sunset" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Sunset</b><small>Âmbar acolhedor</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-relax" data-mood="relax" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Relax</b><small>Conforto suave</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-country" data-mood="country" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Country</b><small>Âmbar de estrada</small></span><i>↗</i></button>
                  <button class="ambient-theme-card theme-travel" data-mood="travel" type="button"><span class="theme-card-art"></span><span class="theme-card-copy"><b>Viagem</b><small>Longos trajetos</small></span><i>↗</i></button>
                </div>
                <div class="ambient-selected-scene"><span class="selected-scene-swatch" id="selectedColorChip"></span><div><small>AMBIENTE SELECIONADO</small><b id="selectedColorName">Moonlight</b><em id="selectedHex">#91B4D8</em></div><button type="button" class="ambient-inline-action" data-light-tab="cor">PERSONALIZAR COR <span>→</span></button></div>
              </section>

              <section class="ambient-tab-panel" id="lighting-panel-cor" data-light-panel="cor" hidden>
                <div class="ambient-panel-heading"><div><span class="eyebrow">PALETA DE ILUMINAÇÃO</span><h2>Escolha sua cor</h2><p>30 tons de referência e seleção livre.</p></div><span class="panel-counter">RGB</span></div>
                <div class="ambient-color-selector"><div class="ambient-color-preview" id="ambientColorPreview"><span id="ambientColorCore"></span></div><div class="ambient-color-picker-copy"><small>COR PRINCIPAL</small><b id="ambientColorName">Moonlight</b><strong id="ambientColorHex">#91B4D8</strong><label class="ambient-color-input-wrap" for="colorPicker"><span>ABRIR SELETOR COMPLETO</span><input id="colorPicker" type="color" value="#91B4D8" aria-label="Selecionar qualquer cor" /></label></div></div>
                <div class="ambient-quick-colors"><div class="ambient-panel-subhead"><b>Cores rápidas</b><small>SELECIONE UM TOM</small></div><div class="color-palette color-palette-premium" id="colorPalette"></div></div>
                <div class="ambient-color-effects"><div class="ambient-panel-subhead"><b>Efeito da cor personalizada</b><small>ESCOLHA UMA ANIMAÇÃO SUAVE</small></div><div class="ambient-color-effect-options"><button type="button" data-effect="SOLID">Fixa</button><button type="button" data-effect="BREATHE">Respiração</button><button type="button" data-effect="COLOR_FLOW">Fluxo</button><button type="button" data-effect="FRONT_BACK">Sequência</button></div></div>
              </section>

              <section class="ambient-tab-panel" id="lighting-panel-zonas" data-light-panel="zonas" hidden>
                <div class="ambient-panel-heading"><div><span class="eyebrow">PERSONALIZAÇÃO POR ÁREA</span><h2>Zonas de iluminação</h2><p>Defina cores para as áreas já identificadas no Mapeamento. A posição dos LEDs é configurada somente naquela aba.</p></div><span class="panel-counter">CORES POR ÁREA</span></div>
                <div class="ambient-area-color-section ambient-zones-clean"><div class="ambient-panel-subhead"><b>Áreas do veículo</b><small>AS ÁREAS SÓ APARECEM DEPOIS DE MAPEADAS</small></div><div class="ambient-area-color-grid" id="ledAreaColorGrid"></div></div>
                <div class="ambient-zone-footer"><button class="ambient-inline-action" id="syncZoneColors" type="button">UNIFICAR TODAS AS CORES</button><p id="zoneFirmwareNote">As cores ficam salvas no aplicativo e serão aplicadas aos pixels associados quando o controlador compatível estiver conectado.</p></div>
                <div class="zone-hidden-legacy" aria-hidden="true"><input id="frontZoneColor" type="color" value="#91B4D8"/><input id="rearZoneColor" type="color" value="#91B4D8"/><span id="frontZoneHex"></span><span id="rearZoneHex"></span><span id="frontZoneSwatch"></span><span id="rearZoneSwatch"></span></div>
              </section>
              <section class="ambient-tab-panel" id="lighting-panel-efeitos" data-light-panel="efeitos" hidden>
                <div class="ambient-panel-heading"><div><span class="eyebrow">MOVIMENTO DA ILUMINAÇÃO</span><h2>Efeitos de luz</h2><p>Escolha como a cor se comporta no habitáculo.</p></div><span class="panel-counter">14 EFEITOS • MOVIMENTO SUAVE</span></div>
                <div class="ambient-effects-grid ambient-effects-grid-expanded">
                  <button class="effect-button active" data-effect="SOLID" type="button"><span class="effect-visual effect-static"></span><b>Estático</b><small>Cor contínua</small></button>
                  <button class="effect-button" data-effect="BREATHE" type="button"><span class="effect-visual effect-breathe"></span><b>Respiração</b><small>Fade suave</small></button>
                  <button class="effect-button" data-effect="PULSE" type="button"><span class="effect-visual effect-pulse"></span><b>Pulso</b><small>Pulsação suave</small></button>
                  <button class="effect-button" data-effect="WAVE" type="button"><span class="effect-visual effect-wave"></span><b>Onda</b><small>Brilho percorre os LEDs</small></button>
                  <button class="effect-button" data-effect="CHASE" type="button"><span class="effect-visual effect-chase"></span><b>Cometa</b><small>Sequência com rastro</small></button>
                  <button class="effect-button" data-effect="CASCADE" type="button"><span class="effect-visual effect-cascade"></span><b>Cascata</b><small>Fluxo sequencial suave</small></button>
                  <button class="effect-button" data-effect="TWINKLE" type="button"><span class="effect-visual effect-twinkle"></span><b>Cintilante</b><small>Pontos de brilho suaves</small></button>
                  <button class="effect-button" data-effect="RAINBOW" type="button"><span class="effect-visual effect-spectrum"></span><b>Arco-íris</b><small>Ciclo de cores</small></button>
                  <button class="effect-button" data-effect="FRONT_BACK" type="button"><span class="effect-visual effect-front-back"></span><b>Frente para trás</b><small>Sequência pelas áreas mapeadas</small></button>
                  <button class="effect-button" data-effect="BACK_FRONT" type="button"><span class="effect-visual effect-back-front"></span><b>Trás para frente</b><small>Sequência inversa no habitáculo</small></button>
                  <button class="effect-button" data-effect="ALTERNATE" type="button"><span class="effect-visual effect-alternate"></span><b>Alternado</b><small>Pixels pares e ímpares</small></button>
                  <button class="effect-button" data-effect="METEOR" type="button"><span class="effect-visual effect-meteor"></span><b>Meteor</b><small>Rastro luminoso entre os pontos</small></button>
                  <button class="effect-button" data-effect="CROSS_ZONE" type="button"><span class="effect-visual effect-cross-zone"></span><b>Ondas por zona</b><small>Dianteira e traseira em sequência</small></button>
                  <button class="effect-button" data-effect="COLOR_FLOW" type="button"><span class="effect-visual effect-color-flow"></span><b>Fluxo de cores</b><small>Transição cromática entre os LEDs</small></button>
                </div>
                <p class="ambient-effect-support-note" id="effectSupportNote">Os efeitos físicos são habilitados conforme os recursos informados pelo controlador.</p>
                <div class="ambient-effect-speed"><div class="range-heading"><label for="speed">Velocidade do efeito</label><strong id="speedValue">45%</strong></div><input class="range premium-range" type="range" id="speed" min="1" max="100" value="45"/><div class="range-ends"><span>Gradual</span><span>Rápido</span></div></div>
              </section>
              <section class="ambient-tab-panel lighting-mapping-panel" id="lighting-panel-mapeamento" data-light-panel="mapeamento" hidden>
                <div class="ambient-panel-heading"><div><span class="eyebrow">CONFIGURAÇÃO FÍSICA</span><h2>Mapeamento dos LEDs</h2><p>Identifique manualmente cada pixel para que o Voyage Ambient saiba onde ele está instalado.</p></div><span class="panel-counter">5 PIXELS • GPIO 12</span></div>
                <div id="lightingMappingMount"></div>
              </section>
            </div>
          </div>

          <footer class="ambient-bottom-bar">
            <div class="ambient-power-label"><span class="live-dot" id="ambientBottomStatus"></span><b id="ambientBottomText">ILUMINAÇÃO ATIVA</b></div>
            <div class="ambient-master-brightness"><span>☼</span><div class="range-heading"><label for="brightness">Brilho geral</label><strong id="brightnessValue">80%</strong></div><input class="range premium-range" type="range" id="brightness" min="0" max="100" value="80"/></div>
            <div class="ambient-current-summary"><span class="selected-color-chip"></span><b id="ambientSummaryColor">MOONLIGHT</b><small id="ambientSummaryHex">#91B4D8</small></div>
          </footer>
        </div>
      </section>

      <section class="view" id="view-camera">
        <div class="page-title-row"><div><div class="eyebrow">DRIVER ASSIST • CAMERA</div><h1>Câmera frontal</h1><p>Acesso ao aplicativo de câmera instalado na multimídia.</p></div><span class="count-label">INTEGRAÇÃO ANDROID</span></div>
        <div class="camera-layout">
          <article class="camera-preview-panel">
            <div class="camera-preview-top"><span><i class="live-dot"></i> VISUALIZAÇÃO FRONTAL</span><span>VOYAGE • FRONT VIEW</span></div>
            <div class="camera-preview-screen"><div class="camera-reticle">＋</div><div class="camera-guides"><i></i><i></i><i></i></div><div class="camera-placeholder-icon">◉</div><b>IMAGEM DA CÂMERA</b><small>Aguardando abertura do aplicativo da multimídia</small></div>
            <div class="camera-preview-bottom"><span>FRONT CAMERA</span><span>SINAL DE VÍDEO NÃO DISPONÍVEL NESTA PÁGINA</span></div>
          </article>
          <article class="pivi-panel camera-launch-panel"><span class="eyebrow">APLICATIVO INSTALADO</span><h2>Câmera frontal</h2>
            <p>O atalho está preparado para abrir o aplicativo nativo da central. Para iniciar diretamente, precisamos do identificador Android do aplicativo — o nome que aparece no menu não é suficiente.</p>
            <label class="field-label" for="cameraPackage">Identificador do aplicativo (package name)</label>
            <input class="text-field" id="cameraPackage" value="" placeholder="Ex.: com.fabricante.camerafront" autocomplete="off" />
            <button class="primary-button" id="saveCameraPackage">SALVAR IDENTIFICADOR</button>
            <button class="launch-button" id="launchCamera">◉ &nbsp; ABRIR CÂMERA FRONTAL</button>
            <p class="small-note">Ainda não sabemos o identificador técnico. Podemos descobrir quando estivermos na multimídia Android.</p>
          </article>
        </div>
        <div class="camera-note"><b>Sobre a visualização 360°:</b> por enquanto, o app oferece o atalho para a câmera frontal. Exibir o vídeo dentro desta tela ou criar uma visão 360° depende de acesso ao sinal de vídeo da câmera; isso não é fornecido automaticamente pelo nome do aplicativo.</div>
      </section>

      <section class="view" id="view-vehicle">
        <div class="page-title-row"><div><div class="eyebrow">VEHICLE INFORMATION</div><h1>Dados do veículo</h1><p>Central de informações do Voyage.</p></div><span class="count-label">OBD2 • FUTURA INTEGRAÇÃO</span></div>
        <div class="vehicle-metrics"><article class="metric-panel"><small>TEMPERATURA DO MOTOR</small><b>— <em>°C</em></b><span>Aguardando scanner OBD2</span></article><article class="metric-panel"><small>ROTAÇÃO DO MOTOR</small><b>— <em>RPM</em></b><span>Aguardando scanner OBD2</span></article><article class="metric-panel"><small>VELOCIDADE</small><b>— <em>km/h</em></b><span>Aguardando scanner OBD2</span></article></div>
        <article class="pivi-panel info-panel"><span class="eyebrow">INTEGRAÇÃO</span><h2>Informações em tempo real</h2><p>Esta área está reservada para temperatura, RPM, velocidade e outras leituras do veículo. A integração OBD2 será adicionada em uma etapa separada, sem interferir no controle de iluminação.</p><div class="future-label">RECURSO EM PREPARAÇÃO</div></article>
      </section>

      <section class="view" id="view-profiles"><div class="page-title-row"><div><div class="eyebrow">AMBIENT EXPERIENCES</div><h1>Ambientes</h1><p>Escolha uma atmosfera e aplique no habitáculo.</p></div></div><div class="mood-cards" id="moodCards"></div></section>

      <section class="view" id="view-modes">
        <div class="page-title-row"><div><div class="eyebrow">PERSONALIZAÇÃO DO SISTEMA</div><h1>Estilo visual</h1><p>Escolha a identidade visual de toda a central.</p></div></div>
        <div class="theme-grid">
          <button class="theme-card selected"><span class="theme-preview landrover-preview"><i></i><i></i><i></i></span><b>LAND ROVER</b><small>Interface Pivi inspirada • Ativo</small><em>ATIVO</em></button>
          <div class="theme-card locked"><span class="theme-preview bmw-preview"><i></i><i></i><i></i></span><b>BMW</b><small>Identidade visual futura</small><em>EM BREVE</em></div>
          <div class="theme-card locked"><span class="theme-preview custom-preview"><i></i><i></i><i></i></span><b>PERSONALIZADO</b><small>Crie sua própria interface</small><em>EM BREVE</em></div>
        </div>
      </section>

      <section class="view" id="view-developer">
        <div class="page-title-row"><div><div class="eyebrow">FERRAMENTAS DO PROPRIETÁRIO</div><h1>Modo desenvolvedor</h1><p>Configuração, biblioteca de recursos e diagnóstico do Voyage Ambient.</p></div><span class="count-label">BASE DO SISTEMA • v0.4</span></div>
        <div class="dev-notice"><b>Área de desenvolvimento ativa.</b> Os temas padrão são editáveis neste modo. Antes da comercialização, esta área deverá receber autenticação de proprietário e permissões de produção.</div>
        <button class="editor-entry-button" data-go="editor"><span class="editor-entry-icon">✦</span><span><b>ABRIR EDITOR VISUAL</b><small>Personalize temas, organize widgets, imagens, menus e pop-ups</small></span><strong>↗</strong></button>
        <div class="dev-grid">
          <article class="pivi-panel dev-card">
            <span class="eyebrow">EXPORTAÇÃO PARA ASSISTÊNCIA</span><h2>Pacote para continuar o desenvolvimento</h2>
            <p>Gera um JSON com versão, configurações, tema, módulos, protocolo BLE e estados de implementação. Não inclui senhas ou chaves privadas.</p>
            <button class="primary-button" id="exportSupport">GERAR PACOTE PARA ENVIAR AO CHATGPT</button>
            <button class="secondary-button dev-wide-button" id="exportBackup">BAIXAR BACKUP DE CONFIGURAÇÃO</button>
            <label class="secondary-button dev-import-label" for="importBackupFile">IMPORTAR BACKUP JSON</label><input id="importBackupFile" type="file" accept="application/json,.json" hidden />
          </article>
          <article class="pivi-panel dev-card">
            <span class="eyebrow">ARQUITETURA ATUAL</span><h2>Estado do ecossistema</h2>
            <div class="dev-stat-row"><span>Núcleo web</span><b>Organizado</b></div>
            <div class="dev-stat-row"><span>BLE iluminação legado</span><b class="dev-good">Compatibilidade preservada</b></div>
            <div class="dev-stat-row"><span>Editor visual</span><b class="dev-good">Primeira versão disponível</b></div>
            <div class="dev-stat-row"><span>OTA Wi-Fi / BLE</span><b class="dev-pending">Ainda não implementado</b></div>
            <div class="dev-stat-row"><span>APK Android / launcher</span><b class="dev-pending">Ainda não implementado</b></div>
          </article>
        </div>
        <div class="dev-grid">
          <article class="pivi-panel dev-card dev-wide">
            <div class="dev-section-heading"><div><span class="eyebrow">CATÁLOGO DE HARDWARE</span><h2>Módulos reconhecidos e modelos</h2></div><span class="count-label" id="moduleCount">—</span></div>
            <div id="moduleList" class="dev-module-list"></div>
          </article>
          <article class="pivi-panel dev-card dev-wide led-mapping-card">
            <div class="dev-section-heading"><div><span class="eyebrow">ILUMINAÇÃO • HARDWARE</span><h2>Mapeamento físico dos LEDs</h2><p>Identifique cada pixel, associe a área real de instalação e organize a sequência usada pelas cenas e efeitos.</p></div><span class="count-label" id="ledFirmwareBadge">FIRMWARE LEGADO</span></div>
            <div class="led-map-layout">
              <div class="led-map-stage" id="ledMapStage">
                ${ledSchematicMarkup('developer')}
                <div class="led-map-stage-label"><span>MAPEAMENTO TÉCNICO • SEM FOTOGRAFIA</span><small>ARRASTE OS PONTOS PELO DIAGRAMA</small></div>
              </div>
              <div class="led-map-side">
                <div class="led-map-list-head"><b>Pixels físicos</b><small>ORDEM ELÉTRICA FIXA • GPIO 12</small></div>
                <div class="led-map-list" id="ledMapList"></div>
                <div class="led-map-editor" id="ledMapEditor"></div>
              </div>
            </div>
            <div class="led-tester-panel">
              <div class="led-tester-head"><div><b>Scanner e identificador de LEDs</b><small>O ESP32 pisca um pixel por vez. Você confirma em qual parte do carro ele está instalado.</small></div><div class="led-tester-actions"><button class="secondary-button" id="verifyLedFirmware" type="button">VERIFICAR FIRMWARE</button><button class="secondary-button" id="startLedSequence" type="button">INICIAR SCANNER</button><button class="secondary-button" id="stopLedTest" type="button" disabled>PARAR</button></div></div>
              <div class="led-tester-list" id="ledTesterList"></div>
              <div class="led-scan-wizard" id="ledScanWizard" hidden>
                <div class="led-scan-wizard-copy"><span class="eyebrow">IDENTIFICAÇÃO FÍSICA</span><b id="ledScanTitle">LED 1 piscou</b><small>Observe o ponto que acendeu no veículo e selecione a localização correta abaixo.</small></div>
                <label class="led-scan-field"><span>Nome que aparecerá no aplicativo</span><input class="text-field" id="ledScanName" maxlength="32" placeholder="Ex.: Fita da porta motorista" /></label>
                <label class="led-scan-field"><span>Onde este LED está instalado?</span><select class="text-field" id="ledScanArea">${LED_AREAS.map((area) => `<option value="${area.id}">${escapeHtml(area.label)}</option>`).join('')}</select></label>
                <div class="led-scan-wizard-actions"><button class="secondary-button" id="cancelLedScanStep" type="button">CANCELAR SCANNER</button><button class="primary-button" id="confirmLedScanMapping" type="button">SALVAR E TESTAR PRÓXIMO</button></div>
              </div>
              <p class="small-note" id="ledTesterStatus">Conecte o Voyage Core e verifique o firmware antes de iniciar o scanner. O ESP32 piscará o LED físico 1, depois 2, até o 5; você associa cada um à área correta.</p>
            </div>
            <div class="led-map-save-row"><span>Cada LED é um pixel físico da cadeia. Você pode renomear, reatribuir e posicionar os pontos; as alterações ficam no backup do desenvolvedor.</span><button class="primary-button" id="saveLedMap" type="button">SALVAR MAPEAMENTO</button></div>
          </article>

          <article class="pivi-panel dev-card dev-wide">
            <div class="dev-section-heading"><div><span class="eyebrow">MODELO DE MÓDULO</span><h2>Configuração de cinco relés</h2></div><span class="count-label">RASCUNHO LOCAL</span></div>
            <p>Defina nomes e comportamentos para um futuro módulo. Estas opções ficam salvas no navegador, mas ainda não são enviadas ao ESP32 nem acionam relés físicos.</p>
            <div id="relayEditor" class="relay-editor"></div>
            <button class="primary-button" id="saveRelayConfig">SALVAR MODELO DE RELÉS</button>
          </article>
          <article class="pivi-panel dev-card">
            <span class="eyebrow">REGRAS DO VEÍCULO</span><h2>Automações em preparação</h2>
            <p>Crie rascunhos das regras que futuramente serão enviadas ao Voyage Core.</p>
            <button class="secondary-button dev-wide-button" id="addAutomation">CRIAR RASCUNHO: PORTA → LUZ</button>
            <div id="automationList" class="dev-list"></div>
          </article>
          <article class="pivi-panel dev-card">
            <span class="eyebrow">BIBLIOTECA LOCAL</span><h2>Imagens, sons e modelos 3D</h2>
            <p>Arquivos adicionados aqui ficam neste navegador/dispositivo (IndexedDB). Eles não são enviados ao GitHub nem sincronizados automaticamente.</p>
            <label class="primary-button dev-import-label" for="assetUpload">ADICIONAR ARQUIVOS</label>
            <input id="assetUpload" type="file" accept="image/*,audio/*,model/gltf-binary,.glb,.gltf,.bin,.mp3,.wav,.ogg" multiple hidden />
            <div id="assetList" class="dev-list"></div>
          </article>
          <article class="pivi-panel dev-card dev-wide">
            <span class="eyebrow">BIBLIOTECA DE INTERFACES</span><h2>Temas separados do núcleo</h2>
            <div id="themeList" class="dev-theme-list"></div>
            <p class="small-note">Nesta entrega, Land Rover continua sendo o único tema visual funcional. BMW e Personalizado já têm pastas e manifestos iniciais, mas ainda não possuem layouts próprios.</p>
          </article>
        </div>
      </section>

      ${createEditorMarkup()}

      <section class="view" id="view-settings">
        <div class="page-title-row"><div><div class="eyebrow">SYSTEM SETTINGS</div><h1>Configurações</h1><p>Conexões e preferências do Voyage Ambient.</p></div></div>
        <article class="pivi-panel settings-panel">
          <div class="settings-row"><div><b>Controlador de iluminação</b><small>ESP32-S3 • Bluetooth Low Energy • Nome: Voyage Ambient</small></div><button class="primary-button compact" id="connectButton">CONECTAR ESP32</button></div>
          <div class="settings-row"><div><b>Estado da conexão</b><small id="settingsConnection">Nenhum controlador conectado</small></div><button class="secondary-button" id="disconnectButton" disabled>DESCONECTAR</button></div>
          <div class="settings-row"><div><b>Aplicativo de câmera</b><small id="savedCameraPackage">Identificador ainda não configurado</small></div><button class="secondary-button" data-go="camera">CONFIGURAR</button></div>
          <div class="settings-row"><div><b>Estilo visual</b><small>Land Rover • Pivi inspired</small></div><button class="secondary-button" data-go="modes">ALTERAR ESTILO</button></div>
          <div class="settings-row"><div><b>Ferramentas do proprietário</b><small>Editor visual, módulos, backups e exportação</small></div><button class="secondary-button" data-go="developer">ABRIR DESENVOLVEDOR</button></div>
          <div class="settings-row"><div><b>Versão</b><small>Voyage Ambient • núcleo modular • v0.4.0</small></div><span class="version-mark">0.4</span></div>
        </article>
        <p class="small-note settings-footnote">A conexão BLE via navegador requer suporte a Web Bluetooth e HTTPS. Algumas multimídias Android exigem uma versão APK com Bluetooth nativo.</p>
      </section>
    </main>

    <footer class="bottom-status"><span>VOYAGE AMBIENT EXPERIENCE</span><span class="footer-separator"></span><span>LAND ROVER DESIGN MODE</span><span class="footer-spacer"></span><span id="footerConnection">CONTROLADOR NÃO CONECTADO</span></footer>
  </div>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>
`;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function enableHorizontalDrag(element) {
  if (!element || element.dataset.dragScrollReady === 'true') return;
  element.dataset.dragScrollReady = 'true';
  let startX = 0;
  let startScroll = 0;
  let moved = false;
  element.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    startX = event.clientX;
    startScroll = element.scrollLeft;
    moved = false;
  });
  element.addEventListener('pointermove', (event) => {
    if (!event.buttons && event.pointerType === 'mouse') return;
    const delta = event.clientX - startX;
    if (Math.abs(delta) > 6) {
      moved = true;
      element.classList.add('is-dragging');
      element.scrollLeft = startScroll - delta;
      event.preventDefault();
    }
  });
  const finish = () => {
    if (moved) {
      element.dataset.draggedAt = String(Date.now());
      element.classList.remove('is-dragging');
    }
    moved = false;
  };
  element.addEventListener('pointerup', finish);
  element.addEventListener('pointercancel', finish);
  element.addEventListener('click', (event) => {
    const draggedAt = Number(element.dataset.draggedAt || 0);
    if (draggedAt && Date.now() - draggedAt < 350) {
      event.preventDefault();
      event.stopPropagation();
      element.dataset.draggedAt = '0';
    }
  }, true);
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('visible'), 3400);
}

function playConnectionSequence() {
  const shell = $('.pivi-shell');
  if (!shell) return;
  shell.classList.remove('voyage-connection-sweep');
  // Reflow reinicia a animação sem alterar o estado de iluminação salvo.
  void shell.offsetWidth;
  shell.classList.add('voyage-connection-sweep');
  shell.dataset.connectionSequence = 'active';
  const homeLabel = $('#homeConnectionLabel');
  const previousLabel = homeLabel?.textContent || '';
  if (homeLabel) homeLabel.textContent = 'SEQUÊNCIA DE CONEXÃO';
  const markers = $$('#ambientCabinLedMarkers .ambient-live-led');
  markers.forEach((marker, index) => {
    marker.classList.remove('connection-flash');
    marker.style.setProperty('--connection-delay', `${index * 160}ms`);
    void marker.offsetWidth;
    marker.classList.add('connection-flash');
  });
  window.setTimeout(() => {
    shell.classList.remove('voyage-connection-sweep');
    delete shell.dataset.connectionSequence;
    if (homeLabel) homeLabel.textContent = state.connected ? 'VOYAGE CORE CONECTADO' : previousLabel;
    markers.forEach((marker) => marker.classList.remove('connection-flash'));
  }, 1900);
}

bleClient = new VoyageBleClient({
  onConnectionChange: (connected) => {
    state.connected = connected;
    if (connected) playConnectionSequence();
    if (!connected) { state.firmwareFeatures = []; state.firmwareVersion = 'Não identificado'; ledTestSequenceAbort = false; ledScanActive = false; ledScanReadyIndex = null; if ($('#ledScanWizard')) $('#ledScanWizard').hidden = true; }
    render();
    updateLedFirmwareStatus();
    if (!connected) toast('Voyage Core desconectado.');
  },
  onMessage: async (message) => {
    const firmwareInfo = parseFirmwareInfo(message);
    if (firmwareInfo) {
      state.firmwareVersion = firmwareInfo.version;
      state.firmwareLedCount = firmwareInfo.ledCount;
      state.firmwareFeatures = firmwareInfo.features;
      if (!state.firmwareFeatures.includes('EFFECTS') && ['PULSE', 'WAVE', 'CHASE', 'CASCADE', 'TWINKLE'].includes(state.effect)) {
        state.effect = 'SOLID';
        saveState();
        toast('Este firmware não suporta os efeitos avançados. O modo Estático foi selecionado.');
      }
      updateLedFirmwareStatus();
      await sendCurrentState();
      toast(`Controlador identificado: firmware ${state.firmwareVersion}.`);
      return;
    }
    if (message.startsWith('SCAN_STARTED=')) {
      ledScanActive = true; ledScanReadyIndex = null;
      if ($('#ledScanWizard')) $('#ledScanWizard').hidden = true;
      if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = `Scanner iniciado: ${message.split('=')[1]} pixels disponíveis. Observe a sequência física.`;
      updateLedFirmwareStatus();
      return;
    }
    if (message.startsWith('SCAN_LED=')) {
      const index = Number(message.split('=')[1]);
      if (Number.isInteger(index) && index >= 1 && index <= state.ledMap.length) {
        selectedLedIndex = index;
        if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = `O ESP32 está piscando o LED ${index}. Identifique a posição física.`;
        renderLedMapping();
      }
      return;
    }
    if (message.startsWith('SCAN_READY=')) {
      const index = Number(message.split('=')[1]);
      if (Number.isInteger(index) && index >= 1 && index <= state.ledMap.length) showLedScanWizard(index);
      return;
    }
    if (message.startsWith('SCAN_DONE=')) {
      ledScanActive = false; ledScanReadyIndex = null;
      if ($('#ledScanWizard')) $('#ledScanWizard').hidden = true;
      if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = 'Mapeamento concluído. Os nomes e as áreas foram salvos neste aplicativo.';
      updateLedFirmwareStatus();
      toast('Scanner concluído. Mapeamento dos cinco LEDs salvo.');
      return;
    }
    if (message === 'SCAN_STOPPED' || message === 'SCAN_TIMEOUT') {
      ledScanActive = false; ledScanReadyIndex = null;
      if ($('#ledScanWizard')) $('#ledScanWizard').hidden = true;
      if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = message === 'SCAN_TIMEOUT' ? 'Scanner encerrado por inatividade.' : 'Scanner interrompido.';
      updateLedFirmwareStatus();
      return;
    }
    if (message.startsWith('LED_TEST_STARTED=')) {
      if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = `Testando LED ${message.split('=')[1]}… observe qual ponto acendeu.`;
      return;
    }
    if (message.startsWith('LED_TEST_DONE=')) {
      if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = `Teste do LED ${message.split('=')[1]} concluído.`;
      return;
    }
    if (message.startsWith('LC_OK=')) return;
    if (message === 'CONNECTED' || message === 'PONG') return;
    toast(`ESP32: ${message}`);
  },
});

function hexToRgb(hex) {
  const normalized = hex.replace('#', '');
  return [0, 2, 4].map((index) => parseInt(normalized.slice(index, index + 2), 16));
}

function saveState() {
  const result = updateConfig(appConfig, {
    lighting: {
      powered: state.powered, color: state.color, brightness: state.brightness,
      effect: state.effect, speed: state.speed, profile: state.profile, sceneId: state.sceneId, zones: { ...state.zones }, areaColors: { ...state.areaColors }, ledMap: normalizeLedMap(state.ledMap),
    },
    camera: { frontPackage: state.cameraPackage },
  });
  appConfig = result.config;
  if (!result.ok) toast('Não foi possível salvar as preferências neste navegador.');
}

function colorName(color) {
  return PALETTE.find((item) => item.color.toLowerCase() === color.toLowerCase())?.name || 'Personalizada';
}

function render() {
  const color = state.color;
  document.documentElement.style.setProperty('--ambient', color);
  document.documentElement.style.setProperty('--ambient-soft', `${color}44`);
  document.documentElement.style.setProperty('--front-zone', state.zones.front);
  document.documentElement.style.setProperty('--rear-zone', state.zones.rear);
  if ($('#homeMood')) $('#homeMood').textContent = `${state.profile} • ${colorName(color).toUpperCase()}`;
  if ($('#heroGreetingTime')) $('#heroGreetingTime').textContent = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date());
  if ($('#homeConnectionLabel')) $('#homeConnectionLabel').textContent = state.connected ? 'VOYAGE CORE CONECTADO' : 'CONTROLADOR PRONTO';
  if ($('#homeControllerState')) $('#homeControllerState').textContent = state.connected ? `VOYAGE CORE • ${state.firmwareVersion}` : 'VOYAGE CORE • AGUARDANDO CONEXÃO';
  if ($('#frontZoneColor')) $('#frontZoneColor').value = state.zones.front;
  if ($('#rearZoneColor')) $('#rearZoneColor').value = state.zones.rear;
  if ($('#frontZoneHex')) $('#frontZoneHex').textContent = state.zones.front.toUpperCase();
  if ($('#rearZoneHex')) $('#rearZoneHex').textContent = state.zones.rear.toUpperCase();
  if ($('#frontZoneSwatch')) $('#frontZoneSwatch').style.background = state.zones.front;
  if ($('#rearZoneSwatch')) $('#rearZoneSwatch').style.background = state.zones.rear;
  if ($('#zoneFirmwareNote')) {
    $('#zoneFirmwareNote').dataset.linked = state.zones.linked ? 'true' : 'false';
    $('#zoneFirmwareNote').textContent = state.firmwareFeatures.includes('LED_COLOR')
      ? `Voyage Core ${state.firmwareVersion}: cores individuais por pixel ativas. Cada área usa os LEDs associados no mapeamento.`
      : 'As cores e posições ficam salvas no aplicativo. Para aplicar cores individuais e mapear os pixels, conecte um Voyage Core com suporte a LED_COLOR e LED_SCAN.';
  }
  if ($('#effectSupportNote')) $('#effectSupportNote').textContent = state.connected && state.firmwareFeatures.includes('LED_COLOR') ? '14 efeitos com cadência suave. As sequências inteligentes respeitam a posição e as áreas definidas no Mapeamento.' : '14 efeitos disponíveis. As sequências por pixel exigem controlador conectado com LED_COLOR e LEDs mapeados. Use o controle de velocidade para ajustar o ritmo.';
  if ($('#ledAreaColorGrid') && document.activeElement?.dataset?.areaColor === undefined) renderLedAreaControls();
  if ($('#homeBrightness')) $('#homeBrightness').textContent = `${state.brightness}%`;
  if ($('#homePowerText')) $('#homePowerText').textContent = state.powered ? 'ILUMINAÇÃO PRONTA' : 'SISTEMA DESLIGADO';
  if ($('#homeColorDot')) $('#homeColorDot').style.background = color;
  if ($('#homeGlow')) $('#homeGlow').style.background = `radial-gradient(ellipse, ${color}88 0%, ${color}00 70%)`;
  $('#brightness').value = String(state.brightness);
  $('#brightnessValue').textContent = `${state.brightness}%`;
  $('#speed').value = String(state.speed);
  $('#speedValue').textContent = `${state.speed}%`;
  $('#colorPicker').value = color;
  $('#sceneDot').style.background = color;
  $('#sceneName').textContent = state.profile;
  $('#selectedColorChip').style.background = color;
  $('#selectedColorName').textContent = colorName(color);
  $('#selectedHex').textContent = color.toUpperCase();
  if ($('#ambientColorName')) $('#ambientColorName').textContent = colorName(color);
  if ($('#ambientColorHex')) $('#ambientColorHex').textContent = color.toUpperCase();
  if ($('#ambientColorPreview')) $('#ambientColorPreview').style.setProperty('--preview-color', color);
  if ($('#ambientColorCore')) $('#ambientColorCore').style.background = color;
  if ($('#ambientSummaryColor')) $('#ambientSummaryColor').textContent = colorName(color).toUpperCase();
  if ($('#ambientSummaryHex')) $('#ambientSummaryHex').textContent = color.toUpperCase();
  if ($('#ambientBottomText')) $('#ambientBottomText').textContent = state.powered ? 'ILUMINAÇÃO ATIVA' : 'ILUMINAÇÃO DESLIGADA';
  if ($('#ambientBottomStatus')) $('#ambientBottomStatus').classList.toggle('off', !state.powered);
  const activeMood = MOODS.find((mood) => mood.name === state.profile);
  $$('.ambient-theme-card').forEach((button) => button.classList.toggle('active', button.dataset.mood === activeMood?.id));
  $('#lightingPower').classList.toggle('on', state.powered);
  $('#lightingState').textContent = state.powered ? 'ILUMINAÇÃO ATIVA' : 'ILUMINAÇÃO DESLIGADA';
  $('#lightingStatusDot').classList.toggle('off', !state.powered);
  $('#connectionPill').classList.toggle('connected', state.connected);
  $('#connectionText').textContent = state.connected ? 'ESP32 CONECTADO' : 'ESP32 DESCONECTADO';
  $('#settingsConnection').textContent = state.connected ? 'Conectado e pronto para receber comandos' : 'Nenhum controlador conectado';
  $('#connectButton').textContent = state.connected ? 'CONECTADO' : 'CONECTAR ESP32';
  $('#connectButton').disabled = state.connected;
  $('#disconnectButton').disabled = !state.connected;
  $('#footerConnection').textContent = state.connected ? 'CONTROLADOR CONECTADO' : 'CONTROLADOR NÃO CONECTADO';
  $('#savedCameraPackage').textContent = state.cameraPackage || 'Identificador ainda não configurado';
  $('#cameraPackage').value = state.cameraPackage;
  $$$('[data-effect]').forEach((button) => button.classList.toggle('active', button.dataset.effect === state.effect));
  $$('.color-choice').forEach((button) => button.classList.toggle('selected', button.dataset.color.toLowerCase() === color.toLowerCase()));
  renderLedLightingMarkers();
  renderLightingVisuals();
}

const lightingMappingMount = $('#lightingMappingMount');
const ledMappingCard = $('.led-mapping-card');
if (lightingMappingMount && ledMappingCard) {
  ledMappingCard.classList.remove('dev-card', 'dev-wide');
  ledMappingCard.classList.add('lighting-mapping-card');
  const mapHeading = ledMappingCard.querySelector('.dev-section-heading h2');
  if (mapHeading) mapHeading.textContent = 'Identificação física dos LEDs';
  lightingMappingMount.append(ledMappingCard);
}

function setLightingTab(tab) {
  const safeTab = ['ambiente', 'cor', 'zonas', 'efeitos', 'mapeamento'].includes(tab) ? tab : 'ambiente';
  $$$('[data-light-tab]').forEach((button) => {
    const active = button.dataset.lightTab === safeTab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $$$('[data-light-panel]').forEach((panel) => {
    const active = panel.dataset.lightPanel === safeTab;
    panel.classList.toggle('active', active);
    panel.hidden = !active;
  });
}

function setView(view) {
  $$('.view').forEach((section) => section.classList.toggle('active', section.id === `view-${view}`));
  $('.main-content')?.classList.toggle('home-active', view === 'home');
  $$('.rail-button').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
  if (view === 'camera') $('#cameraPackage').value = state.cameraPackage;
  if (view === 'developer') refreshDeveloperView();
  if (view === 'editor') openVisualEditor();
}

function sendCommand(command) {
  if (!bleClient?.connected || !state.connected) return Promise.resolve(false);
  return bleClient.send(command).catch((error) => {
    toast(`Falha ao enviar comando: ${error.message}`);
    return false;
  });
}

async function sendCurrentState({ startEffects = true } = {}) {
  const [r, g, b] = hexToRgb(state.color);
  await sendCommand(`POWER=${state.powered ? 1 : 0}`);
  await sendCommand(`COLOR=${r},${g},${b}`);
  await sendCommand(`BRIGHTNESS=${state.brightness}`);
  const advancedEffect = ['PULSE', 'WAVE', 'CHASE', 'CASCADE', 'TWINKLE'].includes(state.effect);
  const softwareEffect = SOFTWARE_EFFECTS.includes(state.effect);
  await sendCommand(`EFFECT=${softwareEffect || (advancedEffect && !state.firmwareFeatures.includes('EFFECTS')) ? 'SOLID' : state.effect}`);
  await sendCommand(`SPEED=${state.speed}`);
  if (state.firmwareFeatures.includes('LED_COLOR')) {
    for (const item of normalizeLedMap(state.ledMap).filter((led) => led.area !== 'unassigned')) await sendCommand(makeLedColorCommand(item.index, item.color));
  }
  if (startEffects && SOFTWARE_EFFECTS.includes(state.effect)) startSoftwareEffect(state.effect);
}

async function setColor(color, name = colorName(color)) {
  const nextColor = color.toLowerCase();
  const changed = nextColor !== state.color;
  if (changed) {
    stopSoftwareEffect();
    state.effect = 'SOLID';
    state.sceneId = 'custom';
    state.profile = 'PERSONALIZADO';
  }
  state.color = nextColor;
  state.profile = 'PERSONALIZADO';
  state.sceneId = 'custom';
  state.zones = { ...state.zones, front: state.color, rear: state.color, linked: true };
  state.areaColors = Object.fromEntries(LED_AREAS.map((area) => [area.id, state.color]));
  state.ledMap = normalizeLedMap(state.ledMap).map((item) => ({ ...item, color: state.color }));
  saveState(); render();
  if (changed) await sendCommand('EFFECT=SOLID');
  const [r, g, b] = hexToRgb(state.color);
  // COLOR define a cor final no controlador; não despejar LC por pixel a cada ajuste do seletor.
  await sendCommand(`COLOR=${r},${g},${b}`);
}

function setZoneColor(zone, color) {
  if (!['front', 'rear'].includes(zone)) return;
  state.zones = { ...state.zones, [zone]: color.toLowerCase(), linked: false };
  for (const area of LED_AREAS.filter((item) => item.group === zone)) state.areaColors[area.id] = color.toLowerCase();
  state.ledMap = normalizeLedMap(state.ledMap).map((item) => item.zone === zone ? { ...item, color: color.toLowerCase() } : item);
  document.documentElement.style.setProperty(zone === 'front' ? '--front-zone' : '--rear-zone', color.toLowerCase());
  saveState();
  syncZoneControlsFromMap(zone);
  renderLedAreaControls();
  renderLedLightingMarkers();
  renderLightingVisuals();
  const capable = state.connected && state.firmwareFeatures.includes('LED_COLOR');
  if (capable) {
    state.ledMap.filter((item) => item.zone === zone).forEach((item) => sendCommand(makeLedColorCommand(item.index, item.color)));
    toast(`Cor ${color.toUpperCase()} aplicada aos ${state.ledMap.filter((item) => item.zone === zone).length} pixel(is) da zona ${zone === 'front' ? 'dianteira' : 'traseira'}.`);
  } else {
    toast('Cor salva no aplicativo. Conecte um controlador que anuncie suporte a LED_COLOR para aplicar por pixel.');
  }
}

function stopSoftwareEffect() {
  softwareEffectToken += 1;
  if (softwareEffectTimer) clearInterval(softwareEffectTimer);
  softwareEffectTimer = null;
  softwareEffectBusy = false;
}

function orderedMappedLeds() {
  return normalizeLedMap(state.ledMap).filter((led) => led.area !== 'unassigned').sort((a, b) => {
    return a.y - b.y || a.x - b.x || a.index - b.index;
  });
}

function mixHex(from, to, amount) {
  const a = hexToRgb(from); const b = hexToRgb(to);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, '0')).join('');
}

function startSoftwareEffect(effect) {
  stopSoftwareEffect();
  const token = softwareEffectToken;
  const leds = orderedMappedLeds();
  if (!state.connected || !state.powered || !state.firmwareFeatures.includes('LED_COLOR')) return;
  if (leds.length < 2) { toast('Mapeie pelo menos dois LEDs para executar este efeito.'); return; }
  let frame = 0;
  const tick = async () => {
    if (token !== softwareEffectToken || softwareEffectBusy) return;
    softwareEffectBusy = true;
    try {
      const count = leds.length;
      const bright = mixHex(state.color, '#FFFFFF', .3);
      for (let i = 0; i < count; i += 1) {
        const led = leds[i];
        const zoneOrder = [...new Set(leds.map((item) => item.zone))];
        let active = false; let color = state.color;
        if (effect === 'FRONT_BACK') active = i === frame % count;
        else if (effect === 'BACK_FRONT') active = i === count - 1 - (frame % count);
        else if (effect === 'ALTERNATE') active = (i + frame) % 2 === 0;
        else if (effect === 'METEOR') active = i === frame % count || i === (frame - 1 + count) % count;
        else if (effect === 'CROSS_ZONE') { active = led.zone === zoneOrder[frame % zoneOrder.length]; color = active ? bright : mixHex(state.color, '#000000', .68); }
        else if (effect === 'COLOR_FLOW') color = ['#19C8FF', '#9B63FF', '#FF477E', '#FFB347'][(i + frame) % 4];
        if (effect !== 'COLOR_FLOW' && effect !== 'CROSS_ZONE') color = active ? bright : mixHex(state.color, '#000000', .88);
        if (token !== softwareEffectToken) break;
        await sendCommand(makeLedColorCommand(led.index, color));
      }
      frame += 1;
    } finally { softwareEffectBusy = false; }
  };
  tick();
  const intervalMs = Math.max(2000, 6200 - state.speed * 42);
  softwareEffectTimer = setInterval(tick, intervalMs);
}
function applyEffect(effect) {
  const software = SOFTWARE_EFFECTS.includes(effect);
  const advanced = ['PULSE', 'WAVE', 'CHASE', 'CASCADE', 'TWINKLE'].includes(effect);
  if (advanced && state.connected && !state.firmwareFeatures.includes('EFFECTS')) { toast('O controlador conectado não anunciou suporte a efeitos nativos avançados.'); return; }
  stopSoftwareEffect();
  state.effect = effect;
  if (effect === 'SOLID' || effect === 'BREATHE' || effect === 'COLOR_FLOW' || SOFTWARE_EFFECTS.includes(effect)) {
    if (state.profile !== 'PERSONALIZADO') { state.profile = 'PERSONALIZADO'; state.sceneId = 'custom'; }
  }
  saveState(); render();
  if (software) { sendCommand('EFFECT=SOLID'); startSoftwareEffect(effect); }
  else {
    if (state.connected && state.firmwareFeatures.includes('LED_COLOR')) normalizeLedMap(state.ledMap).filter((led) => led.area !== 'unassigned').forEach((led) => sendCommand(makeLedColorCommand(led.index, led.color)));
    sendCommand(`EFFECT=${effect}`);
  }
  const labels = { SOLID:'Estático', BREATHE:'Respiração', PULSE:'Pulso', WAVE:'Onda', CHASE:'Cometa', CASCADE:'Cascata', TWINKLE:'Cintilante', RAINBOW:'Arco-íris', FRONT_BACK:'Frente para trás', BACK_FRONT:'Trás para frente', ALTERNATE:'Alternado', METEOR:'Meteor', CROSS_ZONE:'Ondas por zona', COLOR_FLOW:'Fluxo de cores' };
  toast(`Efeito ${labels[effect] || effect} selecionado.`);
}

function setPower(powered) {
  state.powered = powered;
  if (!powered) stopSoftwareEffect();
  saveState(); render();
  sendCommand(`POWER=${powered ? 1 : 0}`);
  if (powered && SOFTWARE_EFFECTS.includes(state.effect)) startSoftwareEffect(state.effect);
}

async function applyMood(moodId) {
  stopSoftwareEffect();
  const mood = MOODS.find((item) => item.id === moodId);
  if (!mood) return;
  state.color = mood.color;
  state.profile = mood.name;
  state.sceneId = mood.id;
  state.brightness = mood.brightness;
  state.speed = mood.speed ?? 18;
  state.effect = mood.effect;
  state.zones = { ...state.zones, front: mood.frontColor || mood.color, rear: mood.rearColor || mood.color, linked: false };
  state.areaColors = Object.fromEntries(LED_AREAS.map((area) => [area.id, area.group === 'front' ? (mood.frontColor || mood.color) : area.group === 'rear' ? (mood.rearColor || mood.color) : mood.color]));
  state.ledMap = normalizeLedMap(state.ledMap).map((item) => ({
    ...item,
    color: item.area === 'unassigned' ? mood.color : (state.areaColors[item.area] || (item.zone === 'front' ? (mood.frontColor || mood.color) : item.zone === 'rear' ? (mood.rearColor || mood.color) : mood.color)),
  }));
  saveState(); render();
  renderLedAreaControls();
  renderLedMapping();
  $$$('[data-mood]').forEach((button) => button.classList.toggle('active', button.dataset.mood === moodId));
  if (moodId === 'travel') {
    state.effect = 'SOLID';
    await sendCurrentState({ startEffects: false });
    await playTravelIntro();
  } else {
    await sendCurrentState({ startEffects: false });
    if (['sport', 'moonlight', 'country', 'flora'].includes(moodId)) await playStaticSceneEntry(moodId);
  }
  toast(`Cena ${mood.name} aplicada.`);
}

async function playStaticSceneEntry(sceneId) {
  const hero = $('#ambientCabinLedMarkers');
  if (hero) {
    hero.classList.remove('scene-entry-flash');
    void hero.offsetWidth;
    hero.dataset.sceneEntry = sceneId;
    hero.classList.add('scene-entry-flash');
    setTimeout(() => hero.classList.remove('scene-entry-flash'), 1050);
  }
  if (!state.connected || !state.powered || !state.firmwareFeatures.includes('LED_COLOR')) return;
  const mapped = orderedMappedLeds();
  const front = mapped.filter((led) => getLedArea(led.area).group === 'front');
  const rear = mapped.filter((led) => getLedArea(led.area).group === 'rear');
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (const led of mapped) await sendCommand(makeLedColorCommand(led.index, mixHex(led.color, '#000000', .78)));
  await pause(100);
  for (const led of [...front, ...rear]) {
    await sendCommand(makeLedColorCommand(led.index, led.color));
    await pause(85);
  }
}

async function playTravelIntro() {
  if (!state.connected || !state.powered || !state.firmwareFeatures.includes('LED_COLOR')) {
    playStaticSceneEntry('travel');
    return;
  }
  const mapped = orderedMappedLeds();
  const front = mapped.filter((led) => getLedArea(led.area).group === 'front');
  const rear = mapped.filter((led) => getLedArea(led.area).group === 'rear');
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const blue = '#075BFF';
  const dark = '#031F8F';
  for (const led of [...front, ...rear]) await sendCommand(makeLedColorCommand(led.index, dark));
  await pause(140);
  for (const led of front) { await sendCommand(makeLedColorCommand(led.index, blue)); await pause(110); }
  await pause(180);
  for (const led of rear) { await sendCommand(makeLedColorCommand(led.index, blue)); await pause(110); }
  await pause(420);
  for (const led of mapped) await sendCommand(makeLedColorCommand(led.index, led.color));
}

async function playConnectionWelcome() {
  if (!state.connected || !state.powered || !state.firmwareFeatures.includes('LED_COLOR')) return;
  stopSoftwareEffect();
  const mapped = normalizeLedMap(state.ledMap).filter((led) => led.area !== 'unassigned');
  const front = mapped.filter((led) => getLedArea(led.area).group === 'front');
  const rear = mapped.filter((led) => getLedArea(led.area).group === 'rear');
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const warm = '#D8C397';
  for (const group of [front, rear]) {
    if (!group.length) continue;
    for (const led of group) await sendCommand(makeLedColorCommand(led.index, mixHex(led.color, warm, .42)));
    await pause(320);
    for (const led of group) await sendCommand(makeLedColorCommand(led.index, led.color));
    await pause(260);
  }
}

async function connectBluetooth() {
  try {
    toast('Procurando o controlador Voyage Ambient…');
    await bleClient.connect();
    state.connected = true;
    render();
    const info = await bleClient.requestInfo({ timeoutMs: 1100 });
    renderLedMapping();
    updateLedFirmwareStatus();
    if (!info) toast('ESP32 conectado, mas não respondeu ao INFO. Toque em VERIFICAR FIRMWARE para tentar novamente.');
    else {
      await sendCurrentState({ startEffects: false });
      await playConnectionWelcome();
      if (SOFTWARE_EFFECTS.includes(state.effect) && state.powered) startSoftwareEffect(state.effect);
      toast(`ESP32 conectado: Voyage Core ${state.firmwareVersion}. Boas-vindas ativadas.`);
    }
  } catch (error) {
    state.connected = false;
    state.firmwareFeatures = []; state.firmwareVersion = 'Não identificado';
    render();
    updateLedFirmwareStatus();
    if (error.name === 'NotFoundError') toast('Nenhum dispositivo selecionado.');
    else toast(`Não foi possível conectar: ${error.message}`);
  }
}

async function verifyFirmwareInfo({ silent = false } = {}) {
  if (!state.connected) { if (!silent) toast('Conecte o ESP32 antes de verificar o firmware.'); return false; }
  const button = $('#verifyLedFirmware');
  if (button) { button.disabled = true; button.textContent = 'VERIFICANDO…'; }
  if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = 'Consultando a versão e os recursos diretamente no ESP32…';
  try {
    const info = await bleClient.requestInfo({ timeoutMs: 1200 });
    updateLedFirmwareStatus();
    if (!info || !state.firmwareFeatures.length) {
      if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = 'O ESP32 respondeu à conexão, mas não informou suas capacidades. Confira se o firmware Voyage Core está gravado.';
      if (!silent) toast('Não foi possível identificar as capacidades do firmware.');
      return false;
    }
    if (!silent) toast(`Firmware ${state.firmwareVersion} identificado: ${state.firmwareLedCount} LEDs.`);
    return true;
  } catch (error) {
    if (!silent) toast(`Falha ao consultar firmware: ${error.message}`);
    return false;
  } finally {
    if (button) { button.disabled = !state.connected; button.textContent = 'VERIFICAR FIRMWARE'; }
  }
}

function disconnectBluetooth() {
  bleClient?.disconnect();
}

function saveCameraPackage() {
  const packageName = $('#cameraPackage').value.trim();
  if (packageName && !/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(packageName)) {
    toast('O identificador deve ter formato parecido com com.fabricante.camera.'); return;
  }
  state.cameraPackage = packageName; saveState(); render();
  toast(packageName ? 'Identificador da câmera salvo.' : 'Identificador removido.');
}

function launchCameraApp() {
  if (!state.cameraPackage) {
    toast('Ainda falta descobrir o identificador Android do app “Câmera frontal”. O nome exibido não basta para abri-lo por esta página.'); return;
  }
  if (!/Android/i.test(navigator.userAgent)) {
    toast('Este atalho deve ser testado diretamente na multimídia Android.'); return;
  }
  window.location.href = `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${state.cameraPackage};end`;
}


function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>\"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));
}

function refreshDeveloperView() {
  renderModuleList();
  renderRelayEditor();
  renderAutomationList();
  renderThemeList();
  renderAssetList();
  renderLedMapping();
  updateLedFirmwareStatus();
}

function renderModuleList() {
  const container = $('#moduleList');
  if (!container) return;
  container.innerHTML = appConfig.modules.map((module) => `
    <div class="dev-module-row">
      <div><b>${escapeHtml(module.name)}</b><small>${escapeHtml(module.type)} • ${module.installed ? 'registrado como instalado' : 'modelo não instalado'}</small></div>
      <span class="dev-status ${module.installed ? 'is-ready' : 'is-pending'}">${module.installed ? 'ATUAL' : 'MODELO'}</span>
    </div>`).join('');
  $('#moduleCount').textContent = `${appConfig.modules.length} REGISTROS`;
}

function saveLedMapConfig() {
  state.ledMap = normalizeLedMap(state.ledMap);
  saveState();
  return true;
}

function renderLedLightingMarkers() {
  const leds = normalizeLedMap(state.ledMap);
  const container = $('#lightingLedMarkers');
  if (container) {
    container.innerHTML = leds.map((led) => {
      const opacity = state.powered ? (led.opacity / 100) * (state.brightness / 100) : 0.16;
      return `
        <button class="led-zone-marker led-zone-marker-${led.type} ${state.powered ? 'is-powered' : 'is-muted'}" type="button" data-select-led="${led.index}" title="${escapeHtml(led.areaLabel)} • LED ${led.index}" aria-label="Editar ${escapeHtml(led.areaLabel)} — pixel físico LED ${led.index}" style="left:${led.x}%;top:${led.y}%;--led-color:${led.color};--led-opacity:${opacity};--led-index:${led.index};--led-length:${led.length}%;--led-thickness:${led.thickness}px"><span class="led-marker-dot"></span><span class="led-marker-area">${escapeHtml(led.shortLabel || getLedAreaShortLabel(led.area))}</span><small class="led-marker-index">LED ${led.index}</small></button>
      `;
    }).join('');
  }
  const liveLayer = $('#ambientCabinLedMarkers');
  if (liveLayer) {
    liveLayer.dataset.effect = state.effect;
    liveLayer.dataset.powered = state.powered ? 'true' : 'false';
    // A prévia fotográfica usa coordenadas por área lógica; o índice físico permanece fixo na cadeia.
    liveLayer.innerHTML = leds.map((led) => {
      const opacity = state.powered ? (led.opacity / 100) * (state.brightness / 100) : 0.035;
      const preview = getLedScenePreviewPosition(led.area);
      return `
        <button class="ambient-live-led ambient-live-led-${led.type} ${state.powered ? 'is-powered' : 'is-muted'}" type="button" data-select-led="${led.index}" title="${escapeHtml(led.areaLabel)} • LED ${led.index}" aria-label="${escapeHtml(led.areaLabel)} — pixel físico LED ${led.index}" style="left:${preview.x}%;top:${preview.y}%;--led-color:${led.color};--led-opacity:${opacity};--led-index:${led.index};--led-length:${led.length}%;--led-thickness:${led.thickness}px"><span class="ambient-live-led-label">${escapeHtml(led.shortLabel || getLedAreaShortLabel(led.area))}</span><small class="ambient-live-led-index">LED ${led.index}</small></button>
      `;
    }).join('');
  }
  updateSceneCabinImages();
}

function getActiveMoodId() {
  return MOODS.some((mood) => mood.id === state.sceneId) ? state.sceneId : (MOODS.find((mood) => mood.name === state.profile)?.id || 'moonlight');
}

function updateSceneCabinImages() {
  // A fotografia temática pertence somente à prévia de ambiente. O mapa técnico
  // e o editor usam sempre o diagrama SVG neutro, sem LEDs ou imagens de cena.
  const cabinPanel = $('#ambientCabinPanel');
  const mood = MOODS.find((item) => item.id === getActiveMoodId());
  if (cabinPanel) {
    cabinPanel.dataset.effect = state.effect;
    cabinPanel.dataset.powered = state.powered ? 'true' : 'false';
    cabinPanel.dataset.scene = getActiveMoodId();
    if (mood) cabinPanel.style.setProperty('--scene-accent', mood.color);
  }
}

function renderLightingVisuals() {
  updateSceneCabinImages();
  const speed = Math.max(1, Math.min(100, state.speed));
  const animationMs = ['CHASE', 'CASCADE', 'TWINKLE'].includes(state.effect)
    ? Math.round(1200 - ((speed - 1) * (900 / 99)))
    : Math.round(6500 - ((speed - 1) * (5500 / 99)));
  document.documentElement.style.setProperty('--led-animation-duration', `${animationMs}ms`);
  const liveLayer = $('#ambientCabinLedMarkers');
  if (liveLayer) {
    liveLayer.dataset.effect = state.effect;
    liveLayer.dataset.powered = state.powered ? 'true' : 'false';
  }
  const cabinPanel = $('#ambientCabinPanel');
  if (cabinPanel) {
    cabinPanel.classList.toggle('lighting-off', !state.powered);
    cabinPanel.dataset.effect = state.effect;
  }
  // O mapa de localização é técnico: sem pulsação, sem arco-íris e sem simular LEDs ligados.
  ['.led-zone-preview', '#ledMapStage'].forEach((selector) => {
    const stage = $(selector);
    if (stage) {
      stage.classList.remove('lighting-off');
      stage.dataset.effect = 'MAP';
      stage.dataset.powered = 'false';
    }
  });
}

function syncZoneControlsFromMap(zone) {
  const first = state.ledMap.find((item) => item.zone === zone);
  if (!first) return;
  state.zones = { ...state.zones, [zone]: first.color };
  const input = zone === 'front' ? $('#frontZoneColor') : $('#rearZoneColor');
  const hex = zone === 'front' ? $('#frontZoneHex') : $('#rearZoneHex');
  const swatch = zone === 'front' ? $('#frontZoneSwatch') : $('#rearZoneSwatch');
  if (input) input.value = first.color;
  if (hex) hex.textContent = first.color.toUpperCase();
  if (swatch) swatch.style.background = first.color;
  document.documentElement.style.setProperty(zone === 'front' ? '--front-zone' : '--rear-zone', first.color);
}

function renderLedAreaControls() {
  const container = $('#ledAreaColorGrid');
  if (!container) return;
  const assignedAreas = LED_AREAS.filter((area) => area.id !== 'unassigned' && state.ledMap.some((item) => item.area === area.id));
  container.innerHTML = assignedAreas.map((area) => {
    const assigned = state.ledMap.filter((item) => item.area === area.id);
    const color = state.areaColors[area.id] || assigned[0]?.color || state.color;
    return `<label class="led-area-color-card has-led">
      <span class="led-area-color-name">${escapeHtml(area.label)}</span>
      <small>${assigned.map((item) => `LED ${item.index}`).join(' · ')}</small>
      <input type="color" data-area-color="${area.id}" value="${color}" aria-label="Cor de ${escapeHtml(area.label)}" />
    </label>`;
  }).join('') || '<p class="led-area-empty-note">Nenhuma área configurada. Abra Mapeamento, identifique os LEDs e associe cada pixel ao local correto.</p>';
}

function setAreaColor(areaId, color) {
  const area = getLedArea(areaId);
  const safeColor = /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : state.color;
  state.areaColors[area.id] = safeColor;
  state.ledMap = normalizeLedMap(state.ledMap).map((item) => item.area === area.id ? { ...item, color: safeColor } : item);
  state.zones.linked = false;
  saveState();
  renderLedLightingMarkers();
  renderLedMapping();
  renderLightingVisuals();
  const capable = state.connected && state.firmwareFeatures.includes('LED_COLOR');
  if (capable) state.ledMap.filter((item) => item.area === area.id).forEach((item) => sendCommand(makeLedColorCommand(item.index, item.color)));
  const count = state.ledMap.filter((item) => item.area === area.id).length;
  if (!count) toast(`Cor salva para ${area.label}. Associe um LED a essa área no desenvolvedor.`);
  else toast(capable ? `Cor aplicada à área ${area.label} (${count} LED${count > 1 ? 's' : ''}).` : `Cor salva para ${area.label}. Conecte um Voyage Core com suporte a LED_COLOR para aplicar no hardware.`);
}

function renderLedMapping() {
  const leds = normalizeLedMap(state.ledMap);
  const markers = $('#ledMapMarkers');
  const list = $('#ledMapList');
  const editor = $('#ledMapEditor');
  const tester = $('#ledTesterList');
  if (!markers || !list || !editor || !tester) return;
  const selected = leds.find((item) => item.index === selectedLedIndex) || leds[0];
  selectedLedIndex = selected.index;

  markers.innerHTML = leds.map((led) => `
    <button class="led-map-marker led-map-marker-${led.type} ${led.index === selectedLedIndex ? 'selected' : ''}" type="button" data-map-marker="${led.index}" aria-label="${escapeHtml(led.areaLabel)}, pixel físico LED ${led.index}" title="${escapeHtml(led.areaLabel)} • LED ${led.index}" style="left:${led.x}%;top:${led.y}%;--led-color:${led.color};--led-index:${led.index}">
      <span class="led-marker-dot">${led.index}</span>
    </button>
  `).join('');

  list.innerHTML = leds.map((led) => `
    <div class="led-map-list-row ${led.index === selectedLedIndex ? 'selected' : ''}">
      <button class="led-map-select" type="button" data-select-led="${led.index}">
        <i style="--led-color:${led.color}"></i>
        <span><b>${escapeHtml(led.shortLabel || getLedAreaShortLabel(led.area))}</b><small>LED ${led.index} • ${escapeHtml(led.name)}</small></span>
      </button>
      <button class="led-map-test-small" type="button" data-test-led="${led.index}" title="Piscar LED ${led.index}" ${state.firmwareFeatures.includes('LED_TEST') && state.connected ? '' : 'disabled'}>TESTAR</button>
    </div>
  `).join('');

  editor.innerHTML = `
    <div class="led-editor-head"><div><span class="eyebrow">LOCALIZAÇÃO CONFIGURÁVEL</span><b>${escapeHtml(selected.name)}</b><small>${escapeHtml(getLedAreaLabel(selected.area))}</small></div><span class="led-editor-zone">LED ${selected.index}</span></div>
    <div class="led-editor-physical"><span class="led-editor-physical-dot" style="--led-color:${selected.color}"></span><div><b>PIXEL FÍSICO • LED ${selected.index}</b><small>O número segue a ordem elétrica da fita; a localização é editável.</small></div><span class="led-editor-physical-badge">GPIO 12</span></div>
    <label class="led-field"><span>Nome personalizado</span><input class="text-field" maxlength="32" data-led-field="name" value="${escapeHtml(selected.name)}" placeholder="Ex.: Pés do motorista" /></label>
    <div class="led-field-grid">
      <label class="led-field"><span>Localização no veículo</span><select class="text-field" data-led-field="area">${LED_AREAS.map((area) => `<option value="${area.id}" ${selected.area === area.id ? 'selected' : ''}>${escapeHtml(area.label)}</option>`).join('')}</select></label>
      <label class="led-field"><span>Formato do ponto</span><select class="text-field" data-led-field="type"><option value="strip" ${selected.type === 'strip' ? 'selected' : ''}>Fita LED</option><option value="spot" ${selected.type === 'spot' ? 'selected' : ''}>Ponto</option><option value="area" ${selected.type === 'area' ? 'selected' : ''}>Área</option></select></label>
    </div>
    <label class="led-field"><span>Cor deste LED <b id="ledSelectedHex">${selected.color.toUpperCase()}</b></span><input class="led-color-input" type="color" data-led-field="color" value="${selected.color}" /></label>
    <div class="led-field-range"><label for="ledX">Posição horizontal</label><strong>${selected.x}%</strong><input id="ledX" type="range" min="3" max="97" value="${selected.x}" data-led-field="x" /></div>
    <div class="led-field-range"><label for="ledY">Posição vertical</label><strong>${selected.y}%</strong><input id="ledY" type="range" min="4" max="96" value="${selected.y}" data-led-field="y" /></div>
    <div class="led-field-range"><label for="ledLength">Comprimento visual</label><strong>${selected.length}%</strong><input id="ledLength" type="range" min="6" max="70" value="${selected.length}" data-led-field="length" /></div>
    <div class="led-field-range"><label for="ledThickness">Espessura visual</label><strong>${selected.thickness}px</strong><input id="ledThickness" type="range" min="2" max="24" value="${selected.thickness}" data-led-field="thickness" /></div>
    <div class="led-field-range"><label for="ledOpacity">Intensidade da representação</label><strong>${selected.opacity}%</strong><input id="ledOpacity" type="range" min="10" max="100" value="${selected.opacity}" data-led-field="opacity" /></div>
    <p class="led-editor-note">O número LED ${selected.index} identifica a posição física do pixel na fita e não muda ao editar. Você escolhe a área que ele atende. Exemplo: selecione LED 3, atribua “Pés do motorista”, escolha a cor e use TESTAR PIXEL para confirmar.</p>
  `;

  tester.innerHTML = leds.map((led) => `
    <div class="led-test-card ${led.index === selectedLedIndex ? 'selected' : ''}" data-select-led="${led.index}">
      <span class="led-test-index">LED FÍSICO ${led.index}</span><b>${escapeHtml(led.shortLabel || getLedAreaShortLabel(led.area))}</b><small>${escapeHtml(led.name)} • ${escapeHtml(led.areaLabel)}</small>
      <button class="led-test-action" type="button" data-test-led="${led.index}" aria-label="Testar LED ${led.index}">TESTAR PIXEL</button>
    </div>
  `).join('');
  attachLedMarkerDragging();
  updateLedFirmwareStatus();
}

function attachLedMarkerDragging() {
  const stage = $('#ledMapStage');
  if (!stage) return;
  stage.querySelectorAll('[data-map-marker]').forEach((marker) => {
    marker.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      selectedLedIndex = Number(marker.dataset.mapMarker);
      marker.classList.add('dragging');
      marker.setPointerCapture?.(event.pointerId);
      const move = (moveEvent) => {
        const rect = stage.getBoundingClientRect();
        const x = Math.max(3, Math.min(97, Math.round(((moveEvent.clientX - rect.left) / rect.width) * 100)));
        const y = Math.max(4, Math.min(96, Math.round(((moveEvent.clientY - rect.top) / rect.height) * 100)));
        const led = state.ledMap.find((item) => item.index === selectedLedIndex);
        if (!led) return;
        led.x = x; led.y = y;
        marker.style.left = `${x}%`; marker.style.top = `${y}%`;
        const inputX = $('#ledX'); const inputY = $('#ledY');
        if (inputX) inputX.value = String(x);
        if (inputY) inputY.value = String(y);
        const rangeLabels = editorRangeLabels();
        if (rangeLabels.x) rangeLabels.x.textContent = `${x}%`;
        if (rangeLabels.y) rangeLabels.y.textContent = `${y}%`;
      };
      const finish = () => {
        marker.classList.remove('dragging');
        marker.removeEventListener('pointermove', move);
        marker.removeEventListener('pointerup', finish);
        marker.removeEventListener('pointercancel', finish);
        saveLedMapConfig();
        renderLedLightingMarkers();
        renderLedMapping();
      };
      marker.addEventListener('pointermove', move);
      marker.addEventListener('pointerup', finish, { once: true });
      marker.addEventListener('pointercancel', finish, { once: true });
    });
    marker.addEventListener('click', () => { selectedLedIndex = Number(marker.dataset.mapMarker); renderLedMapping(); });
  });
}

function editorRangeLabels() {
  const get = (id) => $(id)?.parentElement?.querySelector('strong');
  return { x: get('#ledX'), y: get('#ledY') };
}

function handleLedMapField(event) {
  const field = event.target.dataset.ledField;
  if (!field) return;
  const led = state.ledMap.find((item) => item.index === selectedLedIndex);
  if (!led) return;
  const previousZone = led.zone;
  const previousArea = getLedArea(led.area);
  const previousName = led.name;
  if (field === 'name' || field === 'area' || field === 'type' || field === 'color') led[field] = event.target.value;
  else led[field] = Number(event.target.value);
  if (field === 'area') {
    const area = getLedArea(led.area);
    const suggestedPosition = getLedAreaPosition(led.area);
    led.zone = area.group;
    led.x = suggestedPosition.x;
    led.y = suggestedPosition.y;
    if (led.area === 'unassigned') led.name = 'LED não mapeado';
    else if (!previousName || previousName === previousArea.label || previousName === previousArea.shortLabel || previousName === 'LED não mapeado') led.name = area.label;
    led.color = state.areaColors[led.area] || led.color;
  }
  state.ledMap = normalizeLedMap(state.ledMap);
  if (field === 'color') {
    state.zones.linked = false;
    // No editor de pixel, a cor é individual. O controle 'Cores por área' é que aplica em grupo.
    if (led.zone === 'front' || led.zone === 'rear') syncZoneControlsFromMap(led.zone);
  }
  if (field === 'area') {
    if (previousZone === 'front' || previousZone === 'rear') syncZoneControlsFromMap(previousZone);
    if (led.zone === 'front' || led.zone === 'rear') syncZoneControlsFromMap(led.zone);
  }
  saveLedMapConfig();
  renderLedLightingMarkers();
  renderLightingVisuals();
  const currentLed = state.ledMap.find((item) => item.index === selectedLedIndex) || led;
  $$('#ledMapMarkers [data-map-marker]').forEach((marker) => {
    const item = state.ledMap.find((entry) => entry.index === Number(marker.dataset.mapMarker));
    if (!item) return;
    marker.style.left = `${item.x}%`;
    marker.style.top = `${item.y}%`;
    marker.style.setProperty('--led-color', item.color);
    marker.setAttribute('title', `${item.areaLabel} • LED ${item.index}`);
    marker.setAttribute('aria-label', `Selecionar ${item.areaLabel} — LED ${item.index}`);
    const areaLabel = marker.querySelector('.led-marker-area');
    const indexLabel = marker.querySelector('.led-marker-index');
    if (areaLabel) areaLabel.textContent = item.shortLabel || getLedAreaShortLabel(item.area);
    if (indexLabel) indexLabel.textContent = `LED ${item.index}`;
    marker.classList.toggle('selected', item.index === selectedLedIndex);
    marker.classList.toggle('led-map-marker-strip', item.type === 'strip');
    marker.classList.toggle('led-map-marker-spot', item.type === 'spot');
    marker.classList.toggle('led-map-marker-area', item.type === 'area');
  });
  $$('#ledMapList .led-map-select').forEach((button) => {
    const item = state.ledMap.find((entry) => entry.index === Number(button.dataset.selectLed));
    const swatch = button.querySelector('i');
    const label = button.querySelector('small');
    const title = button.querySelector('b');
    if (item && swatch) swatch.style.setProperty('--led-color', item.color);
    if (item && title) title.textContent = item.shortLabel || getLedAreaShortLabel(item.area);
    if (item && label) label.textContent = `LED ${item.index} • ${item.name}`;
  });
  $$('#ledTesterList [data-select-led]').forEach((card) => {
    const item = state.ledMap.find((entry) => entry.index === Number(card.dataset.selectLed));
    const title = card.querySelector('b');
    const label = card.querySelector('small');
    if (item && title) title.textContent = item.shortLabel || getLedAreaShortLabel(item.area);
    if (item && label) label.textContent = `LED ${item.index} • ${item.name}`;
  });
  const areaColorInput = $(`#ledAreaColorGrid [data-area-color=\"${currentLed.area}\"]`);
  if (areaColorInput) areaColorInput.value = currentLed.color;
  const colorHex = $('#ledSelectedHex');
  if (colorHex) colorHex.textContent = currentLed.color.toUpperCase();
  const value = event.target.parentElement?.querySelector('strong');
  if (value && ['x', 'y', 'length', 'thickness', 'opacity'].includes(field)) value.textContent = `${currentLed[field]}${field === 'thickness' ? 'px' : '%'}`;
  if ((field === 'color' || field === 'area') && state.connected && state.firmwareFeatures.includes('LED_COLOR')) {
    sendCommand(makeLedColorCommand(currentLed.index, currentLed.color));
  }
  if (field === 'area') renderLedMapping();
  renderLedLightingMarkers();
  if (SOFTWARE_EFFECTS.includes(state.effect)) startSoftwareEffect(state.effect);
  renderLightingVisuals();
}

function updateLedFirmwareStatus() {
  const supportsTest = state.firmwareFeatures.includes('LED_TEST');
  const supportsColor = state.firmwareFeatures.includes('LED_COLOR');
  const supportsEffects = state.firmwareFeatures.includes('EFFECTS');
  const supportsScan = state.firmwareFeatures.includes('LED_SCAN');
  $$('.effect-button[data-effect="PULSE"], .effect-button[data-effect="WAVE"], .effect-button[data-effect="CHASE"], .effect-button[data-effect="CASCADE"], .effect-button[data-effect="TWINKLE"]').forEach((button) => {
    button.disabled = state.connected && !supportsEffects;
    button.title = button.disabled ? 'O controlador conectado ainda não anunciou suporte a efeitos avançados.' : '';
  });
  const badge = $('#ledFirmwareBadge');
  const note = $('#ledTesterStatus');
  const start = $('#startLedSequence');
  const verify = $('#verifyLedFirmware');
  if (badge) {
    badge.textContent = supportsScan && supportsTest && supportsColor
      ? `FW ${state.firmwareVersion} • ${state.firmwareLedCount} LEDs • SCANNER ATIVO`
      : (state.connected ? (state.firmwareVersion !== 'Não identificado' ? `FW ${state.firmwareVersion} • RECURSOS LIMITADOS` : 'CONECTADO • FIRMWARE NÃO IDENTIFICADO') : 'CONTROLADOR NÃO CONECTADO');
    badge.classList.toggle('is-ready', supportsScan && supportsTest && supportsColor);
  }
  if (verify) verify.disabled = !state.connected;
  if (start) start.disabled = !state.connected || !supportsScan || ledScanActive;
  $$('#ledMapList [data-test-led], #ledTesterList [data-test-led]').forEach((button) => { button.disabled = !state.connected || !supportsTest || ledScanActive; });
  if (note) {
    if (!state.connected) note.textContent = 'Conecte o ESP32 e toque em VERIFICAR FIRMWARE. O scanner identifica um pixel por vez; você confirma a posição física.';
    else if (!state.firmwareFeatures.length) note.textContent = 'Controlador conectado, mas ainda não identificado. Toque em VERIFICAR FIRMWARE para ler a versão por notificação e leitura BLE.';
    else if (supportsScan && supportsTest && supportsColor) note.textContent = `Voyage Core ${state.firmwareVersion} reconhecido: ${state.firmwareLedCount} pixels, teste individual, cores por pixel e scanner guiado disponíveis.`;
    else note.textContent = `Firmware ${state.firmwareVersion} identificado, mas faltam recursos: ${[!supportsTest && 'LED_TEST', !supportsColor && 'LED_COLOR', !supportsScan && 'LED_SCAN'].filter(Boolean).join(', ')}.`;
  }
  const stop = $('#stopLedTest');
  if (stop) stop.disabled = !ledScanActive && !ledTestSequenceAbort;
}

function showLedScanWizard(index) {
  const led = state.ledMap.find((item) => item.index === index);
  if (!led) return;
  ledScanReadyIndex = index;
  selectedLedIndex = index;
  renderLedMapping();
  const wizard = $('#ledScanWizard');
  if (!wizard) return;
  wizard.hidden = false;
  $('#ledScanTitle').textContent = `LED ${index} identificado — onde ele está instalado?`;
  $('#ledScanName').value = led.name;
  $('#ledScanArea').value = led.area;
  $('#confirmLedScanMapping').textContent = index < state.ledMap.length ? 'SALVAR E TESTAR PRÓXIMO' : 'SALVAR E CONCLUIR';
  if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = `Identificação aguardando: LED ${index} de ${state.firmwareLedCount}. Escolha a área correspondente.`;
  updateLedFirmwareStatus();
}

async function confirmLedScanMapping() {
  if (!ledScanActive || !ledScanReadyIndex) return;
  const index = ledScanReadyIndex;
  const led = state.ledMap.find((item) => item.index === index);
  const areaId = $('#ledScanArea')?.value;
  const area = LED_AREAS.find((item) => item.id === areaId);
  const name = $('#ledScanName')?.value.trim();
  if (!led || !area) { toast('Selecione uma área válida para este LED.'); return; }
  led.name = (name || area.label).slice(0, 32);
  led.area = area.id;
  led.zone = area.group;
  const suggestedPosition = getLedAreaPosition(area.id);
  led.x = suggestedPosition.x;
  led.y = suggestedPosition.y;
  led.color = state.areaColors[area.id] || led.color;
  state.ledMap = normalizeLedMap(state.ledMap);
  saveLedMapConfig();
  renderLedMapping();
  $('#ledScanWizard').hidden = true;
  ledScanReadyIndex = null;
  if (state.firmwareFeatures.includes('LED_COLOR')) await sendCommand(makeLedColorCommand(index, led.color));
  await sendCommand(makeLedScanCommand('NEXT'));
  if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = index < state.ledMap.length ? `LED ${index} salvo. O ESP32 vai identificar o próximo pixel.` : 'Último LED salvo. Aguardando confirmação do controlador…';
}

async function testSingleLed(index) {
  if (!state.connected) { toast('Conecte o ESP32 antes de testar um LED.'); return; }
  if (!state.firmwareFeatures.includes('LED_TEST')) await verifyFirmwareInfo({ silent: true });
  if (!state.firmwareFeatures.includes('LED_TEST')) { toast('O firmware conectado não anunciou suporte a teste individual. Verifique a versão gravada no ESP32.'); return; }
  selectedLedIndex = index;
  renderLedMapping();
  await sendCommand(makeLedTestCommand(index));
  if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = `Piscando LED ${index}: ${state.ledMap[index - 1]?.name || 'sem nome'}.`;
}

async function startLedTestSequence() {
  if (!state.connected) { toast('Conecte o ESP32 antes de iniciar o scanner.'); return; }
  if (!state.firmwareFeatures.includes('LED_SCAN')) await verifyFirmwareInfo({ silent: true });
  if (!state.firmwareFeatures.includes('LED_SCAN')) { toast('O ESP32 ainda não anunciou o scanner guiado. Toque em VERIFICAR FIRMWARE ou grave um Voyage Core compatível com scanner BLE.'); return; }
  ledScanActive = true; ledScanReadyIndex = null;
  ledTestSequenceAbort = false;
  if ($('#ledScanWizard')) $('#ledScanWizard').hidden = true;
  updateLedFirmwareStatus();
  if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = 'Iniciando scanner. O ESP32 vai piscar um LED por vez.';
  await sendCommand(makeLedScanCommand('START'));
}

async function stopLedTestSequence() {
  ledTestSequenceAbort = false;
  if (ledScanActive && state.firmwareFeatures.includes('LED_SCAN')) await sendCommand(makeLedScanCommand('STOP'));
  else await sendCommand('LED_TEST=0');
  ledScanActive = false; ledScanReadyIndex = null;
  if ($('#ledScanWizard')) $('#ledScanWizard').hidden = true;
  updateLedFirmwareStatus();
  if ($('#ledTesterStatus')) $('#ledTesterStatus').textContent = 'Teste/scanner interrompido.';
}

function renderRelayEditor() {
  const container = $('#relayEditor');
  if (!container) return;
  let relayModule = appConfig.modules.find((module) => module.id === 'relay-5-template');
  if (!relayModule) relayModule = createRelayModuleTemplate();
  container.innerHTML = relayModule.outputs.map((output, index) => `
    <div class="relay-editor-row">
      <span class="relay-number">${index + 1}</span>
      <input class="text-field" data-relay-name="${index}" value="${escapeHtml(output.name)}" maxlength="32" aria-label="Nome da saída ${index + 1}" />
      <select class="text-field" data-relay-behavior="${index}" aria-label="Comportamento da saída ${index + 1}">
        <option value="toggle" ${output.behavior === 'toggle' ? 'selected' : ''}>Ligar / desligar</option>
        <option value="momentary" ${output.behavior === 'momentary' ? 'selected' : ''}>Momentâneo</option>
        <option value="group" ${output.behavior === 'group' ? 'selected' : ''}>Agrupado</option>
      </select>
    </div>`).join('');
}

function renderAutomationList() {
  const container = $('#automationList');
  if (!container) return;
  if (!appConfig.automations.length) {
    container.innerHTML = '<p class="small-note">Nenhum rascunho criado.</p>';
    return;
  }
  container.innerHTML = appConfig.automations.map((rule) => `
    <div class="dev-list-row"><b>${escapeHtml(rule.name)}</b><small>${escapeHtml(rule.trigger)} → ${escapeHtml(rule.action)} • NÃO ENVIADA AO ESP32</small></div>`).join('');
}

function renderThemeList() {
  const container = $('#themeList');
  if (!container) return;
  container.innerHTML = THEMES.map((theme) => `
    <div class="dev-theme-row"><div><b>${escapeHtml(theme.name)}</b><small>${escapeHtml(theme.path)}</small></div><span class="dev-status ${theme.status === 'active' ? 'is-ready' : 'is-pending'}">${theme.status === 'active' ? 'ATIVO' : 'ESTRUTURA'}</span></div>`).join('');
}

async function renderAssetList() {
  const container = $('#assetList');
  if (!container) return;
  try {
    const assets = await listAssets();
    if (!assets.length) {
      container.innerHTML = '<p class="small-note">Nenhum arquivo salvo neste navegador.</p>';
      return;
    }
    container.innerHTML = assets.map((asset) => `
      <div class="dev-list-row"><div><b>${escapeHtml(asset.name)}</b><small>${(asset.size / 1024 / 1024).toFixed(2)} MB • ${escapeHtml(asset.type)}</small></div><button class="asset-delete" data-delete-asset="${escapeHtml(asset.id)}">REMOVER</button></div>`).join('');
    $$$('[data-delete-asset]').forEach((button) => button.addEventListener('click', async () => {
      try { await deleteAsset(button.dataset.deleteAsset); toast('Arquivo removido da biblioteca local.'); renderAssetList(); }
      catch (error) { toast(`Não foi possível remover: ${error.message}`); }
    }));
  } catch (error) {
    container.innerHTML = `<p class="small-note">Biblioteca local indisponível: ${escapeHtml(error.message)}</p>`;
  }
}

async function handleAssetUpload(event) {
  const files = [...(event.target.files || [])];
  if (!files.length) return;
  for (const file of files) {
    try {
      const category = file.type.startsWith('image/') ? 'image' : file.type.startsWith('audio/') ? 'audio' : /\.(glb|gltf)$/i.test(file.name) ? '3d-model' : 'other';
      await saveAsset(file, category);
    } catch (error) {
      toast(`Não foi possível salvar ${file.name}: ${error.message}`);
    }
  }
  event.target.value = '';
  await renderAssetList();
  toast('Biblioteca local atualizada.');
}

function saveRelayConfig() {
  const existing = appConfig.modules.find((module) => module.id === 'relay-5-template') || createRelayModuleTemplate();
  const outputs = existing.outputs.map((output, index) => normalizeOutput({
    ...output,
    name: $(`[data-relay-name="${index}"]`)?.value,
    behavior: $(`[data-relay-behavior="${index}"]`)?.value,
  }, index));
  const modules = appConfig.modules.filter((module) => module.id !== 'relay-5-template');
  modules.push({ ...existing, outputs, installed: false, state: 'template-only', draft: true });
  const result = saveConfig({ ...appConfig, modules });
  appConfig = result.config;
  if (result.ok) toast('Modelo de cinco relés salvo neste navegador. Ainda não foi enviado ao ESP32.');
  renderModuleList();
}

function addAutomationDraft() {
  try {
    const rule = createAutomationDraft({ name: 'Quando a porta abrir, acender a iluminação', trigger: 'door_open', action: 'ambient_on' });
    const result = saveConfig({ ...appConfig, automations: [...appConfig.automations, rule] });
    appConfig = result.config;
    renderAutomationList();
    toast('Rascunho salvo localmente. O firmware atual ainda não executa automações.');
  } catch (error) { toast(error.message); }
}

async function importBackupFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const validation = validateBackup(parsed);
    if (!validation.ok) throw new Error(validation.message);
    const result = saveConfig(validation.config);
    if (!result.ok) throw new Error(result.error || 'Falha ao gravar configurações.');
    appConfig = result.config;
    const wasConnected = state.connected;
    Object.assign(state, loadSavedState(), { connected: wasConnected });
    render();
    refreshDeveloperView();
    toast('Backup importado.');
  } catch (error) { toast(`Não foi possível importar: ${error.message}`); }
  event.target.value = '';
}

function exportSupportPackage() {
  listAssets().then((assets) => exportDeveloperPackage({
    config: appConfig,
    assets,
    connectionState: state.connected ? 'connected' : 'disconnected',
  })).catch(() => exportDeveloperPackage({
    config: appConfig,
    assets: [],
    connectionState: state.connected ? 'connected' : 'disconnected',
  }));
}

function renderPalette() {
  $('#colorPalette').innerHTML = PALETTE.map((item) => `
    <button class="color-choice" data-color="${item.color}" data-name="${item.name}" style="--swatch:${item.color}" title="${item.name}" aria-label="${item.name}"><span></span><small>${item.name}</small></button>
  `).join('');
  $$('.color-choice').forEach((button) => button.addEventListener('click', () => setColor(button.dataset.color, button.dataset.name.toUpperCase())));
}

function renderMoodCards() {
  $('#moodCards').innerHTML = MOODS.map((mood) => `
    <button class="mood-card mood-card-premium mood-scene-${mood.id}" data-mood="${mood.id}" style="--mood:${mood.color}"><span class="mood-card-glow"></span><span class="eyebrow">VOYAGE AMBIENT SCENE</span><b>${mood.name}</b><small>${mood.subtitle}</small><em>APLICAR AMBIENTE ↗</em></button>
  `).join('');
  $('#moodCards').querySelectorAll('[data-mood]').forEach((button) => button.addEventListener('click', () => applyMood(button.dataset.mood)));
}

$$$('[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
$$$('[data-light-tab]').forEach((button) => button.addEventListener('click', () => setLightingTab(button.dataset.lightTab)));
setLightingTab('ambiente');
$$$('[data-go]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.go)));
$('#homeMenuTrigger')?.addEventListener('click', () => { const panel = $('#homeMenuPanel'); const open = panel.hidden; panel.hidden = !open; $('#homeMenuTrigger').setAttribute('aria-expanded', String(open)); });
const savedHomeTheme = localStorage.getItem('voyage-home-theme') || '1';
$('#view-home .home-hero')?.setAttribute('data-menu-style', savedHomeTheme);
$$('[data-home-menu-style]').forEach((button) => { button.classList.toggle('active', button.dataset.homeMenuStyle === savedHomeTheme); button.addEventListener('click', () => { const style = button.dataset.homeMenuStyle; $('#view-home .home-hero')?.setAttribute('data-menu-style', style); localStorage.setItem('voyage-home-theme', style); $$('[data-home-menu-style]').forEach((item) => item.classList.toggle('active', item === button)); $('#homeMenuPanel').hidden = true; $('#homeMenuTrigger').setAttribute('aria-expanded', 'false'); }); });
$('#lightingPower').addEventListener('click', () => setPower(!state.powered));
$('#brightness').addEventListener('input', (event) => { state.brightness = Number(event.target.value); saveState(); render(); sendCommand(`BRIGHTNESS=${state.brightness}`); });
$('#speed').addEventListener('input', (event) => { state.speed = Number(event.target.value); saveState(); render(); sendCommand(`SPEED=${state.speed}`); if (SOFTWARE_EFFECTS.includes(state.effect)) startSoftwareEffect(state.effect); });
$('#colorPicker').addEventListener('change', (event) => setColor(event.target.value));
$('#frontZoneColor').addEventListener('input', (event) => setZoneColor('front', event.target.value));
$('#rearZoneColor').addEventListener('input', (event) => setZoneColor('rear', event.target.value));
$('#syncZoneColors').addEventListener('click', () => { state.zones = { ...state.zones, front: state.color, rear: state.color, linked: true }; state.areaColors = Object.fromEntries(LED_AREAS.map((area) => [area.id, state.color])); state.ledMap = normalizeLedMap(state.ledMap).map((item) => ({ ...item, color: state.color })); saveState(); render(); renderLedAreaControls(); if (state.firmwareFeatures.includes('LED_COLOR')) state.ledMap.forEach((item) => sendCommand(makeLedColorCommand(item.index, item.color))); toast('Todas as áreas foram sincronizadas.'); });
$('#ledAreaColorGrid').addEventListener('change', (event) => { const input = event.target.closest('[data-area-color]'); if (input) setAreaColor(input.dataset.areaColor, input.value); });
$$$('[data-effect]').forEach((button) => button.addEventListener('click', () => applyEffect(button.dataset.effect)));
$$$('[data-mood]').forEach((button) => button.addEventListener('click', () => applyMood(button.dataset.mood)));
$('#connectButton').addEventListener('click', connectBluetooth);
$('#disconnectButton').addEventListener('click', disconnectBluetooth);
$('#saveCameraPackage').addEventListener('click', saveCameraPackage);
$('#launchCamera').addEventListener('click', launchCameraApp);

$('#exportSupport').addEventListener('click', exportSupportPackage);
$('#saveLedMap').addEventListener('click', () => { saveLedMapConfig(); renderLedLightingMarkers(); toast('Mapeamento dos LEDs salvo.'); });
$('#lightingLedMarkers').addEventListener('click', (event) => { const marker = event.target.closest('[data-select-led]'); if (marker) { selectedLedIndex = Number(marker.dataset.selectLed); setView('lighting'); setLightingTab('mapeamento'); renderLedMapping(); } });
$('#ambientCabinLedMarkers').addEventListener('click', (event) => { const marker = event.target.closest('[data-select-led]'); if (marker) { selectedLedIndex = Number(marker.dataset.selectLed); setView('lighting'); setLightingTab('mapeamento'); renderLedMapping(); } });
$('#verifyLedFirmware').addEventListener('click', () => verifyFirmwareInfo());
$('#startLedSequence').addEventListener('click', startLedTestSequence);
$('#stopLedTest').addEventListener('click', stopLedTestSequence);
$('#confirmLedScanMapping').addEventListener('click', confirmLedScanMapping);
$('#cancelLedScanStep').addEventListener('click', stopLedTestSequence);
$('#ledScanArea').addEventListener('change', (event) => {
  const area = LED_AREAS.find((item) => item.id === event.target.value);
  const nameInput = $('#ledScanName');
  if (area && nameInput) {
    const currentLed = state.ledMap.find((item) => item.index === ledScanReadyIndex);
    if (!nameInput.value.trim() || nameInput.value === currentLed?.name || nameInput.value === getLedArea(currentLed?.area).label) nameInput.value = area.label;
  }
});
$('#ledMapList').addEventListener('click', (event) => { const button = event.target.closest('[data-select-led]'); if (button) { selectedLedIndex = Number(button.dataset.selectLed); renderLedMapping(); } });
$('#ledMapEditor').addEventListener('input', handleLedMapField);
$('#ledMapEditor').addEventListener('change', handleLedMapField);
$('#ledMapList').addEventListener('click', async (event) => { const testButton = event.target.closest('[data-test-led]'); if (testButton) { event.stopPropagation(); await testSingleLed(Number(testButton.dataset.testLed)); } });
$('#ledTesterList').addEventListener('click', async (event) => {
  const testButton = event.target.closest('[data-test-led]');
  if (testButton) { event.stopPropagation(); await testSingleLed(Number(testButton.dataset.testLed)); return; }
  const card = event.target.closest('[data-select-led]');
  if (card) { selectedLedIndex = Number(card.dataset.selectLed); renderLedMapping(); }
});

$('#exportBackup').addEventListener('click', () => exportConfiguration(appConfig));
$('#importBackupFile').addEventListener('change', importBackupFile);
$('#assetUpload').addEventListener('change', handleAssetUpload);
$('#saveRelayConfig').addEventListener('click', saveRelayConfig);
$('#addAutomation').addEventListener('click', addAutomationDraft);

function updateClock() {
  const now = new Date();
  $('#clock').textContent = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(now);
  $('#dateLabel').textContent = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'short' }).format(now).replace('.', '').toUpperCase();
  if ($('#heroGreetingTime')) $('#heroGreetingTime').textContent = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(now);
}

// A saudação permanece no fluxo normal do layout; não sobrepõe os cards.
function startWelcomeSequence() {
  const greeting = $('#homeGreetingTitle');
  if (!greeting) return;
  greeting.textContent = 'Bem-vindo';
  greeting.classList.add('is-visible');
  greeting.removeAttribute('aria-hidden');
  setTimeout(() => { if (greeting.isConnected) greeting.textContent = 'Boa viagem'; }, 3000);
}


initVisualEditor({
  getConfig: () => appConfig,
  onConfigChange: (nextConfig) => { appConfig = nextConfig; },
  toast,
  setView,
});

renderPalette();
renderMoodCards();
enableHorizontalDrag($('.ambient-theme-grid'));
renderLedLightingMarkers();
renderLedMapping();
render();
$('.main-content')?.classList.add('home-active');
render();
updateClock();
startWelcomeSequence();
setInterval(updateClock, 15000);
