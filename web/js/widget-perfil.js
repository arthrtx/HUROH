import { iniciarWidget } from './widget-base.js';
import { avatarIniciais, esperarMigracao, lerPerfil, nomeDeUtilizador } from './conta.js';

iniciarWidget('perfil');


// perfil: o banner escolhido na galeria, a foto do HUROH e o nome
// ======================================================
function ler(chave) {
    try {
        return localStorage.getItem(chave);
    } catch {
        return null;
    }
}

function mostrarPerfil() {
    const perfil = lerPerfil();
    const nome = perfil?.nome || 'HUROH';
    document.getElementById('nome').textContent = nome;
    document.getElementById('utilizador').textContent = nomeDeUtilizador(nome);
    document.getElementById('foto').src = perfil?.avatar || avatarIniciais(nome, 'H');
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

await esperarMigracao();
mostrarPerfil();

window.addEventListener('storage', evento => {
    if (evento.key === 'banner-perfil') mostrarBanner();
    if (evento.key === 'perfil-atualizado') mostrarPerfil();
});
