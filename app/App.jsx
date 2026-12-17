import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ABAS } from './esportes.js';
import EmBreve from './comum/EmBreve.jsx';
import Frescor from './comum/Frescor.jsx';
import { useAjustes, abasVisiveis, ICONES, CURTOS } from './ajustes/ajustes.js';
import { fixarColunas } from './comum/fixarColunas.js';
import { ordenarTabelas } from './comum/ordenarTabelas.js';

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
  useEffect(() => {
    const desfazer = [ordenarTabelas(conteudo.current), fixarColunas(conteudo.current)];
    return () => desfazer.forEach((f) => f());
  }, []);

  return (
    <>
      <header className="topo">
        <div className="marca">
          <img src="./logo.svg" alt="" width="28" height="28" />
          <span>Simulador</span>
          <a href="#ajustes" className={`engrenagem ${aba === 'ajustes' ? 'ativa' : ''}`} aria-current={aba === 'ajustes' ? 'page' : undefined}>
            <span aria-hidden="true">⚙︎</span> Ajustes
          </a>
        </div>
        <nav className="abas" aria-label="Esportes">
          {visiveis.map((a) => (
            <a key={a.id} href={`#${a.id}`} title={a.nome} className={a.id === aba ? 'ativa' : a.pronto ? '' : 'breve'} aria-current={a.id === aba ? 'page' : undefined}>
              <span className="icone" aria-hidden="true">{ICONES[a.id] ?? '•'}</span>{CURTOS[a.id] ?? a.nome}
            </a>
          ))}
        </nav>
      </header>
      <main className="conteudo" ref={conteudo}>
        {atual?.pronto && aba !== 'ajustes' && <Frescor aba={aba} />}
        <Suspense fallback={<p className="carregando">Carregando…</p>}>
          {aba === 'ajustes' ? <Ajustes /> : atual.pronto ? <atual.Componente /> : <EmBreve aba={atual} />}
        </Suspense>
      </main>
      <footer className="rodape">
        Código aberto no{' '}
        <a href="https://github.com/agamemnon140/simulador-multiesportes">GitHub</a>.
      </footer>
    </>
  );
}
