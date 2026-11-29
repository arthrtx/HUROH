import { escapar } from './utils.js';

// o HUROH já não tem contas: há um só perfil, guardado neste PC
export const UTILIZADOR = { id: 'local' };
const CHAVE = 'perfil-local';


// perfil
// ======================================================
export function lerPerfil() {
    try {
        const perfil = JSON.parse(localStorage.getItem(CHAVE));
        if (perfil?.nome) return { nome: perfil.nome, avatar: perfil.avatar || null };
    } catch {}
    return null;
}

export function temPerfil() {
    return Boolean(lerPerfil());
}

export function guardarPerfil(perfil) {
    localStorage.setItem(CHAVE, JSON.stringify({ nome: perfil.nome, avatar: perfil.avatar || null }));
    localStorage.setItem('perfil-atualizado', String(Date.now()));
}

export function apagarPerfil() {
    try {
        localStorage.removeItem(CHAVE);
        localStorage.removeItem('tutorial-' + UTILIZADOR.id);
        localStorage.setItem('perfil-atualizado', String(Date.now()));
    } catch {}
}

// "@ana.silva" a partir do nome, para o widget do perfil
export function nomeDeUtilizador(nome) {
    const limpo = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
    return '@' + (limpo || 'huroh');
}

export function avatarIniciais(nome, semNome = '?') {
    const iniciais = nome.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('') || semNome;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#2b2b31"/><text x="40" y="50" font-family="Inter, sans-serif" font-size="30" font-weight="800" fill="#f4f4f5" text-anchor="middle">${escapar(iniciais)}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}


// migração da 0.4 (Supabase) para a base deste PC
// ======================================================
export function migrado() {
    try {
        return localStorage.getItem('huroh-local') === '1';
    } catch {
        return false;
    }
}

// o menu lateral e os widgets esperam que a janela principal acabe a migração
export function esperarMigracao() {
    if (migrado()) return Promise.resolve();
    return new Promise(resolver => {
        window.addEventListener('storage', function pronto(evento) {
            if (evento.key !== 'huroh-local' || !migrado()) return;
            window.removeEventListener('storage', pronto);
            resolver();
        });
    });
}
