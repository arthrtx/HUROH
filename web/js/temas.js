// para criar um tema novo: junta-o a esta lista e põe as cores dele em css/temas.css, num bloco
// body[data-tema="<id>"] { ... }. "base" diz de que tema parte (escuro ou claro); o resto vem de lá
export const TEMAS = [
    { id: 'escuro', nome: 'HUROH Midnight', base: 'escuro', amostra: { fundo: '#111113', brilho: '#2a2f6b', destaque: '#3df2a0' } },
    { id: 'claro', nome: 'Pink Sorbet', base: 'claro', amostra: { fundo: '#ebe6df', brilho: '#f6c1dc', destaque: '#e0569a' } },
    { id: 'draw', nome: 'Draw Pop', base: 'claro', amostra: { fundo: '#f2ede1', brilho: '#cadff0', destaque: '#c2df7e' } },
];


export function temaPorId(id) {
    return TEMAS.find(tema => tema.id === id) || TEMAS[0];
}

export function lerTema() {
    try {
        return temaPorId(localStorage.getItem('tema')).id;
    } catch {
        return TEMAS[0].id;
    }
}

export function aplicarTema(id = lerTema()) {
    const tema = temaPorId(id);
    document.body.classList.toggle('tema-claro', tema.base === 'claro');
    document.body.dataset.tema = tema.id;
}

export function guardarTema(id) {
    aplicarTema(id);
    try {
        localStorage.setItem('tema', temaPorId(id).id);
    } catch {}
}

// o botão pequenino do widget do perfil passa para o tema seguinte
export function temaSeguinte() {
    const indice = TEMAS.findIndex(tema => tema.id === lerTema());
    guardarTema(TEMAS[(indice + 1) % TEMAS.length].id);
}

// as outras janelas mudam quando o tema muda numa delas
export function seguirTema(aoMudar) {
    aplicarTema();
    window.addEventListener('storage', evento => {
        if (evento.key !== 'tema') return;
        aplicarTema();
        aoMudar?.();
    });
}


// tema dos widgets do ambiente de trabalho: à parte do tema da app ('app' = igual à app)
// ======================================================
export function escolhaWidgets() {
    try {
        const valor = localStorage.getItem('tema-widgets');
        return valor && TEMAS.some(tema => tema.id === valor) ? valor : 'app';
    } catch {
        return 'app';
    }
}

export function lerTemaWidgets() {
    const escolha = escolhaWidgets();
    return escolha === 'app' ? lerTema() : escolha;
}

export function guardarTemaWidgets(escolha) {
    try {
        localStorage.setItem('tema-widgets', escolha === 'app' ? 'app' : temaPorId(escolha).id);
    } catch {}
}

// o botão pequenino do widget do perfil passa os widgets para o tema seguinte
export function temaSeguinteWidgets() {
    const indice = TEMAS.findIndex(tema => tema.id === lerTemaWidgets());
    const proximo = TEMAS[(indice + 1) % TEMAS.length].id;
    guardarTemaWidgets(proximo);
    aplicarTema(proximo);
}

export function seguirTemaWidgets() {
    aplicarTema(lerTemaWidgets());
    window.addEventListener('storage', evento => {
        if (evento.key === 'tema' || evento.key === 'tema-widgets') aplicarTema(lerTemaWidgets());
    });
}
