import { MOEDAS, aviso, dataISO, escapar, moeda, mudarMoeda } from './utils.js';
export { reduzirImagem } from './utils.js';
import { idioma, mudarIdioma, t } from './idioma.js';
import { guardarNome, perfilAtual } from './perfil.js';
import { apagarTudo, conteudoDosDados, importarDados, lerFicheiroDeDados } from './dados.js';

try {
    localStorage.removeItem('huroh-fundo');
    localStorage.removeItem('huroh-banner');
} catch {}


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
export function iniciarDefinicoes(perfil) {
    document.querySelectorAll('[data-idioma]').forEach(botao => {
        botao.classList.toggle('ativo', botao.dataset.idioma === idioma);
        botao.addEventListener('click', () => {
            if (botao.dataset.idioma !== idioma) mudarIdioma(botao.dataset.idioma);
        });
    });

    ligarMoeda();

    const form = document.getElementById('form-perfil');
    form.nome.value = perfil.nome;

    form.addEventListener('submit', evento => {
        evento.preventDefault();
        const ok = guardarNome(form.nome.value.trim());
        aviso(ok ? 'Perfil guardado.' : 'Não foi possível guardar o nome.', ok ? 'ok' : 'erro');
    });

    ligarArranque();
    ligarDados();
}


// os teus dados: exportar, importar e apagar tudo
// ======================================================
async function exportarDados() {
    const blob = new Blob([await conteudoDosDados()], { type: 'application/json' });
    const ligacao = document.createElement('a');
    ligacao.href = URL.createObjectURL(blob);
    ligacao.download = `huroh-dados-${dataISO()}.json`;
    ligacao.click();
    setTimeout(() => URL.revokeObjectURL(ligacao.href), 5000);
}

async function importar(campo) {
    const ficheiro = campo.files[0];
    campo.value = '';
    if (!ficheiro) return;

    const tabelas = lerFicheiroDeDados(await ficheiro.text());
    if (!tabelas) {
        aviso('Esse ficheiro não tem dados do HUROH.', 'erro');
        return;
    }

    const total = Object.values(tabelas).reduce((soma, linhas) => soma + linhas.length, 0);
    if (!confirm(t('Os dados deste PC vão ser trocados pelos do ficheiro ({n} registos). Continuar?').replace('{n}', total))) return;

    try {
        await importarDados(tabelas);
        aviso('Dados importados.');
    } catch {
        aviso('Não foi possível importar os dados.', 'erro');
    }
}

function ligarDados() {
    const janela = document.getElementById('janela-apagar-dados');
    const form = document.getElementById('form-apagar-dados');
    const botaoApagar = form.querySelector('[type="submit"]');
    const campoImportar = document.getElementById('importar-dados');

    document.getElementById('exportar-dados').addEventListener('click', exportarDados);
    campoImportar.addEventListener('change', () => importar(campoImportar));

    document.getElementById('apagar-dados').addEventListener('click', () => {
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
            await apagarTudo(form.backups.checked);
        } catch {
            botaoApagar.disabled = false;
            botaoApagar.textContent = t('Apagar tudo');
            aviso('Não foi possível apagar os dados. Tenta outra vez.', 'erro');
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
