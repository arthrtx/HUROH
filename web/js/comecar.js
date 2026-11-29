import './idioma.js';
import './janela.js';
import { mostrarTermos, guardarAceitacao } from './termos.js';
import { avatarIniciais, guardarPerfil, temPerfil } from './conta.js';
import { reduzirImagem } from './utils.js';

// primeira vez no HUROH: só o nome e, se quiser, uma foto. Fica tudo neste PC
const mensagem = document.getElementById('mensagem');
const form = document.getElementById('form-comecar');
const previa = document.getElementById('foto-previa');
const campoFoto = document.getElementById('escolher-foto');
const botaoTirar = document.getElementById('tirar-foto');
let foto = null;

if (temPerfil()) location.replace('index.html');

if (window.huroh?.desktop) {
    document.body.classList.add('desktop');
    document.body.classList.toggle('vidro', Boolean(window.huroh.vidro));
}

try {
    if (localStorage.getItem('tema') === 'claro') {
        document.body.classList.add('tema-claro');
    }
} catch {}


// mensagens
// ======================================================
function escrever(texto, tipo = '') {
    mensagem.textContent = texto;
    mensagem.className = `mensagem ${tipo}`;
    ajustarJanela();
}

// na app de computador a janela fica do tamanho do que está à vista
function ajustarJanela() {
    if (!window.huroh?.alturaLogin) return;

    requestAnimationFrame(() => {
        const cartao = document.querySelector('.entrada-cartao');
        const topo = cartao.getBoundingClientRect().top;
        let fundo = 0;
        for (const filho of cartao.children) {
            if (filho.classList.contains('led') || !filho.offsetParent) continue;
            fundo = Math.max(fundo, filho.getBoundingClientRect().bottom);
        }
        window.huroh.alturaLogin(Math.ceil(fundo - topo + 56));
    });
}


// foto
// ======================================================
function mostrarFoto() {
    previa.src = foto || avatarIniciais(form.nome.value, '');
    botaoTirar.classList.toggle('escondido', !foto);
    ajustarJanela();
}

campoFoto.addEventListener('change', async () => {
    const ficheiro = campoFoto.files[0];
    campoFoto.value = '';
    if (!ficheiro) return;

    try {
        foto = await reduzirImagem(ficheiro, 400);
        escrever('');
    } catch {
        escrever('Não foi possível abrir essa imagem.', 'erro');
    }
    mostrarFoto();
});

botaoTirar.addEventListener('click', () => {
    foto = null;
    mostrarFoto();
});

form.nome.addEventListener('input', () => {
    if (!foto) previa.src = avatarIniciais(form.nome.value, '');
});


// começar
// ======================================================
form.addEventListener('submit', evento => {
    evento.preventDefault();
    const nome = form.nome.value.trim();
    if (!nome) return;

    try {
        guardarPerfil({ nome, avatar: foto });
    } catch {
        escrever('Não foi possível guardar o perfil.', 'erro');
        return;
    }

    guardarAceitacao();
    location.replace('index.html');
});

document.querySelectorAll('[data-ver-termos]').forEach(botao => {
    botao.addEventListener('click', evento => {
        evento.preventDefault();
        mostrarTermos();
    });
});

if (location.hash === '#dados-apagados') {
    history.replaceState(null, '', location.pathname);
    escrever('Os teus dados foram apagados deste PC.', 'ok');
}

mostrarFoto();
document.fonts.ready.then(ajustarJanela);
requestAnimationFrame(() => requestAnimationFrame(() => window.huroh?.janelaPronta?.()));
setTimeout(() => form.nome.focus(), 300);
