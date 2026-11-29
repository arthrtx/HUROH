import { TABELAS, abrirBd, guardarMeta, substituirTudo } from './bd.js';
import { UTILIZADOR, guardarPerfil, lerPerfil, migrado } from './conta.js';
import { dataISO } from './utils.js';

// a 0.5 deixa o Supabase: na primeira abertura os dados passam para a base nova deste PC.
// Sai na versão seguinte, junto com a base antiga (huroh-<id>), que fica por agora como reserva
const SUPABASE = 'https://mkcqjgvradohwlkunepi.supabase.co';
const CHAVE_PUBLICA = 'sb_publishable_-_jVeqsuKsR17jjfNw1kxg_UTsp-cCq';
const CHAVE_SESSAO = 'sb-mkcqjgvradohwlkunepi-auth-token';


// a base antiga deste PC
// ======================================================
function lerJson(chave) {
    try {
        return JSON.parse(localStorage.getItem(chave));
    } catch {
        return null;
    }
}

function abrirAntiga(nome) {
    return new Promise(resolver => {
        const pedido = indexedDB.open(nome);
        // se pede para criar é porque não existe
        pedido.onupgradeneeded = () => pedido.transaction.abort();
        pedido.onsuccess = () => resolver(pedido.result);
        pedido.onerror = () => resolver(null);
    });
}

function lerLoja(base, loja) {
    return new Promise(resolver => {
        if (!base.objectStoreNames.contains(loja)) return resolver([]);
        const pedido = base.transaction(loja, 'readonly').objectStore(loja).getAll();
        pedido.onsuccess = () => resolver(pedido.result);
        pedido.onerror = () => resolver([]);
    });
}

async function idAntigo(sessao) {
    if (sessao?.user?.id) return sessao.user.id;
    const bases = await indexedDB.databases?.().catch(() => []) || [];
    return bases.map(b => b.name).find(nome => /^huroh-[0-9a-f-]{36}$/.test(nome))?.slice(6) || null;
}

async function dadosDoPc(id) {
    const base = await abrirAntiga('huroh-' + id);
    if (!base) return null;

    const tabelas = {};
    for (const tabela of TABELAS) tabelas[tabela] = await lerLoja(base, tabela);
    const fila = (await lerLoja(base, 'fila')).sort((a, b) => a.ordem - b.ordem);
    base.close();
    return { tabelas, fila };
}


// o que está no Supabase
// ======================================================
async function pedirSupabase(caminho, token, opcoes = {}) {
    const resposta = await fetch(SUPABASE + caminho, {
        ...opcoes,
        headers: { apikey: CHAVE_PUBLICA, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        signal: AbortSignal.timeout(15000),
    });
    if (!resposta.ok) throw new Error(`supabase ${resposta.status}`);
    return resposta.json();
}

async function tokenValido(sessao) {
    if (sessao.expires_at * 1000 > Date.now() + 60000) return sessao.access_token;
    const nova = await pedirSupabase('/auth/v1/token?grant_type=refresh_token', null, {
        method: 'POST',
        body: JSON.stringify({ refresh_token: sessao.refresh_token }),
    });
    return nova.access_token;
}

async function dadosDaNuvem(sessao) {
    const token = await tokenValido(sessao);
    const tabelas = {};

    // o Supabase entrega no máximo 1000 linhas de cada vez
    for (const tabela of TABELAS) {
        tabelas[tabela] = [];
        for (let inicio = 0; ; inicio += 1000) {
            const parte = await pedirSupabase(`/rest/v1/${tabela}?select=*&order=id&offset=${inicio}&limit=1000`, token);
            tabelas[tabela].push(...parte);
            if (parte.length < 1000) break;
        }
    }

    const [perfil] = await pedirSupabase(`/rest/v1/profiles?select=display_name,avatar_url&id=eq.${sessao.user.id}`, token);
    return { tabelas, perfil };
}

// a foto passa a ficar no PC (reduzida, como as fotos novas)
async function fotoNoPc(url) {
    try {
        const resposta = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!resposta.ok) return null;
        const imagem = await createImageBitmap(await resposta.blob());
        const escala = Math.min(1, 400 / imagem.width);
        const tela = document.createElement('canvas');
        tela.width = Math.round(imagem.width * escala);
        tela.height = Math.round(imagem.height * escala);
        tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
        return tela.toDataURL('image/jpeg', 0.82);
    } catch {
        return null;
    }
}


// juntar: o que está na nuvem e, por cima, o que ficou por enviar deste PC (o PC ganha)
// ======================================================
function juntar(nuvem, fila) {
    const porTabela = Object.fromEntries(TABELAS.map(tabela => [tabela, new Map((nuvem[tabela] || []).map(l => [l.id, l]))]));

    fila.forEach(item => {
        const linhas = porTabela[item.tabela];
        if (!linhas) return;
        if (item.operacao === 'apagar') linhas.delete(item.linha.id);
        else linhas.set(item.linha.id, item.linha);
    });

    return Object.fromEntries(TABELAS.map(tabela => [tabela, [...porTabela[tabela].values()]]));
}

function semConta(tabelas) {
    return Object.fromEntries(TABELAS.map(tabela => [tabela,
        (tabelas[tabela] || []).map(({ user_id, ...linha }) => linha)]));
}


// migrar
// ======================================================
export async function migrar() {
    if (migrado()) return;

    const sessao = lerJson(CHAVE_SESSAO);
    const id = await idAntigo(sessao);
    const doPc = id ? await dadosDoPc(id) : null;
    const guardado = id ? lerJson('perfil-' + id) : null;

    if (doPc) {
        // 1. backup antes de mexer em nada (não é apagado pelos backups diários)
        await window.huroh?.guardarBackup?.(`${dataISO()}-antes-0.5`, JSON.stringify({
            app: 'HUROH',
            versao: 1,
            criado: new Date().toISOString(),
            antesDaVersao: '0.5.0',
            tabelas: doPc.tabelas,
            porEnviar: doPc.fila,
        }, null, 2));

        // 2. com internet e sessão, vai buscar o que está na nuvem; sem isso fica o que já está no PC
        let tabelas = doPc.tabelas;
        let perfil = null;
        if (sessao?.refresh_token && navigator.onLine) {
            try {
                const nuvem = await dadosDaNuvem(sessao);
                tabelas = juntar(nuvem.tabelas, doPc.fila);
                perfil = nuvem.perfil;
            } catch (erro) {
                console.log('Migração sem a nuvem:', erro.message);
            }
        }

        // 3. tudo para a base nova
        await abrirBd();
        await substituirTudo(semConta(tabelas));
        await guardarMeta('categorias-iniciais', true);

        const nome = perfil?.display_name || guardado?.nome || '';
        const fotoUrl = perfil?.avatar_url || guardado?.avatar;
        if (nome && !lerPerfil()) guardarPerfil({ nome, avatar: fotoUrl ? await fotoNoPc(fotoUrl) : null });
    }

    // 4. a sessão do Supabase sai do PC
    try {
        if (id && localStorage.getItem('tutorial-' + id)) localStorage.setItem('tutorial-' + UTILIZADOR.id, '1');
        if (id) {
            localStorage.removeItem('perfil-' + id);
            localStorage.removeItem('tutorial-' + id);
        }
        localStorage.removeItem(CHAVE_SESSAO);
        localStorage.setItem('huroh-local', '1');
    } catch {}

    window.huroh?.migrado?.();
}
