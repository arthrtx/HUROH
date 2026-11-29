import { local } from './idioma.js';

// moeda
// ======================================================
// só muda o símbolo que aparece nos valores (não converte nada); fica guardada neste dispositivo
export const MOEDAS = {
    EUR: 'Euro',
    USD: 'Dólar',
};

function lerMoeda() {
    try {
        const guardada = localStorage.getItem('moeda');
        return Object.hasOwn(MOEDAS, guardada) ? guardada : 'EUR';
    } catch {
        return 'EUR';
    }
}

export const moeda = lerMoeda();

// todas com 2 casas (ou as que se pedirem), mesmo as que normalmente não usam cêntimos
export function formatoMoeda(casas = 2) {
    return new Intl.NumberFormat(local, {
        style: 'currency',
        currency: moeda,
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: casas,
        maximumFractionDigits: casas,
        useGrouping: 'always',
    });
}

export const simboloMoeda = formatoMoeda().formatToParts(0).find(parte => parte.type === 'currency')?.value || '€';

export function mudarMoeda(nova) {
    if (!Object.hasOwn(MOEDAS, nova)) return;
    try {
        localStorage.setItem('moeda', nova);
    } catch {}
    location.reload();
}

// o "€" escrito no HTML passa a ser o símbolo escolhido; as outras janelas (menu lateral, widgets) recarregam
if (typeof document !== 'undefined' && moeda !== 'EUR') {
    document.querySelectorAll('[data-moeda]').forEach(elemento => {
        elemento.textContent = elemento.textContent.replace('€', simboloMoeda);
    });
}

if (typeof window !== 'undefined') {
    window.addEventListener('storage', evento => {
        if (evento.key === 'moeda') location.reload();
    });
}


// formatação
// ======================================================
const formatoEuros = formatoMoeda();

export function euros(valor) {
    return formatoEuros.format(Number(valor) || 0);
}

export function dataCurta(data) {
    return new Date(data).toLocaleDateString(local, { day: '2-digit', month: 'short' });
}

export function hora(data) {
    return new Date(data).toLocaleTimeString(local, { hour: '2-digit', minute: '2-digit' });
}

const ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapar(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, letra => ENTIDADES[letra]);
}

// só aceita cores #rrggbb (vão para dentro de style="...")
export function corSegura(cor) {
    return /^#[0-9a-f]{6}$/i.test(cor || '') ? cor : '#8b8b93';
}


// datas
// ======================================================
export function dataISO(data = new Date()) {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, '0');
    const dia = String(data.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

export function intervaloDoMes(data = new Date()) {
    const inicio = new Date(data.getFullYear(), data.getMonth(), 1);
    const fim = new Date(data.getFullYear(), data.getMonth() + 1, 0);
    return { inicio: dataISO(inicio), fim: dataISO(fim) };
}

export function paraInputDataHora(data) {
    if (!data) {
        return '';
    }
    const d = new Date(data);
    return `${dataISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}


// avisos
// ======================================================
export function aviso(texto, tipo = 'ok') {
    document.querySelectorAll('.aviso').forEach(antigo => antigo.remove());
    const caixa = document.createElement('div');
    caixa.className = `aviso aviso-${tipo}`;
    caixa.textContent = texto;
    document.body.appendChild(caixa);
    setTimeout(() => caixa.classList.add('visivel'), 10);
    setTimeout(() => {
        caixa.classList.remove('visivel');
        setTimeout(() => caixa.remove(), 300);
    }, 3000);
}


// imagens (fotos e banners)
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
