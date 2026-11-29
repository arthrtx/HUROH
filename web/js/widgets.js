import { idioma, t } from './idioma.js';
import { aviso, escapar } from './utils.js';
import { TEMAS, escolhaWidgets, guardarTemaWidgets } from './temas.js';

const huroh = window.huroh;


// amostras da galeria
// ======================================================
async function amostraTempo() {
    const tempo = await huroh?.tempo?.();
    if (!tempo || tempo.semCidade || tempo.erro) return;
    document.getElementById('amostra-cidade').textContent = tempo.cidade;
    document.getElementById('amostra-graus').textContent = tempo.temperatura;
    document.getElementById('amostra-estado').textContent = `${t('Máx.')} ${tempo.maxima}° · ${t('Mín.')} ${tempo.minima}°`;
}

// cidade do widget da temperatura
// ======================================================
function ligarCidade() {
    const form = document.getElementById('form-cidade');
    const lista = document.getElementById('cidades');
    const atual = document.getElementById('cidade-atual');

    if (!huroh?.desktop) {
        form.classList.add('escondido');
        return;
    }

    const mostrarAtual = nome => {
        atual.textContent = nome ? `${t('Cidade:')} ${nome}` : t('Ainda não escolheste a cidade.');
    };
    huroh.cidade().then(mostrarAtual);

    let resultados = [];

    form.addEventListener('submit', async evento => {
        evento.preventDefault();
        const nome = form.cidade.value.trim();
        if (nome.length < 2) return;

        lista.innerHTML = `<p class="texto-suave">${escapar(t('A procurar...'))}</p>`;
        resultados = await huroh.procurarCidade(nome, idioma);

        if (resultados === null) {
            lista.innerHTML = `<p class="texto-suave">${escapar(t('Sem ligação à internet'))}</p>`;
            return;
        }
        if (!resultados.length) {
            lista.innerHTML = `<p class="texto-suave">${escapar(t('Não encontrei essa cidade.'))}</p>`;
            return;
        }

        lista.innerHTML = resultados.map((cidade, i) => `
            <button type="button" class="cidade-opcao" data-cidade="${i}">
                <strong>${escapar(cidade.nome)}</strong>
                <small>${escapar(cidade.regiao)}</small>
            </button>
        `).join('');
    });

    lista.addEventListener('click', evento => {
        const botao = evento.target.closest('[data-cidade]');
        const cidade = botao && resultados[Number(botao.dataset.cidade)];
        if (!cidade) return;

        huroh.escolherCidade(cidade);
        mostrarAtual(cidade.nome);
        lista.innerHTML = '';
        form.reset();
        setTimeout(amostraTempo, 300);
    });
}


// banner do widget do perfil
// ======================================================
// a imagem é reduzida e guardada neste PC (o widget lê-a daqui)
function reduzirImagem(ficheiro) {
    return new Promise((resolver, rejeitar) => {
        const imagem = new Image();
        const endereco = URL.createObjectURL(ficheiro);
        imagem.onload = () => {
            const escala = Math.min(1, 1200 / imagem.width, 420 / imagem.height);
            const tela = document.createElement('canvas');
            tela.width = Math.round(imagem.width * escala);
            tela.height = Math.round(imagem.height * escala);
            tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
            URL.revokeObjectURL(endereco);
            resolver(tela.toDataURL('image/jpeg', 0.85));
        };
        imagem.onerror = () => {
            URL.revokeObjectURL(endereco);
            rejeitar(new Error('imagem'));
        };
        imagem.src = endereco;
    });
}

function ligarBanner() {
    const entrada = document.getElementById('ficheiro-banner');
    const tirar = document.getElementById('tirar-banner');
    const recarregar = () => document.querySelector('iframe[src="widget-perfil.html"]')?.contentWindow?.location.reload();

    const mostrarTirar = () => {
        let tem = false;
        try {
            tem = Boolean(localStorage.getItem('banner-perfil'));
        } catch {}
        tirar.classList.toggle('escondido', !tem);
    };
    mostrarTirar();

    entrada.addEventListener('change', async () => {
        const ficheiro = entrada.files[0];
        entrada.value = '';
        if (!ficheiro) return;
        try {
            localStorage.setItem('banner-perfil', await reduzirImagem(ficheiro));
            aviso(t('Banner guardado.'));
        } catch {
            aviso(t('Não foi possível usar essa imagem.'), 'erro');
        }
        mostrarTirar();
        recarregar();
    });

    tirar.addEventListener('click', () => {
        try {
            localStorage.removeItem('banner-perfil');
        } catch {}
        mostrarTirar();
        recarregar();
    });
}


// ligar e desligar (só na app de computador)
// ======================================================
let ligados = {};

function mostrarEstado(estado) {
    ligados = estado || {};
    document.querySelectorAll('[data-alternar-widget]').forEach(chave => {
        const ligado = Boolean(ligados[chave.dataset.alternarWidget]);
        chave.setAttribute('aria-checked', String(ligado));
        chave.closest('.widget-galeria').classList.toggle('ligado', ligado);
    });
}

function ligarChaves() {
    if (!huroh?.desktop) {
        document.querySelectorAll('[data-alternar-widget]').forEach(chave => { chave.disabled = true; });
        return;
    }

    document.getElementById('widgets-so-pc').classList.add('escondido');
    document.querySelectorAll('[data-alternar-widget]').forEach(chave => {
        chave.addEventListener('click', () => {
            const nome = chave.dataset.alternarWidget;
            huroh.mostrarWidget(nome, !ligados[nome]);
        });
    });
    huroh.aoMudarWidgets(mostrarEstado);
    huroh.estadoWidgets().then(mostrarEstado);
}


// tema dos widgets (as amostras da galeria mudam sozinhas, são as próprias páginas dos widgets)
// ======================================================
function ligarTemaWidgets() {
    const caixa = document.querySelector('.tema-widgets-opcoes');
    const opcoes = [{ id: 'app', nome: t('Igual à app') }, ...TEMAS];

    caixa.innerHTML = opcoes.map(opcao => `
        <button type="button" class="tema-widgets-opcao" role="radio" aria-checked="false" data-tema-widgets="${opcao.id}">${escapar(opcao.nome)}</button>
    `).join('');

    const marcar = () => {
        const atual = escolhaWidgets();
        caixa.querySelectorAll('[data-tema-widgets]').forEach(botao => {
            botao.setAttribute('aria-checked', String(botao.dataset.temaWidgets === atual));
        });
    };

    caixa.querySelectorAll('[data-tema-widgets]').forEach(botao => {
        botao.addEventListener('click', () => {
            guardarTemaWidgets(botao.dataset.temaWidgets);
            marcar();
        });
    });
    window.addEventListener('storage', evento => {
        if (evento.key === 'tema-widgets') marcar();
    });
    marcar();
}


// início
// ======================================================
export function iniciarWidgets() {
    ligarTemaWidgets();
    ligarChaves();
    ligarCidade();
    ligarBanner();
    amostraTempo();
    setInterval(amostraTempo, 15 * 60 * 1000);

}
