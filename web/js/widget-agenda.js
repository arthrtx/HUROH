import { local, t } from './idioma.js';
import * as bd from './bd.js';
import { escapar, hora } from './utils.js';
import { iniciarWidget } from './widget-base.js';
import { abrirConta, primeiraMaiuscula } from './widget-conta.js';

iniciarWidget('agenda');


// sete dias: os 3 que passaram, hoje e os 3 que vêm
// ======================================================
let eventos = [];
let escolhido = 3;

function dias() {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => {
        const dia = new Date(hoje);
        dia.setDate(hoje.getDate() + i - 3);
        return dia;
    });
}

function doDia(dia) {
    const fim = new Date(dia);
    fim.setDate(dia.getDate() + 1);
    return eventos
        .filter(e => {
            const inicio = new Date(e.start_at);
            const acaba = new Date(e.end_at || e.start_at);
            return inicio < fim && acaba >= dia;
        })
        .sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
}

function desenhar() {
    const semana = dias();
    const dia = semana[escolhido];
    const agora = new Date();
    const eHoje = escolhido === 3;
    const lista = doDia(dia);

    document.getElementById('dia-numero').textContent = dia.getDate();
    document.getElementById('dia-semana').textContent = dia.toLocaleDateString(local, { weekday: 'short' }).replace('.', '').slice(0, 3);
    document.getElementById('titulo-lista').textContent = t(eHoje ? 'Próximos' : 'Compromissos');
    document.getElementById('dia-texto').textContent =
        primeiraMaiuscula(dia.toLocaleDateString(local, { weekday: 'long', day: 'numeric', month: 'long' }));

    // o próximo compromisso de hoje fica verde; os que já acabaram ficam riscados
    const proximo = eHoje ? lista.find(e => new Date(e.end_at || e.start_at) >= agora) : null;
    document.getElementById('lista').innerHTML = lista.length
        ? lista.slice(0, 3).map(e => {
            const passou = eHoje && new Date(e.end_at || e.start_at) < agora;
            const classe = e === proximo ? ' proximo' : passou ? ' passou' : '';
            return `<p class="compromisso${classe}"><span>${escapar(e.title)}</span><time>${hora(e.start_at)}</time></p>`;
        }).join('') + (lista.length > 3 ? `<p class="compromisso">+${lista.length - 3}</p>` : '')
        : `<p class="sem-compromissos">${escapar(t('Dia livre'))}</p>`;

    const passados = semana.slice(0, 3).reduce((soma, d) => soma + doDia(d).length, 0);
    const proximos = semana.slice(4).reduce((soma, d) => soma + doDia(d).length, 0);
    document.getElementById('resumo').textContent =
        `${passados} ${t('nos últimos 3 dias')} · ${proximos} ${t('nos próximos 3')}`;

    document.getElementById('semana').innerHTML = semana.map((d, i) => `
        <button type="button" class="dia${i < 3 ? ' passado' : ''}${i === 3 ? ' hoje' : ''}${i === escolhido ? ' escolhido' : ''}${doDia(d).length ? ' tem' : ''}" data-dia="${i}">
            ${escapar(d.toLocaleDateString(local, { weekday: 'narrow' }))}
            <b>${d.getDate()}</b>
            <i></i>
        </button>
    `).join('');
}

// a faixinha vai da meia-noite até ao próximo compromisso de hoje (ou até ao fim do dia)
function faixa() {
    const agora = new Date();
    const meiaNoite = new Date(agora);
    meiaNoite.setHours(0, 0, 0, 0);
    const proximo = eventos
        .map(e => new Date(e.start_at))
        .filter(inicio => inicio > agora && inicio.toDateString() === agora.toDateString())
        .sort((a, b) => a - b)[0];
    const fim = proximo || new Date(meiaNoite.getTime() + 24 * 60 * 60 * 1000);

    document.getElementById('hora-agora').textContent = hora(agora);
    document.getElementById('hora-fim').textContent = proximo ? hora(proximo) : '24:00';
    document.getElementById('barra').style.width = `${Math.min(100, ((agora - meiaNoite) / (fim - meiaNoite)) * 100)}%`;
}

function relogio() {
    document.getElementById('aba').textContent = hora(new Date());
    faixa();
}

document.getElementById('semana').addEventListener('click', evento => {
    const botao = evento.target.closest('[data-dia]');
    if (!botao) return;
    escolhido = Number(botao.dataset.dia);
    desenhar();
});

document.getElementById('anterior').addEventListener('click', () => {
    escolhido = Math.max(0, escolhido - 1);
    desenhar();
});

document.getElementById('seguinte').addEventListener('click', () => {
    escolhido = Math.min(6, escolhido + 1);
    desenhar();
});

document.getElementById('hoje').addEventListener('click', () => {
    escolhido = 3;
    desenhar();
});

relogio();
setInterval(relogio, 15000);

abrirConta(async () => {
    eventos = await bd.listar('events');
    desenhar();
    faixa();
}, ['events']);
