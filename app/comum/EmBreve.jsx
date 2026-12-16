const PLANO = {
  nba: 'Nota por jogador a partir do box score, minutos projetados com o relatório oficial de lesões e Elo de time. Chances de play-in, playoffs e título.',
  atp: 'Elo do 538 por superfície, cada torneio quando a chave sai e a projeção do ranking de fim de ano e da corrida ao ATP Finals.',
  f1: 'Carro e piloto separados, ritmo de quali e de corrida medidos em tempo, pistas como dimensões. Campeonatos de pilotos e construtores.',
  'copa-feminina': 'A Copa do Mundo de 2027, no Brasil, a partir do sorteio, com o motor de futebol e força por seleção.',
  futebol: 'Onze ligas, suas copas nacionais e as três copas europeias, com a cascata de vagas para 2027-28.',
  xadrez: 'Torneios de elite em clássico, rápido e blitz, com modelo de empate por rating e cor, e o ranking mundial projetado.'
};

export default function EmBreve({ aba }) {
  return (
    <section className="cartao em-breve">
      <h1>{aba.nome}</h1>
      <p className="selo">Em construção</p>
      <p>{PLANO[aba.id]}</p>
    </section>
  );
}
