import { MOEDAS, aviso, dataISO, escapar, moeda, mudarMoeda } from './utils.js';
import { idioma, mudarIdioma, t } from './idioma.js';
import { guardarNome, perfilAtual } from './perfil.js';
import { apagarConta, terminarSessao } from './sincronizar.js';
import { tudo } from './bd.js';

try {
    localStorage.removeItem('huroh-fundo');
    localStorage.removeItem('huroh-banner');
} catch {}


// foto
// ======================================================
export function reduzirImagem(ficheiro, largura, tipo = 'image/jpeg') {
    return new Promise((resolver, rejeitar) => {
        const imagem = new Image();
        imagem.onload = () => {
            const escala = Math.min(1, largura / imagem.width);
            const tela = document.createElement('canvas');
            tela.width = Math.round(imagem.width * escala);
            tela.height = Math.round(imagem.height * escala);
            tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
            URL.revokeObjectURL(imagem.src);
            resolver(tela.toDataURL(tipo, 0.82));
        };
        imagem.onerror = rejeitar;
        imagem.src = URL.createObjectURL(ficheiro);
    });
}


// moeda: só o símbolo dos valores
// ======================================================
function ligarMoeda() {
    const seletor = document.getElementById('seletor-moeda');
    seletor.innerHTML = Object.entries(MOEDAS).map(([codigo, nome]) => {
        const simbolo = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: codigo, currencyDisplay: 'narrowSymbol' })
            .formatToParts(0).find(parte => parte.type === 'currency')?.value || codigo;
        return `<option value="${codigo}">${escapar(t(nome))} (${escapar(simbolo)})</option>`;
    }).join('');
    seletor.value = moeda;
    seletor.addEventListener('change', () => mudarMoeda(seletor.value));
}


// início
// ======================================================
export function iniciarDefinicoes(utilizador, perfil) {
    document.querySelectorAll('[data-idioma]').forEach(botao => {
        botao.classList.toggle('ativo', botao.dataset.idioma === idioma);
        botao.addEventListener('click', () => {
            if (botao.dataset.idioma !== idioma) mudarIdioma(botao.dataset.idioma);
        });
    });

    ligarMoeda();

    const form = document.getElementById('form-perfil');
    form.nome.value = perfil.nome;
    document.getElementById('perfil-email').value = utilizador.email;

    form.addEventListener('submit', async evento => {
        evento.preventDefault();
        const ok = await guardarNome(form.nome.value.trim());
        aviso(ok ? 'Perfil guardado.' : 'Não foi possível guardar o nome.', ok ? 'ok' : 'erro');
    });

    document.getElementById('botao-sair').addEventListener('click', terminarSessao);
    ligarArranque();
    ligarDados(utilizador);
}


// os teus dados: exportar e apagar a conta
// ======================================================
async function exportarDados(utilizador) {
    const conteudo = {
        app: 'HUROH',
        exportado: new Date().toISOString(),
        conta: { id: utilizador.id, email: utilizador.email, nome: perfilAtual()?.nome || '' },
        tabelas: await tudo(),
    };

    const blob = new Blob([JSON.stringify(conteudo, null, 2)], { type: 'application/json' });
    const ligacao = document.createElement('a');
    ligacao.href = URL.createObjectURL(blob);
    ligacao.download = `huroh-dados-${dataISO()}.json`;
    ligacao.click();
    setTimeout(() => URL.revokeObjectURL(ligacao.href), 5000);
}

function ligarDados(utilizador) {
    const janela = document.getElementById('janela-apagar-conta');
    const form = document.getElementById('form-apagar-conta');
    const botaoApagar = form.querySelector('[type="submit"]');

    document.getElementById('exportar-dados').addEventListener('click', () => exportarDados(utilizador));

    document.getElementById('apagar-conta').addEventListener('click', () => {
        form.reset();
        botaoApagar.disabled = true;
        janela.showModal();
    });

    form.querySelector('[data-cancelar]').addEventListener('click', () => janela.close());
    form.confirmar.addEventListener('input', () => {
        botaoApagar.disabled = form.confirmar.value.trim().toUpperCase() !== 'APAGAR';
    });

    form.addEventListener('submit', async evento => {
        evento.preventDefault();
        botaoApagar.disabled = true;
        botaoApagar.textContent = t('A apagar...');
        try {
            await apagarConta(form.backups.checked);
        } catch (erro) {
            botaoApagar.disabled = false;
            botaoApagar.textContent = t('Apagar tudo');
            aviso(erro.message === 'sem-internet'
                ? 'Precisas de internet para apagar a conta.'
                : 'Não foi possível apagar a conta. Tenta outra vez.', 'erro');
        }
    });
}


// iniciar com o Windows: a janela e o menu lateral nas Definições, os widgets na página Widgets
// ======================================================
async function ligarArranque() {
    const huroh = window.huroh;
    if (!huroh?.arranqueDisponivel || !(await huroh.arranqueDisponivel())) return;

    const chaves = [...document.querySelectorAll('[data-arranque]')];
    const mostrar = estado => {
        if (!estado) return;
        chaves.forEach(chave => chave.setAttribute('aria-checked', String(Boolean(estado[chave.dataset.arranque]))));
    };

    mostrar(await huroh.arranque());
    document.querySelectorAll('[data-arranque-cartao]').forEach(cartao => cartao.classList.remove('escondido'));

    chaves.forEach(chave => chave.addEventListener('click', async () => {
        chaves.forEach(outra => { outra.disabled = true; });
        const ligado = chave.getAttribute('aria-checked') !== 'true';
        mostrar(await huroh.arranque({ [chave.dataset.arranque]: ligado }));
        chaves.forEach(outra => { outra.disabled = false; });
    }));
}
