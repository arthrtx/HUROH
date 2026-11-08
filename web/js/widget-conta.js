import { obterSessao, supabase } from './supabase.js';
import * as bd from './bd.js';

const huroh = window.huroh || {};


// o que os widgets da conta têm em comum: sessão, dados do PC e sincronização
// ======================================================
// "atualizar" desenha o widget; "tabelas" diz que mudanças o fazem redesenhar
export async function abrirConta(atualizar, tabelas) {
    const sessao = await obterSessao();

    supabase.auth.onAuthStateChange((_evento, novaSessao) => {
        if (Boolean(novaSessao) !== Boolean(sessao)) location.reload();
    });

    if (!sessao) {
        document.getElementById('sem-sessao')?.classList.remove('escondido');
        return null;
    }

    await bd.abrirBd(sessao.user);
    await atualizar(sessao);

    document.addEventListener('dados-alterados', evento => {
        if (tabelas.includes(evento.detail)) atualizar(sessao);
    });
    setInterval(() => atualizar(sessao), 60000);

    // sem a janela principal nem o menu lateral, é um destes widgets que vai buscando o que muda
    let sinc = null;
    let ligada = false;
    const sincronizarSozinho = async ligado => {
        ligada = ligado;
        if (!ligado && !sinc) return;
        sinc ||= await import('./sincronizar.js');
        sinc.sincronizacaoLeve(sessao.user, ligada);
    };
    huroh.aoSincronizarSozinho?.(sincronizarSozinho);
    setTimeout(async () => {
        if (await huroh.sincronizarSozinho?.()) sincronizarSozinho(true);
    }, 2000);
    document.addEventListener('fila-alterada', () => {
        if (ligada) sinc?.sincronizar(false);
    });

    return sessao;
}

export function primeiraMaiuscula(texto) {
    return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// os cêntimos ficam mais pequenos, como nas referências ("789,20 €" → "789" grande e ",20 €" pequeno)
export function valorComCentimos(texto) {
    return texto.replace(/([.,]\d{2})(\D*)$/, '<span>$1$2</span>');
}

// encolhe o número se não couber (valores com muitos dígitos)
export function ajustarTamanho(elemento, maximo) {
    let tamanho = maximo;
    elemento.style.fontSize = `${tamanho}px`;
    while (elemento.scrollWidth > elemento.clientWidth && tamanho > 26) {
        tamanho -= 2;
        elemento.style.fontSize = `${tamanho}px`;
    }
}

// "NOV 2026": o mês curto e o ano, sem pontos nem "de"
export function mesCurto(data, local) {
    const mes = data.toLocaleDateString(local, { month: 'short' }).replace('.', '');
    return `${mes} ${data.getFullYear()}`;
}
