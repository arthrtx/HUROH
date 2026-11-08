import { local } from './idioma.js';
import { iniciarWidget } from './widget-base.js';

iniciarWidget('relogio');


// hora
// ======================================================
const formatoHora = new Intl.DateTimeFormat(local, { hour: 'numeric', minute: '2-digit' });

function atualizar() {
    const agora = new Date();
    const partes = formatoHora.formatToParts(agora);
    // em inglês com o relógio de 12 horas o AM/PM fica pequeno ao lado, como no iPhone
    document.getElementById('hora').textContent = partes.filter(p => p.type !== 'dayPeriod').map(p => p.value).join('').trim();
    document.getElementById('periodo').textContent = partes.find(p => p.type === 'dayPeriod')?.value || '';

    const dia = agora.toLocaleDateString(local, { weekday: 'short' }).replace(/\.$/, '');
    const mes = agora.toLocaleDateString(local, { month: 'short' }).replace(/\.$/, '');
    document.getElementById('data').textContent = `${dia.charAt(0).toUpperCase() + dia.slice(1)}, ${agora.getDate()} ${mes}`;

    // acorda logo a seguir à mudança do minuto
    setTimeout(atualizar, 60000 - (agora.getSeconds() * 1000 + agora.getMilliseconds()) + 50);
}

atualizar();
