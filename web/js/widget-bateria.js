import { t } from './idioma.js';
import { iniciarWidget } from './widget-base.js';

iniciarWidget('bateria');


// ícones
// ======================================================
const ICONES = {
    pc: '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/>',
    fones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
    rato: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/>',
    teclado: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    comando: '<path d="M7 9h10a4 4 0 0 1 3.9 4.9l-.6 2.6a2 2 0 0 1-3.5.8L15 15H9l-1.8 2.3a2 2 0 0 1-3.5-.8l-.6-2.6A4 4 0 0 1 7 9z"/><path d="M8 12v2M7 13h2M16 12h.01M17.5 13.5h.01"/>',
    telemovel: '<rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/>',
    relogio: '<rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3"/>',
    bluetooth: '<path d="m7 7 10 10-5 5V2l5 5L7 17"/>',
};

// pelo nome dá para adivinhar que aparelho é
function tipoDe(nome) {
    const texto = nome.toLowerCase();
    if (/bud|pod|fone|head|wh-|wf-|ear|auricular|jbl|beats|sound|audio/.test(texto) && !/iphone|smartphone/.test(texto)) return 'fones';
    if (/mouse|rato|mx (master|anywhere)|g\d{3}/.test(texto)) return 'rato';
    if (/keyboard|teclado|keys|k\d{3}/.test(texto)) return 'teclado';
    if (/controller|gamepad|xbox|dualsense|dualshock|comando|joy/.test(texto)) return 'comando';
    if (/watch|band|relógio|relogio/.test(texto)) return 'relogio';
    if (/iphone|galaxy|pixel|redmi|xiaomi|phone|telem/.test(texto)) return 'telemovel';
    return 'bluetooth';
}


// anéis
// ======================================================
// até 4 aparelhos Bluetooth; se houver lugar, o primeiro anel é a bateria do PC
const aneis = [...document.querySelectorAll('.anel')];
let pc = null;
let aparelhos = [];

function desenharAnel(anel, item) {
    anel.className = 'anel';
    anel.innerHTML = '';
    anel.removeAttribute('aria-label');
    anel.style.removeProperty('--pct');
    if (!item) return;

    anel.classList.add('com-dados');
    anel.classList.toggle('pouca', item.nivel <= 20 && !item.aCarregar);
    anel.style.setProperty('--pct', item.nivel);
    anel.setAttribute('aria-label', item.titulo);
    anel.innerHTML = `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true">${ICONES[item.tipo]}</svg><b>${item.nivel}%</b>`;
    if (item.aCarregar) {
        anel.insertAdjacentHTML('beforeend', '<svg class="raio" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/></svg>');
    }
}

function desenhar() {
    const bluetooth = aparelhos.slice(0, 4).map(aparelho => ({
        tipo: tipoDe(aparelho.nome),
        nivel: aparelho.nivel,
        titulo: `${aparelho.nome}: ${aparelho.nivel}%`,
    }));
    const lista = bluetooth.length < 4 && pc ? [pc, ...bluetooth] : bluetooth;
    aneis.forEach((anel, indice) => desenharAnel(anel, lista[indice]));
}


// bateria do PC
// ======================================================
// num PC de secretária não há bateria: o navegador diz 100% e a carregar, sem tempo para acabar
function lerPc(bateria) {
    const nivel = Math.round(bateria.level * 100);
    const semBateria = bateria.charging && nivel === 100 && bateria.chargingTime === 0 && bateria.dischargingTime === Infinity;
    pc = {
        tipo: 'pc',
        nivel,
        aCarregar: bateria.charging && !semBateria,
        titulo: semBateria ? t('Ligado à corrente') : `${t('Bateria')}: ${nivel}%`,
    };
    desenhar();
}

if (navigator.getBattery) {
    const bateria = await navigator.getBattery();
    lerPc(bateria);
    ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange']
        .forEach(nome => bateria.addEventListener(nome, () => lerPc(bateria)));
} else {
    lerPc({ level: 1, charging: true, chargingTime: 0, dischargingTime: Infinity });
}


// aparelhos Bluetooth (o HUROH lê-os no Windows de minuto a minuto)
// ======================================================
const huroh = window.huroh;
if (huroh?.bluetooth) {
    huroh.aoMudarBluetooth(lista => {
        aparelhos = Array.isArray(lista) ? lista : [];
        desenhar();
    });
    aparelhos = (await huroh.bluetooth()) || [];
    desenhar();
}
