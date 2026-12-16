import { Suspense, useEffect, useState } from 'react';
import { ABAS } from './esportes.js';
import EmBreve from './comum/EmBreve.jsx';

const abaDoHash = () => {
  const id = location.hash.replace(/^#\/?/, '').split('/')[0];
  return ABAS.find((a) => a.id === id) ? id : ABAS[0].id;
};

export default function App() {
  const [aba, setAba] = useState(abaDoHash);
  useEffect(() => {
    const f = () => setAba(abaDoHash());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  const atual = ABAS.find((a) => a.id === aba);

  return (
    <>
      <header className="topo">
        <div className="marca">
          <img src="./logo.svg" alt="" width="28" height="28" />
          <span>Simulador</span>
        </div>
        <nav className="abas" aria-label="Esportes">
          {ABAS.map((a) => (
            <a key={a.id} href={`#${a.id}`} className={a.id === aba ? 'ativa' : a.pronto ? '' : 'breve'} aria-current={a.id === aba ? 'page' : undefined}>
              {a.nome}
            </a>
          ))}
        </nav>
      </header>
      <main className="conteudo">
        <Suspense fallback={<p className="carregando">Carregando…</p>}>
          {atual.pronto ? <atual.Componente /> : <EmBreve aba={atual} />}
        </Suspense>
      </main>
      <footer className="rodape">
        Modelos inspirados no FiveThirtyEight. Código aberto em{' '}
        <a href="https://github.com/agamemnon140/simulador-multiesportes">GitHub</a>.
      </footer>
    </>
  );
}
