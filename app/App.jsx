import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ABAS } from './esportes.js';
import EmBreve from './comum/EmBreve.jsx';
import { useAjustes, abasVisiveis, ICONES } from './ajustes/ajustes.js';
import { fixarColunas } from './comum/fixarColunas.js';

const Ajustes = lazy(() => import('./ajustes/Ajustes.jsx'));

// Sem aba no endereço, abre a primeira aba visível na ordem dos Ajustes.
const abaDoHash = (visiveis) => {
  const id = location.hash.replace(/^#\/?/, '').split('/')[0];
  return id === 'ajustes' || ABAS.find((a) => a.id === id) ? id : visiveis[0].id;
};

export default function App() {
  const [ajustes] = useAjustes();
  const visiveis = abasVisiveis(ajustes);
  const [aba, setAba] = useState(() => abaDoHash(visiveis));
  useEffect(() => {
    const f = () => setAba(abaDoHash(abasVisiveis(ajustes)));
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, [ajustes]);
  const atual = ABAS.find((a) => a.id === aba);
  const conteudo = useRef(null);
  useEffect(() => fixarColunas(conteudo.current), []);

  return (
    <>
      <header className="topo">
        <div className="marca">
          <img src="./logo.svg" alt="" width="28" height="28" />
          <span>Simulador</span>
        </div>
        <nav className="abas" aria-label="Esportes">
          {visiveis.map((a) => (
            <a key={a.id} href={`#${a.id}`} className={a.id === aba ? 'ativa' : a.pronto ? '' : 'breve'} aria-current={a.id === aba ? 'page' : undefined}>
              {ICONES[a.id] && <span className="icone" aria-hidden="true">{ICONES[a.id]}</span>}{a.nome}
            </a>
          ))}
          <a href="#ajustes" className={`engrenagem ${aba === 'ajustes' ? 'ativa' : ''}`} aria-current={aba === 'ajustes' ? 'page' : undefined} aria-label="Ajustes" title="Ajustes">
            ⚙︎
          </a>
        </nav>
      </header>
      <main className="conteudo" ref={conteudo}>
        <Suspense fallback={<p className="carregando">Carregando…</p>}>
          {aba === 'ajustes' ? <Ajustes /> : atual.pronto ? <atual.Componente /> : <EmBreve aba={atual} />}
        </Suspense>
      </main>
      <footer className="rodape">
        Modelos inspirados no FiveThirtyEight. Código aberto em{' '}
        <a href="https://github.com/agamemnon140/simulador-multiesportes">GitHub</a>.
      </footer>
    </>
  );
}
