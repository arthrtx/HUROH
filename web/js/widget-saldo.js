import { local, t } from './idioma.js';
import * as bd from './bd.js';
import { euros, formatoMoeda, intervaloDoMes } from './utils.js';
import { iniciarWidget } from './widget-base.js';
import { abrirConta, ajustarTamanho, primeiraMaiuscula } from './widget-conta.js';

iniciarWidget('saldo');


// saldo do mês, como um cartão do banco
// ======================================================
const semCentimos = formatoMoeda(0);
const chave = document.getElementById('mostrar');
let mes = null;

// o interruptor esconde os valores (para quando alguém está a olhar para o ecrã)
function lerVisivel() {
    try {
        return localStorage.getItem('saldo-escondido') !== '1';
    } catch {
        return true;
    }
}

function desenhar() {
    if (!mes) return;
    const visivel = lerVisivel();
    const agora = new Date();
    chave.setAttribute('aria-checked', String(visivel));

    document.getElementById('mes').textContent = primeiraMaiuscula(agora.toLocaleDateString(local, { month: 'long' }));

    const valor = document.getElementById('valor');
    valor.textContent = visivel ? euros(mes.saldo) : '•••••';
    ajustarTamanho(valor, 40);

    document.getElementById('detalhe').textContent = visivel
        ? `${t('Entrou')} ${semCentimos.format(mes.rendimentos)} · ${t('Saiu')} ${semCentimos.format(mes.despesas)}`
        : t('Valores escondidos');
}

chave.addEventListener('click', () => {
    try {
        localStorage.setItem('saldo-escondido', lerVisivel() ? '1' : '0');
    } catch {}
    desenhar();
});

window.addEventListener('storage', evento => {
    if (evento.key === 'saldo-escondido') desenhar();
});

abrirConta(async () => {
    const { inicio, fim } = intervaloDoMes();
    mes = await bd.resumoFinanceiro(inicio, fim);
    desenhar();
}, ['transactions']);
