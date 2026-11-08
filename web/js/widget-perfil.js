import { escapar } from './utils.js';
import { iniciarWidget } from './widget-base.js';
import { abrirConta } from './widget-conta.js';

iniciarWidget('perfil');


// perfil: o banner escolhido na galeria, a foto do HUROH e o nome
// ======================================================
function avatarIniciais(nome) {
    const iniciais = nome.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('') || 'H';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#2b2b31"/><text x="40" y="50" font-family="Inter, sans-serif" font-size="30" font-weight="800" fill="#f4f4f5" text-anchor="middle">${escapar(iniciais)}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function ler(chave) {
    try {
        return localStorage.getItem(chave);
    } catch {
        return null;
    }
}

function mostrarPerfil(sessao) {
    let guardado = null;
    try {
        guardado = JSON.parse(ler('perfil-' + sessao.user.id));
    } catch {}

    const nome = guardado?.nome || sessao.user.email.split('@')[0];
    document.getElementById('nome').textContent = nome;
    document.getElementById('utilizador').textContent = '@' + sessao.user.email.split('@')[0];
    document.getElementById('foto').src = guardado?.avatar || avatarIniciais(nome);
}

// sem banner escolhido fica a aura de cores do HUROH
function mostrarBanner() {
    const imagem = ler('banner-perfil');
    const banner = document.getElementById('banner');
    banner.style.backgroundImage = imagem && imagem.startsWith('data:image/') ? `url("${imagem}")` : '';
    banner.classList.toggle('sem-imagem', !imagem);
}


// o botão pequenino muda o tema da app toda (as outras janelas ouvem a mudança)
// ======================================================
document.getElementById('mudar-tema').addEventListener('click', () => {
    const claro = document.body.classList.contains('tema-claro');
    try {
        localStorage.setItem('tema', claro ? 'escuro' : 'claro');
    } catch {}
    document.body.classList.toggle('tema-claro', !claro);
});


// início
// ======================================================
mostrarBanner();

const sessao = await abrirConta(async conta => mostrarPerfil(conta), []);

window.addEventListener('storage', evento => {
    if (evento.key === 'banner-perfil') mostrarBanner();
    if (evento.key === 'perfil-atualizado' && sessao) mostrarPerfil(sessao);
});
