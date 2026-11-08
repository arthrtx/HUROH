import { idioma, t } from './idioma.js';
import { iniciarWidget } from './widget-base.js';

const huroh = window.huroh || {};

iniciarWidget('tempo');


// estado do tempo (códigos da Open-Meteo)
// ======================================================
const ICONES = {
    sol: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    lua: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    nuvens: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11 3.75 3.75 0 0 0 7 18.5z"/>',
    chuva: '<path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 7.5 3.75 3.75 0 0 0 7 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
    neve: '<path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 7.5 3.75 3.75 0 0 0 7 15z"/><path d="M8 19h.01M12 21h.01M16 19h.01"/>',
    trovoada: '<path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 7.5 3.75 3.75 0 0 0 7 15z"/><path d="M12.5 15.5 10.5 19h3l-2 3.5"/>',
    nevoeiro: '<path d="M4 9h16M3 13h18M5 17h14"/>',
};

function estado(codigo, dia) {
    if (codigo === 0) return { nome: 'Céu limpo', icone: dia ? 'sol' : 'lua' };
    if (codigo <= 2) return { nome: 'Pouco nublado', icone: dia ? 'sol' : 'lua' };
    if (codigo === 3) return { nome: 'Nublado', icone: 'nuvens' };
    if (codigo <= 48) return { nome: 'Nevoeiro', icone: 'nevoeiro' };
    if (codigo <= 57) return { nome: 'Chuvisco', icone: 'chuva' };
    if (codigo <= 67 || (codigo >= 80 && codigo <= 82)) return { nome: 'Chuva', icone: 'chuva' };
    if (codigo <= 77 || codigo === 85 || codigo === 86) return { nome: 'Neve', icone: 'neve' };
    return { nome: 'Trovoada', icone: 'trovoada' };
}

function quandoChove({ pct, horas }) {
    if (horas === 0) return `${pct}% ${t('agora')}`;
    if (idioma === 'en') return `${pct}% in ${horas}h`;
    if (idioma === 'es') return `${pct}% en ${horas} h`;
    return `${pct}% daqui a ${horas} h`;
}


// mostrar
// ======================================================
async function atualizar() {
    const tempo = await huroh.tempo?.();
    const cidade = document.getElementById('cidade');

    const graus = document.querySelector('.tempo-graus');
    graus.classList.toggle('escondido', !tempo || Boolean(tempo.semCidade));

    if (!tempo || tempo.semCidade) {
        cidade.textContent = t('Temperatura');
        document.getElementById('estado').textContent = t('Escolhe a cidade');
        document.getElementById('detalhe').textContent = t('na página Widgets do HUROH');
        document.getElementById('icone-tempo').innerHTML = ICONES.nuvens;
        return;
    }

    if (tempo.erro) {
        if (!tempo.cidade) return;
        cidade.textContent = tempo.cidade;
        document.getElementById('detalhe').textContent = t('Sem ligação à internet');
        return;
    }

    const { nome, icone } = estado(tempo.codigo, tempo.dia);
    cidade.textContent = tempo.cidade;
    document.getElementById('graus').textContent = tempo.temperatura;
    document.getElementById('icone-tempo').innerHTML = ICONES[icone];

    // como no iPhone: se vem aí chuva, diz quando; senão, o estado e a máxima e mínima
    if (tempo.chuva && tempo.chuva.pct >= 30) {
        document.getElementById('estado').textContent = t('Probabilidade de chuva');
        document.getElementById('icone-tempo').innerHTML = ICONES.chuva;
        document.getElementById('detalhe').textContent = quandoChove(tempo.chuva);
    } else {
        document.getElementById('estado').textContent = t(nome);
        document.getElementById('detalhe').textContent = `${t('Máx.')} ${tempo.maxima}° · ${t('Mín.')} ${tempo.minima}°`;
    }
}

atualizar();
setInterval(atualizar, 15 * 60 * 1000);
huroh.aoMudarTempo?.(atualizar);
