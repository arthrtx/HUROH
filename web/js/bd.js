export const TABELAS = ['categories', 'transactions', 'events', 'tasks'];

let bd = null;
let aApagar = false;
const canal = 'BroadcastChannel' in window ? new BroadcastChannel('huroh-dados') : null;
export const NOME_BD = 'huroh';


// abrir
// ======================================================
export function abrirBd() {
    if (bd) return Promise.resolve();
    return new Promise((resolver, rejeitar) => {
        const pedido = indexedDB.open(NOME_BD, 1);

        pedido.onupgradeneeded = () => {
            const base = pedido.result;
            TABELAS.forEach(tabela => base.createObjectStore(tabela, { keyPath: 'id' }));
            base.createObjectStore('meta');
        };

        pedido.onsuccess = () => {
            bd = pedido.result;
            // outra janela está a apagar os dados: larga a ligação e volta a abrir já com a base vazia
            bd.onversionchange = () => {
                pedido.result.close();
                bd = null;
                if (!aApagar) setTimeout(() => location.reload(), 1500);
            };
            resolver();
        };

        pedido.onerror = () => rejeitar(pedido.error);
    });
}

export function apagarBd() {
    aApagar = true;
    bd?.close();
    bd = null;
    return new Promise(resolver => {
        const pedido = indexedDB.deleteDatabase(NOME_BD);
        pedido.onsuccess = pedido.onerror = pedido.onblocked = () => resolver();
    });
}

function pedir(loja, modo, acao) {
    return new Promise((resolver, rejeitar) => {
        const transacao = bd.transaction(loja, modo);
        let resultado;
        const pedido = acao(transacao.objectStore(loja));
        if (pedido) pedido.onsuccess = () => { resultado = pedido.result; };
        transacao.oncomplete = () => resolver(resultado);
        transacao.onerror = () => rejeitar(transacao.error);
    });
}


// avisar a app (e as outras janelas) que algo mudou
// ======================================================
export function avisarMudanca(tabela, deOutraJanela = false) {
    document.dispatchEvent(new CustomEvent('dados-alterados', { detail: tabela }));
    if (!deOutraJanela) canal?.postMessage(tabela);
}

canal?.addEventListener('message', evento => avisarMudanca(evento.data, true));


// ler
// ======================================================
export function listar(tabela) {
    return pedir(tabela, 'readonly', loja => loja.getAll());
}

export function obter(tabela, id) {
    return pedir(tabela, 'readonly', loja => loja.get(id));
}

export function lerMeta(chave) {
    return pedir('meta', 'readonly', loja => loja.get(chave));
}

export function guardarMeta(chave, valor) {
    return pedir('meta', 'readwrite', loja => { loja.put(valor, chave); });
}


// escrever
// ======================================================
export async function guardar(tabela, id, dados) {
    const antiga = id ? await obter(tabela, id) : null;
    const linha = antiga
        ? { ...antiga, ...dados }
        : { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...dados };

    await pedir(tabela, 'readwrite', loja => { loja.put(linha); });
    avisarMudanca(tabela);
    return linha;
}

export async function apagar(tabela, id) {
    await pedir(tabela, 'readwrite', loja => { loja.delete(id); });

    // os movimentos da categoria apagada ficam sem categoria
    if (tabela === 'categories') {
        const movimentos = (await listar('transactions')).filter(m => m.category_id === id);
        await pedir('transactions', 'readwrite', loja => {
            movimentos.forEach(movimento => loja.put({ ...movimento, category_id: null }));
        });
        if (movimentos.length) avisarMudanca('transactions');
    }

    avisarMudanca(tabela);
}

// troca tudo de uma vez (migração e importar dados)
export async function substituirTudo(tabelas) {
    await new Promise((resolver, rejeitar) => {
        const transacao = bd.transaction(TABELAS, 'readwrite');
        TABELAS.forEach(tabela => {
            const loja = transacao.objectStore(tabela);
            loja.clear();
            (tabelas[tabela] || []).forEach(linha => { if (linha?.id) loja.put(linha); });
        });
        transacao.oncomplete = resolver;
        transacao.onerror = () => rejeitar(transacao.error);
    });
    TABELAS.forEach(tabela => avisarMudanca(tabela));
}


// contas do mês (antes eram funções no Supabase)
// ======================================================
export async function resumoFinanceiro(inicio, fim) {
    const movimentos = (await listar('transactions')).filter(m =>
        (!inicio || m.transaction_date >= inicio) && (!fim || m.transaction_date <= fim));

    let rendimentos = 0;
    let despesas = 0;
    movimentos.forEach(m => {
        const centimos = Math.round(Number(m.amount) * 100);
        if (m.type === 'income') rendimentos += centimos;
        else despesas += centimos;
    });

    return { rendimentos: rendimentos / 100, despesas: despesas / 100, saldo: (rendimentos - despesas) / 100 };
}

export async function despesasPorCategoria(inicio, fim) {
    const [movimentos, categorias] = await Promise.all([listar('transactions'), listar('categories')]);
    const totais = new Map();

    movimentos
        .filter(m => m.type === 'expense' && m.transaction_date >= inicio && m.transaction_date <= fim)
        .forEach(m => {
            const chave = m.category_id || null;
            totais.set(chave, (totais.get(chave) || 0) + Math.round(Number(m.amount) * 100));
        });

    return [...totais.entries()]
        .map(([id, centimos]) => {
            const categoria = categorias.find(c => c.id === id);
            return {
                category_id: id,
                nome: categoria?.name || 'Sem categoria',
                cor: categoria?.color || '#8b8b93',
                total: centimos / 100,
                limite: categoria?.monthly_limit ?? null,
            };
        })
        .sort((a, b) => b.total - a.total);
}


// tudo junto (para o backup)
// ======================================================
export async function tudo() {
    const tabelas = {};
    for (const tabela of TABELAS) tabelas[tabela] = await listar(tabela);
    return tabelas;
}
