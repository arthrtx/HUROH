import { aviso, reduzirImagem } from './utils.js';
import { avatarIniciais, guardarPerfil, lerPerfil } from './conta.js';

let perfil = { nome: '', avatar: null };

export function perfilAtual() {
    return perfil;
}

function mostrarPerfil() {
    const foto = perfil.avatar || avatarIniciais(perfil.nome);

    ['avatar-topo', 'avatar-painel', 'avatar-grande'].forEach(id => {
        const imagem = document.getElementById(id);
        imagem.onerror = () => { imagem.onerror = null; imagem.src = avatarIniciais(perfil.nome); };
        imagem.src = foto;
    });

    document.getElementById('nome-utilizador').textContent = perfil.nome.split(' ')[0];
    document.getElementById('perfil-nome-topo').textContent = perfil.nome;
    document.getElementById('perfil-nome-painel').textContent = perfil.nome;
    const titular = document.getElementById('cc-titular');
    if (titular) titular.textContent = perfil.nome.toUpperCase();
}


// carregar e guardar (fica tudo neste PC)
// ======================================================
export function carregarPerfil() {
    perfil = lerPerfil() || { nome: '', avatar: null };
    mostrarPerfil();
    return perfil;
}

function gravar() {
    try {
        guardarPerfil(perfil);
        return true;
    } catch {
        return false;
    }
}

export function guardarNome(nome) {
    if (!nome) return false;
    const antes = perfil.nome;
    perfil.nome = nome;
    if (!gravar()) {
        perfil.nome = antes;
        return false;
    }
    mostrarPerfil();
    return true;
}

async function mudarFoto(ficheiro) {
    const antes = perfil.avatar;
    perfil.avatar = await reduzirImagem(ficheiro, 400);
    if (!gravar()) {
        perfil.avatar = antes;
        throw new Error('sem espaço');
    }
    mostrarPerfil();
}

function tirarFoto() {
    perfil.avatar = null;
    gravar();
    mostrarPerfil();
}


// início
// ======================================================
export function iniciarPerfil() {
    const campo = document.getElementById('escolher-avatar');

    campo.addEventListener('change', async () => {
        const ficheiro = campo.files[0];
        if (!ficheiro) return;

        try {
            await mudarFoto(ficheiro);
            aviso('Foto atualizada.');
        } catch (erro) {
            console.error('Erro ao mudar a foto:', erro?.message || erro);
            aviso('Não foi possível mudar a foto.', 'erro');
        }

        campo.value = '';
    });

    document.getElementById('tirar-avatar')?.addEventListener('click', () => {
        tirarFoto();
        aviso('Foto removida.');
    });
}
