import * as bd from './bd.js';
import { UTILIZADOR, esperarMigracao } from './conta.js';


// o que os widgets da conta têm em comum: os dados deste PC
// ======================================================
// "atualizar" desenha o widget; "tabelas" diz que mudanças o fazem redesenhar
export async function abrirConta(atualizar, tabelas) {
    await esperarMigracao();
    await bd.abrirBd();
    await atualizar(UTILIZADOR);

    document.addEventListener('dados-alterados', evento => {
        if (tabelas.includes(evento.detail)) atualizar(UTILIZADOR);
    });
    setInterval(() => atualizar(UTILIZADOR), 60000);

    return UTILIZADOR;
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
