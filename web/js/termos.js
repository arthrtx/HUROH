const VERSAO_TERMOS = '6';

const TEXTO = `
    <h3>1. O que é o HUROH</h3>
    <p>O HUROH é uma aplicação pessoal para organizar finanças, agenda e tarefas. Serve apenas para registo e organização: não é um banco, não movimenta dinheiro e não dá aconselhamento financeiro.</p>

    <h3>2. Sem contas</h3>
    <p>O HUROH não tem contas, palavras-passe nem servidores. Na primeira vez que o abres crias um perfil com o teu nome e, se quiseres, uma foto. Esse perfil fica só no teu computador.</p>

    <h3>3. Que dados existem</h3>
    <p>O nome e a foto do perfil, o que registas (movimentos, categorias, eventos e tarefas) e as preferências da aplicação.</p>
    <p>Não recolhemos localização, contactos, publicidade nem estatísticas de utilização.</p>

    <h3>4. Onde ficam guardados</h3>
    <p>Só no teu computador: na base de dados da aplicação e num backup diário em Documentos\\HUROH\\backups (ficam os últimos 14). Nada é enviado para nós nem para outra pessoa, e nós não temos acesso a esses dados.</p>

    <h3>5. Ligações à internet</h3>
    <p>O HUROH só usa a internet para duas coisas: procurar atualizações da aplicação no GitHub e, se usares o widget da temperatura, pedir a previsão à Open-Meteo, que recebe apenas as coordenadas da cidade que escolheres. A bateria dos aparelhos Bluetooth e a posição dos ícones do ambiente de trabalho, usadas pelos widgets, são lidas no teu PC e não saem dele.</p>
    <p>Quem usava a versão 0.4 tinha os dados no Supabase. Na primeira abertura da 0.5 esses dados são copiados para o teu PC e a ligação à conta termina. Esse projeto no Supabase e o acesso pelo Google são apagados uma semana depois do lançamento da 0.5.</p>

    <h3>6. Os teus dados são teus</h3>
    <p>Como os dados estão no teu computador, és tu que os controlas: podes levar uma cópia (Definições → Exportar dados), trazer uma cópia de volta (Definições → Importar dados) e apagar tudo, incluindo os backups, em Definições → Apagar todos os dados. Também podes desinstalar a aplicação ou apagar a pasta dos backups quando quiseres. Para qualquer questão escreve para huroh@outlook.pt.</p>

    <h3>7. Segurança</h3>
    <p>A segurança dos dados depende da segurança do teu computador. Quem usar o teu PC com a tua sessão do Windows consegue abrir o HUROH e ver os teus dados.</p>

    <h3>8. Uso aceitável</h3>
    <p>Não uses o HUROH para atividades ilegais.</p>

    <h3>9. Disponibilidade</h3>
    <p>O HUROH é gratuito e fornecido «tal como está», sem garantias de qualquer tipo. Pode ter erros ou falhas, e funcionalidades podem mudar ou deixar de existir.</p>

    <h3>10. As tuas responsabilidades</h3>
    <p>És responsável pela exatidão do que registas e por manter cópias do que for importante (podes exportar a qualquer momento). Se o computador avariar ou for formatado sem uma cópia, os dados perdem-se. O HUROH é para uso pessoal: não substitui contabilidade, declarações fiscais nem registos oficiais.</p>

    <h3>11. Limitação de responsabilidade</h3>
    <p>Na medida máxima permitida por lei, não somos responsáveis por perdas de dados, perdas financeiras, decisões tomadas com base na informação da aplicação, erros de cálculo, lembretes que não cheguem nem por quaisquer danos indiretos resultantes do uso ou da impossibilidade de usar o HUROH. Os valores e resumos mostrados são apenas indicativos. Nada nestes termos exclui responsabilidades que a lei não permita excluir.</p>

    <h3>12. Serviços de terceiros</h3>
    <p>As atualizações (GitHub) e a previsão do tempo (Open-Meteo) são serviços de terceiros, com os seus próprios termos. Não somos responsáveis pelo funcionamento desses serviços.</p>

    <h3>13. Alterações</h3>
    <p>Estes termos podem ser atualizados. Quando isso acontecer, pedimos-te que os aceites de novo.</p>

    <h3>14. Lei aplicável</h3>
    <p>Estes termos regem-se pela lei portuguesa. Se fores consumidor noutro país, mantens os direitos que a lei desse país te dá.</p>

    <h3>15. Contacto</h3>
    <p>Para qualquer questão sobre estes termos: huroh@outlook.pt.</p>
`;


// janela
// ======================================================
function janelaTermos(comAceitar) {
    let janela = document.getElementById('janela-termos');
    if (!janela) {
        janela = document.createElement('dialog');
        janela.id = 'janela-termos';
        janela.className = 'janela janela-termos';
        document.body.appendChild(janela);
    }

    janela.innerHTML = `
        <div class="termos-cabeca">
            <h2>Termos de Utilização</h2>
            ${comAceitar ? '' : '<button type="button" class="botao-link" data-fechar-termos>Fechar</button>'}
        </div>
        <div class="termos-texto">${TEXTO}</div>
        ${comAceitar ? `
            <label class="termos-aceitar">
                <input type="checkbox" id="termos-li" />
                <span>Li e aceito os Termos de Utilização</span>
            </label>
            <div class="janela-botoes">
                <button type="button" class="botao" data-recusar-termos>Sair</button>
                <button type="button" class="botao botao-principal" data-aceitar-termos disabled>Aceitar e continuar</button>
            </div>` : ''}
    `;
    return janela;
}

export function mostrarTermos() {
    const janela = janelaTermos(false);
    janela.querySelector('[data-fechar-termos]').addEventListener('click', () => janela.close());
    janela.showModal();
}

function termosAceites() {
    try {
        return localStorage.getItem('termos-aceites') === VERSAO_TERMOS;
    } catch {
        return false;
    }
}

export function guardarAceitacao() {
    try {
        localStorage.setItem('termos-aceites', VERSAO_TERMOS);
    } catch {}
}


// aceitar
// ======================================================
export function exigirTermos(aoRecusar) {
    if (termosAceites()) return Promise.resolve();

    return new Promise(resolver => {
        const janela = janelaTermos(true);
        const caixa = janela.querySelector('#termos-li');
        const aceitar = janela.querySelector('[data-aceitar-termos]');

        caixa.addEventListener('change', () => { aceitar.disabled = !caixa.checked; });
        janela.addEventListener('cancel', evento => evento.preventDefault());
        aceitar.addEventListener('click', () => {
            guardarAceitacao();
            janela.close();
            resolver();
        });
        janela.querySelector('[data-recusar-termos]').addEventListener('click', () => aoRecusar?.());

        janela.showModal();
    });
}
