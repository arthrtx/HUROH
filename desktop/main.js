const { app, BrowserWindow, Menu, Tray, ipcMain, net, protocol, screen, session, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// instalada, a pasta web vai junto da app (resources\web); em desenvolvimento está ao lado de desktop
// o Electron acha que está instalado sempre que o .exe não se chama "electron" (como o HUROH.exe de testes do run.bat);
// por isso a app só conta como instalada quando não foi aberta com uma pasta (process.defaultApp)
const INSTALADA = app.isPackaged && !process.defaultApp;

// nos testes (run.bat), o que aparece no terminal também fica em .fila\huroh-log.txt, para se poder ler depois
if (!INSTALADA) {
    const ficheiroLog = path.join(app.getAppPath(), '..', '..', 'huroh-log.txt');
    const escrever = console.log.bind(console);
    try { fs.writeFileSync(ficheiroLog, ''); } catch {}
    console.log = (...partes) => {
        escrever(...partes);
        try { fs.appendFileSync(ficheiroLog, `${new Date().toISOString().slice(11, 19)} ${partes.join(' ')}\n`); } catch {}
    };
}

const PASTA_WEB = INSTALADA ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'web');
const ICONE = path.join(__dirname, 'icone.ico');
const LARGURA_LATERAL = 400;
const VIDRO = process.platform === 'win32';
let OPACIDADE = true;

// máquinas virtuais e ambiente remoto costumam ter as animações do Windows desligadas,
// o que desligava as animações do HUROH (como a entrada do menu lateral)
app.commandLine.appendSwitch('force-prefers-no-reduced-motion');
// o Chromium deixa sempre um processo de reserva aberto para a próxima janela; o HUROH não precisa dele
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess');
// cada página guarda menos memória no JavaScript (o HUROH não faz contas pesadas, não se nota)
app.commandLine.appendSwitch('js-flags', '--optimize-for-size');

protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } },
]);

let janela = null;
let lateral = null;
let bandeja = null;
let aSair = false;
// no arranque do Windows sem o menu lateral escolhido, a janela não o abre sozinha
let semLateral = false;
// o rato está dentro do menu lateral aberto (não pode adormecer)
let lateralAtivo = false;


// preferências
// ======================================================
const FICHEIRO_CONFIG = () => path.join(app.getPath('userData'), 'config.json');

function lerConfig() {
    try {
        return { lateral: false, ...JSON.parse(fs.readFileSync(FICHEIRO_CONFIG(), 'utf8')) };
    } catch {
        return { lateral: false };
    }
}

function guardarConfig(alteracoes) {
    try {
        fs.writeFileSync(FICHEIRO_CONFIG(), JSON.stringify({ ...lerConfig(), ...alteracoes }, null, 2));
    } catch {}
}


// idioma escolhido no instalador (fica num ficheiro ao lado do HUROH.exe)
function idiomaInstalacao() {
    if (!INSTALADA) return null;
    try {
        const idioma = fs.readFileSync(path.join(path.dirname(process.execPath), 'idioma.txt'), 'utf8').trim();
        return ['pt', 'en', 'es'].includes(idioma) ? idioma : null;
    } catch {
        return null;
    }
}

function argumentos() {
    const lista = [];
    if (VIDRO) lista.push('--huroh-vidro');
    const idioma = idiomaInstalacao();
    if (idioma) lista.push('--huroh-idioma=' + idioma);
    return lista;
}


// uma só instância
// ======================================================
if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => mostrarJanela());

    app.whenReady().then(() => {
        app.setAppUserModelId('pt.huroh.app');
        OPACIDADE = podeUsarOpacidade();
        // só as notificações dos lembretes; câmara, microfone, localização, etc. ficam negados
        session.defaultSession.setPermissionRequestHandler((_conteudo, permissao, responder) => responder(permissao === 'notifications'));
        session.defaultSession.setPermissionCheckHandler((_conteudo, permissao) => permissao === 'notifications');
        // "Exportar dados" pergunta onde guardar, a começar pelas Transferências
        session.defaultSession.on('will-download', (_evento, item) => {
            item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
        });
        servirFicheiros();
        ligarMensagens();
        // ao ligar o computador abre só o que foi escolhido em "Iniciar com o Windows"
        const config = lerConfig();
        const comWidgets = Object.keys(WIDGETS).filter(nome => config.widgets?.[nome]?.ligado);
        if (ARRANQUE) {
            const arranque = opcoesArranque();
            semLateral = !arranque.lateral;
            const abreWidgets = arranque.widgets && comWidgets.length > 0;
            if (arranque.lateral) {
                guardarConfig({ lateral: true });
                criarLateral(true);
            }
            if (abreWidgets) comWidgets.forEach(criarWidget);
            if (arranque.janela || !(arranque.lateral || abreWidgets)) criarJanela();
        } else {
            criarJanela();
            comWidgets.forEach(criarWidget);
        }
        criarBandeja();
        vigiarAmbienteDeTrabalho();
        atualizarArranque();
        prepararAtualizacoes();
        if (!INSTALADA) vigiarAlteracoes();
        screen.on('display-metrics-changed', posicionarLateral);
    });
}

app.on('before-quit', () => { aSair = true; });
app.on('window-all-closed', () => {});


// ficheiros
// ======================================================
function servirFicheiros() {
    protocol.handle('app', pedido => {
        const endereco = new URL(pedido.url);
        const caminho = decodeURIComponent(endereco.pathname);
        const ficheiro = path.normalize(path.join(PASTA_WEB, caminho));

        if (endereco.host !== 'huroh' || !ficheiro.startsWith(PASTA_WEB + path.sep)) {
            return new Response('Não encontrado', { status: 404 });
        }

        return net.fetch(pathToFileURL(ficheiro).toString());
    });
}

function protegerNavegacao(contents) {
    contents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith('https://')) shell.openExternal(url);
        return { action: 'deny' };
    });

    contents.on('will-navigate', (evento, url) => {
        if (!url.startsWith('app://huroh/')) evento.preventDefault();
    });

    contents.on('will-redirect', (evento, url) => {
        if (!url.startsWith('app://huroh/')) evento.preventDefault();
    });

    contents.on('will-attach-webview', evento => evento.preventDefault());

    contents.on('console-message', (_evento, nivel, mensagem, linha, origem) => {
        if (nivel >= 2 && !mensagem.includes('Electron Security Warning')) {
            console.log(`[erro] ${mensagem} (${origem.replace('app://huroh/', '')}:${linha})`);
        }
    });
}


// janela principal
// ======================================================
function criarJanela() {
    const area = screen.getPrimaryDisplay().workAreaSize;

    const largura = Math.min(1180, area.width - 40);
    const altura = Math.min(760, area.height - 40);

    janela = new BrowserWindow({
        width: largura,
        height: altura,
        center: true,
        resizable: false,
        maximizable: false,
        fullscreenable: false,
        show: false,
        ...(OPACIDADE ? { opacity: 0 } : {}),
        transparent: VIDRO,
        backgroundColor: VIDRO ? '#00000000' : '#111113',
        title: 'HUROH',
        icon: ICONE,
        frame: false,
        roundedCorners: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            sandbox: true,
            spellcheck: false,
            additionalArguments: argumentos(),
        },
    });

    // só aparece já desenhada; o menu lateral só é criado quando o dashboard acabar de abrir
    // a janela passa a sincronizar: o menu lateral para
    avisarSincronizacao();

    janela.once('ready-to-show', () => {
        trazerParaFrente();
        esperarPronta();
        setTimeout(() => { if (!lateral && !semLateral) criarLateral(); }, 3000);
    });

    // sem isto o Windows mostra na barra de tarefas o ícone do Electron (em desenvolvimento)
    if (process.platform === 'win32') {
        janela.setAppDetails({ appId: 'pt.huroh.app', appIconPath: INSTALADA ? process.execPath : ICONE, appIconIndex: 0, relaunchDisplayName: 'HUROH' });
    }

    protegerNavegacao(janela.webContents);

    janela.webContents.on('did-navigate', (_evento, url) => {
        estiloInvisivel = null;
        ajustarTamanho(url.includes('login.html'));
    });
    janela.webContents.on('did-finish-load', () => ajustarTamanho(janela.webContents.getURL().includes('login.html')));

    janela.webContents.on('did-fail-load', (_evento, codigo) => {
        if (codigo !== -3) setTimeout(() => janela?.loadURL('app://huroh/index.html'), 1500);
    });

    janela.webContents.on('render-process-gone', () => janela?.reload());

    // Ctrl+Shift+I abre as ferramentas de programador (para ver a base de dados local)
    janela.webContents.on('before-input-event', (evento, tecla) => {
        if (tecla.type === 'keyDown' && tecla.control && tecla.shift && tecla.key.toLowerCase() === 'i') {
            evento.preventDefault();
            janela.webContents.toggleDevTools();
        }
    });

    janela.on('close', evento => {
        if (!aSair) {
            evento.preventDefault();
            esconderJanela('hide');
        }
    });

    // minimizar fica na barra de tarefas (esconder uma janela minimizada deixava-a presa no Windows).
    // A app continua aberta, por isso ao voltar aparece logo como estava, sem a animação de abertura
    janela.on('restore', () => {
        janela.focus();
        janela.webContents.invalidate();
        mostrarPronta();
    });

    // a animação de abertura só corre quando a janela foi fechada (no X) e volta a abrir; enquanto está fora de
    // vista fica transparente, e só volta a ver-se quando a página avisa que já desenhou o início da abertura
    janela.on('hide', () => {
        mudarOpacidade(0);
        janela.webContents.send('janela-escondida');
        fecharEscondida();
    });
    janela.on('show', () => {
        clearTimeout(fechoJanela);
        janela.webContents.send('janela-mostrada');
        esperarPronta();
    });

    janela.on('closed', () => {
        clearTimeout(fechoJanela);
        janela = null;
        avisarSincronizacao();
    });
    janela.loadURL('app://huroh/index.html');
}

// escondida, a janela principal ocupa memória sem fazer nada: ao fim de 30 s fecha-se de vez
// (o menu lateral ou os widgets passam a sincronizar) e volta a abrir-se quando for precisa
let fechoJanela = null;
let aoAbrirJanela = null;

function fecharEscondida() {
    clearTimeout(fechoJanela);
    fechoJanela = setTimeout(async () => {
        if (!janela || janela.isDestroyed() || janela.isVisible()) return;
        // com as notificações ligadas a janela tem de ficar aberta (é ela que avisa dos eventos e dos prazos)
        const avisa = await janela.webContents
            .executeJavaScript("'Notification' in window && Notification.permission === 'granted'")
            .catch(() => false);
        if (!avisa && janela && !janela.isDestroyed() && !janela.isVisible()) janela.destroy();
    }, 30000);
}

let seguranca = null;

function esperarPronta() {
    clearTimeout(seguranca);
    seguranca = setTimeout(mostrarPronta, 700);
}

function mostrarPronta() {
    clearTimeout(seguranca);
    mudarOpacidade(1);
}

function mudarOpacidade(valor) {
    if (!janela || janela.isDestroyed()) return Promise.resolve();
    if (OPACIDADE) return Promise.resolve(janela.setOpacity(valor));
    return mudarOpacidadePagina(valor);
}

// sem placa gráfica a opacidade é feita na própria página (a janela é transparente, por isso fica invisível)
let estiloInvisivel = null;

async function mudarOpacidadePagina(valor) {
    const conteudo = janela.webContents;
    try {
        if (valor === 0 && !estiloInvisivel) {
            estiloInvisivel = conteudo.insertCSS('html { opacity: 0 !important; }');
            await estiloInvisivel;
        } else if (valor === 1 && estiloInvisivel) {
            const chave = await estiloInvisivel;
            estiloInvisivel = null;
            await conteudo.removeInsertedCSS(chave);
        }
    } catch {
        estiloInvisivel = null;
    }
}

// antes de esconder, a página fica invisível e desenhada assim; ao voltar já não se vê o dashboard antigo
async function esconderJanela(acao) {
    if (!janela || janela.isDestroyed()) return;
    if (!OPACIDADE) {
        await mudarOpacidadePagina(0);
        const desenhada = janela.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
        await Promise.race([desenhada, new Promise(r => setTimeout(r, 300))]).catch(() => {});
        await new Promise(r => setTimeout(r, 120));
        if (!janela || janela.isDestroyed()) return;
    }
    janela[acao]();
}

// sem placa gráfica (máquinas virtuais, ambiente remoto) a opacidade numa janela transparente
// deixa-a invisível, por isso aí a janela aparece sem o efeito de opacidade
function podeUsarOpacidade() {
    return String(app.getGPUFeatureStatus().gpu_compositing).startsWith('enabled');
}

// a janela de login fica com a altura do conteúdo (a página diz quanto precisa)
let alturaLogin = 600;

function ajustarAlturaLogin(altura) {
    if (!janela || !janela.webContents.getURL().includes('login.html')) return;
    const area = screen.getPrimaryDisplay().workArea;
    alturaLogin = Math.round(Math.min(Math.max(altura, 320), area.height - 40));
    const atual = janela.getBounds();
    if (atual.height === alturaLogin) return;

    janela.setResizable(true);
    janela.setBounds({
        x: atual.x,
        y: Math.max(area.y, Math.min(atual.y, area.y + area.height - alturaLogin)),
        width: atual.width,
        height: alturaLogin,
    });
    janela.setResizable(false);
}

function ajustarTamanho(login) {
    if (!janela) return;
    const area = screen.getPrimaryDisplay().workArea;
    const largura = login ? 440 : Math.min(1180, area.width - 40);
    const altura = login ? alturaLogin : Math.min(760, area.height - 40);
    const [atualL, atualA] = janela.getSize();
    if (atualL === largura && atualA === altura) return;

    janela.setResizable(true);
    janela.setBounds({
        x: Math.round(area.x + (area.width - largura) / 2),
        y: Math.round(area.y + (area.height - altura) / 2),
        width: largura,
        height: altura,
    });
    janela.setResizable(false);
}

// sem a janela principal, sincroniza o menu lateral; sem ele, o primeiro widget aberto
function quemSincroniza() {
    if (janela) return null;
    if (lateral && !lateral.isDestroyed() && !lateralDorme) return lateral;
    return widgetsQueSincronizam()[0] || null;
}

function avisarSincronizacao() {
    const dono = quemSincroniza();
    [lateral, ...widgetsQueSincronizam()].forEach(outra => {
        if (outra && !outra.isDestroyed()) outra.webContents.send('sincronizar-sozinho', outra === dono);
    });
}

// a janela do HUROH abre sempre por cima de tudo (o Windows às vezes não deixa uma app vir para a frente
// sozinha; com "sempre por cima" durante um instante ela passa à frente de qualquer janela e dos widgets)
function trazerParaFrente() {
    if (!janela || janela.isDestroyed()) return;
    janela.setAlwaysOnTop(true);
    janela.show();
    janela.moveTop();
    janela.focus();
    setTimeout(() => {
        if (janela && !janela.isDestroyed()) janela.setAlwaysOnTop(false);
    }, 400);
}

function mostrarJanela(pagina, acao) {
    if (!janela || janela.isDestroyed()) {
        // a janela nova mostra-se sozinha quando estiver desenhada; a página e a ação vão quando carregar
        aoAbrirJanela = { pagina, acao };
        return criarJanela();
    }
    clearTimeout(fechoJanela);
    if (janela.isMinimized()) janela.restore();
    trazerParaFrente();

    if (pagina) janela.webContents.send('navegar', pagina);
    if (acao) janela.webContents.send('acao', acao);
}


// janelas leves
// ======================================================
// o menu lateral e os widgets abrem-se uns a partir dos outros com window.open: assim ficam todos
// no mesmo processo e o HUROH gasta menos memória (cada processo à parte custa uns 30 a 50 MB)
const aAbrir = new Map();

function anfitriaoLeve() {
    return [lateralDorme ? null : lateral, ...widgetsAbertos()].find(outra => outra && !outra.isDestroyed() && !outra.webContents.isCrashed());
}

function abrirLeve(nome, url, opcoes, preparar, aindaQuer = () => true) {
    const estrear = janelaNova => {
        // as janelas abertas com window.open nem sempre ficam fora da barra de tarefas só com as opções
        janelaNova.setSkipTaskbar(true);
        janelaNova.once('show', () => janelaNova.setSkipTaskbar(true));
        protegerNavegacao(janelaNova.webContents);
        deixarAbrirLeves(janelaNova.webContents);
        preparar(janelaNova);
    };
    const aParte = () => {
        const janelaNova = new BrowserWindow(opcoes);
        estrear(janelaNova);
        janelaNova.loadURL(url);
    };

    const anfitriao = anfitriaoLeve();
    if (!anfitriao) return aParte();

    aAbrir.set(nome, { url, opcoes, estrear });
    const pedir = () => {
        if (!anfitriao.isDestroyed()) {
            const codigo = `void window.open(${JSON.stringify(url)}, ${JSON.stringify(nome)})`;
            anfitriao.webContents.executeJavaScript(codigo, true).catch(() => {});
        }
        // se não abriu ao fim de uns segundos, abre à parte
        setTimeout(() => {
            if (!aAbrir.has(nome)) return;
            aAbrir.delete(nome);
            if (aindaQuer()) aParte();
        }, 4000);
    };
    if (anfitriao.webContents.isLoadingMainFrame()) anfitriao.webContents.once('did-finish-load', pedir);
    else pedir();
}

function deixarAbrirLeves(contents) {
    contents.setWindowOpenHandler(({ url, frameName }) => {
        const pedido = aAbrir.get(frameName);
        if (pedido && pedido.url === url) return { action: 'allow', overrideBrowserWindowOptions: pedido.opcoes };
        if (url.startsWith('https://')) shell.openExternal(url);
        return { action: 'deny' };
    });
    contents.on('did-create-window', (janelaNova, { frameName }) => {
        const pedido = aAbrir.get(frameName);
        if (!pedido) return janelaNova.close();
        aAbrir.delete(frameName);
        pedido.estrear(janelaNova);
    });
}


// menu lateral
// ======================================================
function criarLateral(apresentar = false) {
    if (lateral || aAbrir.has('lateral')) return;
    const opcoes = {
        width: LARGURA_LATERAL,
        height: 600,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        hasShadow: false,
        show: false,
        focusable: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            sandbox: true,
            spellcheck: false,
            backgroundThrottling: false,
            additionalArguments: argumentos(),
        },
    };

    abrirLeve('lateral', 'app://huroh/lateral.html', opcoes, menu => {
        lateral = menu;
        menu.setAlwaysOnTop(true, 'floating');
        menu.setVisibleOnAllWorkspaces(true);
        menu.setIgnoreMouseEvents(true, { forward: true });
        posicionarLateral();

        let pronto = false;
        const mostrar = () => {
            if (pronto || menu.isDestroyed()) return;
            pronto = true;
            if (!lerConfig().lateral) return avisarLateral();
            tirarDaBarra(menu);
            menu.showInactive();
            menu.setSkipTaskbar(true);
            if (apresentar) setTimeout(apresentarLateral, 150);
            avisarLateral();
            vigiarRato();
        };
        menu.once('ready-to-show', mostrar);
        menu.webContents.once('did-finish-load', () => setTimeout(mostrar, 300));

        menu.on('closed', () => {
            if (lateral === menu) {
                lateral = null;
                lateralDorme = false;
            }
            avisarSincronizacao();
        });
        avisarSincronizacao();
    }, () => !lateral);
}

// o Windows nem sempre entrega os movimentos do rato a uma janela que os ignora,
// por isso a posição é lida aqui e enviada ao menu lateral
let vigiaRato = null;

function vigiarRato() {
    clearTimeout(vigiaRato);
    if (!lateralVisivel()) return;

    const rato = screen.getCursorScreenPoint();
    const limites = lateral.getBounds();
    const dentro = rato.x >= limites.x && rato.x < limites.x + limites.width &&
        rato.y >= limites.y && rato.y < limites.y + limites.height;

    if (dentro) {
        usoLateral = Date.now();
        // a dormir, basta o rato chegar à borda para o menu acordar
        if (lateralDorme && rato.x - limites.x < 24) acordarLateral();
    }
    if (!lateralDorme) lateral.webContents.send('rato', dentro ? { x: rato.x - limites.x, y: rato.y - limites.y } : null);
    vigiaRato = setTimeout(vigiarRato, dentro ? 40 : 120);
}

// o menu lateral a dormir: ao fim de 5 minutos sem o rato lá ir, larga a página e fica só a linha de luz
// (poupa a memória do menu); quando o rato chega à borda volta a carregar em menos de meio segundo
const DORMIR_LATERAL = 5 * 60 * 1000;
let lateralDorme = false;
let usoLateral = Date.now();

function adormecerLateral() {
    if (lateralDorme || !lateralVisivel() || lateralAtivo) return;
    lateralDorme = true;
    lateral.webContents.loadURL('app://huroh/lateral-dorme.html');
    lateral.setIgnoreMouseEvents(true, { forward: true });
    avisarSincronizacao();
}

function acordarLateral() {
    if (!lateralDorme || !lateral || lateral.isDestroyed()) return;
    lateralDorme = false;
    usoLateral = Date.now();
    lateral.webContents.once('did-finish-load', () => avisarSincronizacao());
    lateral.webContents.loadURL('app://huroh/lateral.html');
}

setInterval(() => {
    if (!lateralDorme && Date.now() - usoLateral > DORMIR_LATERAL) adormecerLateral();
}, 60000);

function posicionarLateral() {
    if (!lateral) return;
    const area = screen.getPrimaryDisplay().workArea;
    lateral.setBounds({ x: area.x, y: area.y, width: LARGURA_LATERAL, height: area.height });
}

function lateralVisivel() {
    return Boolean(lateral && !lateral.isDestroyed() && lateral.isVisible());
}

function mostrarLateral(visivel) {
    if (visivel) {
        semLateral = false;
        if (!lateral || lateral.isDestroyed()) {
            guardarConfig({ lateral: true });
            return criarLateral(true);
        }
        tirarDaBarra(lateral);
        lateral.showInactive();
        lateral.setSkipTaskbar(true);
        apresentarLateral();
        vigiarRato();
    } else {
        lateral?.setIgnoreMouseEvents(true, { forward: true });
        lateral?.hide();
    }

    guardarConfig({ lateral: visivel });
    avisarLateral(visivel);
}

function avisarLateral(visivel = lateralVisivel()) {
    janela?.webContents.send('lateral-mudou', visivel);
    atualizarBandeja();
}


// widgets na área de trabalho
// ======================================================
// ficam por baixo das outras janelas; arrastam-se com o rato e a posição fica guardada
const WIDGETS = {
    saldo: { nome: 'Saldo do mês', pagina: 'widget-saldo.html', largura: 360, altura: 280, conta: true },
    perfil: { nome: 'Perfil', pagina: 'widget-perfil.html', largura: 400, altura: 204, conta: true },
    agenda: { nome: 'Agenda', pagina: 'widget-agenda.html', largura: 324, altura: 368, conta: true },
    movimentos: { nome: 'Movimentos do mês', pagina: 'widget-movimentos.html', largura: 320, altura: 300, conta: true },
    relogio: { nome: 'Relógio', pagina: 'widget-relogio.html', largura: 290, altura: 146 },
    tempo: { nome: 'Temperatura', pagina: 'widget-tempo.html', largura: 230, altura: 196 },
    bateria: { nome: 'Bateria', pagina: 'widget-bateria.html', largura: 174, altura: 174 },
};
const widgets = {};

function widgetsAbertos() {
    return Object.values(widgets).filter(widget => !widget.isDestroyed());
}

// só os widgets que mostram dados da conta é que sincronizam
function widgetsQueSincronizam() {
    return Object.entries(widgets)
        .filter(([nome, widget]) => WIDGETS[nome].conta && !widget.isDestroyed())
        .map(([, widget]) => widget);
}

function widgetAberto(nome) {
    return Boolean(widgets[nome] && !widgets[nome].isDestroyed());
}

function guardarWidget(nome, alteracoes) {
    const todos = lerConfig().widgets || {};
    guardarConfig({ widgets: { ...todos, [nome]: { ...todos[nome], ...alteracoes } } });
}

// cada widget tem o seu sítio na primeira vez (para não ficarem uns por cima dos outros);
// se o ecrã onde estava já não existe, volta a esse sítio
const SITIOS = {
    saldo: (area, largura) => ({ x: area.x + area.width - largura - 24, y: area.y + 24 }),
    movimentos: (area, largura) => ({ x: area.x + area.width - largura - 24, y: area.y + 316 }),
    perfil: (area, largura) => ({ x: area.x + area.width - largura - 24, y: area.y + 466 }),
    agenda: (area, largura) => ({ x: area.x + area.width - largura - 520, y: area.y + 24 }),
    relogio: (area, largura) => ({ x: area.x + Math.round((area.width - largura) / 2), y: area.y + 40 }),
    tempo: area => ({ x: area.x + 24, y: area.y + 24 }),
    bateria: area => ({ x: area.x + 24, y: area.y + 236 }),
};

// os widgets não saem da área de trabalho do ecrã onde estão e ficam a 8px da borda
// (a janela tem 12px transparentes à volta do cartão, por isso pode passar 4px para fora)
const FOLGA_BORDA = 8 - 12;

function limitesDoEcra(nome, x, y) {
    const { largura, altura } = WIDGETS[nome];
    const area = screen.getDisplayNearestPoint({ x: Math.round(x + largura / 2), y: Math.round(y + altura / 2) }).workArea;
    return {
        xMin: area.x + FOLGA_BORDA,
        xMax: area.x + area.width - largura - FOLGA_BORDA,
        yMin: area.y + FOLGA_BORDA,
        yMax: area.y + area.height - altura - FOLGA_BORDA,
    };
}

function dentroDoEcra(nome, x, y) {
    const { xMin, xMax, yMin, yMax } = limitesDoEcra(nome, x, y);
    return {
        x: Math.round(Math.min(Math.max(x, xMin), xMax)),
        y: Math.round(Math.min(Math.max(y, yMin), yMax)),
    };
}

function posicaoWidget(nome) {
    const { largura } = WIDGETS[nome];
    const { x, y } = lerConfig().widgets?.[nome] || {};
    const area = screen.getPrimaryDisplay().workArea;
    const canto = SITIOS[nome](area, largura);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return canto;

    const meio = { x: x + largura / 2, y: y + 30 };
    const dentro = screen.getAllDisplays().some(({ workArea: a }) =>
        meio.x >= a.x && meio.x <= a.x + a.width && meio.y >= a.y && meio.y <= a.y + a.height);
    return dentroDoEcra(nome, ...(dentro ? [x, y] : [canto.x, canto.y]));
}

function opcoesWidget(nome) {
    const { largura, altura } = WIDGETS[nome];
    const { x, y } = posicaoWidget(nome);
    return {
        x,
        y,
        width: largura,
        height: altura,
        minWidth: largura,
        maxWidth: largura,
        minHeight: altura,
        maxHeight: altura,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        hasShadow: false,
        focusable: false,
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            sandbox: true,
            spellcheck: false,
            additionalArguments: argumentos(),
        },
    };
}

function prepararWidget(nome, widget) {
    widgets[nome] = widget;

    let mostrado = false;
    const mostrar = () => {
        if (mostrado || widget.isDestroyed()) return;
        mostrado = true;
        tirarDaBarra(widget);
        widget.showInactive();
        widget.setSkipTaskbar(true);
        mandarParaFundo(widget);
        setTimeout(() => arrumarWidget(nome), 1500);
        avisarSincronizacao();
        avisarWidgets();
    };
    widget.once('ready-to-show', mostrar);
    widget.webContents.once('did-finish-load', () => setTimeout(mostrar, 300));

    widget.on('closed', () => {
        if (widgets[nome] === widget) delete widgets[nome];
        if (arrasto?.nome === nome) pararArrasto();
        avisarSincronizacao();
    });
}

function criarWidget(nome) {
    if (!WIDGETS[nome] || widgetAberto(nome) || aAbrir.has('widget-' + nome)) return;
    abrirLeve('widget-' + nome, 'app://huroh/' + WIDGETS[nome].pagina, opcoesWidget(nome), widget => prepararWidget(nome, widget),
        () => !widgetAberto(nome) && Boolean(lerConfig().widgets?.[nome]?.ligado));
}

function mostrarWidget(nome, visivel) {
    if (!WIDGETS[nome]) return;
    guardarWidget(nome, { ligado: visivel });
    if (visivel) criarWidget(nome);
    else widgets[nome]?.close();
    avisarWidgets();
}

function estadoWidgets() {
    return Object.fromEntries(Object.keys(WIDGETS).map(nome => [nome, widgetAberto(nome) || aAbrir.has('widget-' + nome)]));
}

function avisarWidgets() {
    janela?.webContents.send('widgets-mudou', estadoWidgets());
    atualizarBandeja();
}

function menuWidget(nome) {
    if (!widgetAberto(nome)) return;
    // os widgets são só para ver: a app abre-se pelo menu lateral ou pela bandeja
    Menu.buildFromTemplate([
        { label: 'Excluir widget', click: () => mostrarWidget(nome, false) },
    ]).popup({ window: widgets[nome] });
}


// arrastar: enquanto o botão do rato está carregado, a janela segue o rato
let arrasto = null;

function comecarArrasto(nome) {
    pararArrasto();
    if (!widgetAberto(nome)) return;
    const widget = widgets[nome];
    const { largura, altura } = WIDGETS[nome];
    const rato = screen.getCursorScreenPoint();
    const [x, y] = widget.getPosition();

    // no Windows com o ecrã em escala (125%, 150%...) o setPosition arredonda o tamanho e a janela ia crescendo;
    // com o setBounds o tamanho fica sempre o mesmo
    arrasto = {
        nome,
        relogio: setInterval(() => {
            if (widget.isDestroyed()) return pararArrasto();
            const agora = screen.getCursorScreenPoint();
            const sitio = dentroDoEcra(nome, agora.x - (rato.x - x), agora.y - (rato.y - y));
            widget.setBounds({ x: sitio.x, y: sitio.y, width: largura, height: altura });
        }, 16),
    };
}

function pararArrasto() {
    if (!arrasto) return;
    clearInterval(arrasto.relogio);
    const nome = arrasto.nome;
    const widget = widgets[nome];
    arrasto = null;
    if (widget && !widget.isDestroyed()) {
        const { largura, altura } = WIDGETS[nome];
        const [x, y] = widget.getPosition();
        widget.setBounds({ x, y, width: largura, height: altura });
        guardarWidget(nome, { x, y });
        mandarParaFundo(widget);
        arrumarWidget(nome);
    }
}


// os widgets não ficam por cima de ícones nem de outros widgets: vão para o sítio livre mais perto
// (só conta o cartão; a margem transparente de 12px à volta pode tocar noutras coisas)
function cartaoDe(x, y, nome) {
    const { largura, altura } = WIDGETS[nome];
    return { x: x + 12, y: y + 12, width: largura - 24, height: altura - 24 };
}

// entre dois widgets fica sempre um bocadinho de espaço
const ESPACO_ENTRE_WIDGETS = 10;

function alargar(caixa, margem) {
    return { x: caixa.x - margem, y: caixa.y - margem, width: caixa.width + margem * 2, height: caixa.height + margem * 2 };
}

function tocam(a, b) {
    return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function arrumarWidget(nome) {
    if (!widgetAberto(nome) || arrasto) return;
    const widget = widgets[nome];
    const icones = await lerIcones();
    if (!widgetAberto(nome) || arrasto?.nome === nome) return;

    const outros = Object.keys(widgets)
        .filter(outro => outro !== nome && widgetAberto(outro))
        .map(outro => {
            const [x, y] = widgets[outro].getPosition();
            return alargar(cartaoDe(x, y, outro), ESPACO_ENTRE_WIDGETS);
        });
    const ocupado = [...icones, ...outros];
    const livre = (x, y) => !ocupado.some(caixa => tocam(cartaoDe(x, y, nome), caixa));

    const [x, y] = widget.getPosition();
    if (livre(x, y)) return;

    // procura em anéis à volta do sítio onde foi largado, de 8 em 8 pixels
    const { largura, altura } = WIDGETS[nome];
    const { xMin, xMax, yMin, yMax } = limitesDoEcra(nome, x, y);
    let melhor = null;
    for (let px = xMin; px <= xMax; px += 8) {
        for (let py = yMin; py <= yMax; py += 8) {
            const distancia = Math.hypot(px - x, py - y);
            if ((!melhor || distancia < melhor.distancia) && livre(px, py)) melhor = { x: px, y: py, distancia };
        }
    }
    if (!melhor) return;

    widget.setBounds({ x: melhor.x, y: melhor.y, width: largura, height: altura });
    guardarWidget(nome, { x: melhor.x, y: melhor.y });
}


// no Windows os widgets ficam atrás das apps (no ambiente de trabalho, por baixo de qualquer janela aberta).
// Isso faz-se com as funções do próprio Windows, chamadas pela koffi sem processos extra; os ícones do ambiente
// de trabalho e o Bluetooth pedem-se a um PowerShell que abre, responde e fecha. Sem a koffi, fica um PowerShell
// aberto em segundo plano a fazer tudo (como nas versões anteriores)
let ajudanteFundo = null;
let semAjudante = process.platform !== 'win32';
const pedidosIcones = [];
let avisouIcones = false;

// pede ao Windows onde estão os ícones do ambiente de trabalho (se demorar ou não der, segue sem eles)
function lerIcones() {
    const direto = carregarWin32();
    const processo = direto ? null : ajudante();
    if (!direto && !processo) return Promise.resolve([]);
    return new Promise(resolver => {
        pedidosIcones.push(resolver);
        if (pedidosIcones.length === 1) {
            if (direto) perguntarUmaVez('icones');
            else processo.stdin.write('icones\n');
        }
        setTimeout(() => {
            const posicao = pedidosIcones.indexOf(resolver);
            if (posicao >= 0) {
                pedidosIcones.splice(posicao, 1);
                resolver([]);
            }
        }, direto ? 8000 : 3000);
    });
}

// no Windows 11 a imagem do ambiente de trabalho é desenhada à parte: uma janela posta no fundo de tudo (HWND_BOTTOM)
// continua a ver-se mas fica por baixo do ambiente de trabalho e deixa de receber o rato. Por isso o widget vai
// para logo acima do ambiente de trabalho: por baixo da primeira janela visível que não seja do Windows nem do HUROH
const CODIGO_FUNDO = `
$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class HurohFundo {
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr janela, IntPtr depois, int x, int y, int largura, int altura, uint opcoes);
    [DllImport("user32.dll")] static extern IntPtr FindWindow(string classe, string nome);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr janela, uint relacao);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr janela);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr janela, out uint processo);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr janela, StringBuilder classe, int tamanho);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr janela, int indice);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetWindowLongPtr(IntPtr janela, int indice, IntPtr valor);

    // janela de ferramenta: não aparece na barra de tarefas nem no Alt+Tab
    public static void Ferramenta(IntPtr janela) {
        long estilo = GetWindowLongPtr(janela, -20).ToInt64();
        long novo = (estilo | 0x80) & ~0x40000L;
        if (novo == estilo) return;
        SetWindowLongPtr(janela, -20, new IntPtr(novo));
        SetWindowPos(janela, IntPtr.Zero, 0, 0, 0, 0, 0x37);
    }

    public static void Fundo(IntPtr janela, uint huroh) {
        Ferramenta(janela);
        IntPtr ambiente = FindWindow("Progman", null);
        IntPtr acima = GetWindow(ambiente, 3);
        while (acima != IntPtr.Zero) {
            uint processo;
            GetWindowThreadProcessId(acima, out processo);
            StringBuilder classe = new StringBuilder(64);
            GetClassName(acima, classe, 64);
            // as janelas do HUROH que são ferramentas (widgets e menu lateral) não contam; a janela principal conta,
            // para os widgets ficarem sempre por baixo dela
            bool nossaFerramenta = processo == huroh && (GetWindowLongPtr(acima, -20).ToInt64() & 0x80) != 0;
            if (!nossaFerramenta && classe.ToString() != "WorkerW" && IsWindowVisible(acima)) break;
            acima = GetWindow(acima, 3);
        }
        SetWindowPos(janela, acima, 0, 0, 0, 0, 0x13);
    }

    // ícones do ambiente de trabalho: caixas "x,y,largura,altura" separadas por ";" (em pixels do ecrã)
    [ComImport, Guid("6D5140C1-7436-11CE-8034-00AA006009FA"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IServicos { [PreserveSig] int QueryService(ref Guid servico, ref Guid tipo, [MarshalAs(UnmanagedType.IUnknown)] out object resultado); }

    [ComImport, Guid("000214E2-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface INavegador {
        void GetWindow(out IntPtr janela); void ContextSensitiveHelp(bool ligado);
        void InsertMenusSB(IntPtr a, IntPtr b); void SetMenuSB(IntPtr a, IntPtr b, IntPtr c); void RemoveMenusSB(IntPtr a);
        void SetStatusTextSB(IntPtr a); void EnableModelessSB(bool a); void TranslateAcceleratorSB(IntPtr a, ushort b);
        void BrowseObject(IntPtr a, uint b); void GetViewStateStream(uint a, out IntPtr b); void GetControlWindow(uint a, out IntPtr b);
        void SendControlMsg(uint a, uint b, IntPtr c, IntPtr d, out IntPtr e);
        [PreserveSig] int QueryActiveShellView([MarshalAs(UnmanagedType.IUnknown)] out object vista);
    }

    [StructLayout(LayoutKind.Sequential)] public struct Ponto { public int X, Y; }

    [ComImport, Guid("cde725b0-ccc9-4519-917e-325d72fab4ce"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IVistaPasta {
        void GetCurrentViewMode(out uint modo); void SetCurrentViewMode(uint modo); void GetFolder(ref Guid tipo, out IntPtr pasta);
        [PreserveSig] int Item(int indice, out IntPtr item); [PreserveSig] int ItemCount(uint opcoes, out int quantos);
        void Items(uint opcoes, ref Guid tipo, out IntPtr itens); void GetSelectionMarkedItem(out int i); void GetFocusedItem(out int i);
        [PreserveSig] int GetItemPosition(IntPtr item, out Ponto ponto); [PreserveSig] int GetSpacing(out Ponto espaco);
        [PreserveSig] int GetDefaultSpacing(out Ponto espaco); [PreserveSig] int GetAutoArrange(); [PreserveSig] int SelectItem(int indice, uint opcoes);
        [PreserveSig] int SelectAndPositionItems(uint quantos, [MarshalAs(UnmanagedType.LPArray)] IntPtr[] itens,
            [MarshalAs(UnmanagedType.LPArray)] Ponto[] pontos, uint opcoes);
    }

    [DllImport("ole32.dll")] static extern void CoTaskMemFree(IntPtr memoria);

    static IVistaPasta Pasta() {
        Type tipo = Type.GetTypeFromCLSID(new Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39"));
        object janelas = Activator.CreateInstance(tipo);
        object[] argumentos = new object[] { 0, new object(), 8, 0, 1 };
        var modificador = new System.Reflection.ParameterModifier(5);
        modificador[3] = true;
        object ambiente = tipo.InvokeMember("FindWindowSW", System.Reflection.BindingFlags.InvokeMethod, null, janelas, argumentos,
            new System.Reflection.ParameterModifier[] { modificador }, null, null);

        Guid topo = new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837");
        Guid tipoNavegador = typeof(INavegador).GUID;
        object navegador;
        ((IServicos)ambiente).QueryService(ref topo, ref tipoNavegador, out navegador);
        object vista;
        ((INavegador)navegador).QueryActiveShellView(out vista);
        return (IVistaPasta)vista;
    }

    public static string Icones() {
        IVistaPasta pasta = Pasta();
        Ponto espaco;
        pasta.GetSpacing(out espaco);
        int quantos;
        pasta.ItemCount(2, out quantos);
        var caixas = new StringBuilder();
        for (int i = 0; i < quantos; i++) {
            IntPtr item;
            if (pasta.Item(i, out item) != 0) continue;
            Ponto ponto;
            if (pasta.GetItemPosition(item, out ponto) == 0) {
                if (caixas.Length > 0) caixas.Append(';');
                caixas.Append(ponto.X + "," + ponto.Y + "," + espaco.X + "," + espaco.Y);
            }
            CoTaskMemFree(item);
        }
        return caixas.ToString();
    }

    // bateria dos aparelhos Bluetooth, lida com a SetupAPI do Windows: é o mesmo valor que aparece nas
    // Definições > Bluetooth. A bateria pode estar num dos serviços do aparelho (ex.: "Hands-Free AG");
    // o nome vem do nó principal do aparelho (BTHENUM\DEV_... ou BTHLE\DEV_...), juntando pelo endereço
    [StructLayout(LayoutKind.Sequential)] struct DadosAparelho { public uint Tamanho; public Guid Classe; public uint Instancia; public IntPtr Reservado; }
    [StructLayout(LayoutKind.Sequential)] struct ChavePropriedade { public Guid Grupo; public uint Numero; }
    [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevsW(IntPtr classe, string enumerador, IntPtr pai, uint opcoes);
    [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInfo(IntPtr lista, uint indice, ref DadosAparelho dados);
    [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInstanceIdW(IntPtr lista, ref DadosAparelho dados, StringBuilder id, int tamanho, out int preciso);
    [DllImport("setupapi.dll")] static extern bool SetupDiGetDevicePropertyW(IntPtr lista, ref DadosAparelho dados, ref ChavePropriedade chave, out uint tipo, byte[] valor, int tamanho, out int preciso, uint opcoes);
    [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr lista);

    static byte[] Propriedade(IntPtr lista, ref DadosAparelho dados, string grupo, uint numero, out uint tipo) {
        var chave = new ChavePropriedade { Grupo = new Guid(grupo), Numero = numero };
        byte[] valor = new byte[512];
        int preciso;
        if (!SetupDiGetDevicePropertyW(lista, ref dados, ref chave, out tipo, valor, valor.Length, out preciso, 0)) return null;
        Array.Resize(ref valor, preciso);
        return valor;
    }

    static string Texto(byte[] valor) {
        return valor == null ? null : Encoding.Unicode.GetString(valor).TrimEnd((char)0);
    }

    static string Endereco(string id) {
        var m = System.Text.RegularExpressions.Regex.Match(id, "DEV_([0-9A-F]{12})", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        if (!m.Success) m = System.Text.RegularExpressions.Regex.Match(id, "&([0-9A-F]{12})(_|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        return m.Success ? m.Groups[1].Value.ToUpperInvariant() : null;
    }

    public static string Bluetooth() {
        const string BATERIA = "104EA319-6EE2-4701-BD47-8DDBF425BBE5";
        const string LIGADO = "83DA6326-97A6-4088-9453-A1923F573B29";
        const string NOME = "A45C254E-DF1C-4EFD-8020-67D146A850E0";
        var nomes = new System.Collections.Generic.Dictionary<string, string>();
        var desligados = new System.Collections.Generic.HashSet<string>();
        var baterias = new System.Collections.Generic.Dictionary<string, int>();
        var nomesServico = new System.Collections.Generic.Dictionary<string, string>();

        IntPtr lista = SetupDiGetClassDevsW(IntPtr.Zero, null, IntPtr.Zero, 0x2 | 0x4);
        if (lista == new IntPtr(-1)) return "";
        try {
            var dados = new DadosAparelho { Tamanho = (uint)Marshal.SizeOf(typeof(DadosAparelho)) };
            for (uint i = 0; SetupDiEnumDeviceInfo(lista, i, ref dados); i++) {
                var id = new StringBuilder(512);
                int preciso;
                if (!SetupDiGetDeviceInstanceIdW(lista, ref dados, id, id.Capacity, out preciso)) continue;
                string instancia = id.ToString().ToUpperInvariant();
                if (!instancia.StartsWith("BTH")) continue;
                string endereco = Endereco(instancia);
                if (endereco == null) continue;

                uint tipo;
                string nome = Texto(Propriedade(lista, ref dados, NOME, 14, out tipo)) ?? Texto(Propriedade(lista, ref dados, NOME, 2, out tipo));
                bool principal = instancia.StartsWith(@"BTHENUM\\DEV_") || instancia.StartsWith(@"BTHLE\\DEV_");
                if (principal) {
                    if (!string.IsNullOrEmpty(nome)) nomes[endereco] = nome;
                    byte[] ligado = Propriedade(lista, ref dados, LIGADO, 15, out tipo);
                    if (ligado != null && ligado.Length > 0 && ligado[0] == 0) desligados.Add(endereco);
                }

                byte[] bateria = Propriedade(lista, ref dados, BATERIA, 2, out tipo);
                if (bateria != null && bateria.Length > 0 && bateria[0] <= 100) {
                    baterias[endereco] = bateria[0];
                    if (!string.IsNullOrEmpty(nome) && !nomesServico.ContainsKey(endereco)) nomesServico[endereco] = nome;
                }
            }
        } finally {
            SetupDiDestroyDeviceInfoList(lista);
        }

        var saida = new System.Collections.Generic.List<string>();
        foreach (var par in baterias) {
            if (desligados.Contains(par.Key)) continue;
            string nome;
            if (!nomes.TryGetValue(par.Key, out nome)) nomesServico.TryGetValue(par.Key, out nome);
            if (string.IsNullOrEmpty(nome)) nome = "Bluetooth";
            nome = System.Text.RegularExpressions.Regex.Replace(nome, @"\\s+(Hands-Free( AG)?( Audio)?|Avrcp Transport|Stereo|LE)$", "");
            nome = nome.Replace("|", " ").Replace(";", " ").Trim();
            saida.Add(nome + "|" + par.Value);
        }
        return string.Join(";", saida.ToArray());
    }

    static int[] Caixa(string texto) {
        string[] partes = texto.Split(',');
        return new int[] { int.Parse(partes[0]), int.Parse(partes[1]), int.Parse(partes[2]), int.Parse(partes[3]) };
    }

    static bool Tocam(int[] a, int[] b) {
        return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
    }

    // ícones que ficaram por baixo de um widget (ex.: um ficheiro novo no ambiente de trabalho) vão para o lugar livre
    // mais perto, em colunas como o Windows os arruma. Recebe "área|widget;widget" em pixels do ecrã.
    // Com "Organizar ícones automaticamente" ligado o Windows não deixa mudar ícones de sítio: responde "auto"
    public static string Livrar(string texto) {
        string[] metades = texto.Split('|');
        int[] area = Caixa(metades[0]);
        var widgets = new System.Collections.Generic.List<int[]>();
        foreach (string parte in metades[1].Split(';')) if (parte.Length > 0) widgets.Add(Caixa(parte));

        IVistaPasta pasta = Pasta();
        if (pasta.GetAutoArrange() == 0) return "auto";
        Ponto espaco;
        pasta.GetSpacing(out espaco);
        int quantos;
        pasta.ItemCount(2, out quantos);

        var itens = new IntPtr[quantos];
        var caixas = new int[quantos][];
        int x0 = int.MaxValue, y0 = int.MaxValue;
        for (int i = 0; i < quantos; i++) {
            Ponto ponto;
            if (pasta.Item(i, out itens[i]) != 0 || pasta.GetItemPosition(itens[i], out ponto) != 0) continue;
            caixas[i] = new int[] { ponto.X, ponto.Y, espaco.X, espaco.Y };
            x0 = Math.Min(x0, ponto.X);
            y0 = Math.Min(y0, ponto.Y);
        }
        if (x0 == int.MaxValue) { x0 = area[0]; y0 = area[1]; }

        int movidos = 0;
        for (int i = 0; i < quantos; i++) {
            if (caixas[i] == null || !widgets.Exists(w => Tocam(caixas[i], w))) continue;
            int[] livre = null;
            for (int x = x0; livre == null && x + espaco.X <= area[0] + area[2]; x += espaco.X) {
                for (int y = y0; y + espaco.Y <= area[1] + area[3]; y += espaco.Y) {
                    int[] celula = new int[] { x, y, espaco.X, espaco.Y };
                    if (widgets.Exists(w => Tocam(celula, w))) continue;
                    if (Array.Exists(caixas, c => c != null && Tocam(celula, c))) continue;
                    livre = celula;
                    break;
                }
            }
            if (livre == null) continue;
            if (pasta.SelectAndPositionItems(1, new IntPtr[] { itens[i] }, new Ponto[] { new Ponto { X = livre[0], Y = livre[1] } }, 0x80) == 0) {
                caixas[i] = livre;
                movidos++;
            }
        }
        foreach (IntPtr item in itens) if (item != IntPtr.Zero) CoTaskMemFree(item);
        return movidos.ToString();
    }
}
'@
while ($null -ne ($linha = [Console]::In.ReadLine())) {
    $partes = $linha.Split(' ')
    if ($partes[0] -eq 'icones') {
        # se não der para ler os ícones, responde vazio (os widgets ficam onde forem largados)
        try { $caixas = [HurohFundo]::Icones() } catch { [Console]::Out.WriteLine('iconeserro ' + $_.Exception.Message); $caixas = '' }
        [Console]::Out.WriteLine('icones ' + $caixas)
        [Console]::Out.Flush()
        continue
    }
    if ($partes[0] -eq 'livrar') {
        try { $resposta = [HurohFundo]::Livrar($partes[1]) } catch { $resposta = 'erro ' + $_.Exception.Message }
        [Console]::Out.WriteLine('livrar ' + $resposta)
        [Console]::Out.Flush()
        continue
    }
    if ($partes[0] -eq 'bluetooth') {
        # bateria dos aparelhos Bluetooth ligados: "nome|percentagem" separados por ";"
        try { $aparelhos = [HurohFundo]::Bluetooth() } catch { $aparelhos = ''; [Console]::Out.WriteLine('bluetootherro ' + $_.Exception.Message) }
        [Console]::Out.WriteLine('bluetooth ' + $aparelhos)
        [Console]::Out.Flush()
        continue
    }
    if ($partes[0] -eq 'ferramenta') {
        try { [HurohFundo]::Ferramenta([IntPtr][long]$partes[1]) } catch { [Console]::Error.WriteLine($_.Exception.Message) }
        continue
    }
    try {
        [HurohFundo]::Fundo([IntPtr][long]$partes[0], [uint32]$partes[1])
    } catch {
        [Console]::Error.WriteLine($_.Exception.Message)
    }
}`;

// respostas do PowerShell: ícones e aparelhos Bluetooth
function tratarRespostas(linhas) {
    linhas.filter(linha => linha.startsWith('livrar ')).forEach(linha => {
        const resposta = linha.slice(7);
        // com "Organizar ícones automaticamente" os ícones não mudam de sítio: quem sai da frente são os widgets
        if (resposta === 'auto') widgetsAbertos().forEach(widget => arrumarWidget(nomeDoWidget(widget)));
        else if (resposta.startsWith('erro')) console.log('[widgets] não deu para tirar os ícones de baixo dos widgets: ' + resposta.slice(5));
    });
    linhas.filter(linha => linha.startsWith('bluetootherro ')).forEach(linha => console.log('[widgets] não deu para ler o Bluetooth: ' + linha.slice(14)));
    linhas.filter(linha => linha === 'bluetooth' || linha.startsWith('bluetooth ')).forEach(linha => recebeuBluetooth(linha.slice(10)));
    linhas.filter(linha => linha.startsWith('iconeserro') && !avisouIcones).forEach(linha => {
        avisouIcones = true;
        console.log('[widgets] não deu para ler os ícones do ambiente de trabalho: ' + linha.slice(11));
    });
    linhas.filter(linha => linha.startsWith('icones ') || linha === 'icones').forEach(linha => {
        const caixas = linha.slice(7).split(';').filter(Boolean).map(caixa => {
            const [x, y, width, height] = caixa.split(',').map(Number);
            return screen.screenToDipRect(null, { x, y, width, height });
        });
        if (!avisouIcones && caixas.length) {
            avisouIcones = true;
            console.log(`[widgets] ${caixas.length} ícones no ambiente de trabalho; os widgets não ficam por cima deles`);
        }
        pedidosIcones.splice(0).forEach(resolver => resolver(caixas));
    });
}

// o código do PowerShell vai num ficheiro .ps1 na pasta temporária: passado na linha de comandos
// (-EncodedCommand) já passava do limite de 32 767 caracteres do Windows e o PowerShell nem abria
let scriptPowerShell = null;

function argumentosPowerShell() {
    if (!scriptPowerShell) {
        scriptPowerShell = path.join(app.getPath('temp'), 'huroh-ajudante.ps1');
        // com BOM, para o PowerShell 5 ler bem os acentos
        fs.writeFileSync(scriptPowerShell, '\ufeff' + CODIGO_FUNDO, 'utf8');
    }
    return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPowerShell];
}

// abre um PowerShell só para uma pergunta: responde e fecha (o C# demora ~1 s a compilar, por isso é só
// para os ícones e o Bluetooth, que se pedem de vez em quando)
const aPerguntar = new Set();

function perguntarUmaVez(comando) {
    if (aPerguntar.has(comando)) return;
    aPerguntar.add(comando);
    let saida = '';
    try {
        const processo = spawn('powershell.exe', argumentosPowerShell(), {
            windowsHide: true,
            stdio: ['pipe', 'pipe', 'pipe'],
        });
        let erros = '';
        processo.stderr.on('data', dados => { erros += dados; });
        const acabar = () => {
            if (!aPerguntar.has(comando)) return;
            aPerguntar.delete(comando);
            const nome = comando.split(' ')[0];
            if (!saida.split(/\r?\n/).some(linha => linha.startsWith(nome))) {
                const erro = erros.match(/<S S="Error">([^<]*)/);
                console.log(`[widgets] o PowerShell não respondeu a "${nome}"` + (erro ? ': ' + erro[1].replace(/_x000D__x000A_/g, ' ').trim() : ''));
            }
            tratarRespostas(saida.split(/\r?\n/));
        };
        const limite = setTimeout(() => {
            try { processo.kill(); } catch {}
        }, 15000);
        processo.stdout.on('data', dados => { saida += dados; });
        processo.on('close', () => {
            clearTimeout(limite);
            acabar();
        });
        processo.on('error', acabar);
        processo.stdin.on('error', () => {});
        processo.stdin.end(comando + '\n');
    } catch (erro) {
        aPerguntar.delete(comando);
        console.log(`[widgets] não deu para abrir o PowerShell para "${comando.split(' ')[0]}": ${erro.message}`);
        tratarRespostas([]);
    }
}

function ajudante() {
    if (semAjudante) return null;
    if (ajudanteFundo) return ajudanteFundo;

    try {
        ajudanteFundo = spawn('powershell.exe', argumentosPowerShell(), {
            windowsHide: true,
            stdio: ['pipe', 'pipe', 'pipe'],
        });
    } catch {
        semAjudante = true;
        return null;
    }

    // se o PowerShell der erro ou fechar, desiste de vez e os widgets ficam como janelas normais
    const desistir = motivo => {
        if (semAjudante) return;
        semAjudante = true;
        if (!aSair) console.log('[widgets] não deu para pôr os widgets atrás das apps: ' + motivo);
        try { ajudanteFundo?.kill(); } catch {}
        ajudanteFundo = null;
        pedidosIcones.splice(0).forEach(resolver => resolver([]));
    };
    // o PowerShell manda as barras de progresso pelo canal de erros ("#< CLIXML"); só conta como erro se for mesmo um
    ajudanteFundo.stderr.on('data', dados => {
        const texto = String(dados);
        if (texto.includes('CLIXML') && !texto.includes('S="Error"')) return;
        const erro = texto.match(/<S S="Error">([^<]*)/);
        desistir((erro ? erro[1].replace(/_x000D__x000A_/g, ' ') : texto).trim().split(/\r?\n/)[0]);
    });
    let resto = '';
    ajudanteFundo.stdout.on('data', dados => {
        const linhas = (resto + dados).split(/\r?\n/);
        resto = linhas.pop();
        tratarRespostas(linhas);
    });
    ajudanteFundo.on('error', erro => desistir(erro.message));
    ajudanteFundo.on('exit', codigo => desistir('o PowerShell fechou (código ' + codigo + ')'));
    ajudanteFundo.stdin.on('error', () => {});
    return ajudanteFundo;
}

// aparelhos Bluetooth para o widget da bateria: lidos de minuto a minuto, só enquanto o widget está aberto
let aparelhosBluetooth = [];
let relogioBluetooth = null;

let avisouBluetooth = false;

function recebeuBluetooth(texto) {
    if (!avisouBluetooth) {
        avisouBluetooth = true;
        const quantos = texto.split(';').filter(Boolean).length;
        console.log(`[widgets] ${quantos} aparelho(s) Bluetooth com bateria`);
    }
    const novos = texto.split(';').filter(Boolean).map(parte => {
        const [nome, nivel] = parte.split('|');
        return { nome: nome.trim(), nivel: Math.max(0, Math.min(100, Number(nivel) || 0)) };
    }).filter(aparelho => aparelho.nome).slice(0, 4);
    if (JSON.stringify(novos) === JSON.stringify(aparelhosBluetooth)) return;
    aparelhosBluetooth = novos;
    widgets.bateria?.webContents.send('bluetooth-mudou', aparelhosBluetooth);
}

// um ficheiro novo no ambiente de trabalho (uma transferência, por exemplo) pode ir parar ao lugar de um widget:
// quando a pasta muda, os ícones que ficaram por baixo de um widget vão para o lugar livre mais perto
function nomeDoWidget(widget) {
    return Object.keys(widgets).find(nome => widgets[nome] === widget);
}

function livrarIcones() {
    const abertos = Object.keys(widgets).filter(widgetAberto);
    if (!abertos.length || process.platform !== 'win32') return;
    const emPixels = caixa => {
        const { x, y, width, height } = screen.dipToScreenRect(null, caixa);
        return [x, y, width, height].map(Math.round).join(',');
    };
    const caixas = abertos.map(nome => {
        const [x, y] = widgets[nome].getPosition();
        return emPixels(cartaoDe(x, y, nome));
    });
    const comando = `livrar ${emPixels(screen.getPrimaryDisplay().workArea)}|${caixas.join(';')}`;
    if (carregarWin32()) perguntarUmaVez(comando);
    else ajudante()?.stdin.write(comando + '\n');
}

function vigiarAmbienteDeTrabalho() {
    if (process.platform !== 'win32') return;
    let espera = null;
    const pastas = [app.getPath('desktop'), path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop')];
    pastas.forEach(pasta => {
        try {
            fs.watch(pasta, () => {
                clearTimeout(espera);
                // o Windows demora um bocadinho a pôr o ícone novo no sítio
                espera = setTimeout(livrarIcones, 2000);
            });
        } catch {}
    });
}

function vigiarBluetooth() {
    const pedir = () => {
        if (!widgetAberto('bateria')) {
            clearInterval(relogioBluetooth);
            relogioBluetooth = null;
            return;
        }
        if (carregarWin32()) perguntarUmaVez('bluetooth');
        else ajudante()?.stdin.write('bluetooth\n');
    };
    if (relogioBluetooth) return pedir();
    pedir();
    relogioBluetooth = setInterval(pedir, 60000);
}

function numeroJanela(janelaHuroh) {
    const pega = janelaHuroh.getNativeWindowHandle();
    return pega.length >= 8 ? pega.readBigUInt64LE(0) : BigInt(pega.readUInt32LE(0));
}

// funções do Windows (user32) chamadas diretamente pela koffi
let win32 = null;

function carregarWin32() {
    if (process.platform !== 'win32') return null;
    if (win32 !== null) return win32 || null;
    try {
        const koffi = require('koffi');
        const user32 = koffi.load('user32.dll');
        win32 = {
            FindWindowW: user32.func('intptr_t __stdcall FindWindowW(const char16_t *classe, const char16_t *nome)'),
            GetWindow: user32.func('intptr_t __stdcall GetWindow(intptr_t janela, uint32_t relacao)'),
            IsWindowVisible: user32.func('int __stdcall IsWindowVisible(intptr_t janela)'),
            GetWindowThreadProcessId: user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t janela, _Out_ uint32_t *processo)'),
            GetClassNameW: user32.func('int __stdcall GetClassNameW(intptr_t janela, void *classe, int tamanho)'),
            GetWindowLongPtrW: user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t janela, int indice)'),
            SetWindowLongPtrW: user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t janela, int indice, intptr_t valor)'),
            SetWindowPos: user32.func('int __stdcall SetWindowPos(intptr_t janela, intptr_t depois, int x, int y, int largura, int altura, uint32_t opcoes)'),
        };
    } catch (erro) {
        console.log('[widgets] sem a koffi; os widgets usam o PowerShell: ' + erro.message);
        win32 = false;
    }
    return win32 || null;
}

// janela de ferramenta: não aparece na barra de tarefas nem no Alt+Tab
// (faz-se antes de a janela aparecer, para a barra de tarefas nem chegar a criar o botão; esconder e voltar a
// mostrar a janela para o tirar depois fazia os widgets piscarem)
function ferramentaWin32(api, janela) {
    const estilo = BigInt(api.GetWindowLongPtrW(janela, -20));
    const novo = (estilo | 0x80n) & ~0x40000n;
    if (novo === estilo) return;
    api.SetWindowLongPtrW(janela, -20, novo);
    api.SetWindowPos(janela, 0, 0, 0, 0, 0, 0x37);
}

// o widget vai para logo acima do ambiente de trabalho: por baixo da primeira janela visível que não seja do Windows
// nem uma ferramenta do HUROH (widgets e menu lateral); a janela principal do HUROH conta, para ficar sempre por cima
function fundoWin32(api, janela) {
    ferramentaWin32(api, janela);
    const processo = [0];
    const classe = Buffer.alloc(128);
    let acima = api.GetWindow(api.FindWindowW('Progman', null), 3);
    while (acima) {
        api.GetWindowThreadProcessId(acima, processo);
        const letras = api.GetClassNameW(acima, classe, 64);
        const nome = classe.toString('utf16le', 0, Math.max(0, letras) * 2);
        const nossaFerramenta = processo[0] === process.pid && (BigInt(api.GetWindowLongPtrW(acima, -20)) & 0x80n) !== 0n;
        if (!nossaFerramenta && nome !== 'WorkerW' && api.IsWindowVisible(acima)) break;
        acima = api.GetWindow(acima, 3);
    }
    api.SetWindowPos(janela, acima || 0, 0, 0, 0, 0, 0x13);
}

function mandarParaFundo(widget) {
    if (!widget || widget.isDestroyed()) return;
    const api = carregarWin32();
    if (api) {
        try {
            fundoWin32(api, numeroJanela(widget));
        } catch (erro) {
            console.log('[widgets] não deu para pôr o widget atrás das apps: ' + erro.message);
        }
        return;
    }
    const processo = ajudante();
    if (!processo) return;
    processo.stdin.write(`${numeroJanela(widget)} ${process.pid}\n`);
}

// o menu lateral fica por cima de tudo, mas também não deve aparecer na barra de tarefas
function tirarDaBarra(janelaHuroh) {
    if (!janelaHuroh || janelaHuroh.isDestroyed()) return;
    const api = carregarWin32();
    if (api) {
        try {
            ferramentaWin32(api, numeroJanela(janelaHuroh));
        } catch {}
        return;
    }
    ajudante()?.stdin.write(`ferramenta ${numeroJanela(janelaHuroh)}\n`);
}

// o Windows às vezes traz uma janela para a frente (ao mostrar, ao arrastar, ao clicar):
// de 2 em 2 segundos os widgets voltam para trás das apps, para nunca ficarem por cima delas
setInterval(() => {
    if (!arrasto) widgetsAbertos().forEach(widget => mandarParaFundo(widget));
}, 2000);

app.on('will-quit', () => ajudanteFundo?.kill());


// tempo (Open-Meteo: grátis e sem conta; só recebe a cidade escolhida)
// ======================================================
const TEMPO_URL = 'https://api.open-meteo.com/v1/forecast';
const CIDADES_URL = 'https://geocoding-api.open-meteo.com/v1/search';
let tempoGuardado = null;

async function pedirJson(url) {
    const resposta = await net.fetch(url, { headers: { Accept: 'application/json' } });
    if (!resposta.ok) throw new Error('pedido falhou: ' + resposta.status);
    return resposta.json();
}

async function tempoAtual() {
    const cidade = lerConfig().cidade;
    if (!cidade || !Number.isFinite(cidade.lat) || !Number.isFinite(cidade.lon)) return { semCidade: true };

    const chave = `${cidade.lat},${cidade.lon}`;
    if (tempoGuardado?.chave === chave && Date.now() - tempoGuardado.quando < 10 * 60 * 1000) return tempoGuardado.dados;

    try {
        const parametros = new URLSearchParams({
            latitude: cidade.lat,
            longitude: cidade.lon,
            current: 'temperature_2m,weather_code,is_day',
            hourly: 'precipitation_probability',
            daily: 'temperature_2m_max,temperature_2m_min',
            forecast_hours: '12',
            forecast_days: '1',
            timezone: 'auto',
        });
        const dados = await pedirJson(`${TEMPO_URL}?${parametros}`);
        const probabilidades = dados.hourly?.precipitation_probability || [];
        const pct = Math.max(0, ...probabilidades.filter(Number.isFinite));

        const tempo = {
            cidade: cidade.nome,
            temperatura: Math.round(dados.current.temperature_2m),
            codigo: dados.current.weather_code,
            dia: dados.current.is_day === 1,
            maxima: Math.round(dados.daily.temperature_2m_max[0]),
            minima: Math.round(dados.daily.temperature_2m_min[0]),
            chuva: { pct, horas: Math.max(0, probabilidades.indexOf(pct)) },
        };
        tempoGuardado = { chave, quando: Date.now(), dados: tempo };
        return tempo;
    } catch {
        return tempoGuardado?.chave === chave ? tempoGuardado.dados : { erro: true, cidade: cidade.nome };
    }
}

async function procurarCidade(nome, idioma) {
    if (typeof nome !== 'string' || nome.trim().length < 2 || nome.length > 80) return [];
    const parametros = new URLSearchParams({
        name: nome.trim(),
        count: '5',
        language: ['pt', 'en', 'es'].includes(idioma) ? idioma : 'pt',
        format: 'json',
    });
    try {
        const dados = await pedirJson(`${CIDADES_URL}?${parametros}`);
        return (dados.results || []).map(local => ({
            nome: local.name,
            regiao: [local.admin1, local.country].filter(Boolean).join(', '),
            lat: local.latitude,
            lon: local.longitude,
        }));
    } catch {
        return null;
    }
}

function escolherCidade(cidade) {
    if (!cidade || typeof cidade.nome !== 'string' || !Number.isFinite(cidade.lat) || !Number.isFinite(cidade.lon)) return;
    guardarConfig({ cidade: { nome: cidade.nome.slice(0, 80), lat: cidade.lat, lon: cidade.lon } });
    tempoGuardado = null;
    widgets.tempo?.webContents.send('tempo-mudou');
}


// entrada: uma gota sai da janela principal e abre-se no menu lateral (a animação corre na própria página do menu)
// ======================================================
function apresentarLateral() {
    if (!lateral || lateral.isDestroyed()) return;
    if (lateralDorme) {
        acordarLateral();
        lateral.webContents.once('did-finish-load', () => setTimeout(apresentarLateral, 150));
        return;
    }

    const limites = lateral.getBounds();
    let origem = null;
    if (janela && janela.isVisible() && !janela.isMinimized() && !janela.webContents.getURL().includes('login.html')) {
        const caixa = janela.getBounds();
        origem = { x: caixa.x - limites.x, y: caixa.y + caixa.height / 2 - limites.y };
    }
    lateral.webContents.send('apresentar', origem);
}


// atualizações (pelos Releases do GitHub)
// ======================================================
// a app procura uma versão nova ao abrir e de 4 em 4 horas; com as atualizações automáticas ligadas,
// descarrega sozinha e instala quando a app fecha (ou já, se carregares em "Reiniciar e atualizar")
let atualizador = null;
const atualizacao = { estado: 'atualizada', nova: null, progresso: 0 };

function avisarAtualizacao(mudancas) {
    Object.assign(atualizacao, mudancas);
    janela?.webContents.send('atualizacao', estadoAtualizacao());
}

function estadoAtualizacao() {
    return {
        ...atualizacao,
        versao: app.getVersion(),
        auto: lerConfig().atualizacoesAuto !== false,
        disponivel: Boolean(atualizador),
    };
}

function prepararAtualizacoes() {
    if (!INSTALADA) return;

    try {
        ({ autoUpdater: atualizador } = require('electron-updater'));
    } catch {
        return;
    }

    const auto = lerConfig().atualizacoesAuto !== false;
    atualizador.autoDownload = auto;
    atualizador.autoInstallOnAppQuit = auto;

    atualizador.on('checking-for-update', () => avisarAtualizacao({ estado: 'a-procurar' }));
    atualizador.on('update-not-available', () => avisarAtualizacao({ estado: 'atualizada', nova: null }));
    atualizador.on('update-available', info => avisarAtualizacao({ estado: atualizador.autoDownload ? 'a-descarregar' : 'disponivel', nova: info.version, progresso: 0 }));
    atualizador.on('download-progress', info => avisarAtualizacao({ estado: 'a-descarregar', progresso: Math.round(info.percent) }));
    atualizador.on('update-downloaded', info => avisarAtualizacao({ estado: 'pronta', nova: info.version, progresso: 100 }));
    atualizador.on('error', () => avisarAtualizacao({ estado: 'erro' }));

    const procurar = () => atualizador.checkForUpdates().catch(() => avisarAtualizacao({ estado: 'erro' }));
    setTimeout(procurar, 8000);
    setInterval(procurar, 4 * 60 * 60 * 1000);
}

function mudarAtualizacoesAuto(ligado) {
    guardarConfig({ atualizacoesAuto: ligado });
    if (atualizador) {
        atualizador.autoDownload = ligado;
        atualizador.autoInstallOnAppQuit = ligado;
        if (ligado && atualizacao.estado === 'disponivel') atualizador.downloadUpdate().catch(() => {});
    }
    avisarAtualizacao({});
}

function procurarAtualizacao() {
    if (!atualizador) return;
    if (atualizacao.estado === 'disponivel') {
        avisarAtualizacao({ estado: 'a-descarregar', progresso: 0 });
        atualizador.downloadUpdate().catch(() => avisarAtualizacao({ estado: 'erro' }));
        return;
    }
    atualizador.checkForUpdates().catch(() => avisarAtualizacao({ estado: 'erro' }));
}

function instalarAtualizacao() {
    if (!atualizador || atualizacao.estado !== 'pronta') return;
    aSair = true;
    atualizador.quitAndInstall(true, true);
}


// iniciar com o Windows
// ======================================================
const CHAVE_ARRANQUE = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const ARRANQUE = process.argv.includes('--arranque');

function correrReg(argumentos) {
    return new Promise(resolver => {
        execFile('reg', argumentos, { windowsHide: true }, erro => resolver(!erro));
    });
}

function arranqueDisponivel() {
    return process.platform === 'win32';
}

// na app instalada é o HUROH.exe; a correr pelo run.bat é o Electron com a pasta da app
function comandoArranque() {
    const pasta = INSTALADA ? '' : ` "${app.getAppPath()}"`;
    return `"${process.execPath}"${pasta} --arranque`;
}

function lerArranque() {
    if (!arranqueDisponivel()) return Promise.resolve(false);
    return correrReg(['query', CHAVE_ARRANQUE, '/v', 'HUROH']);
}

// o que abre ao ligar o computador: a janela, o menu lateral e os widgets, cada um à escolha
// (quem já tinha o arranque ligado numa versão anterior fica com o menu lateral e os widgets)
const PARTES_ARRANQUE = ['janela', 'lateral', 'widgets'];

function opcoesArranque() {
    const guardadas = lerConfig().arranque || {};
    return {
        janela: guardadas.janela ?? false,
        lateral: guardadas.lateral ?? true,
        widgets: guardadas.widgets ?? true,
    };
}

async function estadoArranque() {
    if (!(await lerArranque())) return { janela: false, lateral: false, widgets: false };
    return opcoesArranque();
}

async function mudarArranque(alteracoes) {
    if (!arranqueDisponivel()) return estadoArranque();
    const novo = await estadoArranque();
    PARTES_ARRANQUE.forEach(parte => {
        if (typeof alteracoes?.[parte] === 'boolean') novo[parte] = alteracoes[parte];
    });
    guardarConfig({ arranque: novo });

    // o Windows só abre o HUROH se houver alguma coisa para abrir
    if (Object.values(novo).some(Boolean)) {
        await correrReg(['add', CHAVE_ARRANQUE, '/v', 'HUROH', '/t', 'REG_SZ', '/d', comandoArranque(), '/f']);
    } else {
        await correrReg(['delete', CHAVE_ARRANQUE, '/v', 'HUROH', '/f']);
    }
    return estadoArranque();
}

// se a app mudou de sítio (atualização), o arranque passa a apontar para o sítio novo
async function atualizarArranque() {
    if (INSTALADA && await lerArranque()) {
        await correrReg(['add', CHAVE_ARRANQUE, '/v', 'HUROH', '/t', 'REG_SZ', '/d', comandoArranque(), '/f']);
    }
}


// bandeja
// ======================================================
function criarBandeja() {
    try {
        bandeja = new Tray(ICONE);
    } catch (erro) {
        console.log('Não foi possível criar o ícone na bandeja:', erro.message);
        return;
    }
    bandeja.setToolTip('HUROH');
    bandeja.on('click', () => mostrarJanela());
    atualizarBandeja();
}

function atualizarBandeja() {
    if (!bandeja) return;

    bandeja.setContextMenu(Menu.buildFromTemplate([
        { label: 'Abrir HUROH', click: () => mostrarJanela() },
        { label: 'Nova despesa', click: () => mostrarJanela('dashboard', 'despesa') },
        { type: 'separator' },
        {
            label: 'Menu lateral',
            type: 'checkbox',
            checked: lateralVisivel(),
            click: () => mostrarLateral(!lateralVisivel()),
        },
        {
            label: 'Widgets',
            // primeiro os da conta, depois os do PC
            submenu: [true, false].flatMap((conta, i) => [
                ...(i ? [{ type: 'separator' }] : []),
                ...Object.entries(WIDGETS).filter(([, widget]) => Boolean(widget.conta) === conta).map(([nome, widget]) => ({
                    label: widget.nome,
                    type: 'checkbox',
                    checked: widgetAberto(nome),
                    click: () => mostrarWidget(nome, !widgetAberto(nome)),
                })),
            ]),
        },
        { type: 'separator' },
        { label: 'Sair', click: () => app.quit() },
    ]));
}


// mensagens das páginas
// ======================================================
const PAGINAS = ['dashboard', 'financas', 'agenda', 'tarefas', 'widgets', 'definicoes'];
const ACOES = ['despesa', 'rendimento', 'tarefa', 'evento'];

// só as páginas da própria app podem falar com o Electron
function daApp(evento) {
    return Boolean(evento.senderFrame?.url.startsWith('app://huroh/'));
}

function ligarMensagens() {
    const ouvir = (canal, funcao) => ipcMain.on(canal, (evento, ...dados) => {
        if (daApp(evento)) funcao(evento, ...dados);
    });

    ouvir('abrir', (_evento, pagina, acao) => {
        mostrarJanela(PAGINAS.includes(pagina) ? pagina : null, ACOES.includes(acao) ? acao : null);
    });

    ouvir('rato-ativo', (evento, ativo) => {
        const origem = BrowserWindow.fromWebContents(evento.sender);
        if (origem === lateral) {
            lateralAtivo = Boolean(ativo);
            usoLateral = Date.now();
            lateral.setIgnoreMouseEvents(!ativo, { forward: true });
        }
    });

    ouvir('pagina-atual', (_evento, pagina) => {
        if (PAGINAS.includes(pagina)) lateral?.webContents.send('pagina-atual', pagina);
    });

    ouvir('mostrar-lateral', (_evento, visivel) => mostrarLateral(Boolean(visivel)));
    ipcMain.handle('estado-lateral', evento => daApp(evento) && lateralVisivel());
    // sem a janela principal aberta, é o menu lateral que mantém os dados em dia
    ipcMain.handle('sincronizar-sozinho', evento => daApp(evento) && BrowserWindow.fromWebContents(evento.sender) === quemSincroniza());

    // widgets: só o próprio widget se pode arrastar ou abrir o seu menu
    const doWidget = (evento, nome) => typeof nome === 'string' && widgetAberto(nome) &&
        BrowserWindow.fromWebContents(evento.sender) === widgets[nome];
    ouvir('arrastar-widget', (evento, nome, ativo) => {
        if (!doWidget(evento, nome)) return;
        if (ativo) comecarArrasto(nome);
        else pararArrasto();
    });
    ouvir('menu-widget', (evento, nome) => {
        if (doWidget(evento, nome)) menuWidget(nome);
    });
    ouvir('mostrar-widget', (_evento, nome, visivel) => {
        if (typeof nome === 'string' && Object.hasOwn(WIDGETS, nome)) mostrarWidget(nome, Boolean(visivel));
    });
    ipcMain.handle('estado-widgets', evento => daApp(evento) && estadoWidgets());
    ipcMain.handle('tempo', evento => daApp(evento) && tempoAtual());
    ipcMain.handle('bluetooth', evento => {
        if (!daApp(evento)) return [];
        vigiarBluetooth();
        return aparelhosBluetooth;
    });
    ipcMain.handle('procurar-cidade', (evento, nome, idioma) => daApp(evento) && procurarCidade(nome, idioma));
    ipcMain.handle('cidade', evento => daApp(evento) && (lerConfig().cidade?.nome || null));
    ouvir('escolher-cidade', (_evento, cidade) => escolherCidade(cidade));

    ouvir('sair', () => app.quit());

    ipcMain.handle('atualizacao-estado', evento => daApp(evento) && estadoAtualizacao());
    ouvir('atualizacao-auto', (_evento, ligado) => mudarAtualizacoesAuto(Boolean(ligado)));
    ouvir('atualizacao-procurar', () => procurarAtualizacao());
    ouvir('atualizacao-instalar', () => instalarAtualizacao());

    ouvir('janela-pronta', evento => {
        if (BrowserWindow.fromWebContents(evento.sender) === janela) mostrarPronta();
    });

    // o dashboard já abriu: agora cria-se o menu lateral (com a entrada)
    ouvir('app-pronta', evento => {
        if (BrowserWindow.fromWebContents(evento.sender) !== janela) return;
        if (!lateral && !semLateral) criarLateral(true);
        // a página e a ação pedidas quando a janela ainda estava fechada
        if (aoAbrirJanela) {
            const { pagina, acao } = aoAbrirJanela;
            aoAbrirJanela = null;
            if (pagina) janela.webContents.send('navegar', pagina);
            if (acao) janela.webContents.send('acao', acao);
        }
    });

    ipcMain.handle('arranque', (evento, alteracoes) => {
        if (!daApp(evento)) return null;
        return alteracoes && typeof alteracoes === 'object' ? mudarArranque(alteracoes) : estadoArranque();
    });
    ipcMain.handle('arranque-disponivel', evento => daApp(evento) && arranqueDisponivel());

    // só a janela principal guarda backups
    ipcMain.handle('guardar-backup', (evento, dia, conteudo) => {
        if (!daApp(evento) || BrowserWindow.fromWebContents(evento.sender) !== janela) return false;
        return guardarBackup(dia, conteudo);
    });

    ipcMain.handle('apagar-backups', evento => {
        if (!daApp(evento) || BrowserWindow.fromWebContents(evento.sender) !== janela) return false;
        return apagarBackups();
    });

    ipcMain.handle('google-preparar', evento => daApp(evento) && prepararGoogle(evento.sender));
    ouvir('google-abrir', (_evento, url) => abrirGoogle(url));
    ouvir('altura-login', (evento, altura) => {
        if (BrowserWindow.fromWebContents(evento.sender) === janela && Number.isFinite(altura)) ajustarAlturaLogin(altura);
    });

    ouvir('janela', (evento, acao) => {
        const origem = BrowserWindow.fromWebContents(evento.sender);
        if (origem !== janela) return;
        if (acao === 'minimizar') janela.minimize();
        if (acao === 'fechar') janela.close();
    });
}


// entrar com o Google
// ======================================================
// o login abre no navegador do PC; no fim o Supabase volta a arthrtx.github.io/HUROH/conta.html, que reencaminha para
// http://127.0.0.1:53682/google/<código>, onde esta pequena página entrega a sessão à app
const SUPABASE = 'https://mkcqjgvradohwlkunepi.supabase.co';
const PORTA_GOOGLE = 53682;
let servidorGoogle = null;

const PAGINA_GOOGLE = `<!doctype html><html lang="pt"><meta charset="utf-8"><title>HUROH</title>
<body style="font-family:system-ui,sans-serif;background:#111113;color:#f4f4f5;display:grid;place-items:center;height:100vh;margin:0">
<p id="t">A voltar para o HUROH...</p>
<script>
const corpo = location.hash.slice(1) + '&' + location.search.slice(1);
history.replaceState(null, '', location.pathname);
fetch(location.pathname + '/fim', { method: 'POST', body: corpo })
    .then(r => r.text()).then(texto => {
        document.getElementById('t').textContent = texto;
        setTimeout(() => window.close(), 1200);
    });
</script></body></html>`;

function fecharGoogle() {
    servidorGoogle?.close();
    servidorGoogle = null;
}

function prepararGoogle(destino) {
    fecharGoogle();
    const codigo = crypto.randomBytes(16).toString('hex');
    const caminho = `/google/${codigo}`;

    servidorGoogle = http.createServer((pedido, resposta) => {
        if (pedido.method === 'GET' && pedido.url.split('?')[0] === caminho) {
            resposta.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
            resposta.end(PAGINA_GOOGLE);
            return;
        }

        if (pedido.method !== 'POST' || pedido.url !== caminho + '/fim') {
            resposta.writeHead(404);
            resposta.end();
            return;
        }

        let corpo = '';
        pedido.on('data', parte => {
            corpo += parte;
            if (corpo.length > 20000) pedido.destroy();
        });
        pedido.on('end', () => {
            const dados = new URLSearchParams(corpo);
            const sessao = {
                access_token: dados.get('access_token'),
                refresh_token: dados.get('refresh_token'),
            };
            const correu = Boolean(sessao.access_token && sessao.refresh_token);

            resposta.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
            resposta.end(correu ? 'Pronto, já entraste no HUROH. Este separador pode ser fechado.' : 'Não foi possível entrar. Volta ao HUROH e tenta outra vez.');

            if (!destino.isDestroyed()) destino.send('google-resultado', correu ? sessao : null);
            mostrarJanela();
            fecharGoogle();
        });
    });

    servidorGoogle.on('error', () => {
        if (!destino.isDestroyed()) destino.send('google-resultado', null);
        fecharGoogle();
    });
    servidorGoogle.listen(PORTA_GOOGLE, '127.0.0.1');

    const este = servidorGoogle;
    setTimeout(() => { if (servidorGoogle === este) fecharGoogle(); }, 5 * 60 * 1000);

    // o Supabase só aceita voltar ao site do HUROH; a página conta.html reencaminha para aqui
    return `https://arthrtx.github.io/HUROH/conta.html?app=${encodeURIComponent(`http://127.0.0.1:${PORTA_GOOGLE}${caminho}`)}`;
}

function abrirGoogle(url) {
    if (servidorGoogle && typeof url === 'string' && url.startsWith(SUPABASE + '/auth/v1/authorize?')) {
        shell.openExternal(url);
    }
}


// backups
// ======================================================
const MAXIMO_BACKUPS = 14;

const TAMANHO_MAXIMO = 50 * 1024 * 1024;

function guardarBackup(dia, conteudo) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false;
    if (typeof conteudo !== 'string' || conteudo.length > TAMANHO_MAXIMO) return false;

    try {
        const pasta = path.join(app.getPath('documents'), 'HUROH', 'backups');
        fs.mkdirSync(pasta, { recursive: true });
        fs.writeFileSync(path.join(pasta, `huroh-${dia}.json`), conteudo, 'utf8');

        const antigos = fs.readdirSync(pasta)
            .filter(nome => /^huroh-\d{4}-\d{2}-\d{2}\.json$/.test(nome))
            .sort()
            .slice(0, -MAXIMO_BACKUPS);
        antigos.forEach(nome => fs.unlinkSync(path.join(pasta, nome)));
        return true;
    } catch (erro) {
        console.log('Não foi possível guardar o backup:', erro.message);
        return false;
    }
}


// ao apagar a conta, o utilizador pode apagar também os backups deste PC
function apagarBackups() {
    try {
        const pasta = path.join(app.getPath('documents'), 'HUROH', 'backups');
        fs.readdirSync(pasta)
            .filter(nome => /^huroh-\d{4}-\d{2}-\d{2}\.json$/.test(nome))
            .forEach(nome => fs.unlinkSync(path.join(pasta, nome)));
        return true;
    } catch {
        return false;
    }
}


// recarregar ao guardar
// ======================================================
let temporizador;

function vigiarAlteracoes() {
    try {
        fs.watch(PASTA_WEB, { recursive: true }, (_tipo, ficheiro) => {
            clearTimeout(temporizador);
            temporizador = setTimeout(() => {
                console.log(`[${new Date().toLocaleTimeString('pt-PT')}] alterado: ${ficheiro}, a recarregar`);
                janela?.webContents.reloadIgnoringCache();
                lateral?.webContents.reloadIgnoringCache();
                widgetsAbertos().forEach(widget => widget.webContents.reloadIgnoringCache());
            }, 300);
        });
    } catch {
        console.log('Não foi possível vigiar a pasta web; usa Ctrl+R para recarregar.');
    }
}
