import { TABELAS, apagarBd, guardar, lerMeta, guardarMeta, listar, substituirTudo, tudo } from './bd.js';
import { apagarPerfil, lerPerfil } from './conta.js';
import { dataISO } from './utils.js';


// categorias com que o HUROH começa (antes era o Supabase que as criava ao criar a conta)
// ======================================================
const CATEGORIAS_INICIAIS = [
    ['Salário', 'income', '#3df2a0'],
    ['Outros rendimentos', 'income', '#6ee7b7'],
    ['Alimentação', 'expense', '#ffb547'],
    ['Casa', 'expense', '#60a5fa'],
    ['Transporte', 'expense', '#a78bfa'],
    ['Lazer', 'expense', '#f472b6'],
    ['Saúde', 'expense', '#ff5c6c'],
    ['Outros', 'expense', '#8b8b93'],
];

// só uma vez por base: se depois as apagares, não voltam
export async function criarCategoriasIniciais() {
    if (await lerMeta('categorias-iniciais')) return;
    if (!(await listar('categories')).length) {
        for (const [name, type, color] of CATEGORIAS_INICIAIS) await guardar('categories', null, { name, type, color });
    }
    await guardarMeta('categorias-iniciais', true);
}


// backup diário (só na app de computador; fica em Documentos\HUROH\backups)
// ======================================================
async function backupDoDia() {
    if (!window.huroh?.guardarBackup) return;

    const hoje = dataISO();
    if (await lerMeta('ultimo-backup') === hoje) return;

    const ok = await window.huroh.guardarBackup(hoje, await conteudoDosDados());
    if (ok) await guardarMeta('ultimo-backup', hoje);
}

export function iniciarBackups() {
    setTimeout(backupDoDia, 8000);
    setInterval(backupDoDia, 60 * 60 * 1000);
}


// exportar e importar
// ======================================================
export async function conteudoDosDados() {
    return JSON.stringify({
        app: 'HUROH',
        versao: 2,
        criado: new Date().toISOString(),
        perfil: { nome: lerPerfil()?.nome || '' },
        tabelas: await tudo(),
    }, null, 2);
}

// aceita os ficheiros exportados e os backups (também os da 0.4)
export function lerFicheiroDeDados(texto) {
    let conteudo;
    try {
        conteudo = JSON.parse(texto);
    } catch {
        return null;
    }
    if (conteudo?.app !== 'HUROH' || typeof conteudo.tabelas !== 'object' || !conteudo.tabelas) return null;

    const tabelas = {};
    for (const tabela of TABELAS) {
        const linhas = conteudo.tabelas[tabela] ?? [];
        if (!Array.isArray(linhas)) return null;
        tabelas[tabela] = linhas
            .filter(linha => linha && typeof linha === 'object' && typeof linha.id === 'string')
            .map(({ user_id, ...linha }) => linha);
    }
    return tabelas;
}

export async function importarDados(tabelas) {
    await backupAntesDeImportar();
    await substituirTudo(tabelas);
}

async function backupAntesDeImportar() {
    if (!window.huroh?.guardarBackup) return;
    await window.huroh.guardarBackup(`${dataISO()}-antes-de-importar`, await conteudoDosDados());
}


// apagar tudo: dados, perfil e (se quiser) os backups deste PC
// ======================================================
export async function apagarTudo(apagarBackups) {
    await apagarBd();
    if (apagarBackups) await window.huroh?.apagarBackups?.();

    try {
        ['moeda', 'banner-perfil', 'saldo-escondido', 'termos-aceites'].forEach(chave => localStorage.removeItem(chave));
    } catch {}
    apagarPerfil();

    location.replace('comecar.html#dados-apagados');
}
