import { local, t } from './idioma.js';
import * as bd from './bd.js';
import { corSegura, dataISO, escapar, euros, formatoMoeda, intervaloDoMes } from './utils.js';
import { iniciarWidget } from './widget-base.js';
import { abrirConta, valorComCentimos } from './widget-conta.js';

// o clique não abre a app: passa para a categoria seguinte (a app abre-se no clique direito)
iniciarWidget('movimentos');


// movimentos do mês, como uma carteira com um cartão por categoria
// ======================================================
let resumo = null;
let categorias = [];
let atual = -1;

const semCentimos = formatoMoeda(0);

// nos cartões o nome aparece em inglês, como nos cartões de banco (as categorias comuns; as outras ficam como estão)
const NOMES_CARTAO = {
    'autocuidado': 'Self-care', 'compras': 'Shopping', 'transporte': 'Transport', 'transportes': 'Transport',
    'alimentação': 'Food', 'alimentacao': 'Food', 'comida': 'Food', 'restaurantes': 'Restaurants', 'supermercado': 'Groceries',
    'lazer': 'Leisure', 'saúde': 'Health', 'saude': 'Health', 'casa': 'Home', 'renda': 'Rent', 'contas': 'Bills',
    'educação': 'Education', 'educacao': 'Education', 'viagens': 'Travel', 'subscrições': 'Subscriptions',
    'ginásio': 'Gym', 'ginasio': 'Gym', 'presentes': 'Gifts', 'outros': 'Other', 'sem categoria': 'Other',
};

function nomeCartao(nome) {
    return NOMES_CARTAO[nome.trim().toLowerCase()] || nome;
}

// cores vivas mas escuras: fica o tom da categoria, com a saturação no máximo e pouca luz
// (as cores cinzentas ou muito claras passam para os verdes e azuis do HUROH)
const TONS_HUROH = [152, 222, 262, 186];

function tom(hex, posicao) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const maior = Math.max(r, g, b);
    const menor = Math.min(r, g, b);
    const d = maior - menor;
    if (d < 0.12) return TONS_HUROH[posicao % TONS_HUROH.length];
    const h = maior === r ? ((g - b) / d) % 6 : maior === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round((h * 60 + 360) % 360);
}

function cartao(categoria, posicao) {
    const h = tom(corSegura(categoria.cor), posicao);
    return `<div class="cartao-cat pos-${posicao}" style="--tom: ${h}">
        <b>${escapar(nomeCartao(categoria.nome))}</b>
        <span>${categoria.pct}%</span>
    </div>`;
}

function desenhar() {
    if (!resumo) return;
    const total = categorias.length;
    const escolhida = atual >= 0 ? categorias[atual] : null;

    // os cartões que espreitam da carteira: a categoria escolhida fica à frente e sobe um pouco
    const ordem = total ? Array.from({ length: Math.min(3, total) }, (_, i) => categorias[(Math.max(atual, 0) + i) % total]) : [];
    const cartoes = document.getElementById('cartoes');
    cartoes.innerHTML = ordem.length
        ? ordem.map((categoria, i) => cartao(categoria, i)).reverse().join('')
        : '<div class="cartao-cat pos-0 vazio"><b>HUROH</b></div>';
    cartoes.classList.toggle('escolhida', Boolean(escolhida));

    document.getElementById('pontos').innerHTML = total
        ? ['<i></i>', ...categorias.map(() => '<i></i>')]
            .map((ponto, i) => i === atual + 1 ? '<i class="ativo"></i>' : ponto).join('')
        : '';

    const bolso = document.getElementById('bolso');
    bolso.style.setProperty('--brilho', escolhida ? `hsl(${tom(corSegura(escolhida.cor), 0)} 90% 42%)` : '');

    document.getElementById('rotulo').textContent = escolhida ? escolhida.nome : t('Gasto este mês');
    document.getElementById('valor').innerHTML = valorComCentimos(escapar(euros(escolhida ? escolhida.total : resumo.despesas)));
    document.getElementById('detalhe').textContent = escolhida
        ? `${escolhida.quantos} ${t(escolhida.quantos === 1 ? 'movimento' : 'movimentos')} · ${escolhida.pct}% ${t('do que gastaste')}`
        : total
            ? `${resumo.quantos} ${t(resumo.quantos === 1 ? 'movimento' : 'movimentos')} · ${semCentimos.format(resumo.hoje)} ${t('hoje')}`
            : t('Ainda não gastaste nada este mês');
}

async function atualizar() {
    const agora = new Date();
    const { inicio, fim } = intervaloDoMes(agora);
    const hoje = dataISO(agora);
    const [movimentos, todasCategorias] = await Promise.all([bd.listar('transactions'), bd.listar('categories')]);
    const doMes = movimentos.filter(m => m.transaction_date >= inicio && m.transaction_date <= fim);
    const despesas = doMes.filter(m => m.type !== 'income');
    const soma = lista => lista.reduce((total, m) => total + Number(m.amount), 0);

    resumo = {
        despesas: soma(despesas),
        quantos: doMes.length,
        hoje: soma(despesas.filter(m => m.transaction_date === hoje)),
    };

    // despesas por categoria, da que levou mais dinheiro para a que levou menos
    const grupos = new Map();
    despesas.forEach(m => {
        const chave = m.category_id || '';
        grupos.set(chave, [...(grupos.get(chave) || []), m]);
    });

    categorias = [...grupos.entries()]
        .map(([id, lista]) => {
            const categoria = todasCategorias.find(c => c.id === id);
            const total = soma(lista);
            return {
                nome: categoria?.name || t('Sem categoria'),
                cor: categoria?.color || '#6d7bd8',
                total,
                quantos: lista.length,
                pct: resumo.despesas ? Math.round((total / resumo.despesas) * 100) : 0,
            };
        })
        .sort((a, b) => b.total - a.total);

    if (atual >= categorias.length) atual = -1;
    desenhar();
}

// cada clique mostra a categoria seguinte; depois da última volta ao total do mês
document.querySelector('.carteira').addEventListener('click', () => {
    if (!categorias.length) return;
    atual = atual + 1 >= categorias.length ? -1 : atual + 1;
    desenhar();
});

abrirConta(atualizar, ['transactions', 'categories']);
