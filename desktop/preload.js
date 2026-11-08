const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('huroh', {
    desktop: true,
    vidro: process.argv.includes('--huroh-vidro'),
    idiomaInstalacao: (process.argv.find(arg => arg.startsWith('--huroh-idioma=')) || '').split('=')[1] || null,

    abrir: (pagina, acao) => ipcRenderer.send('abrir', pagina, acao),
    ratoAtivo: ativo => ipcRenderer.send('rato-ativo', ativo),
    paginaAtual: pagina => ipcRenderer.send('pagina-atual', pagina),
    esconderLateral: () => ipcRenderer.send('mostrar-lateral', false),
    mostrarLateral: visivel => ipcRenderer.send('mostrar-lateral', visivel),
    estadoLateral: () => ipcRenderer.invoke('estado-lateral'),
    mostrarWidget: (nome, visivel) => ipcRenderer.send('mostrar-widget', nome, visivel),
    estadoWidgets: () => ipcRenderer.invoke('estado-widgets'),
    arrastarWidget: (nome, ativo) => ipcRenderer.send('arrastar-widget', nome, ativo),
    menuWidget: nome => ipcRenderer.send('menu-widget', nome),
    tempo: () => ipcRenderer.invoke('tempo'),
    procurarCidade: (nome, idioma) => ipcRenderer.invoke('procurar-cidade', nome, idioma),
    cidade: () => ipcRenderer.invoke('cidade'),
    escolherCidade: cidade => ipcRenderer.send('escolher-cidade', cidade),
    aoMudarTempo: funcao => ipcRenderer.on('tempo-mudou', () => funcao()),
    bluetooth: () => ipcRenderer.invoke('bluetooth'),
    aoMudarBluetooth: funcao => ipcRenderer.on('bluetooth-mudou', (_evento, aparelhos) => funcao(aparelhos)),
    sair: () => ipcRenderer.send('sair'),
    appPronta: () => ipcRenderer.send('app-pronta'),
    arranque: alteracoes => ipcRenderer.invoke('arranque', alteracoes),
    arranqueDisponivel: () => ipcRenderer.invoke('arranque-disponivel'),
    janela: acao => ipcRenderer.send('janela', acao),
    janelaPronta: () => ipcRenderer.send('janela-pronta'),
    atualizacao: () => ipcRenderer.invoke('atualizacao-estado'),
    atualizacaoAuto: ligado => ipcRenderer.send('atualizacao-auto', ligado),
    procurarAtualizacao: () => ipcRenderer.send('atualizacao-procurar'),
    instalarAtualizacao: () => ipcRenderer.send('atualizacao-instalar'),
    aoAtualizacao: funcao => ipcRenderer.on('atualizacao', (_evento, estado) => funcao(estado)),
    guardarBackup: (dia, conteudo) => ipcRenderer.invoke('guardar-backup', dia, conteudo),
    apagarBackups: () => ipcRenderer.invoke('apagar-backups'),
    prepararGoogle: () => ipcRenderer.invoke('google-preparar'),
    abrirGoogle: url => ipcRenderer.send('google-abrir', url),
    alturaLogin: altura => ipcRenderer.send('altura-login', altura),
    aoEntrarGoogle: funcao => ipcRenderer.on('google-resultado', (_evento, sessao) => funcao(sessao)),

    aoNavegar: funcao => ipcRenderer.on('navegar', (_evento, pagina) => funcao(pagina)),
    aoAcao: funcao => ipcRenderer.on('acao', (_evento, acao) => funcao(acao)),
    aoMudarPagina: funcao => ipcRenderer.on('pagina-atual', (_evento, pagina) => funcao(pagina)),
    aoRato: funcao => ipcRenderer.on('rato', (_evento, ponto) => funcao(ponto)),
    aoApresentar: funcao => ipcRenderer.on('apresentar', (_evento, origem) => funcao(origem)),
    aoEsconderJanela: funcao => ipcRenderer.on('janela-escondida', () => funcao()),
    aoMostrarJanela: funcao => ipcRenderer.on('janela-mostrada', () => funcao()),
    aoMudarLateral: funcao => ipcRenderer.on('lateral-mudou', (_evento, visivel) => funcao(visivel)),
    aoMudarWidgets: funcao => ipcRenderer.on('widgets-mudou', (_evento, estado) => funcao(estado)),
    sincronizarSozinho: () => ipcRenderer.invoke('sincronizar-sozinho'),
    aoSincronizarSozinho: funcao => ipcRenderer.on('sincronizar-sozinho', (_evento, ligado) => funcao(ligado)),
});


// os widgets e o menu lateral ficam abertos o dia todo: de 5 em 5 minutos larga a cache
// de imagens e letras que já não está a ser usada
if (/\/(widget-[a-z]+|lateral)\.html$/.test(location.pathname)) {
    setInterval(() => webFrame.clearCache(), 5 * 60 * 1000);
}
