const huroh = window.huroh || {};


// tudo o que os widgets têm em comum: tema, arrastar e menu (os widgets não abrem a app)
// ======================================================
export function iniciarWidget(nome) {
    const corpo = document.body;
    const cartao = document.querySelector('[data-widget]');

    const aplicarTema = () => {
        let tema = 'escuro';
        try {
            tema = localStorage.getItem('tema') || 'escuro';
        } catch {}
        corpo.classList.toggle('tema-claro', tema === 'claro');
    };
    aplicarTema();
    window.addEventListener('storage', evento => {
        if (evento.key === 'tema') aplicarTema();
    });

    // o Electron é que move a janela atrás do rato
    let inicio = null;

    cartao.addEventListener('pointerdown', evento => {
        if (evento.button !== 0 || evento.target.closest('button')) return;
        inicio = { x: evento.screenX, y: evento.screenY, arrastou: false };
        cartao.setPointerCapture(evento.pointerId);
        huroh.arrastarWidget?.(nome, true);
    });

    cartao.addEventListener('pointermove', evento => {
        if (!inicio || inicio.arrastou) return;
        if (Math.hypot(evento.screenX - inicio.x, evento.screenY - inicio.y) > 4) {
            inicio.arrastou = true;
            corpo.classList.add('a-arrastar');
        }
    });

    const largar = () => {
        if (!inicio) return;
        const clique = !inicio.arrastou;
        inicio = null;
        corpo.classList.remove('a-arrastar');
        huroh.arrastarWidget?.(nome, false);
        // depois de arrastar, o clique que o navegador ainda manda não conta
        if (!clique) window.addEventListener('click', evento => evento.stopPropagation(), { capture: true, once: true });
    };

    cartao.addEventListener('pointerup', largar);
    cartao.addEventListener('lostpointercapture', largar);

    // janelinhas retro: o "−" encolhe até ficar só a barra de título e o "×" exclui o widget (fica desligado na galeria)
    const chaveEncolher = 'widget-encolhido-' + nome;
    try {
        cartao.classList.toggle('compacto', localStorage.getItem(chaveEncolher) === '1');
    } catch {}
    cartao.querySelector('[data-encolher]')?.addEventListener('click', evento => {
        evento.stopPropagation();
        const encolhido = cartao.classList.toggle('compacto');
        try {
            localStorage.setItem(chaveEncolher, encolhido ? '1' : '0');
        } catch {}
    });
    cartao.querySelector('[data-fechar]')?.addEventListener('click', evento => {
        evento.stopPropagation();
        huroh.mostrarWidget?.(nome, false);
    });

    cartao.addEventListener('contextmenu', evento => {
        evento.preventDefault();
        huroh.menuWidget?.(nome);
    });
}
